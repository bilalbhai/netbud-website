import {createIntegration,runOperations} from './src/integration.mjs';
import {annotateStagingDiagnostic} from './src/staging-diagnostics.mjs';
import {runtime} from './src/environment.mjs';
import {productionSetup,productionIdentity,setupApi} from './src/production-setup.mjs';
import {customerEnabled,createCustomerAuth} from './src/customer-auth.mjs';
import {createLiveStripe} from './src/stripe-live.mjs';
import {createPreview} from './src/preview.mjs';
import {createStaffSession} from './src/staff-session.mjs';
const blocked=/^\/(backend|docs|scripts|test|tests|node_modules|private-backups|_worker|\.git|\.env|\.cache|tmp|output)(\/|\.|$)/i;
const app=/^\/(checkout|track|admin|payment|account|homepage-preview)(\/|$)/;
async function notifyAfter(request,response,env,ctx){
 const path=new URL(request.url).pathname;
 if(ctx?.waitUntil&&env.ENVIRONMENT==='production'&&env.SCHEDULER_APPROVED==='true'&&env.TRANSACTIONAL_EMAIL_ENABLED==='true'&&request.method==='POST'&&response.ok&&['/api/stripe/events','/api/ordering/orders'].includes(path)){
  const data=await response.clone().json().catch(()=>null);
  if(data&&!data.duplicate&&!data.ignored)ctx.waitUntil(runOperations(env).catch(()=>{throw Error('NetBud background notifications failed');}));
 }
 return response;
}
export default {
 async fetch(request,env,ctx){
  const u=new URL(request.url);if(blocked.test(u.pathname)||u.pathname.includes('\\'))return new Response(null,{status:404});
  try{
   if(u.pathname==='/api/staff-session')return createStaffSession({env})(request,request.headers.get('CF-Connecting-IP'));
   if(u.pathname.startsWith('/api/homepage-preview/'))return createPreview({env})(request,request.headers.get('CF-Connecting-IP'));
   if(u.pathname==='/api/stripe/events'&&env.ENVIRONMENT==='production'&&env.STRIPE_WEBHOOK_APPROVED==='true'&&productionIdentity(env,request))return notifyAfter(request,await createLiveStripe({env})(request,request.headers.get('CF-Connecting-IP')),env,ctx);
   if(u.pathname.startsWith('/api/customer/'))return productionIdentity(env,request)?createCustomerAuth({env}).handle(request):Response.json({error:'customer_login_unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});
   if(/^\/track(?:\/|$)/.test(u.pathname)&&customerEnabled(env)&&productionIdentity(env,request))return new Response(null,{status:308,headers:{Location:'/account/','Cache-Control':'no-store'}});
   if(u.pathname==='/api/production/readiness'||((u.pathname==='/api/config'&&!runtime(env)||u.pathname.startsWith('/api/owner-email/'))&&productionSetup(env,request)))return setupApi(request,env);
   if(u.pathname.startsWith('/api/'))return notifyAfter(request,await annotateStagingDiagnostic(request,env,
    await createIntegration(env)(request,request.headers.get('CF-Connecting-IP'))),env,ctx);
   const deployment=runtime(env);
   const appEnabled=env.ENVIRONMENT==='staging'?env.STAGING_ADMIN_APPROVED==='true':Boolean(deployment&&(u.origin===deployment.origin.origin)&&(/^\/admin(?:\/|$)/.test(u.pathname)?deployment.admin:deployment.guests));
   const setupAsset=['/admin/setup','/admin/setup/','/admin/setup/index.html','/admin/setup/setup.js','/admin/setup/login.css','/admin/staff-auth.js','/admin/admin.css'].includes(u.pathname)&&productionSetup(env,request);
   const customerAsset=u.pathname.startsWith('/account/')&&customerEnabled(env)&&productionIdentity(env,request);
   if(app.test(u.pathname)&&!appEnabled&&!setupAsset&&!customerAsset)return new Response(null,{status:404});
   const response=await env.ASSETS.fetch(request);
   if(!app.test(u.pathname))return response;
   const r=new Response(response.body,response);r.headers.set('Cache-Control','no-store');r.headers.set('X-Robots-Tag','noindex, nofollow');r.headers.set('Referrer-Policy','no-referrer');r.headers.set('X-Content-Type-Options','nosniff');
   const analytics=/^\/checkout\//.test(u.pathname)?' https://www.googletagmanager.com https://www.google-analytics.com https://*.google-analytics.com https://analytics.google.com':'';
   r.headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self' https://challenges.cloudflare.com"+analytics+"; connect-src 'self' https://*.supabase.co https://challenges.cloudflare.com"+analytics+"; frame-src https://challenges.cloudflare.com; img-src 'self'"+(/^\/admin(?:\/|$)/.test(u.pathname)?" data:":"")+analytics+"; style-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");return r;
  }catch{return annotateStagingDiagnostic(request,env,Response.json({error:'backend_unavailable'},{status:503,headers:{'Cache-Control':'no-store'}}));}
 },
 async scheduled(event,env,ctx){ctx.waitUntil(runOperations(env));}
};


