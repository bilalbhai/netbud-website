// VM frontend boundary tests. All Auth/config responses are synthetic.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const source=await readFile(new URL('../public/staff-auth.js',import.meta.url),'utf8');
const configured=()=>Response.json({supabaseUrl:'https://synthetic.supabase.co',publishableKey:'sb_publishable_synthetic',turnstileSiteKey:'synthetic-site-key'});
const login=()=>[Response.json({access_token:'synthetic-aal1'}),Response.json({factors:[{id:'synthetic-factor',factor_type:'totp',status:'verified'}]})];
const verify=(expires=300)=>[Response.json({id:'synthetic-challenge'}),Response.json({access_token:'synthetic-aal2',expires_in:expires})];
function harness(responses,withQr=false){
 const calls=[],messages=[],nodes=Object.fromEntries(['login-form','login-button','staff-email','staff-password','staff-code','staff-code-section','enrol-secret','staff-bot'].map(id=>[id,{value:'',textContent:'',hidden:false,required:false,disabled:false,focus(){},replaceChildren(){}}]));
 nodes['staff-email'].value='owner@example.test';nodes['staff-password'].value='synthetic-only';
 if(withQr)nodes['enrol-qr']={hidden:true,setAttribute(k,v){this[k]=v;},removeAttribute(k){delete this[k];}};
 const context={window:{turnstile:{render:(_box,options)=>{queueMicrotask(()=>options.callback('synthetic-turnstile-token'));return 'synthetic-widget';},remove(){}}},document:{getElementById:id=>nodes[id],createElement(){return{}},head:{append(){}}},Date,AbortSignal,setTimeout,clearTimeout,queueMicrotask,fetch:async(url,options)=>{calls.push({url,options});if(!responses.length)throw Error('Unexpected provider call');const response=responses.shift();if(response instanceof Error)throw response;return response;}};
 vm.runInNewContext(source,context);let ready=0;context.window.NetBudStaff.bind(async()=>{ready++;},m=>messages.push(m));
 return {api:context.window.NetBudStaff,nodes,calls,messages,ready:()=>ready,submit:()=>nodes['login-form'].onsubmit({preventDefault(){}})};
}
test('successful 204 logout clears memory without parsing JSON or retaining OTP/setup text',async()=>{
 const f=harness([configured(),...login(),...verify(),new Response(null,{status:204})]);
 await f.submit();f.nodes['staff-code'].value='123456';await f.submit();assert.equal(f.ready(),1);assert.equal(f.api.token(),'synthetic-aal2');
 f.nodes['staff-code'].value='654321';f.nodes['enrol-secret'].textContent='synthetic-private-key';
 await f.api.logout();assert.equal(f.api.token(),null);assert.equal(f.nodes['staff-code'].value,'');assert.equal(f.nodes['enrol-secret'].textContent,'');
 const call=f.calls.at(-1);assert.ok(call.url.endsWith('/auth/v1/logout?scope=local'));assert.equal(call.options.method,'POST');assert.equal(call.options.headers.Authorization,'Bearer synthetic-aal2');
});
test('password grant includes a fresh Turnstile token in Supabase security metadata',async()=>{
 const f=harness([configured(),...login()]);await f.submit();const call=f.calls.find(x=>x.url.includes('grant_type=password'));assert.ok(call);const body=JSON.parse(call.options.body);assert.deepEqual(body.gotrue_meta_security,{captcha_token:'synthetic-turnstile-token'});assert.equal(body.email,'owner@example.test');assert.equal(body.password,'synthetic-only');
});
test('logout network failure still clears local session and exposes only fixed safe error',async()=>{
 const f=harness([configured(),...login(),...verify(),new Error('PRIVATE_PROVIDER_DETAIL')]);await f.submit();await f.submit();
 await assert.rejects(f.api.logout(),/Authentication could not be completed/);assert.equal(f.api.token(),null);assert.equal(JSON.stringify(f.messages).includes('PRIVATE_PROVIDER_DETAIL'),false);
});
test('temporary bad config is not cached; retry can proceed through fresh configuration',async()=>{
 const f=harness([new Response('PRIVATE_HTML',{status:503}),configured(),...login()]);
 await f.submit();assert.equal(f.api.token(),null);assert.match(f.messages.at(-1),/temporarily unavailable/);
 f.nodes['staff-password'].value='synthetic-again';await f.submit();assert.equal(f.nodes['staff-code-section'].hidden,false);assert.equal(f.calls.filter(c=>c.url==='/api/staging/config').length,2);
 assert.equal(JSON.stringify(f.messages).includes('PRIVATE_HTML'),false);
});
test('malformed successful Auth JSON fails safely and never opens dashboard',async()=>{
 const f=harness([configured(),new Response('PRIVATE_HTML',{status:200})]);await f.submit();assert.equal(f.ready(),0);assert.equal(f.api.token(),null);assert.equal(f.messages.at(-1),'Authentication could not be completed. Check your details or contact the owner.');
});
test('204 token/MFA responses and non-positive expiry cannot establish authenticated UI state',async()=>{
 const empty=harness([configured(),new Response(null,{status:204})]);await empty.submit();assert.equal(empty.ready(),0);assert.equal(empty.api.token(),null);
 for(const expires of [0,-1]){const f=harness([configured(),...login(),...verify(expires)]);await f.submit();await f.submit();assert.equal(f.ready(),0);assert.equal(f.api.token(),null);assert.equal(f.nodes['staff-code'].value,'');}
});

