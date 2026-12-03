import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {prepareCloudflare} from '../prepare-cloudflare.mjs';

test('actual bundled Pages Worker routes Stripe requests and retires Revolut with runtime bindings and preserves closed gates',async()=>{
 const artifact=await prepareCloudflare('netbud-staging','https://netbud-staging.pages.dev');
 const review=JSON.parse(await readFile(artifact.directory+'/artifact-review.json','utf8'));
 const bytes=await readFile(artifact.publicDirectory+'/_worker.js');
 assert.equal(createHash('sha256').update(bytes).digest('hex'),review.files.find(f=>f.path==='_worker.js').sha256);
 const routes=JSON.parse(await readFile(artifact.publicDirectory+'/_routes.json','utf8'));
 assert.ok(routes.include.includes('/api/*'));assert.deepEqual(routes.exclude,[]);
 assert.equal(review.files.some(f=>f.path==='wrangler.json'),false);
 const worker=(await import('data:text/javascript;base64,'+bytes.toString('base64'))).default;
 const origin='https://netbud-staging.pages.dev';
 const env={ENVIRONMENT:'staging',APP_ORIGIN:origin,STAGING_ADMIN_APPROVED:'true',
  STAGING_GUEST_APPROVED:'false',STRIPE_TEST_APPROVED:'true',STRIPE_WEBHOOK_APPROVED:'true',
  SUPABASE_URL:'https://synthetic.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_synthetic',
  SUPABASE_SERVICE_ROLE_KEY:'synthetic-only',REVOLUT_MERCHANT_API_BASE_URL:'https://sandbox-merchant.revolut.com/',
  STRIPE_SECRET_KEY:'sk_test_synthetic',STRIPE_WEBHOOK_SECRET:'whsec_synthetic_signing_secret',RATE_LIMIT_HMAC_SECRET:'r'.repeat(64)};
 const savedFetch=globalThis.fetch;
 globalThis.fetch=async url=>{
  assert.equal(String(url),'https://synthetic.supabase.co/rest/v1/rpc/netbud_rate');
  return Response.json(true);
 };
 try{
  // Immutable deployment hosts are intentionally outside APP_ORIGIN. Their
  // empty API 404 must not be mistaken for an absent or stale Worker.
  const unique='https://4c43fd36.netbud-staging.pages.dev';
  for(const path of ['/api/staging/config','/api/revolut/events','/api/admin/orders']){
   const response=await worker.fetch(new Request(unique+path),env);
   assert.equal(response.status,404);assert.equal(await response.text(),'');
  }
  const served=await worker.fetch(new Request(unique+'/admin/'),{
   ...env,ASSETS:{fetch:async()=>new Response('synthetic asset')}
  });
  assert.equal(served.status,200);
  assert.equal(served.headers.get('x-robots-tag'),'noindex, nofollow');
  assert.equal(served.headers.get('referrer-policy'),'no-referrer');
  assert.ok(served.headers.get('content-security-policy').includes('https://*.supabase.co'));
  const get=changes=>worker.fetch(new Request(origin+'/api/stripe/events'),{...env,...changes});
  assert.equal((await get({})).status,405);
  for(const value of ['false','true ',true,undefined])assert.equal((await get({STRIPE_TEST_APPROVED:value})).status,404);
  assert.equal((await get({ENVIRONMENT:'production'})).status,503);
  for(const path of ['/api/admin/stripe/status','/api/admin/stripe/checkout','/api/stripe/events']){
   const response=await worker.fetch(new Request(origin+path,{method:'POST',headers:{Origin:origin,
    'CF-Connecting-IP':'192.0.2.1','Content-Type':'application/json','Stripe-Signature':'t='+Math.floor(Date.now()/1000)+',v1='+'0'.repeat(64)},body:'{}'}),env);
   assert.equal(response.status,401);
   assert.equal((await response.json()).error,path.endsWith('/events')?'invalid_webhook':'authentication_required');
  }
  for(const path of ['/api/admin/revolut/status','/api/admin/revolut/checkout','/api/revolut/events']){
   const response=await worker.fetch(new Request(origin+path,{method:'POST'}),env);
   assert.equal(response.status,410);assert.equal((await response.json()).error,'payment_provider_retired');
  }
 }finally{globalThis.fetch=savedFetch;}
});
