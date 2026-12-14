import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadModule} from './load-module.mjs';

const {memberReturnPath,checkoutAuthHref} = await loadModule(new URL('../src/member/login-service.ts',import.meta.url));

test('checkout intent is normalized and rejects external redirects',()=>{
  globalThis.location = new URL('https://shop.example.test');
  try {
    assert.equal(memberReturnPath('/checkout/?noise=1#section'),'/checkout');
    assert.equal(memberReturnPath('/account/profile?tab=1'),'/account/profile?tab=1');
    assert.equal(memberReturnPath('/products/wb008?wb-color=black&wb-quantity=2'),'/products/wb008?wb-color=black&wb-quantity=2');
    assert.equal(memberReturnPath('/checkout?review=prices&unused=1'),'/checkout?review=prices');
    for (const input of ['https://outside.test','//outside.test','/\\outside.test','/unknown','/%2foutside.test']) {
      assert.equal(memberReturnPath(input),'/account');
    }
    const url = new URL(checkoutAuthHref('/login',true),location.origin);
    assert.equal(url.searchParams.get('source'),'checkout');
    assert.equal(url.searchParams.get('next'),'/checkout');
    assert.equal(url.searchParams.get('expired'),'1');
  } finally { delete globalThis.location; }
});
