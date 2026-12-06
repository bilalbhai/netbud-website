// Supabase-native customer OTP. No customer passwords, MFA enrolment or privileged staff session.
import {decodeJwt} from 'jose';
import {ApiError,digest,networkKey} from './core.mjs';
import {supabaseRepository} from './repository.mjs';
import {validateCustomerProfile} from '../public/customer-profile-validation.js';
import {downloadFinancialPdf} from './financial-pdf.mjs';
const COOKIE='__Host-netbud-customer', MAX_AGE=2592000;
const SIGNUP='__Host-netbud-signup';
const b64=b=>btoa(String.fromCharCode(...b)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const bytes=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
const validEmail=v=>typeof v==='string'&&v.length<=254&&/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,}$/.test(v);
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v);
const bad=(status,code)=>{throw new ApiError(status,code);};
export function customerEnabled(env){return env.CUSTOMER_AUTH_APPROVED==='true'&&env.PRODUCTION_EMAIL_LOGIN_APPROVED==='true'&&env.CUSTOMER_AUTH_CAPTCHA_VERIFIED==='true'&&Boolean(env.TURNSTILE_SITE_KEY);}
export function createCustomerAuth({env,repo=supabaseRepository(env),fetcher=fetch}){
 const transport=fetcher.bind(globalThis);
 const key=()=>crypto.subtle.digest('SHA-256',new TextEncoder().encode('netbud-customer-v1:'+env.APP_ORIGIN+':'+env.RATE_LIMIT_HMAC_SECRET)).then(raw=>crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']));
 const cookie=(value,seconds)=>`${COOKIE}=${value}; Path=/; Max-Age=${seconds}; Secure; HttpOnly; SameSite=Strict`;
 async function seal(value){const iv=crypto.getRandomValues(new Uint8Array(12));const result=b64(iv)+'.'+b64(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(),new TextEncoder().encode(JSON.stringify(value)))));if(result.length>3800)bad(503,'authentication_unavailable');return result;}
 async function open(request){try{const v=request.headers.get('cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);if(!v||v.length>3800)throw Error();const [iv,data,...extra]=v.split('.');if(extra.length)throw Error();const c=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(iv)},await key(),bytes(data))));if(c.until<=Date.now()||!uuid(c.user)||!uuid(c.session)||!validEmail(c.email)||!/^[a-f0-9]{64}$/.test(c.nonce)||typeof c.access!=='string'||typeof c.refresh!=='string')throw Error();return c;}catch{bad(401,'email_verification_required');}}
 function profile(value){const checked=validateCustomerProfile(value);if(!checked.valid)throw Object.assign(new ApiError(400,'invalid_profile'),{fields:checked.errors});return checked.value;}
 const signupCookie=(value,age=300)=>`${SIGNUP}=${value}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Strict`;
 async function pendingProfile(request,email){try{const raw=request.headers.get('cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith(SIGNUP+'='))?.slice(SIGNUP.length+1);if(!raw||raw.length>3000)throw Error();const [iv,data,...extra]=raw.split('.');if(extra.length)throw Error();const v=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(iv)},await key(),bytes(data))));if(v.kind!=='signup'||v.until<=Date.now()||v.profile.email!==email)throw Error();return profile(v.profile);}catch{bad(400,'registration_details_required');}}
 const saveProfile=(c,value=null)=>repo.rpc('netbud_customer_profile',{p_user:c.user,p_session:c.session,p_hash:c.hash,p_email:c.email,p_profile:value?{first_name:value.first_name,last_name:value.last_name,phone:value.phone}:null});
 const authCall=(path,body,token)=>transport(env.SUPABASE_URL+'/auth/v1/'+path,{method:body?'POST':'GET',redirect:'manual',headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(8000)});
 const rpc=(action,c,extra={})=>repo.rpc('netbud_customer_auth',{p_action:action,p_user:c.user,p_session:c.session,p_hash:c.hash,p_email:c.email,...extra});
 function tokens(value,previous){
  const user=value.user;if(!uuid(user?.id)||!user.email_confirmed_at||!validEmail(user.email)||typeof value.access_token!=='string'||typeof value.refresh_token!=='string'||!value.refresh_token||!Number.isFinite(value.expires_in)||value.expires_in<=0)bad(401,'email_verification_required');
  // This decode is only for tokens returned directly by the configured HTTPS Auth verification/refresh.
  const claim=decodeJwt(value.access_token);if(claim.sub!==user.id||claim.role!=='authenticated'||claim.iss!==env.SUPABASE_URL+'/auth/v1'||!uuid(claim.session_id)||!Number.isFinite(claim.exp)||claim.exp*1000<=Date.now())bad(401,'email_verification_required');
  const c={user:user.id,email:user.email.toLowerCase(),session:claim.session_id,access:value.access_token,refresh:value.refresh_token,exp:claim.exp*1000,until:previous?.until||Date.now()+MAX_AGE*1000,nonce:previous?.nonce||Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('')};
  if(previous&&(c.user!==previous.user||c.session!==previous.session||c.email!==previous.email))bad(401,'email_verification_required');return c;
 }
 async function identity(request){
  if(!customerEnabled(env))bad(503,'customer_login_unavailable');
  const c=await open(request);c.hash=await digest(c.nonce);await rpc('session',c);
  if(c.exp<=Date.now()+30000){const r=await authCall('token?grant_type=refresh_token',{refresh_token:c.refresh});if(!r.ok)bad(r.status>=500?503:401,'email_verification_required');Object.assign(c,tokens(await r.json(),c));c.changed=true;}
  const r=await authCall('user',null,c.access);if(!r.ok)bad(r.status>=500?503:401,'email_verification_required');const u=await r.json();if(u.id!==c.user||u.email?.toLowerCase()!==c.email||!u.email_confirmed_at)bad(401,'email_verification_required');return c;
 }
 const response=async(status,data,c)=>{const headers={'Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};if(c?.changed)headers['Set-Cookie']=cookie(await seal(c),Math.max(0,Math.floor((c.until-Date.now())/1000)));return Response.json(data,{status,headers});};
 async function handle(request){
  try{
   if(!customerEnabled(env))return response(503,{error:'customer_login_unavailable'});
   const u=new URL(request.url);if(u.origin!==env.APP_ORIGIN)bad(404,'not_found');
   if(request.headers.get('sec-fetch-site')==='cross-site'||(request.headers.has('origin')&&request.headers.get('origin')!==env.APP_ORIGIN))bad(403,'origin_denied');
   const action=u.pathname.slice('/api/customer/'.length);if(!['config','request','verify','session','orders','logout','accept-quote','reject-quote','profile','resolve-reference','project-list','project-feedback','documents','document-pdf'].includes(action))bad(404,'not_found');
   if(action==='profile'?!['GET','POST'].includes(request.method):request.method!==(['config','session','orders','project-list','documents','document-pdf'].includes(action)?'GET':'POST'))bad(405,'method_not_allowed');
   if(request.method==='POST'&&(request.headers.get('origin')!==env.APP_ORIGIN||!request.headers.get('content-type')?.startsWith('application/json')))bad(403,'origin_denied');
   const network=request.headers.get('CF-Connecting-IP');if(!network)bad(503,'authentication_unavailable');
   const hash=await networkKey(network,env.RATE_LIMIT_HMAC_SECRET),limit=(label,max,seconds)=>repo.rpc('netbud_rate',{p_key:'customer-auth:'+label,p_max:max,p_seconds:seconds});
   if(!await limit('network:'+hash,60,300)||!await limit('global',5000,86400))bad(429,'rate_limited');
   if(action==='config')return response(200,{enabled:true,turnstileSiteKey:env.TURNSTILE_SITE_KEY,
    orderingEnabled:env.PRODUCTION_GUEST_APPROVED==='true'&&env.PRODUCTION_CUSTOMER_AUTH_VERIFIED==='true'&&env.RECOVERY_VERIFIED==='true'&&env.BUSINESS_CONFIGURATION_VERIFIED==='true',
    paymentsEnabled:env.PRODUCTION_GUEST_APPROVED==='true'&&env.PRODUCTION_CUSTOMER_AUTH_VERIFIED==='true'&&env.RECOVERY_VERIFIED==='true'&&env.BUSINESS_CONFIGURATION_VERIFIED==='true'&&env.STRIPE_LIVE_SCHEMA_VERIFIED==='true'&&env.STRIPE_LIVE_APPROVED==='true'&&env.PAYMENTS_MODE==='live'});
   async function read(){const reader=request.body?.getReader();if(!reader)bad(400,'invalid_input');let size=0;const chunks=[];for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4096){await reader.cancel();bad(413,'request_too_large');}chunks.push(value);}const all=new Uint8Array(size);let at=0;for(const b of chunks){all.set(b,at);at+=b.length;}try{return JSON.parse(new TextDecoder().decode(all));}catch{bad(400,'invalid_input');}}
   if(action==='request'||action==='verify'){
    const v=await read();if(!v||Array.isArray(v)||!validEmail(v.email)||v.mode!==undefined&&!['login','signup'].includes(v.mode)||Object.keys(v).some(k=>!['email','mode',...(action==='request'?['captchaToken','profile']:['code'])].includes(k)))bad(400,'invalid_input');
    const mode=v.mode||'login';let registration;
    if(action==='request'&&mode==='signup'){if(!v.profile||Object.keys(v.profile).some(k=>!['first_name','last_name','phone'].includes(k)))bad(400,'invalid_profile');registration=profile({...v.profile,email:v.email});}
    else if(action==='request'&&v.profile!==undefined)bad(400,'invalid_input');
    const email=v.email.toLowerCase(),emailHash=await networkKey(email,env.RATE_LIMIT_HMAC_SECRET);
    if(action==='request'){
     if(typeof v.captchaToken!=='string'||!v.captchaToken||v.captchaToken.length>2048)bad(403,'bot_verification_required');
     for(const [label,max,seconds] of [['send:'+emailHash,1,60],['email-hour:'+emailHash,5,3600],['send-network:'+hash,10,3600],['send-global',90,86400]])if(!await limit(label,max,seconds))bad(429,'rate_limited');
     const eligible=await repo.rpc('netbud_customer_auth',{p_action:'eligible',p_email:email});
     if(eligible.eligible){const r=await authCall('otp',{email,create_user:mode==='signup',gotrue_meta_security:{captcha_token:v.captchaToken}});if(!r.ok&&!(mode==='login'&&[400,403,404].includes(r.status)))bad(r.status===429?429:503,r.status===429?'rate_limited':'email_delivery_unavailable');}
     const result=await response(202,{requested:true,message:'If eligible, a six-digit code will arrive by email. It expires in five minutes.',retryAfter:60});
     result.headers.append('Set-Cookie',registration?signupCookie(await seal({kind:'signup',profile:registration,until:Date.now()+300000})):signupCookie('',0));return result;
    }
    if(typeof v.code!=='string'||!/^\d{6}$/.test(v.code))bad(400,'invalid_code');
    if(!await limit('verify:'+emailHash,5,300)||!await limit('verify-global',1000,86400))bad(429,'rate_limited');
    if(mode==='signup')registration=await pendingProfile(request,email);
    const r=await authCall('verify',{email,token:v.code,type:'email'});if(!r.ok)bad(r.status===429?429:400,r.status===429?'rate_limited':'invalid_or_expired_code');
    const c=tokens(await r.json());if(c.email!==email)bad(401,'email_verification_required');c.hash=await digest(c.nonce);await rpc('enrol',c);c.changed=true;
    if(registration)await saveProfile(c,registration);
    const result=await response(200,{authenticated:true},c);result.headers.append('Set-Cookie',signupCookie('',0));return result;
   }
   if(action==='logout'){
    const c=await open(request);c.hash=await digest(c.nonce);
    await rpc('logout',c);try{await authCall('logout?scope=local',{},c.access);}catch{/* Database revocation already denies the customer cookie immediately. */}
    const r=await response(200,{signedOut:true});r.headers.set('Set-Cookie',cookie('',0));return r;
   }
   const c=await identity(request);
   if(action==='documents'||action==='document-pdf'){
    if(!env.ASSETS)bad(404,'not_found');
    const id=u.searchParams.get('id');
    if([...u.searchParams.keys()].some(key=>key!=='id')||u.searchParams.getAll('id').length>1||
      (id!==null||action==='document-pdf')&&!uuid(id))bad(400,'invalid_input');
    if(!await limit('documents:'+c.user,24,600))bad(429,'rate_limited');
    const data=await repo.rpc('netbud_customer_document',{p_user:c.user,p_session:c.session,p_hash:c.hash,p_email:c.email,
     p_action:action==='document-pdf'?'download':id?'describe':'list',p_id:id});
    if(action==='documents'){
     if(!id)return response(200,data,c);
     const payment=await repo.rpc('netbud_document_instructions',{p_user:c.user,p_session:c.session,p_hash:c.hash,p_email:c.email,p_id:id});
     return response(200,{...data,payment},c);
    }
    const pdf=await downloadFinancialPdf(data,{origin:env.APP_ORIGIN});
    if(c.changed)pdf.headers.set('Set-Cookie',cookie(await seal(c),Math.max(0,Math.floor((c.until-Date.now())/1000))));
    return pdf;
   }
   if(action==='project-list'||action==='project-feedback'){
    let data={};
    if(action==='project-feedback'){
     data=await read();
     if(!data||Array.isArray(data)||Object.keys(data).length!==3||!uuid(data.id)||!uuid(data.request_id)||
      typeof data.message!=='string'||!data.message.trim()||data.message.length>2000||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(data.message))bad(400,'invalid_input');
    }
    return response(200,await repo.rpc('netbud_customer_project',{p_user:c.user,p_session:c.session,p_hash:c.hash,p_email:c.email,
     p_action:action==='project-list'?'list':'feedback',p_data:data}),c);
   }
   if(action==='resolve-reference'){const input=await read();if(!input||Object.keys(input).length!==1||!/^[0-9]{9}$/.test(input.reference||''))bad(400,'invalid_input');return response(200,await repo.rpc('netbud_customer_reference',{p_user:c.user,p_session:c.session,p_hash:c.hash,p_email:c.email,p_reference:input.reference}),c);}
   if(['accept-quote','reject-quote'].includes(action)){const data=await read();if(Object.keys(data).length!==1||!uuid(data.version_id))bad(400,'invalid_input');return response(200,await rpc(action.replace('-','_'),c,{p_order:data.version_id}),c);}
   if(action==='profile'){
    let value;if(request.method==='POST'){const input=await read();if(!input||Array.isArray(input)||Object.keys(input).some(k=>!['first_name','last_name','phone'].includes(k)))bad(400,'invalid_input');value=profile({...input,email:c.email});}
    return response(200,{profile:await saveProfile(c,value)},c);
   }
   if(action==='session')return response(200,{authenticated:true,email:c.email,expiresAt:c.until,profile:await saveProfile(c)},c);
   const order=u.searchParams.get('order'),page=Number(u.searchParams.get('page')||0);if((order&&!uuid(order))||!Number.isSafeInteger(page)||page<0||page>10000||[...u.searchParams.keys()].some(k=>!['page','order'].includes(k)))bad(400,'invalid_input');
   const result=await rpc('orders',c,{p_order:order||null,p_page:page});if(order&&!result.orders.length)bad(404,'not_found');return response(200,result,c);
  }catch(error){const status=error instanceof ApiError?error.status:503;const r=await response(status,{error:error instanceof ApiError?error.code:'authentication_unavailable',...(error.code==='invalid_profile'&&error.fields?{fields:error.fields}:{})});if(status===401||status===403)r.headers.set('Set-Cookie',cookie('',0));return r;}
 }
 return {handle,identity,async decorate(response,c){if(c.changed)response.headers.set('Set-Cookie',cookie(await seal(c),Math.max(0,Math.floor((c.until-Date.now())/1000))));return response;}};
}
