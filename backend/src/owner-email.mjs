// Email sign-in is AAL1 only. This cookie is never accepted by admin/payment authentication.
import {networkKey} from './core.mjs';
import {supabaseRepository} from './repository.mjs';
import {decodeJwt} from 'jose';
const owner='bilal@netbud.com.au', ownerId='b091c6e7-10e8-457f-8a1c-176158215fa3';
const cookie='__Host-netbud-owner-email', age=900;
export const emailLoginReady=env=>env.PRODUCTION_EMAIL_LOGIN_APPROVED==='true';
const encode=b=>btoa(String.fromCharCode(...b)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const decode=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
async function key(env){return crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',new TextEncoder().encode('netbud-owner-email-v1:'+env.RATE_LIMIT_HMAC_SECRET)),{name:'AES-GCM'},false,['encrypt','decrypt']);}
async function seal(env,value){const iv=crypto.getRandomValues(new Uint8Array(12));return encode(iv)+'.'+encode(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(env),new TextEncoder().encode(JSON.stringify(value)))));}
async function unseal(env,request){try{const value=request.headers.get('cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith(cookie+'='))?.slice(cookie.length+1);if(!value||value.length>16000)return null;const [iv,data,...extra]=value.split('.');if(extra.length)return null;const v=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(iv)},await key(env),decode(data))));return v.exp>Date.now()&&v.id===ownerId&&typeof v.token==='string'?v:null;}catch{return null;}}
const cookieHeader=(value,seconds=age)=>`${cookie}=${value}; Path=/; Max-Age=${seconds}; Secure; HttpOnly; SameSite=Strict`;
export async function ownerEmailApi(request,env,{repo,fetcher=fetch}={}){
 const reply=(status,body,headers={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...headers}});
 const path=new URL(request.url).pathname, action=path.slice('/api/owner-email/'.length);
 if(!['request','verify','session','logout'].includes(action))return reply(404,{error:'not_found'});
 if(request.method!==(action==='session'?'GET':'POST'))return reply(405,{error:'method_not_allowed'});
 if(request.method==='POST'&&(request.headers.get('origin')!==env.APP_ORIGIN||!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||'')||!['same-origin',null].includes(request.headers.get('sec-fetch-site'))))return reply(403,{error:'request_not_allowed'});
 if(!emailLoginReady(env))return reply(503,{error:'email_delivery_not_configured'});
 try{
  const network=request.headers.get('CF-Connecting-IP');if(!network)return reply(503,{error:'authentication_unavailable'});
  repo ||=supabaseRepository(env);
  const limit=async(s,max,seconds)=>repo.rpc('netbud_rate',{p_key:'owner-email:'+s,p_max:max,p_seconds:seconds});
  const networkId=await networkKey(network,env.RATE_LIMIT_HMAC_SECRET);
  if(!await limit('network:'+networkId,30,300))return reply(429,{error:'too_many_attempts'});
  const call=(p,body,token)=>fetcher(env.SUPABASE_URL+'/auth/v1/'+p,{method:body?'POST':'GET',headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(8000)});
  if(action==='logout'){
   const session=await unseal(env,request);
   if(session){const r=await call('logout?scope=local',{},session.token);if(!r.ok&&r.status!==401)return reply(503,{error:'sign_out_unavailable'});}
   return reply(200,{signedOut:true},{'Set-Cookie':cookieHeader('',0)});
  }
  if(action==='session'){
   const session=await unseal(env,request);if(!session)return reply(401,{error:'authentication_required'},{'Set-Cookie':cookieHeader('',0)});
   if(!await repo.rpc('netbud_staff_session_live',{p_actor:ownerId,p_session:session.sessionId}))return reply(401,{error:'authentication_required'},{'Set-Cookie':cookieHeader('',0)});
   const r=await call('user',null,session.token);if(!r.ok)return reply(r.status>=500?503:401,{error:'authentication_required'},{'Set-Cookie':cookieHeader('',0)});
   if((await r.json()).id!==ownerId)return reply(401,{error:'authentication_required'},{'Set-Cookie':cookieHeader('',0)});
   return reply(200,{verified:true,assurance:'aal1',sensitiveActionsAvailable:false,expiresAt:session.exp});
  }
  if(Number(request.headers.get('content-length'))>1024)return reply(400,{error:'invalid_input'});
  // Bound streamed bodies as well as Content-Length; never log submitted codes or provider bodies.
  const reader=request.body?.getReader();let raw='',size=0;
  if(!reader)return reply(400,{error:'invalid_input'});
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>1024){await reader.cancel();return reply(400,{error:'invalid_input'});}raw+=new TextDecoder().decode(value);}
  let data;try{data=JSON.parse(raw);}catch{return reply(400,{error:'invalid_input'});}
  if(!data||Array.isArray(data)||typeof data.email!=='string'||Object.keys(data).some(k=>!['email',...(action==='verify'?['code']:['captchaToken'])].includes(k)))return reply(400,{error:'invalid_input'});
  // Fixed recipient and existing UUID: email matching never provisions a role or a new account.
  if(data.email.trim().toLowerCase()!==owner)return reply(400,{error:'owner_email_required'});
  const emailId=await networkKey(owner,env.RATE_LIMIT_HMAC_SECRET);
  if(action==='request'){
   for(const [s,max,seconds] of [['send:'+emailId,1,60],['send-hour:'+emailId,5,3600],['send-network:'+networkId,5,3600],['send-global',100,86400]])if(!await limit(s,max,seconds))return reply(429,{error:'too_many_attempts'});
   if(env.CUSTOMER_AUTH_CAPTCHA_VERIFIED==='true'&&(typeof data.captchaToken!=='string'||!data.captchaToken||data.captchaToken.length>2048))return reply(403,{error:'bot_verification_required'});
   const r=await call('otp',{email:owner,create_user:false,...(env.CUSTOMER_AUTH_CAPTCHA_VERIFIED==='true'?{gotrue_meta_security:{captcha_token:data.captchaToken}}:{})});
   if(!r.ok)return reply(r.status===429?429:503,{error:r.status===429?'too_many_attempts':'email_delivery_unavailable'});
   return reply(200,{requested:true,retryAfter:60});
  }
  if(typeof data.code!=='string'||!/^\d{6}$/.test(data.code))return reply(400,{error:'six_digit_code_required'});
  if(!await limit('verify:'+emailId,5,300)||!await limit('verify-global',500,86400))return reply(429,{error:'too_many_attempts'});
  const r=await call('verify',{email:owner,token:data.code,type:'email'});
  if(!r.ok)return reply(r.status===429?429:400,{error:r.status===429?'too_many_attempts':'code_invalid_or_expired'});
  const v=await r.json();if(v.user?.id!==ownerId||!v.user.email_confirmed_at||typeof v.access_token!=='string'||v.access_token.length>12000||!Number.isFinite(v.expires_in)||v.expires_in<=0)return reply(401,{error:'authentication_required'});
  // Only decode tokens received directly from this project's successful HTTPS verification response.
  // Cookies are authenticated encryption; never decode a browser-supplied bearer token here.
  const claims=decodeJwt(v.access_token);if(claims.sub!==ownerId||claims.iss!==env.SUPABASE_URL+'/auth/v1'||claims.role!=='authenticated'||!Number.isFinite(claims.exp)||claims.exp*1000<=Date.now()||!/^[-a-f0-9]{36}$/.test(claims.session_id||''))return reply(401,{error:'authentication_required'});
  const exp=Date.now()+Math.min(age,v.expires_in)*1000;
  return reply(200,{verified:true,assurance:'aal1',sensitiveActionsAvailable:false,expiresAt:exp},{'Set-Cookie':cookieHeader(await seal(env,{id:ownerId,token:v.access_token,sessionId:claims.session_id,exp}),Math.min(age,v.expires_in))});
 }catch{return reply(503,{error:'authentication_unavailable'});}
}
