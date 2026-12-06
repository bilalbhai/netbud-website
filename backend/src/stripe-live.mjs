// Production-only orchestration. A LIVE ledger is separate from all TEST history.
import {StripeLive,StripeLiveReader,verifyStripeLiveWebhook} from './stripe.mjs';
import {supabaseRepository} from './repository.mjs';
import {createCustomerAuth} from './customer-auth.mjs';
import {fail,keys,uuid,digest,networkKey} from './core.mjs';
const recognised=new Set(['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed','checkout.session.expired','payment_intent.succeeded','payment_intent.payment_failed','payment_intent.processing','payment_intent.canceled','charge.refunded','refund.created','refund.updated','refund.failed']);
const disputes=new Set(['charge.dispute.created','charge.dispute.updated','charge.dispute.closed','charge.dispute.funds_withdrawn','charge.dispute.funds_reinstated']);
const disputeStates=new Set(['warning_needs_response','warning_under_review','warning_closed','needs_response','under_review','appeal_needs_response','appeal_under_review','won','lost','prevented']);
const providerRef=(value,prefix)=>{if(typeof value!=='string'||!new RegExp('^'+prefix+'[A-Za-z0-9]+$').test(value))fail(400,'invalid_provider_reference');return value;};
async function body(request){
 if(!request.headers.get('content-type')?.startsWith('application/json'))fail(415,'json_required');
 const reader=request.body?.getReader();if(!reader)fail(400,'invalid_input');const chunks=[];let n=0;
 while(true){const {value,done}=await reader.read();if(done)break;n+=value.length;if(n>2048){await reader.cancel();fail(413,'request_too_large');}chunks.push(value);}
 const bytes=new Uint8Array(n);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{fail(400,'invalid_input');}
}
export function createLiveStripe({env,repo=supabaseRepository(env),customerAuth=createCustomerAuth({env,repo}),fetcher=fetch}){
 const reply=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});
 const rpc=(action,data,principal={})=>repo.rpc('netbud_stripe_live',{p_action:action,p_data:data,...principal});
 return async(request,network)=>{
  try{
   if(env.ENVIRONMENT!=='production')return reply(503,{error:'stripe_live_disabled'});
   const url=new URL(request.url);if(url.origin!==env.APP_ORIGIN)fail(404,'not_found');
   if(url.pathname==='/api/stripe/events'){
    // Reconciliation is deliberately independent of the new-payment switch.
    if(env.STRIPE_WEBHOOK_APPROVED!=='true'||env.STRIPE_LIVE_SCHEMA_VERIFIED!=='true')return reply(503,{error:'stripe_live_disabled'});
    if(request.method!=='POST')fail(405,'method_not_allowed');
    if(!await repo.rpc('netbud_rate',{p_key:'stripe-live:webhooks',p_max:120,p_seconds:60}))fail(429,'rate_limited');
    const secrets=[env.STRIPE_WEBHOOK_SECRET];if(env.STRIPE_WEBHOOK_PREVIOUS_SECRET&&Date.parse(env.STRIPE_WEBHOOK_PREVIOUS_UNTIL)>Date.now())secrets.push(env.STRIPE_WEBHOOK_PREVIOUS_SECRET);
    const event=await verifyStripeLiveWebhook(request,secrets);
    if(!recognised.has(event.type)&&!disputes.has(event.type))return reply(200,{received:true,ignored:true});
    if(!await repo.rpc('netbud_rate',{p_key:'global:requests',p_max:80000,p_seconds:86400}))fail(503,'capacity_unavailable');
    if((await rpc('seen',{event_id:event.id}))?.seen)return reply(200,{received:true,duplicate:true});
    const provider=new StripeLiveReader(env,fetcher),object=event.data?.object;
    if(!object||typeof object.id!=='string')fail(400,'snapshot_event_required');
    let record;
    if(disputes.has(event.type)){
     await provider.verifyAccount();
     const d=await provider.request('disputes/'+providerRef(object.id,'du_'));
     if(d.id!==object.id||d.object!=='dispute'||d.livemode!==true||d.currency!=='aud'||!Number.isSafeInteger(d.amount)||d.amount<1||!Array.isArray(d.balance_transactions)||d.balance_transactions.length>100)fail(409,'payment_mismatch');
     let piRef=d.payment_intent;if(!piRef){const charge=await provider.request('charges/'+providerRef(d.charge,'ch_'));piRef=charge.payment_intent;}
     const pi=await provider.request('payment_intents/'+providerRef(piRef,'pi_'));
     if(!pi.metadata?.netbud_payment_attempt)return reply(200,{received:true,ignored:true});
     if(pi.livemode!==true||pi.currency!=='aud'||!Number.isSafeInteger(pi.amount))fail(409,'payment_mismatch');
     record=await rpc('find',{attempt_id:uuid(pi.metadata.netbud_payment_attempt)});if(!record)return reply(200,{received:true,ignored:true});
     if((record.payment_intent&&record.payment_intent!==pi.id)||record.order_id!==pi.metadata.netbud_order||record.amount_cents!==pi.amount||d.amount>record.amount_cents)fail(409,'payment_mismatch');
     let withdrawn=0;const seen=new Set();for(const transaction of d.balance_transactions){const id=providerRef(transaction.id,'txn_');if(seen.has(id)||transaction.currency!=='aud'||!Number.isSafeInteger(transaction.amount))fail(409,'payment_mismatch');seen.add(id);withdrawn-=transaction.amount;}
     if(withdrawn<0||withdrawn>d.amount)fail(409,'payment_mismatch');
     await rpc('dispute',{attempt_id:record.id,dispute_id:d.id,payment_intent:pi.id,status:disputeStates.has(d.status)?d.status:'unknown',amount_cents:d.amount,withdrawn_cents:withdrawn,currency:'aud',livemode:true,event_id:event.id,event_type:event.type,event_created:event.created});
     return reply(200,{received:true,review_required:true});
    }
    if(event.type.startsWith('checkout.session.')){
     const session=providerRef(object.id,'cs_live_');record=await rpc('find',{checkout_session:session});
     // A signed event may arrive before create/bind returns. Canonical provider
     // reads still verify the metadata/amount/mode before any receipt is written.
     if(!record&&object.metadata?.netbud_payment_attempt){record=await rpc('find',{attempt_id:uuid(object.metadata.netbud_payment_attempt)});if(record&&!record.checkout_session)record={...record,checkout_session:session};}
    }else{
     let pi;
     if(event.type.startsWith('payment_intent.'))pi=await provider.request('payment_intents/'+providerRef(object.id,'pi_'));
     else{
      let piRef=object.payment_intent;
      if(!piRef){const charge=await provider.request('charges/'+providerRef(event.type==='charge.refunded'?object.id:object.charge,'ch_'));piRef=charge.payment_intent;}
      pi=await provider.request('payment_intents/'+providerRef(piRef,'pi_'));
     }
     if(pi.livemode!==true)fail(409,'payment_mismatch');
     if(pi.metadata?.netbud_payment_attempt)record=await rpc('find',{attempt_id:uuid(pi.metadata.netbud_payment_attempt)});
    }
    if(!record?.checkout_session)return reply(200,{received:true,ignored:true});
    const canonical=await provider.canonical(record);
    await rpc('reconcile',{...canonical,event_id:event.id,event_type:event.type,event_created:event.created});
    return reply(200,{received:true});
   }
   if(!['/api/ordering/payments/status','/api/ordering/payments/checkout'].includes(url.pathname))fail(404,'not_found');
   if(env.STRIPE_LIVE_SCHEMA_VERIFIED!=='true')return reply(503,{error:'stripe_live_disabled'});
   if(request.method!=='POST')fail(405,'method_not_allowed');
   if(request.headers.get('origin')!==env.APP_ORIGIN||request.headers.get('sec-fetch-site')==='cross-site')fail(403,'origin_denied');
   if(!network||!await repo.rpc('netbud_rate',{p_key:'stripe-live:'+await networkKey(network,env.RATE_LIMIT_HMAC_SECRET),p_max:30,p_seconds:600}))fail(429,'rate_limited');
   const customer=await customerAuth.identity(request),principal={p_user:customer.user,p_session:customer.session,p_hash:customer.hash,p_email:customer.email};
   const data=await body(request);
   if(url.pathname.endsWith('/status')){keys(data,['order_id']);uuid(data.order_id);return customerAuth.decorate(reply(200,await rpc('status',data,principal)),customer);}
   if(env.PRODUCTION_GUEST_APPROVED!=='true'||env.STRIPE_LIVE_APPROVED!=='true'||env.PAYMENTS_MODE!=='live')return reply(503,{error:'stripe_live_disabled'});
   keys(data,['order_id','item_id','purpose','document_id']);uuid(data.order_id);if(data.item_id)uuid(data.item_id);if(!['balance','deposit'].includes(data.purpose))fail(400,'invalid_input');
   if(data.document_id!==undefined){uuid(data.document_id);if(data.item_id||data.purpose!=='balance')fail(400,'invalid_input');}
   const provider=new StripeLive(env,fetcher);
   await provider.verifyAccount({forCheckout:true}); // No reservation if account eligibility is already known to fail.
   const attempt=await rpc('reserve',{...data,key:uuid(request.headers.get('idempotency-key')),hash:await digest(JSON.stringify(data))},principal);
   if(!attempt.should_create)return customerAuth.decorate(reply(attempt.checkout_url?200:202,{livemode:true,state:attempt.state,checkout_url:attempt.checkout_url||null}),customer);
   let created;
   try{created=await provider.create({...attempt,customer_email:customer.email},env.APP_ORIGIN);}
   catch(error){await rpc(error.code==='stripe_request_rejected'?'failed':'uncertain',{attempt_id:attempt.id,error_code:error.diagnostic||'invalid_provider_response',...(error.providerStatus?{http_status:error.providerStatus}:{})});throw error;}
   try{await rpc('bind',{attempt_id:attempt.id,...created});}
   catch{await rpc('uncertain',{attempt_id:attempt.id,error_code:'binding_failed'});return reply(503,{error:'payment_verification_pending'});}
   return customerAuth.decorate(reply(201,{livemode:true,state:'open',checkout_url:created.checkout_url}),customer);
  }catch(error){return reply(Number.isInteger(error?.status)&&error.status>=400&&error.status<600?error.status:503,{error:typeof error?.code==='string'&&/^[a-z_]{1,60}$/.test(error.code)?error.code:'payment_unavailable'});}
 };
}
