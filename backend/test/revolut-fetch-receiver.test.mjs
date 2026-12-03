import test from 'node:test';
import assert from 'node:assert/strict';
import {RevolutSandbox} from '../src/revolut.mjs';
test('transport is called with global receiver, not the client, and creates at most once',async()=>{
 let creates=0;const intent={id:crypto.randomUUID(),amount_cents:3900};
 async function nativeLikeFetch(url,options){
  assert.equal(this,globalThis,'Cloudflare native fetch requires its global receiver');
  assert.equal(url,'https://sandbox-merchant.revolut.com/api/orders');assert.equal(options.method,'POST');assert.equal(options.redirect,'manual');creates++;
  return Response.json({id:crypto.randomUUID(),amount:3900,currency:'AUD',metadata:{netbud_payment_intent:intent.id},checkout_url:'https://sandbox-checkout.revolut.com/payment-link/'+crypto.randomUUID()});
 }
 const client=new RevolutSandbox({ENVIRONMENT:'staging',REVOLUT_MERCHANT_API_BASE_URL:'https://sandbox-merchant.revolut.com/',REVOLUT_MERCHANT_API_KEY:'synthetic-only'},nativeLikeFetch);
 const result=await client.create(intent,'https://netbud-staging.pages.dev');
 assert.equal(creates,1);assert.ok(result.checkout_url.startsWith('https://sandbox-checkout.revolut.com/'));
});
test('redirect responses are never followed or treated as a successful payment order',async()=>{
 let calls=0;
 const client=new RevolutSandbox({ENVIRONMENT:'staging',REVOLUT_MERCHANT_API_BASE_URL:'https://sandbox-merchant.revolut.com/',REVOLUT_MERCHANT_API_KEY:'synthetic-only'},async(url,options)=>{
  calls++;assert.equal(options.redirect,'manual');return new Response(null,{status:302,headers:{Location:'https://example.invalid/'}});
 });
 await assert.rejects(client.create({id:crypto.randomUUID(),amount_cents:3900},'https://netbud-staging.pages.dev'),/provider_outcome_uncertain/);
 assert.equal(calls,1);
});
