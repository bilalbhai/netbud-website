import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {actors,database,order} from './database.mjs';

test('pickup scheduling and confirmed delivery queue one private update without altering financial or shipment records',async t=>{
 const {db,repo}=await database();
 t.after(()=>db.close());
 await db.exec(`alter table netbud.orders drop constraint orders_test_only_check;
  create function netbud.order_reference(uuid) returns text language sql as $$select 'NB-'||upper($1::text)$$;`);
 for(const file of ['20261203202043_owner_communications','20261204022010_owner_fulfilment_followup','20261204040558_owner_pickup_queue']){
  await db.exec(await readFile(new URL('../../supabase/migrations/'+file+'.sql',import.meta.url),'utf8'));
 }
 const pickup=await repo.rpc('netbud_create',{p_body:order('pickup@example.test'),p_key:crypto.randomUUID(),p_hash:'pickup-fixture'});
 const shipping=await repo.rpc('netbud_create',{p_body:{...order('shipping@example.test'),delivery:'shipping',
  address:{line1:'1 Synthetic Street',suburb:'Example',postcode:'2150',state:'NSW',country:'AU'}},p_key:crypto.randomUUID(),p_hash:'delivery-fixture'});
 await db.query("update netbud.orders set test_only=false,status='accepted' where id in ($1,$2)",[pickup.id,shipping.id]);
 const {rows:[collect]}=await db.query("insert into netbud.deliveries(order_id,status,carrier) values($1,'ready','pickup') returning id",[pickup.id]);
 const {rows:[post]}=await db.query("insert into netbud.deliveries(order_id,status,carrier,tracking,dispatched_at) values($1,'shipped','Australia Post','EXAMPLE123',now()-interval '2 days') returning id",[shipping.id]);
 const make=(p_action,p_data={},p_actor=actors.owner)=>repo.rpc('netbud_owner_fulfilment',{p_actor,p_action,p_data});
 const queue=(p_status,p_page=1,p_actor=actors.owner)=>repo.rpc('netbud_owner_pickup_queue',{p_actor,p_status,p_page});
 const listed=await queue('awaiting');
 assert.equal(listed.rows.length,1);
 assert.equal(listed.rows[0].delivery_id,collect.id);
 assert.equal(listed.rows[0].appointment_at,null);
 assert.deepEqual(await queue('all',2),{rows:[],has_more:false});
 await assert.rejects(queue('all',1,actors.fulfilment),{status:403});
 const slot={id:crypto.randomUUID(),order_id:pickup.id,delivery_id:collect.id,occurred_at:new Date(Date.now()+86400000).toISOString(),
  instructions:'Collect from the agreed counter and bring your order number.'};
 await assert.rejects(make('pickup_schedule',slot,actors.designer),{status:403});
 await assert.rejects(make('pickup_schedule',{...slot,delivery_id:post.id}),{status:404});
 assert.equal((await make('pickup_schedule',slot)).replayed,false);
 const scheduled=await queue('scheduled');
 assert.equal(scheduled.rows[0].status,'scheduled');
 assert.equal(Date.parse(scheduled.rows[0].appointment_at),Date.parse(slot.occurred_at));
 assert.equal(JSON.stringify(scheduled).includes(slot.instructions),false);
 assert.deepEqual(await queue('awaiting'),{rows:[],has_more:false});
 assert.equal((await make('pickup_schedule',slot)).replayed,true);
 assert.equal((await make('pickup_schedule',{...slot,id:crypto.randomUUID()})).replayed,true);
 const delivered={id:crypto.randomUUID(),order_id:shipping.id,delivery_id:post.id,occurred_at:new Date(Date.now()-3600000).toISOString(),
  evidence:'Verified using the synthetic dispatch record.'};
 await assert.rejects(make('delivery_confirmation',{...delivered,occurred_at:new Date(Date.now()+3600000).toISOString()}),{status:400});
 assert.equal((await make('delivery_confirmation',delivered)).replayed,false);
 assert.equal((await make('delivery_confirmation',delivered)).replayed,true);
 await assert.rejects(make('delivery_confirmation',{...delivered,id:crypto.randomUUID()}),{status:409});
 assert.equal((await make('list',{order_id:pickup.id})).length,1);
 const timeline=(await db.query('select order_id,message from netbud.customer_updates order by created_at')).rows;
 assert.match(timeline.find(row=>row.order_id===pickup.id).message,/Sydney time/);
 const shippingUpdate=timeline.find(row=>row.order_id===shipping.id).message;
 assert.match(shippingUpdate,/EXAMPLE123/);
 assert.equal(shippingUpdate.includes(delivered.evidence),false);
 assert.equal((await db.query("select count(*)::int as n from netbud.outbox where message_type='personal_order_email'")).rows[0].n,2);
 assert.equal((await db.query('select count(*)::int as n from netbud.payments')).rows[0].n,0);
 assert.equal((await db.query('select status from netbud.deliveries where id=$1',[post.id])).rows[0].status,'shipped');
 await db.query("update netbud.deliveries set status='collected' where id=$1",[collect.id]);
 assert.deepEqual(await queue('all'),{rows:[],has_more:false});
});
