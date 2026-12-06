import test from 'node:test';
import assert from 'node:assert/strict';
import {dispatchLaunchMail,renderMail,ResendSender} from '../src/launch-email.mjs';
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
test('quotation email has a NetBud HTML signature, the original account link and a plain-text fallback',async()=>{
 const message={message_type:'personal_order_email',recipient:mail.to};
 const documentId='54399599-e370-4b60-a738-8f1c4c9a0c16';
 const accountUrl=`https://www.netbud.com.au/account/#document=${documentId}`;
 const context={production:true,reference:'620000123',owner_message:{subject:'Your NetBud document NB-Q-123',
  body:`Review your quotation in My Account at ${accountUrl}\n<script>untrusted</script>\n\nKind regards,\nNetBud\n0425 714 451 | sales@netbud.com.au\nhttps://www.netbud.com.au`}};
 const outgoing=renderMail(message,context);
 assert.ok(outgoing.html.includes(`href="${accountUrl}"`));
 assert.ok(outgoing.html.includes('Bilal Zafar'));
 assert.match(outgoing.html, /<table class="netbud-signature-card"[^>]*width="100%" align="center"[^>]*max-width:560px;margin:0 auto/);
 assert.match(outgoing.html, /@media only screen and \(max-width:510px\)/);
 assert.match(outgoing.html, /@media \(prefers-color-scheme:dark\)/);
 assert.match(outgoing.html, /Founder &amp; Developer/);
 assert.ok(outgoing.html.includes('mailto:sales@netbud.com.au'));
 assert.ok(outgoing.html.includes('tel:+61425714451'));
 assert.match(outgoing.html, /<img[^>]*netbud-email-logo\.png" width="126" alt="NetBud"[^>]*height:auto/);
 assert.ok(outgoing.html.includes('&lt;script&gt;untrusted&lt;/script&gt;'));
 assert.ok(!outgoing.html.includes('<script>'));
 assert.ok(outgoing.text.includes(accountUrl));
 assert.match(outgoing.text, /Founder & Developer/);
 assert.equal(outgoing.text.split('sales@netbud.com.au').length,2);
 assert.match(renderMail(message,{...context,owner_message:{...context.owner_message,subject:'Your NetBud document NB-I-123'}}).html,/Founder &amp; Developer/);
 const id=crypto.randomUUID();
 const provider=sender(async(_url,init)=>{
  const body=JSON.parse(init.body);
  assert.equal(body.html,outgoing.html);
  assert.equal(body.text,outgoing.text);
  return Response.json({id});
 });
 assert.deepEqual(await provider.send(outgoing,'synthetic-html-quote'),{outcome:'accepted',id});
});
test('customer notices use the same sales signature and legacy title is removed from authored mail',()=>{
 const context={production:true,reference:'620000123',account_url:'https://www.netbud.com.au/account/',
  payment:{verified:true,amount_cents:3900},quote:{version:1,amount_cents:3900,scope:'Synthetic',valid_until:'20 December 2026'},
  draft:{body:'See https://www.netbud.com.au/account/.'},
  owner_message:{subject:'Your project update',body:'Your preview is ready.\r\nOWNER, NETBUD\r\n'}};
 for(const type of ['personal_customer_email','order_received','order_accepted','order_cancelled','order_completed','quote_prepared',
  'request_payment','request_artwork','order_update','tracking_details','artwork_retention','payment_received','payment_refunded','payment_dispute']){
  const output=renderMail({message_type:type,recipient:mail.to},context);
  assert.match(output.html,/mailto:sales@netbud\.com\.au/);
  assert.match(output.html,/Web Development · NFC Solutions · Digital Services/);
  assert.match(output.text,/Your mate for everything digital\.$/);
  assert.doesNotMatch(output.text+output.html,/owner, netbud/i);
 }
 for(const type of ['email_otp','owner_order_received','delivery_check']){
  const internal=renderMail({message_type:type,recipient:'sales@netbud.com.au'},context,'12345678');
  assert.equal(internal.html,undefined);
  assert.doesNotMatch(internal.text,/Founder & Developer/);
 }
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
