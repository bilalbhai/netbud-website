import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {actors,database,order} from './database.mjs';

async function fixture(t){
 const {db,repo}=await database();
 t.after(()=>db.close());
 await db.exec("create table netbud.customer_accounts(verified_email text unique,contact_id uuid references netbud.customers);");
 await db.exec('alter table netbud.orders drop constraint orders_test_only_check; alter table netbud.orders alter column test_only set default false;');
 const source=await readFile(new URL('../../supabase/migrations/20261203143030_netbud_commerce_corrections.sql',import.meta.url),'utf8');
 const boundary='create trigger assign_order_reference before insert or update of reference_number on netbud.orders for each row execute function netbud.assign_order_reference();';
 assert.ok(source.includes(boundary));
 await db.exec(source.slice(0,source.indexOf(boundary)+boundary.length)+'\ncommit;');
 for(const file of ['20261204012204_owner_business_settings','20261204013351_owner_discount_codes','20261204014132_owner_manual_orders']){
  await db.exec(await readFile(new URL('../../supabase/migrations/'+file+'.sql',import.meta.url),'utf8'));
 }
 const call=(p_action,p_data={},p_actor=actors.owner)=>repo.rpc('netbud_owner_manual_order',{p_actor,p_action,p_data});
 return {db,repo,call};
}

test('owner can draft, estimate and place a multi-item order once using shared references and notifications',async t=>{
 const {db,repo,call}=await fixture(t);
 const id=crypto.randomUUID(),email='manual@example.test';
 await db.query('insert into netbud.customer_accounts(verified_email) values($1)',[email]);
 await repo.rpc('netbud_owner_discounts',{p_actor:actors.owner,p_action:'save',p_data:{code:'MANUAL5',kind:'amount',
  value:500,minimum_cents:0,product_ids:[5],starts_at:null,expires_at:null,maximum_uses:null,customer_limit:null,enabled:true}});
 const payload={...order(email),items:[{product_id:5,quantity:1},{product_id:1,quantity:1}],discount_code:'MANUAL5'};
 await assert.rejects(call('list',{},actors.support),{status:403});
 assert.deepEqual(await call('save',{id,revision:0,payload}),{id,revision:1});
 assert.deepEqual(await call('save',{id,revision:0,payload}),{id,revision:1});
 assert.equal((await call('list'))[0].id,id);
 assert.equal((await call('get',{id})).payload.customer.email,email);
 assert.equal((await db.query('select count(*)::int as n from netbud.outbox')).rows[0].n,0);
 const data={id,revision:1};
 const priced=await call('estimate',data);
 assert.equal(priced.discount_cents,500);
 assert.equal(priced.items.length,2);
 assert.equal(priced.items[1].quote_required,true);
 await assert.rejects(call('create',{...data,total_cents:priced.total_cents-1}),{code:'price_changed'});
 const placed=await call('create',{...data,total_cents:priced.total_cents});
 assert.equal(placed.reference,'620221401');
 assert.equal(placed.total_cents,priced.total_cents);
 const duplicate=await call('create',{...data,total_cents:priced.total_cents});
 assert.equal(duplicate.order_id,placed.order_id);
 assert.equal(duplicate.replayed,true);
 assert.equal((await call('list')).length,0);
 const orderRows=(await db.query("select o.total_cents,o.status,(select count(*)::int from netbud.outbox where order_id=o.id) as emails,(select count(*)::int from netbud.payments where order_id=o.id) as payments,(select count(*)::int from netbud.customer_accounts where contact_id=o.customer_id) as linked from netbud.orders o")).rows;
 assert.deepEqual(orderRows,[{total_cents:placed.total_cents,status:'received',emails:1,payments:0,linked:1}]);
});

test('the draft respects pricing changes and can be discarded without affecting customer records',async t=>{
 const {db,repo,call}=await fixture(t);
 const existing=await repo.rpc('netbud_create',{p_body:order('existing@example.test'),p_key:crypto.randomUUID(),p_hash:'existing'});
 const [customer]=await call('customers',{search:'existing@'});
 const id=crypto.randomUUID(),payload=order('existing@example.test');
 await assert.rejects(call('save',{id,revision:0,customer_id:customer.id,payload:order('other@example.test')}),{status:400});
 await call('save',{id,revision:0,customer_id:customer.id,payload});
 const priced=await call('estimate',{id,revision:1});
 await db.exec('update netbud.products set price_cents=price_cents+100 where id=5');
 await assert.rejects(call('create',{id,revision:1,total_cents:priced.total_cents}),{code:'price_changed'});
 await call('discard',{id,revision:1});
 const {rows}=await db.query('select state,payload,customer_id from netbud.manual_order_drafts where id=$1',[id]);
 assert.deepEqual(rows,[{state:'discarded',payload:null,customer_id:null}]);
 await assert.rejects(call('get',{id}),{status:409});
 assert.equal((await db.query('select id from netbud.orders')).rows[0].id,existing.id);
});
