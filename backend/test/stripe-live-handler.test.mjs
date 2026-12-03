import test from 'node:test';import assert from 'node:assert/strict';
import {createLiveStripe} from '../src/stripe-live.mjs';
import {StripeLiveReader,NETBUD_STRIPE_ACCOUNT} from '../src/stripe.mjs';
const origin='https://netbud-production.pages.dev',aid='20000000-0000-4000-8000-000000000001',oid='10000000-0000-4000-8000-000000000001';
const env={ENVIRONMENT:'production',APP_ORIGIN:origin,STRIPE_LIVE_SCHEMA_VERIFIED:'true',STRIPE_WEBHOOK_APPROVED:'true',STRIPE_ACCOUNT_ID:NETBUD_STRIPE_ACCOUNT,STRIPE_SECRET_KEY:'rk_live_synthetic',STRIPE_WEBHOOK_SECRET:'whsec_synthetic_live_secret',RATE_LIMIT_HMAC_SECRET:'x'.repeat(64),PAYMENTS_MODE:'disabled',PRODUCTION_GUEST_APPROVED:'false'};
const record={id:aid,order_id:oid,amount_cents:3900,checkout_session:'cs_live_synthetic',state:'open',should_create:false};
const metadata={netbud_payment_attempt:aid,netbud_order:oid};
const session={id:'cs_live_synthetic',object:'checkout.session',mode:'payment',livemode:true,currency:'aud',amount_total:3900,metadata,status:'complete',payment_status:'paid',payment_intent:'pi_synthetic',url:'https://checkout.stripe.com/c/pay/cs_live_synthetic'};
const pi={id:'pi_synthetic',livemode:true,currency:'aud',amount:3900,amount_received:3900,status:'succeeded',metadata};
async function signed(type='checkout.session.completed',{livemode=true,object=session,invalid=false}={}){
 const raw=JSON.stringify({id:'evt_synthetic',type,created:Math.floor(Date.now()/1000),livemode,data:{object}}),time=Math.floor(Date.now()/1000);
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.STRIPE_WEBHOOK_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const signature=Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(time+'.'+raw))).toString('hex');
 return new Request(origin+'/api/stripe/events',{method:'POST',headers:{'Stripe-Signature':`t=${time},v1=${invalid?'0'.repeat(64):signature}`},body:raw});
}
function harness({duplicate=false,seenBeforeBind=false,allowCreate=false,existing=true,createTimeout=false,disputeStatus='under_review'}={}){
 const actions=[],requests=[];
 const repo={rpc:async(name,args)=>{if(name==='netbud_rate')return true;actions.push(args);if(args.p_action==='seen')return{seen:duplicate};if(args.p_action==='find')return seenBeforeBind?(args.p_data.attempt_id?{...record,checkout_session:null}:null):record;if(args.p_action==='reserve')return{...record,should_create:!existing};if(args.p_action==='status')return[{state:'paid',livemode:true,amount_cents:3900,refunded_cents:0}];return{recorded:true};}};
 const customerAuth={identity:async()=>({user:oid,session:aid,hash:'a'.repeat(64),email:'synthetic@example.invalid'}),decorate:async response=>response};
 const handler=createLiveStripe({env:{...env,...(allowCreate?{PRODUCTION_GUEST_APPROVED:'true',STRIPE_LIVE_APPROVED:'true',PAYMENTS_MODE:'live',BUSINESS_CONFIGURATION_VERIFIED:'true',STRIPE_TAX_MODE:'not_registered'}:{})},repo,customerAuth,fetcher:async(url,options)=>{requests.push({url,method:options.method});if(createTimeout&&options.method==='POST')throw new DOMException('synthetic timeout','TimeoutError');return Response.json(url.endsWith('/account')?{id:NETBUD_STRIPE_ACCOUNT,charges_enabled:allowCreate,payouts_enabled:allowCreate,requirements:{currently_due:[],past_due:[],disabled_reason:null}}:url.includes('/disputes/')?{id:'du_synthetic',object:'dispute',livemode:true,currency:'aud',amount:3900,status:disputeStatus,payment_intent:pi.id,balance_transactions:[{id:'txn_synthetic',currency:'aud',amount:-3900}]}:url.includes('/checkout/')?session:url.includes('/payment_intents/')?pi:{data:[],has_more:false});}});
 return{handler,actions,requests};
}
const payment=(path='checkout',extra={})=>new Request(origin+'/api/ordering/payments/'+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify({order_id:oid,...(path==='checkout'?{purpose:'balance'}:{}),...extra})});

