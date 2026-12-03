import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {actors,database} from './database.mjs';
import {createAdmin} from '../src/admin.mjs';

test('staff lifecycle requires an owner and revokes application access without deleting business history',async()=>{
 const {db,repo}=await database();
 try{
  await db.exec('alter table auth.users add email text,add last_sign_in_at timestamptz');
  await db.query('update auth.users set email=$1 where id=$2',['desk@example.test',actors.support]);
  const migration=await readFile(new URL('../../supabase/migrations/20261203223357_owner_staff_lifecycle.sql',import.meta.url),'utf8');
  await db.exec(migration);
  const call=(action,data={},actor=actors.owner)=>repo.rpc('netbud_owner_staff',{p_actor:actor,p_action:action,p_data:data});
  const session=async()=>{
   const value=crypto.randomUUID();
   await db.query('insert into auth.sessions (id,user_id,created_at) values($1,$2,clock_timestamp())',[value,actors.support]);
   return value;
  };
  const live=id=>repo.rpc('netbud_staff_session_live',{p_actor:actors.support,p_session:id});
  const target={id:actors.support},oldSession=await session();
  assert.equal(await live(oldSession),true);
  assert.equal((await call('list',{search:'desk@example.test'})).rows[0].role,'support');
  await assert.rejects(call('revoke',target,actors.support),{status:403});
  await assert.rejects(call('suspend',{id:actors.owner}),{status:403});
  await call('edit',{...target,role:'designer',name:'Example staff'});
  assert.equal(await live(oldSession),false);
  assert.equal((await call('list',{search:'Example staff'})).rows[0].role,'designer');
  const afterEdit=await session();
  await call('revoke',target);assert.equal(await live(afterEdit),false);
  await call('suspend',target);await assert.rejects(live(afterEdit),{status:403});
  await call('reactivate',target);assert.equal(await live(afterEdit),false);
  assert.equal(await live(await session()),true);
  await call('remove',target);await assert.rejects(call('reactivate',target),{status:403});
  const removed=(await call('list',{search:'Example staff'})).rows[0];
  assert.equal(removed.active,false);assert.ok(removed.removed_at);
  assert.equal((await call('activity',{id:actors.owner})).rows.length,5);
  assert.equal((await db.query("select has_function_privilege('authenticated','public.netbud_owner_staff(uuid,text,jsonb)','execute') as ok")).rows[0].ok,false);
 }finally{await db.close();}
});
test('staff management checks recent MFA before attempting a mutation',async()=>{
 const origin='https://www.netbud.com.au';
 const run=(mfaAt)=>createAdmin({origin,authenticate:async()=>({id:actors.owner,aal:'aal2',mfaAt}),repo:{async rpc(name,args){
  assert.equal(name,'netbud_owner_staff');assert.equal(args.p_actor,actors.owner);return {changed:true};
 }}})({request:new Request(origin+'/api/admin/staff-management',{method:'POST',headers:{Origin:origin}}),
  body:async()=>({action:'revoke',data:{id:actors.support}}),reply:(status,data)=>Response.json(data,{status})});
 await assert.rejects(run(1),{code:'fresh_mfa_required'});
 assert.equal((await run(Date.now()/1000)).status,200);
});
