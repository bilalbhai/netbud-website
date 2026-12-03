// Guest Stripe payments require an existing email-verified order session.
const form=document.getElementById('payment-status');
const feedback=document.getElementById('feedback');
const money=value=>new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(value/100);
const labels={creating:'Preparing checkout',open:'Awaiting payment',pending:'Awaiting payment',paid:'Payment confirmed',expired:'Checkout expired',failed:'Payment not completed',uncertain:'Awaiting payment verification',refunded:'Refund recorded'};
const safeErrors=new Set(['Unexpected checkout destination.','Verify your email on Track My Order first.','No matching order in this verified session.','Payment status could not be confirmed. Verify your email again if your session has ended.','Payment status could not be confirmed.']);
let retry,busy=false;
const returnPath=window.location.pathname.replace(/\/+$/,'');
if(returnPath==='/payment/success'){
  document.getElementById('payment-heading').textContent='Your payment is being checked';
  document.getElementById('return-copy').textContent='Thanks for returning from Stripe. This page does not confirm payment. Verify your email and check the recorded result below.';
}else if(returnPath==='/payment/cancel'){
  document.getElementById('payment-heading').textContent='Checkout closed';
  document.getElementById('return-copy').textContent='No payment outcome is assumed. Verify your email and check the recorded status before opening checkout again.';
}
function stripeCheckout(data){
  let url;try{url=new URL(data.checkout_url);}catch{throw Error('Unexpected checkout destination.');}
  const match=/^\/(?:c|g)\/pay\/cs_(test|live)_[A-Za-z0-9_]+$/.exec(url.pathname);
  if(url.protocol!=='https:'||url.hostname!=='checkout.stripe.com'||url.username||url.password||url.port||!match
      ||typeof data.livemode!=='boolean'||(match[1]==='live')!==data.livemode
      ||(window.location.hostname==='netbud-staging.pages.dev'&&data.livemode))throw Error('Unexpected checkout destination.');
  return url.href;
}
form.onsubmit=async event=>{
  event.preventDefault();if(busy)return;busy=true;
  const buttons=[...form.querySelectorAll('button')];for(const button of buttons)button.disabled=true;
  try{
    const response=await fetch('/api/ordering/tracking/orders',{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(15000)});
    const history=await response.json();
    if(!response.ok||typeof history?.csrf!=='string'||!history.csrf||!Array.isArray(history.orders))throw Error('Verify your email on Track My Order first.');
    const reference=document.getElementById('reference').value.trim().toUpperCase();
    const order=history.orders.find(item=>item.reference===reference);
    if(!order)throw Error('No matching order in this verified session.');
    const create=event.submitter?.value==='checkout';
    if(retry?.order!==order.id)retry={order:order.id,key:crypto.randomUUID()};
    const result=await fetch('/api/ordering/payments/'+(create?'checkout':'status'),{
      method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':history.csrf,...(create?{'Idempotency-Key':retry.key}:{})},
      credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(15000),body:JSON.stringify({order_id:order.id,...(create?{purpose:'balance'}:{})})
    });
    const data=await result.json();
    if(!result.ok)throw Error('Payment status could not be confirmed. Verify your email again if your session has ended.');
    if(create){
      if(data.checkout_url)window.location.assign(stripeCheckout(data));
      else feedback.textContent='Checkout is awaiting verification. Check recorded status before trying again.';
      return;
    }
    if(!Array.isArray(data))throw Error('Payment status could not be confirmed.');
    const list=document.getElementById('results');list.replaceChildren();
    for(const item of data){
      if(typeof item?.livemode!=='boolean'||!Number.isSafeInteger(item.amount_cents)||item.amount_cents<0
          ||!Number.isSafeInteger(item.refunded_cents)||item.refunded_cents<0||item.refunded_cents>item.amount_cents)throw Error('Payment status could not be confirmed.');
      const p=document.createElement('p');p.textContent='Stripe '+(item.livemode?'live':'test')+' · '+(labels[item.state]||'Awaiting payment verification')+' · '+money(item.amount_cents)+(item.refunded_cents?' · refunded '+money(item.refunded_cents):'');list.append(p);
    }
    feedback.textContent=data.length?'Recorded Stripe status loaded. Test payments do not move real money.':'No Stripe payment is recorded for this order.';
  }catch(error){feedback.textContent=safeErrors.has(error.message)?error.message:'Payment status could not be confirmed. Please try again later.';}
  finally{busy=false;for(const button of buttons)button.disabled=false;}
};