test('production webhook canonical reconciliation remains GET-only while new payments are disabled',async()=>{
 const h=harness(),response=await h.handler(await signed(),'synthetic-network');assert.equal(response.status,200);
 assert.deepEqual(h.actions.map(x=>x.p_action),['seen','find','reconcile']);assert.ok(h.requests.every(x=>x.method==='GET'));
 const canonical=h.actions.at(-1).p_data;assert.equal(canonical.state,'paid');assert.equal(canonical.livemode,true);assert.equal(canonical.payment_intent_amount,3900);assert.deepEqual(canonical.refunds,[]);
 const reader=new StripeLiveReader(env,async()=>{throw Error('no request allowed');});await assert.rejects(reader.create(record,origin),e=>e.code==='provider_read_only');await assert.rejects(reader.request('checkout/sessions',new URLSearchParams()),e=>e.code==='provider_read_only');
});
test('forged signatures and signed TEST events cannot reach financial lookup or reconciliation',async()=>{
 for(const options of [{invalid:true},{livemode:false}]){const h=harness();assert.equal((await h.handler(await signed('checkout.session.completed',options),'synthetic-network')).status,options.invalid?401:400);assert.equal(h.actions.length,0);assert.equal(h.requests.length,0);}
});
test('unknown signed events and duplicate signed delivery create no financial/provider action',async()=>{
 const unknown=harness();assert.equal((await unknown.handler(await signed('payout.paid'),'network')).status,200);assert.equal(unknown.actions.length,0);assert.equal(unknown.requests.length,0);
 const duplicate=harness({duplicate:true});assert.equal((await duplicate.handler(await signed(),'network')).status,200);assert.deepEqual(duplicate.actions.map(x=>x.p_action),['seen']);assert.equal(duplicate.requests.length,0);
});
test('signed event arriving before Checkout binding still requires canonical matching provider data',async()=>{
 const h=harness({seenBeforeBind:true});assert.equal((await h.handler(await signed(),'network')).status,200);
 assert.deepEqual(h.actions.map(x=>x.p_action),['seen','find','find','reconcile']);assert.ok(h.requests.every(x=>x.method==='GET'));
});
test('normal native customer can read status without staff MFA; disabled payments do not reserve or POST',async()=>{
 const h=harness();assert.equal((await h.handler(payment('status'),'network')).status,200);assert.equal((await h.handler(payment(),'network')).status,503);
 assert.deepEqual(h.actions.map(x=>x.p_action),['status']);assert.equal(h.requests.length,0);assert.equal(h.actions[0].p_user,oid);
});
test('browser price override and cross-origin requests are denied; retry reuses existing intent without creating a session',async()=>{
 const h=harness({allowCreate:true});assert.equal((await h.handler(payment('checkout',{amount_cents:1}),'network')).status,400);assert.equal(h.actions.length,0);
 const wrong=new Request(payment(),{headers:{Origin:'https://unapproved.example','Content-Type':'application/json'}});assert.equal((await h.handler(wrong,'network')).status,403);
 assert.equal((await h.handler(payment(),'network')).status,202);assert.deepEqual(h.actions.map(x=>x.p_action),['reserve']);assert.ok(h.requests.every(x=>x.method==='GET'));
});
test('one approved customer Checkout reserves then binds once; ambiguous transport locks it without retry',async()=>{
 const h=harness({allowCreate:true,existing:false});const response=await h.handler(payment(),'network');assert.equal(response.status,201);assert.equal((await response.json()).livemode,true);
 assert.deepEqual(h.actions.map(x=>x.p_action),['reserve','bind']);assert.equal(h.requests.filter(x=>x.method==='POST').length,1);
 const failed=harness({allowCreate:true,existing:false,createTimeout:true});assert.equal((await failed.handler(payment(),'network')).status,503);
 assert.deepEqual(failed.actions.map(x=>x.p_action),['reserve','uncertain']);assert.equal(failed.requests.filter(x=>x.method==='POST').length,1);assert.equal(failed.actions.at(-1).p_data.error_code,'transport_timeout');
});
test('dispute categories retrieve canonical facts, place a review hold and never fabricate a payment or refund',async()=>{
 for(const type of ['charge.dispute.created','charge.dispute.updated','charge.dispute.closed','charge.dispute.funds_withdrawn','charge.dispute.funds_reinstated']){
  const h=harness();assert.equal((await h.handler(await signed(type,{object:{id:'du_synthetic'}}),'network')).status,200);
  assert.deepEqual(h.actions.map(x=>x.p_action),['seen','find','dispute']);assert.equal(h.actions.at(-1).p_data.withdrawn_cents,3900);assert.ok(h.requests.every(x=>x.method==='GET'));
 }
 const unknown=harness({disputeStatus:'future_new_state'});assert.equal((await unknown.handler(await signed('charge.dispute.updated',{object:{id:'du_synthetic'}}),'network')).status,200);assert.equal(unknown.actions.at(-1).p_data.status,'unknown');
});
