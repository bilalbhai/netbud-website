import test from 'node:test';import assert from 'node:assert/strict';
import {StripeTest,createStripe,verifyStripeWebhook,STRIPE_API_VERSION} from '../src/stripe.mjs';
const origin='https://netbud-staging.pages.dev',oid='10000000-0000-4000-8000-000000000001',aid='20000000-0000-4000-8000-000000000001';
const env={ENVIRONMENT:'staging',APP_ORIGIN:origin,STRIPE_TEST_APPROVED:'true',STRIPE_WEBHOOK_APPROVED:'true',STRIPE_SECRET_KEY:'sk_test_synthetic',STRIPE_WEBHOOK_SECRET:'whsec_synthetic_secret_long',RATE_LIMIT_HMAC_SECRET:'r'.repeat(64)};
const attempt={id:aid,order_id:oid,amount_cents:3900,state:'creating',should_create:true,checkout_session:'cs_test_synthetic'};
const metadata={netbud_payment_attempt:aid,netbud_order:oid};
const session=(extra={})=>({id:'cs_test_synthetic',object:'checkout.session',mode:'payment',livemode:false,currency:'aud',amount_total:3900,metadata,status:'open',payment_status:'unpaid',payment_intent:null,url:'https://checkout.stripe.com/c/pay/cs_test_synthetic#stripe-fragment',...extra});
const pi=(extra={})=>({id:'pi_synthetic',livemode:false,currency:'aud',amount:3900,amount_received:3900,status:'succeeded',metadata,...extra});
test('Stripe Checkout creates only trusted AUD amount with stable idempotency and native receiver',async()=>{
 const calls=[];const provider=new StripeTest(env,async function(url,options){assert.equal(this,globalThis);calls.push(options);assert.equal(url,'https://api.stripe.com/v1/checkout/sessions');assert.equal(options.redirect,'manual');assert.equal(new URLSearchParams(options.body).get('integration_identifier'),'netbud_hosted_bnacyqsm');assert.equal(options.headers['Stripe-Version'],STRIPE_API_VERSION);const data=new URLSearchParams(options.body);assert.equal(data.get('line_items[0][price_data][unit_amount]'),'3900');assert.equal(data.get('line_items[0][price_data][currency]'),'aud');assert.equal(data.get('success_url'),origin+'/payment/success/');assert.equal(data.get('automatic_tax[enabled]'),'true');assert.equal(data.get('line_items[0][price_data][tax_behavior]'),'inclusive');return Response.json(session());});
 await provider.create(attempt,origin);await provider.create(attempt,origin);assert.equal(calls[0].headers['Idempotency-Key'],calls[1].headers['Idempotency-Key']);
});
test('test client refuses live keys/origins, unsafe Stripe URLs, mode or amount mismatch',async()=>{
 for(const change of [{STRIPE_SECRET_KEY:'sk_live_synthetic'},{ENVIRONMENT:'production'},{APP_ORIGIN:'https://netbud.com.au'},{STRIPE_TEST_APPROVED:'false'}])assert.throws(()=>new StripeTest({...env,...change}));
 for(const change of [{livemode:true},{amount_total:1},{url:'https://checkout.stripe.com.evil.invalid/c/pay/cs_test_synthetic'},{url:'https://user@checkout.stripe.com/c/pay/cs_test_synthetic'},{url:'https://checkout.stripe.com/c/pay/cs_live_synthetic'}])await assert.rejects(new StripeTest(env,async()=>Response.json(session(change))).create(attempt,origin));
});
test('transport timeout, HTTP denial and redirects never fabricate a session or retry',async()=>{
 for(const status of [400,401,408,409,429,302,500]){let calls=0;const provider=new StripeTest(env,async()=>{calls++;return Response.json({error:{message:'PRIVATE'}},{status});});await assert.rejects(provider.create(attempt,origin),e=>e.providerStatus===status&&!e.message.includes('PRIVATE')&&(![400,408,409].includes(status)||e.code==='provider_outcome_uncertain'));assert.equal(calls,1);}
 await assert.rejects(new StripeTest(env,async()=>{throw new DOMException('private','TimeoutError');}).create(attempt,origin),e=>e.diagnostic==='transport_timeout');
});
test('canonical completion requires independently succeeded matching PaymentIntent and verifies refunds',async()=>{
 const provider=new StripeTest(env,async url=>Response.json(url.includes('/checkout/')?session({status:'complete',payment_status:'paid',payment_intent:'pi_synthetic'}):url.includes('/payment_intents/')?pi():{data:[{id:'re_synthetic',payment_intent:'pi_synthetic',currency:'aud',amount:1000,status:'succeeded'}],has_more:false}));
 const data=await provider.canonical(attempt);assert.equal(data.state,'paid');assert.equal(data.refunded_cents,1000);assert.equal(data.payment_intent_amount,3900);
 const pending=new StripeTest(env,async url=>Response.json(url.includes('/checkout/')?session({status:'complete',payment_intent:'pi_synthetic'}):pi({status:'processing',amount_received:0})));
 assert.equal((await pending.canonical(attempt)).state,'pending');
 const fake=new StripeTest(env,async url=>Response.json(url.includes('/checkout/')?session({status:'complete',payment_status:'paid',payment_intent:'pi_synthetic'}):pi({amount_received:1})));
 await assert.rejects(fake.canonical(attempt),e=>e.code==='payment_mismatch');
});
async function signed(event,{secret=env.STRIPE_WEBHOOK_SECRET,time=Math.floor(Date.now()/1000),mutate=false}={}){const raw=JSON.stringify(event),key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);const mac=Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(time+'.'+raw))).toString('hex');return new Request(origin+'/api/stripe/events',{method:'POST',headers:{'Stripe-Signature':'v0=ignored,t='+time+',v1='+'0'.repeat(64)+',v1='+mac},body:raw+(mutate?' ':'')});}
const event=(type='checkout.session.completed')=>({id:'evt_synthetic',type,created:Math.floor(Date.now()/1000),livemode:false,data:{object:session()}});
test('Stripe signature covers exact bytes, tolerates rotated v1 keys and rejects stale/live/tampered events',async()=>{
 assert.equal((await verifyStripeWebhook(await signed(event()),['whsec_other_secret_long',env.STRIPE_WEBHOOK_SECRET])).id,'evt_synthetic');
 await assert.rejects(verifyStripeWebhook(await signed(event(),{mutate:true}),[env.STRIPE_WEBHOOK_SECRET]));
 await assert.rejects(verifyStripeWebhook(await signed(event(),{time:Math.floor(Date.now()/1000)-301}),[env.STRIPE_WEBHOOK_SECRET]));
 await assert.rejects(verifyStripeWebhook(await signed({...event(),livemode:true}),[env.STRIPE_WEBHOOK_SECRET]));
});
function harness({existing=false,role='owner',aal='aal2',providerError=false}={}){const actions=[];let calls=0;const repo={rpc:async(name,args)=>{if(name==='netbud_rate')return true;if(name==='netbud_staff')return role;actions.push(args.p_action);if(args.p_action==='reserve')return{...attempt,should_create:!existing};if(args.p_action==='find')return attempt;if(args.p_action==='status')return[{id:aid,state:'open',amount_cents:3900,refunded_cents:0,livemode:false}];return{recorded:true};}};const handler=createStripe({env,repo,authenticate:async()=>({id:oid,aal,mfaAt:Date.now()/1000}),fetcher:async url=>{calls++;if(providerError)throw Error('private');return Response.json(url.includes('/checkout/')?session({status:'complete',payment_status:'paid',payment_intent:'pi_synthetic'}):url.includes('/payment_intents/')?pi():{data:[],has_more:false});}});return{handler,actions,count:()=>calls};}
const checkout=(body={order_id:oid,purpose:'balance'})=>new Request(origin+'/api/admin/stripe/checkout',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify(body)});
test('checkout duplicate guard does not send another provider request; browser prices/unauthorised staff denied',async()=>{
 const f=harness({existing:true});assert.equal((await f.handler(checkout(),'test-network')).status,202);assert.equal(f.count(),0);
 const unsafe=harness();assert.equal((await unsafe.handler(checkout({order_id:oid,purpose:'balance',amount_cents:1}),'test-network')).status,400);assert.equal(unsafe.count(),0);
 for(const options of [{role:'designer'},{aal:'aal1'}]){const denied=harness(options);assert.equal((await denied.handler(checkout(),'test-network')).status,403);assert.equal(denied.count(),0);}
});
test('signed unknown events are harmless and valid completion reconciles canonical data only',async()=>{
 const ignored=harness();assert.equal((await ignored.handler(await signed(event('payout.paid')),'test-network')).status,200);assert.equal(ignored.count(),0);assert.equal(ignored.actions.length,0);
 const f=harness();assert.equal((await f.handler(await signed(event()),'test-network')).status,200);assert.deepEqual(f.actions,['find','reconcile']);assert.equal(f.count(),3);
});

