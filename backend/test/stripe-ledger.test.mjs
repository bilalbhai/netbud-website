import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {database,actors,order} from './database.mjs';
const migration=await readFile(new URL('../review/019_stripe_test.sql',import.meta.url),'utf8');
async function setup(){const f=await database();await f.db.exec(migration);return f;}
async function accepted(f,body=order()){
 const o=await f.repo.rpc('netbud_create',{p_body:body,p_key:crypto.randomUUID(),p_hash:'fixture'});
 await f.repo.rpc('netbud_update',{p_actor:actors.owner,p_order:o.id,p_status:'accepted'});return o;
}
const reserve=(f,o,key=crypto.randomUUID(),extra={})=>f.repo.rpc('netbud_stripe',{p_action:'reserve',p_actor:actors.owner,p_data:{order_id:o.id,purpose:'balance',key,hash:'fixture',...extra}});
const session=i=>'cs_test_'+i.id.replaceAll('-','');
const bind=(f,i,extra={})=>f.repo.rpc('netbud_stripe',{p_action:'bind',p_data:{attempt_id:i.id,checkout_session:session(i),checkout_url:'https://checkout.stripe.com/c/pay/'+session(i)+'#fidkdWxOYHwnPyd1blpxYHZxWjA0',amount_total:i.amount_cents,currency:'aud',livemode:false,metadata:{netbud_payment_attempt:i.id,netbud_order:i.order_id},...extra}});
const canonical=(i,extra={})=>({attempt_id:i.id,event_id:'evt_'+crypto.randomUUID().replaceAll('-',''),event_type:'checkout.session.completed',event_created:Math.floor(Date.now()/1000),checkout_session:session(i),amount_total:i.amount_cents,currency:'aud',livemode:false,metadata:{netbud_payment_attempt:i.id,netbud_order:i.order_id},state:'paid',payment_intent:'pi_'+i.id.replaceAll('-',''),payment_intent_status:'succeeded',payment_intent_amount:i.amount_cents,payment_intent_currency:'aud',refunded_cents:0,...extra});
const reconcile=(f,data)=>f.repo.rpc('netbud_stripe',{p_action:'reconcile',p_data:data});

test('Stripe TEST schema enables RLS and restricts tables/RPC; ledger events and receipts are immutable',async()=>{
 const f=await setup();try{
  for(const role of ['anon','authenticated'])assert.equal((await f.db.query("select has_function_privilege($1,'public.netbud_stripe(text,jsonb,uuid,text)','execute') as allowed",[role])).rows[0].allowed,false);
  assert.equal((await f.db.query("select has_function_privilege('service_role','public.netbud_stripe(text,jsonb,uuid,text)','execute') as allowed")).rows[0].allowed,true);
  assert.equal((await f.db.query("select count(*)::int n from pg_class where relnamespace='netbud'::regnamespace and relname like 'stripe_%' and relkind='r' and not relrowsecurity")).rows[0].n,0);
  const o=await accepted(f),i=await reserve(f,o);await reconcile(f,canonical(i));
  for(const table of ['stripe_events','stripe_receipts'])await assert.rejects(f.db.query('delete from netbud.'+table),/immutable/);
  await assert.rejects(f.db.query('update netbud.stripe_attempts set amount_cents=1 where id=$1',[i.id]),/immutable/);
  await assert.rejects(f.db.query("update netbud.stripe_attempts set state='failed' where id=$1",[i.id]),/invalid_transition/);
  const other=await accepted(f,order('receipt-guard@example.test')),unpaid=await reserve(f,other);
  await assert.rejects(f.db.query("update netbud.stripe_attempts set state='paid' where id=$1",[unpaid.id]),/invalid_transition/);
  await assert.rejects(f.db.query("insert into netbud.stripe_receipts(payment_intent,attempt_id,amount_cents) values('pi_wrongamount',$1,1)",[unpaid.id]),/invalid_input/);
 }finally{await f.db.close();}
});

