import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const base = process.env.PREVIEW_URL || 'http://127.0.0.1:4179';
const dev = process.env.PREVIEW_DEV_URL;
const localOrigins = new Set([new URL(base).origin, ...(dev ? [new URL(dev).origin] : [])]);
const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || 'msedge', headless: true});

async function open(url, width = 1440) {
  const context = await browser.newContext({viewport: {width, height: 900}, hasTouch: width < 500});
  await context.route('**/*', route => localOrigins.has(new URL(route.request().url()).origin) ? route.continue() : route.abort());
  const errors = [];
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url);
  return {page, context, errors};
}

async function withinViewport(page) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
}
const api = '/.netlify/functions/products';
const productName = '示範托特包';

try {
  const {page, errors} = await open(base);
  await page.locator('header').first().waitFor();
  await page.locator('footer').waitFor();
  await page.locator('#best-sellers').getByText(productName, {exact:true}).first().waitFor();
  await withinViewport(page);
  assert.equal(await page.locator('img[src="/assets/logo.jpg"]').first().evaluate(img => img.complete && img.naturalWidth > 0), true);
  const catalog = await page.request.get(base + api + '?action=list');
  assert.equal(catalog.status(), 200);
  const {products} = await catalog.json();
  assert.equal(products.length, 3);
  assert.ok(products.every(product => !Object.hasOwn(product, 'cost')));
  const tote = products.find(product => product.slug === 'demo-tote');
  const black = tote.colors.find(variant => variant.color === 'black');
  assert.equal(black.stock, 5);
  assert.equal(tote.colors.find(variant => variant.color === 'beige').stock, 0);
  const image = await page.request.get(base + tote.image);
  assert.equal(image.status(), 200);
  assert.match(image.headers()['content-type'], /image\/jpeg/);
  assert.equal((await page.request.get(base + api + '?action=detail&slug=demo-tote-old')).status(), 200);
  assert.equal((await page.request.get(base + api + '?action=detail&slug=demo-unpublished')).status(), 404);
  assert.equal((await page.request.get(base + '/.netlify/functions/admin')).status(), 404);
  assert.equal((await page.request.get(base + '/.netlify/functions/member')).status(), 503);
  const quote = {items:[{id:tote.id+'--'+black.id,variant:'default',quantity:2,seenPrice:790}],coupon:'WELCOME100'};
  assert.equal((await page.request.post(base + api + '?action=quote',{data:quote})).status(), 403);
  const reply = await page.request.post(base + api + '?action=quote',{data:quote,headers:{origin:base}});
  assert.equal(reply.status(), 200);
  assert.equal((await reply.json()).total, 1480);
  console.log('Home, brand assets, public products, catalog aliases/visibility, quotes and API boundaries passed');

  await page.goto(base + '/shop');
  await page.getByRole('heading',{name:'SHOP',level:1}).waitFor();
  const listing = page.getByRole('region',{name:'商品列表'});
  await listing.getByText(productName,{exact:true}).waitFor();
  await page.getByRole('navigation',{name:'商品分類'}).getByRole('button',{name:'手提包'}).click();
  assert.equal(await listing.getByText('示範日常後背包',{exact:true}).count(),0);
  await page.getByRole('navigation',{name:'商品分類'}).getByRole('button',{name:'全部商品'}).click();
  await page.getByRole('searchbox',{name:'搜尋商品、分類或商品編號'}).fill('DEMO-020');
  await listing.getByText('示範日常後背包',{exact:true}).waitFor();
  assert.equal(await listing.getByText(productName,{exact:true}).count(),0);
  await page.getByRole('combobox',{name:'排序方式'}).selectOption({index:1});
  await page.goto(base + '/shop?campaign=five-for-999');
  await listing.getByText(productName,{exact:true}).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('campaign'),'five-for-999');
  await page.goto(base + '/search?q=DEMO-020');
  await listing.getByText('示範日常後背包',{exact:true}).waitFor();
  await page.goto(base + '/products/demo-unpublished');
  await page.getByRole('heading',{name:'商品目前未販售'}).waitFor();
  console.log('Shop category, SKU search, sort controls, campaign and unpublished-product page passed');

  await page.goto(base + '/products/demo-tote');
  await page.getByRole('heading',{name:productName}).waitFor();
  await page.getByRole('button',{name:'收藏商品'}).click();
  await page.getByRole('dialog',{name:'請先登入會員'}).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'加入購物車'}).click();
  await page.getByText('已加入購物車',{exact:true}).first().waitFor();
  await page.goto(base + '/cart');
  const increase = page.getByRole('button',{name:'增加 '+productName+' 數量', exact:true}).first();
  await increase.click();
  await page.waitForFunction(name => [...document.querySelectorAll('output')].some(el => el.getAttribute('aria-label') === name + ' 目前數量' && el.textContent === '2'),productName);
  await page.getByRole('button',{name:'前往結帳'}).first().click();
  const dialog = page.getByRole('dialog',{name:'請先登入會員'});
  await dialog.waitFor();
  await dialog.getByRole('link',{name:'登入會員'}).click();
  await page.waitForURL(url => url.pathname === '/login' && url.searchParams.get('next') === '/checkout');
  await page.getByRole('heading',{name:'會員中心',exact:true}).waitFor();
  await page.getByRole('button',{name:'使用 Google 帳號登入',exact:true}).waitFor();
  await page.getByRole('button',{name:'使用 LINE 帳號登入',exact:true}).waitFor();
  await page.goto(base + '/checkout');
  await page.waitForURL(url => url.pathname === '/login' && url.searchParams.get('source') === 'checkout');
  await page.goto(base + '/register/terms');
  await page.getByText('會員條款',{exact:true}).first().waitFor();
  await page.goto(base + '/account');
  await page.waitForURL(url => url.pathname === '/login' && url.searchParams.get('next') === '/account');
  await page.goto(base + '/cart');
  await page.getByRole('button',{name:'移除 '+productName,exact:true}).click();
  await page.getByRole('button',{name:'移除 '+productName,exact:true}).waitFor({state:'detached'});
  console.log('Product display, favorite sign-in, add to cart, quantity, persistence, removal, login and checkout redirect passed');

  for (const [path,heading] of [
    ['/faq', '購物須知'], ['/contact', '聯絡我們'], ['/about','關於 WHOSE BAG'], ['/news','最新消息'], ['/admin/login','頁面準備中'],
  ]) {
    await page.goto(base + path);
    await page.getByRole('heading',{level:1,name:heading,exact:path !== '/faq'}).waitFor();
  }
  await page.goto(base + '/faq');
  const question = page.locator('.faq-question').first();
  await question.click();
  assert.equal(await question.getAttribute('aria-expanded'),'true');
  await page.goto(base + '/contact');
  await page.getByRole('button',{name:'送出留言'}).click();
  await page.getByText('請輸入姓名',{exact:true}).waitFor();
  assert.deepEqual(errors, []);
  for (const width of [390, 320]) {
    const mobile = await open(base + '/shop',width);
    await mobile.page.getByRole('region',{name:'商品列表'}).getByText(productName,{exact:true}).waitFor();
    await withinViewport(mobile.page);
    await mobile.page.getByRole('button',{name:'篩選',exact:true}).click();
    await mobile.page.getByRole('dialog',{name:'篩選商品'}).waitFor();
    await mobile.page.keyboard.press('Escape');
    await mobile.page.goto(base + '/products/demo-tote');
    await mobile.page.getByRole('heading',{name:productName}).waitFor();
    await withinViewport(mobile.page);
    assert.deepEqual(mobile.errors, []);
    await mobile.context.close();
  }
  console.log('FAQ, contact, original placeholder pages, and 390px/320px mobile layout passed');

  if (dev) {
    const preview = await open(dev + '/login');
    await preview.page.getByText('會員中心本機預覽',{exact:true}).click();
    await preview.page.getByRole('button',{name:/進入本機預覽/}).click();
    await preview.page.waitForURL('**/account');
    await preview.page.getByRole('heading',{name:'您好，預覽會員'}).waitFor();
    await preview.page.goto(dev + '/account/orders');
    await preview.page.getByText('WB-DEMO-003',{exact:false}).first().waitFor();
    assert.deepEqual(preview.errors, []);
    console.log('Existing local member preview and sample order list passed');
  }
} finally {
  await browser.close();
}
