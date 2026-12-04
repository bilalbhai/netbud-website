import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {actors,database,order} from './database.mjs';
import {validateOrder} from '../src/core.mjs';

const files=['20261204012204_owner_business_settings','20261204013351_owner_discount_codes'];
const rule={code:'SUMMER10',kind:'percent',value:1000,minimum_cents:0,product_ids:[],starts_at:null,expires_at:null,
 maximum_uses:null,customer_limit:null,enabled:true};
const twoItems=[{product_id:5,quantity:1},{product_id:10,quantity:1}];
async function fixture(t){
 const {db,repo}=await database();
 t.after(()=>db.close());
 for(const file of files)await db.exec(await readFile(new URL('../../supabase/migrations/'+file+'.sql',import.meta.url),'utf8'));
 const manage=(p_action,p_data={},p_actor=actors.owner)=>repo.rpc('netbud_owner_discounts',{p_actor,p_action,p_data});
 const estimate=(p_items,p_code=rule.code)=>repo.rpc('netbud_discount_estimate',{p_items,p_code,p_delivery:'pickup'});
 const create=(email,items=twoItems,code=rule.code,key=crypto.randomUUID())=>repo.rpc('netbud_create',
  {p_body:{...order(email),items,discount_code:code},p_key:key,p_hash:'discount-test'});
 return {db,repo,manage,estimate,create};
}

test('proportional discount allocation agrees with checkout and the existing payable line amounts',async t=>{
 const {db,manage,estimate,create}=await fixture(t);
 await manage('save',{...rule,kind:'amount',value:1001});
 const priced=await estimate(twoItems);
 assert.equal(priced.discount_cents,1001);
 assert.equal(priced.total_cents,priced.subtotal_cents-1001);
 const key=crypto.randomUUID(),result=await create('discount@example.test',twoItems,rule.code,key);
 assert.equal(result.total_cents,priced.total_cents);
 assert.equal(result.discount_cents,1001);
 const replay=await create('discount@example.test',twoItems,rule.code,key);
 assert.equal(replay.replayed,true);
 assert.equal(replay.id,result.id);
 assert.equal(replay.discount_cents,1001);
 const rows=(await db.query('select amount_cents,netbud.item_due(id) due from netbud.order_items where order_id=$1 order by product_id',[result.id])).rows;
 assert.equal(rows.reduce((total,row)=>total+row.amount_cents,0),result.total_cents);
 assert.ok(rows.every(row=>row.due===row.amount_cents));
 assert.equal((await manage('list'))[0].use_count,1);
 await assert.rejects(manage('list',{},actors.support),{status:403});
 assert.equal((await db.query("select not has_function_privilege('anon','public.netbud_discount_estimate(jsonb,text,text)','execute') as denied")).rows[0].denied,true);
});

test('eligibility, minimum, expiry, usage limits and cancellations are applied before order creation',async t=>{
 const {db,manage,estimate,create}=await fixture(t);
 const saved=await manage('save',{...rule,product_ids:[5],minimum_cents:3900,maximum_uses:2,customer_limit:1});
 assert.equal((await estimate(twoItems)).discount_cents,390);
 await assert.rejects(estimate([{product_id:10,quantity:1}]),{code:'discount_unavailable'});
 await assert.rejects(manage('save',{...rule,product_ids:[1]}),{status:400});
 await assert.rejects(manage('save',{...rule,product_ids:[21]}),{status:400});
 const a=await create('a@example.test');
 await assert.rejects(create('a@example.test'),{code:'discount_unavailable'});
 await create('b@example.test');
 await assert.rejects(create('c@example.test'),{code:'discount_unavailable'});
 await db.query("update netbud.orders set status='cancelled' where id=$1",[a.id]);
 await create('c@example.test');
 await manage('save',{...saved,...rule,expires_at:'2020-01-01T12:00:00.000Z'});
 await assert.rejects(estimate(twoItems),{code:'discount_unavailable'});
 assert.equal((await db.query('select count(*)::int as total from netbud.discount_redemptions')).rows[0].total,3);
});

test('quoted items and amounts below the card minimum cannot accidentally be treated as paid',async t=>{
 const {manage,estimate,create}=await fixture(t);
 await manage('save',{...rule,kind:'percent',value:10000});
 await assert.rejects(estimate(twoItems),{code:'discount_unavailable'});
 await assert.rejects(create('minimum@example.test'),{code:'discount_unavailable'});
 await assert.rejects(estimate([{product_id:1,quantity:1}]),{code:'discount_unavailable'});
 assert.equal(validateOrder({...order(),discount_code:'  summer10  '}).discount_code,'SUMMER10');
 assert.throws(()=>validateOrder({...order(),discount_code:'SUMMER/10'}),{code:'discount_unavailable'});
});