test('shipping totals are authoritative and concurrent duplicate requests share a single stable attempt',async()=>{
 const f=await setup();try{
  const o=await accepted(f,{...order(),delivery:'shipping',address:{country:'AU',line1:'Synthetic',suburb:'Synthetic',state:'NSW',postcode:'2150'}}),key=crypto.randomUUID();
  const i=await reserve(f,o,key,{amount_cents:1});assert.equal(i.amount_cents,5395);assert.equal(i.should_create,true);
  const copies=await Promise.all([reserve(f,o,key),reserve(f,o)]);assert.ok(copies.every(c=>c.id===i.id&&!c.should_create));
  await assert.rejects(reserve(f,o,key,{hash:'changed'}),/idempotency_conflict/);
  await f.repo.rpc('netbud_stripe',{p_action:'uncertain',p_data:{attempt_id:i.id,error_code:'transport_timeout'}});
  assert.equal((await reserve(f,o)).should_create,false);assert.equal((await reserve(f,o)).state,'uncertain');
  assert.equal((await f.db.query('select count(*)::int n from netbud.stripe_attempts')).rows[0].n,1);
 }finally{await f.db.close();}
});

test('owner/verified guest scope, live-order denial and accepted quote requirements enforce access',async()=>{
 const f=await setup();try{
  const a=await accepted(f),b=await accepted(f,order('other@example.test'));
  await f.db.query("insert into netbud.guest_sessions(token_hash,customer_id,expires_at) select 'guest-a',customer_id,now()+interval '1 minute' from netbud.orders where id=$1",[a.id]);
  const guest=(o)=>f.repo.rpc('netbud_stripe',{p_action:'reserve',p_guest_hash:'guest-a',p_data:{order_id:o.id,purpose:'balance',key:crypto.randomUUID(),hash:'fixture'}});
  await assert.rejects(guest(b),/access_denied/);
  await assert.rejects(f.repo.rpc('netbud_stripe',{p_action:'status',p_actor:actors.designer,p_data:{order_id:a.id}}),/access_denied/);
  assert.equal((await guest(a)).amount_cents,3900);
  await assert.rejects(f.db.query('update netbud.orders set test_only=false where id=$1',[b.id]),/orders_test_only_check/);
 }finally{await f.db.close();}
});

test('deposit uses accepted immutable quote and partial TEST funds reduce subsequent TEST balance only',async()=>{
 const f=await setup();try{
  const o=await accepted(f,{...order(),items:[{product_id:1,quantity:1}],delivery:'none'}),item=(await f.db.query('select id from netbud.order_items where order_id=$1',[o.id])).rows[0].id;
  const write=(action,data)=>f.repo.rpc('netbud_admin_write',{p_actor:actors.owner,p_action:action,p_data:{order_id:o.id,item_id:item,...data},p_key:crypto.randomUUID(),p_hash:'fixture'});
  const q=await write('quote_draft',{amount_cents:12000,deposit_cents:2500,scope:'Synthetic agreed scope',milestones:[]});
  await assert.rejects(reserve(f,o),/invalid_transition/);
  await write('quote_prepare',{version_id:q.version_id});await write('quote_accept',{version_id:q.version_id,evidence:'Synthetic written approval'});
  const deposit=await reserve(f,o,crypto.randomUUID(),{purpose:'deposit',item_id:item});assert.equal(deposit.amount_cents,2500);
  await bind(f,deposit);await reconcile(f,canonical(deposit));
  const balance=await reserve(f,o);assert.equal(balance.amount_cents,9500);
  assert.equal((await f.db.query('select received::int from netbud.admin_orders where id=$1',[o.id])).rows[0].received,0);
  assert.equal((await f.db.query('select count(*)::int n from netbud.payments')).rows[0].n,0);
  assert.equal((await f.db.query('select fulfilment_status from netbud.order_items where id=$1',[item])).rows[0].fulfilment_status,'pending');
 }finally{await f.db.close();}
});

test('strict TEST checkout binding rejects live sessions, unsafe URLs and amount/mode/metadata mismatches',async()=>{
 const f=await setup();try{
  const o=await accepted(f),i=await reserve(f,o);
  for(const extra of [{checkout_session:'cs_live_x'},{checkout_url:'https://checkout.stripe.com.evil.invalid/c/pay/'+session(i)},{checkout_url:'https://checkout.stripe.com:443/c/pay/'+session(i)},{checkout_url:'https://user@checkout.stripe.com/c/pay/'+session(i)},{checkout_url:'https://checkout.stripe.com/c/pay/'+session(i)+'?redirect=unsafe'},{amount_total:1},{livemode:true},{currency:'AUD'},{metadata:{netbud_payment_attempt:crypto.randomUUID()}},{metadata:{netbud_payment_attempt:i.id,netbud_order:crypto.randomUUID()}}])await assert.rejects(bind(f,i,extra));
  await bind(f,i);const found=await f.repo.rpc('netbud_stripe',{p_action:'find',p_data:{checkout_session:session(i)}});assert.equal(found.id,i.id);
  const status=await f.repo.rpc('netbud_stripe',{p_action:'status',p_actor:actors.owner,p_data:{order_id:o.id}});assert.equal(status[0].livemode,false);assert.equal(status[0].checkout_url,undefined);assert.equal(status[0].checkout_session,undefined);
 }finally{await f.db.close();}
});

