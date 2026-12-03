// Loaded only by the production checkout. Anonymous browsing remains unrestricted.
window.NetBudCustomerCheckout=true;
(async()=>{
 const form=document.getElementById('checkout');if(!form)return;
 let verified=false,paymentReady=false;const notice=document.createElement('p'),link=document.createElement('a');link.href='/account/';link.textContent='Verify your email to place an order';notice.append(link);form.prepend(notice);
 document.addEventListener('netbud:order-created',event=>{
  const order=event.detail,confirmation=document.getElementById('confirmation');if(!confirmation||!order||typeof order.id!=='string')return;
  const account=document.createElement('a');account.href='/account/';account.textContent='View your order';confirmation.append(account);
  if(!paymentReady||order.quoteRequired||order.total_cents<1||!window.NetBudCustomerPayments)return;
  const pay=document.createElement('button'),status=document.createElement('p');pay.type='button';pay.textContent='Continue to Stripe';status.setAttribute('role','status');
  pay.onclick=async()=>{if(pay.disabled)return;pay.disabled=true;try{await window.NetBudCustomerPayments.start(order.id);}catch(error){status.textContent=error.message;}finally{pay.disabled=false;}};confirmation.append(pay,status);
 });
 form.addEventListener('submit',event=>{if(!verified){event.preventDefault();event.stopImmediatePropagation();link.focus();}},{capture:true});
 try{const [r,config]=await Promise.all([fetch('/api/customer/session',{credentials:'same-origin',cache:'no-store'}),fetch('/api/config',{credentials:'same-origin',cache:'no-store'}).catch(()=>null)]);try{if(config?.ok)paymentReady=(await config.json()).paymentsEnabled===true;}catch{/* Optional payment controls stay hidden if availability cannot be checked. */}if(!r.ok)return;const data=await r.json();if(!data.authenticated)return;const email=document.getElementById('email');email.value=data.email;email.readOnly=true;const fullName=[data.profile?.first_name,data.profile?.last_name].filter(Boolean).join(' ');for(const [id,value] of [['name',fullName],['phone',data.profile?.phone]]){const input=document.getElementById(id);if(input&&!input.value&&value)input.value=value;}verified=true;notice.textContent='Your email is verified. Prices and availability are checked before your order is saved.';}catch{/* The server refuses order creation without a verified customer session. */}
})();
