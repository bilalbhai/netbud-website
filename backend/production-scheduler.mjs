import {runOperations} from './src/integration.mjs';
import {ResendSender} from './src/launch-email.mjs';
import {PRODUCTION_PROJECT} from './src/environment.mjs';
// Database outages cannot use the database outbox. Send a fixed, non-sensitive
// owner alert with one provider idempotency key per hour, never a customer email.
export async function notifyOperationsFailure(env,{fetcher=fetch,now=Date.now()}={}){
 if(env.ENVIRONMENT!=='production'||env.SUPABASE_PROJECT_REF!==PRODUCTION_PROJECT||env.APP_ORIGIN!=='https://www.netbud.com.au'||!['PRODUCTION_OPERATIONS_APPROVED','PRODUCTION_NOTIFICATIONS_APPROVED','SCHEDULER_APPROVED','TRANSACTIONAL_EMAIL_ENABLED','EMAIL_DOMAIN_VERIFIED','EMAIL_OWNER_APPROVED'].every(k=>env[k]==='true'))return {outcome:'disabled'};
 const sender=new ResendSender({enabled:true,domainVerified:true,ownerApproved:true,apiKey:env.RESEND_API_KEY,allowedRecipients:['sales@netbud.com.au'],fetcher});
 return sender.send({to:'sales@netbud.com.au',subject:'NetBud | Background processing needs attention',text:'NetBud background processing encountered an error. Order notifications or maintenance may be delayed. Review the private Cloudflare operations logs and the owner dashboard at https://www.netbud.com.au/admin/. This alert does not confirm any payment or change customer records.'},'netbud-operations-alert:'+new Date(now).toISOString().slice(0,13));
}
// Cron only: no public HTTP, dispatch or maintenance endpoint is exported.
export default {
 async scheduled(_event,env){
  if(env.ENVIRONMENT!=='production')throw Error('NetBud production environment required');
  try{const result=await runOperations(env);console.log(JSON.stringify({job:'netbud-production-operations',disabled:!!result.disabled,attempts:result.attempts??0}));}
  catch{let outcome='failed';try{outcome=(await notifyOperationsFailure(env)).outcome;}catch{}console.error(JSON.stringify({job:'netbud-production-operations',failed:true,ownerAlert:outcome}));throw Error('NetBud production operations failed');}
 }
};
