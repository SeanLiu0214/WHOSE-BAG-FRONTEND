import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {Readable} from 'node:stream';
import {chromium} from 'playwright-core';
import postgres from 'postgres';
import {createServer} from 'vite';
import {startPreviewCatalog} from '../preview/catalog.mts';

const catalog = await startPreviewCatalog();
const sql = postgres(catalog.url,{ssl:false,max:1,prepare:false,onnotice:()=>{}});
const member = {id:randomUUID(),name:'測試會員',email:'checkout@example.test',phone:null};
const bank = {code:'004',name:'測試銀行'};
const token = 'isolated-checkout-browser';
const gateway = {
  test:true,banks:[bank],
  async issue({amount}) {
    return {bank,account:'00000000000001',amount,expiresAt:new Date(Date.now()+300000).toISOString()};
  },
};

let vite, browser, base;
try {
  await catalog.db.exec('create role whose_bag_member');
  for (const name of ['001_members.sql','002_member_grants.sql','005_checkout.sql']) {
    await catalog.db.exec(await readFile(new URL('../database/'+name,import.meta.url),'utf8'));
  }
  await catalog.db.query("insert into whose_bag.members (id,clerk_user_id,name,email,registration_source,email_verified,terms_version,privacy_version) values ($1,'fixture',$2,$3,'email',true,'test','test')",
    [member.id,member.name,member.email]);

  const fixture = {
    name:'isolated-browser-checkout',
    enforce:'pre',
    transform(source,id) {
      if (!id.endsWith('/src/member/MemberAuth.tsx')) return;
      return source.replace('export const useMember = () => useContext(MemberContext);',
        'export const useMember = () => verifiedMember;')
        .replace('export function MemberProvider({children}:{children:ReactNode}) {',
          'export function MemberProvider({children}:{children:ReactNode}) {return children;} function OriginalMemberProvider({children}:{children:ReactNode}) {')
        + '\nconst fixtureMember='+JSON.stringify(member)+'; const verifiedMember={ready:true,sessionReady:true,isSignedIn:true,sessionId:"test-session",result:{member:fixtureMember},verifyMember:async()=>fixtureMember,getToken:async()=>'+JSON.stringify(token)+',favoritesApi:async()=>[]};';
    },
    configureServer(server) {
      server.middlewares.use('/.netlify/functions',async (req,res)=>{
        let reply;
        try {
          const path = new URL(req.originalUrl,base);
          const headers = new Headers(req.headers);
          const method = req.method;
          const body = method==='POST' ? {body:Readable.toWeb(req),duplex:'half'} : {};
          const request = new Request(path,{method,headers,...body});
          if(path.pathname.endsWith('/products')) {
            const {handleProducts}=await server.ssrLoadModule('/netlify/functions/products.mts');
            reply=await handleProducts(request,{CATALOG_DATABASE_URL:catalog.url},true);
          } else if(path.pathname.endsWith('/member') && headers.get('authorization')==='Bearer '+token) {
            if(path.searchParams.get('action')==='favorites') {
              reply=Response.json({favorites:[]});
            } else {
              const {handleCheckout}=await server.ssrLoadModule('/netlify/lib/checkout.mts');
              const {cartQuote}=await server.ssrLoadModule('/netlify/lib/public-products.mts');
              reply=await handleCheckout(request,sql,member,{CHECKOUT_HOME_SHIPPING_RATES:'{"臺北市":60}'},true,
                {gateway,quote:(items,coupon)=>cartQuote(sql,items,coupon)});
            }
          } else {
            reply=Response.json({error:'unauthorized'},{status:401});
          }
        } catch (error) {
          console.error(error);
          reply=Response.json({error:'fixture'},{status:500});
        }
        res.writeHead(reply.status,Object.fromEntries(reply.headers));
        res.end(Buffer.from(await reply.arrayBuffer()));
      });
    },
  };
  vite=await createServer({configFile:false,plugins:[fixture],server:{host:'127.0.0.1',port:0}});
  await vite.listen();
  const address = vite.httpServer.address();
  base='http://127.0.0.1:'+address.port;
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
  await page.goto(base+'/products/demo-backpack');
  await page.getByRole('button',{name:'加入購物車'}).click();
  await page.getByText('已加入購物車',{exact:true}).first().waitFor();
  await page.goto(base+'/cart');
  await page.getByRole('button',{name:'前往結帳'}).first().click();
  await page.waitForURL('**/checkout');
  await page.setViewportSize({width:390,height:844});
  await page.locator('.checkout-form').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.getByRole('radio',{name:/ATM 轉帳/}).check();
  await page.getByRole('radio',{name:'宅配'}).check();
  await page.locator('#checkout-name').fill('測試收件人');
  await page.locator('#checkout-phone').fill('0900000000');
  await page.locator('#checkout-county').selectOption('臺北市');
  await page.locator('#checkout-district').selectOption('中正區');
  await page.locator('#checkout-address').fill('示範路 1 號');
  await page.locator('input[name=invoice][value=personal]').check();
  await page.locator('.checkout-form button[type=submit]').click();
  await page.waitForURL('**/checkout/payment?order=*',{timeout:10000});
  await page.getByLabel('銀行',{exact:true}).selectOption(bank.code);
  await page.getByRole('button',{name:'取得繳費帳號'}).click();
  await page.getByText('00000000000001',{exact:true}).waitFor();
  await page.getByRole('link',{name:'前往完成訂購'}).click();
  await page.waitForURL('**/checkout/complete?order=*',{timeout:10000});
  await page.getByRole('heading',{name:'完成訂購',level:1}).waitFor();
  await page.getByText('00000000000001',{exact:true}).waitFor();
  await page.waitForLoadState('networkidle');
  assert.deepEqual(errors,[]);
  console.log('Verified-fixture browser checkout, shipping form, test ATM and order completion passed');
} finally {
  await browser?.close();
  await vite?.close();
  await sql.end({timeout:1});
  await catalog.close();
}

