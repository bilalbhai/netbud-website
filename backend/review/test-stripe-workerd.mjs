// Native Workers runtime, synthetic credentials and isolated provider only; no external network.
import {build} from '../node_modules/esbuild/lib/main.js';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const binary=process.argv[2];if(!binary)throw Error('Explicit workerd binary required');
const dir=await mkdtemp(join(tmpdir(),'netbud-stripe-workerd-'));
const modulePath=resolve('backend/src/stripe.mjs').replaceAll('\\','/');let child;
try{
 const entry=`import {StripeTest} from ${JSON.stringify(modulePath)};
const attempt={id:'20000000-0000-4000-8000-000000000001',order_id:'10000000-0000-4000-8000-000000000001',amount_cents:3900,checkout_session:'cs_test_native'};
export default{async fetch(){const provider=new StripeTest({ENVIRONMENT:'staging',APP_ORIGIN:'https://netbud-staging.pages.dev',STRIPE_TEST_APPROVED:'true',STRIPE_SECRET_KEY:'sk_test_synthetic'});const created=await provider.create(attempt,'https://netbud-staging.pages.dev');const canonical=await provider.canonical(attempt);return Response.json({created,canonical});}};`;
 const mock=`let posts=0;const metadata={netbud_payment_attempt:'20000000-0000-4000-8000-000000000001',netbud_order:'10000000-0000-4000-8000-000000000001'};
const session={id:'cs_test_native',object:'checkout.session',mode:'payment',livemode:false,currency:'aud',amount_total:3900,metadata,status:'complete',payment_status:'paid',payment_intent:'pi_native',url:'https://checkout.stripe.com/g/pay/cs_test_native#synthetic'};
export default{async fetch(request){const u=new URL(request.url);if(u.origin!=='https://api.stripe.com'||request.headers.get('authorization')!=='Bearer sk_test_synthetic')throw Error('Unexpected destination/auth');
if(request.method==='POST'){const form=await request.formData();if(++posts!==1||form.get('line_items[0][price_data][unit_amount]')!=='3900'||request.headers.get('idempotency-key')!=='netbud-stripe-test-'+metadata.netbud_payment_attempt)throw Error('Invalid or duplicate create');return Response.json(session);}
if(u.pathname==='/v1/checkout/sessions/cs_test_native')return Response.json(session);
if(u.pathname==='/v1/payment_intents/pi_native')return Response.json({id:'pi_native',livemode:false,currency:'aud',amount:3900,amount_received:3900,status:'succeeded',metadata});
if(u.pathname==='/v1/refunds')return Response.json({data:[],has_more:false});throw Error('Unexpected request');}};`;
 await build({stdin:{contents:entry,resolveDir:process.cwd()},bundle:true,format:'esm',platform:'browser',outfile:join(dir,'worker.js')});
 await writeFile(join(dir,'mock.js'),mock);
 await writeFile(join(dir,'test.capnp'),`using Workerd = import "/workerd/workerd.capnp";const config :Workerd.Config=(services=[(name="main",worker=(compatibilityDate="2026-11-20",modules=[(name="worker.js",esModule=embed "worker.js")],globalOutbound="mock")),(name="mock",worker=(compatibilityDate="2026-11-20",modules=[(name="mock.js",esModule=embed "mock.js")]))],sockets=[(name="http",address="127.0.0.1:52913",http=(),service="main")]);`);
 child=spawn(resolve(binary),['serve',join(dir,'test.capnp')],{stdio:['ignore','ignore','pipe'],windowsHide:true});let errors='';child.stderr.on('data',v=>{errors+=v;});
 let response;for(let n=0;n<50;n++){if(child.exitCode!==null)throw Error('Runtime stopped: '+errors);try{response=await fetch('http://127.0.0.1:52913/');break;}catch{await new Promise(r=>setTimeout(r,100));}}
 assert.ok(response,'Runtime startup');assert.equal(response.status,200,errors);const data=await response.json();
 assert.equal(data.created.checkout_url,'https://checkout.stripe.com/g/pay/cs_test_native#synthetic');assert.equal(data.canonical.state,'paid');assert.equal(data.canonical.payment_intent_amount,3900);
 console.log('PASS native workerd: one trusted AUD39 create, bound native fetch receiver, Stripe g/pay URL, canonical session/PI/refunds. Provider is mocked; no external request.');
}finally{if(child){child.kill();await new Promise(r=>child.once('close',r));}await rm(dir,{recursive:true,force:true});}