test('canonical paid requires succeeded exact PaymentIntent; duplicates, stale events and unrelated late states cannot downgrade',async()=>{
 const f=await setup();try{
  const o=await accepted(f),i=await reserve(f,o);await bind(f,i);const paid=canonical(i);
  for(const extra of [{payment_intent_status:'processing'},{payment_intent_amount:1},{payment_intent_currency:'usd'},{amount_total:1},{livemode:true},{metadata:{netbud_payment_attempt:crypto.randomUUID()}},{metadata:{netbud_payment_attempt:i.id,netbud_order:crypto.randomUUID()}}])await assert.rejects(reconcile(f,{...paid,...extra}));
  await reconcile(f,paid);assert.equal((await reconcile(f,paid)).duplicate,true);
  const stale=await reconcile(f,canonical(i,{state:'pending',event_created:paid.event_created-1}));assert.equal(stale.ignored,true);
  const late=await reconcile(f,canonical(i,{state:'expired',event_created:paid.event_created+10}));assert.equal(late.ignored,true);
  assert.equal((await f.repo.rpc('netbud_stripe',{p_action:'find',p_data:{attempt_id:i.id}})).state,'paid');
  assert.equal((await f.db.query('select count(*)::int n from netbud.stripe_receipts')).rows[0].n,1);
 }finally{await f.db.close();}
});

test('older event with freshly fetched canonical paid/refunded state can upgrade pending without lowering informational event timestamp',async()=>{
 const f=await setup();try{
  const o=await accepted(f),i=await reserve(f,o),time=Math.floor(Date.now()/1000);
  await bind(f,i);await reconcile(f,canonical(i,{state:'pending',event_type:'payment_intent.processing',payment_intent_status:'processing',event_created:time}));
  await reconcile(f,canonical(i,{event_created:time-10}));
  let row=await f.repo.rpc('netbud_stripe',{p_action:'find',p_data:{attempt_id:i.id}});assert.equal(row.state,'paid');assert.equal(Number(row.provider_event_created),time);
  await reconcile(f,canonical(i,{state:'refunded',refunded_cents:3900,event_type:'charge.refunded',event_created:time-20}));
  row=await f.repo.rpc('netbud_stripe',{p_action:'find',p_data:{attempt_id:i.id}});assert.equal(row.state,'refunded');assert.equal(row.refunded_cents,3900);assert.equal(Number(row.provider_event_created),time);
  assert.equal((await reconcile(f,canonical(i,{refunded_cents:3900,event_created:time+10}))).ignored,true);
  assert.equal((await f.repo.rpc('netbud_stripe',{p_action:'find',p_data:{attempt_id:i.id}})).state,'refunded');
 }finally{await f.db.close();}
});

test('refunds are bounded and monotonic; TEST receipts never create real revenue or fulfilment',async()=>{
 const f=await setup();try{
  const o=await accepted(f),i=await reserve(f,o);await reconcile(f,canonical(i));
  await reconcile(f,canonical(i,{event_type:'charge.refunded',refunded_cents:1000,event_created:Math.floor(Date.now()/1000)+1}));
  assert.equal((await reconcile(f,canonical(i,{refunded_cents:0,event_created:Math.floor(Date.now()/1000)+2}))).stale,true);
  await assert.rejects(reconcile(f,canonical(i,{refunded_cents:3901})));await assert.rejects(reconcile(f,canonical(i,{state:'refunded',refunded_cents:1000})));
  await reconcile(f,canonical(i,{state:'refunded',refunded_cents:3900,event_type:'charge.refunded',event_created:Math.floor(Date.now()/1000)+3}));
  assert.equal((await reserve(f,o)).amount_cents,3900);
  assert.equal((await f.db.query('select received::int from netbud.admin_orders where id=$1',[o.id])).rows[0].received,0);
  assert.equal((await f.db.query('select count(*)::int n from netbud.payments')).rows[0].n,0);
  assert.equal((await f.db.query('select status from netbud.orders where id=$1',[o.id])).rows[0].status,'accepted');
 }finally{await f.db.close();}
});

