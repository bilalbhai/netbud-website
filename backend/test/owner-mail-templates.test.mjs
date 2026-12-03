import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {database,actors,order} from './database.mjs';
import {dispatchLaunchMail,MockLaunchSender,previewCustomerMail} from '../src/launch-email.mjs';
import {createAdmin} from '../src/admin.mjs';

const draft={subject:'Thanks for your order {{order_number}}',body:'Welcome to NetBud.\n\n{{message}}'};
test('owner can version, publish and restore templates without changing queued emails',async()=>{
 const {db,repo}=await database();
 try{
  await db.exec("alter table auth.users add email text,add email_confirmed_at timestamptz; create table netbud.customer_accounts(user_id uuid primary key,contact_id uuid,verified_email text); create function netbud.order_reference(uuid) returns text language sql as 'select ''620221401''::text'");
  await db.query("update auth.users set email='bilal@netbud.com.au',email_confirmed_at=now() where id=$1",[actors.owner]);
  for(const file of ['20261203202043_owner_communications.sql','20261203222639_owner_mail_templates.sql','20261203223024_customer_fulfilment_notifications.sql','20261203223750_owner_customer_mail_scope.sql','20261203224123_recorded_mail_subjects.sql']){
   await db.exec(await readFile(new URL('../../supabase/migrations/'+file,import.meta.url),'utf8'));
  }
  const run=(action,data={},key=null,kind='order_received',actor=actors.owner)=>repo.rpc('netbud_mail_templates',{
   p_actor:actor,p_action:action,p_kind:kind,p_data:data,p_key:key
  });
  await assert.rejects(run('list',{},null,'order_received',actors.support),{status:403});
  await assert.rejects(run('draft',{...draft,body:'{{password}}'},crypto.randomUUID()),{status:400});
  const key=crypto.randomUUID();
  const saved=await run('draft',draft,key);
  assert.equal((await run('draft',draft,key)).id,saved.id);
  await assert.rejects(run('draft',{...draft,body:'Changed {{message}}'},key),{status:409});
  assert.equal((await run('list')).published,null);
  await run('publish',{version:saved.id,expected:null});
  await assert.rejects(run('publish',{version:null,expected:null}),{status:409});
  const current=await repo.rpc('netbud_create',{p_body:order(),p_key:crypto.randomUUID(),p_hash:'fixture-one'});
  await run('publish',{version:null,expected:saved.id});
  const next=await repo.rpc('netbud_create',{p_body:order(),p_key:crypto.randomUUID(),p_hash:'fixture-two'});
  const versions=(await db.query("select order_id,mail_template_version from netbud.outbox where message_type='order_received'")).rows;
  assert.equal(versions.find(v=>v.order_id===current.id).mail_template_version,saved.id);
  assert.equal(versions.find(v=>v.order_id===next.id).mail_template_version,null);
  assert.equal((await run('list')).versions[0].id,saved.id);
  assert.equal((await run('publish',{version:saved.id,expected:null})).published,saved.id);
  await assert.rejects(run('test',{subject:'Preview',body:'Sample',expected_recipient:'wrong@example.test'},crypto.randomUUID()),{status:403});
  const testKey=crypto.randomUUID();
  const data={subject:'Preview',body:'Example only',expected_recipient:'bilal@netbud.com.au'};
  const delivery=await run('test',data,testKey);
  await db.exec('alter table netbud.orders drop constraint orders_test_only_check');
  await db.query('update netbud.orders set test_only=false where id=$1',[current.id]);
  const shipment=(await db.query("insert into netbud.deliveries(order_id,status,carrier,internal_notes) values($1,'ready','Australia Post','Private note') returning id",[current.id])).rows[0].id;
  await db.query("update netbud.deliveries set status='shipped',tracking='SYNTHETIC001' where id=$1",[shipment]);
  await db.query("update netbud.deliveries set status='shipped',tracking='SYNTHETIC001' where id=$1",[shipment]);
  const correction={p_actor:actors.owner,p_shipment:shipment,p_order:current.id,p_previous:'SYNTHETIC001',p_tracking:'SYNTHETIC002'};
  await assert.rejects(repo.rpc('netbud_correct_tracking',{...correction,p_actor:actors.fulfilment}),{status:403});
  assert.equal((await repo.rpc('netbud_correct_tracking',correction)).changed,true);
  assert.equal((await repo.rpc('netbud_correct_tracking',correction)).changed,false);
  await assert.rejects(repo.rpc('netbud_correct_tracking',{...correction,p_tracking:'SYNTHETIC003'}),{status:409});
  const snapshots=(await db.query('select customer_message from netbud.milestone_mail')).rows;
  assert.equal(snapshots.length,3);assert.ok(snapshots.some(row=>row.customer_message.includes('auspost.com.au/mypost/track/#/details/SYNTHETIC001')));
  assert.ok(snapshots.every(row=>!row.customer_message.includes('Private note')));
  assert.equal((await run('test',data,testKey)).id,delivery.id);
  await db.query("insert into netbud.customer_accounts values($1,null,'customer@example.test'),($2,null,'other@example.test')",[actors.stranger,crypto.randomUUID()]);
  const history=action=>repo.rpc('netbud_owner_mail',{p_actor:actors.owner,p_action:action,p_data:{customer_id:actors.stranger}});
  assert.equal((await history('customer')).rows[0].id,current.id);
  assert.ok((await history('list')).rows.every(item=>item.recipient==='customer@example.test'));
  const milestone=(await db.query('select id from netbud.milestone_mail limit 1')).rows[0].id;
  await db.query("update netbud.outbox set status='failed',first_attempt_at=now(),attempts=1 where id=$1",[milestone]);
  assert.equal((await history('list')).rows.find(item=>item.id===milestone).retry_eligible,true);
  await repo.rpc('netbud_owner_mail',{p_actor:actors.owner,p_action:'retry',p_data:{id:milestone}});
  assert.equal((await db.query('select status from netbud.outbox where id=$1',[milestone])).rows[0].status,'queued');
  await db.query("update netbud.outbox set status='expired' where id<>$1",[delivery.id]);
  const sender=new MockLaunchSender();
  await dispatchLaunchMail({repo,sender,enabled:true,recordDelivery:true});
  const recorded=sender.messages.get('netbud-'+delivery.id);
  assert.equal(recorded.to,'bilal@netbud.com.au');
  assert.match(recorded.subject,/^\[Test\]/);
  assert.equal((await db.query('select dispatch_subject from netbud.outbox where id=$1',[delivery.id])).rows[0].dispatch_subject,recorded.subject);
  assert.equal((await run('list')).tests[0].status,'accepted');
  assert.equal((await run('list')).tests[0].delivered_at,null);
  assert.equal((await db.query("select has_function_privilege('authenticated','public.netbud_mail_templates(uuid,text,text,jsonb,uuid)','execute') as ok")).rows[0].ok,false);
 }finally{await db.close();}
});
test('editable copy preserves the mandatory order review and factual payment content',()=>{
 const rendered=previewCustomerMail('order_received',draft);
 assert.equal(rendered.subject,'Thanks for your order #620221401');
 assert.match(rendered.text,/next 24 hours/);
 assert.match(rendered.text,/Payment is awaiting verification or completion/);
 assert.throws(()=>previewCustomerMail('order_received',{...draft,body:'No canonical content'}));
 assert.throws(()=>previewCustomerMail('email_otp',draft),{code:'invalid_input'});
});
test('template endpoints retain the MFA boundary and render only synthetic test data',async()=>{
 const origin='https://www.netbud.com.au';let call;
 const run=(mfaAt)=>createAdmin({origin,authenticate:async()=>({id:actors.owner,aal:'aal2',mfaAt}),repo:{
  async rpc(name,args){call={name,args};return {id:crypto.randomUUID()};}
 }})({
  request:new Request(origin+'/api/admin/mail-templates',{method:'POST',headers:{Origin:origin,'Idempotency-Key':crypto.randomUUID()}}),
  body:async()=>({action:'test',kind:'order_received',data:{...draft,expected_recipient:'bilal@netbud.com.au'}}),
  reply:(status,data)=>Response.json(data,{status})
 });
 await assert.rejects(run(1),{code:'fresh_mfa_required'});
 assert.equal((await run(Date.now()/1000)).status,202);
 assert.equal(call.name,'netbud_mail_templates');assert.equal(call.args.p_actor,actors.owner);
 assert.match(call.args.p_data.body,/Example business card/);
});
