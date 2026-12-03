import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectSandboxIntent} from '../src/revolut-read.mjs';
import {createRevolut} from '../src/revolut.mjs';
const origin='https://netbud-staging.pages.dev';
const id='20000000-0000-4000-8000-000000000001',oid='10000000-0000-4000-8000-000000000001',pid='30000000-0000-4000-8000-000000000001';
const intent={id,order_id:oid,created_at:'2026-11-29T09:03:51Z',amount_cents:3900,currency:'AUD',state:'uncertain'};
const now=Date.parse('2026-11-29T12:00:00Z');
function provider(responses){let n=0;return{key:'PRIVATE_TEST_KEY',count:()=>n,fetcher:async(url,init)=>{assert.ok(url.startsWith('https://sandbox-merchant.revolut.com/api/orders'));assert.equal(init.method,'GET');assert.equal(init.redirect,'manual');assert.equal(init.body,undefined);return responses[n++];}};}
test('complete empty Merchant list proves read access and emits no secrets',async()=>{
 const p=provider([Response.json({orders:[]})]);const r=await inspectSandboxIntent(p,intent,now);
 assert.equal(r.http_status,200);assert.equal(r.complete,true);assert.equal(r.outcome,'no_matching_order_in_window');assert.equal(p.count(),1);assert.equal(JSON.stringify(r).includes(p.key),false);
});
test('provider HTTP rejection is reported accurately without raw secret/PII echo',async()=>{
 const p=provider([Response.json({code:'unauthenticated',message:'PRIVATE_TEST_KEY customer@example.invalid'},{status:401})]);
 const r=await inspectSandboxIntent(p,intent,now);assert.equal(r.http_status,401);assert.equal(r.error_code,'unauthenticated');assert.equal(r.error_message,'Authentication failed');assert.equal(r.complete,false);assert.equal(JSON.stringify(r).includes('PRIVATE_TEST_KEY'),false);
});
test('matching existing provider order is detected without returning checkout URL or customer data',async()=>{
 const p=provider([Response.json({orders:[{id:pid,metadata:{netbud_payment_intent:id},state:'pending',amount:3900,currency:'AUD',checkout_url:'private-checkout-token',customer:{email:'private@example.invalid'}}]})]);
 const r=await inspectSandboxIntent(p,intent,now);assert.equal(r.outcome,'matching_order_found');assert.equal(r.matching_orders[0].expected_amount_and_currency,true);assert.equal(JSON.stringify(r).includes('private'),false);
});
test('missing list metadata uses GET details; unlinked amount candidate prevents absence claim',async()=>{
 const p=provider([Response.json({orders:[{id:pid}]}),Response.json({id:pid,amount:3900,currency:'AUD'})]);
 const r=await inspectSandboxIntent(p,intent,now);assert.equal(p.count(),2);assert.equal(r.complete,false);assert.equal(r.outcome,'unlinked_candidate_requires_review');
});
test('pagination, malformed JSON, redirects and transport failure never establish absent provider order',async()=>{
 for(const response of [Response.json({orders:Array(100).fill({id:pid})}),new Response('invalid'),new Response(null,{status:302,headers:{Location:'https://example.invalid'}})]){
  const r=await inspectSandboxIntent(provider([response]),intent,now);assert.equal(r.complete??false,false);
 }
 const r=await inspectSandboxIntent({key:'synthetic',fetcher:async()=>{throw Error('private error');}},intent,now);assert.equal(r.outcome,'transport_error');assert.equal(JSON.stringify(r).includes('private'),false);
});
const env={ENVIRONMENT:'staging',APP_ORIGIN:origin,REVOLUT_SANDBOX_APPROVED:'true',REVOLUT_MERCHANT_API_BASE_URL:'https://sandbox-merchant.revolut.com/',REVOLUT_MERCHANT_API_KEY:'synthetic-only',RATE_LIMIT_HMAC_SECRET:'r'.repeat(64)};
function route({role='owner',aal='aal2',mfaAt=Date.now()/1000,wrongOrder=false}={}){
 const actions=[];let calls=0;
 const repo={rpc:async(name,args)=>{if(name==='netbud_rate')return true;if(name==='netbud_staff')return role;actions.push(args.p_action);if(args.p_action==='status')return [{id}];if(args.p_action==='find')return {...intent,order_id:wrongOrder?crypto.randomUUID():oid};throw Error('Financial mutation attempted');}};
 const handler=createRevolut({env,repo,authenticate:async()=>({id:oid,aal,mfaAt}),fetcher:async()=>{calls++;return Response.json({orders:[]});}});
 return{actions,count:()=>calls,run:()=>handler(new Request(origin+'/api/admin/revolut/connection',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({order_id:oid})}),'synthetic-network')};
}
test('connection route performs scoped reads only; never reserves, binds, reconciles or unlocks',async()=>{
 const f=route();const r=await f.run();assert.equal(r.status,200);assert.equal((await r.json()).outcome,'no_matching_order_in_window');assert.deepEqual(f.actions,['status','find']);assert.equal(f.count(),1);
});
test('non-owner, missing MFA and stale MFA cannot make a Merchant request',async()=>{
 for(const options of [{role:'designer'},{aal:'aal1'},{mfaAt:Date.now()/1000-601}]){const f=route(options);assert.equal((await f.run()).status,403);assert.equal(f.count(),0);}
});
test('mismatched order scope is denied before Merchant access',async()=>{
 const f=route({wrongOrder:true});assert.equal((await f.run()).status,409);assert.equal(f.count(),0);
});
