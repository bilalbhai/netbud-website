// Server-only integration candidate. Nothing imports this from the public website.
import {fail} from './core.mjs';
import {renderFinancialPdf} from './financial-pdf.mjs';
import {withNetbudEmailSignature} from './netbud-email-signature.mjs';
import {applyMailTemplate, editableMailTypes} from '../public/mail-template-format.js';
const enc=new TextEncoder();
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const bytes=s=>Uint8Array.from(s.match(/../g)||[],x=>parseInt(x,16));
async function key(raw){if(!/^[a-f0-9]{64}$/.test(raw||''))throw Error('32-byte transport key required');return crypto.subtle.importKey('raw',bytes(raw),'AES-GCM',false,['encrypt','decrypt']);}
export async function sealOtp(raw,id,code,expires){
 if(!/^\d{8}$/.test(code))throw Error('Invalid OTP');
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(id)},await key(raw),enc.encode(JSON.stringify({code,expires})));
 return {v:1,iv:hex(iv),cipher:hex(cipher)};
}
export async function openOtp(raw,id,payload,now=Date.now()){
 if(payload?.v!==1||!/^[a-f0-9]{24}$/.test(payload.iv)||!/^[a-f0-9]{32,1024}$/.test(payload.cipher))throw Error('Invalid envelope');
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(payload.iv),additionalData:enc.encode(id)},await key(raw),bytes(payload.cipher));
 const value=JSON.parse(new TextDecoder().decode(plain));
 if(!/^\d{8}$/.test(value.code)||!Number.isFinite(value.expires)||value.expires<=now||value.expires>now+300000)throw Error('Expired OTP');
 return value.code;
}
export class DurableOtpDelivery {
 constructor(repo,transportKey,allowEmail=email=>email.endsWith('.test')){this.repo=repo;this.key=transportKey;this.allow=allowEmail;}
 async enqueue({id,email,code,expires}){
  // Recipient comes from the original challenge transaction, never a second browser field.
  if(!this.allow(email))throw Error('Recipient not approved');
  const payload=await sealOtp(this.key,id,code,expires);
  await this.repo.rpc('netbud_launch_attach_otp',{p_id:id,p_payload:payload});
 }
}
const titles={order_received:'Order received',order_accepted:'Order accepted',order_cancelled:'Order cancelled',quote_prepared:'Quote prepared',request_payment:'Payment instructions',request_artwork:'Artwork requested',order_update:'Order update',tracking_details:'Dispatch and tracking',artwork_retention:'Artwork retention notice',email_otp:'Your verification code'};
Object.assign(titles,{owner_order_received:'New order to review',order_completed:'Order completed',payment_received:'Payment received',owner_payment_received:'Verified payment to review',payment_refunded:'Refund recorded',payment_dispute:'Payment review required'});
titles.delivery_check='Authorised email forwarding test';
Object.assign(titles,{owner_quote_accepted:'Customer quote accepted',owner_requirements_received:'Homepage preview requirements received'});
export function renderMail(message,context,code,{includeSignature=true}={}){
 if(message.message_type==='owner_template_test'){
  const test=context?.template_test;
  if(message.recipient!=='bilal@netbud.com.au'||!test?.subject||!test?.body||/[\r\n]/.test(test.subject))throw Error('Invalid owner email test');
  return withNetbudEmailSignature({
   to:message.recipient,subject:'[Test] '+test.subject,text:'This example contains fictional order details.\n\n'+test.body
  });
 }
 if(['personal_order_email','personal_customer_email'].includes(message.message_type)){
  const authored=context?.owner_message;
  if(!context?.production||!authored?.subject||!authored?.body||/[\r\n]/.test(authored.subject))throw Error('Missing composed email context');
  const email={to:message.recipient,subject:authored.subject,text:authored.body};
  if(message.message_type==='personal_customer_email')return withNetbudEmailSignature(email);
  if(!context.reference)throw Error('Missing composed order reference');
  const ref=/^[0-9]{9}$/.test(context.reference)?'#'+context.reference:context.reference;
  return withNetbudEmailSignature(email,ref);
 }
 const title=titles[message.message_type];if(!title)throw Error('Unsupported notification');
 const ref=context?.reference||'';const shownRef=/^\d{9}$/.test(String(ref))?'#'+ref:ref;
 const summary=context?.order;
 const paymentSummary=summary?.payment_summary;
 const fullyPaid=paymentSummary?.state==='paid_and_verified'&&paymentSummary.outstanding_cents===0;
 const awaitingQuote=paymentSummary?.state==='quote_pending';
 let text;
 if(message.message_type==='delivery_check'){
  // Operator-queued delivery checks contain no customer data or access links.
  if(!['sales@netbud.com.au','orders@netbud.com.au','bilal@netbud.com.au'].includes(message.recipient))throw Error('Unsupported delivery-check recipient');
  text='Authorised NetBud email routing check for '+message.recipient+'. Reference NETBUD-DELIVERY-20261203. No payment, customer order or authentication action has been created. No action is required.';
 }else if(message.message_type==='email_otp'){
  if(!/^\d{8}$/.test(code||''))throw Error('Missing code');
  text=`Your NetBud verification code is ${code}. It expires five minutes after the request. Do not share it. If you did not request this, ignore this email.`;
 }else{
  if(!ref)throw Error('Missing order context');
  if(message.message_type==='order_received')text=context.production?'Your order has been recorded. Custom quotes, artwork and production remain subject to review. Payment status is recorded separately.':'Order received — payment instructions will be provided after review.';
  else if(message.message_type==='order_accepted')text=context.production&&!fullyPaid
   ?awaitingQuote?'Your quote request is saved. Review your quote in My Account when it is ready.':'Your order is saved. Complete the outstanding payment to confirm it.'
   :'NetBud has accepted your order. We’ll keep you informed as it progresses and contact you if we need information or artwork.';
  else if(message.message_type==='order_cancelled')text='This order has been cancelled. Please contact NetBud if you have questions. This notification does not confirm a refund or movement of funds.';
  else if(message.message_type==='quote_prepared'){
   if(!context.quote)throw Error('Missing prepared quote');
   text=`Quote version ${context.quote.version}: A$${(context.quote.amount_cents/100).toFixed(2)}\n${context.quote.scope}\nValid until ${context.quote.valid_until}. This is a prepared quote, not evidence of your approval or payment.`;
  }else if(['payment_received','owner_payment_received','payment_refunded','payment_dispute'].includes(message.message_type)){
   const p=context.payment;if(p?.verified!==true||!Number.isSafeInteger(p.amount_cents)||p.amount_cents<1)throw Error('Missing verified financial context');
   const amount=new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(p.amount_cents/100);
   text=message.message_type==='payment_refunded'?`Stripe reports a completed refund of ${amount}. Bank processing times may apply.`:message.message_type==='payment_dispute'?`Stripe reports a dispute for ${amount}. Payment and fulfilment are on hold pending owner review.`:`A payment of ${amount} has been independently verified with Stripe. Order acceptance and artwork/production checks still apply. This acknowledgement is not a tax invoice.`;
  }else if(message.message_type==='owner_order_received')text='A new customer order has been recorded and needs review. Confirm its requirements and payment state in the authorised NetBud workspace before accepting or starting work.';
  else if(message.message_type==='owner_quote_accepted')text='The customer has accepted a specific quote version. Review the recorded approval and outstanding payment in the NetBud owner dashboard. This is not a payment confirmation.';
  else if(message.message_type==='owner_requirements_received')text='Business requirements have been received for this homepage preview. Review them in the NetBud owner dashboard and follow the recorded contact preference.';
  else if(message.message_type==='order_completed')text='NetBud has marked your order completed. View its recorded progress and any supplied tracking in your account. Contact NetBud if you need assistance.';
  else if(message.message_type==='artwork_retention')text='Your temporary artwork is scheduled for deletion 90 days after completion, and no sooner than seven days after this notice is delivered. Contact sales@netbud.com.au if you need a copy or have an unresolved issue. Required financial records are retained separately.';
  else {if(!context.draft?.body)throw Error('Owner-prepared message required');text=context.draft.body;}
  const account=context.production&&['https://netbud.com.au/account/','https://www.netbud.com.au/account/','https://netbud-production.pages.dev/account/'].includes(context.account_url)?context.account_url:null;
  const owner=message.message_type.startsWith('owner_');
  if(message.message_type==='order_received'&&context.production){
   const lines=[awaitingQuote?'Your quote request is saved. Review your quote in My Account when it is ready.'
    :'Your order is saved. Complete payment to confirm it.'];
   if(fullyPaid)lines[0]='Payment received — independently verified. We’ll review your order within the next 24 hours.';
   for(const item of summary?.items||[])lines.push(item.quantity+' × '+item.name);
   if(Number.isSafeInteger(summary?.total_cents)&&!awaitingQuote)lines.push('Total: '+new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(summary.total_cents/100));
   if(fullyPaid){
    if(summary.delivery==='pickup')lines.push('Local Pickup — Westfield Parramatta Area, NSW 2150. We’ll email private collection details after your order is ready.');
    if(summary.delivery==='shipping')lines.push('We’ll email dispatch details when your order ships.');
    lines.push('Send Us Your Artwork: email orders@netbud.com.au with Order '+shownRef+', or send it via WhatsApp: https://wa.me/61425714451?text='+encodeURIComponent('Artwork for Order '+shownRef));
   }
   text=lines.join('\n\n');
  }
  if(context.production&&message.message_type==='payment_received'&&fullyPaid)text='Your order is confirmed and paid in full. '+text;
  text=`Order ${shownRef}\n\n${text}\n\n`+(account?owner?`Review in your NetBud owner dashboard: ${account.replace('/account/','/admin/')}`:`View the recorded order in your NetBud account: ${account}`:context.production?'View your recorded order through your NetBud account when available.':'View recorded progress through NetBud order tracking once it is activated. No online payment link is issued by this system.');
 }
 const isOrderNotice=message.message_type==='order_received'||message.message_type==='order_accepted';
 const pendingNotice=context?.production&&isOrderNotice&&!fullyPaid;
 const subjectTitle=pendingNotice?(awaitingQuote?'Quote request saved':'Order saved · awaiting payment')
  :context?.production&&message.message_type==='payment_received'&&fullyPaid?'Order confirmed · paid in full':title;
 const email={to:message.recipient,subject:`NetBud | ${subjectTitle}${ref?' | '+shownRef:''}`,text};
 const rendered=!pendingNotice&&context?.mail_template&&Object.hasOwn(editableMailTypes,message.message_type)
  ?applyMailTemplate(context.mail_template,shownRef,email):email;
 if(!includeSignature||!context?.production||message.message_type.startsWith('owner_')||
   ['delivery_check','email_otp'].includes(message.message_type))return rendered;
 return withNetbudEmailSignature(rendered);
}
export function previewCustomerMail(kind,template){
 if(!Object.hasOwn(editableMailTypes,kind))fail(400,'invalid_input');
 const workflow={
  pickup_scheduled:['Pickup appointment for NetBud order 620221401','Pickup arranged for 19 December at 2 pm Sydney time. Sign in to review your collection instructions.'],
  delivery_confirmed:['Delivery confirmed for NetBud order 620221401','NetBud recorded delivery of your shipment on 20 December. Tracking number: EXAMPLE123.'],
  website_project_update:['Website project update · NetBud order 620221401','Your website is ready for review. Sign in at https://www.netbud.com.au/account/#projects to open the shared preview.']
 }[kind];
 if(workflow){
  const email={to:'example@example.test',subject:workflow[0],text:workflow[1]};
  return template?applyMailTemplate(template,'620221401',email):email;
 }
 return renderMail({message_type:kind,recipient:'example@example.test'},{
  reference:'620221401',production:true,account_url:'https://www.netbud.com.au/account/',
  order:{delivery:'shipping',items:[{quantity:1,name:'Example business card'}],total_cents:5599,payment_summary:{state:'paid_and_verified',outstanding_cents:0}},
  quote:{version:1,amount_cents:25000,scope:'Example website design and development',valid_until:'20 December 2026'},
  draft:{body:kind==='tracking_details'?'Your example order has been dispatched. Sign in to view tracking.':'Please reply with your artwork when ready.'},
  ...(template?{mail_template:template}:{})
 },undefined,{includeSignature:false});
}
export class MockLaunchSender {
 constructor(){this.messages=new Map();this.real=false;}
 async send(mail,dedupe){this.messages.set(dedupe,{...mail});return {outcome:'accepted',id:'mock-'+dedupe};}
}
export class ResendSender {
 constructor({enabled=false,domainVerified=false,ownerApproved=false,apiKey,allowedRecipients=[],publicRecipients=false,fetcher=fetch}){
  // Workers' native fetch is receiver-sensitive. An instance-method invocation
  // must retain the global receiver, just like the Merchant transport.
  this.real=true;this.enabled=enabled&&domainVerified&&ownerApproved;this.apiKey=apiKey;this.allow=new Set(allowedRecipients);this.publicRecipients=publicRecipients;this.fetcher=fetcher.bind(globalThis);
 }
 async send(mail,dedupe,{diagnostics=false}={}){
  const publicRecipient=this.publicRecipients&&/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(mail.to||'')&&!mail.to.endsWith('.test');
  if(!this.enabled||!this.apiKey||(!this.allow.has(mail.to)&&!publicRecipient))throw Error('Real sending not authorised');
  if(/[\r\n]/.test(mail.to+mail.subject)||!dedupe||dedupe.length>200)throw Error('Invalid message');
  let r;try{r=await this.fetcher('https://api.resend.com/emails',{method:'POST',redirect:'manual',headers:{Authorization:`Bearer ${this.apiKey}`,'Content-Type':'application/json','Idempotency-Key':dedupe},body:JSON.stringify({from:'NetBud <noreply@netbud.com.au>',reply_to:'sales@netbud.com.au',to:[mail.to],subject:mail.subject,text:mail.text,...(mail.html?{html:mail.html}:{}),...(mail.attachment?{attachments:[mail.attachment]}:{})}),signal:AbortSignal.timeout(5000)});}catch{return {outcome:'uncertain'};}
  // Never forward a server credential/mail body to a redirect destination or
  // infer whether a provider accepted a message from a redirect response.
  const status=diagnostics?{httpStatus:r.status}:{};
  if(r.status>=300&&r.status<400)return {outcome:'uncertain',...status};
  let v;try{v=await r.json();}catch{return {outcome:'uncertain',...status};}
  // 5xx/timeout can occur after acceptance: never retry automatically on ambiguous results.
  if(r.ok&&typeof v.id==='string'&&/^[a-f0-9-]{36}$/.test(v.id))return {outcome:'accepted',id:v.id};
  if(r.status===429)return {outcome:'retry',...status};
  return {outcome:r.status>=500||r.ok?'uncertain':'failed',...status};
 }
}
export async function dispatchLaunchMail({repo,sender,transportKey,enabled=false,publicOrigin,recordDelivery=false}){
 if(!enabled)return false;
 const m=await repo.rpc('netbud_launch_claim');if(!m)return false;
 let result,subject=null,failure=null;
 try{
  const code=m.challenge_id?await openOtp(transportKey,m.challenge_id,m.encrypted_payload):undefined;
  const context=await repo.rpc('netbud_launch_context',{p_id:m.id,p_lease:m.lease_token});
  // Recheck challenge/lease at the last database boundary before the external call.
  if(context===null)result={outcome:'failed'};
  else{
   const mail=renderMail(m,{...context,...(publicOrigin?{account_url:publicOrigin+'/account/'}:{})},code);
   subject=mail.subject;
   if(context.financial_document){
    const document=context.financial_document;
    if(m.message_type!=='personal_order_email'||!publicOrigin||document.draft||document.customer?.email!==mail.to||
     !/^NB-[A-Z]{1,2}-[1-9][0-9]{0,15}$/.test(document.reference))throw Error('Invalid email document');
    const bytes=await renderFinancialPdf(document,{origin:publicOrigin});
    if(bytes.length>1048576)throw Error('Document exceeds attachment limit');
    let binary='';
    for(let at=0;at<bytes.length;at+=8192)binary+=String.fromCharCode(...bytes.subarray(at,at+8192));
    mail.attachment={filename:document.reference.toLowerCase()+'.pdf',content_type:'application/pdf',content:btoa(binary)};
   }
   result=await sender.send(mail,'netbud-'+m.id,{diagnostics:recordDelivery});
   failure={failed:'provider_rejected',retry:'provider_rate_limited',uncertain:'provider_outcome_unknown'}[result.outcome]||null;
  }
 }catch{result={outcome:'failed'};}
 const finish={p_id:m.id,p_lease:m.lease_token,p_outcome:result.outcome,p_provider:result.id||null};
 if(recordDelivery&&!m.challenge_id){
  if(result.outcome==='failed'&&!failure)failure='render_or_configuration';
  await repo.rpc('netbud_launch_finish_recorded',{...finish,p_subject:subject,p_failure:failure,p_http_status:result.httpStatus||null});
 }else await repo.rpc('netbud_launch_finish',finish);
 return true;
}
// HMAC signature verification uses the raw body, not parsed/re-serialized JSON.
export async function verifyResendEvent(request,secret,now=Date.now()){
 const id=request.headers.get('svix-id'),ts=request.headers.get('svix-timestamp'),signatures=request.headers.get('svix-signature')||'';
 if(!id||id.length>200||!/^\d{10}$/.test(ts||'')||Math.abs(now/1000-Number(ts))>300||!secret?.startsWith('whsec_'))fail(401,'invalid_webhook');
 const reader=request.body?.getReader();if(!reader)fail(400,'invalid_webhook');let size=0;const chunks=[];
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>65536){await reader.cancel();fail(413,'request_too_large');}chunks.push(value);}
 const all=new Uint8Array(size);let offset=0;for(const value of chunks){all.set(value,offset);offset+=value.length;}let body;try{body=new TextDecoder('utf-8',{fatal:true}).decode(all);}catch{fail(400,'invalid_webhook');}
 let raw;try{raw=Uint8Array.from(atob(secret.slice(6)),c=>c.charCodeAt(0));}catch{fail(401,'invalid_webhook');}
 const k=await crypto.subtle.importKey('raw',raw,{name:'HMAC',hash:'SHA-256'},false,['verify']);
 let ok=false;for(const sig of signatures.split(' ').slice(0,5)){if(!sig.startsWith('v1,'))continue;try{ok=await crypto.subtle.verify('HMAC',k,Uint8Array.from(atob(sig.slice(3)),c=>c.charCodeAt(0)),enc.encode(`${id}.${ts}.${body}`))||ok;}catch{}}
 if(!ok)fail(401,'invalid_webhook');
 let event;try{event=JSON.parse(body);}catch{fail(400,'invalid_webhook');}
 if(!['email.delivered','email.bounced','email.failed','email.complained'].includes(event.type)||!/^[a-f0-9-]{36}$/.test(event.data?.email_id||''))fail(400,'unsupported_event');
 return {id,provider:event.data.email_id,type:event.type};
}
export async function handleResendWebhook(request,{repo,secret,enabled=false}){
 if(!enabled)return Response.json({error:'webhook_disabled'},{status:503});
 if(request.method!=='POST')return new Response(null,{status:405});
 try{
  const e=await verifyResendEvent(request,secret);
  const saved=await repo.rpc('netbud_launch_event',{p_event:e.id,p_provider:e.provider,p_kind:e.type});
  // Unknown provider IDs can be an acceptance/webhook race: tell the provider to retry.
  return new Response(null,{status:saved?204:503});
 }catch(error){return Response.json({error:'webhook_rejected'},{status:error.status||503});}
}
