import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';

test('Refresh UI only calls status and distinguishes provider-checked from missing-provider states',async()=>{
 const source=await readFile(new URL('../public/sandbox-payments.js',import.meta.url),'utf8');
 for(const [state,lookup,expected] of [
  ['pending','checked','Provider status checked for 1'],
  ['uncertain','checked','Provider status checked for 1'],
  ['completed','checked','Provider status checked for 1'],
  ['uncertain','missing_provider_order','Provider status could not be checked'],
  ['pending','not_checked','Provider status was not checked']
 ]){
  const elements=new Map();const get=id=>{if(!elements.has(id))elements.set(id,{value:'synthetic-order',disabled:false,children:[],replaceChildren(){this.children=[];},append(p){this.children.push(p);}});return elements.get(id);};
  const calls=[];
  const context=vm.createContext({document:{getElementById:get,createElement:()=>({})},window:{
   NetBudStaff:{bind(){},token:()=> 'synthetic-auth'},location:{assign(){throw Error('Refresh must not redirect');}}
  },fetch:async(url,options)=>{
   calls.push(url);assert.equal(url,'/api/admin/revolut/status');assert.equal(options.method,'POST');
   assert.equal(options.headers['Idempotency-Key'],undefined);
   return Response.json([{state,provider_lookup:lookup,amount_cents:3900,refunded_cents:0}]);
  }});
  vm.runInContext(source,context);
  await get('status').onclick();
  assert.equal(calls.length,1);assert.ok(get('feedback').textContent.includes(expected));
  assert.ok(get('results').children[0].textContent.includes(state));
  assert.equal(get('feedback').textContent.includes('Canonical Sandbox status checked.'),false);
  if(lookup==='missing_provider_order')assert.ok(get('feedback').textContent.includes('Do not create another payment.'));
 }
});
