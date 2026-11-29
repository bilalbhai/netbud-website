import test from 'node:test';
import assert from 'node:assert/strict';
import {describeFlag} from '../src/flag-shape.mjs';
import {inspectCloudflareBindings} from '../review/inspect-cloudflare-bindings.mjs';
const id='abcdef12-0000-4000-8000-000000000001';
const base='https://api.cloudflare.com/client/v4/accounts/5f9b0457d320a612a9ee70b75d181328/pages/projects/netbud-staging';
const binding=value=>({REVOLUT_SANDBOX_APPROVED:{type:'plain_text',value},
 REVOLUT_MERCHANT_API_KEY:{get value(){throw Error('Unrelated secret must not be inspected');}}});
const reply=result=>({ok:true,json:async()=>({success:true,result})});
function mock(productionValue,activeValue){
 const requests=[];
 return {requests,fetcher:async(url,init)=>{
  assert.equal(init.method,'GET');assert.equal(init.redirect,'error');assert.equal(init.headers.Authorization,'Bearer synthetic-read-token');requests.push(url);
  if(url===base)return reply({name:'netbud-staging',canonical_deployment:{id},latest_deployment:{id},
   deployment_configs:{production:{env_vars:binding(productionValue)},preview:{env_vars:binding('false')}}});
  assert.equal(url,base+'/deployments/'+id);
  return reply({id,project_name:'netbud-staging',environment:'production',url:'https://abcdef12.netbud-staging.pages.dev',latest_stage:{status:'success'},env_vars:binding(activeValue)});
 }};
}
test('safe classifier distinguishes false, whitespace, quotes, case and invisible format characters without echoing values',()=>{
 assert.equal(describeFlag('false').equalsFalse,true);
 assert.equal(describeFlag('true\r\n').length,6);assert.equal(describeFlag('true\r\n').trimEqualsTrue,true);
 assert.equal(describeFlag('true\u200b').trimEqualsTrue,false);assert.equal(describeFlag('true\u200b').stripFormatTrimEqualsTrue,true);
 assert.equal(describeFlag('true\u200b').hasControlOrFormat,true);
 assert.equal(describeFlag('"true"').quotedTrue,true);
 assert.equal(describeFlag('TRUE').trimLowercaseEqualsTrue,true);
 assert.equal(describeFlag(true).equalsTrue,false);
 assert.equal(JSON.stringify(describeFlag('PRIVATE_SENTINEL')).includes('PRIVATE_SENTINEL'),false);
});
test('read-only metadata comparison separates saved Production and canonical-deployment bindings',async()=>{
 const fixture=mock('true','false');const result=await inspectCloudflareBindings({token:'synthetic-read-token',fetcher:fixture.fetcher});
 assert.equal(fixture.requests.length,2);assert.equal(result.production.equalsTrue,true);
 assert.equal(result.activeDeployment.equalsFalse,true);assert.equal(result.productionValueMatchesDeployment,false);
 assert.equal(result.canonicalDeploymentId,id);assert.equal(result.deploymentSucceeded,true);
 assert.equal(JSON.stringify(result).includes('synthetic-read-token'),false);
});
test('metadata classification safely identifies invisible characters, lookalike names and matching bindings',async()=>{
 const fixture=mock('true\u200b','true\u200b');const result=await inspectCloudflareBindings({token:'synthetic-read-token',fetcher:fixture.fetcher});
 assert.equal(result.productionValueMatchesDeployment,true);assert.equal(result.activeDeployment.equalsTrue,false);
 assert.equal(result.activeDeployment.stripFormatTrimEqualsTrue,true);assert.equal(result.activeDeployment.length,5);
 const initial=mock('true','true');const fetcher=async(url,init)=>{
  const response=await initial.fetcher(url,init);const data=await response.json();
  if(url===base)data.result.deployment_configs.production.env_vars['REVOLUT_SANDBOX_APPROVED\u200b']={type:'plain_text',value:'PRIVATE_SENTINEL'};
  return {ok:true,json:async()=>data};
 };
 const names=await inspectCloudflareBindings({token:'synthetic-read-token',fetcher});
 assert.equal(names.production.lookalikeBindingNamePresent,true);assert.equal(JSON.stringify(names).includes('PRIVATE_SENTINEL'),false);
 const hidden=mock('true','true');
 const secret=await inspectCloudflareBindings({token:'synthetic-read-token',fetcher:async(url,init)=>{
  const data=await (await hidden.fetcher(url,init)).json();
  if(url!==base)data.result.env_vars.REVOLUT_SANDBOX_APPROVED={type:'secret_text',get value(){throw Error('Never inspect encrypted binding values');}};
  return {ok:true,json:async()=>data};
 }});
 assert.equal(secret.activeDeployment.valueVisible,false);assert.equal(secret.productionValueMatchesDeployment,null);
});
test('metadata reader requires private read access and refuses wrong targets or provider error disclosure',async()=>{
 await assert.rejects(inspectCloudflareBindings({fetcher:()=>{throw Error('Must not fetch');}}),/cloudflare_read_access_required/);
 await assert.rejects(inspectCloudflareBindings({token:'synthetic-read-token',fetcher:async()=>Response.json({success:true,result:{name:'other-project'}})}),/cloudflare_project_mismatch/);
 await assert.rejects(inspectCloudflareBindings({token:'synthetic-read-token',fetcher:async()=>Response.json({secret:'PRIVATE_SENTINEL'},{status:403})}),/^Error: cloudflare_read_denied_403$/);
});
