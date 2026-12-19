import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {chromium} from 'playwright-core';

const prefix = '/WHOSE-BAG-FRONTEND/';
const types = {html:'text/html', js:'text/javascript', css:'text/css', json:'application/json',
  svg:'image/svg+xml', jpg:'image/jpeg', png:'image/png'};
const output = new URL('../dist-pages/', import.meta.url);
const server = process.env.PAGES_TEST_URL ? null : createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  const file = path.slice(prefix.length) + (path.endsWith('/') ? 'index.html' : '');
  const ext = file.split('.').at(-1);
  if (path.startsWith(prefix) && /^[a-z0-9/_\-.]+$/i.test(file) && !file.includes('..') && types[ext]) {
    const data = await readFile(new URL(file, output)).catch(() => null);
    if (data) return response.writeHead(200, {'Content-Type':types[ext]}).end(data);
  }
  response.writeHead(404, {'Content-Type':types.html}).end(await readFile(new URL('404.html', output)));
});

if (server) await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const base = process.env.PAGES_TEST_URL || 'http://127.0.0.1:' + server.address().port + prefix;
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'msedge'}).catch(error => {
  server?.close();
  throw error;
});

try {
  for (const mobile of [false,true]) {
    const context = await browser.newContext(mobile
      ? {viewport:{width:390,height:844}, isMobile:true, hasTouch:true, deviceScaleFactor:3}
      : {viewport:{width:1440,height:960}});
    const page = await context.newPage();
    const problems = [];
    const blocked = [];
    const staticResponses = new Set();
    const checkRequest = request => {
      if (/\/\.netlify\/functions\/|clerk\./i.test(request.url())) blocked.push(request.url());
      if (request.method() !== 'GET') blocked.push(request.method() + ' ' + request.url());
    };
    page.on('request',checkRequest);
    page.on('pageerror',error=>problems.push(error.message));
    page.on('console',message=>{if(message.type()==='error')problems.push(message.text());});
    page.on('requestfailed',request=>{
      if (request.failure()?.errorText !== 'net::ERR_ABORTED') problems.push(request.url()+' '+request.failure()?.errorText);
    });
    page.on('response',response=>{
      if(response.status()>=400)problems.push(response.status()+' '+response.url());
      if(response.ok() && response.url().startsWith(base)) staticResponses.add(response.url().slice(base.length));
    });

    async function visit(path, heading) {
      const response = await page.goto(new URL(path,base).href, {waitUntil:'load'});
      assert.equal(response.status(),200,path);
      await page.getByRole('heading',{name:heading,level:1}).waitFor();
      return response;
    }
    const home = await visit('',/Everyday Bags/);
    assert.match(await home.text(),/\/assets\/index-[\w-]+\.js/);
    assert.doesNotMatch(await home.text(),/\/src\/main\.tsx/);
    await page.waitForFunction(()=>document.querySelector('.logo img')?.naturalWidth > 0);
    if (mobile) await page.getByRole('button',{name:'開啟選單'}).click();
    const nav = page.getByRole('navigation',{name:mobile?'手機導覽':'主要導覽'});
    await nav.getByRole('link',{name:'逛逛商品'}).click();
    await page.getByRole('heading',{name:'SHOP',exact:true,level:1}).waitFor();
    await page.getByRole('link',{name:'查看 示範托特包'}).click();
    await page.getByRole('heading',{name:'示範托特包',level:1}).waitFor();
    assert.equal((await page.reload({waitUntil:'load'})).status(),200);
    await page.getByRole('heading',{name:'示範托特包',level:1}).waitFor();
    await page.getByRole('button',{name:'加入購物車',exact:true}).click();
    await page.getByRole('link',{name:'購物車',exact:true}).first().click();
    await page.getByRole('heading',{name:'我的購物車'}).waitFor();
    await page.locator('#coupon').fill('WELCOME100');
    await page.getByRole('button',{name:'套用',exact:true}).click();
    await page.getByText('WELCOME100 優惠代碼已套用').waitFor();
    await page.getByRole('button',{name:'預覽結帳',exact:true}).filter({visible:true}).first().click();
    await page.getByText('正式下單與付款請前往官網。',{exact:false}).waitFor();

    await visit('product/demo-tote-old/?variant=default','示範托特包');
    assert.match(page.url(),/\/products\/demo-tote\/\?variant=default$/);
    await visit('search/?q='+encodeURIComponent('托特'),'SHOP');
    await page.getByRole('link',{name:'查看 示範托特包'}).waitFor();
    assert.equal(await page.getByRole('link',{name:'查看 示範日常後背包'}).count(),0);
    await visit('faq/#shipping','購物須知');
    await visit('contact/','聯絡我們');
    await visit('news/autumn-collection/','秋季新品正式上市');
    await visit('login/','會員中心');
    await page.getByText('會員登入、註冊、收藏與訂單查詢請前往官網。').waitFor();
    await visit('account/orders/','會員中心');
    await visit('register/verify/','會員中心');
    await visit('terms/','服務條款');
    await page.getByRole('heading',{name:'線上購物約定條款'}).waitFor();
    await visit('checkout/payment/','結帳');
    assert.equal(await page.locator('input').count(),0);
    assert.deepEqual(blocked,[]);
    assert.deepEqual(problems,[]);
    for (const pattern of [/^assets\/index-.+\.js$/, /^assets\/index-.+\.css$/, /^catalog\.json$/,
      /^assets\/logo\.jpg$/, /^assets\/product-placeholder\.svg$/]) {
      assert([...staticResponses].some(path=>pattern.test(path)),String(pattern));
    }
    console.log(mobile?'Mobile 390 × 844 passed':'Desktop 1440 × 960 passed',staticResponses.size,'successful site URLs');
    await context.close();
  }
} finally {
  await browser.close();
  server?.close();
}
