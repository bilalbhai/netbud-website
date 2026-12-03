import test from 'node:test';
import assert from 'node:assert/strict';
import {createIntegration,runOperations} from '../src/integration.mjs';
const origin='https://netbud-staging.pages.dev';
const env={ENVIRONMENT:'staging',APP_ORIGIN:origin,STAGING_ADMIN_APPROVED:'true',SUPABASE_URL:'https://synthetic.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_synthetic',SUPABASE_SERVICE_ROLE_KEY:'synthetic-only',RATE_LIMIT_HMAC_SECRET:'r'.repeat(64)};
test('integration repository uses explicit transport and retains authenticated admin denial',async()=>{
 const calls=[];const handler=createIntegration(env,{fetcher:async(url,init)=>{calls.push(url);assert.equal(init.method,'POST');assert.ok(url.startsWith('https://synthetic.supabase.co/rest/v1/rpc/'));return Response.json(true);}});
 const response=await handler(new Request(origin+'/api/admin/overview'),'synthetic-network');
 assert.equal(response.status,401);assert.equal((await response.json()).error,'authentication_required');assert.equal(calls.length,2);
});
test('maintenance uses explicit repository transport, while email remains disabled',async()=>{
 const calls=[];const result=await runOperations({...env,SCHEDULER_APPROVED:'true'},{fetcher:async(url,init)=>{calls.push(url);assert.equal(init.method,'POST');assert.ok(url.endsWith('/netbud_maintenance'));return Response.json({cleaned:0});}});
 assert.deepEqual(result,{maintenance:{cleaned:0},email:'disabled'});assert.equal(calls.length,1);
});
test('production and apex staging misconfiguration remain closed before any transport',async()=>{
 for(const change of [{ENVIRONMENT:'production'},{APP_ORIGIN:'https://netbud.com.au'},{APP_ORIGIN:'https://www.netbud.com.au'},{STAGING_ADMIN_APPROVED:'false'}]){
  let calls=0;const handler=createIntegration({...env,...change},{fetcher:async()=>{calls++;throw Error('No transport permitted');}});
  assert.equal((await handler(new Request(origin+'/api/admin/overview'),'synthetic-network')).status,503);assert.equal(calls,0);
 }
});
