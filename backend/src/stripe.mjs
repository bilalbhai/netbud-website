import {fail,keys,uuid,digest,networkKey} from './core.mjs';
const BASE='https://api.stripe.com/v1/';
export const STRIPE_API_VERSION='2026-11-18.endive';
const recognised=new Set(['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed','checkout.session.expired','payment_intent.succeeded','payment_intent.payment_failed','payment_intent.processing','payment_intent.canceled','charge.refunded','refund.created','refund.updated','refund.failed']);
const ref=(value,prefix)=>{if(typeof value!=='string'||!new RegExp('^'+prefix+'[A-Za-z0-9]+$').test(value))fail(502,'invalid_provider_response');return value;};
function stripeUrl(value,session,testOnly=true){let u;try{u=new URL(value);}catch{fail(502,'invalid_provider_response');}
 if(u.protocol!=='https:'||u.hostname!=='checkout.stripe.com'||u.port||u.username||u.password||!['/c/pay/','/g/pay/'].some(prefix=>u.pathname===prefix+ref(session,testOnly?'cs_test_':'cs_live_')))fail(502,'invalid_provider_response');return u.href;}
export const NETBUD_STRIPE_ACCOUNT='acct_1Uh6iOJKlTLBGseb';
class StripeMerchant {
 constructor(env,fetcher,testOnly,readOnly=false){
  this.testOnly=testOnly;this.origin=env.APP_ORIGIN;this.readOnly=readOnly;
  if(testOnly){
   if(env.ENVIRONMENT!=='staging'||env.STRIPE_TEST_APPROVED!=='true'||!/^https:\/\/[a-z0-9-]+\.pages\.dev$/.test(env.APP_ORIGIN||''))fail(503,'stripe_test_not_configured');
   if(!/^(?:sk|rk)_test_[A-Za-z0-9]+$/.test(env.STRIPE_SECRET_KEY||''))fail(503,'stripe_test_key_required');
  }else{
   if(env.ENVIRONMENT!=='production'||env.STRIPE_ACCOUNT_ID!==NETBUD_STRIPE_ACCOUNT||!['https://netbud.com.au','https://www.netbud.com.au','https://netbud-production.pages.dev'].includes(env.APP_ORIGIN))fail(503,'stripe_live_not_configured');
   if(readOnly?env.STRIPE_WEBHOOK_APPROVED!=='true':env.STRIPE_LIVE_APPROVED!=='true'||env.PAYMENTS_MODE!=='live'||env.BUSINESS_CONFIGURATION_VERIFIED!=='true')fail(503,'stripe_live_not_configured');
   if(!/^(?:sk|rk)_live_[A-Za-z0-9]+$/.test(env.STRIPE_SECRET_KEY||''))fail(503,'stripe_live_key_required');
   // Explicit seller review is required; an absent tax registration is not a
   // reviewed instruction to charge GST or to classify a sale as GST-free.
   if(!readOnly&&!['not_registered','verified_stripe_tax'].includes(env.STRIPE_TAX_MODE))fail(503,'stripe_tax_review_required');
  }
  this.taxMode=testOnly?'verified_stripe_tax':env.STRIPE_TAX_MODE;
  this.key=env.STRIPE_SECRET_KEY;this.fetcher=fetcher.bind(globalThis);
 }
 async request(path,form,key){
  if(this.readOnly&&form)fail(403,'provider_read_only');
  const sessionPrefix=this.testOnly?'cs_test_':'cs_live_';
  if(!new RegExp('^(?:checkout/sessions(?:/'+sessionPrefix+'[A-Za-z0-9]+)?|payment_intents/pi_[A-Za-z0-9]+|charges/ch_[A-Za-z0-9]+|disputes/du_[A-Za-z0-9]+|refunds\\?payment_intent=pi_[A-Za-z0-9]+&limit=100|balance|account|tax/settings|tax/registrations\\?status=active&limit=100)$').test(path))fail(400,'invalid_provider_path');
  if(form&&path!=='checkout/sessions')fail(400,'invalid_provider_path');
  let r;try{r=await this.fetcher(BASE+path,{method:form?'POST':'GET',redirect:'manual',headers:{Authorization:'Bearer '+this.key,'Stripe-Version':STRIPE_API_VERSION,...(form?{'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':key}:{})},...(form?{body:form.toString()}:{}),signal:AbortSignal.timeout(10000)});}
  catch(error){const e=Object.assign(new Error('provider_outcome_uncertain'),{status:503,code:'provider_outcome_uncertain',diagnostic:['TimeoutError','AbortError'].includes(error?.name)?'transport_timeout':'transport_error'});throw e;}
  if(!r.ok){const e=Object.assign(new Error('stripe_request_rejected'),{status:502,code:'stripe_request_rejected',providerStatus:r.status,diagnostic:'provider_rejected'});
   // Staging diagnostics identify the failed operation without copying Stripe's
   // message, object identifiers, customer details or credentials into responses.
   e.providerOperation=path==='checkout/sessions'?'create_checkout':path.startsWith('checkout/sessions/')?'retrieve_checkout':path.startsWith('payment_intents/')?'retrieve_payment_intent':path.startsWith('refunds?')?'list_refunds':path.startsWith('charges/')?'retrieve_charge':'retrieve_balance';
   const requestId=r.headers.get('request-id');if(/^req_[A-Za-z0-9]{1,100}$/.test(requestId||''))e.providerRequestId=requestId;
   try{const detail=JSON.parse(await boundedBody(r,8192));if(['resource_missing','permission_missing','account_invalid','api_key_expired','invalid_api_key'].includes(detail?.error?.code))e.providerCode=detail.error.code;}catch{}
   // A concurrent/idempotency conflict or intermediary timeout cannot prove
   // that a stable-key request did not already create a Checkout Session.
   // Keep these attempts locked instead of permitting a new reservation.
   if(r.status>=500||[400,408,409,429].includes(r.status)||r.status>=300&&r.status<400){e.code='provider_outcome_uncertain';e.status=503;}
   throw e;
  }
  try{return await r.json();}catch{throw Object.assign(new Error('invalid_provider_response'),{code:'invalid_provider_response',status:502,providerStatus:r.status,diagnostic:'invalid_provider_response'});}
 }
 async verifyAccount({forCheckout=false}={}){
  if(this.testOnly)return;
  const account=await this.request('account');
  if(account.id!==NETBUD_STRIPE_ACCOUNT)fail(503,'stripe_account_not_ready');
  // Restricted keys can omit verification details while still reporting the
  // account's current ability to charge and pay out. Enforce any details Stripe provides.
  const requirements=account.requirements;
  if(forCheckout&&(account.charges_enabled!==true||account.payouts_enabled!==true||
   (account.capabilities?.card_payments!=null&&account.capabilities.card_payments!=='active')||
   (requirements!=null&&(requirements.disabled_reason||!Array.isArray(requirements.currently_due)||
    requirements.currently_due.length||!Array.isArray(requirements.past_due)||requirements.past_due.length))))fail(503,'stripe_account_not_ready');
  if(forCheckout&&this.taxMode==='verified_stripe_tax'){
   const settings=await this.request('tax/settings'),registrations=await this.request('tax/registrations?status=active&limit=100');
   if(settings.livemode!==true||settings.status!=='active'||registrations.has_more!==false||!Array.isArray(registrations.data)||!registrations.data.some(r=>r.country==='AU'&&r.status==='active'))fail(503,'stripe_tax_review_required');
  }
 }
 async create(attempt,origin){
  if(this.readOnly)fail(403,'provider_read_only');
  if(!this.testOnly){if(origin!==this.origin)fail(400,'origin_denied');if(!Number.isSafeInteger(attempt.amount_cents)||attempt.amount_cents<1||attempt.amount_cents>100000000)fail(400,'invalid_payment_amount');uuid(attempt.id);uuid(attempt.order_id);await this.verifyAccount({forCheckout:true});}
  const form=new URLSearchParams({mode:'payment',ui_mode:'hosted_page',integration_identifier:'netbud_hosted_bnacyqsm','allowed_payment_method_types[0]':'card',success_url:origin+'/payment/success/',cancel_url:origin+'/payment/cancel/',client_reference_id:attempt.id,
   'line_items[0][price_data][currency]':'aud','line_items[0][price_data][unit_amount]':String(attempt.amount_cents),'line_items[0][price_data][product_data][name]':'NetBud accepted order payment','line_items[0][quantity]':'1',
   'metadata[netbud_payment_attempt]':attempt.id,'metadata[netbud_order]':attempt.order_id,'payment_intent_data[metadata][netbud_payment_attempt]':attempt.id,'payment_intent_data[metadata][netbud_order]':attempt.order_id,
   'automatic_tax[enabled]':String(this.taxMode==='verified_stripe_tax'),'line_items[0][price_data][tax_behavior]':'inclusive','adaptive_pricing[enabled]':'false'});
  if(typeof attempt.reference==='string'&&/^(?:[0-9]{9}|NB-[A-F0-9-]{36})$/.test(attempt.reference)){form.set('metadata[netbud_order_reference]',attempt.reference);form.set('payment_intent_data[metadata][netbud_order_reference]',attempt.reference);form.set('line_items[0][price_data][product_data][name]','NetBud Order #'+attempt.reference);}if(typeof attempt.customer_email==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(attempt.customer_email)){form.set('customer_email',attempt.customer_email);form.set('payment_intent_data[receipt_email]',attempt.customer_email);}
  if(attempt.homepage_preview===true){form.set('success_url',origin+'/homepage-preview/?payment=return');form.set('cancel_url',origin+'/homepage-preview/?payment=cancel');form.set('line_items[0][price_data][product_data][name]','NetBud Personalised Homepage Preview'+(attempt.reference?' — Order #'+attempt.reference:''));}
  const session=await this.request('checkout/sessions',form,'netbud-stripe-'+(this.testOnly?'test-':'live-')+attempt.id);
  this.validateSession(session,attempt);return{checkout_session:session.id,checkout_url:stripeUrl(session.url,session.id,this.testOnly),amount_total:session.amount_total,currency:session.currency,livemode:!this.testOnly,metadata:session.metadata};
 }
 validateSession(s,a){
  ref(s?.id,this.testOnly?'cs_test_':'cs_live_');if(s.object!=='checkout.session'||s.mode!=='payment'||s.livemode!==!this.testOnly||s.currency!=='aud'||s.amount_total!==a.amount_cents||s.metadata?.netbud_payment_attempt!==a.id||s.metadata?.netbud_order!==a.order_id)fail(409,'payment_mismatch');
 }
 async canonical(attempt){
  if(!this.testOnly)await this.verifyAccount();
  const s=await this.request('checkout/sessions/'+ref(attempt.checkout_session,this.testOnly?'cs_test_':'cs_live_'));this.validateSession(s,attempt);
  const pid=typeof s.payment_intent==='string'?s.payment_intent:s.payment_intent?.id;
  let pi=null,refunds=0;const succeededRefunds=[];
  if(pid){pi=await this.request('payment_intents/'+ref(pid,'pi_'));if(pi.id!==pid||pi.livemode!==!this.testOnly||pi.currency!=='aud'||pi.amount!==attempt.amount_cents||pi.metadata?.netbud_payment_attempt!==attempt.id||pi.metadata?.netbud_order!==attempt.order_id)fail(409,'payment_mismatch');}
  let state=s.status==='expired'?'expired':s.status==='open'?'open':'pending';
  if(s.payment_status==='paid'){
   if(!pi||pi.status!=='succeeded'||pi.amount_received!==attempt.amount_cents)fail(409,'payment_mismatch');state='paid';
   const list=await this.request('refunds?payment_intent='+ref(pid,'pi_')+'&limit=100');
   if(!Array.isArray(list.data)||list.has_more!==false||list.data.length>100)fail(503,'refund_verification_incomplete');
   const seen=new Set();for(const r of list.data){ref(r.id,'re_');if(seen.has(r.id)||r.payment_intent!==pid||r.currency!=='aud'||!Number.isSafeInteger(r.amount)||r.amount<1)fail(409,'payment_mismatch');seen.add(r.id);if(r.status==='succeeded'){refunds+=r.amount;succeededRefunds.push({id:r.id,payment_intent:pid,currency:'aud',amount:r.amount,status:'succeeded'});}}
   if(refunds>attempt.amount_cents)fail(409,'payment_mismatch');if(refunds===attempt.amount_cents)state='refunded';
  }else if(s.status==='complete'&&pi&&['canceled','requires_payment_method'].includes(pi.status))state='failed';
  if(!['open','complete','expired'].includes(s.status)||!['paid','unpaid','no_payment_required'].includes(s.payment_status))fail(502,'invalid_provider_response');
  return{attempt_id:attempt.id,checkout_session:s.id,amount_total:s.amount_total,currency:s.currency,livemode:!this.testOnly,metadata:s.metadata,state,refunded_cents:refunds,refunds:succeededRefunds,
   ...(pi?{payment_intent:pi.id,payment_intent_status:pi.status,payment_intent_amount:pi.amount_received,payment_intent_currency:pi.currency}:{})};
 }
}
export class StripeTest extends StripeMerchant {constructor(env,fetcher=fetch){super(env,fetcher,true);}}
// Separate production orchestration adds ledger/customer authorisation gates.
// New charges remain closed until seller/recovery/hosted acceptance is approved.
export class StripeLive extends StripeMerchant {constructor(env,fetcher=fetch){super(env,fetcher,false);}}
// Verification keeps working when new charges are paused; this type cannot POST.
export class StripeLiveReader extends StripeMerchant {constructor(env,fetcher=fetch){super(env,fetcher,false,true);}}
async function verifyStripeEvent(request,secrets,now,livemode){
 const parts=(request.headers.get('stripe-signature')||'').split(',').map(x=>x.trim().split('='));
 const times=parts.filter(([k])=>k==='t').map(([,v])=>v),signatures=parts.filter(([k])=>k==='v1').map(([,v])=>v);
 if(times.length!==1||!/^\d{10,11}$/.test(times[0])||Math.abs(now-Number(times[0])*1000)>300000||!signatures.length||signatures.length>5||!Array.isArray(secrets)||secrets.length<1||secrets.length>2)fail(401,'invalid_webhook');
 const reader=request.body?.getReader();if(!reader)fail(400,'invalid_webhook');const chunks=[];let size=0;
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>262144){await reader.cancel();fail(413,'request_too_large');}chunks.push(value);}
 const body=new Uint8Array(size);let offset=0;for(const c of chunks){body.set(c,offset);offset+=c.length;}
 const prefix=new TextEncoder().encode(times[0]+'.'),signed=new Uint8Array(prefix.length+size);signed.set(prefix);signed.set(body,prefix.length);
 let valid=false;for(const secret of secrets){if(typeof secret!=='string'||!/^whsec_[A-Za-z0-9_]{12,}$/.test(secret))fail(503,'stripe_webhook_not_configured');
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  for(const s of signatures){if(!/^[a-f0-9]{64}$/.test(s||''))continue;const bytes=Uint8Array.from(s.match(/../g),x=>parseInt(x,16));if(await crypto.subtle.verify('HMAC',key,bytes,signed))valid=true;}}
 if(!valid)fail(401,'invalid_webhook');let event;try{event=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(body));}catch{fail(400,'invalid_webhook');}
 if(!/^evt_[A-Za-z0-9]+$/.test(event?.id||'')||typeof event.type!=='string'||event.livemode!==livemode||!Number.isSafeInteger(event.created))fail(400,'invalid_webhook');return event;
}
export const verifyStripeWebhook=(request,secrets,now=Date.now())=>verifyStripeEvent(request,secrets,now,false);
export const verifyStripeLiveWebhook=(request,secrets,now=Date.now())=>verifyStripeEvent(request,secrets,now,true);
async function reconcile(repo,provider,record,event){
 const data=await provider.canonical(record);
 return repo.rpc('netbud_stripe',{p_action:'reconcile',p_data:{...data,event_id:event.id,event_type:event.type,event_created:event.created}});
}
export function createStripe({env,repo,authenticate,fetcher=fetch}){
 const reply=(status,body)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-NetBud-Payment-Version':'stripe-test-20261130'}});
 return async(request,network)=>{
  try{
   if(env.ENVIRONMENT!=='staging'||env.STRIPE_TEST_APPROVED!=='true')return reply(404,{error:'stripe_disabled'});
   const path=new URL(request.url).pathname,webhook=path==='/api/stripe/events';
   if(request.method!=='POST')fail(405,'method_not_allowed');
   if(webhook){
    if(env.STRIPE_WEBHOOK_APPROVED!=='true')return reply(404,{error:'stripe_webhook_disabled'});
    if(!await repo.rpc('netbud_rate',{p_key:'stripe-webhooks',p_max:120,p_seconds:60}))fail(429,'rate_limited');
    const secrets=[env.STRIPE_WEBHOOK_SECRET];if(env.STRIPE_WEBHOOK_PREVIOUS_SECRET&&Date.parse(env.STRIPE_WEBHOOK_PREVIOUS_UNTIL)>Date.now())secrets.push(env.STRIPE_WEBHOOK_PREVIOUS_SECRET);
    const event=await verifyStripeWebhook(request,secrets);if(!recognised.has(event.type))return reply(200,{received:true,ignored:true});
    const provider=new StripeTest(env,fetcher),object=event.data?.object;if(!object||typeof object.id!=='string')fail(400,'snapshot_event_required');
    let record;
    if(event.type.startsWith('checkout.session.'))record=await repo.rpc('netbud_stripe',{p_action:'find',p_data:{checkout_session:ref(object.id,'cs_test_')}});
    else{
     let pi;if(event.type.startsWith('payment_intent.'))pi=await provider.request('payment_intents/'+ref(object.id,'pi_'));
     else if(event.type==='charge.refunded'){const charge=await provider.request('charges/'+ref(object.id,'ch_'));pi=await provider.request('payment_intents/'+ref(charge.payment_intent,'pi_'));}
     else if(typeof object.payment_intent==='string')pi=await provider.request('payment_intents/'+ref(object.payment_intent,'pi_'));
     else fail(400,'unsupported_refund_reference');
     if(pi.livemode!==false)fail(409,'payment_mismatch');const attempt=pi.metadata?.netbud_payment_attempt;if(!attempt)return reply(200,{received:true,ignored:true});
     record=await repo.rpc('netbud_stripe',{p_action:'find',p_data:{attempt_id:uuid(attempt)}});
    }
    if(!record?.checkout_session)return reply(200,{received:true,ignored:true});
    await reconcile(repo,provider,record,event);return reply(200,{received:true});
   }
   if(request.headers.get('origin')!==env.APP_ORIGIN||request.headers.get('sec-fetch-site')==='cross-site')fail(403,'origin_denied');
   if(!network||!await repo.rpc('netbud_rate',{p_key:'stripe:'+await networkKey(network,env.RATE_LIMIT_HMAC_SECRET),p_max:30,p_seconds:600}))fail(429,'rate_limited');
   const guest=path.startsWith('/api/ordering/payments/');let principal;
   if(guest){
    if(env.STAGING_GUEST_APPROVED!=='true')fail(404,'not_found');
    const token=(request.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('__Host-netbud-guest='))?.slice('__Host-netbud-guest='.length);
    if(!/^[a-f0-9]{64}$/.test(token||''))fail(401,'verification_required');if(request.headers.get('x-csrf-token')!==await networkKey('csrf:'+token,env.OTP_HMAC_SECRET))fail(403,'csrf_denied');principal={p_guest_hash:await digest(token)};
   }else{
    const actor=await authenticate(request);if(actor.aal!=='aal2'||!Number.isFinite(actor.mfaAt)||Math.abs(Date.now()/1000-actor.mfaAt)>600)fail(403,'fresh_mfa_required');
    if(await repo.rpc('netbud_staff',{p_actor:actor.id})!=='owner')fail(403,'access_denied');principal={p_actor:actor.id};
   }
   if(!request.headers.get('content-type')?.startsWith('application/json'))fail(415,'json_required');
   const raw=await boundedBody(request,2048);let body;try{body=JSON.parse(raw);}catch{fail(400,'invalid_input');}
   const provider=new StripeTest(env,fetcher);
   if(path==='/api/admin/stripe/status'||path==='/api/ordering/payments/status'){
    keys(body,['order_id']);uuid(body.order_id);return reply(200,await repo.rpc('netbud_stripe',{p_action:'status',...principal,p_data:body}));
   }
   if(!['/api/admin/stripe/checkout','/api/ordering/payments/checkout'].includes(path))fail(404,'not_found');
   keys(body,['order_id','item_id','purpose']);uuid(body.order_id);if(body.item_id)uuid(body.item_id);if(!['balance','deposit'].includes(body.purpose))fail(400,'invalid_input');
   const attempt=await repo.rpc('netbud_stripe',{p_action:'reserve',...principal,p_data:{...body,key:uuid(request.headers.get('idempotency-key')),hash:await digest(JSON.stringify(body))}});
   if(!attempt.should_create)return reply(attempt.checkout_url?200:202,{test:true,livemode:false,state:attempt.state,checkout_url:attempt.checkout_url?stripeUrl(attempt.checkout_url,attempt.checkout_session):null});
   let created;try{created=await provider.create(attempt,env.APP_ORIGIN);}catch(error){
    await repo.rpc('netbud_stripe',{p_action:error.code==='stripe_request_rejected'?'failed':'uncertain',p_data:{attempt_id:attempt.id,error_code:error.diagnostic||'invalid_provider_response',...(error.providerStatus?{http_status:error.providerStatus}:{})}});throw error;
   }
   await repo.rpc('netbud_stripe',{p_action:'bind',p_data:{attempt_id:attempt.id,...created}});
   return reply(201,{test:true,livemode:false,state:'open',checkout_url:created.checkout_url});
  }catch(error){return reply(error.status||503,{error:error.code||'stripe_unavailable',...(Number.isInteger(error.providerStatus)?{provider_http_status:error.providerStatus}:{}),...(error.providerOperation?{provider_operation:error.providerOperation}:{}),...(error.providerCode?{provider_code:error.providerCode}:{}),...(error.providerRequestId?{provider_request_id:error.providerRequestId}:{})});}
 };
}
async function boundedBody(request,max){const reader=request.body?.getReader();if(!reader)fail(400,'invalid_input');const chunks=[];let n=0;while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>max){await reader.cancel();fail(413,'request_too_large');}chunks.push(value);}const raw=new Uint8Array(n);let at=0;for(const x of chunks){raw.set(x,at);at+=x.length;}return new TextDecoder('utf-8',{fatal:true}).decode(raw);}
