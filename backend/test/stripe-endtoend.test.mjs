// Actual application handler + migrated PostgreSQL; provider/Auth remain synthetic.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {database,actors,order} from './database.mjs';
import {createStripe} from '../src/stripe.mjs';
test('checkout through signed callbacks is idempotent and cannot credit real revenue or fulfilment',async()=>{
 const f=await database();try{
  await f.db.exec(await readFile(new URL('../review/019_stripe_test.sql',import.meta.url),'utf8'));
  const o=await f.repo.rpc('netbud_create',{p_body:order(),p_key:crypto.randomUUID(),p_hash:'fixture'});
  await f.repo.rpc('netbud_update',{p_actor:actors.owner,p_order:o.id,p_status:'accepted'});
  const origin='https://netbud-staging.pages.dev',secret='whsec_synthetic_signing_only';let posts=0,session,pi,paid=false;
  const fetcher=async(url,init)=>{
   if(init.method==='POST'){
    posts++;const form=new URLSearchParams(init.body),aid=form.get('metadata[netbud_payment_attempt]');
    assert.equal(form.get('line_items[0][price_data][unit_amount]'),'3900');
    session={id:'cs_test_synthetic',object:'checkout.session',mode:'payment',livemode:false,currency:'aud',amount_total:3900,metadata:{netbud_payment_attempt:aid,netbud_order:o.id},url:'https://checkout.stripe.com/c/pay/cs_test_synthetic#synthetic',status:'open',payment_status:'unpaid',payment_intent:null};
    pi={id:'pi_synthetic',livemode:false,currency:'aud',amount:3900,amount_received:3900,status:'succeeded',metadata:session.metadata};
    return Response.json(session);
   }
   if(url.includes('/checkout/sessions/'))return Response.json({...session,status:paid?'complete':'open',payment_status:paid?'paid':'unpaid',payment_intent:paid?pi.id:null});
   if(url.includes('/payment_intents/'))return Response.json(pi);
   if(url.includes('/refunds?'))return Response.json({data:[],has_more:false});
   throw Error('Unexpected provider request');
  };
  const handler=createStripe({repo:f.repo,env:{ENVIRONMENT:'staging',APP_ORIGIN:origin,STRIPE_TEST_APPROVED:'true',STRIPE_WEBHOOK_APPROVED:'true',STRIPE_SECRET_KEY:'sk_test_synthetic',STRIPE_WEBHOOK_SECRET:secret,RATE_LIMIT_HMAC_SECRET:'r'.repeat(64)},authenticate:async()=>({id:actors.owner,aal:'aal2',mfaAt:Date.now()/1000}),fetcher});
  const checkout=()=>handler(new Request(origin+'/api/admin/stripe/checkout',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify({order_id:o.id,purpose:'balance'})}),'192.0.2.1');
  assert.equal((await checkout()).status,201);assert.equal((await checkout()).status,200);assert.equal(posts,1);
  const notify=async(id,type)=>{
   const event={id,type,livemode:false,created:Math.floor(Date.now()/1000),data:{object:{id:session.id}}},body=JSON.stringify(event),time=String(event.created);
   const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
   const signature=Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(time+'.'+body))).toString('hex');
   return handler(new Request(origin+'/api/stripe/events',{method:'POST',headers:{'Stripe-Signature':'t='+time+',v1='+signature},body}),'192.0.2.1');
  };
  assert.equal((await notify('evt_pending','checkout.session.completed')).status,200);
  assert.equal((await f.db.query('select state from netbud.stripe_attempts')).rows[0].state,'open');
  paid=true;assert.equal((await notify('evt_paid','checkout.session.completed')).status,200);
  assert.equal((await notify('evt_paid','checkout.session.completed')).status,200);
  assert.equal((await f.db.query('select state from netbud.stripe_attempts')).rows[0].state,'paid');
  assert.equal((await f.db.query('select count(*)::int n from netbud.stripe_receipts')).rows[0].n,1);
  assert.equal((await f.db.query('select count(*)::int n from netbud.stripe_events')).rows[0].n,2);
  assert.equal((await f.db.query('select count(*)::int n from netbud.payments')).rows[0].n,0);
  assert.equal((await f.db.query('select received::int from netbud.admin_orders where id=$1',[o.id])).rows[0].received,0);
  assert.equal((await f.db.query('select fulfilment_status from netbud.order_items where order_id=$1',[o.id])).rows[0].fulfilment_status,'pending');
  assert.equal(posts,1);
 }finally{await f.db.close();}
});
