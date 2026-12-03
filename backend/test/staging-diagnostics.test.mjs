import {test,before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {prepareCloudflare} from '../prepare-cloudflare.mjs';
import {describeFlag} from '../src/flag-shape.mjs';

const origin='https://netbud-staging.pages.dev';
const env={ENVIRONMENT:'staging',APP_ORIGIN:origin,STAGING_ADMIN_APPROVED:'true',STAGING_GUEST_APPROVED:'false',
 SUPABASE_URL:'https://synthetic.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_synthetic',
 SUPABASE_SERVICE_ROLE_KEY:'PRIVATE_SERVICE_SENTINEL',REVOLUT_MERCHANT_API_BASE_URL:'https://sandbox-merchant.revolut.com/',
 REVOLUT_MERCHANT_API_KEY:'PRIVATE_MERCHANT_SENTINEL',REVOLUT_WEBHOOK_SECRET:'PRIVATE_WEBHOOK_SENTINEL',
 RATE_LIMIT_HMAC_SECRET:'r'.repeat(64),REVOLUT_SANDBOX_APPROVED:'true',REVOLUT_WEBHOOK_APPROVED:'true'};
let diagnostic,normal,buildId;
before(async()=>{
 for(const mode of [false,true]){
  const artifact=await prepareCloudflare('netbud-staging',origin,{diagnostics:mode});
  const source=await readFile(artifact.publicDirectory+'/_worker.js');
  const worker=(await import('data:text/javascript;base64,'+source.toString('base64'))).default;
  if(mode){diagnostic=worker;buildId=artifact.diagnosticBuildId;assert.match(buildId,/^netbud-staging-diag-[0-9a-f-]{36}$/);}
  else{normal=worker;assert.equal(artifact.diagnosticBuildId,null);}
 }
});

test('diagnostics are compile-time opt-in, host-restricted, and report only the three comparisons/types',async()=>{
 const request=new Request(origin+'/api/staging/config');
 const vanilla=await normal.fetch(request,env);assert.equal(vanilla.headers.has('X-NetBud-Worker-Build'),false);
 assert.equal((await vanilla.json()).diagnostics,undefined);
 for(const changes of [{},{REVOLUT_SANDBOX_APPROVED:'PRIVATE_BAD_VALUE'},
  {REVOLUT_SANDBOX_APPROVED:true,REVOLUT_WEBHOOK_APPROVED:undefined},
  {ENVIRONMENT:'PRIVATE_ENV_SENTINEL'},{ENVIRONMENT:null},{REVOLUT_WEBHOOK_APPROVED:{secret:'PRIVATE_OBJECT_SENTINEL'}}]){
  const values={...env,...changes};
  const expected=await normal.fetch(new Request(request),values);
  const response=await diagnostic.fetch(new Request(request),values);
  assert.equal(response.status,expected.status);assert.equal(response.headers.get('X-NetBud-Worker-Build'),buildId);
  assert.equal(response.headers.get('Cache-Control'),'no-store');
  const data=await response.json();
  assert.deepEqual(data.diagnostics,{build:buildId,
   environmentMatchesStaging:values.ENVIRONMENT==='staging',environmentType:typeof values.ENVIRONMENT,
   sandboxFlagMatchesTrue:values.REVOLUT_SANDBOX_APPROVED==='true',sandboxFlagType:typeof values.REVOLUT_SANDBOX_APPROVED,
   sandboxFlagShape:describeFlag(values.REVOLUT_SANDBOX_APPROVED),
   webhookFlagMatchesTrue:values.REVOLUT_WEBHOOK_APPROVED==='true',webhookFlagType:typeof values.REVOLUT_WEBHOOK_APPROVED});
  delete data.diagnostics;assert.deepEqual(data,await expected.json());
  const serialized=JSON.stringify(data)+JSON.stringify([...response.headers]);
  assert.equal(serialized.includes('PRIVATE_'),false);
 }
 const noEnumeration=new Proxy(env,{ownKeys(){throw Error('Environment enumeration is forbidden');}});
 const privateCheck=await diagnostic.fetch(new Request(request),noEnumeration);
 assert.equal(privateCheck.status,200);
 assert.equal(JSON.stringify(await privateCheck.json()).includes('PRIVATE_'),false);
});

test('retired webhook remains closed and diagnostic marker never enables legacy payments',async()=>{
 for(const changes of [{},{REVOLUT_SANDBOX_APPROVED:'false'},{REVOLUT_SANDBOX_APPROVED:'true '}]){
  const response=await diagnostic.fetch(new Request(origin+'/api/revolut/events'),{...env,...changes});
  assert.equal(response.status,410);assert.equal((await response.json()).error,'payment_provider_retired');
  assert.equal(response.headers.get('X-NetBud-Worker-Build'),buildId);
  assert.equal(response.headers.get('X-NetBud-Webhook-Diagnostic'),'worker-entry');
 }
 for(const changes of [{ENVIRONMENT:'production'},{STAGING_ADMIN_APPROVED:'false'}]){
  const response=await diagnostic.fetch(new Request(origin+'/api/revolut/events'),{...env,...changes});assert.equal(response.status,503);
 }
});
test('diagnostic build cannot report outside NetBud staging or on static pages',async()=>{
 for(const url of ['https://netbud.com.au/api/staging/config','https://www.netbud.com.au/api/revolut/events',
  'https://other-project.pages.dev/api/staging/config','http://netbud-staging.pages.dev/api/staging/config',
  'https://netbud-staging.pages.dev:8443/api/staging/config']){
  const response=await diagnostic.fetch(new Request(url),env);
  assert.equal(response.headers.has('X-NetBud-Worker-Build'),false);
  assert.equal(response.headers.has('X-NetBud-Webhook-Diagnostic'),false);
  assert.equal((await response.text()).includes('diagnostics'),false);
 }
 const response=await diagnostic.fetch(new Request(origin+'/admin/'),{...env,ASSETS:{fetch:async()=>new Response('synthetic asset')}});
 assert.equal(response.status,200);assert.equal(response.headers.has('X-NetBud-Worker-Build'),false);
 await assert.rejects(prepareCloudflare('other-project','https://other-project.pages.dev',{diagnostics:true}),/restricted/);
});
