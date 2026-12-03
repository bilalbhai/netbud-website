import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {database,actors,order} from './database.mjs';
import {createAdmin} from '../src/admin.mjs';
test('six audited CSV datasets exclude synthetic orders and filter by Sydney business date',async()=>{
 const {db,repo}=await database();
 try{
  const visible=await repo.rpc('netbud_create',{p_body:order(),p_key:crypto.randomUUID(),p_hash:'visible'});
  await repo.rpc('netbud_create',{p_body:order('test-only@example.test'),p_key:crypto.randomUUID(),p_hash:'hidden'});
  // The isolated foundation lacks production account tables and restricts orders to test-only.
  await db.exec(`alter table netbud.orders drop constraint orders_test_only_check;
    create table netbud.customer_accounts(user_id uuid primary key,contact_id uuid,first_name text,last_name text,phone text,verified_email text,created_at timestamptz);
    create function netbud.order_reference(uuid) returns text language sql as 'select ''620221401''::text'`);
  await db.query("update netbud.orders set test_only=false,created_at='2026-12-03T13:05:00Z' where id=$1",[visible.id]);
  await db.exec(await readFile(new URL('../../supabase/migrations/20261203202625_owner_business_exports.sql',import.meta.url),'utf8'));
  const exportRows=(kind,extra={})=>repo.rpc('netbud_owner_export',{p_actor:actors.owner,p_kind:kind,...extra});
  const orders=await exportRows('orders',{p_from:'2026-12-04',p_to:'2026-12-04'});
  assert.equal(orders.length,1);assert.equal(orders[0].order_number,'620221401');
  assert.equal(orders[0].received_cents,0);assert.equal(orders[0].address,undefined);
  assert.deepEqual(await exportRows('orders',{p_to:'2026-12-03'}),[]);
  assert.equal((await exportRows('customers')).length,1);
  assert.ok((await exportRows('products')).length>0);
  for(const kind of ['quotations','fulfilment','payments'])assert.deepEqual(await exportRows(kind),[]);
  await assert.rejects(repo.rpc('netbud_owner_export',{p_actor:actors.support,p_kind:'customers'}),{status:403});
  assert.ok(!(await db.query("select has_function_privilege('authenticated','public.netbud_owner_export(uuid,text,date,date,integer)','execute') as ok")).rows[0].ok);
  assert.equal(Number((await db.query("select count(*) as n from netbud.audit where action='owner_csv_export'")).rows[0].n),7);
 }finally{await db.close();}
});
test('business CSV rejects stale assurance and preserves spreadsheet formula protection',async()=>{
 const origin='https://www.netbud.com.au';let calls=0;
 const run=(mfaAt,query)=>createAdmin({origin,authenticate:async()=>({id:actors.owner,aal:'aal2',mfaAt}),
  repo:{async rpc(){calls++;return [{name:'=1+1',email:'sample@example.test'}];}}})({request:new Request(origin+'/api/admin/business-export?'+query),reply:Response.json});
 await assert.rejects(run(1,'kind=customers'),{code:'fresh_mfa_required'});
 await assert.rejects(run(Date.now()/1000,'kind=customers&from=2026-02-31'),{code:'invalid_input'});
 assert.equal(calls,0);
 const response=await run(Date.now()/1000,'kind=customers');
 assert.equal(response.headers.get('Cache-Control'),'no-store');
 assert.match(await response.text(),/"'=1\+1"/);
});
