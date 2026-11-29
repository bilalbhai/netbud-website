import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {database} from './database.mjs';

test('proposed persistent Sandbox fixture creates one unpaid accepted order, suppresses email and replays safely locally',async()=>{
 const {db}=await database();try{
  for(const file of ['015_revolut_sandbox.sql','016_revolut_sandbox_url.sql']) {
   await db.exec(await readFile(new URL('../review/'+file,import.meta.url),'utf8'));
  }
  const actor='bf9b95f7-54f8-4d1a-9101-0188702a601e';
  // Isolated synthetic Auth identity only. Never run this harness on hosted Supabase.
  await db.query('insert into auth.users(id) values($1)',[actor]);
  await db.query("insert into netbud.staff(user_id,role,active) values($1,'owner',true)",[actor]);
  await db.exec("update netbud.products set active=false;update netbud.products set sale_mode='hybrid' where id=5;");
  const sql=await readFile(new URL('../review/proposed-sandbox-test-order.sql',import.meta.url),'utf8');
  await db.exec(sql);await db.exec(sql);
  const result=(await db.query('select status,total_cents,shipping_cents,delivery,test_only from netbud.orders')).rows;
  assert.deepEqual(result,[{status:'accepted',total_cents:3900,shipping_cents:0,delivery:'pickup',test_only:true}]);
  assert.equal((await db.query('select count(*)::int n from netbud.customers')).rows[0].n,1);
  assert.equal((await db.query('select count(*)::int n from netbud.order_items')).rows[0].n,1);
  assert.equal((await db.query('select count(*)::int n from netbud.products where active')).rows[0].n,0);
  assert.equal((await db.query("select count(*)::int n from netbud.outbox where status='expired' and attempts=0 and sent_at is null")).rows[0].n,2);
  assert.equal((await db.query('select count(*)::int n from netbud.audit')).rows[0].n,2);
  assert.equal((await db.query('select count(*)::int n from netbud.payments')).rows[0].n,0);
 }finally{await db.close();}
});
