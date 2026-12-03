import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCustomerAuth,customerEnabled} from '../src/customer-auth.mjs';
const origin='https://netbud-production.pages.dev';
const env={APP_ORIGIN:origin,SUPABASE_URL:'https://qaydlwohoeumjxbsihcf.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_synthetic',RATE_LIMIT_HMAC_SECRET:'a'.repeat(64),CUSTOMER_AUTH_APPROVED:'true',PRODUCTION_EMAIL_LOGIN_APPROVED:'true',CUSTOMER_AUTH_CAPTCHA_VERIFIED:'true',TURNSTILE_SITE_KEY:'synthetic'};
const user='10000000-0000-4000-8000-000000000005',session='20000000-0000-4000-8000-000000000001',email='customer@example.test';
const req=(action,body,cookie,headers={})=>new Request(origin+'/api/customer/'+action,{method:body?'POST':'GET',headers:{origin,'CF-Connecting-IP':'192.0.2.1',...(body?{'Content-Type':'application/json'}:{}),...(cookie?{cookie}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})});
function fixture({enabled=true,staff=false,providerError=false}={}){
 const calls=[],rpcCalls=[];let codeUsed=false,revoked=false,rate=true,refreshes=0;
 const jwt=exp=>'synthetic.'+Buffer.from(JSON.stringify({sub:user,iss:env.SUPABASE_URL+'/auth/v1',role:'authenticated',session_id:session,exp})).toString('base64url')+'.synthetic';
 const data=()=>({access_token:jwt(Math.floor(Date.now()/1000)+3600),refresh_token:'synthetic-private-refresh-'+refreshes,expires_in:3600,user:{id:user,email,email_confirmed_at:'2026-12-01'}});
 const repo={rpc:async(name,args)=>{rpcCalls.push({name,args});if(name==='netbud_rate')return rate;if(args.p_action==='eligible')return {eligible:!staff};if(staff||revoked)throw Object.assign(new Error(),{status:403,code:'access_denied'});if(args.p_action==='logout')revoked=true;return args.p_action==='orders'?{authenticated:true,orders:[],page:0}:{authenticated:true};}};
 const fetcher=async function(url,options){assert.equal(this,globalThis);calls.push({url,options});if(providerError)throw Error('private provider diagnostic');
  if(url.endsWith('/otp'))return Response.json({});if(url.endsWith('/verify')){const v=JSON.parse(options.body);if(codeUsed||v.token!=='123456')return Response.json({message:'secret raw error'},{status:403});codeUsed=true;return Response.json(data());}
  if(url.includes('grant_type=refresh_token')){refreshes++;return Response.json(data());}
  if(url.endsWith('/user'))return Response.json({id:user,email,email_confirmed_at:'2026-12-01'});
  if(url.includes('/logout?'))return new Response(null,{status:204});throw Error('Unexpected URL');};
 const auth=createCustomerAuth({env:{...env,CUSTOMER_AUTH_APPROVED:String(enabled)},repo,fetcher});return {auth,calls,rpcCalls,setRate:v=>rate=v,setUsed:v=>codeUsed=v,get refreshes(){return refreshes;}};
}
const login=async f=>f.auth.handle(req('verify',{email,code:'123456'}));
test('customer activation and captcha prerequisites default closed',async()=>{
 assert.equal(customerEnabled({}),false);const f=fixture({enabled:false});assert.equal((await f.auth.handle(req('request',{email,captchaToken:'synthetic'}))).status,503);assert.equal(f.calls.length,0);
});
test('returning OTP login cannot create a new account or require profile/password/MFA fields',async()=>{
 const f=fixture();const r=await f.auth.handle(req('request',{email,captchaToken:'synthetic-turnstile'}));assert.equal(r.status,202);const call=f.calls[0];assert.ok(call.url.endsWith('/auth/v1/otp'));assert.deepEqual(JSON.parse(call.options.body),{email,create_user:false,gotrue_meta_security:{captcha_token:'synthetic-turnstile'}});assert.ok(!JSON.stringify(f.calls).includes('service_role'));
});
test('signup validates all contact fields before OTP, encrypts pending details and saves only after verification',async()=>{
 const f=fixture(),profile={first_name:'Synthetic',last_name:'Customer',phone:'0412 345 678'};
 for(const badProfile of [{}, {...profile,first_name:'   '},{...profile,last_name:''},{...profile,phone:'abc'},{...profile,phone:'0000'}]){
  const r=await f.auth.handle(req('request',{mode:'signup',email,profile:badProfile,captchaToken:'synthetic'}));assert.equal(r.status,400);assert.equal(f.calls.length,0);
 }
 const r=await f.auth.handle(req('request',{mode:'signup',email,profile,captchaToken:'synthetic'}));assert.equal(r.status,202);assert.equal(JSON.parse(f.calls[0].options.body).create_user,true);
 const pending=r.headers.get('set-cookie');assert.match(pending,/Secure; HttpOnly; SameSite=Strict/);assert.ok(!pending.includes(profile.first_name));assert.ok(!pending.includes('0412'));assert.equal(f.rpcCalls.filter(c=>c.name==='netbud_customer_profile').length,0);
 const missing=await f.auth.handle(req('verify',{mode:'signup',email,code:'123456'}));assert.equal(missing.status,400);assert.equal(f.calls.filter(c=>c.url.endsWith('/verify')).length,0);
 const wrong=await f.auth.handle(req('verify',{mode:'signup',email,code:'000000'},pending));assert.equal(wrong.status,400);assert.equal(f.rpcCalls.filter(c=>c.name==='netbud_customer_profile').length,0);
 const verified=await f.auth.handle(req('verify',{mode:'signup',email,code:'123456'},pending));assert.equal(verified.status,200);const saved=f.rpcCalls.find(c=>c.name==='netbud_customer_profile');assert.equal(saved.args.p_user,user);assert.deepEqual(saved.args.p_profile,{first_name:'Synthetic',last_name:'Customer',phone:'+61412345678'});
});
test('pending signup expires and profile updates require a verified customer session and fixed email',async()=>{
 const f=fixture(),profile={first_name:'Synthetic',last_name:'Customer',phone:'+44 20 7946 0958'};
 const sent=await f.auth.handle(req('request',{mode:'signup',email,profile,captchaToken:'synthetic'}));const pending=sent.headers.get('set-cookie'),now=Date.now;
 try{Date.now=()=>now()+300001;assert.equal((await f.auth.handle(req('verify',{mode:'signup',email,code:'123456'},pending))).status,400);}finally{Date.now=now;}
 assert.equal((await f.auth.handle(req('profile',profile))).status,401);
 const signed=await login(f),cookie=signed.headers.get('set-cookie');const updated=await f.auth.handle(req('profile',profile,cookie));assert.equal(updated.status,200);assert.equal(f.rpcCalls.at(-1).args.p_profile.phone,'+442079460958');
 assert.equal((await f.auth.handle(req('profile',{...profile,email:'other@example.test'},cookie))).status,400);
 assert.equal((await f.auth.handle(req('profile',{...profile,last_name:' '},cookie))).status,400);
});
test('staff emails receive consistent public response without customer account creation',async()=>{
 const f=fixture({staff:true});const r=await f.auth.handle(req('request',{email,captchaToken:'synthetic'}));assert.equal(r.status,202);assert.equal(f.calls.length,0);
});
test('native wrong/expired/reused OTP errors do not issue cookies or expose provider error',async()=>{
 const f=fixture();const wrong=await f.auth.handle(req('verify',{email,code:'000000'}));assert.equal(wrong.status,400);assert.equal(wrong.headers.has('set-cookie'),false);assert.deepEqual(await wrong.json(),{error:'invalid_or_expired_code'});
 const good=await login(f);assert.equal(good.status,200);const reused=await login(f);assert.equal(reused.status,400);assert.equal(reused.headers.has('set-cookie'),false);
});
test('verified login stores only an encrypted HttpOnly cookie and returns no Auth tokens',async()=>{
 const f=fixture(),r=await login(f),cookie=r.headers.get('set-cookie');assert.equal(r.status,200);assert.match(cookie,/Secure; HttpOnly; SameSite=Strict/);const seconds=Number(/Max-Age=(\d+)/.exec(cookie)[1]);assert.ok(seconds>=2591990&&seconds<=2592000);assert.ok(!cookie.includes('synthetic-private-refresh'));assert.ok(!cookie.includes(email));assert.ok(!cookie.includes('__Host-netbud-owner-email'));assert.deepEqual(await r.json(),{authenticated:true});
 const s=await f.auth.handle(req('session',null,cookie));assert.equal(s.status,200);assert.equal((await s.json()).email,email);
});
test('returning customer session rotates native refresh token without a new OTP',async()=>{
 const f=fixture(),r=await login(f),cookie=r.headers.get('set-cookie'),now=Date.now;try{Date.now=()=>now()+3601000;const next=await f.auth.handle(req('session',null,cookie));assert.equal(next.status,200);assert.ok(next.headers.has('set-cookie'));assert.equal(f.refreshes,1);assert.equal(f.calls.filter(c=>c.url.endsWith('/otp')).length,0);}finally{Date.now=now;}
});
test('expired or tampered persistent cookies and unverified requests cannot access orders',async()=>{
 const f=fixture();assert.equal((await f.auth.handle(req('orders'))).status,401);const r=await login(f),cookie=r.headers.get('set-cookie');assert.equal((await f.auth.handle(req('orders',null,cookie.replace('=', '=tamper')))).status,401);
 const now=Date.now;try{Date.now=()=>now()+2592001000;assert.equal((await f.auth.handle(req('orders',null,cookie))).status,401);}finally{Date.now=now;}
});
test('order scope comes from encrypted verified identity, not browser claims',async()=>{
 const f=fixture(),r=await login(f);assert.equal((await f.auth.handle(req('orders?page=0',null,r.headers.get('set-cookie')))).status,200);const op=f.rpcCalls.find(c=>c.args.p_action==='orders');assert.equal(op.args.p_user,user);assert.equal(op.args.p_email,email);assert.equal(op.args.p_session,session);
 assert.equal((await f.auth.handle(req('orders?user=other',null,r.headers.get('set-cookie')))).status,400);
});
test('logout revokes local database session before provider call; old cookie cannot return',async()=>{
 const f=fixture(),r=await login(f),cookie=r.headers.get('set-cookie');const out=await f.auth.handle(req('logout',{},cookie));assert.equal(out.status,200);assert.match(out.headers.get('set-cookie'),/Max-Age=0/);const old=await f.auth.handle(req('session',null,cookie));assert.notEqual(old.status,200);
});
test('CSRF, password fields, missing bot proof, bad codes and excessive request size rejected',async()=>{
 const f=fixture();assert.equal((await f.auth.handle(req('verify',{email,code:'123456'},null,{origin:'https://evil.test'}))).status,403);
 assert.equal((await f.auth.handle(req('request',{email,password:'bad',captchaToken:'synthetic'}))).status,400);
 assert.equal((await f.auth.handle(req('request',{email}))).status,403);
 assert.equal((await f.auth.handle(req('verify',{email,code:'12345'}))).status,400);
 assert.equal((await f.auth.handle(req('verify',{email,code:'a'.repeat(5000)}))).status,413);
 assert.equal(f.calls.length,0);
});
test('resend and verification rates use HMACs and stop provider requests',async()=>{
 const f=fixture();f.setRate(false);assert.equal((await f.auth.handle(req('request',{email,captchaToken:'synthetic'}))).status,429);assert.equal(f.calls.length,0);assert.ok(!JSON.stringify(f.rpcCalls).includes(email));assert.ok(!JSON.stringify(f.rpcCalls).includes('192.0.2.1'));
});
test('provider failures leak neither tokens, code, email nor raw diagnostics',async()=>{
 const f=fixture({providerError:true});const r=await login(f);assert.equal(r.status,503);assert.deepEqual(await r.json(),{error:'authentication_unavailable'});
});

