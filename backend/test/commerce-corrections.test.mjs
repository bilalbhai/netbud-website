import {test} from 'node:test';import assert from 'node:assert/strict';
import {normalisePhone,countryOptions} from '../public/customer-profile-validation.js';import {validateOrder} from '../src/core.mjs';import {renderMail} from '../src/launch-email.mjs';
test('full country metadata and country-aware normalisation preserve significant digits',()=>{
 const countries=countryOptions();assert.equal(countries.length,245);assert.equal(countries[0].country,'AU');assert.ok(countries.filter(c=>c.code==='1').length>2);
 for(const value of ['0428456724','428456724','+61 428 456 724'])assert.equal(normalisePhone(value),'+61428456724');
 assert.equal(normalisePhone('02 3661 8300','IT'),'+390236618300');assert.equal(normalisePhone('+44 20 7946 0958'),'+442079460958');
 for(const value of ['0000000000','abc','+61 1',' ',null])assert.equal(normalisePhone(value),'');
});
test('production contact and all Australian states validate server-side without losing leading postcode zeros',()=>{
 const order={customer:{name:'Synthetic Customer',email:'synthetic@example.invalid',phone:'0428456724'},items:[{product_id:5,quantity:1}],delivery:'shipping',address:{line1:'1 Example Street',line2:'Unit 2',suburb:'Example',state:'NT',postcode:'0800',country:'AU'}};
 const checked=validateOrder(order,()=>true,true);assert.equal(checked.customer.phone,'+61428456724');assert.equal(checked.address.postcode,'0800');assert.equal(checked.address.line2,'Unit 2');
 for(const state of ['ACT','NSW','NT','QLD','SA','TAS','VIC','WA'])assert.equal(validateOrder({...order,address:{...order.address,state}},()=>true,true).address.state,state);
 for(const customer of [{...order.customer,phone:'bad'},{...order.customer,name:'Only'}])assert.throws(()=>validateOrder({...order,customer},()=>true,true));
 assert.equal(validateOrder({...order,delivery:'pickup',address:undefined},()=>true,true).address,undefined);
});
test('recorded payment status and order number drive confirmation email without inventing a receipt',()=>{
 const message={message_type:'order_received',recipient:'synthetic@example.invalid'},base={reference:'620221401',production:true,order:{delivery:'pickup',total_cents:5599,items:[],payment_summary:{state:'awaiting_payment',outstanding_cents:5599}}};
 const pending=renderMail(message,base);assert.equal(pending.subject,'NetBud | Order saved · awaiting payment | #620221401');assert.match(pending.text,/Complete payment to confirm it/);assert.ok(!pending.text.includes('Payment received — independently verified.'));
 const paid=renderMail(message,{...base,order:{...base.order,payment_summary:{state:'paid_and_verified',outstanding_cents:0}}});assert.match(paid.text,/Payment received — independently verified/);assert.match(paid.text,/orders@netbud.com.au/);assert.match(paid.text,/wa.me\/61425714451/);
});
