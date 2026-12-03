import test from 'node:test';
import assert from 'node:assert/strict';
import {supabaseRepository} from '../src/repository.mjs';
import {createRevolut} from '../src/revolut.mjs';
const origin='https://netbud-staging.pages.dev';
const env={ENVIRONMENT:'staging',APP_ORIGIN:origin,REVOLUT_SANDBOX_APPROVED:'true',SUPABASE_URL:'https://synthetic.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'PRIVATE_SYNTHETIC',REVOLUT_MERCHANT_API_BASE_URL:'https://sandbox-merchant.revolut.com/',REVOLUT_MERCHANT_API_KEY:'synthetic-key',RATE_LIMIT_HMAC_SECRET:'r'.repeat(64)};
const oid='10000000-0000-4000-8000-000000000001',iid='20000000-0000-4000-8000-000000000001',pid='30000000-0000-4000-8000-000000000001';
const auth=async()=>({id:oid,aal:'aal2',mfaAt:Date.now()/1000});
function setup({diagnosticStatus=204,existing=false}={}){
 const actions=[],diagnostics=[];let providerCalls=0;
 const repo=supabaseRepository(env,async(url,init)=>{
  if(url.endsWith('/netbud_rate'))return Response.json(true);
  if(url.endsWith('/netbud_staff'))return Response.json('owner');
  const body=JSON.parse(init.body);
  if(url.endsWith('/netbud_revolut_diagnostic')){
   diagnostics.push(body);return diagnosticStatus===204?new Response(null,{status:204}):Response.json({code:'42501',message:'denied'},{status:diagnosticStatus});
  }
  actions.push(body.p_action);
  if(body.p_action==='reserve')return Response.json({id:iid,order_id:oid,amount_cents:3900,state:'dispatching',should_create:!existing});
  if(['bind','uncertain'].includes(body.p_action))return Response.json({recorded:true});
  throw Error('Unexpected mutation');
 });
 const handler=createRevolut({env,repo,authenticate:auth,fetcher:async(url,options)=>{
  providerCalls++;assert.equal(options.method,'POST');const input=JSON.parse(options.body);
  assert.equal(input.amount,3900);assert.equal(input.currency,'AUD');
  return Response.json({id:pid,amount:3900,currency:'AUD',metadata:input.metadata,checkout_url:'https://sandbox-checkout.revolut.com/payment-link/'+pid});
 }});
 const run=()=>handler(new Request(origin+'/api/admin/revolut/checkout',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify({order_id:oid,purpose:'balance'})}),'synthetic-network');
 return {run,actions,diagnostics,count:()=>providerCalls};
}
test('successful void RPC 204 does not parse JSON and checkout reaches provider once',async()=>{
 const f=setup();const r=await f.run();assert.equal(r.status,201);assert.equal(f.count(),1);
 assert.deepEqual(f.actions,['reserve','bind']);assert.equal(f.diagnostics[0].p_stage,'create_started');
 assert.ok(f.diagnostics.some(x=>x.p_stage==='provider_response'&&x.p_http_status===200));
});
test('204 remains invalid for data-returning RPCs and malformed JSON is not success',async()=>{
 const noContent=supabaseRepository(env,async()=>new Response(null,{status:204}));
 await assert.rejects(noContent.rpc('netbud_revolut',{}),/backend_unavailable/);
 await assert.rejects(noContent.rpc('netbud_rate',{}),/backend_unavailable/);
 const malformed=supabaseRepository(env,async()=>new Response('',{status:200}));
 await assert.rejects(malformed.rpc('netbud_revolut_diagnostic',{}),/backend_unavailable/);
});
test('failed diagnostic logging prevents provider call but cannot skip uncertainty recording',async()=>{
 const f=setup({diagnosticStatus:403});const r=await f.run();assert.equal(r.status,503);
 assert.equal(f.count(),0);assert.deepEqual(f.actions,['reserve','uncertain']);
 assert.equal(JSON.stringify(await r.json()).includes('PRIVATE'),false);
});
test('existing dispatching intent is not silently retried after deploying transport fix',async()=>{
 const f=setup({existing:true});const r=await f.run();assert.equal(r.status,202);
 assert.equal(f.count(),0);assert.deepEqual(f.actions,['reserve']);
 assert.equal((await r.json()).state,'dispatching');
});
