import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {database,actors} from './database.mjs';
import {createRevolut} from '../src/revolut.mjs';
const oid='a40d46d7-c5a1-4db9-8289-2756f9dbaddb',old='cd2dbe7b-6da0-48c7-bd26-ec09aeed371e',current='e8cd1ab2-5d91-47b6-a754-279dca86cded';
test('reviewed continuation uses the same intent once, requires approval and retains the no-third-intent guard',async()=>{
 const {db,repo}=await database();try{
  for(const f of ['015_revolut_sandbox.sql','016_revolut_sandbox_url.sql','017_revolut_diagnostics.sql','018_revolut_resume_204.sql'])await db.exec(await readFile(new URL('../review/'+f,import.meta.url),'utf8'));
  await db.exec(`insert into netbud.customers(id,email,name,phone) values('00000000-0000-4000-8000-000000000001','resume@example.test','Synthetic','0000000000');
   insert into netbud.orders(id,customer_id,idempotency_key,request_hash,status,total_cents,shipping_cents,delivery) values('${oid}','00000000-0000-4000-8000-000000000001',gen_random_uuid(),'fixture','accepted',3900,0,'pickup');
   insert into netbud.order_items(order_id,product_id,quantity,snapshot,amount_cents) values('${oid}',5,1,'{}',3900);
   insert into netbud.revolut_intents(id,order_id,purpose,request_key,request_hash,amount_cents,state,created_at) values('${old}','${oid}','balance',gen_random_uuid(),'fixture',3900,'failed',now()-interval '1 hour'),('${current}','${oid}','balance',gen_random_uuid(),'fixture',3900,'dispatching',now());
   insert into netbud.audit(action,order_id,metadata) values('revolut_uncertain_closed_no_provider','${oid}',jsonb_build_object('intent_id','${old}')),('revolut_recovery_build_verified','${oid}','{}');`);
  const origin='https://netbud-staging.pages.dev';let creates=0;
  const handler=createRevolut({env:{ENVIRONMENT:'staging',APP_ORIGIN:origin,REVOLUT_SANDBOX_APPROVED:'true',REVOLUT_MERCHANT_API_BASE_URL:'https://sandbox-merchant.revolut.com/',REVOLUT_MERCHANT_API_KEY:'synthetic-only',RATE_LIMIT_HMAC_SECRET:'r'.repeat(64)},repo,
   authenticate:async()=>({id:actors.owner,aal:'aal2',mfaAt:Date.now()/1000}),fetcher:async(url,options)=>{
    creates++;assert.equal(options.method,'POST');const data=JSON.parse(options.body);assert.equal(data.metadata.netbud_payment_intent,current);
    return Response.json({id:'20000000-0000-4000-8000-000000000001',amount:3900,currency:'AUD',metadata:data.metadata,checkout_url:'https://sandbox-checkout.revolut.com/payment-link/20000000-0000-4000-8000-000000000001'});
   }});
  const click=()=>handler(new Request(origin+'/api/admin/revolut/checkout',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify({order_id:oid,purpose:'balance'})}),'synthetic-network');
  assert.equal((await click()).status,202);assert.equal(creates,0);
  await repo.rpc('netbud_revolut_diagnostic',{p_intent:current,p_stage:'create_started'});
  await repo.rpc('netbud_revolut_diagnostic',{p_intent:current,p_stage:'create_failed',p_error_code:'backend_unavailable'});
  await db.exec(await readFile(new URL('../review/approve-existing-intent-resume.sql',import.meta.url),'utf8'));
  const results=await Promise.all([click(),click()]);assert.ok(results.some(r=>r.status===201));assert.equal(creates,1);
  assert.equal((await click()).status,200);assert.equal(creates,1);
  assert.equal((await db.query('select count(*)::int n from netbud.revolut_intents')).rows[0].n,2);
  assert.equal((await db.query('select state from netbud.revolut_intents where id=$1',[old])).rows[0].state,'failed');
  assert.equal((await db.query("select count(*)::int n from netbud.audit where action='revolut_dispatch_resume_claimed'")).rows[0].n,1);
  // Even after a failed replacement, the original one-replacement guard remains.
  await db.query("update netbud.revolut_intents set state='failed' where id=$1",[current]);
  assert.equal((await click()).status,409);assert.equal(creates,1);
 }finally{await db.close();}
});
