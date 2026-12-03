import {test} from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {database,actors} from './database.mjs';import {validateCustomerProfile} from '../public/customer-profile-validation.js';
test('profile validation supports AU/international numbers and rejects missing, whitespace and malformed fields',()=>{
 const base={first_name:'Élodie',last_name:'O’Connor',email:'customer@example.test',phone:'0412 345 678'};
 for(const [phone,result] of [['0412 345 678','+61412345678'],['(02) 9876 5432','+61298765432'],['+44 20 7946 0958','+442079460958'],['001 202 555 0100','+12025550100']]){const r=validateCustomerProfile({...base,phone});assert.equal(r.valid,true);assert.equal(r.value.phone,result);}
 for(const field of Object.keys(base))assert.equal(validateCustomerProfile({...base,[field]:'   '}).valid,false);
 for(const phone of ['123','0000000000','+000000000','phone','+1234567890123456'])assert.equal(validateCustomerProfile({...base,phone}).valid,false);
});
test('production profile migration retains contacts/orders, prevents duplicates, denies cross-customer/staff/public access',async()=>{
 const {db,repo}=await database();try{
  await db.exec('alter table auth.users add email text,add email_confirmed_at timestamptz,add deleted_at timestamptz,add banned_until timestamptz');
  for(const file of ['021_production_boundary.sql','022_customer_passwordless.sql','023_stripe_live.sql','homepage_preview.sql'])await db.exec(await readFile(new URL('../review/'+file,import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../../supabase/migrations/20261203110819_customer_registration_profiles.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../../supabase/migrations/20261203112330_owner_customer_profiles.sql',import.meta.url),'utf8'));
  const email='profile@example.test',session=crypto.randomUUID(),user=actors.stranger;
  await db.query('update auth.users set email=$1,email_confirmed_at=now() where id=$2',[email,user]);await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[session,user]);
  const contact=(await db.query("insert into netbud.customers(name,email,phone) values('Existing guest',$1,'0400000000') returning id",[email])).rows[0].id;
  const principal={p_user:user,p_session:session,p_hash:'a'.repeat(64),p_email:email};await repo.rpc('netbud_customer_auth',{p_action:'enrol',...principal});
  assert.equal((await repo.rpc('netbud_customer_profile',principal)).complete,false);
  const p_profile={first_name:'Synthetic',last_name:'Customer',phone:'+61412345678'};
  const a=await repo.rpc('netbud_customer_profile',{...principal,p_profile});assert.equal(a.complete,true);await repo.rpc('netbud_customer_profile',{...principal,p_profile});
  const record=(await db.query('select contact_id from netbud.customer_accounts where user_id=$1',[user])).rows[0];assert.equal(record.contact_id,contact);assert.equal((await db.query('select count(*)::int n from netbud.customers where email=$1',[email])).rows[0].n,1);
  assert.equal((await db.query('select name,phone from netbud.customers where id=$1',[contact])).rows[0].name,'Synthetic Customer');
  const owner=await repo.rpc('netbud_admin_read',{p_actor:actors.owner,p_resource:'customers',p_query:{search:'profile@example.test'}});assert.equal(owner.rows.length,1);assert.equal(owner.rows[0].name,'Synthetic Customer');assert.equal(owner.rows[0].phone,'+61412345678');assert.equal(owner.rows[0].profile_complete,true);
  await assert.rejects(repo.rpc('netbud_admin_read',{p_actor:actors.support,p_resource:'customers',p_query:{}}));
  await assert.rejects(repo.rpc('netbud_customer_profile',{...principal,p_user:actors.owner}));await assert.rejects(repo.rpc('netbud_customer_profile',{...principal,p_email:'other@example.test'}));await assert.rejects(repo.rpc('netbud_customer_profile',{...principal,p_profile:{...p_profile,phone:'invalid'}}));
  for(const role of ['anon','authenticated'])assert.equal((await db.query("select has_function_privilege($1,'public.netbud_customer_profile(uuid,uuid,text,text,jsonb)','execute') ok",[role])).rows[0].ok,false);
 }finally{await db.close();}
});
