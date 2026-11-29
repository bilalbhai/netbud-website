// Local-only native Workers regression. No credentials or external requests.
// Usage: node backend/review/test-revolut-workerd.mjs <absolute workerd.exe path>
import {build} from '../node_modules/esbuild/lib/main.js';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const binary=process.argv[2];if(!binary)throw Error('Explicit local workerd binary required');
const dir=await mkdtemp(join(tmpdir(),'netbud-workerd-'));
const source=resolve('backend/src/revolut.mjs').replaceAll('\\','/');
const repository=resolve('backend/src/repository.mjs').replaceAll('\\','/');
const entry=`
import {createRevolut,RevolutSandbox} from ${JSON.stringify(source)};
import {supabaseRepository} from ${JSON.stringify(repository)};
const origin='https://netbud-staging.pages.dev';
const env={ENVIRONMENT:'staging',APP_ORIGIN:origin,REVOLUT_SANDBOX_APPROVED:'true',SUPABASE_URL:'https://synthetic.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'synthetic-only',REVOLUT_MERCHANT_API_BASE_URL:'https://sandbox-merchant.revolut.com/',REVOLUT_MERCHANT_API_KEY:'synthetic-only',RATE_LIMIT_HMAC_SECRET:'r'.repeat(64)};
export default {async fetch(request){
 if(new URL(request.url).pathname==='/native-options'){
  const client=new RevolutSandbox(env);
  try{const r=await client.fetcher('https://sandbox-merchant.revolut.com/api/orders',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({amount:3900,currency:'AUD'}),signal:AbortSignal.timeout(5000)});return Response.json({status:r.status});}
  catch(e){return Response.json({name:e.name,message:e.message});}
 }
 if(new URL(request.url).pathname==='/receiver-before-fix'){
  const client=new RevolutSandbox(env);client.fetcher=fetch;
  try{await client.fetcher('https://sandbox-merchant.revolut.com/api/orders');return Response.json({unexpected:true});}
  catch(e){return Response.json({name:e.name,message:e.message});}
 }
 const handler=createRevolut({env,repo:supabaseRepository(env),authenticate:async()=>({id:'10000000-0000-4000-8000-000000000001',aal:'aal2',mfaAt:Date.now()/1000})});
 const connection=new URL(request.url).pathname==='/connection';
 return handler(new Request(origin+'/api/admin/revolut/'+(connection?'connection':'checkout'),{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','Idempotency-Key':'40000000-0000-4000-8000-000000000001'},body:JSON.stringify({order_id:'10000000-0000-4000-8000-000000000001',...(connection?{}:{purpose:'balance'})})}),'synthetic-network');
}};`;
const mock=`let creates=0;const diagnostics=[];
export default {async fetch(request){
 const url=new URL(request.url),input=request.method==='GET'?{}:await request.json();console.log(url.hostname,url.pathname,input.p_action||input.p_stage||'');
 if(url.hostname==='sandbox-merchant.revolut.com'){
  if(request.method==='GET'&&url.pathname==='/api/orders')return Response.json({orders:[]});
  if(request.method!=='POST'||url.pathname!=='/api/orders'||input.amount!==3900||input.currency!=='AUD'||++creates!==1)throw Error('Unsafe or duplicate test request');
  return Response.json({id:'30000000-0000-4000-8000-000000000001',amount:3900,currency:'AUD',metadata:input.metadata,checkout_url:'https://sandbox-checkout.revolut.com/payment-link/30000000-0000-4000-8000-000000000001'});
 }
 if(url.hostname!=='synthetic.supabase.co')throw Error('External request blocked');
 if(url.pathname.endsWith('/netbud_rate'))return Response.json(true);
 if(url.pathname.endsWith('/netbud_staff'))return Response.json('owner');
 if(url.pathname.endsWith('/netbud_revolut_diagnostic')){diagnostics.push(input);return new Response(null,{status:204});}
 if(input.p_action==='reserve')return Response.json({id:'20000000-0000-4000-8000-000000000001',amount_cents:3900,state:'dispatching',should_create:true});
 if(input.p_action==='status')return Response.json([{id:'20000000-0000-4000-8000-000000000001'}]);
 if(input.p_action==='find')return Response.json({id:'20000000-0000-4000-8000-000000000001',order_id:'10000000-0000-4000-8000-000000000001',amount_cents:3900,created_at:'2026-11-29T09:03:51Z'});
 if(input.p_action==='bind'&&creates===1&&diagnostics.some(d=>d.p_stage==='provider_response'&&d.p_http_status===200)&&diagnostics.some(d=>d.p_stage==='provider_order_observed')&&input.p_data.provider_order==='30000000-0000-4000-8000-000000000001')return Response.json({recorded:true});
 throw Error('Unexpected operation or missing diagnostics');
}};`;
let child;
try{
 await build({stdin:{contents:entry,resolveDir:process.cwd(),sourcefile:'native-test.mjs'},bundle:true,format:'esm',platform:'browser',outfile:join(dir,'worker.js')});
 await writeFile(join(dir,'mock.js'),mock);
 await writeFile(join(dir,'test.capnp'),`using Workerd = import "/workerd/workerd.capnp";
const config :Workerd.Config = (services=[(name="main",worker=(compatibilityDate="2026-11-20",modules=[(name="worker.js",esModule=embed "worker.js")],globalOutbound="mock")),(name="mock",worker=(compatibilityDate="2026-11-20",modules=[(name="mock.js",esModule=embed "mock.js")]))],sockets=[(name="http",address="127.0.0.1:52908",http=(),service="main")]);`);
 child=spawn(resolve(binary),['serve',join(dir,'test.capnp')],{stdio:['ignore','pipe','pipe'],windowsHide:true});
 let errors='';child.stderr.on('data',b=>{errors+=b.toString();});
 child.stdout.on('data',b=>{errors+=b.toString();});
 let response;
 for(let i=0;i<50;i++){
  if(child.exitCode!==null)throw Error('workerd stopped: '+errors);
  try{response=await fetch('http://127.0.0.1:52908/receiver-before-fix');break;}catch{await new Promise(r=>setTimeout(r,100));}
 }
 assert.ok(response,'Runtime startup');const failure=await response.json();
 assert.equal(failure.name,'TypeError');assert.match(failure.message,/Illegal invocation/);
 const probe=await fetch('http://127.0.0.1:52908/native-options');const unsupported=await probe.json();assert.equal(unsupported.name,'TypeError');assert.match(unsupported.message,/Invalid redirect value/);
 const connection=await fetch('http://127.0.0.1:52908/connection');assert.equal(connection.status,200);assert.equal((await connection.json()).outcome,'no_matching_order_in_window');
 const result=await fetch('http://127.0.0.1:52908/checkout');const body=await result.json();assert.equal(result.status,201,JSON.stringify({body,errors}));
 assert.deepEqual(body,{sandbox:true,state:'pending',checkout_url:'https://sandbox-checkout.revolut.com/payment-link/30000000-0000-4000-8000-000000000001'});
 console.log('PASS: native runtime reproduces both incorrect fetch receiver and unsupported redirect:error before HTTP; fixed full checkout handles RPC 204, calls mocked provider exactly once, validates AUD3900 and strict Sandbox URL, and binds provider ID. No external requests.');
}finally{if(child){child.kill();await new Promise(r=>child.once('close',r));}await rm(dir,{recursive:true,force:true});}
