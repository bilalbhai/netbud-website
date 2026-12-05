// Frontend contract tests only. All Auth, order history and Stripe APIs are mocked.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {buildStaging} from '../build.mjs';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const ownerSource=await readFile(new URL('../public/sandbox-payments.js',import.meta.url),'utf8');
const guestSource=await readFile(new URL('../public/payment.js',import.meta.url),'utf8');
const accountSource=await readFile(new URL('../public/customer-payments.js',import.meta.url),'utf8');
const order='10000000-0000-4000-8000-000000000001';
const stripeUrl='https://checkout.stripe.com/c/pay/cs_test_synthetic123?prefilled=true#StripeGeneratedFragment';
const history=()=>Response.json({orders:[{id:order,reference:'NB-TEST'}],csrf:'synthetic-csrf'});
test('customer deposit sends only the order, purpose and item with its own stable retry key',async()=>{
 const item='10000000-0000-4000-8000-000000000042',calls=[],storage=new Map(),window={};
 vm.runInNewContext(accountSource,{window,document:{getElementById:()=>null},crypto,AbortSignal,URL,
  sessionStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)},
  fetch:async(url,request)=>{calls.push([url,request]);return url.endsWith('/status')?Response.json([]):Response.json({checkout_url:null},{status:202});}
 });
 const start=window.NetBudCustomerPayments.start;
 await assert.rejects(start(order,'620221401','invalid'),/unavailable/);
 assert.equal(calls.length,0);
 await assert.rejects(start(order,'620221401',item),/pending/);
 await assert.rejects(start(order,'620221401',item),/pending/);
 await assert.rejects(start(order,'620221401'),/pending/);
 assert.deepEqual(JSON.parse(calls[1][1].body),{order_id:order,purpose:'deposit',item_id:item});
 assert.equal(calls[1][1].headers['Idempotency-Key'],calls[3][1].headers['Idempotency-Key']);
 assert.notEqual(calls[1][1].headers['Idempotency-Key'],calls[5][1].headers['Idempotency-Key']);
});
function setup(source,{path='/admin/payments/',hostname='netbud-staging.pages.dev',respond}={}){
 const nodes={},calls=[],redirects=[],buttons=[{disabled:false},{disabled:false}];
 function node(id){return nodes[id]||=( {value:'',textContent:'',hidden:false,disabled:false,children:[],append(value){this.children.push(value);},replaceChildren(){this.children=[];},querySelectorAll(){return buttons;}} );}
 node('order').value=order;node('purpose').value='balance';node('reference').value='nb-test';
 const window={location:{pathname:path,hostname,search:'?status=paid&session_id=untrusted-query',assign:url=>redirects.push(url)},NetBudStaff:{accessToken:async()=> 'synthetic-owner-token',token:()=> 'synthetic-owner-token',bind:()=>{},logout:async()=>{}}};
 const context={window,document:{getElementById:node,createElement:()=>node(randomUUID())},Intl,URL,crypto,AbortSignal,fetch:async(url,init)=>{calls.push({url,init});return respond(url,init,calls.length);}};
 vm.runInNewContext(source,context);
 return {nodes,calls,redirects,submit:(action='checkout')=>node(source===ownerSource?'payment-form':'payment-status').onsubmit({preventDefault(){},submitter:{value:action}}),status:()=>node('status').onclick()};
}
test('owner uses Stripe endpoint and only trusted server identifiers, with query/fragment checkout URL support',async()=>{
 const f=setup(ownerSource,{respond:async()=>Response.json({checkout_url:stripeUrl,livemode:false})});
 await f.submit();assert.deepEqual(f.redirects,[stripeUrl]);assert.equal(f.calls[0].url,'/api/admin/stripe/checkout');
 assert.deepEqual(JSON.parse(f.calls[0].init.body),{order_id:order,purpose:'balance'});assert.equal(f.calls[0].init.headers.Authorization,'Bearer synthetic-owner-token');
 assert.ok(f.calls[0].init.headers['Idempotency-Key']);assert.equal(f.calls[0].init.credentials,'same-origin');
});
test('owner retry keeps the same idempotency key and pending response never redirects',async()=>{
 const f=setup(ownerSource,{respond:async()=>Response.json({checkout_url:null,state:'creating',livemode:false},{status:202})});
 await f.submit();await f.submit();assert.equal(f.calls[0].init.headers['Idempotency-Key'],f.calls[1].init.headers['Idempotency-Key']);assert.equal(f.redirects.length,0);assert.match(f.nodes.feedback.textContent,/awaiting server verification/);
});
test('rapid owner duplicate submit issues one API call',async()=>{
 let finish;const f=setup(ownerSource,{respond:()=>new Promise(resolve=>{finish=()=>resolve(Response.json({checkout_url:null,livemode:false},{status:202}));})});
 const first=f.submit();await f.submit();assert.equal(f.calls.length,1);finish();await first;
});
test('Stripe redirects reject wrong host, credentials, port, protocol, missing mode and mode mismatch',async()=>{
 const bad=[['https://sandbox-checkout.revolut.com/payment-link/'+randomUUID(),false],['https://checkout.stripe.com.evil.test/c/pay/cs_test_abc',false],['http://checkout.stripe.com/c/pay/cs_test_abc',false],['https://user@checkout.stripe.com/c/pay/cs_test_abc',false],['https://checkout.stripe.com:444/c/pay/cs_test_abc',false],['https://checkout.stripe.com/c/pay/cs_live_abc',false],[stripeUrl,undefined],['https://checkout.stripe.com/c/pay/cs_live_abc',true]];
 for(const [checkout_url,livemode] of bad){const f=setup(ownerSource,{respond:async()=>Response.json({checkout_url,livemode})});await f.submit();assert.equal(f.redirects.length,0);assert.equal(f.nodes.feedback.textContent,'Unexpected checkout destination.');}
 const future=setup(ownerSource,{hostname:'netbud.com.au',respond:async()=>Response.json({checkout_url:'https://checkout.stripe.com/c/pay/cs_live_abc',livemode:true})});await future.submit();assert.equal(future.redirects.length,1);
});
test('recorded owner status is Stripe-only; unknown or raw complete state does not become paid',async()=>{
 const f=setup(ownerSource,{respond:async()=>Response.json(['open','complete','paid','refunded','<img src=x>'].map(state=>({id:randomUUID(),state,amount_cents:3900,refunded_cents:state==='refunded'?3900:0,livemode:false})))});
 await f.status();assert.equal(f.calls[0].url,'/api/admin/stripe/status');assert.equal(f.calls[0].init.headers['Idempotency-Key'],undefined);
 const text=f.nodes.results.children.map(p=>p.textContent);assert.match(text[0],/Stripe test.*Awaiting payment.*39/);assert.match(text[1],/Awaiting payment verification/);assert.match(text[2],/Payment confirmed/);assert.match(text[3],/Refund recorded/);assert.equal(text[4].includes('<img'),false);
});
test('guest checkout requires verified history and CSRF and preserves retry key',async()=>{
 const f=setup(guestSource,{path:'/payment/',respond:async url=>url.endsWith('/orders')?history():Response.json({checkout_url:stripeUrl,livemode:false})});
 await f.submit();await f.submit();assert.equal(f.calls.length,4);assert.deepEqual(f.redirects,[stripeUrl,stripeUrl]);
 const first=f.calls[1],second=f.calls[3];assert.equal(first.url,'/api/ordering/payments/checkout');assert.equal(first.init.headers['X-CSRF-Token'],'synthetic-csrf');assert.equal(first.init.headers['Idempotency-Key'],second.init.headers['Idempotency-Key']);assert.deepEqual(JSON.parse(first.init.body),{order_id:order,purpose:'balance'});
});
test('unverified or cross-customer guest cannot send a checkout request',async()=>{
 for(const response of [Response.json({error:'verification_required'},{status:401}),Response.json({orders:[{id:randomUUID(),reference:'NB-OTHER'}],csrf:'synthetic-csrf'}),Response.json({orders:[{id:order,reference:'NB-TEST'}]})]){
  const f=setup(guestSource,{path:'/payment/',respond:async()=>response});await f.submit();assert.equal(f.calls.length,1);assert.equal(f.redirects.length,0);
 }
});
test('success/cancel paths and query values never perform lookup, mark paid or create automatically',async()=>{
 for(const route of ['/payment/success/','/payment/cancel/']){const f=setup(guestSource,{path:route,respond:async()=>{throw Error('No automatic request allowed');}});assert.equal(f.calls.length,0);assert.equal(f.redirects.length,0);assert.equal(f.nodes['return-copy'].textContent.includes('confirmed'),false);assert.match(f.nodes['return-copy'].textContent,/does not confirm|No payment outcome/);}
});
test('guest status displays only recorded Stripe result and never retries checkout',async()=>{
 const f=setup(guestSource,{path:'/payment/success/',respond:async url=>url.endsWith('/orders')?history():Response.json([{id:randomUUID(),state:'open',amount_cents:3900,refunded_cents:0,livemode:false}])});
 await f.submit('status');assert.equal(f.calls[1].url,'/api/ordering/payments/status');assert.equal(f.calls[1].init.headers['Idempotency-Key'],undefined);assert.equal(f.redirects.length,0);assert.match(f.nodes.results.children[0].textContent,/Stripe test.*Awaiting payment/);
});
test('guest malformed response does not expose raw JSON/provider details',async()=>{
 const f=setup(guestSource,{path:'/payment/',respond:async()=>new Response('PRIVATE_EMAIL@example.test malformed')});await f.submit();assert.equal(f.nodes.feedback.textContent.includes('PRIVATE_EMAIL'),false);assert.equal(f.redirects.length,0);
});
test('staging package ships Stripe-only payment pages and truthful noindex success/cancel routes',async()=>{
 const root=fileURLToPath(new URL('../../',import.meta.url));const bundle=await buildStaging(path.join(root,'.cache','stripe-ui-'+randomUUID()));
 for(const destination of ['admin/payments/index.html','admin/payments.js','payment/index.html','payment/success/index.html','payment/cancel/index.html','payment/payment.js']){
  assert.ok(bundle.manifest.some(f=>f.path===destination));const contents=await readFile(path.join(bundle.publicDir,destination),'utf8');assert.doesNotMatch(contents,/revolut|payment-link\//i);assert.match(contents,/Stripe|stripe/);if(destination.endsWith('.html'))assert.match(contents,/noindex,nofollow/);
 }
 assert.ok(bundle.manifest.every(f=>!f.path.startsWith('backend/')&&!f.path.startsWith('docs/')));
});
