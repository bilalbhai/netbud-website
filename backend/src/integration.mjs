import {createApi} from './api.mjs';
import {createAdmin} from './admin.mjs';
import {createTracking} from './tracking.mjs';
import {supabaseAuth} from './auth.mjs';
import {supabaseRepository} from './repository.mjs';
import {createTurnstile} from './bot-protection.mjs';
import {DurableOtpDelivery,ResendSender,dispatchLaunchMail,handleResendWebhook} from './launch-email.mjs';
import {fail} from './core.mjs';
import {createStripe} from './stripe.mjs';
import {runtime,operationsRuntime} from './environment.mjs';
import {createCustomerAuth} from './customer-auth.mjs';
import {createLiveStripe} from './stripe-live.mjs';
import {catalogueMedia} from './catalogue-media.mjs';
import {staffSigninRemoval} from './staff-signin-removal.mjs';
const unavailable=()=>Response.json({error:'staging_disabled'},{status:503,headers:{'Cache-Control':'no-store'}});
function publishable(value){if(typeof value!=='string')return false;if(value.startsWith('sb_publishable_'))return true;try{return JSON.parse(atob(value.split('.')[1].replaceAll('-','+').replaceAll('_','/'))).role==='anon';}catch{return false;}}
export function createIntegration(env,{repo,authenticate,botGuard,fetcher=fetch}={}){
 const deployment=runtime(env);if(!deployment)return unavailable;
 const {origin,guests,testOnly}=deployment;
 const adminEnabled=testOnly||deployment.admin;
 repo ||=supabaseRepository(env,fetcher);
 const verify=authenticate||supabaseAuth(env,fetcher);
 const staff=async request=>{const identity=await verify(request);if(!identity.sessionId||!await repo.rpc('netbud_staff_session_live',{p_actor:identity.id,p_session:identity.sessionId}))fail(401,'authentication_required');return identity;};
 const allowed=new Set((env.EMAIL_ALLOWED_RECIPIENTS||'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean));
 const allowEmail=email=>/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)&&(testOnly?(email.endsWith('.test')||allowed.has(email)):!email.endsWith('.test'));
 if(guests&&(!env.TURNSTILE_SECRET_KEY||!env.TURNSTILE_SITE_KEY||env.TURNSTILE_HOSTNAME!==origin.hostname||(testOnly&&(!env.OTP_TRANSPORT_KEY_HEX||!env.OTP_HMAC_SECRET))))return unavailable;
 const tracking=guests&&testOnly?createTracking({repo,origin:origin.origin,secret:env.OTP_HMAC_SECRET,stagingOnly:testOnly,allowEmail,delivery:new DurableOtpDelivery(repo,env.OTP_TRANSPORT_KEY_HEX,allowEmail)}):null;
 const guard=guests?(botGuard||createTurnstile({repo,secret:env.TURNSTILE_SECRET_KEY,hostname:origin.hostname,fetcher})):null;
 const media=!testOnly?catalogueMedia(env,fetcher):null;
 const removeSignin=!testOnly&&adminEnabled?staffSigninRemoval(env,fetcher):null;
 const admin=adminEnabled?createAdmin({repo,authenticate:staff,origin:origin.origin,livePayments:!testOnly&&env.STRIPE_LIVE_SCHEMA_VERIFIED==='true',media,removeSignin}):null;
 const customerAuth=!testOnly?createCustomerAuth({env,repo,fetcher}):null;
 const api=createApi({repo,authenticate:staff,origin:origin.origin,rateSecret:env.RATE_LIMIT_HMAC_SECRET,enabled:true,admin,tracking,botGuard:guard,allowEmail,testOnly,customerAuth,media});
 const stripe=testOnly?createStripe({env,repo,authenticate:staff,fetcher}):createLiveStripe({env,repo,customerAuth,fetcher});
 return async(request,network)=>{
  const url=new URL(request.url);if(url.origin!==origin.origin)return new Response(null,{status:404});
  // Do not let a separately approved customer deployment activate staff APIs,
  // including the financial provider routes handled before the general API.
  if(!adminEnabled&&(url.pathname.startsWith('/api/admin/')||url.pathname.startsWith('/api/staff/')))return new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});
  if(url.pathname==='/api/revolut/events'||url.pathname.startsWith('/api/admin/revolut/'))return Response.json({error:'payment_provider_retired'},{status:410,headers:{'Cache-Control':'no-store'}});
  if(url.pathname==='/api/stripe/events'||url.pathname.startsWith('/api/admin/stripe/')
   ||(guests&&url.pathname.startsWith('/api/ordering/payments/')))return stripe(request,network);
  if(url.pathname==='/api/email/events')return handleResendWebhook(request,{repo,secret:env.RESEND_WEBHOOK_SECRET,enabled:env.EMAIL_WEBHOOK_APPROVED==='true'});
  if(['/api/staging/config','/api/config'].includes(url.pathname)&&request.method==='GET'){
   if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(env.SUPABASE_URL||'')||!publishable(env.SUPABASE_PUBLISHABLE_KEY))return unavailable();
   return Response.json({supabaseUrl:env.SUPABASE_URL,publishableKey:env.SUPABASE_PUBLISHABLE_KEY,turnstileSiteKey:env.TURNSTILE_SITE_KEY||null,guests,paymentsEnabled:!testOnly&&guests&&env.STRIPE_LIVE_APPROVED==='true'&&env.STRIPE_LIVE_SCHEMA_VERIFIED==='true'&&env.PAYMENTS_MODE==='live'},{headers:{'Cache-Control':'no-store'}});
  }
  if(url.pathname.startsWith('/api/admin/session/'))return new Response(null,{status:404});
  if(url.pathname.startsWith('/api/admin/')||(!testOnly&&url.pathname.startsWith('/api/shop-')))return api(request,network);
  if(guests&&url.pathname.startsWith('/api/ordering/')){url.pathname=url.pathname.replace('/api/ordering/','/api/test/');return api(new Request(url,request),network);}
  return new Response(null,{status:404});
 };
}
export async function runOperations(env,{repo,fetcher=fetch}={}){
 const deployment=operationsRuntime(env);
 if(!deployment||env.SCHEDULER_APPROVED!=='true')return {disabled:true};
 repo ||=supabaseRepository(env,fetcher);const maintenance=await repo.rpc('netbud_maintenance');
 if(env.TRANSACTIONAL_EMAIL_ENABLED!=='true'||env.EMAIL_DOMAIN_VERIFIED!=='true'||env.EMAIL_OWNER_APPROVED!=='true')return {maintenance,email:'disabled'};
 const publicMail=!deployment.testOnly&&(deployment.guests||(env.PRODUCTION_NOTIFICATIONS_APPROVED==='true'&&['EMAIL_DELIVERY_VERIFIED','RECOVERY_VERIFIED','BUSINESS_CONFIGURATION_VERIFIED'].every(key=>env[key]==='true')));
 const sender=new ResendSender({enabled:true,domainVerified:true,ownerApproved:true,apiKey:env.RESEND_API_KEY,publicRecipients:publicMail,allowedRecipients:(env.EMAIL_ALLOWED_RECIPIENTS||'').split(',').map(x=>x.trim()).filter(Boolean),fetcher});
 let attempts=0;while(attempts<3&&await dispatchLaunchMail({repo,sender,transportKey:env.OTP_TRANSPORT_KEY_HEX,enabled:true,recordDelivery:!deployment.testOnly,publicOrigin:deployment.testOnly?undefined:deployment.origin.origin}))attempts++;
 return {maintenance,attempts};
}
