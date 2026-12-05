import test from 'node:test';
import assert from 'node:assert/strict';
import {StripeLive,StripeTest,NETBUD_STRIPE_ACCOUNT,verifyStripeLiveWebhook} from '../src/stripe.mjs';
const origin='https://netbud-production.pages.dev';
const env={ENVIRONMENT:'production',APP_ORIGIN:origin,STRIPE_LIVE_APPROVED:'true',PAYMENTS_MODE:'live',BUSINESS_CONFIGURATION_VERIFIED:'true',STRIPE_ACCOUNT_ID:NETBUD_STRIPE_ACCOUNT,STRIPE_SECRET_KEY:'rk_live_synthetic',STRIPE_TAX_MODE:'not_registered'};
const attempt={id:'20000000-0000-4000-8000-000000000001',order_id:'10000000-0000-4000-8000-000000000001',amount_cents:3900,checkout_session:'cs_live_synthetic'};
const metadata={netbud_payment_attempt:attempt.id,netbud_order:attempt.order_id};
const account={id:NETBUD_STRIPE_ACCOUNT,charges_enabled:true,payouts_enabled:true,requirements:{currently_due:[],past_due:[],disabled_reason:null}};
const session={id:'cs_live_synthetic',object:'checkout.session',mode:'payment',livemode:true,currency:'aud',amount_total:3900,metadata,status:'open',payment_status:'unpaid',payment_intent:null,url:'https://checkout.stripe.com/c/pay/cs_live_synthetic'};
const intent={id:'pi_synthetic',livemode:true,currency:'aud',amount:3900,amount_received:3900,status:'succeeded',metadata};

test('live adapter remains closed without separate production, seller, key, account and tax approval',()=>{
 for(const change of [{ENVIRONMENT:'staging'},{STRIPE_LIVE_APPROVED:'false'},{PAYMENTS_MODE:'disabled'},{BUSINESS_CONFIGURATION_VERIFIED:'false'},{STRIPE_SECRET_KEY:'sk_test_synthetic'},{STRIPE_ACCOUNT_ID:'acct_other'},{STRIPE_TAX_MODE:''},{APP_ORIGIN:'https://other.example'}])assert.throws(()=>new StripeLive({...env,...change}));
 // Public test implementation cannot be switched to live by passing an extra argument.
 assert.throws(()=>new StripeTest(env,fetch,false));
});

test('live Checkout checks account before one stable-key POST and preserves reviewed gross AUD pricing',async()=>{
 const calls=[];
 const provider=new StripeLive(env,async(url,options)=>{calls.push({url,options});return Response.json(url.endsWith('/account')?account:session);});
 const result=await provider.create(attempt,origin);
 assert.equal(result.livemode,true);assert.equal(calls.length,2);assert.equal(calls[0].options.method,'GET');assert.equal(calls[1].options.method,'POST');
 const form=new URLSearchParams(calls[1].options.body);
 assert.equal(form.get('line_items[0][price_data][currency]'),'aud');assert.equal(form.get('line_items[0][price_data][unit_amount]'),'3900');
 assert.equal(form.get('automatic_tax[enabled]'),'false');assert.equal(form.get('adaptive_pricing[enabled]'),'false');
 assert.equal(form.get('success_url'),origin+'/payment/success/');assert.equal(form.get('customer_email'),null);
 assert.equal(calls[1].options.headers['Idempotency-Key'],'netbud-stripe-live-'+attempt.id);
 assert.equal(form.get('payment_intent_data[metadata][netbud_order]'),attempt.order_id);
});

test('wrong or restricted account, unverified tax and unsafe return origin cannot create a live session',async()=>{
 for(const change of [{id:'acct_other'},{charges_enabled:false},{payouts_enabled:false},{charges_enabled:undefined,requirements:undefined},{capabilities:{card_payments:'inactive'},requirements:undefined},{requirements:{}},{requirements:{currently_due:['business_type'],past_due:[],disabled_reason:null}}]){
  let posts=0;const provider=new StripeLive(env,async(_url,options)=>{if(options.method==='POST')posts++;return Response.json({...account,...change});});
  await assert.rejects(provider.create(attempt,origin));assert.equal(posts,0);
 }
 const calls=[];const taxed=new StripeLive({...env,STRIPE_TAX_MODE:'verified_stripe_tax'},async(url,options)=>{calls.push(options.method);return Response.json(url.endsWith('/account')?account:url.endsWith('/tax/settings')?{livemode:true,status:'active'}:{data:[],has_more:false});});
 await assert.rejects(taxed.create(attempt,origin),e=>e.code==='stripe_tax_review_required');assert.ok(!calls.includes('POST'));
 await assert.rejects(new StripeLive(env,async()=>{throw Error('must not contact provider');}).create(attempt,'https://other.example'),e=>e.code==='origin_denied');
});

