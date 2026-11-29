import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {database,actors,order} from './database.mjs';
import {createRevolut,reconcileRevolut,RevolutSandbox} from '../src/revolut.mjs';

const origin='https://netbud-staging.pages.dev';
const env={ENVIRONMENT:'staging',APP_ORIGIN:origin,REVOLUT_SANDBOX_APPROVED:'true',
 REVOLUT_WEBHOOK_APPROVED:'true',REVOLUT_MERCHANT_API_BASE_URL:'https://sandbox-merchant.revolut.com/',
 REVOLUT_MERCHANT_API_KEY:'synthetic-only',RATE_LIMIT_HMAC_SECRET:'r'.repeat(64)};
const authenticate=async()=>({id:actors.owner,aal:'aal2',mfaAt:Date.now()/1000});
const providerId='20000000-0000-4000-8000-000000000001';
function canonical(intent,state){
 return {id:providerId,state,amount:intent.amount_cents,currency:'AUD',updated_at:'2026-11-29T00:00:00Z',
  metadata:{netbud_payment_intent:intent.id},refunded_amount:0,payments:state==='completed'?
   [{id:'30000000-0000-4000-8000-000000000001',state:'completed',amount:intent.amount_cents,currency:'AUD'}]:[]};
}
async function setup(state,linked){
 const f=await database();
 for(const file of ['015_revolut_sandbox.sql','016_revolut_sandbox_url.sql'])await f.db.exec(await readFile(new URL('../review/'+file,import.meta.url),'utf8'));
 const o=await f.repo.rpc('netbud_create',{p_body:order(),p_key:crypto.randomUUID(),p_hash:'fixture'});
 await f.repo.rpc('netbud_update',{p_actor:actors.owner,p_order:o.id,p_status:'accepted'});
 const i=await f.repo.rpc('netbud_revolut',{p_action:'reserve',p_actor:actors.owner,p_data:{order_id:o.id,purpose:'balance',key:crypto.randomUUID(),hash:'fixture'}});
 if(linked)await f.repo.rpc('netbud_revolut',{p_action:'bind',p_data:{intent_id:i.id,provider_order:providerId,checkout_url:'https://sandbox-checkout.revolut.com/payment-link/'+providerId}});
 if(state==='completed')await reconcileRevolut(f.repo,new RevolutSandbox(env,async()=>Response.json(canonical(i,state))),providerId,null);
 else await f.db.query('update netbud.revolut_intents set state=$1 where id=$2',[state,i.id]);
 return {...f,o,i};
}
const refreshRequest=id=>new Request(origin+'/api/admin/revolut/status',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({order_id:id})});
for(const state of ['pending','uncertain','completed'])test('refresh linked '+state+' reconciles only by provider GET, with no new attempt',async()=>{
 const f=await setup(state,true);try{
  const calls=[],actions=[];const repo={rpc:async(name,args)=>{if(name==='netbud_revolut')actions.push(args.p_action);return f.repo.rpc(name,args);}};
  const handler=createRevolut({env,repo,authenticate,fetcher:async(url,init)=>{
   calls.push(url);assert.equal(init.method,'GET');assert.equal(init.body,undefined);
   assert.equal(url,'https://sandbox-merchant.revolut.com/api/orders/'+providerId);
   return Response.json(canonical(f.i,state==='uncertain'?'pending':state));
  }});
  const response=await handler(refreshRequest(f.o.id),'synthetic-network');
  assert.equal(response.status,200);const data=await response.json();
  assert.equal(data[0].provider_lookup,'checked');assert.equal(data[0].state,state==='uncertain'?'pending':state);
  assert.equal(data[0].provider_order,undefined);assert.equal(data[0].checkout_url,undefined);
  assert.equal(calls.length,1);assert.ok(actions.includes('find'));assert.ok(actions.includes('reconcile'));
  assert.ok(actions.every(a=>['status','find','reconcile'].includes(a)));
  assert.equal((await f.db.query('select count(*)::int as n from netbud.revolut_intents')).rows[0].n,1);
  assert.equal((await f.db.query('select count(*)::int as n from netbud.payments')).rows[0].n,0);
  assert.equal((await f.db.query('select fulfilment_status from netbud.order_items where order_id=$1',[f.o.id])).rows[0].fulfilment_status,'pending');
 }finally{await f.db.close();}
});
test('uncertain missing-provider intent is unchanged: no provider request, reconciliation or duplicate intent',async()=>{
 const f=await setup('uncertain',false);try{
  const actions=[];const repo={rpc:async(name,args)=>{if(name==='netbud_revolut')actions.push(args.p_action);return f.repo.rpc(name,args);}};
  const before=(await f.db.query('select * from netbud.revolut_intents where id=$1',[f.i.id])).rows;
  const handler=createRevolut({env,repo,authenticate,fetcher:async()=>{throw Error('No provider request allowed');}});
  for(let n=0;n<2;n++){
   const r=await handler(refreshRequest(f.o.id),'synthetic-network');assert.equal(r.status,200);
   const data=await r.json();assert.equal(data[0].state,'uncertain');assert.equal(data[0].provider_lookup,'missing_provider_order');
  }
  assert.deepEqual((await f.db.query('select * from netbud.revolut_intents where id=$1',[f.i.id])).rows,before);
  assert.ok(actions.every(a=>['status','find'].includes(a)));
  for(const table of ['revolut_events','revolut_transactions','payments'])assert.equal((await f.db.query('select count(*)::int n from netbud.'+table)).rows[0].n,0);
  assert.equal((await f.db.query('select count(*)::int n from netbud.revolut_intents')).rows[0].n,1);
 }finally{await f.db.close();}
});
test('internal lookup must match the authorised intent and order before fetching provider',async()=>{
 let providerCalls=0;
 const intent=crypto.randomUUID(),orderId=crypto.randomUUID();
 const repo={rpc:async(name,args)=>{
  if(name==='netbud_rate')return true;if(name==='netbud_staff')return 'owner';
  if(args.p_action==='status')return [{id:intent,state:'pending'}];
  if(args.p_action==='find')return {id:intent,order_id:crypto.randomUUID(),provider_order:providerId};
  throw Error('Unexpected mutation');
 }};
 const handler=createRevolut({env,repo,authenticate,fetcher:async()=>{providerCalls++;throw Error('Not allowed');}});
 const r=await handler(refreshRequest(orderId),'synthetic-network');assert.equal(r.status,409);
 assert.equal(providerCalls,0);
});
