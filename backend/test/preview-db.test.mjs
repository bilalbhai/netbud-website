import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {database} from './database.mjs';
test('preview migration, guest reservation, idempotency, private capability and server price',async()=>{
 const {db,repo}=await database();
 try{
  await db.exec('alter table auth.users add email text,add email_confirmed_at timestamptz,add deleted_at timestamptz,add banned_until timestamptz');
  for(const file of ['021_production_boundary.sql','022_customer_passwordless.sql','023_stripe_live.sql','homepage_preview.sql'])await db.exec(await readFile(new URL('../review/'+file,import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../../supabase/migrations/20261203093837_owner_communication_notifications.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../../supabase/migrations/20261205042556_customer_quote_deposit_options.sql',import.meta.url),'utf8'));
  await db.exec("update netbud.production_readiness set email_verified=true,bot_verified=true,recovery_verified=true,business_verified=true,intake_enabled=true;update netbud.stripe_live_policy set enabled=true;update netbud.products set tax_class='taxable'");
  const args={p_action:'create',p_data:{name:'Synthetic',email:'preview@example.invalid',phone:'',communication:'email',requirements:{},key:crypto.randomUUID(),hash:'request'},p_hash:'a'.repeat(64)};
  const a=await repo.rpc('netbud_preview',args);assert.equal(a.amount_cents,5000);assert.equal(a.should_create,true);assert.match(a.reference,/^NB-/);
  const b=await repo.rpc('netbud_preview',args);assert.equal(b.id,a.id);assert.equal(b.should_create,false);
  await assert.rejects(repo.rpc('netbud_preview',{...args,p_hash:'b'.repeat(64)}));
  await assert.rejects(repo.rpc('netbud_preview',{p_action:'status',p_data:{order_id:a.order_id},p_hash:'b'.repeat(64)}));
  assert.equal((await repo.rpc('netbud_preview',{p_action:'status',p_data:{order_id:a.order_id},p_hash:args.p_hash})).amount_cents,5000);
  const canonical={attempt_id:a.id,checkout_session:'cs_live_'+a.id.replaceAll('-',''),amount_total:5000,currency:'aud',livemode:true,metadata:{netbud_payment_attempt:a.id,netbud_order:a.order_id},state:'paid',refunded_cents:0,refunds:[],payment_intent:'pi_'+a.id.replaceAll('-',''),payment_intent_status:'succeeded',payment_intent_amount:5000,payment_intent_currency:'aud',event_id:'evt_'+crypto.randomUUID().replaceAll('-',''),event_type:'checkout.session.completed',event_created:Math.floor(Date.now()/1000)};
  await repo.rpc('netbud_stripe_live',{p_action:'reconcile',p_data:canonical});await repo.rpc('netbud_stripe_live',{p_action:'reconcile',p_data:canonical});
  assert.equal((await repo.rpc('netbud_preview',{p_action:'status',p_data:{order_id:a.order_id},p_hash:args.p_hash})).stage,'awaiting_business_information');
  assert.equal((await db.query('select count(*)::int n from netbud.stripe_live_receipts')).rows[0].n,1);
  const createWebsite=()=>repo.rpc('netbud_create',{p_body:{customer:{name:'Synthetic',email:args.p_data.email,phone:'0400000000'},items:[{product_id:1,quantity:1}],delivery:'none'},p_key:crypto.randomUUID(),p_hash:crypto.randomUUID()});
  const website=await createWebsite(),other=await createWebsite();
  const draft=async target=>{const item=(await db.query('select id from netbud.order_items where order_id=$1',[target.id])).rows[0].id;return repo.rpc('netbud_admin_write',{p_actor:'10000000-0000-4000-8000-000000000001',p_action:'quote_draft',p_data:{order_id:target.id,item_id:item,amount_cents:60000,deposit_cents:10000,scope:'Synthetic website scope',milestones:[],validity_days:14},p_key:crypto.randomUUID(),p_hash:crypto.randomUUID()});};
  const q=await draft(website);assert.equal((await db.query('select total_cents from netbud.quote_versions where id=$1',[q.version_id])).rows[0].total_cents,55000);
  const q2=await draft(other);assert.equal((await db.query('select total_cents from netbud.quote_versions where id=$1',[q2.version_id])).rows[0].total_cents,60000);
  assert.equal((await db.query('select count(*)::int n from netbud.homepage_credits')).rows[0].n,1);
  await repo.rpc('netbud_admin_write',{p_actor:'10000000-0000-4000-8000-000000000001',p_action:'preview_update',p_data:{order_id:a.order_id,stage:'design_in_progress',message:'Your personalised design is underway.'},p_key:crypto.randomUUID(),p_hash:'update'});
  assert.equal((await repo.rpc('netbud_preview',{p_action:'status',p_data:{order_id:a.order_id},p_hash:args.p_hash})).stage,'design_in_progress');
  const owner=await repo.rpc('netbud_admin_read',{p_actor:'10000000-0000-4000-8000-000000000001',p_resource:'order',p_query:{id:a.order_id}});assert.equal(owner.homepage_preview.communication,'email');
  const user='10000000-0000-4000-8000-000000000005',session=crypto.randomUUID();
  await db.query('update auth.users set email=$1,email_confirmed_at=now() where id=$2',[args.p_data.email,user]);await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[session,user]);
  const principal={p_user:user,p_session:session,p_hash:'c'.repeat(64),p_email:args.p_data.email};
  await repo.rpc('netbud_customer_auth',{p_action:'enrol',...principal});
  const history=await repo.rpc('netbud_customer_auth',{p_action:'orders',...principal});assert.ok(history.orders.some(o=>o.id===a.order_id&&o.homepage_preview.stage==='design_in_progress'));
  await repo.rpc('netbud_admin_write',{p_actor:'10000000-0000-4000-8000-000000000001',p_action:'quote_prepare',p_data:{order_id:website.id,version_id:q.version_id},p_key:crypto.randomUUID(),p_hash:'prepare'});
  await repo.rpc('netbud_customer_auth',{p_action:'accept_quote',...principal,p_order:q.version_id});
  await repo.rpc('netbud_customer_auth',{p_action:'accept_quote',...principal,p_order:q.version_id});
  assert.equal((await db.query('select count(*)::int n from netbud.quote_acceptances where quote_version_id=$1',[q.version_id])).rows[0].n,1);
  assert.equal((await db.query("select count(*)::int n from netbud.outbox where message_type='owner_quote_accepted' and order_id=$1",[website.id])).rows[0].n,1);
  await repo.rpc('netbud_admin_write',{p_actor:'10000000-0000-4000-8000-000000000001',p_action:'accept',p_data:{order_id:website.id},p_key:crypto.randomUUID(),p_hash:'accept'});
  const item=(await db.query('select id from netbud.order_items where order_id=$1',[website.id])).rows[0].id;
  const readDeposits=async()=> (await repo.rpc('netbud_customer_auth',{p_action:'orders',...principal,p_order:website.id})).orders[0].deposit_options;
  assert.deepEqual(await readDeposits(),[{item_id:item,name:'Business Website',amount_cents:5000}]);
  const reserve=(purpose,extra={})=>repo.rpc('netbud_stripe_live',{p_action:'reserve',...principal,p_data:{order_id:website.id,purpose,key:crypto.randomUUID(),hash:crypto.randomUUID(),...extra}});
  const deposit=await reserve('deposit',{item_id:item});
  assert.equal(deposit.amount_cents,5000);
  await repo.rpc('netbud_stripe_live',{p_action:'reconcile',p_data:{
   ...canonical,attempt_id:deposit.id,checkout_session:'cs_live_crediteddeposit',event_id:'evt_crediteddeposit',
   payment_intent:'pi_crediteddeposit',metadata:{netbud_payment_attempt:deposit.id,netbud_order:website.id}
  }});
  const balance=await reserve('balance');
  assert.equal(balance.amount_cents,50000);
  assert.deepEqual(await readDeposits(),[]);
  await db.query('update netbud.homepage_previews set requirements=$1 where order_id=$2',[JSON.stringify({business_name:'Synthetic business'}),a.order_id]);
  await db.query('update netbud.homepage_previews set requirements=$1 where order_id=$2',[JSON.stringify({business_name:'Synthetic business'}),a.order_id]);
  assert.equal((await db.query("select count(*)::int n from netbud.outbox where message_type='owner_requirements_received' and order_id=$1",[a.order_id])).rows[0].n,1);
  await repo.rpc('netbud_stripe_live',{p_action:'reconcile',p_data:{...canonical,state:'refunded',refunded_cents:5000,refunds:[{id:'re_syntheticpreview',payment_intent:canonical.payment_intent,currency:'aud',amount:5000,status:'succeeded'}],event_id:'evt_refundpreview'}});
  await assert.rejects(reserve('balance'),{status:409});
  const postRefund=await createWebsite(),q3=await draft(postRefund);assert.equal((await db.query('select total_cents from netbud.quote_versions where id=$1',[q3.version_id])).rows[0].total_cents,60000);
  for(const table of ['homepage_previews','homepage_credits'])for(const role of ['anon','authenticated','service_role'])assert.equal((await db.query("select has_table_privilege($1,$2,'select') ok",[role,'netbud.'+table])).rows[0].ok,false);
 }finally{await db.close();}
});