test('live Checkout accepts the restricted-key projection when the correct account explicitly enables charges and payouts',async()=>{
 const {requirements,...restrictedAccount}=account;
 const methods=[];
 const provider=new StripeLive(env,async(_url,options)=>{
  methods.push(options.method);
  return Response.json(options.method==='GET'?restrictedAccount:session);
 });
 assert.equal((await provider.create(attempt,origin)).livemode,true);
 assert.deepEqual(methods,['GET','POST']);
});

test('live response cannot bind a test session, wrong total, different order or hostile checkout URL',async()=>{
 for(const change of [{livemode:false},{id:'cs_test_synthetic'},{amount_total:1},{metadata:{...metadata,netbud_order:'other'}},{url:'https://checkout.stripe.com.evil.example/c/pay/cs_live_synthetic'},{url:'https://checkout.stripe.com/c/pay/cs_live_other'}]){
  const provider=new StripeLive(env,async url=>Response.json(url.endsWith('/account')?account:{...session,...change}));await assert.rejects(provider.create(attempt,origin));
 }
});

test('live reconciliation is read-only, ignores redirect success and still reconciles if charges later become restricted',async()=>{
 const methods=[];
 const provider=new StripeLive(env,async(url,options)=>{
  methods.push(options.method);
  return Response.json(url.endsWith('/account')?{...account,charges_enabled:false}:url.includes('/checkout/')?{...session,status:'complete',payment_status:'paid',payment_intent:intent.id}:url.includes('/payment_intents/')?intent:{data:[],has_more:false});
 });
 const result=await provider.canonical(attempt);assert.equal(result.state,'paid');assert.equal(result.livemode,true);assert.equal(result.payment_intent_amount,3900);assert.ok(methods.every(method=>method==='GET'));
 const pending=new StripeLive(env,async url=>Response.json(url.endsWith('/account')?account:url.includes('/checkout/')?{...session,status:'complete',payment_intent:intent.id}:{...intent,status:'processing',amount_received:0}));
 assert.equal((await pending.canonical(attempt)).state,'pending');
});

test('live reconciliation rejects cross-mode intent and incomplete refunds without claiming paid or retrying',async()=>{
 for(const bad of ['mode','refunds']){
  let posts=0;const provider=new StripeLive(env,async(url,options)=>{if(options.method==='POST')posts++;return Response.json(url.endsWith('/account')?account:url.includes('/checkout/')?{...session,status:'complete',payment_status:'paid',payment_intent:intent.id}:url.includes('/payment_intents/')?{...intent,livemode:bad!=='mode'}:{data:[],has_more:true});});
  await assert.rejects(provider.canonical(attempt));assert.equal(posts,0);
 }
 const provider=new StripeLive(env,async()=>{throw Error('must not fetch');});
 await assert.rejects(provider.request('checkout/sessions/cs_test_synthetic'),e=>e.code==='invalid_provider_path');
 await assert.rejects(provider.request('refunds',new URLSearchParams()),e=>e.code==='invalid_provider_path');
});

test('live webhook verifies original bytes and timestamp, rejects test events and supports bounded secret rotation',async()=>{
 const secret='whsec_synthetic_live_secret',old='whsec_synthetic_previous_secret',time=Math.floor(Date.now()/1000);
 async function request({livemode=true,mutate=false,timestamp=time}={}){
  const body=JSON.stringify({id:'evt_synthetic',type:'checkout.session.completed',livemode,created:time});
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signature=Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(timestamp+'.'+body))).toString('hex');
  return new Request(origin+'/api/stripe/events',{method:'POST',headers:{'Stripe-Signature':`t=${timestamp},v1=${signature}`},body:body+(mutate?' ':'')});
 }
 assert.equal((await verifyStripeLiveWebhook(await request(),[old,secret])).livemode,true);
 for(const change of [{livemode:false},{mutate:true},{timestamp:time-301}])await assert.rejects(verifyStripeLiveWebhook(await request(change),[secret]));
 await assert.rejects(verifyStripeLiveWebhook(await request(),[old]));
});

test('new Checkout reference and receipt email come from trusted server context',async()=>{let sent;const provider=new StripeLive(env,async(url,options)=>{if(options.method==='POST')sent=new URLSearchParams(options.body);return Response.json(url.endsWith('/account')?account:session);});await provider.create({...attempt,reference:'620221401',customer_email:'synthetic@example.invalid'},origin);assert.equal(sent.get('metadata[netbud_order_reference]'),'620221401');assert.equal(sent.get('payment_intent_data[metadata][netbud_order_reference]'),'620221401');assert.equal(sent.get('line_items[0][price_data][product_data][name]'),'NetBud Order #620221401');assert.equal(sent.get('customer_email'),'synthetic@example.invalid');assert.equal(sent.get('payment_intent_data[receipt_email]'),'synthetic@example.invalid');assert.equal(sent.get('metadata[netbud_order]'),attempt.order_id);});
