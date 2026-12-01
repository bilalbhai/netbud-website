import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../public/customer-payments.js',import.meta.url),'utf8'),oid='10000000-0000-4000-8000-000000000001';
function harness({history=[],url='https://checkout.stripe.com/c/pay/cs_live_synthetic',livemode=true,failCreate=false}={}){
 const calls=[],navigations=[],storage=new Map(),window={location:{assign:value=>navigations.push(value)}};
 const context=vm.createContext({window,document:{getElementById:()=>null},URL,crypto,AbortSignal,Intl,sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},fetch:async(path,options)=>{calls.push({path,options,data:JSON.parse(options.body)});return path.endsWith('/status')?Response.json(history):failCreate?Response.json({error:'provider_outcome_uncertain'},{status:503}):Response.json({livemode,checkout_url:url,state:'open'});}});
 vm.runInContext(source,context);return{api:window.NetBudCustomerPayments,calls,navigations,storage};
}
test('customer payment click checks recorded state first, sends no browser totals or credentials and uses a stable retry key',async()=>{
 const h=harness();await h.api.start(oid);assert.equal(h.calls.length,2);assert.ok(h.calls[0].path.endsWith('/status'));assert.ok(h.calls[1].path.endsWith('/checkout'));
 assert.deepEqual(h.calls[1].data,{order_id:oid,purpose:'balance'});assert.equal(h.calls[1].options.credentials,'same-origin');assert.equal(h.calls[1].options.headers.Authorization,undefined);
 const key=h.calls[1].options.headers['Idempotency-Key'];await h.api.start(oid);assert.equal(h.calls[3].options.headers['Idempotency-Key'],key);assert.equal(h.navigations.length,2);
 assert.ok([...h.storage.keys()].every(k=>!k.includes('email')&&!k.includes('token')));
});
test('uncertain/creating/pending records stop checkout creation; double click cannot issue a second payment request',async()=>{
 for(const state of ['creating','uncertain','pending']){const h=harness({history:[{state}]});await assert.rejects(h.api.start(oid),/pending/);assert.equal(h.calls.length,1);assert.equal(h.navigations.length,0);}
 const h=harness();await Promise.all([h.api.start(oid),h.api.start(oid)]);assert.equal(h.calls.filter(c=>c.path.endsWith('/checkout')).length,1);
});
test('customer cannot navigate to test, wrong-host, credentialed or mismatched Stripe checkout destinations',async()=>{
 for(const options of [{livemode:false},{url:'https://checkout.stripe.com/c/pay/cs_test_synthetic'},{url:'https://checkout.stripe.com.evil.invalid/c/pay/cs_live_synthetic'},{url:'https://user@checkout.stripe.com/c/pay/cs_live_synthetic'},{url:'http://checkout.stripe.com/c/pay/cs_live_synthetic'}]){const h=harness(options);await assert.rejects(h.api.start(oid),/destination/);assert.equal(h.navigations.length,0);}
});
test('recorded status and failed creation never retry, create another intent or claim payment completion',async()=>{
 const h=harness({failCreate:true});await assert.rejects(h.api.start(oid),/pending/);assert.equal(h.calls.filter(c=>c.path.endsWith('/checkout')).length,1);assert.equal(h.navigations.length,0);
 const status=harness();await status.api.check(oid);assert.equal(status.calls.length,1);assert.ok(status.calls[0].path.endsWith('/status'));await assert.rejects(status.api.start('not-an-order'),/reference/);assert.equal(status.calls.length,1);
});
