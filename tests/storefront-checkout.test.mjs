import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import postgres from 'postgres';
import {createServer} from 'vite';
import {startPreviewCatalog} from '../preview/catalog.mts';

test('storefront checkout re-quotes the catalog and isolates orders with a stub ATM gateway', async () => {
  const catalog = await startPreviewCatalog();
  const sql = postgres(catalog.url,{ssl:false,max:1,prepare:false,connect_timeout:5});
  let vite;
  try {
    await catalog.db.exec('create role whose_bag_member');
    for (const file of ['001_members.sql','002_member_grants.sql','005_checkout.sql']) {
      await catalog.db.exec(await readFile(new URL('../database/'+file,import.meta.url),'utf8'));
    }
    const member = {id: randomUUID(), name: '測試會員', email: 'checkout@example.test', phone: null};
    await catalog.db.query('insert into whose_bag.members (id, clerk_user_id, name, email, registration_source, email_verified, terms_version, privacy_version) values ($1,$2,$3,$4,$5,true,$6,$6)',
      [member.id,'synthetic-member',member.name,member.email,'email','test']);
    vite = await createServer({configFile:false,server:{middlewareMode:true},optimizeDeps:{noDiscovery:true,include:[]}});
    const {handleCheckout} = await vite.ssrLoadModule('/netlify/lib/checkout.mts');
    const {cartQuote} = await vite.ssrLoadModule('/netlify/lib/public-products.mts');
    const {quoteVersion} = await vite.ssrLoadModule('/src/cart/checkout-model.ts');
    const items = [{id:'demo-backpack',variant:'default',quantity:1,seenPrice:1280}];
    const current = await cartQuote(sql, items, '');
    assert.equal(current.total,1280);
    const env = {CHECKOUT_HOME_SHIPPING_RATES:JSON.stringify({'臺北市':60})};
    const bank = {name:'示範銀行',code:'004'};
    let issued = 0;
    const gateway = {test:true,banks:[bank],async issue({amount}) {
      issued++;
      return {bank,account:'00000000000001',amount,expiresAt:new Date(Date.now()+300000).toISOString()};
    }};
    const quote = (lines,coupon) => cartQuote(sql,lines,coupon);
    function call(action,body,order,who=member,provider=gateway) {
      const url = new URL('http://localhost/member?action=checkout-'+action);
      if (order) url.searchParams.set('order',order);
      const request = new Request(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
      return handleCheckout(request,sql,who,env,true,{gateway:provider,quote});
    }
    const draft = {
      payment:'atm',delivery:'home',invoice:'personal',name:'測試收件人',phone:'0900000000',
      county:'臺北市',district:'中正區',address:'示範路 1 號',taxId:'',company:'',note:'',save:true,
    };
    const body = {items,coupon:'',attempt:randomUUID(),draft,expected:quoteVersion(current,60)};
    assert.equal((await call('create',{...body,draft:{...draft,address:''}})).status,422);
    assert.equal((await call('create',{...body,expected:'stale'})).status,409);
    const created = await call('create',body);
    assert.equal(created.status,201);
    const {order} = await created.json();
    assert.equal(order.total,1340);
    assert.equal((await (await call('create',body)).json()).order.id,order.id);
    assert.equal((await call('order',undefined,order.id,{...member,id:randomUUID()})).status,404);
    assert.equal((await (await call('recipient')).json()).saved.address,draft.address);
    const payment = await call('atm',{bank:bank.code},order.id);
    assert.equal(payment.status,200);
    assert.equal((await payment.json()).order.atm.amount,1340);
    assert.equal((await call('atm',{bank:bank.code},order.id)).status,200);
    assert.equal(issued,1);
    assert.equal((await (await call('order',undefined,order.id)).json()).order.paidAt,null);

    await catalog.db.query("update whose_bag.products set visible=false, version=version+1 where slug='demo-backpack'");
    const unavailable = await cartQuote(sql,items,'');
    assert.equal(unavailable.canCheckout,false);
    assert.equal(unavailable.lines[0].unavailable,'product');
  } finally {
    await vite?.close();
    await sql.end({timeout:1});
    await catalog.close();
  }
});
