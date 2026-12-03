import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {database,actors,order} from './database.mjs';
import {StripeTest} from '../src/stripe.mjs';
test('current Stripe g/pay hosted URL is accepted only for the bound test session and exact HTTPS host',async()=>{
 const f=await database();try{
  for(const file of ['019_stripe_test.sql','020_stripe_hosted_url.sql'])await f.db.exec(await readFile(new URL('../review/'+file,import.meta.url),'utf8'));
  const o=await f.repo.rpc('netbud_create',{p_body:order(),p_key:crypto.randomUUID(),p_hash:'fixture'});
  await f.repo.rpc('netbud_update',{p_actor:actors.owner,p_order:o.id,p_status:'accepted'});
  const a=await f.repo.rpc('netbud_stripe',{p_action:'reserve',p_actor:actors.owner,p_data:{order_id:o.id,purpose:'balance',key:crypto.randomUUID(),hash:'fixture'}});
  const s={id:'cs_test_synthetic',object:'checkout.session',mode:'payment',livemode:false,currency:'aud',amount_total:3900,metadata:{netbud_payment_attempt:a.id,netbud_order:o.id},url:'https://checkout.stripe.com/g/pay/cs_test_synthetic#fidnandh%2Fsynthetic'};
  const env={ENVIRONMENT:'staging',APP_ORIGIN:'https://netbud-staging.pages.dev',STRIPE_TEST_APPROVED:'true',STRIPE_SECRET_KEY:'sk_test_synthetic'};
  const accepted=await new StripeTest(env,async()=>Response.json(s)).create(a,env.APP_ORIGIN);
  for(const checkout_url of [s.url.replace('https:','http:'),s.url.replace('.com/','.com.evil.invalid/'),s.url.replace('.com/','.com:443/'),s.url.replace('cs_test_','cs_live_'),s.url.replace('/g/pay/','/arbitrary/'),s.url.replace('#','?redirect=evil#')])await assert.rejects(f.repo.rpc('netbud_stripe',{p_action:'bind',p_data:{attempt_id:a.id,...accepted,checkout_url}}));
  await f.repo.rpc('netbud_stripe',{p_action:'bind',p_data:{attempt_id:a.id,...accepted}});
  assert.equal((await f.db.query('select checkout_url from netbud.stripe_attempts')).rows[0].checkout_url,s.url);
 }finally{await f.db.close();}
});
