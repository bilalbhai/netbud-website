import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {database,actors,order} from './database.mjs';
const provider='30000000-0000-4000-8000-000000000001',transaction='40000000-0000-4000-8000-000000000001';
const retirement=await readFile(new URL('../review/retire-revolut-creation.sql',import.meta.url),'utf8');
async function fixture(){
 const f=await database();
 for(const file of ['015_revolut_sandbox.sql','016_revolut_sandbox_url.sql','017_revolut_diagnostics.sql','018_revolut_resume_204.sql'])await f.db.exec(await readFile(new URL('../review/'+file,import.meta.url),'utf8'));
 const o=await f.repo.rpc('netbud_create',{p_body:order(),p_key:crypto.randomUUID(),p_hash:'retirement-fixture'});
 await f.repo.rpc('netbud_update',{p_actor:actors.owner,p_order:o.id,p_status:'accepted'});
 const request={order_id:o.id,purpose:'balance',key:crypto.randomUUID(),hash:'retirement-fixture'};
 const i=await f.repo.rpc('netbud_revolut',{p_action:'reserve',p_actor:actors.owner,p_data:request});
 await f.repo.rpc('netbud_revolut',{p_action:'bind',p_data:{intent_id:i.id,provider_order:provider,checkout_url:'https://sandbox-checkout.revolut.com/payment-link/'+provider}});
 await f.repo.rpc('netbud_revolut',{p_action:'reconcile',p_data:{intent_id:i.id,provider_order:provider,amount_cents:i.amount_cents,currency:'AUD',state:'completed',refunded_cents:0,updated_at:new Date().toISOString(),fingerprint:'a'.repeat(64),transactions:[{id:transaction,amount_cents:i.amount_cents}]}});
 const snapshot=async()=>Object.fromEntries(await Promise.all(['revolut_intents','revolut_events','revolut_transactions','payments','audit'].map(async table=>[table,(await f.db.query('select * from netbud.'+table)).rows])));
 const settings=async()=>(await f.db.query("select proacl::text,prosecdef,proconfig,proowner from pg_proc where oid='public.netbud_revolut(text,jsonb,uuid,text)'::regprocedure")).rows[0];
 return {...f,o,i,request,snapshot,settings};
}
test('retirement denies new and replayed reserve before data parsing/writes/provider dispatch; preserves every row',async()=>{
 const f=await fixture();try{
  const before=await f.snapshot(),settings=await f.settings();
  await f.db.exec(retirement);let providerCalls=0;
  const attempt=async data=>{const r=await f.db.query("select public.netbud_revolut('reserve',$1::jsonb,$2::uuid,null)",[data===null?null:JSON.stringify(data),actors.owner]);if(r.rows[0].netbud_revolut?.should_create)providerCalls++;};
  for(const data of [f.request,{...f.request,key:crypto.randomUUID()},null,{order_id:'not-a-uuid'}])await assert.rejects(attempt(data),/revolut_creation_retired/);
  assert.equal(providerCalls,0);assert.deepEqual(await f.snapshot(),before);assert.deepEqual(await f.settings(),settings);
  await assert.rejects(f.db.exec(retirement),/already_retired/);await f.db.exec('rollback');
  assert.deepEqual(await f.snapshot(),before);
 }finally{await f.db.close();}
});
test('historical status, lookup and duplicate event reconciliation remain available without changing records or real revenue',async()=>{
 const f=await fixture();try{
  const status=await f.repo.rpc('netbud_revolut',{p_action:'status',p_actor:actors.owner,p_data:{order_id:f.o.id}}),before=await f.snapshot();
  await f.db.exec(retirement);
  assert.deepEqual(await f.repo.rpc('netbud_revolut',{p_action:'status',p_actor:actors.owner,p_data:{order_id:f.o.id}}),status);
  assert.equal((await f.repo.rpc('netbud_revolut',{p_action:'find',p_data:{intent_id:f.i.id}})).provider_order,provider);
  const result=await f.repo.rpc('netbud_revolut',{p_action:'reconcile',p_data:{intent_id:f.i.id,provider_order:provider,amount_cents:f.i.amount_cents,currency:'AUD',state:'completed',refunded_cents:0,updated_at:new Date().toISOString(),fingerprint:'a'.repeat(64),transactions:[{id:transaction,amount_cents:f.i.amount_cents}]}});
  assert.equal(result.duplicate,true);assert.deepEqual(await f.snapshot(),before);assert.equal(before.payments.length,0);
 }finally{await f.db.close();}
});
test('retirement retains service-only RPC grants and private-table RLS/role restrictions',async()=>{
 const f=await fixture();try{
  await f.db.exec(retirement);
  for(const role of ['anon','authenticated']){
   assert.equal((await f.db.query("select has_function_privilege($1,'public.netbud_revolut(text,jsonb,uuid,text)','EXECUTE') as allowed",[role])).rows[0].allowed,false);
   await f.db.exec('set role '+role);try{await assert.rejects(f.db.query("select public.netbud_revolut('status','{}'::jsonb)"),/permission denied/);await assert.rejects(f.db.query('select * from netbud.revolut_intents'),/permission denied/);}finally{await f.db.exec('reset role');}
  }
  assert.equal((await f.db.query("select has_function_privilege('service_role','public.netbud_revolut(text,jsonb,uuid,text)','EXECUTE') as allowed")).rows[0].allowed,true);
  assert.ok((await f.db.query("select relrowsecurity from pg_class where oid in ('netbud.revolut_intents'::regclass,'netbud.revolut_events'::regclass,'netbud.revolut_transactions'::regclass)")).rows.every(r=>r.relrowsecurity));
 }finally{await f.db.close();}
});