test('signed callback canonical read failures identify the operation without leaking provider messages or mutating the ledger',async()=>{
 for(const stage of ['retrieve_checkout','retrieve_payment_intent','list_refunds']){
  const actions=[],reads=[];
  const repo={rpc:async(name,args)=>{if(name==='netbud_rate')return true;actions.push(args.p_action);if(args.p_action==='find')return attempt;throw Error('No mutation permitted');}};
  const handler=createStripe({env,repo,authenticate:async()=>{throw Error('Not a staff action');},fetcher:async(url,options)=>{
   reads.push(url);assert.equal(options.method,'GET');
   const current=url.includes('/checkout/')?'retrieve_checkout':url.includes('/payment_intents/')?'retrieve_payment_intent':'list_refunds';
   if(current===stage)return Response.json({error:{code:'resource_missing',message:'PRIVATE sk_test_secret customer@example.test',param:'private'}},{status:404,headers:{'request-id':'req_synthetic'}});
   return Response.json(current==='retrieve_checkout'?session({status:'complete',payment_status:'paid',payment_intent:'pi_synthetic'}):pi());
  }});
  const response=await handler(await signed(event()),'test-network'),body=await response.json();
  assert.equal(response.status,502);assert.deepEqual(body,{error:'stripe_request_rejected',provider_http_status:404,provider_operation:stage,provider_code:'resource_missing',provider_request_id:'req_synthetic'});
  assert.deepEqual(actions,['find']);assert.equal(reads.length,['retrieve_checkout','retrieve_payment_intent','list_refunds'].indexOf(stage)+1);
 }
});

test('provider diagnostics omit unrecognised codes, hostile request IDs and oversized or malformed bodies',async()=>{
 for(const body of ['not JSON',JSON.stringify({error:{code:'sk_test_PRIVATE',message:'PRIVATE'}}),'X'.repeat(9000)]){
  const provider=new StripeTest(env,async()=>new Response(body,{status:404,headers:{'request-id':'PRIVATE customer@example.test'}}));
  await assert.rejects(provider.canonical(attempt),error=>error.providerOperation==='retrieve_checkout'&&error.providerCode===undefined&&error.providerRequestId===undefined&&error.message==='stripe_request_rejected');
 }
});
