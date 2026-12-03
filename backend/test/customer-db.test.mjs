import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {database,actors,order} from './database.mjs';
let db,repo,A=actors.stranger,B='10000000-0000-4000-8000-000000000006',S='20000000-0000-4000-8000-000000000001',T='20000000-0000-4000-8000-000000000002',oa,ob;
const emailA='a@example.test',emailB='b@example.test',hashA='a'.repeat(64),hashB='b'.repeat(64);
const args=(action,user=A,session=S,email=emailA,hash=hashA)=>({p_action:action,p_user:user,p_session:session,p_email:email,p_hash:hash});
before(async()=>{
 ({db,repo}=await database());
 await db.exec('alter table auth.users add email text,add email_confirmed_at timestamptz,add deleted_at timestamptz,add banned_until timestamptz');
 await db.query('update auth.users set email=$1,email_confirmed_at=now() where id=$2',[emailA,A]);await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[B,emailB]);
 await db.query('update auth.users set email=$1,email_confirmed_at=now() where id=$2',['owner@example.test',actors.owner]);
 await db.query('insert into auth.sessions(id,user_id) values($1,$2),($3,$4)',[S,A,T,B]);
 oa=await repo.rpc('netbud_create',{p_body:order(emailA),p_key:crypto.randomUUID(),p_hash:'a'});ob=await repo.rpc('netbud_create',{p_body:order(emailB),p_key:crypto.randomUUID(),p_hash:'b'});
 await db.exec(await readFile(new URL('../review/022_customer_passwordless.sql',import.meta.url),'utf8'));
});
after(async()=>{await db?.close();});
test('customer tables RLS, schema denial and service-only RPC preserve financial permissions',async()=>{
 for(const table of ['customer_accounts','customer_auth_sessions']){assert.equal((await db.query('select relrowsecurity from pg_class where oid=$1::regclass',['netbud.'+table])).rows[0].relrowsecurity,true);for(const role of ['anon','authenticated','service_role'])assert.equal((await db.query('select has_table_privilege($1,$2,\'select\') ok',[role,'netbud.'+table])).rows[0].ok,false);}
 for(const role of ['anon','authenticated'])assert.equal((await db.query("select has_function_privilege($1,'public.netbud_customer_auth(text,uuid,uuid,text,text,uuid,integer)','execute') ok",[role])).rows[0].ok,false);
 assert.equal((await db.query("select has_function_privilege('service_role','public.netbud_customer_auth(text,uuid,uuid,text,text,uuid,integer)','execute') ok")).rows[0].ok,true);
});
test('staff email is ineligible; verified customer account and persistent session do not create contact placeholders',async()=>{
 assert.equal((await repo.rpc('netbud_customer_auth',{p_action:'eligible',p_email:'owner@example.test'})).eligible,false);
 assert.equal((await repo.rpc('netbud_customer_auth',args('enrol'))).authenticated,true);
 assert.equal((await repo.rpc('netbud_customer_auth',args('enrol',B,T,emailB,hashB))).authenticated,true);
 const count=(await db.query('select count(*)::int n from netbud.customers')).rows[0].n;assert.equal(count,2);
 const duration=(await db.query("select extract(epoch from expires_at-created_at)::int n from netbud.customer_auth_sessions where token_hash=$1",[hashA])).rows[0].n;assert.equal(duration,2592000);
});
test('customer A sees own order only, guessing customer B order returns empty',async()=>{
 const a=await repo.rpc('netbud_customer_auth',args('orders'));assert.equal(a.orders.length,1);assert.equal(a.orders[0].id,oa.id);assert.ok(!JSON.stringify(a).includes(ob.id));
 const denied=await repo.rpc('netbud_customer_auth',{...args('orders'),p_order:ob.id});assert.equal(denied.orders.length,0);
 assert.equal((await repo.rpc('netbud_customer_auth',args('orders',B,T,emailB,hashB))).orders[0].id,ob.id);
});
test('wrong session, forged email and staff UUID are denied independent of AAL1',async()=>{
 for(const a of [args('session',A,T),args('session',A,S,emailB),args('session',actors.owner,S,'owner@example.test'),args('session',B,T,emailB,hashA)])await assert.rejects(repo.rpc('netbud_customer_auth',a),e=>e.status===403);
});
test('customer creation binds verified contact atomically; mismatched email and browser price denied',async()=>{
 await assert.rejects(repo.rpc('netbud_customer_create',{p_user:A,p_session:S,p_hash:hashA,p_email:emailA,p_body:order(emailB),p_key:crypto.randomUUID(),p_request_hash:'bad'}),e=>e.status===403);
 const q={p_user:A,p_session:S,p_hash:hashA,p_email:emailA,p_body:order(emailA),p_key:crypto.randomUUID(),p_request_hash:'safe'};
 const first=await repo.rpc('netbud_customer_create',q),again=await repo.rpc('netbud_customer_create',q);assert.equal(first.id,again.id);assert.equal(first.total_cents,3900);
});
test('email change, Auth revocation and local logout invalidate customer session',async()=>{
 await db.query('update auth.users set email=$1 where id=$2',['changed@example.test',A]);await assert.rejects(repo.rpc('netbud_customer_auth',args('session')),e=>e.status===403);await db.query('update auth.users set email=$1 where id=$2',[emailA,A]);
 await db.query('update auth.sessions set not_after=now()-interval \'1 second\' where id=$1',[S]);await assert.rejects(repo.rpc('netbud_customer_auth',args('session')),e=>e.status===403);await db.query('update auth.sessions set not_after=null where id=$1',[S]);
 await repo.rpc('netbud_customer_auth',args('logout'));await assert.rejects(repo.rpc('netbud_customer_auth',args('session')),e=>e.status===403);
});
