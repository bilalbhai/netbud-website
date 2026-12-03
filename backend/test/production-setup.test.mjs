import {test} from 'node:test';
import assert from 'node:assert/strict';
import {productionSetup,setupApi} from '../src/production-setup.mjs';
import entry from '../entry.mjs';
const origin='https://netbud-production.pages.dev';
const env={ENVIRONMENT:'production',APP_ORIGIN:origin,PRODUCTION_AUTH_SETUP_APPROVED:'true',SUPABASE_PROJECT_REF:'qaydlwohoeumjxbsihcf',SUPABASE_URL:'https://qaydlwohoeumjxbsihcf.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_synthetic',SUPABASE_SERVICE_ROLE_KEY:'synthetic-private-server-key',RATE_LIMIT_HMAC_SECRET:'a'.repeat(64),ASSETS:{fetch:async()=>new Response('synthetic asset')}};
const request=(path,method='GET')=>new Request(origin+path,{method,headers:{'CF-Connecting-IP':'192.0.2.1'}});
test('setup requires exact production project, origin, credentials and explicit gate',()=>{
 assert.equal(productionSetup(env,request('/admin/setup/')),true);
 for(const change of [{ENVIRONMENT:'staging'},{SUPABASE_PROJECT_REF:'pzorzppbxgqespexuers'},{SUPABASE_SERVICE_ROLE_KEY:''},{RATE_LIMIT_HMAC_SECRET:'short'},{PRODUCTION_AUTH_SETUP_APPROVED:'false'},{APP_ORIGIN:'https://evil.example'}])assert.equal(Boolean(productionSetup({...env,...change},request('/admin/setup/'))),false);
});
test('setup config exposes public Auth information only and rejects writes',async()=>{
 const response=await setupApi(request('/api/owner-email/config'),env);assert.equal(response.status,200);
 const raw=await response.text();assert.ok(!raw.includes(env.SUPABASE_SERVICE_ROLE_KEY));assert.ok(!raw.includes(env.RATE_LIMIT_HMAC_SECRET));
 assert.equal((await setupApi(request('/api/owner-email/config','POST'),env)).status,405);
});
test('readiness uses bounded hashed rate checks and catalogue only; never writes orders or finances',async()=>{
 const calls=[],repo={rpc:async(name,args)=>{calls.push({name,args});return name==='netbud_rate'?true:[];}};
 const response=await setupApi(request('/api/production/readiness'),env,{repo});assert.equal(response.status,200);
 assert.deepEqual(calls.map(c=>c.name),['netbud_rate','netbud_rate','netbud_catalogue']);assert.ok(!JSON.stringify(calls).includes('192.0.2.1'));
 assert.equal((await setupApi(request('/api/production/readiness'),env,{repo:{rpc:async()=>false}})).status,429);
 assert.equal((await setupApi(request('/api/production/readiness'),env,{repo:{rpc:async()=>{throw Error('private database detail');}}})).status,503);
});
test('MFA setup assets never open admin, ordering, payment, or source routes',async()=>{
 for(const p of ['/admin/setup','/admin/setup/','/admin/setup/setup.js','/admin/staff-auth.js']){const r=await entry.fetch(request(p),env);assert.equal(r.status,200,p);assert.equal(r.headers.get('Cache-Control'),'no-store');assert.match(r.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/);}
 for(const p of ['/admin/','/checkout/','/backend/src/repository.mjs'])assert.equal((await entry.fetch(request(p),env)).status,404,p);
 assert.equal((await entry.fetch(request('/api/admin/overview'),env)).status,503);
});

