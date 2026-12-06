import test from 'node:test';
import assert from 'node:assert/strict';
import {dispatchLaunchMail,ResendSender} from '../src/launch-email.mjs';
import {createTurnstile} from '../src/bot-protection.mjs';
const mail={to:'transport@example.test',subject:'NetBud | Synthetic transport test',text:'Synthetic only'};
const sender=fetcher=>new ResendSender({enabled:true,domainVerified:true,ownerApproved:true,apiKey:'synthetic-only',allowedRecipients:[mail.to],fetcher});
test('Resend native-like fetch receives global receiver and manual redirects with one request',async()=>{
 let calls=0;const id=crypto.randomUUID();
 async function nativeLikeFetch(url,init){
  assert.equal(this,globalThis);calls++;assert.equal(url,'https://api.resend.com/emails');
  assert.equal(init.method,'POST');assert.equal(init.redirect,'manual');assert.equal(init.headers['Idempotency-Key'],'test-stable-key');
  return Response.json({id});
 }
 assert.deepEqual(await sender(nativeLikeFetch).send(mail,'test-stable-key'),{outcome:'accepted',id});assert.equal(calls,1);
});
test('Resend redirect cannot be interpreted as acceptance or automatically followed/retried',async()=>{
 let calls=0;const provider=sender(async(url,init)=>{
  calls++;assert.equal(init.redirect,'manual');return new Response(null,{status:302,headers:{Location:'https://example.invalid/leak'}});
 });
 assert.deepEqual(await provider.send(mail,'same-key'),{outcome:'uncertain'});assert.equal(calls,1);
});
test('verified document mail renders one temporary PDF and refuses a different recipient',async()=>{
 let calls=0,finishes=[];const id=crypto.randomUUID(),origin='https://www.netbud.com.au';
 const context={production:true,reference:'620000123',owner_message:{subject:'Your NetBud document NB-I-1',body:'View your NetBud document.'},
  financial_document:{kind:'invoice',template_version:1,reference:'NB-I-1',issued_at:'2026-12-06T01:00:00Z',
   customer:{name:'Synthetic Buyer',email:mail.to},order_reference:'620000123',total_cents:3900,
   items:[{name:'Synthetic design',amount_cents:3900}]}};
 const provider=sender(async(url,init)=>{
  calls++;assert.equal(url,'https://api.resend.com/emails');
  const body=JSON.parse(init.body);
  assert.deepEqual(body.to,[mail.to]);
  assert.equal(body.attachments[0].filename,'nb-i-1.pdf');
  assert.match(atob(body.attachments[0].content),/^%PDF-1\.7/);
  assert.equal(body.attachments[0].content_type,'application/pdf');
  return Response.json({id});
 });
 const repo={rpc:async(action,args)=>{
  if(action==='netbud_launch_claim')return {id,lease_token:id,message_type:'personal_order_email',recipient:mail.to};
  if(action==='netbud_launch_context')return context;
  if(action==='netbud_launch_finish_recorded'){finishes.push(args.p_outcome);return true;}
  throw Error('Unexpected operation: '+action);
 }};
 const options={repo,sender:provider,enabled:true,publicOrigin:origin,recordDelivery:true};
 await dispatchLaunchMail(options);
 assert.equal(calls,1);
 context.financial_document.customer.email='different@example.test';
 await dispatchLaunchMail(options);
 assert.equal(calls,1);
 assert.deepEqual(finishes,['accepted','failed']);
});
test('Turnstile secret POST never follows redirects or consumes bot proof on a redirect',async()=>{
 let calls=0,consumed=0;
 const verify=createTurnstile({secret:'synthetic-only',hostname:'netbud-staging.pages.dev',repo:{rpc:async()=>{consumed++;return true;}},fetcher:async(url,init)=>{
  calls++;assert.equal(url,'https://challenges.cloudflare.com/turnstile/v0/siteverify');assert.equal(init.redirect,'manual');
  return Response.json({success:true,hostname:'netbud-staging.pages.dev',action:'otp',challenge_ts:new Date().toISOString()},{status:302,headers:{Location:'https://example.invalid/leak'}});
 }});
 await assert.rejects(verify('synthetic-token','otp'),e=>e.code==='bot_verification_failed');assert.equal(calls,1);assert.equal(consumed,0);
});
