import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {actors,database,order} from './database.mjs';

async function fixture(t) {
 const {db,repo}=await database();
 t.after(()=>db.close());
 await db.exec('alter table auth.users add email text,add last_sign_in_at timestamptz,add email_confirmed_at timestamptz; alter table auth.sessions add aal text;');
 for(const file of ['20261203223357_owner_staff_lifecycle','20261203231057_staff_custom_roles','20261203231216_staff_secure_invites']){
  await db.exec(await readFile(new URL('../../supabase/migrations/'+file+'.sql',import.meta.url),'utf8'));
 }
 return {db,repo};
}

test('individual permissions can narrow an assigned staff role, and the original RPCs cannot be called directly',async t=>{
 const {db,repo}=await fixture(t);
 const permissions=(p_action,p_data={},p_actor=actors.owner)=>repo.rpc('netbud_staff_permissions',{p_actor,p_action,p_data});
 const created=await repo.rpc('netbud_create',{p_body:order(),p_key:crypto.randomUUID(),p_hash:'staff-fixture'});
 const write=(p_action,p_data,p_actor=actors.owner)=>repo.rpc('netbud_admin_write',{p_actor,p_action,p_data,p_key:crypto.randomUUID(),p_hash:'staff-action'});
 const read=(p_actor,p_resource,p_query={})=>repo.rpc('netbud_admin_read',{p_actor,p_resource,p_query});
 await assert.rejects(read(actors.support,'order',{id:created.id}),{status:403});
 await write('assign',{order_id:created.id,staff_id:actors.support});
 const custom=await permissions('role_save',{label:'Read only',base_role:'support',capabilities:['orders']});
 await assert.rejects(permissions('member_save',{id:actors.support,role_id:custom.id,capabilities:['note']}),{status:400});
 await assert.rejects(permissions('role_save',{label:'Escalated',base_role:'support',capabilities:['manual_payment']}),{status:400});
 await assert.rejects(permissions('roles',{},actors.support),{status:403});
 await permissions('member_save',{id:actors.support,role_id:custom.id,capabilities:null});
 assert.deepEqual((await read(actors.support,'session')).capabilities,['orders']);
 assert.equal((await read(actors.support,'order',{id:created.id})).id,created.id);
 await assert.rejects(write('note',{order_id:created.id,note:'Synthetic note'},actors.support),{status:403});
 await assert.rejects(read(actors.support,'enquiries'),{status:403});
 await permissions('member_save',{id:actors.support,role_id:custom.id,capabilities:[]});
 await assert.rejects(repo.rpc('netbud_order',{p_actor:actors.support,p_order:created.id}),{status:403});
 assert.equal((await read(actors.owner,'order',{id:created.id})).id,created.id);
 const {rows}=await db.query("select has_function_privilege('service_role','public.netbud_admin_write_before_access(uuid,text,jsonb,uuid,text)','execute') as old,has_function_privilege('authenticated','public.netbud_staff_permissions(uuid,text,jsonb)','execute') as auth");
 assert.deepEqual(rows[0],{old:false,auth:false});
});

test('invitations require verified email, bound identity and AAL2 and cannot be reused from a new session',async t=>{
 const {db,repo}=await fixture(t);
 const recipient='invited@example.test';
 await db.query('update auth.users set email=$1,email_confirmed_at=now() where id=$2',[recipient,actors.stranger]);
 const invite=(p_action,p_data={},p_actor=actors.owner)=>repo.rpc('netbud_staff_invitation',{p_actor,p_action,p_data});
 const data={email:recipient,name:'Synthetic staff',role:'designer',digest:'a'.repeat(64)};
 await assert.rejects(invite('create',data,actors.support),{status:403});
 const {id}=await invite('create',data);
 await assert.rejects(invite('create',{...data,digest:'b'.repeat(64)}),{status:409});
 const {invitations}=await invite('list');
 assert.equal(invitations[0].id,id);
 assert.equal('token_digest' in invitations[0],false);
 const addSession=async(p_actor,aal)=>{
  const session=crypto.randomUUID();
  await db.query('insert into auth.sessions(id,user_id,aal) values($1,$2,$3)',[session,p_actor,aal]);
  return session;
 };
 const accept=(p_actor,p_session,p_digest=data.digest)=>repo.rpc('netbud_accept_staff_invitation',{p_actor,p_session,p_digest});
 await assert.rejects(accept(actors.stranger,await addSession(actors.stranger,'aal1')),{status:403});
 const other=crypto.randomUUID();
 await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[other,recipient]);
 await assert.rejects(accept(other,await addSession(other,'aal2')),{status:403});
 const session=await addSession(actors.stranger,'aal2');
 await assert.rejects(accept(actors.stranger,session,'b'.repeat(64)),{status:403});
 assert.equal(await accept(actors.stranger,session),true);
 assert.equal(await accept(actors.stranger,session),true);
 await assert.rejects(accept(actors.stranger,await addSession(actors.stranger,'aal2')),{status:403});
 assert.equal(await repo.rpc('netbud_staff',{p_actor:actors.stranger}),'designer');
 const {rows}=await db.query("select count(*)::int as count from netbud.audit where action='staff_invitation_accepted'");
 assert.equal(rows[0].count,1);
 const revoked=await invite('create',{...data,email:'revoked@example.test',digest:'c'.repeat(64)});
 await invite('revoke',revoked);
 assert.ok((await invite('list')).invitations.find(row=>row.id===revoked.id).revoked_at);
});
