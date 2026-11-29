// Isolated native Workers test. Synthetic credentials and in-process upstreams only.
// Usage: node backend/review/test-email-workerd.mjs <absolute workerd.exe path>
import {build} from '../node_modules/esbuild/lib/main.js';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const binary=process.argv[2];if(!binary)throw Error('Explicit local workerd binary required');
const dir=await mkdtemp(join(tmpdir(),'netbud-email-workerd-'));
const email=resolve('backend/src/launch-email.mjs').replaceAll('\\','/'),bot=resolve('backend/src/bot-protection.mjs').replaceAll('\\','/');
const entry=`import {ResendSender} from ${JSON.stringify(email)};import {createTurnstile} from ${JSON.stringify(bot)};
const mail={to:'native@example.test',subject:'NetBud | Synthetic',text:'Synthetic native test'};
export default {async fetch(request){
 const sender=new ResendSender({enabled:true,domainVerified:true,ownerApproved:true,apiKey:'synthetic-only',allowedRecipients:[mail.to]});
 if(new URL(request.url).pathname==='/old-receiver'){sender.fetcher=fetch;return Response.json(await sender.send(mail,'native-test-old'));}
 let claims=0;const verify=createTurnstile({secret:'synthetic-only',hostname:'netbud-staging.pages.dev',repo:{rpc:async(name)=>{if(name!=='netbud_launch_bot_once')throw Error('Unexpected RPC');claims++;return true;}}});
 const sent=await sender.send(mail,'native-test-fixed');const verified=await verify('synthetic-token','otp');
 return Response.json({sent,verified,claims});
}};`;
const mock=`let sends=0;export default {async fetch(request){const u=new URL(request.url),body=await request.json();
 if(u.hostname==='api.resend.com'&&u.pathname==='/emails'&&request.method==='POST'&&body.to[0]==='native@example.test'&&++sends===1)return Response.json({id:'30000000-0000-4000-8000-000000000001'});
 if(u.hostname==='challenges.cloudflare.com'&&u.pathname==='/turnstile/v0/siteverify'&&request.method==='POST'&&body.secret==='synthetic-only'&&body.response==='synthetic-token')return Response.json({success:true,hostname:'netbud-staging.pages.dev',action:'otp',challenge_ts:new Date().toISOString()});
 throw Error('Unexpected/duplicate synthetic upstream request');
}};`;
let child;
try{
 await build({stdin:{contents:entry,resolveDir:process.cwd(),sourcefile:'email-native-test.mjs'},bundle:true,format:'esm',platform:'browser',outfile:join(dir,'worker.js')});
 await writeFile(join(dir,'mock.js'),mock);
 await writeFile(join(dir,'test.capnp'),`using Workerd = import "/workerd/workerd.capnp";const config :Workerd.Config=(services=[(name="main",worker=(compatibilityDate="2026-11-20",modules=[(name="worker.js",esModule=embed "worker.js")],globalOutbound="mock")),(name="mock",worker=(compatibilityDate="2026-11-20",modules=[(name="mock.js",esModule=embed "mock.js")]))],sockets=[(name="http",address="127.0.0.1:52912",http=(),service="main")]);`);
 child=spawn(resolve(binary),['serve',join(dir,'test.capnp')],{stdio:['ignore','ignore','pipe'],windowsHide:true});let errors='';child.stderr.on('data',v=>{errors+=v;});
 let r;for(let i=0;i<50;i++){if(child.exitCode!==null)throw Error('Runtime stopped: '+errors);try{r=await fetch('http://127.0.0.1:52912/old-receiver');break;}catch{await new Promise(resolve=>setTimeout(resolve,100));}}
 assert.ok(r,'Runtime startup');assert.deepEqual(await r.json(),{outcome:'uncertain'});
 const response=await fetch('http://127.0.0.1:52912/fixed');const data=await response.json();assert.equal(response.status,200,JSON.stringify({data,errors}));
 assert.deepEqual(data,{sent:{outcome:'accepted',id:'30000000-0000-4000-8000-000000000001'},verified:true,claims:1});
 console.log('PASS: native old Resend receiver fails without a send; fixed native sender reaches one mock request; Turnstile succeeds and consumes one synthetic proof. No external requests or real emails.');
}finally{if(child){child.kill();await new Promise(resolve=>child.once('close',resolve));}await rm(dir,{recursive:true,force:true});}
