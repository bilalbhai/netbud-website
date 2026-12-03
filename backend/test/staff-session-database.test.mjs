import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {database,actors} from './database.mjs';
test('remembered staff sessions accept valid older sessions but deny expired, revoked, unrelated and disabled staff',async()=>{
 const {db,repo}=await database();
 try{
  await db.exec(await readFile(new URL('../../supabase/migrations/20261203092014_remembered_staff_sessions.sql',import.meta.url),'utf8'));
  const id=crypto.randomUUID();
  await db.query("insert into auth.sessions(id,user_id,created_at) values($1,$2,now()-interval '2 days')",[id,actors.owner]);
  assert.equal(await repo.rpc('netbud_staff_session_live',{p_actor:actors.owner,p_session:id}),true);
  assert.equal(await repo.rpc('netbud_staff_session_live',{p_actor:actors.designer,p_session:id}),false);
  await db.query("update auth.sessions set not_after=now()-interval '1 second' where id=$1",[id]);
  assert.equal(await repo.rpc('netbud_staff_session_live',{p_actor:actors.owner,p_session:id}),false);
  await db.query("update auth.sessions set not_after=null,created_at=now()-interval '31 days' where id=$1",[id]);
  assert.equal(await repo.rpc('netbud_staff_session_live',{p_actor:actors.owner,p_session:id}),false);
  await db.query('delete from auth.sessions where id=$1',[id]);
  assert.equal(await repo.rpc('netbud_staff_session_live',{p_actor:actors.owner,p_session:id}),false);
  await db.exec('update netbud.staff set active=false');
  await assert.rejects(repo.rpc('netbud_staff_session_live',{p_actor:actors.owner,p_session:id}));
  const grants=await db.query("select has_function_privilege('anon','public.netbud_staff_session_live(uuid,uuid)','execute') a,has_function_privilege('authenticated','public.netbud_staff_session_live(uuid,uuid)','execute') u");
  assert.deepEqual(grants.rows[0],{a:false,u:false});
 }finally{await db.close();}
});
