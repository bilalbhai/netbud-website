import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {actors,database,order} from './database.mjs';

async function fixtures(t){
 const {db,repo}=await database();
 t.after(()=>db.close());
 await db.exec(`alter table netbud.orders drop constraint orders_test_only_check;
  create function netbud.order_reference(uuid) returns text language sql as $$select 'NB-'||upper($1::text)$$;
  alter table netbud.outbox add column if not exists first_attempt_at timestamptz;
  create table netbud.customer_accounts(created_at timestamptz);
  create table netbud.homepage_previews(order_id uuid primary key references netbud.orders);
  create table netbud.homepage_credits(source_order uuid,target_order uuid,target_item uuid);`);
 await db.exec(await readFile(new URL('../../supabase/migrations/20261204015106_owner_reporting.sql',import.meta.url),'utf8'));
 return {db,repo};
}

test('reporting applies Sydney boundaries and distinguishes booked value from confirmed payments',async t=>{
 const {db,repo}=await fixtures(t);
 const create=async(email,when,testOnly=false)=>{
  const result=await repo.rpc('netbud_create',{p_body:order(email),p_key:crypto.randomUUID(),p_hash:'reporting-fixture'});
  await db.query('update netbud.orders set created_at=$1,test_only=$2 where id=$3',[when,testOnly,result.id]);
  return result;
 };
 const old=await create('buyer@example.test','2026-11-30T12:59:59Z');
 const qualifying=await create('buyer@example.test','2026-11-30T13:00:00Z');
 await create('later@example.test','2026-12-01T13:00:00Z');
 const synthetic=await create('synthetic@example.test','2026-12-01T07:00:00Z',true);
 await db.query(`insert into netbud.payments(order_id,provider_reference,kind,amount_cents,status,recorded_at) values
  ($1,'test:paid','balance',1500,'confirmed','2026-12-01T04:00:00Z'),
  ($1,'test:refund','refund',300,'confirmed','2026-12-01T05:00:00Z'),
  ($2,'test:earlier-order','balance',100,'confirmed','2026-12-01T05:00:00Z'),
  ($1,'test:pending','balance',599,'pending','2026-12-01T06:00:00Z'),
  ($3,'test:excluded','balance',999,'confirmed','2026-12-01T06:00:00Z')`,[qualifying.id,old.id,synthetic.id]);
 await db.exec("insert into netbud.customer_accounts values ('2026-11-30T13:00:00Z'),('2026-12-01T13:00:00Z');");
 const args={p_actor:actors.owner,p_action:'analytics',p_from:'2026-12-01',p_to:'2026-12-01'};
 const data=await repo.rpc('netbud_owner_reporting',args);
 assert.equal(data.sales.orders,1);
 assert.equal(data.sales.booked_cents,3900);
 assert.equal(data.sales.average_cents,3900);
 assert.equal(data.sales.outstanding_cents,2700);
 assert.deepEqual(data.payments,{received_cents:1600,refund_cents:300});
 assert.deepEqual(data.customers,{buyers:1,repeat_buyers:1,new_accounts:1});
 assert.equal(data.products[0].units,1);
 assert.deepEqual(data.days,[{day:'2026-12-01',orders:1,booked_cents:3900,received_cents:1600,refund_cents:300}]);
 await assert.rejects(repo.rpc('netbud_owner_reporting',{...args,p_actor:actors.support}),{status:403});
 await assert.rejects(repo.rpc('netbud_owner_reporting',{...args,p_from:'2020-12-01'}),{status:400});
});

test('the attention queue groups live order review and notification failures and excludes synthetic orders',async t=>{
 const {db,repo}=await fixtures(t);
 const live=await repo.rpc('netbud_create',{p_body:order('queue@example.test'),p_key:crypto.randomUUID(),p_hash:'queue-fixture'});
 await repo.rpc('netbud_create',{p_body:order('synthetic@example.test'),p_key:crypto.randomUUID(),p_hash:'queue-synthetic'});
 await db.query('update netbud.orders set test_only=false where id=$1',[live.id]);
 await db.query("update netbud.outbox set status='failed',first_attempt_at=now() where order_id=$1",[live.id]);
 const data=await repo.rpc('netbud_owner_reporting',{p_actor:actors.owner,p_action:'attention'});
 assert.deepEqual(data.counts,{review:1,email:1});
 assert.equal(data.rows.length,2);
 assert.equal(data.rows.every(row=>row.record_id===live.id),true);
 assert.equal(JSON.stringify(data).includes('queue@example.test'),false);
});

test('website project reporting uses order dates and reports current stages without counting homepage previews or test orders',async t=>{
 const {db,repo}=await fixtures(t);
 await db.exec('create table netbud.website_projects(order_id uuid primary key,stage text); create table netbud.catalogue_editor(product_id integer,published jsonb);');
 await db.exec(await readFile(new URL('../../supabase/migrations/20261204024735_owner_project_reporting.sql',import.meta.url),'utf8'));
 const seed=async(label,when,stage,excluded)=>{
  const row=await repo.rpc('netbud_create',{p_body:order(label+'@example.test'),p_key:crypto.randomUUID(),p_hash:'project-report-fixture'});
  await db.query('update netbud.orders set created_at=$1,test_only=$2 where id=$3',[when,excluded==='test',row.id]);
  await db.query('insert into netbud.website_projects values($1,$2)',[row.id,stage]);
  if(excluded==='preview')await db.query('insert into netbud.homepage_previews values($1)',[row.id]);
 };
 await seed('live','2026-11-30T13:00:00Z','design');
 await seed('live-second','2026-12-01T12:59:59Z','completed');
 await seed('old','2026-11-30T12:59:59Z','build');
 await seed('synthetic','2026-12-01T07:00:00Z','completed','test');
 await seed('preview','2026-12-01T07:00:00Z','completed','preview');
 const args={p_actor:actors.owner,p_from:'2026-12-01',p_to:'2026-12-01'};
 assert.deepEqual(await repo.rpc('netbud_owner_project_reporting',args),{total:2,stages:{design:1,completed:1}});
 await assert.rejects(repo.rpc('netbud_owner_project_reporting',{...args,p_actor:actors.support}),{status:403});
});
