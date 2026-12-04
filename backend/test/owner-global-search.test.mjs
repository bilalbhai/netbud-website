import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {actors,database,order} from './database.mjs';
import {createAdmin} from '../src/admin.mjs';

test('global search finds live operations across record types and contact editing preserves verified identity',async t=>{
 const {db,repo}=await database();
 t.after(()=>db.close());
 await db.exec(`alter table netbud.orders drop constraint orders_test_only_check;
  create function netbud.order_reference(uuid) returns text language sql as $$select 'NB-'||upper($1::text)$$;
  create table netbud.customer_accounts(user_id uuid primary key,contact_id uuid references netbud.customers,
    first_name text,last_name text,phone text,verified_email text);
  create table netbud.homepage_previews(order_id uuid primary key,stage text);`);
 await db.exec(await readFile(new URL('../../supabase/migrations/20261204021142_owner_global_search.sql',import.meta.url),'utf8'));
 const client={name:'Example Buyer',email:'visible@example.test',phone:'+61491570156'};
 const visible=await repo.rpc('netbud_create',{p_body:{customer:client,items:[{product_id:1,quantity:1}],delivery:'none'},p_key:crypto.randomUUID(),p_hash:'visible'});
 await repo.rpc('netbud_create',{p_body:{...order('private@example.test'),customer:{...client,email:'private@example.test'}},p_key:crypto.randomUUID(),p_hash:'synthetic'});
 await db.query('update netbud.orders set test_only=false where id=$1',[visible.id]);
 const {rows:[contact]}=await db.query('select id from netbud.customers where email=$1',[client.email]);
 await db.query('insert into netbud.customer_accounts values($1,$2,$3,$4,$5,$6)',[actors.stranger,contact.id,'Example','Buyer',client.phone,client.email]);
 const {rows:[lead]}=await db.query("insert into netbud.enquiries (submission_id,form_type,source_url,fields) values ($1,'Website','https://example.test/contact',$2) returning id",
  [crypto.randomUUID(),JSON.stringify({name:'Buyer enquiry',email:'enquiry@example.test',message:'A private enquiry message'})]);
 const find=(p_search,p_actor=actors.owner)=>repo.rpc('netbud_owner_find',{p_actor,p_search});
 assert.deepEqual(new Set((await find('buyer')).map(row=>row.kind)),new Set(['order','customer','enquiry','project']));
 assert.equal(JSON.stringify(await find('buyer')).includes('private enquiry message'),false);
 assert.equal((await find('private@example.test')).length,0);
 await assert.rejects(find('buyer',actors.support),{status:403});
 assert.equal((await repo.rpc('netbud_owner_find',{p_actor:actors.owner,p_enquiry:lead.id})).fields.message,'A private enquiry message');
 const edit=(p_action,p_data={id:contact.id},p_actor=actors.owner)=>repo.rpc('netbud_owner_contact',{p_actor,p_action,p_data});
 const before=await edit('get');
 assert.equal(before.first_name,'Example');
 const input={id:contact.id,version:before.version,first_name:'Updated',last_name:'Customer',phone:'+61491570157',business:'Example Workshop'};
 await assert.rejects(edit('save',input,actors.support),{status:403});
 const after=await edit('save',input);
 assert.equal(after.email,client.email);
 assert.equal(after.first_name,'Updated');
 assert.equal((await db.query('select verified_email,phone from netbud.customer_accounts')).rows[0].verified_email,client.email);
 await assert.rejects(edit('save',input),{status:409});
 assert.equal((await db.query('select customer_id from netbud.orders where id=$1',[visible.id])).rows[0].customer_id,contact.id);
});

test('the privacy-preserving POST search remains a read at AAL2, while updating contact details requires fresh MFA',async()=>{
 const origin='https://example.test', calls=[];
 const repo={async rpc(name,args){calls.push({name,args});return [];}};
 const handler=identity=>createAdmin({repo,authenticate:async()=>identity,origin,media:{}});
 const request=(path,headers={Origin:origin})=>new Request(origin+'/api/admin/'+path,{method:'POST',headers});
 const change=handler({id:actors.owner,aal:'aal2',mfaAt:1});
 const call=(run,path,headers)=>run({request:request(path,headers),body:async()=>({query:'Example'}),reply:(status,data)=>Response.json(data,{status})});
 assert.equal((await call(change,'global-search')).status,200);
 assert.equal(calls[0].name,'netbud_owner_find');
 await assert.rejects(call(change,'customer-contact'),{code:'fresh_mfa_required'});
 await assert.rejects(call(change,'global-search',{Origin:'https://outside.test'}),{code:'origin_denied'});
 await assert.rejects(call(handler({id:actors.owner,aal:'aal1',mfaAt:0}),'global-search'),{code:'mfa_required'});
});
