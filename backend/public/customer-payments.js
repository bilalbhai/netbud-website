// Native customer cookie only. No password, staff MFA, bearer token or private URL.
(() => {
 const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
 const keys=new Map(),pending=new Set();
 function key(scope){if(keys.has(scope))return keys.get(scope);let value;try{value=sessionStorage.getItem('netbud-payment-key:'+scope);}catch{}if(!uuid(value))value=crypto.randomUUID();keys.set(scope,value);try{sessionStorage.setItem('netbud-payment-key:'+scope,value);}catch{}return value;}
 function destination(data){let u;try{u=new URL(data.checkout_url);}catch{throw Error('The payment destination could not be verified.');}
  if(data.livemode!==true||u.protocol!=='https:'||u.hostname!=='checkout.stripe.com'||u.port||u.username||u.password||!/^\/(c|g)\/pay\/cs_live_[A-Za-z0-9]+$/.test(u.pathname))throw Error('The payment destination could not be verified.');return u.href;
 }
 async function request(order,create,item,document){
  if(!uuid(order))throw Error('Check your NetBud order reference.');
  const purpose=item?{purpose:'deposit',item_id:item}:{purpose:'balance'};
  const scope=item||document?order+':'+(item||document):order;
  let response;try{response=await fetch('/api/ordering/payments/'+(create?'checkout':'status'),{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json',...(create?{'Idempotency-Key':key(scope)}:{})},body:JSON.stringify({order_id:order,...(create?purpose:{}),...(create&&document?{document_id:document}:{})}),signal:AbortSignal.timeout(20000)});}catch{throw Error('The payment outcome could not be checked. Check recorded status before trying again.');}
  let data;try{data=await response.json();}catch{throw Error('Payment status is temporarily unavailable.');}
  if(!response.ok){if(response.status===401)throw Error('Sign in with your email code to continue.');if(['provider_outcome_uncertain','payment_verification_pending'].includes(data.error))throw Error('Payment verification is pending. Check recorded status; do not open a new checkout.');throw Error('Payment is not available for this order yet. Your order has been kept.');}
  return data;
 }
 async function start(order,reference,item,document){if(item!==undefined&&!uuid(item)||document!==undefined&&(!uuid(document)||item))throw Error('This payment is unavailable.');if(pending.has(order))return;pending.add(order);try{
  const history=await request(order,false);if(!Array.isArray(history))throw Error('Payment status could not be verified.');const previous=history.at(-1);
  if(previous&&['creating','uncertain','pending'].includes(previous.state))throw Error('Payment verification is pending. Check recorded status before trying again.');
  const scope=item||document?order+':'+(item||document):order;
  if(previous&&['paid','expired','failed','refunded'].includes(previous.state)){keys.delete(scope);try{sessionStorage.removeItem('netbud-payment-key:'+scope);}catch{}}
  const data=await request(order,true,item,document);if(!data.checkout_url)throw Error('Payment verification is pending. Check recorded status before trying again.');const url=destination(data);try{sessionStorage.setItem('netbud-active-payment-order',order);if(reference)sessionStorage.setItem('netbud-active-payment-reference',reference);}catch{}window.location.assign(url);
 }finally{pending.delete(order);}}
 window.NetBudCustomerPayments={start,check:order=>request(order,false)};
 const form=document.getElementById('payment-status');if(!form)return;
 const say=text=>{document.getElementById('feedback').textContent=text;},labels={creating:'Preparing checkout',uncertain:'Verification pending',open:'Awaiting payment',pending:'Awaiting payment',paid:'Payment confirmed',expired:'Checkout expired',failed:'Payment not completed',refunded:'Refund recorded'};
 const path=location.pathname.replace(/\/+$/,'');
 if(path==='/payment/success'){document.getElementById('payment-heading').textContent='Checking your payment';document.getElementById('return-copy').textContent='We’re checking the payment recorded for your order. You can also find your order in My Account.';}
 if(path==='/payment/cancel'){document.getElementById('payment-heading').textContent='Checkout closed';document.getElementById('return-copy').textContent='You can review your order and its recorded payment status before continuing.';}
 try{const order=sessionStorage.getItem('netbud-active-payment-order');if(uuid(order))document.getElementById('reference').value=sessionStorage.getItem('netbud-active-payment-reference')||'NB-'+order.toUpperCase();}catch{}
 form.addEventListener('submit',async event=>{event.preventDefault();const buttons=[...form.querySelectorAll('button')];if(buttons.some(b=>b.disabled))return;buttons.forEach(b=>b.disabled=true);try{
  const reference=document.getElementById('reference').value.trim().replace(/^Order\s*#?\s*/i,'');let order;
  if(/^\d{9}$/.test(reference)){const response=await fetch('/api/customer/resolve-reference',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({reference})});if(!response.ok)throw Error('Sign in to the account that owns this order.');order=(await response.json()).order_id;}
  else{const match=/^NB-([A-F0-9-]{36})$/i.exec(reference);if(!match||!uuid(match[1]))throw Error('Enter your order number from My Account.');order=match[1].toLowerCase();}
  if(event.submitter?.value==='checkout'){await start(order);return;}
  const data=await request(order,false);if(!Array.isArray(data))throw Error('Payment status is temporarily unavailable.');const results=document.getElementById('results');results.replaceChildren();
  for(const item of data){if(item.livemode!==true||!Number.isSafeInteger(item.amount_cents)||item.amount_cents<1||!Number.isSafeInteger(item.refunded_cents)||item.refunded_cents<0||item.refunded_cents>item.amount_cents)throw Error('Payment status could not be verified.');const p=document.createElement('p');p.textContent=(labels[item.state]||'Verification pending')+' · '+new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(item.amount_cents/100)+(item.refunded_cents?' · refunded '+new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(item.refunded_cents/100):'');results.append(p);}
  say(data.length?'Recorded payment status loaded.':'No payment is recorded for this order.');
 }catch(error){say(error.message);}finally{buttons.forEach(b=>b.disabled=false);}});
})();
