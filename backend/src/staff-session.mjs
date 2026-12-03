import {supabaseAuth} from './auth.mjs';
import {supabaseRepository} from './repository.mjs';
import {networkKey,fail,keys,digest} from './core.mjs';
const COOKIE='__Host-netbud-staff',AGE=30*86400;
const encode=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const decode=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
// Session credentials are encrypted server-side and held only in an HttpOnly cookie.
export function createStaffSession({env,repo=supabaseRepository(env),fetcher=fetch,authenticate=supabaseAuth(env,fetcher)}){
 const key=async()=>crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',new TextEncoder().encode('netbud-staff-session:'+env.APP_ORIGIN+':'+env.RATE_LIMIT_HMAC_SECRET)),'AES-GCM',false,['encrypt','decrypt']);
 const cookie=(v,age)=>`${COOKIE}=${v}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Strict`;
 async function seal(v){const iv=crypto.getRandomValues(new Uint8Array(12));return encode(iv)+'.'+encode(await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(),new TextEncoder().encode(JSON.stringify(v))));}
 async function open(request){try{const raw=request.headers.get('cookie')?.split(';').map(v=>v.trim()).find(v=>v.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);if(!raw||raw.length>3800)throw Error();const parts=raw.split('.');if(parts.length!==2)throw Error();const v=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(parts[0])},await key(),decode(parts[1]))));if(v.until<=Date.now()||typeof v.access!=='string'||typeof v.refresh!=='string')throw Error();return v;}catch{fail(401,'authentication_required');}}
 async function verify(request,access,invitation){
  const headers=new Headers(request.headers);headers.set('Authorization','Bearer '+access);
  const identity=await authenticate(new Request(request.url,{headers}));
  if(!identity.sessionId)fail(401,'authentication_required');
  if(invitation){
   if(identity.aal!=='aal2'||!Number.isFinite(identity.mfaAt)||Math.abs(Date.now()/1000-identity.mfaAt)>600)fail(403,'fresh_mfa_required');
   if(!await repo.rpc('netbud_accept_staff_invitation',{p_actor:identity.id,p_session:identity.sessionId,p_digest:await digest(invitation)}))fail(403,'access_denied');
  }
  if(!await repo.rpc('netbud_staff_session_live',{p_actor:identity.id,p_session:identity.sessionId}))fail(401,'authentication_required');
  await repo.rpc('netbud_staff',{p_actor:identity.id});return identity;
 }
 return async(request,network)=>{
  const headers={'Cache-Control':'no-store','Pragma':'no-cache','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer'};
  try{
   if(!(['production','staging'].includes(env.ENVIRONMENT))||(env.ENVIRONMENT==='production'?env.PRODUCTION_ADMIN_APPROVED:env.STAGING_ADMIN_APPROVED)!=='true')fail(404,'not_found');
   if(new URL(request.url).origin!==env.APP_ORIGIN||request.headers.get('sec-fetch-site')==='cross-site'||request.method!=='GET'&&request.headers.get('origin')!==env.APP_ORIGIN)fail(403,'origin_denied');
   if(!network||!await repo.rpc('netbud_rate',{p_key:'staff-session:'+await networkKey(network,env.RATE_LIMIT_HMAC_SECRET),p_max:60,p_seconds:300}))fail(429,'rate_limited');
   let v;
   if(request.method==='POST'){
    if(!request.headers.get('content-type')?.startsWith('application/json'))fail(415,'json_required');
    const reader=request.body?.getReader();if(!reader)fail(400,'invalid_input');let size=0,raw='';const decoder=new TextDecoder();
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>6000){await reader.cancel();fail(413,'request_too_large');}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();
    let b;try{b=JSON.parse(raw);}catch{fail(400,'invalid_input');}keys(b,['access_token','refresh_token','expires_in','remember','invitation']);
    if(typeof b.access_token!=='string'||typeof b.refresh_token!=='string'||!b.refresh_token||b.refresh_token.length>2000||typeof b.remember!=='boolean'||!Number.isFinite(b.expires_in)||b.expires_in<=0)fail(400,'invalid_input');
    if(b.invitation!==undefined&&(env.ENVIRONMENT!=='production'||typeof b.invitation!=='string'||!(/^[0-9a-f]{64}$/).test(b.invitation)))fail(400,'invalid_input');
    const identity=await verify(request,b.access_token,b.invitation);v={access:b.access_token,refresh:b.refresh_token,exp:Date.now()+Math.min(b.expires_in,3600)*1000,until:Date.now()+(b.remember?AGE:8*3600)*1000,user:identity.id,session:identity.sessionId};
   }else if(request.method==='GET'){
    v=await open(request);
    if(v.exp<=Date.now()+60000){const r=await fetcher(env.SUPABASE_URL+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:v.refresh}),signal:AbortSignal.timeout(10000)});if(!r.ok)fail(r.status>=500?503:401,'authentication_required');const b=await r.json();if(typeof b.access_token!=='string'||typeof b.refresh_token!=='string'||!Number.isFinite(b.expires_in))fail(401,'authentication_required');v={...v,access:b.access_token,refresh:b.refresh_token,exp:Date.now()+b.expires_in*1000};}
    const identity=await verify(request,v.access);if(identity.id!==v.user||identity.sessionId!==v.session)fail(401,'authentication_required');
   }else if(request.method==='DELETE'){
    headers['Set-Cookie']=cookie('',0);
    v=await open(request);const r=await fetcher(env.SUPABASE_URL+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,Authorization:'Bearer '+v.access},signal:AbortSignal.timeout(10000)});if(!r.ok&&r.status!==401)fail(503,'logout_unavailable');headers['Set-Cookie']=cookie('',0);return Response.json({signed_out:true},{headers});
   }else fail(405,'method_not_allowed');
   const sealed=await seal(v);if(sealed.length>3800)fail(503,'session_unavailable');headers['Set-Cookie']=cookie(sealed,Math.max(0,Math.floor((v.until-Date.now())/1000)));
   return Response.json({authenticated:true,access_token:v.access,expires_in:Math.max(1,Math.floor((v.exp-Date.now())/1000))},{headers});
  }catch(error){if(error.status===401)headers['Set-Cookie']=cookie('',0);return Response.json({error:error.code||'session_unavailable'},{status:error.status||503,headers});}
 };
}
