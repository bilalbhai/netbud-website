import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {database,actors,order} from './database.mjs';
import {renderMail} from '../src/launch-email.mjs';
let db,repo;
const A=actors.stranger,B='10000000-0000-4000-8000-000000000006',S='20000000-0000-4000-8000-000000000001',T='20000000-0000-4000-8000-000000000002';
const principals={a:{p_user:A,p_session:S,p_email:'synthetic-a@example.invalid',p_hash:'a'.repeat(64)},b:{p_user:B,p_session:T,p_email:'synthetic-b@example.invalid',p_hash:'b'.repeat(64)}};
const rpc=(action,data,principal)=>repo.rpc('netbud_stripe_live',{p_action:action,p_data:data,...(typeof principal==='string'?principals[principal]:principal||{})});
const key=()=>crypto.randomUUID();
async function create(who='a',extra={}){return repo.rpc('netbud_customer_create',{...principals[who],p_body:{...order(principals[who].p_email),...extra},p_key:key(),p_request_hash:key()});}
const reserve=(o,extra={},who='a')=>rpc('reserve',{order_id:o.id,purpose:'balance',key:key(),hash:key(),...extra},who);
const session=a=>'cs_live_'+a.id.replaceAll('-','');
const canonical=(a,extra={})=>({attempt_id:a.id,checkout_session:session(a),amount_total:a.amount_cents,currency:'aud',livemode:true,metadata:{netbud_payment_attempt:a.id,netbud_order:a.order_id},state:'paid',refunded_cents:0,refunds:[],payment_intent:'pi_'+a.id.replaceAll('-',''),payment_intent_status:'succeeded',payment_intent_amount:a.amount_cents,payment_intent_currency:'aud',event_id:'evt_'+key().replaceAll('-',''),event_type:'checkout.session.completed',event_created:Math.floor(Date.now()/1000),...extra});
before(async()=>{
 ({db,repo}=await database());
 await db.exec('alter table auth.users add email text,add email_confirmed_at timestamptz,add deleted_at timestamptz,add banned_until timestamptz');
 await db.query('update auth.users set email=$1,email_confirmed_at=now() where id=$2',[principals.a.p_email,A]);
 await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[B,principals.b.p_email]);
 await db.query('insert into auth.sessions(id,user_id) values($1,$2),($3,$4)',[S,A,T,B]);
 for(const name of ['021_production_boundary.sql','022_customer_passwordless.sql','023_stripe_live.sql'])await db.exec(await readFile(new URL('../review/'+name,import.meta.url),'utf8'));
 // Disposable fixture only. No hosted production flags or tax classifications change.
 await db.exec("update netbud.production_readiness set email_verified=true,bot_verified=true,recovery_verified=true,business_verified=true,intake_enabled=true;update netbud.products set tax_class='taxable'");
 for(const principal of Object.values(principals))await repo.rpc('netbud_customer_auth',{p_action:'enrol',...principal});
});
after(async()=>{await db?.close();});

test('LIVE tables are private, RLS enabled and service-role access is restricted to the RPC',async()=>{
 for(const name of ['policy','attempts','events','receipts','refunds','disputes','dispute_updates']){
  const table='netbud.stripe_live_'+name;
  assert.equal((await db.query('select relrowsecurity from pg_class where oid=$1::regclass',[table])).rows[0].relrowsecurity,true);
  for(const role of ['anon','authenticated','service_role'])assert.equal((await db.query("select has_table_privilege($1,$2,'select') ok",[role,table])).rows[0].ok,false);
 }
 for(const role of ['anon','authenticated'])assert.equal((await db.query("select has_function_privilege($1,'public.netbud_stripe_live(text,jsonb,uuid,uuid,text,text)','execute') ok",[role])).rows[0].ok,false);
 assert.equal((await db.query("select has_function_privilege('service_role','public.netbud_stripe_live(text,jsonb,uuid,uuid,text,text)','execute') ok")).rows[0].ok,true);
 for(const fn of ['public.netbud_stripe_live_history(uuid,uuid)','public.netbud_stripe_dispute_review(uuid,jsonb,uuid,text)','public.netbud_launch_context(uuid,uuid)']){
  for(const role of ['anon','authenticated'])assert.equal((await db.query("select has_function_privilege($1,$2,'execute') ok",[role,fn])).rows[0].ok,false);
  assert.equal((await db.query("select has_function_privilege('service_role',$1,'execute') ok",[fn])).rows[0].ok,true);
 }
 assert.equal((await db.query("select has_function_privilege('service_role','public.netbud_launch_context_before_live(uuid,uuid)','execute') ok")).rows[0].ok,false);
 const o=await create();await assert.rejects(reserve(o));assert.equal((await db.query('select count(*)::int n from netbud.stripe_live_attempts')).rows[0].n,0);
 await db.exec('update netbud.stripe_live_policy set enabled=true');
});

