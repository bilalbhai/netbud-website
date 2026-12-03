import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {database} from './database.mjs';
import {RevolutSandbox} from '../src/revolut.mjs';
const old='cd2dbe7b-6da0-48c7-bd26-ec09aeed371e',oid='a40d46d7-c5a1-4db9-8289-2756f9dbaddb';
const env={ENVIRONMENT:'staging',REVOLUT_MERCHANT_API_BASE_URL:'https://sandbox-merchant.revolut.com/',REVOLUT_MERCHANT_API_KEY:'synthetic-key'};
test('closure is audited; replacement blocked before deployment and limited to one afterwards',async()=>{
 const {db}=await database();try{
  for(const n of ['015_revolut_sandbox.sql','016_revolut_sandbox_url.sql','017_revolut_diagnostics.sql'])await db.exec(await readFile(new URL('../review/'+n,import.meta.url),'utf8'));
  await db.exec(`insert into netbud.customers(id,email,name,phone) values('00000000-0000-4000-8000-000000000001','recovery@example.test','Synthetic','0000000000');
  insert into netbud.orders(id,customer_id,idempotency_key,request_hash,status,total_cents,shipping_cents,delivery) values('${oid}','00000000-0000-4000-8000-000000000001',gen_random_uuid(),'fixture','accepted',3900,0,'pickup');
  insert into netbud.revolut_intents(id,order_id,purpose,request_key,request_hash,amount_cents,state) values('${old}','${oid}','balance',gen_random_uuid(),'fixture',3900,'uncertain');`);
  await db.exec(await readFile(new URL('../review/close-uncertain-sandbox.sql',import.meta.url),'utf8'));
  assert.equal((await db.query('select state from netbud.revolut_intents where id=$1',[old])).rows[0].state,'failed');
  assert.equal((await db.query('select count(*)::int n from netbud.audit')).rows[0].n,1);
  const insert=`insert into netbud.revolut_intents(order_id,purpose,request_key,request_hash,amount_cents) values('${oid}','balance',gen_random_uuid(),'fixture',3900)`;
  await assert.rejects(db.exec(insert),/sandbox_recovery_not_ready/);
  await db.exec(`insert into netbud.audit(action,order_id) values('revolut_recovery_build_verified','${oid}')`);
  await db.exec(insert);await assert.rejects(db.exec(insert),/sandbox_recovery_limit/);
  const next=(await db.query('select id from netbud.revolut_intents where id<>$1',[old])).rows[0].id;
  await db.query("select public.netbud_revolut_diagnostic($1,'provider_response',201)",[next]);
  assert.equal((await db.query("select has_function_privilege('anon','public.netbud_revolut_diagnostic(uuid,text,integer,text,uuid,boolean)','EXECUTE') allowed")).rows[0].allowed,false);
  await assert.rejects(db.query("select public.netbud_revolut_diagnostic($1,'create_failed',null,'secret payload')",[next]),/invalid_input/);
  assert.equal((await db.query('select count(*)::int n from netbud.payments')).rows[0].n,0);
 }finally{await db.close();}
});
test('diagnostics distinguish timeout, HTTP rejection, invalid JSON and URL validation without raw secrets',async()=>{
 const i={id:crypto.randomUUID(),amount_cents:3900};
 for(const mode of ['timeout','rejected','json','url']){
  const events=[];const provider=new RevolutSandbox(env,async()=>{
   if(mode==='timeout')throw new DOMException('private timeout','TimeoutError');
   if(mode==='rejected')return new Response('',{status:401});
   if(mode==='json')return new Response('not json',{status:200});
   return Response.json({id:crypto.randomUUID(),amount:3900,currency:'AUD',metadata:{netbud_payment_intent:i.id},checkout_url:'https://checkout.revolut.com/payment-link/invalid'});
  });
  await assert.rejects(provider.create(i,'https://netbud-staging.pages.dev',async(stage,details)=>events.push({stage,...details})));
  assert.equal(events[0].stage,'create_started');
  assert.equal(JSON.stringify(events).includes('synthetic-key'),false);
  if(mode==='timeout')assert.ok(events.some(e=>e.p_error_code==='transport_timeout'));
  if(mode==='rejected')assert.ok(events.some(e=>e.p_http_status===401));
  if(mode==='json')assert.ok(events.some(e=>e.p_error_code==='invalid_json'));
  if(mode==='url')assert.ok(events.some(e=>e.stage==='provider_order_observed'));
 }
 assert.throws(()=>new RevolutSandbox({...env,REVOLUT_MERCHANT_API_KEY:'key\n'}),/sandbox_key_format_invalid/);
});
