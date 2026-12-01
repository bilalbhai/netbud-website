import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ownerEmailApi} from '../src/owner-email.mjs';
import {setupApi} from '../src/production-setup.mjs';
const base='https://netbud-production.pages.dev';
const env={ENVIRONMENT:'production',APP_ORIGIN:base,PRODUCTION_AUTH_SETUP_APPROVED:'true',PRODUCTION_EMAIL_LOGIN_APPROVED:'true',SUPABASE_PROJECT_REF:'qaydlwohoeumjxbsihcf',SUPABASE_URL:'https://qaydlwohoeumjxbsihcf.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_synthetic',SUPABASE_SERVICE_ROLE_KEY:'synthetic-private',RATE_LIMIT_HMAC_SECRET:'a'.repeat(64)};
const id='b091c6e7-10e8-457f-8a1c-176158215fa3',email='bilal@netbud.com.au';
const req=(action,data,cookie)=>new Request(base+'/api/owner-email/'+action,{method:action==='session'?'GET':'POST',headers:{origin:base,'CF-Connecting-IP':'192.0.2.1','content-type':'application/json',...(cookie?{cookie}:{})},...(data?{body:JSON.stringify(data)}:{})});
const repo={rpc:async()=>true};
const token='synthetic.'+Buffer.from(JSON.stringify({sub:id,iss:env.SUPABASE_URL+'/auth/v1',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,session_id:'10000000-0000-4000-8000-000000000001'})).toString('base64url')+'.synthetic';
const body={access_token:token,expires_in:3600,user:{id,email_confirmed_at:'2026-01-01'}};
const success=async()=>Response.json(body);
const api=(q,options={})=>setupApi(q,env,{repo,fetcher:success,...options});
test('email login fails closed until delivery approved and never opens another project',async()=>{
 assert.equal((await setupApi(req('request',{email}),{...env,PRODUCTION_EMAIL_LOGIN_APPROVED:'false'},{repo})).status,503);
 assert.equal((await setupApi(req('request',{email}),{...env,SUPABASE_PROJECT_REF:'staging'},{repo})).status,404);
});
test('OTP send uses fixed existing account, public API key and create_user false; no secret in output',async()=>{
 const calls=[];const r=await api(req('request',{email}),{fetcher:async(url,options)=>{calls.push({url,options});return Response.json({});}});
 assert.equal(r.status,200);assert.deepEqual(JSON.parse(calls[0].options.body),{email,create_user:false});assert.ok(calls[0].url.endsWith('/auth/v1/otp'));assert.equal(calls[0].options.headers.apikey,env.SUPABASE_PUBLISHABLE_KEY);
 assert.ok(!JSON.stringify(calls).includes(env.SUPABASE_SERVICE_ROLE_KEY));assert.ok(!(await r.text()).includes('access_token'));
});
test('wrong recipients, malformed payloads, extra fields and non-six-digit codes fail before Auth',async()=>{
 for(const data of [{email:'other@example.test'},{email,price:39},{email,code:'12345'},{email,code:123456},{email,code:'123456',password:'bad'}]){
  let called=false;const r=await api(req('verify',data),{fetcher:async()=>{called=true;return success();}});assert.equal(r.status,400);assert.equal(called,false);
 }
});
test('CSRF, wrong method, missing network and oversized stream are denied',async()=>{
 const q=req('request',{email});q.headers.set('origin','https://evil.test');assert.equal((await api(q)).status,403);
 assert.equal((await api(new Request(base+'/api/owner-email/request'))).status,405);
 const missing=req('request',{email});missing.headers.delete('CF-Connecting-IP');assert.equal((await api(missing)).status,503);
 const cross=req('request',{email});cross.headers.set('sec-fetch-site','cross-site');assert.equal((await api(cross)).status,403);
 assert.equal((await api(req('verify',{email,code:'a'.repeat(2000)}))).status,400);
});
test('distributed limits contain only hashed identifiers and deny sends/verifications',async()=>{
 const calls=[];const r=await api(req('request',{email}),{repo:{rpc:async(name,args)=>{calls.push({name,args});return false;}}});assert.equal(r.status,429);assert.ok(!JSON.stringify(calls).includes(email));assert.ok(!JSON.stringify(calls).includes('192.0.2.1'));
 const verification=await api(req('verify',{email,code:'123456'}),{repo:{rpc:async(n,a)=>!a.p_key.includes('verify:')}});assert.equal(verification.status,429);
});
test('wrong, expired and reused provider codes all return safe failure without cookies',async()=>{
 for(const provider of ['invalid','expired','reused']){const r=await api(req('verify',{email,code:'123456'}),{fetcher:async()=>Response.json({msg:provider+' secret-body',code:'otp_expired'},{status:403})});assert.equal(r.status,400);assert.equal(r.headers.has('set-cookie'),false);assert.deepEqual(await r.json(),{error:'code_invalid_or_expired'});}
});
test('valid OTP verifies exact UUID and creates encrypted HttpOnly short-lived AAL1-only session',async()=>{
 const calls=[];const r=await api(req('verify',{email,code:'123456'}),{fetcher:async(u,o)=>{calls.push(JSON.parse(o.body));return success();}});assert.equal(r.status,200);assert.deepEqual(calls,[{email,token:'123456',type:'email'}]);
 const cookie=r.headers.get('set-cookie');assert.match(cookie,/Secure; HttpOnly; SameSite=Strict/);assert.match(cookie,/Max-Age=900/);assert.ok(!cookie.includes(body.access_token));const v=await r.json();assert.equal(v.assurance,'aal1');assert.equal(v.sensitiveActionsAvailable,false);assert.ok(!JSON.stringify(v).includes(body.access_token));
 const session=await api(req('session',null,cookie),{fetcher:async()=>Response.json({id})});assert.equal(session.status,200);assert.equal((await session.json()).assurance,'aal1');
});
test('OTP for another UUID cannot grant an owner session',async()=>{
 const r=await api(req('verify',{email,code:'123456'}),{fetcher:async()=>Response.json({...body,user:{...body.user,id:'other'}})});assert.equal(r.status,401);assert.equal(r.headers.has('set-cookie'),false);
});
test('tampering, expiry and live Auth revocation deny the session',async()=>{
 const login=await api(req('verify',{email,code:'123456'}));const cookie=login.headers.get('set-cookie');
 assert.equal((await api(req('session',null,cookie.replace('=', '=tampered')))).status,401);
 assert.equal((await api(req('session',null,cookie),{fetcher:async()=>new Response(null,{status:401})})).status,401);
 assert.equal((await api(req('session',null,cookie),{repo:{rpc:async(name)=>name!=='netbud_staff_session_live'}})).status,401);
 const actualNow=Date.now;try{Date.now=()=>actualNow()+901000;assert.equal((await api(req('session',null,cookie))).status,401);}finally{Date.now=actualNow;}
});
test('logout revokes local provider session and expires cookie, without changing factors/password',async()=>{
 const login=await api(req('verify',{email,code:'123456'}));const calls=[];
 const r=await api(req('logout',{},login.headers.get('set-cookie')),{fetcher:async(u)=>{calls.push(u);return new Response(null,{status:204});}});
 assert.equal(r.status,200);assert.match(r.headers.get('set-cookie'),/Max-Age=0/);assert.ok(calls[0].endsWith('/auth/v1/logout?scope=local'));
});
test('provider/network failures never return raw diagnostics, OTPs or credentials',async()=>{
 const r=await api(req('verify',{email,code:'123456'}),{fetcher:async()=>{throw Error('synthetic-private');}});assert.equal(r.status,503);assert.deepEqual(await r.json(),{error:'authentication_unavailable'});
});
