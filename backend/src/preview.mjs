import {StripeLive} from './stripe.mjs';
import {createTurnstile} from './bot-protection.mjs';
import {supabaseRepository} from './repository.mjs';
import {digest,networkKey,uuid,fail} from './core.mjs';
import {validatePreviewInput} from './preview-input.mjs';
export function createPreview({env,repo=supabaseRepository(env),fetcher=fetch}){
 const reply=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
 const rpc=(action,data,hash)=>repo.rpc('netbud_preview',{p_action:action,p_data:data,p_hash:hash});
 return async(request,network)=>{
  try{
   if(env.ENVIRONMENT!=='production'||env.PRODUCTION_GUEST_APPROVED!=='true'||env.STRIPE_LIVE_APPROVED!=='true'||env.PAYMENTS_MODE!=='live'||env.STRIPE_LIVE_SCHEMA_VERIFIED!=='true')fail(503,'checkout_unavailable');
   if(request.method!=='POST')fail(405,'method_not_allowed');
   if(!['/api/homepage-preview/checkout','/api/homepage-preview/status'].includes(new URL(request.url).pathname))fail(404,'not_found');
   if(new URL(request.url).origin!==env.APP_ORIGIN||request.headers.get('origin')!==env.APP_ORIGIN||request.headers.get('sec-fetch-site')==='cross-site')fail(403,'origin_denied');
   if(!network||!await repo.rpc('netbud_rate',{p_key:'preview:'+await networkKey(network,env.RATE_LIMIT_HMAC_SECRET),p_max:12,p_seconds:600}))fail(429,'rate_limited');
   if(!request.headers.get('content-type')?.startsWith('application/json'))fail(415,'json_required');
   const reader=request.body?.getReader();if(!reader)fail(400,'invalid_input');let size=0;const chunks=[];
   for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>15000){await reader.cancel();fail(413,'request_too_large');}chunks.push(value);}
   const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}const raw=new TextDecoder().decode(bytes);
   const input=JSON.parse(raw),key=uuid(request.headers.get('idempotency-key'));
   const capability=request.headers.get('x-preview-key');if(!/^[a-f0-9]{64}$/.test(capability||''))fail(400,'invalid_input');
   const hash=await digest(capability);
   if(new URL(request.url).pathname.endsWith('/status'))return reply(200,await rpc('status',{order_id:uuid(input.order_id)},hash));
   const data=validatePreviewInput(input);
   if(!await repo.rpc('netbud_rate',{p_key:'preview-email:'+await networkKey(data.email,env.RATE_LIMIT_HMAC_SECRET),p_max:5,p_seconds:3600})||!await repo.rpc('netbud_rate',{p_key:'global:requests',p_max:80000,p_seconds:86400}))fail(429,'rate_limited');
   await createTurnstile({repo,secret:env.TURNSTILE_SECRET_KEY,hostname:env.TURNSTILE_HOSTNAME,fetcher})(request.headers.get('x-turnstile-token'),'checkout');
   const provider=new StripeLive(env,fetcher);await provider.verifyAccount({forCheckout:true});
   const attempt=await rpc('create',{...data,key,hash:await digest(JSON.stringify(data))},hash);
   if(!attempt.should_create)return reply(attempt.checkout_url?200:202,{order_id:attempt.order_id,reference:attempt.reference,checkout_url:attempt.checkout_url||null,state:attempt.state});
   let created;
   try{created=await provider.create({...attempt,homepage_preview:true,customer_email:data.email},env.APP_ORIGIN);}
   catch(error){await repo.rpc('netbud_stripe_live',{p_action:error.code==='stripe_request_rejected'?'failed':'uncertain',p_data:{attempt_id:attempt.id,error_code:error.diagnostic||'invalid_provider_response',...(error.providerStatus?{http_status:error.providerStatus}:{})}});throw error;}
   try{await repo.rpc('netbud_stripe_live',{p_action:'bind',p_data:{attempt_id:attempt.id,...created}});}
   catch{await repo.rpc('netbud_stripe_live',{p_action:'uncertain',p_data:{attempt_id:attempt.id,error_code:'binding_failed'}});fail(503,'payment_verification_pending');}
   return reply(201,{order_id:attempt.order_id,reference:attempt.reference,checkout_url:created.checkout_url,state:'open'});
  }catch(error){return reply(error.status||503,{error:error.code||'checkout_unavailable'});}
 };
}
