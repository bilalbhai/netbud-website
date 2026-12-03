import {test} from 'node:test';import assert from 'node:assert/strict';import {createStaffSession} from '../src/staff-session.mjs';
const origin='https://www.netbud.com.au';const env={ENVIRONMENT:'production',PRODUCTION_ADMIN_APPROVED:'true',APP_ORIGIN:origin,SUPABASE_URL:'https://qaydlwohoeumjxbsihcf.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_synthetic',RATE_LIMIT_HMAC_SECRET:'a'.repeat(64)};
test('remembered AAL2 session survives new handler, refreshes server-side, logs out and rejects revocation',async()=>{
 let live=true,refreshes=0;const repo={rpc:async(name)=>name==='netbud_rate'?true:name==='netbud_staff_session_live'?live:'owner'};
 const authenticate=async r=>{if(!r.headers.get('authorization')?.startsWith('Bearer verified'))throw {status:403,code:'mfa_required'};return{id:'synthetic-owner',sessionId:'synthetic-session',aal:'aal2'};};
 const fetcher=async url=>{if(url.includes('refresh_token')){refreshes++;return Response.json({access_token:'verified-refreshed',refresh_token:'private-refreshed',expires_in:3600});}live=false;return new Response(null,{status:204});};
 const create=()=>createStaffSession({env,repo,authenticate,fetcher});
 const request=(method,cookie,body)=>new Request(origin+'/api/staff-session',{method,headers:{origin,...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const saved=await create()(request('POST',null,{access_token:'verified-access',refresh_token:'private-refresh',expires_in:1,remember:true}),'test-network');assert.equal(saved.status,200);
 const header=saved.headers.get('set-cookie');assert.match(header,/HttpOnly/);assert.match(header,/Secure/);assert.match(header,/Max-Age=25919[0-9][0-9]/);assert.ok(!header.includes('private-refresh'));let cookie=header.split(';')[0];
 const restored=await create()(request('GET',cookie),'test-network');assert.equal(restored.status,200);assert.equal(refreshes,1);assert.equal((await restored.json()).access_token,'verified-refreshed');cookie=restored.headers.get('set-cookie').split(';')[0];
 const logout=await create()(request('DELETE',cookie),'test-network');assert.equal(logout.status,200);assert.match(logout.headers.get('set-cookie'),/Max-Age=0/);
 assert.equal((await create()(request('GET',cookie),'test-network')).status,401);
 const crossed=new Request(origin+'/api/staff-session',{method:'POST',headers:{Origin:'https://evil.invalid','Content-Type':'application/json'},body:'{}'});assert.equal((await create()(crossed,'test-network')).status,403);
});
test('AAL1 customer tokens cannot create a staff remembered session',async()=>{
 const handler=createStaffSession({env,repo:{rpc:async()=>true},authenticate:async()=>{throw {status:403,code:'mfa_required'};}});
 const r=await handler(new Request(origin+'/api/staff-session',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({access_token:'customer-aal1',refresh_token:'private',expires_in:3600,remember:true})}),'network');assert.equal(r.status,403);
});
