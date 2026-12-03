import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {database,actors} from './database.mjs';
const oid='a40d46d7-c5a1-4db9-8289-2756f9dbaddb',old='cd2dbe7b-6da0-48c7-bd26-ec09aeed371e',current='e8cd1ab2-5d91-47b6-a754-279dca86cded';
async function fixture(){
 const f=await database();
 for(const file of ['015_revolut_sandbox.sql','016_revolut_sandbox_url.sql','017_revolut_diagnostics.sql','018_revolut_resume_204.sql'])await f.db.exec(await readFile(new URL('../review/'+file,import.meta.url),'utf8'));
 await f.db.exec(`insert into netbud.customers(id,email,name,phone) values('00000000-0000-4000-8000-000000000001','transport-resume@example.test','Synthetic','0000000000');
 insert into netbud.orders(id,customer_id,idempotency_key,request_hash,status,total_cents,shipping_cents,delivery) values('${oid}','00000000-0000-4000-8000-000000000001',gen_random_uuid(),'fixture','accepted',3900,0,'pickup');
 insert into netbud.order_items(order_id,product_id,quantity,snapshot,amount_cents) values('${oid}',5,1,'{}',3900);
 insert into netbud.revolut_intents(id,order_id,purpose,request_key,request_hash,amount_cents,state,created_at) values('${old}','${oid}','balance',gen_random_uuid(),'fixture',3900,'failed',now()-interval '1 hour'),('${current}','${oid}','balance',gen_random_uuid(),'fixture',3900,'uncertain',now());
 insert into netbud.audit(action,order_id,metadata) values('revolut_uncertain_closed_no_provider','${oid}',jsonb_build_object('intent_id','${old}')),('revolut_recovery_build_verified','${oid}','{}'),('revolut_dispatch_resume_approved','${oid}',jsonb_build_object('intent_id','${current}','amount_cents',3900)),('revolut_dispatch_resume_claimed','${oid}',jsonb_build_object('intent_id','${current}','amount_cents',3900));`);
 await f.repo.rpc('netbud_revolut_diagnostic',{p_intent:current,p_stage:'create_failed',p_error_code:'transport_error'});
 return {...f,reserve:(actor=actors.owner)=>f.repo.rpc('netbud_revolut',{p_action:'reserve',p_actor:actor,p_data:{order_id:oid,purpose:'balance',key:crypto.randomUUID(),hash:'fixture'}}),approve:()=>f.db.exec(readSQL)};
}
const readSQL=await readFile(new URL('../review/proposed-transport-continuation.sql',import.meta.url),'utf8');
test('proposed transport recovery grants exactly one same-intent claim, preserves prior claim and prevents third intent',async()=>{
 const f=await fixture();try{
  assert.equal((await f.reserve()).should_create,false);
  await f.approve();
  for(const role of ['anon','authenticated'])assert.equal((await f.db.query("select has_function_privilege($1,'public.netbud_revolut(text,jsonb,uuid,text)','EXECUTE') as allowed",[role])).rows[0].allowed,false);
  assert.equal((await f.db.query("select has_function_privilege('service_role','public.netbud_revolut(text,jsonb,uuid,text)','EXECUTE') as allowed")).rows[0].allowed,true);
  const results=await Promise.all([f.reserve(),f.reserve()]);
  assert.equal(results.filter(r=>r.should_create).length,1);assert.ok(results.every(r=>r.id===current));
  assert.equal((await f.reserve()).should_create,false);
  for(const action of ['revolut_dispatch_resume_claimed','revolut_transport_resume_claimed'])assert.equal((await f.db.query('select count(*)::int n from netbud.audit where action=$1',[action])).rows[0].n,1);
  assert.equal((await f.db.query('select count(*)::int n from netbud.revolut_intents')).rows[0].n,2);
  assert.equal((await f.db.query('select state from netbud.revolut_intents where id=$1',[current])).rows[0].state,'uncertain');
  assert.equal((await f.db.query('select count(*)::int n from netbud.payments')).rows[0].n,0);
  await assert.rejects(f.approve(),/already_patched/);await f.db.exec('rollback');
  await f.db.query("update netbud.revolut_intents set state='failed' where id=$1",[current]);
  await assert.rejects(f.reserve(),/sandbox_recovery_limit/);
 }finally{await f.db.close();}
});
test('new diagnostic evidence and non-owner access prevent claiming proposed recovery',async()=>{
 const f=await fixture();try{
  await f.approve();await assert.rejects(f.reserve(actors.designer),/access_denied/);
  await f.repo.rpc('netbud_revolut_diagnostic',{p_intent:current,p_stage:'provider_response',p_http_status:200});
  assert.equal((await f.reserve()).should_create,false);
  assert.equal((await f.db.query("select count(*)::int n from netbud.audit where action='revolut_transport_resume_claimed'")).rows[0].n,0);
  assert.equal((await f.db.query("select count(*)::int n from netbud.revolut_intents")).rows[0].n,2);
 }finally{await f.db.close();}
});