test('existing unverified TOTP resumes without another enrolment or replacement secret',async()=>{
 const f=harness([configured(),Response.json({access_token:'synthetic-aal1'}),Response.json({factors:[{id:'existing-pending',factor_type:'totp',status:'unverified'}]}),...verify()]);
 await f.submit();assert.equal(f.nodes['staff-code-section'].hidden,false);assert.equal(f.nodes['enrol-secret'].textContent,'');
 f.nodes['staff-code'].value='123456';await f.submit();assert.equal(f.ready(),1);
 assert.equal(f.calls.filter(c=>c.url.endsWith('/auth/v1/factors')).length,0);
 assert.ok(f.calls.some(c=>c.url.endsWith('/factors/existing-pending/verify')));
});

test('wrong TOTP permits fresh challenge retry without password reset or factor creation',async()=>{
 const f=harness([configured(),...login(),Response.json({id:'challenge-one'}),Response.json({code:'mfa_verification_failed',message:'PRIVATE_DETAIL'},{status:422}),...verify()]);
 await f.submit();f.nodes['staff-code'].value='000000';await f.submit();assert.equal(f.ready(),0);assert.equal(f.nodes['staff-code-section'].hidden,false);assert.equal(f.nodes['staff-code'].value,'');
 f.nodes['staff-code'].value='123456';await f.submit();assert.equal(f.ready(),1);assert.equal(f.calls.filter(c=>c.url.includes('grant_type=password')).length,1);
 assert.equal(JSON.stringify(f.messages).includes('PRIVATE_DETAIL'),false);
});

test('fresh QR is rendered as an inert local image and cleared after verification',async()=>{
 const f=harness([configured(),Response.json({access_token:'synthetic-aal1'}),Response.json({factors:[]}),Response.json({id:'new-factor',totp:{secret:'SYNTHETICSETUPKEY',qr_code:'<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h1v1z"/></svg>'}}),...verify()],true);
 await f.submit();assert.equal(f.nodes['enrol-qr'].hidden,false);assert.match(f.nodes['enrol-qr'].src,/^data:image\/svg\+xml;charset=utf-8,%3Csvg/);await f.submit();assert.equal(f.ready(),1);assert.equal(f.nodes['enrol-qr'].src,undefined);assert.equal(f.nodes['enrol-qr'].hidden,true);assert.equal(f.nodes['enrol-secret'].textContent,'');
});
test('unsafe SVG cannot become active markup or an external QR service request',async()=>{
 for(const qr_code of ['<svg><script>alert(1)</script></svg>','<svg><image href="https://evil.test"/></svg>']){
  const f=harness([configured(),Response.json({access_token:'synthetic-aal1'}),Response.json({factors:[]}),Response.json({id:'new-factor',totp:{secret:'SYNTHETICSETUPKEY',qr_code}})],true);await f.submit();assert.equal(f.ready(),0);assert.equal(f.nodes['enrol-qr'].src,undefined);assert.equal(f.nodes['enrol-qr'].hidden,true);assert.ok(f.nodes['enrol-secret'].textContent.includes('SYNTHETICSETUPKEY'));assert.equal(f.nodes['staff-code-section'].hidden,false);
 }
});

test('Supabase SVGo XML prolog and comment render without permitting active content',async()=>{
 const qr_code='<?xml version="1.0"?>\n<!-- Generated by SVGo -->\n<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>';
 const f=harness([configured(),Response.json({access_token:'synthetic-aal1'}),Response.json({factors:[]}),Response.json({id:'new-factor',totp:{secret:'SYNTHETICSETUPKEY',qr_code}}),...verify()],true);
 await f.submit();assert.equal(f.nodes['enrol-qr'].hidden,false);assert.match(decodeURIComponent(f.nodes['enrol-qr'].src),/charset=utf-8,<svg/);assert.ok(!f.nodes['enrol-qr'].src.includes('xml%20version'));await f.submit();assert.equal(f.ready(),1);assert.equal(f.nodes['enrol-secret'].textContent,'');
});
