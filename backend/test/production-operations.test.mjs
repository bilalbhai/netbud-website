import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {runtime,operationsRuntime,PRODUCTION_PROJECT} from '../src/environment.mjs';import {runOperations} from '../src/integration.mjs';import scheduler from '../production-scheduler.mjs';
import {notifyOperationsFailure} from '../production-scheduler.mjs';
const env={ENVIRONMENT:'production',APP_ORIGIN:'https://netbud-production.pages.dev',SUPABASE_PROJECT_REF:PRODUCTION_PROJECT,SUPABASE_URL:`https://${PRODUCTION_PROJECT}.supabase.co`,SUPABASE_SERVICE_ROLE_KEY:'synthetic-server-only',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_synthetic',RATE_LIMIT_HMAC_SECRET:'x'.repeat(64),PRODUCTION_DATABASE_VERIFIED:'true',PRODUCTION_OPERATIONS_APPROVED:'true',PRODUCTION_ADMIN_APPROVED:'false',PRODUCTION_GUEST_APPROVED:'false',SCHEDULER_APPROVED:'true'};
test('controlled production operations do not activate customer or staff routes and remain exact-project gated',()=>{
 assert.equal(runtime(env),null);assert.equal(operationsRuntime(env).controlledMail,true);
 for(const change of [{PRODUCTION_OPERATIONS_APPROVED:'false'},{SUPABASE_PROJECT_REF:'pzorzppbxgqespexuers'},{SUPABASE_URL:'https://pzorzppbxgqespexuers.supabase.co'},{APP_ORIGIN:'https://unapproved.example'},{SUPABASE_SERVICE_ROLE_KEY:''}])assert.equal(operationsRuntime({...env,...change}),null);
 assert.equal(scheduler.fetch,undefined);
});
test('operational failure alerts are fixed owner-only messages with hourly duplicate-send protection and no customer data',async()=>{
 const keys=[],mails=[];const approved={...env,APP_ORIGIN:'https://www.netbud.com.au',PRODUCTION_NOTIFICATIONS_APPROVED:'true',TRANSACTIONAL_EMAIL_ENABLED:'true',EMAIL_DOMAIN_VERIFIED:'true',EMAIL_OWNER_APPROVED:'true',RESEND_API_KEY:'synthetic'};
 const fetcher=async(url,options)=>{assert.equal(url,'https://api.resend.com/emails');keys.push(options.headers['Idempotency-Key']);mails.push(JSON.parse(options.body));return Response.json({id:'20000000-0000-4000-8000-000000000001'});};
 await notifyOperationsFailure(approved,{fetcher,now:Date.parse('2026-12-03T10:01:00Z')});await notifyOperationsFailure(approved,{fetcher,now:Date.parse('2026-12-03T10:04:00Z')});assert.equal(keys[0],keys[1]);assert.deepEqual(mails[0],mails[1]);assert.deepEqual(mails[0].to,['sales@netbud.com.au']);assert.ok(!mails[0].text.includes('customer@example'));
 for(const changes of [{ENVIRONMENT:'staging'},{PRODUCTION_NOTIFICATIONS_APPROVED:'false'},{SUPABASE_PROJECT_REF:'pzorzppbxgqespexuers'}])assert.equal((await notifyOperationsFailure({...approved,...changes},{fetcher:()=>{throw Error('must not send');}})).outcome,'disabled');
});
test('unapproved scheduler and disabled mail cannot call an external provider; deployed worker has no public route',async()=>{
 const calls=[];const repo={rpc:async(name)=>{calls.push(name);return{};}};
 assert.deepEqual(await runOperations({...env,SCHEDULER_APPROVED:'false'},{repo}),{disabled:true});assert.equal(calls.length,0);
 const result=await runOperations(env,{repo,fetcher:async()=>{throw Error('No provider request permitted');}});assert.equal(result.email,'disabled');assert.deepEqual(calls,['netbud_maintenance']);
 const configuration=JSON.parse(await readFile(new URL('../wrangler.scheduler.production.jsonc',import.meta.url),'utf8'));assert.equal(configuration.workers_dev,false);assert.equal(configuration.preview_urls,false);assert.equal(configuration.vars.APP_ORIGIN,'https://www.netbud.com.au');assert.equal(configuration.routes,undefined);
});
test('prelaunch notifications send only to explicit owned recipients and never infer delivery from acceptance',async()=>{
 let claimed=false,requests=0,finish;
 const repo={rpc:async(name,args)=>{if(name==='netbud_maintenance')return{};if(name==='netbud_launch_claim'){if(claimed)return null;claimed=true;return{id:'10000000-0000-4000-8000-000000000001',lease_token:'synthetic-lease',message_type:'owner_order_received',recipient:'owner@example.invalid'};}if(name==='netbud_launch_context')return{reference:'NB-SYNTHETIC',production:true};if(name==='netbud_launch_finish'){finish=args;return true;}throw Error('unexpected RPC');}};
 const result=await runOperations({...env,TRANSACTIONAL_EMAIL_ENABLED:'true',EMAIL_DOMAIN_VERIFIED:'true',EMAIL_OWNER_APPROVED:'true',EMAIL_ALLOWED_RECIPIENTS:'owner@example.invalid',RESEND_API_KEY:'synthetic-not-real'},{repo,fetcher:async(url,options)=>{requests++;assert.equal(url,'https://api.resend.com/emails');const mail=JSON.parse(options.body);assert.deepEqual(mail.to,['owner@example.invalid']);assert.ok(mail.text.includes(env.APP_ORIGIN+'/admin/'));return Response.json({id:'20000000-0000-4000-8000-000000000001'});}});
 assert.equal(result.attempts,1);assert.equal(requests,1);assert.equal(finish.p_outcome,'accepted');assert.equal(finish.delivered_at,undefined);
});