test('LIVE reservation derives AUD totals/shipping and permits only verified order ownership',async()=>{
 const o=await create('a',{delivery:'shipping',address:{line1:'1 Synthetic Street',suburb:'Parramatta',state:'NSW',postcode:'2150',country:'AU'}});
 const a=await reserve(o);assert.equal(a.amount_cents,5395);assert.equal(a.should_create,true);
 await assert.rejects(reserve(o,{},'b'));
 await assert.rejects(rpc('reserve',{order_id:o.id,purpose:'balance',key:key(),hash:'bad'},{...principals.a,p_user:actors.owner}));
 await assert.rejects(db.query('update netbud.stripe_live_attempts set amount_cents=1 where id=$1',[a.id]),/immutable_record/);
});

test('duplicate/concurrent clicks return one attempt; uncertainty remains locked without a new provider request',async()=>{
 const o=await create(),data={order_id:o.id,purpose:'balance',key:key(),hash:'same'};
 const [a,b]=await Promise.all([rpc('reserve',data,'a'),rpc('reserve',data,'a')]);assert.equal(a.id,b.id);assert.equal(b.should_create,false);
 await rpc('uncertain',{attempt_id:a.id,error_code:'transport_timeout'});
 const held=await reserve(o);assert.equal(held.id,a.id);assert.equal(held.should_create,false);assert.equal(held.state,'uncertain');
 await assert.rejects(rpc('reserve',{...data,hash:'changed'},'a'));
});

test('LIVE binding rejects sandbox/hostile URLs and permits only its exact session',async()=>{
 const o=await create(),a=await reserve(o),data={...canonical(a),checkout_url:'https://checkout.stripe.com/g/pay/'+session(a)};
 for(const change of [{livemode:false},{checkout_session:'cs_test_synthetic'},{amount_total:1},{checkout_url:'https://checkout.stripe.com.evil.invalid/g/pay/'+session(a)},{checkout_url:'https://checkout.stripe.com/g/pay/cs_live_other'}])await assert.rejects(rpc('bind',{...data,...change}));
 await rpc('bind',data);assert.equal((await rpc('find',{attempt_id:a.id})).state,'open');
});

test('canonical paid credits one real receipt/payment, allocates items, never accepts or fulfils the order',async()=>{
 const o=await create(),a=await reserve(o),data=canonical(a);
 await rpc('reconcile',data);await rpc('reconcile',data);await rpc('reconcile',{...data,event_id:'evt_'+key().replaceAll('-','')});
 assert.equal((await db.query('select count(*)::int n from netbud.stripe_live_receipts where attempt_id=$1',[a.id])).rows[0].n,1);
 assert.equal((await db.query('select count(*)::int n from netbud.payments where order_id=$1',[o.id])).rows[0].n,1);
 assert.equal((await db.query("select count(*)::int n from netbud.outbox where order_id=$1 and message_type='payment_received'",[o.id])).rows[0].n,1);
 assert.equal((await db.query("select count(*)::int n from netbud.outbox where order_id=$1 and message_type='owner_payment_received'",[o.id])).rows[0].n,1);
 const notice=(await db.query("select id from netbud.outbox where order_id=$1 and message_type='payment_received'",[o.id])).rows[0].id;
 await db.query("update netbud.outbox set available_at=now()-interval '1 day' where id=$1",[notice]);const claimed=await repo.rpc('netbud_launch_claim');assert.equal(claimed.id,notice);
 const context=await repo.rpc('netbud_launch_context',{p_id:notice,p_lease:claimed.lease_token});assert.equal(context.payment.verified,true);assert.equal(context.payment.amount_cents,3900);
 const mail=renderMail(claimed,{...context,account_url:'https://netbud-production.pages.dev/account/'});assert.match(mail.text,/not a tax invoice/);assert.match(mail.text,/39\.00/);assert.ok(!mail.text.includes('No online payment link'));
 assert.equal(Number((await db.query('select received from netbud.admin_orders where id=$1',[o.id])).rows[0].received),3900);
 assert.equal((await db.query('select status from netbud.orders where id=$1',[o.id])).rows[0].status,'received');
 const item=(await db.query('select payment_status,fulfilment_status from netbud.order_items where order_id=$1',[o.id])).rows[0];assert.equal(item.payment_status,'paid');assert.equal(item.fulfilment_status,'pending');
 await assert.rejects(db.query("update netbud.order_items set fulfilment_status='processing' where order_id=$1",[o.id]));
 await assert.rejects(reserve(o));
 const stale=await rpc('reconcile',{...data,state:'open',event_id:'evt_'+key().replaceAll('-','')});assert.equal(stale.ignored,true);
});

