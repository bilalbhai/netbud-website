import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {database,actors} from './database.mjs';
import {createAdmin} from '../src/admin.mjs';
import {dispatchLaunchMail,MockLaunchSender} from '../src/launch-email.mjs';
test('owner composition is auditable, scoped, idempotent and delivered only after provider confirmation',async()=>{
 const {db,repo}=await database();
 try{
  // Seed a synthetic production-shaped record with the ordinary order workflow.
  await db.exec("create function netbud.order_reference(uuid) returns text language sql as 'select ''620221401''::text'");
  const made=await repo.rpc('netbud_create',{p_body:{customer:{name:'Example Customer',email:'customer@example.test',phone:'0491570156'},items:[{product_id:5,quantity:1}],delivery:'pickup'},p_key:crypto.randomUUID(),p_hash:'test'});
  await db.exec('alter table netbud.orders drop constraint orders_test_only_check');
  await db.query('update netbud.orders set test_only=false where id=$1',[made.id]);
  await db.exec(await readFile(new URL('../../supabase/migrations/20261203202043_owner_communications.sql',import.meta.url),'utf8'));
  const request=(actor,action,data,key=null,hash=null)=>repo.rpc('netbud_owner_mail',{p_actor:actor,p_action:action,p_data:data,p_key:key,p_hash:hash});
  const data={order_id:made.id,expected_recipient:'customer@example.test',subject:'Update for your order',body:'Your artwork is ready for review.\nPlease reply.'};
  const key=crypto.randomUUID(),hash='a'.repeat(64);
  await assert.rejects(request(actors.support,'list',{}),{status:403});
  await assert.rejects(request(actors.support,'send',data,key,hash),{status:403});
  await assert.rejects(request(actors.owner,'send',{...data,expected_recipient:'other@example.test'},key,hash),{status:409});
  const first=await request(actors.owner,'send',data,key,hash);
  assert.equal((await request(actors.owner,'send',data,key,hash)).id,first.id);
  await assert.rejects(request(actors.owner,'send',data,key,'b'.repeat(64)),{status:409});
  assert.equal((await request(actors.owner,'list',{order_id:made.id})).rows.filter(x=>x.id===first.id).length,1);
  assert.ok(!(await db.query("select has_function_privilege('authenticated','public.netbud_owner_mail(uuid,text,jsonb,uuid,text)','execute') as ok")).rows[0].ok);
  await db.query("update netbud.outbox set status='expired' where id<>$1",[first.id]);
  // The production wrapper already supplies this context; emulate only that boundary here.
  const productionRepo={rpc:async(name,args)=>{const result=await repo.rpc(name,args);return name==='netbud_launch_context'&&result?{...result,production:true,reference:'620221401'}:result;}};
  await dispatchLaunchMail({repo:productionRepo,sender:{send:async()=>({outcome:'failed'})},enabled:true});
  assert.equal((await request(actors.owner,'list',{status:'failed'})).rows[0].retry_eligible,true);
  await request(actors.owner,'retry',{id:first.id});
  await assert.rejects(request(actors.owner,'retry',{id:first.id}),{status:409});
  const sender=new MockLaunchSender();
  await dispatchLaunchMail({repo:productionRepo,sender,enabled:true});
  const sent=sender.messages.get('netbud-'+first.id);
  assert.equal(sent.to,data.expected_recipient);assert.equal(sent.subject,data.subject);assert.match(sent.text,/NetBud Order #620221401/);
  assert.equal((await request(actors.owner,'list',{status:'accepted'})).rows[0].delivered_at,null);
  await assert.rejects(request(actors.owner,'retry',{id:first.id}),{status:409});
  await repo.rpc('netbud_launch_event',{p_event:'synthetic-delivered',p_provider:'mock-netbud-'+first.id,p_kind:'email.delivered'});
  assert.ok((await request(actors.owner,'list',{status:'delivered'})).rows[0].delivered_at);
 }finally{await db.close();}
});
test('owner mail mutations pass the existing origin and recent MFA gates',async()=>{
 const origin='https://www.netbud.com.au';const data={action:'retry',data:{id:crypto.randomUUID()}};
 for(const [aal,mfaAt,requestOrigin,expected] of [['aal1',Date.now()/1000,origin,'mfa_required'],['aal2',1,origin,'fresh_mfa_required'],['aal2',Date.now()/1000,'https://example.test','origin_denied']]){
  const admin=createAdmin({repo:{rpc(){throw Error('The request must be rejected before any database call');}},authenticate:async()=>({id:actors.owner,aal,mfaAt}),origin});
  await assert.rejects(admin({request:new Request(origin+'/api/admin/communications',{method:'POST',headers:{Origin:requestOrigin}}),body:async()=>data,reply:Response.json}),{code:expected});
 }
});
test('communications uses the authenticated actor and validates HTTP payloads',async()=>{
 const origin='https://www.netbud.com.au';const key=crypto.randomUUID(),orderId=crypto.randomUUID();const calls=[];
 const admin=createAdmin({origin,authenticate:async()=>({id:actors.owner,aal:'aal2',mfaAt:Date.now()/1000}),
  repo:{async rpc(name,data){calls.push({name,data});return {rows:[]};}}});
 const run=(path,data)=>admin({request:new Request(origin+path,{method:data?'POST':'GET',headers:{Origin:origin,'Idempotency-Key':key}}),body:async()=>data,reply:(status,value)=>Response.json(value,{status})});
 const path='/api/admin/communications';
 assert.equal((await run(path+'?status=failed')).status,200);
 const data={order_id:orderId,subject:'NetBud update',body:'Here is your update.\nThanks.',expected_recipient:'customer@example.test'};
 assert.equal((await run(path,{action:'send',data})).status,202);
 assert.equal(calls[1].name,'netbud_owner_mail');assert.equal(calls[1].data.p_actor,actors.owner);
 assert.equal(calls[1].data.p_key,key);assert.match(calls[1].data.p_hash,/^[0-9a-f]{64}$/);
 await assert.rejects(run(path,{action:'send',data:{...data,recipient:'override@example.test'}}),{code:'invalid_input'});
});
