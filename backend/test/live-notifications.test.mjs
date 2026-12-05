import test from 'node:test';import assert from 'node:assert/strict';import {renderMail} from '../src/launch-email.mjs';
const context={production:true,reference:'NB-SYNTHETIC',account_url:'https://netbud-production.pages.dev/account/'};
test('financial notifications require verified recorded facts and never invent amounts or invoice tax',()=>{
 for(const type of ['payment_received','owner_payment_received','payment_refunded','payment_dispute']){
  const message={message_type:type,recipient:'synthetic@example.invalid'};
  for(const payment of [null,{verified:false,amount_cents:3900},{verified:true,amount_cents:-1}])assert.throws(()=>renderMail(message,{...context,payment}));
  const mail=renderMail(message,{...context,payment:{verified:true,amount_cents:3900}});assert.ok(mail.text.includes('39.00'));
  const destination=type==='owner_payment_received'?context.account_url.replace('/account/','/admin/'):context.account_url;
  assert.ok(mail.text.includes(destination));
  if(type==='payment_received')assert.match(mail.text,/not a tax invoice/);
  if(type==='payment_dispute')assert.match(mail.text,/on hold/);
 }
});
test('production order and completion notices remain truthful and cannot emit an arbitrary account link',()=>{
 const order=renderMail({message_type:'order_received',recipient:'synthetic@example.invalid'},{
  ...context,order:{items:[],total_cents:3900,delivery:'pickup',payment_summary:{state:'pending',outstanding_cents:3900}}
 });
 assert.match(order.text,/Complete payment to confirm it/);
 assert.doesNotMatch(order.text,/Payment received — independently verified/);
 const complete=renderMail({message_type:'order_completed',recipient:'synthetic@example.invalid'},{...context,account_url:'https://unapproved.example/?token=private'});assert.ok(!complete.text.includes('unapproved.example'));assert.ok(!complete.text.includes('delivered'));
 const owner=renderMail({message_type:'owner_order_received',recipient:'synthetic@example.invalid'},context);assert.match(owner.text,/needs review/);
});
test('only a verified paid-in-full order gets confirmation; saved orders, quotes and deposits stay separate',()=>{
 const buyer={recipient:'synthetic@example.invalid'};
 const contextFor=(state,outstanding_cents)=>({...context,order:{payment_summary:{state,outstanding_cents}},
  payment:{verified:true,amount_cents:1000}});
 const template={subject:'Order confirmed {{order_number}}',body:'Your order is confirmed. {{message}}'};
 for(const message_type of ['order_received','order_accepted']){
  const pending=renderMail({...buyer,message_type},{...contextFor('awaiting_payment',5000),mail_template:template});
  assert.match(pending.subject,/awaiting payment/);
  assert.doesNotMatch(pending.text,/order is confirmed/i);
  const quote=renderMail({...buyer,message_type},contextFor('quote_pending',0));
  assert.match(quote.subject,/Quote request saved/);
 }
 const deposit=renderMail({...buyer,message_type:'payment_received'},contextFor('partially_paid',4000));
 assert.match(deposit.subject,/Payment received/);
 assert.doesNotMatch(deposit.text,/paid in full/i);
 const paid=renderMail({...buyer,message_type:'payment_received'},contextFor('paid_and_verified',0));
 assert.match(paid.subject,/Order confirmed/);
 assert.match(paid.text,/paid in full/);
});
