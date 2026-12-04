import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {actors,database,order} from './database.mjs';

const migration=new URL('../../supabase/migrations/20261204012204_owner_business_settings.sql',import.meta.url);
const shippingAddress={line1:'1 Test Street',suburb:'Test',state:'NSW',postcode:'2150',country:'AU'};
async function settingsFixture(t){
 const {db,repo}=await database();
 t.after(()=>db.close());
 await db.exec(await readFile(migration,'utf8'));
 const settings=(p_action,p_data={},p_actor=actors.owner)=>repo.rpc('netbud_owner_business',{p_actor,p_action,p_data});
 return {db,repo,settings};
}

test('business settings retain the defaults and drive the same authoritative delivery price in estimate and order',async t=>{
 const {db,repo,settings}=await settingsFixture(t);
 const original=await settings('get');
 assert.equal(original.shipping_cents,1495);
 assert.equal(original.free_shipping_cents,9900);
 const estimate=(product_id,quantity,p_delivery)=>repo.rpc('netbud_estimate',{p_items:[{product_id,quantity}],p_delivery});
 const buy=(quantity,delivery)=>repo.rpc('netbud_create',{p_body:{...order(),items:[{product_id:5,quantity}],delivery,
  ...(delivery==='shipping'?{address:shippingAddress}:{})},p_key:crypto.randomUUID(),p_hash:'shipping-fixture'});
 const before=await buy(1,'shipping');
 assert.equal((await estimate(5,1,'shipping')).shipping_cents,1495);
 const updated=await settings('save',{...original,shipping_cents:790,free_shipping_cents:7000,pickup_enabled:false});
 assert.equal(updated.revision,1);
 assert.equal((await estimate(5,1,'shipping')).shipping_cents,790);
 assert.equal((await estimate(5,2,'shipping')).shipping_cents,0);
 const after=await buy(1,'shipping');
 assert.equal(after.total_cents,(await estimate(5,1,'shipping')).total_cents);
 assert.equal((await db.query('select shipping_cents from netbud.orders where id=$1',[before.id])).rows[0].shipping_cents,1495);
 await assert.rejects(estimate(5,1,'pickup'),{code:'delivery_unavailable'});
 await assert.rejects(buy(1,'pickup'),{code:'delivery_unavailable'});
 await assert.rejects(settings('save',original),{status:409});
 await settings('save',{...updated,shipping_enabled:false});
 await assert.rejects(estimate(5,1,'shipping'),{code:'delivery_unavailable'});
 assert.equal((await estimate(1,1,'none')).shipping_cents,0);
});

test('contact settings remain separate from delivery providers and expose validated public values only',async t=>{
 const {db,repo,settings}=await settingsFixture(t);
 const original=await settings('get');
 await assert.rejects(settings('save',original,actors.support),{status:403});
 await assert.rejects(settings('save',{...original,socials:{facebook:'https://facebook.com.evil.test/profile'}}),{status:400});
 await assert.rejects(settings('save',{...original,contact_email:'contact@example.test\nBcc: stranger@example.test'}),{status:400});
 await settings('save',{...original,pickup_label:'Local shopping centre',contact_email:'Contact@Example.test',contact_phone:'+61491570156',
  hours:'Mon–Fri 9 am–5 pm',socials:{instagram:'https://www.instagram.com/example/'}});
 const display=await repo.rpc('netbud_public_business');
 assert.equal(display.contact_email,'contact@example.test');
 assert.equal(display.pickup_label,'Local shopping centre');
 assert.equal(display.hours,'Mon–Fri 9 am–5 pm');
 assert.equal(display.socials.instagram,'https://www.instagram.com/example/');
 assert.equal('revision' in display,false);
 const {rows}=await db.query("select not has_function_privilege('authenticated','public.netbud_owner_business(uuid,text,jsonb)','execute') as restricted");
 assert.equal(rows[0].restricted,true);
});
