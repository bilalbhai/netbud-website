import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {actors,database} from './database.mjs';

test('website and artwork workspaces track milestones without sharing private data or duplicating mail',async t=>{
 const {db,repo}=await database();
 t.after(()=>db.close());
 await db.exec(`alter table auth.users add email text,add email_confirmed_at timestamptz,add deleted_at timestamptz,add banned_until timestamptz;
  create function netbud.order_reference(uuid) returns text language sql as $$select 'NB-'||upper($1::text)$$;`);
 for(const f of ['021_production_boundary','022_customer_passwordless','023_stripe_live','homepage_preview']){
  await db.exec(await readFile(new URL('../review/'+f+'.sql',import.meta.url),'utf8'));
 }
 for(const f of ['20261203093837_owner_communication_notifications','20261203202043_owner_communications',
  '20261203222639_owner_mail_templates','20261204010826_owner_catalogue','20261204020145_owner_quote_proposals',
  '20261204015106_owner_reporting','20261204022010_owner_fulfilment_followup','20261204022455_owner_project_workspace',
  '20261204023329_owner_workflow_email_templates','20261204040943_owner_attention_followups']){
  await db.exec(await readFile(new URL('../../supabase/migrations/'+f+'.sql',import.meta.url),'utf8'));
 }
 await db.exec("update netbud.production_readiness set email_verified=true,bot_verified=true,recovery_verified=true,business_verified=true,intake_enabled=true;update netbud.products set tax_class='taxable';");
 const address='project@example.invalid';
 const create=async(product_id,delivery)=>{
  const body={customer:{name:'Synthetic Buyer',email:address,phone:'0491570156'},items:[{product_id,quantity:1}],delivery};
  return repo.rpc('netbud_create',{p_body:body,p_key:crypto.randomUUID(),p_hash:'workspace-fixture'});
 };
 const website=await create(1,'none');
 const nfc=await create(5,'pickup');
 await db.query("update netbud.orders set status='accepted' where id=$1",[nfc.id]);
 const call=(p_action,p_data={},p_actor=actors.owner)=>repo.rpc('netbud_owner_work',{p_actor,p_action,p_data});
 assert.ok((await call('projects')).some(row=>row.order_id===website.id));
 const art=(await call('artwork')).find(row=>row.order_id===nfc.id);
 assert.equal(art.artwork_status,'awaiting');
 const artwork={order_id:nfc.id,item_id:art.item_id,request_id:crypto.randomUUID(),message:'Send the two sides as separate images.'};
 assert.equal((await call('request_artwork',artwork)).queued,true);
 assert.equal((await call('request_artwork',artwork)).replayed,true);
 const project={order_id:website.id,request_id:crypto.randomUUID(),revision:0,stage:'client_review',checklist:['brief','design'],
  preview_url:'https://preview.example.invalid/private-layout',message:'The design is ready for review.',notify:true};
 const template=(p_action,p_data,p_key=null)=>repo.rpc('netbud_mail_templates',{p_actor:actors.owner,p_action,p_kind:'website_project_update',p_data,p_key});
 const templateDraft=await template('draft',{subject:'Custom project update {{order_number}}',body:'Hello.\n\n{{message}}'},crypto.randomUUID());
 await template('publish',{version:templateDraft.id,expected:null});
 await assert.rejects(call('save_project',project,actors.designer),{status:403});
 const saved=await call('save_project',project);
 assert.equal(saved.revision,1);
 assert.equal((await call('save_project',project)).replayed,true);
 await assert.rejects(call('save_project',{...project,stage:'completed'}),{status:409});
 async function login(email,user){
  const id=crypto.randomUUID();
  await db.query('insert into auth.users(id) values($1) on conflict do nothing',[user]);
  await db.query('update auth.users set email=$1,email_confirmed_at=now() where id=$2',[email,user]);
  await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[id,user]);
  const principal={p_user:user,p_session:id,p_hash:crypto.randomUUID().replaceAll('-','').repeat(2),p_email:email};
  await repo.rpc('netbud_customer_auth',{...principal,p_action:'enrol'});
  return (action,data={})=>repo.rpc('netbud_customer_project',{...principal,p_action:action,p_data:data});
 }
 const buyer=await login(address,actors.stranger);
 const stranger=await login('other@example.invalid',crypto.randomUUID());
 const visible=await buyer('list');
 assert.equal(visible[0].preview_url,project.preview_url);
 assert.equal(visible[0].stage,'client_review');
 assert.equal('checklist' in visible[0],false);
 assert.deepEqual(await stranger('list'),[]);
 const feedback={id:website.id,request_id:crypto.randomUUID(),message:'Please lighten the navigation colour.'};
 await assert.rejects(stranger('feedback',feedback),{status:403});
 assert.equal((await buyer('feedback',feedback)).replayed,false);
 assert.equal((await buyer('feedback',feedback)).replayed,true);
 assert.equal((await call('projects')).find(row=>row.order_id===website.id).feedback[0].feedback,feedback.message);
 const attention=p_actor=>repo.rpc('netbud_owner_attention',{p_actor});
 const overview=await attention(actors.owner);
 assert.equal(overview.counts.artwork,1);
 assert.equal(overview.counts.feedback,1);
 assert.equal(overview.rows.find(row=>row.reason==='feedback').record_id,website.id);
 assert.equal(JSON.stringify(overview).includes(feedback.message),false);
 await assert.rejects(attention(actors.designer),{status:403});
 const focused=await call('projects',{focus_order:website.id});
 assert.equal(focused[0].order_id,website.id);
 await call('save_project',{...project,revision:1,request_id:crypto.randomUUID(),notify:false,message:''});
 assert.equal((await attention(actors.owner)).counts.feedback,undefined);
 const {rows}=await db.query("select body from netbud.owner_mail where subject like 'Custom project update%'");
 assert.equal(rows.length,1);
 assert.equal(rows[0].body.includes(project.preview_url),false);
 assert.match(rows[0].body,/^Hello\.\n\nThe design is ready for review\./);
 assert.equal((await db.query('select count(*)::int c from netbud.payments')).rows[0].c,0);
});
