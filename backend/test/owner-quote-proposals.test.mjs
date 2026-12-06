import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {actors,database} from './database.mjs';

test('multi-item quotations preserve the original decision, chargeable line totals and customer boundaries',async t=>{
 const {db,repo}=await database();
 t.after(()=>db.close());
 await db.exec('alter table auth.users add email text,add email_confirmed_at timestamptz,add deleted_at timestamptz,add banned_until timestamptz');
 for(const file of ['021_production_boundary.sql','022_customer_passwordless.sql','023_stripe_live.sql','homepage_preview.sql']){
  await db.exec(await readFile(new URL('../review/'+file,import.meta.url),'utf8'));
 }
 const source=await readFile(new URL('../../supabase/migrations/20261203143030_netbud_commerce_corrections.sql',import.meta.url),'utf8');
 const boundary='create trigger assign_order_reference before insert or update of reference_number on netbud.orders for each row execute function netbud.assign_order_reference();';
 assert.ok(source.includes(boundary));
 await db.exec(source.slice(0,source.indexOf(boundary)+boundary.length)+'\ncommit;');
 for(const file of ['20261203202043_owner_communications','20261204020145_owner_quote_proposals']){
  await db.exec(await readFile(new URL('../../supabase/migrations/'+file+'.sql',import.meta.url),'utf8'));
 }
 await db.exec('create table netbud.business_settings(singleton boolean primary key,contact_email text);insert into netbud.business_settings values(true,\'sales@netbud.com.au\');');
 for(const file of ['20261205042556_customer_quote_deposit_options','20261206055800_financial_document_snapshots',
  '20261206062300_quotation_payment_schedules','20261206063000_document_payment_methods','20261206064600_document_email_attachments',
  '20261206090049_quotation_email_footer']){
  await db.exec(await readFile(new URL('../../supabase/migrations/'+file+'.sql',import.meta.url),'utf8'));
 }
 await db.exec("update netbud.production_readiness set email_verified=true,bot_verified=true,recovery_verified=true,business_verified=true,intake_enabled=true;update netbud.stripe_live_policy set enabled=true;update netbud.products set tax_class='taxable';");
 const email='buyer@example.invalid';
 const purchase=await repo.rpc('netbud_preview',{p_action:'create',p_data:{name:'Synthetic Buyer',email,phone:'',communication:'email',requirements:{},
  key:crypto.randomUUID(),hash:'preview-credit-fixture'},p_hash:'a'.repeat(64)});
 const suffix=purchase.id.replaceAll('-','');
 await repo.rpc('netbud_stripe_live',{p_action:'reconcile',p_data:{attempt_id:purchase.id,checkout_session:'cs_live_'+suffix,
  amount_total:5000,currency:'aud',livemode:true,metadata:{netbud_payment_attempt:purchase.id,netbud_order:purchase.order_id},
  state:'paid',refunded_cents:0,refunds:[],payment_intent:'pi_'+suffix,payment_intent_status:'succeeded',
  payment_intent_amount:5000,payment_intent_currency:'aud',event_id:'evt_'+suffix,event_type:'checkout.session.completed',
  event_created:Math.floor(Date.now()/1000)}});
 const order=await repo.rpc('netbud_create',{p_body:{customer:{name:'Synthetic Buyer',email,phone:'0491570156'},
  items:[{product_id:1,quantity:1},{product_id:12,quantity:2}],delivery:'none'},p_key:crypto.randomUUID(),p_hash:'synthetic-proposal'});
 const order_id=order.id;
 const items=(await db.query('select id,quantity from netbud.order_items where order_id=$1 order by product_id',[order.id])).rows;
 const owner=(p_action,p_data={},p_actor=actors.owner)=>repo.rpc('netbud_owner_proposal',{p_actor,p_action,p_data:{order_id,...p_data}});
 const target={id:crypto.randomUUID(),revision:0,replaces:null,contents:{scope:'Build two website deliverables.',
  terms:'Includes one revision. Payment due on approval.',validity_days:14,
  items:items.map(({id,quantity})=>({id,unit_cents:12500,discount_cents:quantity===2?1000:0}))}};
 await assert.rejects(owner('save',target,actors.support),{status:403});
 const draft=await owner('save',target);
 assert.equal(draft.status,'draft');
 const quote=await owner('publish',{id:draft.id,revision:draft.revision});
 assert.equal(quote.status,'sent');
 assert.equal((await owner('publish',{id:draft.id,revision:draft.revision})).status,'sent');
 assert.equal((await owner('list'))[0].published_total_cents,31500);
 const version=(await db.query('select quote_version_id from netbud.quote_proposal_versions where proposal_id=$1',[draft.id])).rows[0].quote_version_id;
 async function identity(email,user){
  const session=crypto.randomUUID();
  await db.query('insert into auth.users(id) values($1) on conflict do nothing',[user]);
  await db.query('update auth.users set email=$1,email_confirmed_at=now() where id=$2',[email,user]);
  await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[session,user]);
  const identity={p_user:user,p_session:session,p_hash:crypto.randomUUID().replaceAll('-','').repeat(2),p_email:email};
  await repo.rpc('netbud_customer_auth',{...identity,p_action:'enrol'});
  return (p_action,p_order)=>repo.rpc('netbud_customer_auth',{...identity,p_action,p_order});
 }
 const buyer=await identity(email,actors.stranger);
 const otherActor=crypto.randomUUID();
 const other=await identity('other@example.invalid',otherActor);
 await assert.rejects(other('accept_quote',draft.id),{status:403});
 await assert.rejects(buyer('accept_quote',version),{status:403});
 const history=await buyer('orders',order_id);
 assert.equal(history.orders[0].quotes.length,1);
 assert.equal(history.orders[0].quotes[0].terms,target.contents.terms);
 assert.equal(history.orders[0].quotes[0].total_cents,31500);
 assert.equal(history.orders[0].quotes[0].items.reduce((sum,item)=>sum+item.credit_cents,0),5000);
 assert.equal((await buyer('reject_quote',draft.id)).status,'rejected');
 await assert.rejects(buyer('accept_quote',draft.id),{status:409});
 const stages=[{label:'Website proof',due_date:'2027-01-15',amount_cents:10000}];
 async function plan(payment){
  const result=await db.query('select netbud.quotation_payment_plan($1,$2) as plan',[order_id,{...target.contents,payment}]);
  return result.rows[0].plan;
 }
 for(const [basis_points,expected] of [[0,0],[1000,3150],[2500,7875],[5000,15750],[7500,23625],[10000,31500]]){
  assert.equal((await plan({mode:'percent',basis_points,stages:[]})).deposit_cents,expected);
 }
 assert.equal((await plan({mode:'fixed',fixed_cents:4250,stages})).balance_cents,17250);
 assert.equal((await plan({mode:'completion',stages:[]})).deposit_cents,0);
 await assert.rejects(plan({mode:'fixed',fixed_cents:31501,stages:[]}),/invalid_input/);
 await assert.rejects(plan({mode:'percent',basis_points:10000,stages}),/invalid_input/);
 const revision=await owner('save',{...target,id:crypto.randomUUID(),replaces:draft.id,contents:{...target.contents,terms:'Revised terms',
  payment:{mode:'percent',basis_points:2500,stages,due_date:'2027-02-01'}}});
 assert.equal(revision.version,2);
 await owner('publish',{id:revision.id,revision:revision.revision});
 const footer='Kind regards,\nNetBud\n0425 714 451 | sales@netbud.com.au\nhttps://www.netbud.com.au';
 const notification=(await db.query('select body from netbud.owner_mail where request_key=$1',[revision.id])).rows[0];
 assert.ok(notification.body.endsWith(footer));
 assert.equal(notification.body.split(footer).length,2);
 assert.equal((await buyer('accept_quote',revision.id)).accepted,true);
 assert.equal((await buyer('accept_quote',revision.id)).accepted,true);
 const accepted=(await db.query('select count(*)::int as count from netbud.quote_acceptances')).rows[0].count;
 assert.equal(accepted,2);
 const booked=(await db.query('select effective_total from netbud.admin_orders where id=$1',[order_id])).rows[0].effective_total;
 assert.equal(Number(booked),31500);
 assert.equal((await db.query("select count(*)::int as count from netbud.outbox where order_id=$1 and message_type='personal_order_email'",[order_id])).rows[0].count,2);
 assert.equal((await db.query('select count(*)::int as count from netbud.payments where order_id=$1',[order_id])).rows[0].count,0);
 assert.equal((await db.query('select count(*)::int as count from netbud.homepage_credits where target_order=$1',[order_id])).rows[0].count,1);
 assert.deepEqual((await buyer('orders',order_id)).orders[0].quotes.find(quote=>quote.id===revision.id).payment_schedule,
  {mode:'percent',deposit_cents:7875,balance_cents:13625,stages,due_date:'2027-02-01'});
 const documents=(p_action,p_data={},p_actor=actors.owner)=>repo.rpc('netbud_owner_document',{p_actor,p_action,p_order:order_id,p_data});
 await assert.rejects(documents('issue',{kind:'invoice'},actors.support),{status:403});
 const quoteDocument=await documents('issue',{kind:'quotation',source:revision.id});
 assert.equal(quoteDocument.total_cents,31500);
 assert.equal(quoteDocument.discount_cents,6000);
 assert.ok(quoteDocument.payment_url.startsWith('/account/#document='));
 assert.equal(quoteDocument.payment_schedule.deposit_cents,7875);
 await assert.rejects(documents('issue',{kind:'quotation',source:draft.id}),{status:409});
 await assert.rejects(documents('issue',{kind:'receipt',source:crypto.randomUUID()}),{status:409});
 await repo.rpc('netbud_update',{p_actor:actors.owner,p_order:order_id,p_status:'accepted'});
 assert.equal((await documents('issue',{kind:'deposit_invoice'})).total_cents,7875);
 const invoice=await documents('issue',{kind:'invoice'});
 assert.equal(invoice.total_cents,31500);
 assert.equal(invoice.customer.name,'Synthetic Buyer');
 assert.equal(invoice.payable_cents,31500);
 await db.query('update netbud.customers set name=$1 where email=$2',['Updated Customer Name',email]);
 assert.deepEqual(await documents('issue',{kind:'invoice'}),invoice);
 const summary=await documents('list');
 const {id:invoiceId}=summary.find(row=>row.kind==='invoice');
 assert.deepEqual(await documents('get',{id:invoiceId}),invoice);
 const emailJob=await documents('share',{id:invoiceId});await documents('share',{id:invoiceId});
 assert.equal((await db.query("select count(*)::int as count from netbud.outbox where order_id=$1 and message_type='personal_order_email'",[order_id])).rows[0].count,3);
 const lease=crypto.randomUUID();
 await db.query("update netbud.outbox set status='sending',lease_token=$1,lease_until=now()+interval '5 minutes' where id=$2",[lease,emailJob.id]);
 assert.deepEqual((await repo.rpc('netbud_launch_context',{p_id:emailJob.id,p_lease:lease})).financial_document,invoice);
 await assert.rejects(repo.rpc('netbud_launch_context',{p_id:emailJob.id,p_lease:crypto.randomUUID()}),{status:409,code:'invalid_lease'});
 assert.ok(!(await db.query('select body from netbud.owner_mail where id=$1',[emailJob.id])).rows[0].body.includes(footer));
 const savedQuote=(await documents('list')).find(row=>row.kind==='quotation');
 const quoteEmail=await documents('share',{id:savedQuote.id});
 const quoteLease=crypto.randomUUID();
 await db.query("update netbud.outbox set status='sending',lease_token=$1,lease_until=now()+interval '5 minutes' where id=$2",[quoteLease,quoteEmail.id]);
 const sentQuote=await repo.rpc('netbud_launch_context',{p_id:quoteEmail.id,p_lease:quoteLease});
 assert.ok(sentQuote.owner_message.body.endsWith(footer));
 assert.deepEqual(sentQuote.financial_document,quoteDocument);
 assert.equal((await documents('share',{id:savedQuote.id})).id,quoteEmail.id);
 const sessions=(await db.query('select * from netbud.customer_auth_sessions')).rows;
 const session=sessions.find(s=>s.user_id===actors.stranger);
 const describe={p_user:actors.stranger,p_session:session.auth_session_id,p_hash:session.token_hash,p_email:email,p_action:'describe',p_id:invoiceId};
 assert.equal((await repo.rpc('netbud_customer_document',describe)).id,invoiceId);
 assert.deepEqual(await repo.rpc('netbud_customer_document',{...describe,p_action:'download'}),invoice);
 assert.equal((await repo.rpc('netbud_customer_document',{...describe,p_action:'list',p_id:null})).length,3);
 await assert.rejects(repo.rpc('netbud_customer_document',{...describe,p_email:'other@example.invalid'}),{status:403});
 const otherSession=sessions.find(s=>s.user_id===otherActor);
 await assert.rejects(repo.rpc('netbud_customer_document',{...describe,p_user:otherActor,p_email:'other@example.invalid',
  p_session:otherSession.auth_session_id,p_hash:otherSession.token_hash}),{status:404});
 const principal={p_user:actors.stranger,p_session:session.auth_session_id,p_hash:session.token_hash,p_email:email};
 const settings=(p_action,p_data={},p_actor=actors.owner)=>repo.rpc('netbud_document_payment_admin',{p_actor,p_action,p_data});
 assert.deepEqual((await repo.rpc('netbud_document_instructions',{...principal,p_id:invoiceId})).methods,['card']);
 await assert.rejects(settings('get',{},actors.support),{status:403});
 const destinations={account_name:'Synthetic business',bank_name:'Fictional institution',bsb:'000000',account_number:'00000000',payid:'demo@example.invalid',payid_name:'Synthetic business'};
 const blocked={revision:0,details:destinations,card_enabled:true,bank_enabled:true,payid_enabled:true};
 await assert.rejects(settings('save',blocked),{status:409});
 const saved=await settings('save',{...blocked,bank_enabled:false,payid_enabled:false});
 assert.equal(saved.verified_at,null);
 await settings('verify',{revision:saved.revision,verified:true,card_enabled:true,bank_enabled:true,payid_enabled:true});
 const instructions=await repo.rpc('netbud_document_instructions',{...principal,p_id:invoiceId});
 assert.deepEqual(instructions.methods,['card','bank_transfer','payid']);
 assert.equal(instructions.bank_transfer.account_name,destinations.account_name);
 assert.equal(instructions.payid.registered_name,destinations.payid_name);
 await assert.rejects(documents('issue',{kind:'balance_invoice',amount_cents:31501}),{status:400});
 const partial=await documents('issue',{kind:'balance_invoice',amount_cents:2500});
 assert.equal(partial.total_cents,2500);
 assert.deepEqual(await documents('issue',{kind:'balance_invoice',amount_cents:2500}),partial);
 const partialId=(await documents('list')).find(row=>row.reference===partial.reference).id;
 const milestone=await documents('issue',{kind:'balance_invoice',source:revision.id,stage_index:0});
 assert.equal(milestone.total_cents,10000);
 assert.equal(milestone.payment_due_date,stages[0].due_date);
 assert.equal(milestone.items[0].name,stages[0].label);
 assert.deepEqual(await documents('issue',{kind:'balance_invoice',source:revision.id,stage_index:0}),milestone);
 await settings('override',{document_id:partialId,card_enabled:true,bank_enabled:false,payid_enabled:false});
 assert.deepEqual((await repo.rpc('netbud_document_instructions',{...principal,p_id:partialId})).methods,['card']);
 const reserve={order_id,purpose:'balance',document_id:partialId,key:crypto.randomUUID(),hash:'synthetic-document-payment'};
 const attempt=await repo.rpc('netbud_stripe_live',{p_action:'reserve',p_data:reserve,...principal});
 assert.equal(attempt.amount_cents,2500);
 assert.equal((await repo.rpc('netbud_stripe_live',{p_action:'reserve',p_data:reserve,...principal})).id,attempt.id);
 const settlement={key:crypto.randomUUID(),order_id,document_id:partialId,item_id:items[0].id,kind:'balance',amount_cents:2500,
  method:'bank_transfer',payment_date:'2026-01-15',transaction_reference:'SYNTHETIC-123',evidence:'Independent synthetic fixture',verified:true};
 await assert.rejects(settings('record',settlement),{status:409});
 await repo.rpc('netbud_stripe_live',{p_action:'failed',p_data:{attempt_id:attempt.id,error_code:'provider_rejected'}});
 const manual=await settings('record',settlement);
 assert.equal((await settings('record',settlement)).payment_record,manual.payment_record);
 assert.deepEqual((await repo.rpc('netbud_document_instructions',{...principal,p_id:partialId})).methods,[]);
 const paymentId=crypto.randomUUID();
 await db.query("insert into netbud.payments(id,order_id,provider_reference,kind,amount_cents,status) values ($1,$2,'test-payment','balance',29000,'confirmed')",[paymentId,order_id]);
 const receipt=await documents('issue',{kind:'receipt',source:paymentId});
 assert.equal(receipt.total_cents,29000);
 assert.equal(receipt.payment_url,undefined);
 assert.deepEqual(await documents('issue',{kind:'receipt',source:paymentId}),receipt);
 assert.equal((await repo.rpc('netbud_customer_document',describe)).payable,false);
 assert.deepEqual(await documents('get',{id:invoiceId}),invoice);
 assert.equal((await db.query("select has_function_privilege('anon','public.netbud_owner_document(uuid,text,uuid,jsonb)','execute') as allowed")).rows[0].allowed,false);
 await assert.rejects(db.query("update netbud.invoices set total_cents=1 where id=$1",[invoiceId]),/immutable_record/);
});
