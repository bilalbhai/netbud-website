import test from 'node:test';
import assert from 'node:assert/strict';
import {supabaseRepository} from '../src/repository.mjs';

test('reviewed LIVE payment and protected owner RPCs reach the real repository transport',async()=>{
 const calls=[];
 const env={SUPABASE_URL:'https://qaydlwohoeumjxbsihcf.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'synthetic-only'};
 const repo=supabaseRepository(env,async(url,options)=>{calls.push({url,options});return Response.json({recorded:true});});
 for(const name of ['netbud_stripe_live','netbud_stripe_live_history','netbud_stripe_dispute_review']){
  assert.deepEqual(await repo.rpc(name,{p_action:'status'}),{recorded:true});
  const call=calls.at(-1);assert.equal(call.url,env.SUPABASE_URL+'/rest/v1/rpc/'+name);
  assert.equal(call.options.method,'POST');assert.equal(call.options.headers.apikey,'synthetic-only');
 }
 assert.equal(calls.length,3);
 for(const name of ['netbud_stripe_live_before_review','netbud_stripe_live;drop table','netbud_stripe_live/other'])await assert.rejects(repo.rpc(name),/Unknown operation/);
 assert.equal(calls.length,3);
});

test('modern server API keys use apikey without being misrepresented as bearer JWTs',async()=>{
 const key='sb_secret_synthetic_not_a_real_key';let requests=0;
 const repo=supabaseRepository({SUPABASE_URL:'https://qaydlwohoeumjxbsihcf.supabase.co',SUPABASE_SERVICE_ROLE_KEY:key},async(url,options)=>{
  requests++;assert.equal(options.headers.apikey,key);assert.equal(options.headers.Authorization,undefined);
  assert.ok(url.endsWith('/netbud_maintenance'));return Response.json({checked:true});
 });
 assert.deepEqual(await repo.rpc('netbud_maintenance'),{checked:true});assert.equal(requests,1);
});
