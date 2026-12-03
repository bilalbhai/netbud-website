import {supabaseRepository} from './repository.mjs';
import {networkKey} from './core.mjs';
import {PRODUCTION_PROJECT} from './environment.mjs';
import {emailLoginReady,ownerEmailApi} from './owner-email.mjs';
export function productionIdentity(env,request){
 return env.ENVIRONMENT==='production'
 &&env.SUPABASE_PROJECT_REF===PRODUCTION_PROJECT&&env.SUPABASE_URL===`https://${PRODUCTION_PROJECT}.supabase.co`
 &&['https://netbud-production.pages.dev','https://netbud.com.au','https://www.netbud.com.au'].includes(env.APP_ORIGIN)
 &&new URL(request.url).origin===env.APP_ORIGIN
 &&/^sb_publishable_[A-Za-z0-9_-]+$/.test(env.SUPABASE_PUBLISHABLE_KEY||'')
 &&Boolean(env.SUPABASE_SERVICE_ROLE_KEY)&&typeof env.RATE_LIMIT_HMAC_SECRET==='string'&&env.RATE_LIMIT_HMAC_SECRET.length>=32;
}
export function productionSetup(env,request){return env.PRODUCTION_AUTH_SETUP_APPROVED==='true'&&productionIdentity(env,request);}
export async function setupApi(request,env,{repo,fetcher}={}){
 const reply=(status,body)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 if(!productionSetup(env,request))return reply(404,{error:'not_found'});
 if(new URL(request.url).pathname==='/api/owner-email/config'){
  if(request.method!=='GET')return reply(405,{error:'method_not_allowed'});
  return reply(200,{supabaseUrl:env.SUPABASE_URL,publishableKey:env.SUPABASE_PUBLISHABLE_KEY,emailLoginEnabled:emailLoginReady(env),turnstileSiteKey:env.CUSTOMER_AUTH_CAPTCHA_VERIFIED==='true'?env.TURNSTILE_SITE_KEY:null});
 }
 if(new URL(request.url).pathname.startsWith('/api/owner-email/'))return ownerEmailApi(request,env,{repo,fetcher});
 if(request.method!=='GET')return reply(405,{error:'method_not_allowed'});
 if(new URL(request.url).pathname==='/api/config')return reply(200,{supabaseUrl:env.SUPABASE_URL,publishableKey:env.SUPABASE_PUBLISHABLE_KEY,emailLoginEnabled:emailLoginReady(env),turnstileSiteKey:env.CUSTOMER_AUTH_CAPTCHA_VERIFIED==='true'?env.TURNSTILE_SITE_KEY:null});
 try{
  repo ||=supabaseRepository(env);
  const network=request.headers.get('CF-Connecting-IP');if(!network)return reply(503,{ready:false});
  if(!await repo.rpc('netbud_rate',{p_key:'production-readiness:'+await networkKey(network,env.RATE_LIMIT_HMAC_SECRET),p_max:10,p_seconds:60}))return reply(429,{ready:false});
  if(!await repo.rpc('netbud_rate',{p_key:'production-readiness:global',p_max:1000,p_seconds:86400}))return reply(429,{ready:false});
  const catalogue=await repo.rpc('netbud_catalogue');if(!Array.isArray(catalogue))throw Error('Invalid health result');
  return reply(200,{ready:true,scope:'production-auth-setup',version:'production-setup-20261201'});
 }catch{return reply(503,{ready:false});}
}
