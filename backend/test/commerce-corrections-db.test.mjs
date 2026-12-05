import {renderMail} from '../src/launch-email.mjs';
import {test} from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {database,actors} from './database.mjs';
test('transactional order references, new NFC prices, historical integrity and authorised lookup',async()=>{
 const {db,repo}=await database();try{
 await db.exec('alter table auth.users add email text,add email_confirmed_at timestamptz,add deleted_at timestamptz,add banned_until timestamptz');
 for(const file of ['021_production_boundary.sql','022_customer_passwordless.sql','023_stripe_live.sql','024_non_registered_catalogue.sql','homepage_preview.sql'])await db.exec(await readFile(new URL('../review/'+file,import.meta.url),'utf8'));
 for(const file of ['20261203110819_customer_registration_profiles.sql','20261203112330_owner_customer_profiles.sql'])await db.exec(await readFile(new URL('../../supabase/migrations/'+file,import.meta.url),'utf8'));
 await db.exec("update netbud.production_readiness set email_verified=true,bot_verified=true,recovery_verified=true,business_verified=true,intake_enabled=true;update netbud.stripe_live_policy set enabled=true;update netbud.products set tax_class='not_registered'");
 const create=(email,key=crypto.randomUUID())=>repo.rpc('netbud_create',{p_body:{customer:{name:'Synthetic Customer',email,phone:'+61491570156'},items:[{product_id:5,quantity:1}],delivery:'pickup'},p_key:key,p_hash:key});
 const historical=await create('history@example.invalid');assert.match(historical.reference,/^NB-/);
 await db.exec(await readFile(new URL('../../supabase/migrations/20261203143030_netbud_commerce_corrections.sql',import.meta.url),'utf8'));
 const key=crypto.randomUUID(),a=await create('first@example.invalid',key),b=await create('second@example.invalid');
 assert.equal(a.reference,'620221401');assert.equal(b.reference,'620221402');assert.equal(a.total_cents,5599);
 const guest=await repo.rpc('netbud_preview',{p_action:'create',p_data:{name:'Synthetic Preview',email:'preview@example.invalid',phone:'',communication:'email',requirements:{},key:crypto.randomUUID(),hash:'synthetic'},p_hash:'b'.repeat(64)});assert.equal(guest.reference,'620221403');assert.equal(guest.amount_cents,5000);
 assert.equal((await create('first@example.invalid',key)).reference,a.reference);
 const concurrent=await Promise.all(Array.from({length:6},(_,i)=>create('parallel'+i+'@example.invalid')));assert.equal(new Set(concurrent.map(o=>o.reference)).size,6);
 await db.exec('begin');const rollback=await create('rolledback@example.invalid');await db.exec('rollback');const after=await create('afterrollback@example.invalid');assert.equal(after.reference,rollback.reference);
 await assert.rejects(db.query('update netbud.orders set reference_number=620999999 where id=$1',[a.id]));
 await repo.rpc('netbud_admin_write',{p_actor:actors.owner,p_action:'reject',p_data:{order_id:b.id},p_key:crypto.randomUUID(),p_hash:'reject'});const afterCancelled=await create('after-cancel@example.invalid');assert.ok(Number(afterCancelled.reference)>Number(b.reference));
 const message=(await db.query("select id from netbud.outbox where order_id=$1 and message_type='order_received'",[a.id])).rows[0];const lease=crypto.randomUUID();await db.query("update netbud.outbox set status='sending',launch_managed=true,lease_token=$1,lease_until=now()+interval '1 minute' where id=$2",[lease,message.id]);const context=await repo.rpc('netbud_launch_context',{p_id:message.id,p_lease:lease});assert.equal(context.reference,a.reference);assert.equal(context.order.total_cents,5599);const mail=renderMail({message_type:'order_received',recipient:'first@example.invalid'},context);assert.equal(mail.subject,'NetBud | Order saved · awaiting payment | #620221401');assert.doesNotMatch(mail.text,/Westfield Parramatta/);assert.match(mail.text,/Complete payment to confirm it/);assert.ok(!mail.text.includes('Payment received — independently verified.'));
 const old=(await db.query('select reference_number,total_cents from netbud.orders where id=$1',[historical.id])).rows[0];assert.equal(old.reference_number,null);assert.equal(old.total_cents,3900);
 const estimate=await repo.rpc('netbud_estimate',{p_items:[{product_id:10,quantity:1},{product_id:5,quantity:1}],p_delivery:'shipping'});assert.equal(estimate.total_cents,3899+5599+1495);
 assert.equal((await repo.rpc('netbud_admin_read',{p_actor:actors.owner,p_resource:'orders',p_query:{search:a.reference}})).rows[0].reference,a.reference);
 assert.equal((await repo.rpc('netbud_admin_read',{p_actor:actors.owner,p_resource:'order',p_query:{id:a.id}})).reference,a.reference);
 const user=actors.stranger,session=crypto.randomUUID(),principal={p_user:user,p_session:session,p_hash:'c'.repeat(64),p_email:'first@example.invalid'};
 await db.query('update auth.users set email=$1,email_confirmed_at=now() where id=$2',[principal.p_email,user]);await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[session,user]);await repo.rpc('netbud_customer_auth',{p_action:'enrol',...principal});
 assert.equal((await repo.rpc('netbud_customer_reference',{...principal,p_reference:a.reference})).order_id,a.id);await assert.rejects(repo.rpc('netbud_customer_reference',{...principal,p_reference:b.reference}));
 const paymentKey=crypto.randomUUID(),paymentData={order_id:a.id,purpose:'balance',key:paymentKey,hash:'same-payment'};const reservation=await repo.rpc('netbud_stripe_live',{p_action:'reserve',p_data:paymentData,...principal});assert.equal(reservation.reference,a.reference);assert.equal(reservation.amount_cents,5599);assert.equal((await repo.rpc('netbud_stripe_live',{p_action:'reserve',p_data:paymentData,...principal})).id,reservation.id);
 const rows=await repo.rpc('netbud_customer_auth',{p_action:'orders',...principal});assert.equal(rows.orders[0].reference,a.reference);
 for(const role of ['anon','authenticated','service_role'])assert.equal((await db.query("select has_table_privilege($1,'netbud.order_reference_counter','update') ok",[role])).rows[0].ok,false);
 for(const role of ['anon','authenticated'])assert.equal((await db.query("select has_function_privilege($1,'public.netbud_customer_reference(uuid,uuid,text,text,text)','execute') ok",[role])).rows[0].ok,false);
 console.log('Isolated numbering: 620221401, 620221402, 620221403; retries reuse references, rollback restores counter. PGlite parallel calls are serialized; hosted row-lock contention requires its separate hosted check.');
 }finally{await db.close();}
});
