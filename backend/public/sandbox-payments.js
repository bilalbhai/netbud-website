// Stripe owner workspace. Provider state comes from the authenticated server only.
const $ = id => document.getElementById(id);
const say = message => { $('feedback').textContent = message; };
const money = value => new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(value/100);
const paymentLabels={creating:'Preparing checkout',open:'Awaiting payment',pending:'Awaiting payment',paid:'Payment confirmed',expired:'Checkout expired',failed:'Payment not completed',uncertain:'Awaiting payment verification',refunded:'Refund recorded'};
const errors={fresh_mfa_required:'Sign in again with your authenticator before continuing.',authentication_required:'Sign in again with your authenticator.',access_denied:'Owner permission is required.',rate_limited:'Too many requests. Please wait before trying again.',payments_disabled:'Stripe payments are not enabled.',stripe_not_configured:'Stripe test payments are not configured.',provider_outcome_uncertain:'The provider result is not yet confirmed. Check recorded status before trying again.'};
let retry, busy = false;
function stripeCheckout(data){
  let url;try{url=new URL(data.checkout_url);}catch{throw Error('Unexpected checkout destination.');}
  const match=/^\/(?:c|g)\/pay\/cs_(test|live)_[A-Za-z0-9_]+$/.exec(url.pathname);
  if(url.protocol!=='https:'||url.hostname!=='checkout.stripe.com'||url.username||url.password||url.port||!match
      ||typeof data.livemode!=='boolean'||(match[1]==='live')!==data.livemode
      ||(window.location.hostname==='netbud-staging.pages.dev'&&data.livemode))throw Error('Unexpected checkout destination.');
  return url.href;
}
function controls(disabled){$('create').disabled=disabled;$('status').disabled=disabled;}
async function api(path, body, key) {
  const token = await window.NetBudStaff.accessToken();
  if (!token) throw Error('Sign in again with your authenticator.');
  let response,data;
  try{
    response = await fetch('/api/admin/stripe/' + path, {
      method:'POST', headers:{'Content-Type':'application/json',Authorization:'Bearer ' + token,...(key?{'Idempotency-Key':key}:{})},
      body:JSON.stringify(body), cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(15000)
    });
    data=await response.json();
  }catch{throw Error('Stripe status could not be confirmed. Your order has not been changed.');}
  if (!response.ok) throw Error(errors[data?.error] || 'The payment request could not be completed. Check recorded status before trying again.');
  return data;
}
window.NetBudStaff.bind(async () => { $('login').hidden = true; $('workspace').hidden = false; say('Authenticator verified. Owner permission is checked on every request. Stripe test payments only.'); }, say);
$('payment-form').onsubmit = async event => {
  event.preventDefault();if(busy)return;busy=true;controls(true);
  const body={order_id:$('order').value.trim(),purpose:$('purpose').value};
  if($('item').value.trim())body.item_id=$('item').value.trim();
  const serialized=JSON.stringify(body);
  if(retry?.body!==serialized)retry={body:serialized,key:crypto.randomUUID()};
  try{
    const data=await api('checkout',body,retry.key);
    if(data.checkout_url)window.location.assign(stripeCheckout(data));
    else say('Checkout is awaiting server verification. No payment confirmation has been recorded. Check status before trying again.');
  }catch(error){say(error.message);}
  finally{busy=false;controls(false);}
};
$('status').onclick=async()=>{
  if(busy)return;busy=true;controls(true);
  try{
    const data=await api('status',{order_id:$('order').value.trim()});
    if(!Array.isArray(data))throw Error('Payment status could not be confirmed.');
    $('results').replaceChildren();
    for(const item of data){
      if(typeof item?.livemode!=='boolean'||!Number.isSafeInteger(item.amount_cents)||item.amount_cents<0
          ||!Number.isSafeInteger(item.refunded_cents)||item.refunded_cents<0||item.refunded_cents>item.amount_cents)throw Error('Payment status could not be confirmed.');
      const p=document.createElement('p');
      p.textContent='Stripe '+(item.livemode?'live':'test')+' · '+(paymentLabels[item.state]||'Awaiting payment verification')+' · '+money(item.amount_cents)+' · refunded '+money(item.refunded_cents);
      $('results').append(p);
    }
    say(data.length?'Recorded Stripe status loaded. Test payments do not change received revenue or authorise fulfilment.':'No Stripe payment is recorded for this order.');
  }catch(error){say(error.message);}
  finally{busy=false;controls(false);}
};
$('logout').onclick=async()=>{
  try{await window.NetBudStaff.logout();say('Session ended.');}
  catch{say('This browser session ended. Server sign-out could not be confirmed; sign in again if you need to verify revocation.');}
  finally{$('workspace').hidden=true;$('login').hidden=false;}
};
