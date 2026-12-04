import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {actors,database,order} from './database.mjs';
import {createAdmin} from '../src/admin.mjs';
import {createApi} from '../src/api.mjs';
import {catalogueImageType,catalogueMedia} from '../src/catalogue-media.mjs';

const image='images/demo-care.webp';
const sample={name:'Synthetic design service',slug:'synthetic-design-service',description:'A process designed for the test.',category:'Design',sale_mode:'fixed',price_cents:5600,physical:false,variant_of:null,image};
const migration=new URL('../../supabase/migrations/20261204010826_owner_catalogue.sql',import.meta.url);

test('owner catalogue drafts, enablement and archive use the authoritative checkout rows',async t=>{
 const {db,repo}=await database();
 t.after(()=>db.close());
 const snapshot=(await db.query('select id,name,price_cents,active from netbud.products order by id')).rows;
 await db.exec(await readFile(migration,'utf8'));
 assert.deepEqual((await db.query('select id,name,price_cents,active from netbud.products order by id')).rows,snapshot);
 const call=(p_action,p_data={},p_actor=actors.owner)=>repo.rpc('netbud_owner_catalogue',{p_actor,p_action,p_data});
 const publicRows=()=>repo.rpc('netbud_catalogue_display');
 const amount=id=>repo.rpc('netbud_estimate',{p_items:[{product_id:id,quantity:2}],p_delivery:'none'});
 await assert.rejects(call('list',{},actors.designer),{status:403});
 await assert.rejects(call('create',{key:crypto.randomUUID(),product:sample},actors.support),{status:403});
 await assert.rejects(call('save',{id:21,revision:0,product:sample}),{status:400});
 const key=crypto.randomUUID();
 const drafted=await call('create',{key,product:sample});
 assert.deepEqual(await call('create',{key,product:sample}),drafted);
 await assert.rejects(call('create',{key,product:{...sample,price_cents:1}}),{status:409});
 assert.ok(drafted.id>=1000);
 assert.equal(drafted.state,'draft');
 assert.equal((await publicRows()).some(p=>p.id===drafted.id),false);
 await assert.rejects(amount(drafted.id),{status:400});
 await assert.rejects(call('save',{id:drafted.id,revision:0,product:sample}),{status:409});
 const published=await call('publish',drafted);
 assert.equal((await publicRows()).find(p=>p.id===drafted.id).display.name,sample.name);
 assert.equal((await amount(drafted.id)).total_cents,11200);
 const input={...order(),items:[{product_id:drafted.id,quantity:2}],delivery:'none'};
 const placed=await repo.rpc('netbud_create',{p_body:input,p_key:crypto.randomUUID(),p_hash:'catalogue-test'});
 assert.equal(placed.total_cents,11200);
 const updated=await call('save',{...published,product:{...sample,price_cents:5900}});
 assert.equal((await amount(drafted.id)).total_cents,11200);
 const second=await call('publish',updated);
 assert.equal((await amount(drafted.id)).total_cents,11800);
 assert.equal((await db.query('select total_cents from netbud.orders where id=$1',[placed.id])).rows[0].total_cents,11200);
 const variant=await call('create',{key:crypto.randomUUID(),product:{...sample,name:'Larger option',slug:'synthetic-design-larger',variant_of:drafted.id}});
 await call('publish',variant);
 assert.equal((await publicRows()).find(p=>p.id===variant.id).variant_of,drafted.id);
 await assert.rejects(call('archive',second),{status:409});
 await call('archive',{id:variant.id,revision:2});
 await call('disable',second);
 assert.deepEqual((await publicRows()).find(p=>p.id===drafted.id),{id:drafted.id,available:false});
 await assert.rejects(amount(drafted.id),{status:400});
 assert.equal((await db.query("select not has_function_privilege('authenticated','public.netbud_owner_catalogue(uuid,text,jsonb)','execute') as restricted")).rows[0].restricted,true);
});

test('uploaded images are private until attached to an active publication',async t=>{
 const {db,repo}=await database();
 t.after(()=>db.close());
 await db.exec(await readFile(migration,'utf8'));
 const name=crypto.randomUUID();
 const path='/api/shop-images/'+name;
 const call=(p_action,p_data)=>repo.rpc('netbud_owner_catalogue',{p_actor:actors.owner,p_action,p_data});
 const visible=()=>repo.rpc('netbud_catalogue_image',{p_name:name});
 await assert.rejects(call('create',{key:crypto.randomUUID(),product:{...sample,image:path}}),{status:400});
 await db.query('insert into storage.objects(id,bucket_id,name) values($1,$2,$3)',[crypto.randomUUID(),'netbud-catalogue',name]);
 const draft=await call('create',{key:crypto.randomUUID(),product:{...sample,image:path}});
 assert.equal(await visible(),false);
 const live=await call('publish',draft);
 assert.equal(await visible(),true);
 await call('archive',live);
 assert.equal(await visible(),false);
});

test('image transfer validates supported bytes and keeps provider keys inside the server request',async()=>{
 const png=Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+m2foAAAAASUVORK5CYII=','base64'));
 assert.equal(catalogueImageType(png),'image/png');
 assert.equal(catalogueImageType(png.subarray(0,8)),null);
 assert.equal(catalogueImageType(Uint8Array.from([82,73,70,70,4,0,0,0,87,69,66,80])),null);
 let upload;
 const media=catalogueMedia({SUPABASE_URL:'https://example.test',SUPABASE_SERVICE_ROLE_KEY:'sb_secret_synthetic'},async(url,options)=>{
  upload={url,options};return new Response('{}',{status:200});
 });
 const send=data=>new Request('https://example.test/api/admin/catalogue-image',{method:'POST',headers:{'Content-Type':'image/png'},body:data});
 await assert.rejects(media.upload(send('<svg/>')),{status:400});
 await assert.rejects(media.upload(send(new Uint8Array(1024*1024+1))),{status:413});
 const uploaded=await media.upload(send(png));
 assert.equal(uploaded.path,'/api/shop-images/'+uploaded.id);
 assert.equal(upload.url,'https://example.test/storage/v1/object/netbud-catalogue/'+uploaded.id);
 assert.equal(upload.options.headers.apikey,'sb_secret_synthetic');
 assert.equal(upload.options.headers.Authorization,undefined);
 assert.equal(JSON.stringify(uploaded).includes('sb_secret'),false);
});

test('worker denies non-owner asset uploads and public retrieval of unpublished images',async()=>{
 const origin='https://example.test',id=crypto.randomUUID();
 const repo={async rpc(name){
  if(name==='netbud_staff')return 'designer';
  if(name==='netbud_rate')return true;
  return false;
 }};
 const media={upload(){throw new Error('Untrusted caller reached storage');},download(){throw new Error('Private image fetched');}};
 const admin=createAdmin({repo,origin,authenticate:async()=>({id,aal:'aal2',mfaAt:Date.now()/1000}),media});
 const api=createApi({repo,origin,rateSecret:'synthetic-rate-secret-for-fixtures-only',enabled:true,admin,media});
 const invalid=await api(new Request(origin+'/api/admin/catalogue-image',{method:'POST',headers:{Origin:origin}}),'198.51.100.1');
 assert.equal(invalid.status,403);
 const hidden=await api(new Request(origin+'/api/shop-images/'+id),'198.51.100.1');
 assert.equal(hidden.status,404);
});
