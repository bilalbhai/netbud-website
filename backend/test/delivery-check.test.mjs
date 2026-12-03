import {test} from 'node:test';import assert from 'node:assert/strict';import {renderMail} from '../src/launch-email.mjs';
test('operator delivery checks use only existing business routes without private links or customer context',()=>{
 for(const recipient of ['sales@netbud.com.au','orders@netbud.com.au','bilal@netbud.com.au']){
  const mail=renderMail({recipient,message_type:'delivery_check'},{reference:'',draft:{body:'PRIVATE-CONTENT'}});
  assert.equal(mail.to,recipient);assert.match(mail.subject,/forwarding test/);assert.ok(!mail.text.includes('PRIVATE-CONTENT'));assert.ok(!mail.text.includes('https:'));
 }
 assert.throws(()=>renderMail({recipient:'customer@example.test',message_type:'delivery_check'},{}));
});
test('owner communication alerts identify the order, link to admin and never claim payment',()=>{
 for(const message_type of ['owner_quote_accepted','owner_requirements_received']){
  const mail=renderMail({recipient:'sales@netbud.com.au',message_type},{reference:'NB-SYNTHETIC',production:true,account_url:'https://www.netbud.com.au/account/'});
  assert.match(mail.text,/NB-SYNTHETIC/);assert.match(mail.text,/https:\/\/www.netbud.com.au\/admin\//);assert.ok(!mail.text.includes('payment has been independently verified'));
 }
});
