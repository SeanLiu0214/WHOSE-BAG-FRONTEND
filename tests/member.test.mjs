import test from 'node:test';
import assert from 'node:assert/strict';
import member from '../netlify/functions/member.mts';

const url = 'http://127.0.0.1:8888/.netlify/functions/member';
test('member API fails closed and rejects anonymous and cross-origin requests',async () => {
  const env = process.env;
  delete env.CLERK_SECRET_KEY;
  assert.equal((await member(new Request(url))).status,503);
  env.CLERK_SECRET_KEY = 'placeholder-testing-only';
  env.VITE_CLERK_PUBLISHABLE_KEY = 'pk_test_' + Buffer.from('example.clerk.accounts.dev$').toString('base64');
  env.DATABASE_URL = 'postgres://unused@127.0.0.1/unused';
  env.MEMBER_ALLOWED_ORIGINS = 'http://127.0.0.1:8888';
  const anonymous = await member(new Request(url));
  assert.equal(anonymous.status,401);
  assert.equal(anonymous.headers.get('cache-control'),'no-store');
  const invalid = await member(new Request(url,{headers:{authorization:'Bearer invalid'}}));
  assert.equal(invalid.status,401);
  const headers = {authorization:'Bearer invalid',origin:'https://example.test'};
  assert.equal((await member(new Request(url,{method:'POST',headers}))).status,403);
  assert.equal((await member(new Request(url,{method:'DELETE',headers}))).status,405);
});

