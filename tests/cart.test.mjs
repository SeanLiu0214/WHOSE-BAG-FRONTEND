import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadModule} from './load-module.mjs';
const {parseCart,cartConfig,cartRepository,CART_KEY}=await loadModule(new URL('../src/cart/model.ts',import.meta.url));
const {summarizeQuote}=await loadModule(new URL('../src/products/public-model.ts',import.meta.url));
const quoted=(id,quantity,price,stock)=>({id,quantity,price,stock,subtotal:quantity*price});
const line=(id,quantity=1)=>({id,variant:'default',quantity});
test('empty cart cannot checkout',()=>{const s=summarizeQuote(parseCart(null).items,'');assert.equal(s.total,0);assert.equal(s.count,0);assert.equal(s.canCheckout,false);});
test('quantities update totals and shipping based on discounted amount',()=>{const s=summarizeQuote([quoted('lana',2,890,20)],'WELCOME100');assert.equal(s.count,2);assert.equal(s.subtotal,1780);assert.equal(s.total,1680);assert.equal(s.freeShipping,true);});
test('below threshold shows remaining amount and no negative total',()=>{const s=summarizeQuote([quoted('phone-bag',1,690,3)],'WELCOME100');assert.equal(s.total,590);assert.equal(s.shippingRemaining,910);assert.equal(s.freeShipping,false);});
test('over-stock quantity blocks checkout',()=>{assert.equal(summarizeQuote([quoted('phone-bag',4,690,3)],'').canCheckout,false);});
test('valid saved cart round-trips',()=>{const state={items:[line('lana',2)],coupon:'WELCOME100'};assert.deepEqual(parseCart(JSON.stringify(state)),state);});
test('invalid JSON and invalid quantities reject safely',()=>{assert.throws(()=>parseCart('{'));for(const quantity of [0,-1,1.5,1000,'2'])assert.throws(()=>parseCart(JSON.stringify({items:[line('lana',quantity)],coupon:''})));});
test('obsolete IDs are retained for a server quote, invalid coupons are discarded',()=>{assert.deepEqual(parseCart(JSON.stringify({items:[line('obsolete')],coupon:'constructor'})),{items:[line('obsolete')],coupon:''});});
test('duplicate product variants merge',()=>{assert.equal(parseCart(JSON.stringify({items:[line('lana'),line('lana',2)],coupon:''})).items[0].quantity,3);});
test('automatic promotions are independent and total is clamped',()=>{cartConfig.promotions.push({label:'test promotion',minimum:500,discount:800});try{const s=summarizeQuote([quoted('phone-bag',1,690,3)],'WELCOME100');assert.equal(s.promotions[0].amount,690);assert.equal(s.couponDiscount,0);assert.equal(s.total,0);}finally{cartConfig.promotions.length=0;}});

test('guest transfer consumes the old cart once and keeps other accounts isolated',()=>{
  const storage = new Map([[CART_KEY,JSON.stringify({items:[line('lana',2)],coupon:'WELCOME100',members:{
    first:{items:[line('lana'),line('phone-bag')],coupon:''},
    second:{items:[line('phone-bag',2)],coupon:''},
  }})]]);
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>storage.get(key) ?? null,
    setItem:(key,value)=>storage.set(key,value),
  }});
  try {
    const member = cartRepository.load('first');
    assert.deepEqual(member,{items:[line('lana',3),line('phone-bag')],coupon:'WELCOME100'});
    assert.deepEqual(cartRepository.load('first'),member);
    assert.deepEqual(cartRepository.load(),{items:[],coupon:''});
    assert.deepEqual(cartRepository.load('second'),{items:[line('phone-bag',2)],coupon:''});
    cartRepository.update(null,()=>({items:[line('phone-bag',3)],coupon:''}));
    assert.deepEqual(cartRepository.load('first'),{items:[line('lana',3),line('phone-bag',4)],coupon:'WELCOME100'});
    assert.deepEqual(cartRepository.load('second'),{items:[line('phone-bag',2)],coupon:''});
  } finally { delete globalThis.localStorage; }
});

test('stale catalog and coupon selections require review before using updated amounts',()=>{
  let saved = JSON.stringify({items:[line('obsolete'),line('lana')],coupon:'EXPIRED'});
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:()=>saved, setItem:(_key,value)=>{saved=value;},
  }});
  try {
    assert.deepEqual(cartRepository.load().review,{promotion:true});
    cartRepository.update(null,cart=>({...cart,review:undefined}));
    assert.deepEqual(cartRepository.load(),{items:[line('obsolete'),line('lana')],coupon:''});
  } finally { delete globalThis.localStorage; }
});

