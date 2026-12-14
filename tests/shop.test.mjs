import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadModule} from './load-module.mjs';
const {cartIdFor}=await loadModule(new URL('../src/shop/catalog.ts',import.meta.url));
const {filterProducts,emptyQuery,readQuery,queryString}=await loadModule(new URL('../src/shop/filters.ts',import.meta.url));
const {parseCart}=await loadModule(new URL('../src/cart/model.ts',import.meta.url));
const product=(id,extra={})=>({id,name:id,code:'WB'+id,brand:'WHOSE BAG',categories:['backpack'],price:1280,rank:0,
  material:'帆布',features:['防潑水'],tags:['大容量'],stock:5,colors:[{id:'gray',name:'灰色',code:'SKU-G'},{id:'brown',name:'棕色',code:'SKU-B'}],
  bestselling:false,isNew:false,campaignIds:[],...extra});
const shopProducts=[product('naomi',{code:'WB026',categories:['crossbody'],price:980}),product('four'),product('three',{stock:0}),
  product('two',{originalPrice:2000}),product('one',{isNew:true,bestselling:true,campaignIds:['leather']})];
test('search matches SKU and category',()=>{assert.equal(filterProducts(shopProducts,{...emptyQuery(),q:'wb026'})[0].id,'naomi');assert.equal(filterProducts(shopProducts,{...emptyQuery(),q:'後背包'}).length,4);});
test('filter groups intersect while same-group values combine',()=>{const result=filterProducts(shopProducts,{...emptyQuery(),filters:{category:['backpack','tote'],price:['1000'],feature:['防潑水']}});assert.ok(result.length>0);assert.ok(result.every(p=>p.price>=1000&&p.price<1500&&p.features.includes('防潑水')));});
test('sale and stock filters honor actual data',()=>{assert.ok(filterProducts(shopProducts,{...emptyQuery(),category:'sale'}).every(p=>p.originalPrice>p.price));assert.ok(filterProducts(shopProducts,{...emptyQuery(),filters:{status:['stock']}}).every(p=>p.stock>0));});
test('price sorting and empty results',()=>{const prices=filterProducts(shopProducts,{...emptyQuery(),sort:'price-low'}).map(p=>p.price);assert.deepEqual(prices,[...prices].sort((a,b)=>a-b));assert.equal(filterProducts(shopProducts,{...emptyQuery(),q:'no-such-item'}).length,0);});
test('query round-trip retains combined filters',()=>{const q=readQuery('?q=WB&category=backpack&f_color=black&f_color=beige&sort=price-low');assert.deepEqual(readQuery('?'+queryString(q)),q);});
test('campaign and display filters use product relationships',()=>{
  assert.deepEqual(filterProducts(shopProducts,{...emptyQuery(),campaign:'leather',filters:{status:['best']}}).map(p=>p.id),['one']);
  assert.equal(filterProducts(shopProducts,{...emptyQuery(),q:'SKU-G'}).length,5);
});
test('chosen colors persist as separate cart identifiers',()=>{const p=shopProducts[0];const state=parseCart(JSON.stringify({items:p.colors.slice(0,2).map(c=>({id:cartIdFor(p,c.id),variant:'default',quantity:2})),coupon:''}));assert.equal(state.items.length,2);assert.notEqual(state.items[0].id,state.items[1].id);});