test('unpaid/pending/amount-mismatched snapshots cannot fabricate revenue; duplicate IDs cannot cross orders',async()=>{
 const o=await create(),a=await reserve(o),data=canonical(a);
 for(const extra of [{livemode:false},{amount_total:1},{payment_intent_amount:1},{payment_intent_status:'processing'},{metadata:{netbud_payment_attempt:a.id,netbud_order:key()}}])await assert.rejects(rpc('reconcile',{...data,...extra}));
 await rpc('reconcile',{...data,state:'pending'});assert.equal((await db.query('select count(*)::int n from netbud.payments where order_id=$1',[o.id])).rows[0].n,0);
 await rpc('reconcile',{...data,event_id:'evt_'+key().replaceAll('-','')});
 const other=await create(),b=await reserve(other);
 await assert.rejects(rpc('reconcile',canonical(b,{payment_intent:data.payment_intent})));
 await assert.rejects(rpc('reconcile',canonical(b,{event_id:data.event_id})));
 assert.equal((await db.query('select count(*)::int n from netbud.payments where order_id=$1',[other.id])).rows[0].n,0);
});

test('independently verified refunds create immutable unique negative records and hold further production/payments',async()=>{
 const o=await create(),a=await reserve(o),data=canonical(a);await rpc('reconcile',data);
 const refund={id:'re_'+key().replaceAll('-',''),payment_intent:data.payment_intent,currency:'aud',amount:1000,status:'succeeded'};
 const updated={...data,refunded_cents:1000,refunds:[refund],event_id:'evt_'+key().replaceAll('-',''),event_type:'charge.refunded'};
 await rpc('reconcile',updated);await rpc('reconcile',{...updated,event_id:'evt_'+key().replaceAll('-','')});
 assert.equal((await db.query('select count(*)::int n from netbud.stripe_live_refunds where attempt_id=$1',[a.id])).rows[0].n,1);
 assert.equal((await db.query("select count(*)::int n from netbud.outbox where order_id=$1 and message_type='payment_refunded'",[o.id])).rows[0].n,2);
 assert.equal(Number((await db.query('select received from netbud.admin_orders where id=$1',[o.id])).rows[0].received),2900);
 await assert.rejects(reserve(o));
 await assert.rejects(db.query('delete from netbud.stripe_live_refunds where attempt_id=$1',[a.id]),/immutable_record/);
 await assert.rejects(rpc('reconcile',{...updated,refunded_cents:1001,event_id:'evt_'+key().replaceAll('-','')}));
 assert.equal((await rpc('reconcile',{...data,event_id:'evt_'+key().replaceAll('-','')})).ignored,true);
});
test('canonical disputes create no receipt or refund, block dispatch and keep history until explicit owner review',async()=>{
 const o=await create(),a=await reserve(o),data={attempt_id:a.id,dispute_id:'du_'+key().replaceAll('-',''),payment_intent:'pi_'+key().replaceAll('-',''),status:'under_review',amount_cents:3900,withdrawn_cents:3900,currency:'aud',livemode:true,event_id:'evt_'+key().replaceAll('-',''),event_type:'charge.dispute.created',event_created:Math.floor(Date.now()/1000)};
 await rpc('dispute',data);assert.equal((await rpc('dispute',data)).duplicate,true);
 assert.equal((await db.query('select count(*)::int n from netbud.payments where order_id=$1',[o.id])).rows[0].n,0);
 await assert.rejects(db.query("insert into netbud.deliveries(order_id,status,tracking) values($1,'shipped','SYNTHETIC123')",[o.id]),/payment_review_required/);
 await assert.rejects(reserve(o));
 const summary=(await db.query('select netbud.payment_summary($1) data',[o.id])).rows[0].data;assert.equal(summary.state,'payment_review');assert.equal(summary.payment_review_required,true);
 await rpc('dispute',{...data,event_id:'evt_'+key().replaceAll('-',''),event_type:'charge.dispute.closed',status:'won',withdrawn_cents:0});
 assert.equal((await db.query('select requires_review from netbud.stripe_live_disputes where dispute_id=$1',[data.dispute_id])).rows[0].requires_review,true);
 const history=await repo.rpc('netbud_stripe_live_history',{p_actor:actors.owner,p_order:o.id});assert.equal(history.disputes[0].history.length,2);
 await assert.rejects(repo.rpc('netbud_stripe_live_history',{p_actor:actors.support,p_order:o.id}));
 const review={p_actor:actors.owner,p_key:key(),p_hash:'same',p_data:{order_id:o.id,dispute:data.dispute_id,event_reference:history.disputes[0].history.at(-1).event_id,evidence:'synthetic-private-owner-review',verified:true}};
 await assert.rejects(repo.rpc('netbud_stripe_dispute_review',{...review,p_actor:actors.support}));
 await assert.rejects(repo.rpc('netbud_stripe_dispute_review',{...review,p_data:{...review.p_data,event_reference:data.event_id}}));
 await repo.rpc('netbud_stripe_dispute_review',review);await repo.rpc('netbud_stripe_dispute_review',review);
 assert.equal((await db.query('select requires_review from netbud.stripe_live_disputes where dispute_id=$1',[data.dispute_id])).rows[0].requires_review,false);
 await rpc('dispute',{...data,event_id:'evt_'+key().replaceAll('-',''),status:'unknown'});
 assert.equal((await db.query('select requires_review from netbud.stripe_live_disputes where dispute_id=$1',[data.dispute_id])).rows[0].requires_review,true);
});