test('provider/event references cannot bind or credit multiple attempts and safe diagnostics persist only before binding',async()=>{
 const f=await setup();try{
  const a=await accepted(f),b=await accepted(f,order('other@example.test')),i=await reserve(f,a),j=await reserve(f,b);
  await f.repo.rpc('netbud_stripe',{p_action:'uncertain',p_data:{attempt_id:i.id,error_code:'provider_rejected',http_status:401}});
  let status=await f.repo.rpc('netbud_stripe',{p_action:'status',p_actor:actors.owner,p_data:{order_id:a.id}});assert.equal(status[0].http_status,401);assert.equal(status[0].failure_code,'provider_rejected');
  await bind(f,i);await f.repo.rpc('netbud_stripe',{p_action:'failed',p_data:{attempt_id:i.id,error_code:'provider_rejected',http_status:400}});
  assert.equal((await f.repo.rpc('netbud_stripe',{p_action:'find',p_data:{attempt_id:i.id}})).state,'open');
  const paid=canonical(i);await reconcile(f,paid);
  await assert.rejects(reconcile(f,canonical(j,{payment_intent:paid.payment_intent})));
  await assert.rejects(reconcile(f,canonical(j,{event_id:paid.event_id})));
  await assert.rejects(bind(f,j,{error_code:'raw-secret',checkout_session:session(i),checkout_url:'https://checkout.stripe.com/c/pay/'+session(i)}));
 }finally{await f.db.close();}
});

test('manual verified funds reduce TEST outstanding while legacy Revolut receipts are ignored',async()=>{
 const f=await setup();try{
  await f.db.exec(await readFile(new URL('../review/015_revolut_sandbox.sql',import.meta.url),'utf8'));
  const o=await accepted(f),item=(await f.db.query('select id from netbud.order_items where order_id=$1',[o.id])).rows[0].id;
  await f.repo.rpc('netbud_admin_write',{p_actor:actors.owner,p_action:'manual_payment',p_data:{order_id:o.id,item_id:item,amount_cents:1000,kind:'deposit',evidence:'Synthetic independently verified manual receipt',verified:true},p_key:crypto.randomUUID(),p_hash:'fixture'});
  await f.db.query("insert into netbud.revolut_intents(order_id,purpose,request_key,request_hash,amount_cents,state) values($1,'balance',gen_random_uuid(),'legacy synthetic',3900,'completed')",[o.id]);
  const i=await reserve(f,o);assert.equal(i.amount_cents,2900);
  await reconcile(f,canonical(i));
  assert.equal((await f.db.query('select received::int from netbud.admin_orders where id=$1',[o.id])).rows[0].received,1000);
  assert.equal((await f.db.query('select count(*)::int n from netbud.payments')).rows[0].n,1);
 }finally{await f.db.close();}
});

test('only definitive failed/expired attempts permit a later reservation; uncertain attempt stays locked',async()=>{
 const f=await setup();try{
  const o=await accepted(f),i=await reserve(f,o);
  await assert.rejects(f.repo.rpc('netbud_stripe',{p_action:'uncertain',p_data:{attempt_id:i.id,error_code:'raw_provider_secret',http_status:401}}));
  await f.repo.rpc('netbud_stripe',{p_action:'failed',p_data:{attempt_id:i.id,error_code:'provider_rejected',http_status:400}});
  const next=await reserve(f,o);assert.notEqual(next.id,i.id);assert.equal(next.should_create,true);
  await bind(f,next);await reconcile(f,canonical(next,{state:'expired',payment_intent:null,event_type:'checkout.session.expired'}));
  const uncertain=await reserve(f,o);assert.equal(uncertain.should_create,true);
  await f.repo.rpc('netbud_stripe',{p_action:'uncertain',p_data:{attempt_id:uncertain.id,error_code:'transport_timeout'}});
  await f.repo.rpc('netbud_stripe',{p_action:'failed',p_data:{attempt_id:uncertain.id,error_code:'provider_rejected',http_status:400}});
  assert.equal((await reserve(f,o)).id,uncertain.id);assert.equal((await reserve(f,o)).state,'uncertain');
 }finally{await f.db.close();}
});
