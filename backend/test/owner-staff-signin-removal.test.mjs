import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {actors,database} from './database.mjs';
import {createAdmin} from '../src/admin.mjs';
import {staffSigninRemoval} from '../src/staff-signin-removal.mjs';

test('archived staff sign-in removal protects owner and customer identities and preserves history',async t=>{
 const {db,repo}=await database();
 t.after(()=>db.close());
 await db.exec(`alter table auth.users add email text,add deleted_at timestamptz,add last_sign_in_at timestamptz;
  alter table storage.objects add owner_id text;
  create table netbud.customer_accounts(user_id uuid,verified_email text);`);
 for(const file of ['20261203223357_owner_staff_lifecycle','20261204023703_owner_staff_signin_removal']){
  await db.exec(await readFile(new URL('../../supabase/migrations/'+file+'.sql',import.meta.url),'utf8'));
 }
 const step=(p_target,p_action,p_actor=actors.owner)=>repo.rpc('netbud_staff_signin_removal',{p_actor,p_target,p_action});
 const archive=p_target=>repo.rpc('netbud_owner_staff',{p_actor:actors.owner,p_action:'remove',p_data:{id:p_target}});
 const {support,designer,fulfilment,owner}=actors;
 await db.query('update auth.users set email=$1 where id=$2',['archived@example.test',support]);
 await assert.rejects(step(owner,'start'),{status:403});
 await assert.rejects(step(designer,'status',support),{status:403});
 assert.equal((await step(support,'start')).reason,'archive_staff_first');
 await archive(designer);
 await db.query('insert into netbud.customer_accounts values($1,$2)',[designer,'customer@example.test']);
 assert.equal((await step(designer,'start')).reason,'customer_identity_retained');
 await archive(fulfilment);
 await db.query('insert into storage.objects(id,owner_id) values($1,$2)',[crypto.randomUUID(),fulfilment]);
 assert.equal((await step(fulfilment,'start')).reason,'storage_owner_retained');
 await archive(support);
 assert.equal((await step(support,'status')).eligible,true);
 assert.equal((await step(support,'start')).authorised,true);
 assert.equal((await step(support,'start')).reason,'verification_pending');
 await db.query('update auth.users set deleted_at=now() where id=$1',[support]);
 assert.equal((await step(support,'verify')).removed,true);
 assert.equal((await step(support,'verify')).removed,true);
 const {rows}=await db.query("select count(*)::int as count from netbud.audit where action='archived_staff_signin_removed'");
 assert.equal(rows[0].count,1);
 assert.equal((await db.query('select active from netbud.staff where user_id=$1',[support])).rows[0].active,false);
});

test('the Auth adapter reads the exact UUID and only requests server-side soft deletion',async()=>{
 const steps=[];
 const provider=staffSigninRemoval({SUPABASE_URL:'https://synthetic.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'sb_secret_synthetic'},async(url,options)=>{
  steps.push({url:url.href,method:options.method,body:options.body});
  assert.equal(options.headers.apikey,'sb_secret_synthetic');
  assert.equal(options.redirect,'error');
  return options.method==='GET'?Response.json({id:actors.support}):new Response(null,{status:204});
 });
 await provider(actors.support);
 assert.deepEqual(steps.map(step=>step.method),['GET','DELETE']);
 assert.ok(steps.every(step=>step.url.endsWith(actors.support)));
 assert.deepEqual(JSON.parse(steps[1].body),{should_soft_delete:true});
});

test('admin deletion explicitly confirms the target and uses stored Auth verification for the result',async()=>{
 const origin='https://www.netbud.com.au',calls=[];
 const handle=createAdmin({origin,authenticate:async()=>({id:actors.owner,aal:'aal2',mfaAt:Date.now()/1000}),
  removeSignin:async id=>{calls.push('provider:'+id);throw Error('Synthetic timeout');},
  repo:{rpc:async(name,args)=>{
   assert.equal(name,'netbud_staff_signin_removal');
   calls.push(args.p_action);
   return args.p_action==='start'?{authorised:true}:{removed:true};
  }}});
 const request=new Request(origin+'/api/admin/staff-sign-in',{method:'POST',headers:{Origin:origin}});
 const run=confirm=>handle({request,body:async()=>({id:actors.support,confirm}),reply:(status,data)=>Response.json(data,{status})});
 await assert.rejects(run('wrong'),{code:'invalid_input'});
 assert.deepEqual(calls,[]);
 assert.deepEqual(await (await run('DELETE SIGN-IN')).json(),{removed:true});
 assert.deepEqual(calls,['start','provider:'+actors.support,'verify']);
});
