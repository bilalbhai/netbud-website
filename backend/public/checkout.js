'use strict';
const $=id=>document.getElementById(id), money=n=>new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(n/100);
let catalogue=[],basket=[],designs=[],busy=false,estimate=null,sequence=0,requestKey=null,lastPayload=null,deliverySettings=null;
let selectedDiscount='';
const storageKey='netbud-quote-basket-v1';
function message(s){$('error').textContent=s;if(s)$('error').focus();}
async function api(path,body,key){const botToken=window.NetBudBot&&path==='orders'?await window.NetBudBot.token('checkout'):null;const response=await fetch('/api/test/'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(botToken?{'X-Turnstile-Token':botToken}:{}),...(key?{'Idempotency-Key':key}:{})},...(body?{body:JSON.stringify(body)}:{})});const data=await response.json();if(!response.ok)throw Error(data.error||'request_failed');return data;}
function clean(rows){if(!Array.isArray(rows)||rows.length>20)throw Error('Basket must contain up to 20 products.');const seen=new Set();return rows.map(x=>{if(!catalogue.some(p=>p.id===x.id)||!Number.isInteger(x.quantity)||x.quantity<1||x.quantity>99||seen.has(x.id))throw Error('Check basket products and quantities (1–99).');seen.add(x.id);return {id:x.id,quantity:x.quantity};});}
function save(){try{localStorage.setItem(storageKey,JSON.stringify(basket));}catch{/* Basket still works in memory. */}}
function loadSavedBasket(){
 const raw=JSON.parse(localStorage.getItem(storageKey)||'[]');
 if(!Array.isArray(raw)){basket=clean(raw);return;}
 const available=raw.filter(item=>item&&catalogue.some(product=>product.id===item.id));
 basket=clean(available);
 if(available.length!==raw.length){
  save();message('An unavailable item was removed. Please review the remaining items.');
 }
}
async function getDeliverySettings(){
 try{
  const response=await fetch('/api/shop-settings',{cache:'no-store',signal:AbortSignal.timeout(2000)});
  return response.ok?await response.json():null;
 }catch{return null;}
}
function applyDeliverySettings(settings){
 if(!settings||typeof settings.shipping_enabled!=='boolean'||typeof settings.pickup_enabled!=='boolean')return;
 deliverySettings=settings;
 const options=[...document.querySelectorAll('[name=fulfilment]')];
 for(const option of options){
  const enabled=Boolean(settings[option.value+'_enabled']);
  option.disabled=!enabled;option.closest('label').hidden=!enabled;
  if(option.value==='pickup'&&settings.pickup_label)option.closest('label').querySelector('strong').textContent='Local pickup — '+settings.pickup_label;
 }
 const selected=options.find(option=>option.checked&&!option.disabled)||options.find(option=>!option.disabled);
 if(selected){selected.checked=true;$('delivery').value=selected.value;}
 $('shipping-terms').textContent='Australia-wide shipping '+money(settings.shipping_cents)+
  (settings.free_shipping_cents===null?'.':'. Free when physical products total '+money(settings.free_shipping_cents)+' or more.');
}
function physical(){return basket.some(i=>catalogue.find(p=>p.id===i.id)?.physical);}
function render(){
 $('basket').replaceChildren();basket.forEach(item=>{const row=document.createElement('div');row.className='basket-row';const product=catalogue.find(p=>p.id===item.id);const publicProduct=(window.NETBUD_PRODUCTS||[]).find(p=>p.id===item.id);if(publicProduct?.image&&/^(?:\/)?images\/[A-Za-z0-9_./-]+$/.test(publicProduct.image)&&!publicProduct.image.includes('..')){const img=document.createElement('img');img.className='basket-thumb';img.src='/'+publicProduct.image.replace(/^\//,'');img.alt=product.name;img.width=64;img.height=64;row.append(img);}const label=document.createElement('span');label.textContent=product.name;const qty=document.createElement('input');qty.type='number';qty.min=1;qty.max=99;qty.value=item.quantity;qty.setAttribute('aria-label',label.textContent+' quantity');qty.onchange=()=>{if(!qty.checkValidity())return qty.reportValidity();const delta=Number(qty.value)-item.quantity;if(delta&&window.NetBudAnalytics)window.NetBudAnalytics.cart(delta>0?'add_to_cart':'remove_from_cart',item.id,Math.abs(delta));item.quantity=Number(qty.value);designs=[];save();refresh();};const remove=document.createElement('button');remove.type='button';remove.textContent='Remove';remove.setAttribute('aria-label','Remove '+label.textContent);remove.onclick=()=>{if(window.NetBudAnalytics)window.NetBudAnalytics.cart('remove_from_cart',item.id,item.quantity);basket=basket.filter(i=>i.id!==item.id);designs=[];save();render();};const control=document.createElement('div');control.className='quantity-control';const minus=document.createElement('button'),plus=document.createElement('button');for(const [button,delta,text,title] of [[minus,-1,'−','Decrease '],[plus,1,'+','Increase ']]){button.type='button';button.textContent=text;button.setAttribute('aria-label',title+product.name+' quantity');button.onclick=()=>{const value=Number(qty.value);if(!Number.isInteger(value))return;qty.value=Math.min(99,Math.max(1,value+delta));qty.dispatchEvent(new Event('change',{bubbles:true}));};}control.append(minus,qty,plus);row.append(label,control,remove);$('basket').append(row);});
 $('delivery-section').hidden=!physical();$('artwork').hidden=!basket.some(i=>[5,10].includes(i.id));refresh();
}
function delivery(){return physical()?$('delivery').value:'none';}
function discountPayload(){return selectedDiscount?{discount_code:selectedDiscount}:{};}
function removeDiscount(note=''){
 selectedDiscount='';$('discount-remove').hidden=true;$('discount-status').textContent=note;
}
$('discount-apply').onclick=()=>{
 const code=$('discount-code').value.trim().toUpperCase();
 if(!/^[A-Z0-9][A-Z0-9-]{2,23}$/.test(code)){
  $('discount-status').textContent='Enter a valid discount code.';return;
 }
 selectedDiscount=code;$('discount-status').textContent='Checking discount…';refresh();
};
$('discount-remove').onclick=()=>{removeDiscount('Discount removed.');$('discount-code').value='';refresh();};
async function refresh(){const version=++sequence;estimate=null;$('place').disabled=true;const shipping=delivery()==='shipping';$('address').hidden=!shipping;$('pickup').hidden=delivery()!=='pickup';for(const id of ['line1','suburb','postcode'])$(id).required=shipping;
 if(!basket.length){$('totals').textContent='Your basket is empty. Add a product to begin.';return;}
 if(physical()&&deliverySettings&&!deliverySettings.shipping_enabled&&!deliverySettings.pickup_enabled){
  $('address').hidden=true;$('pickup').hidden=true;
  $('totals').textContent='Shipping and pickup are temporarily unavailable. Please contact NetBud for help.';
  return;
 }
 $('totals').textContent='Checking server prices…';
 try{const result=await api('estimate',{items:basket.map(i=>({product_id:i.id,quantity:i.quantity})),...discountPayload(),delivery:delivery()});if(version!==sequence)return;estimate=result;if(window.NetBudAnalytics)window.NetBudAnalytics.checkout(basket,catalogue);$('totals').replaceChildren();for(const line of result.items){const row=document.createElement('p');row.textContent=`${line.quantity} × ${line.name}: ${line.quote_required?'Awaiting custom quote':money(line.amount_cents)}`;$('totals').append(row);}const line=(name,value,cls='total-row')=>{const row=document.createElement('div');row.className=cls;const title=document.createElement('span'),amount=document.createElement('strong');title.textContent=name;amount.textContent=value;row.append(title,amount);$('totals').append(row);};line('Subtotal',money(result.subtotal_cents??result.total_cents-result.shipping_cents));if(result.discount_cents>0){line('Discount ('+result.discount_code+')','−'+money(result.discount_cents));$('discount-status').textContent='Discount applied.';$('discount-remove').hidden=false;}line(delivery()==='none'?'Digital delivery':delivery()==='pickup'?'Local pickup':'Shipping',result.shipping_cents?money(result.shipping_cents):'Free');if(Number.isSafeInteger(result.gst_cents))line('Included GST',money(result.gst_cents));line('Total AUD',money(result.total_cents),'total-row grand');$('place').disabled=busy;}catch(error){if(version===sequence&&selectedDiscount&&error.message==='discount_unavailable'){removeDiscount('This discount does not apply to the current basket.');await refresh();return;}if(version===sequence){$('totals').textContent='Server prices unavailable. Please retry.';message('Could not check your basket. Your details have been kept. Change delivery or refresh to retry.');}}
}
for(const option of document.querySelectorAll('[name=fulfilment]'))option.onchange=()=>{$('delivery').value=option.value;$('delivery').dispatchEvent(new Event('change'));};
$('delivery').onchange=()=>{if(window.NetBudAnalytics)window.NetBudAnalytics.shipping(basket,delivery());refresh();};
$('checkout').onsubmit=async event=>{event.preventDefault();$('name').value=[$('checkout-first').value.trim(),$('checkout-last').value.trim()].filter(Boolean).join(' ');if(busy||!estimate||!basket.length)return;if(!$('checkout').reportValidity())return;
 const customer={name:$('name').value.trim(),email:$('email').value.trim().toLowerCase(),phone:window.NetBudPhone?.normalisePhone($('phone').value,$('phone').dataset.country||'AU')||$('phone').value.trim()};if(!window.NetBudCustomerCheckout&&!customer.email.endsWith('.test')){message('Use a fictional email ending in .test, such as customer@example.test.');$('email').focus();return;}if($('business').value.trim())customer.business=$('business').value.trim();
 const body={customer,items:basket.map(i=>({product_id:i.id,quantity:i.quantity})),...discountPayload(),delivery:delivery(),...(designs.length?{designs}:{}),...(delivery()==='shipping'?{address:{line1:$('line1').value.trim(),...($('line2').value.trim()?{line2:$('line2').value.trim()}:{}),suburb:$('suburb').value.trim(),state:$('state').value,postcode:$('postcode').value,country:'AU'}}:{})};
 const serialized=JSON.stringify(body);if(serialized!==lastPayload){requestKey=crypto.randomUUID();lastPayload=serialized;}busy=true;$('place').disabled=true;$('place').textContent='Placing test order…';message('');
 try{const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(serialized))),b=>b.toString(16).padStart(2,'0')).join('');try{const prior=JSON.parse(sessionStorage.getItem('netbud-checkout-retry')||'null');if(prior?.hash===hash)requestKey=prior.key;sessionStorage.setItem('netbud-checkout-retry',JSON.stringify({hash,key:requestKey}));}catch{/* Memory retry still works if storage is blocked. */}const result=await api('orders',body,requestKey);if(window.NetBudAnalytics)window.NetBudAnalytics.order(result.id,basket,delivery());$('confirmation').replaceChildren();const hero=document.createElement('div');hero.className='confirmation-hero';const icon=document.createElement('span');icon.className='confirmation-mark';icon.textContent='✓';icon.setAttribute('aria-hidden','true');const h=document.createElement('h2');h.textContent='Order Received!';const thanks=document.createElement('p');thanks.textContent='Thank you for choosing NetBud! Your order has been received, and we’re excited to get started.';const reference=document.createElement('p');reference.className='confirmation-reference';reference.textContent=/^[0-9]{9}$/.test(result.reference)?'Order #'+result.reference:result.reference;const text=document.createElement('p');text.textContent='Your order has been received and is awaiting payment.';hero.append(icon,h,thanks,reference,text);$('confirmation').append(hero);for(const item of estimate.items){const p=document.createElement('p');p.textContent=item.quantity+' × '+item.name+' · '+(item.quote_required?'Quote pending':money(item.amount_cents));$('confirmation').append(p);}if(result.discount_cents>0){const discount=document.createElement('p');discount.textContent='Discount −'+money(result.discount_cents);$('confirmation').append(discount);}const deliveryText=document.createElement('p');deliveryText.textContent='Total '+money(result.total_cents)+' · '+(delivery()==='pickup'?'Local pickup — '+(deliverySettings?.pickup_label||'Westfield Parramatta Area, NSW 2150'):delivery()==='shipping'?'Australia-Wide Shipping':'Digital service — no shipping');$('confirmation').append(deliveryText);for(const [label,href] of [['Continue Shopping','/shop/'],['Contact NetBud','/contact/']]){const a=document.createElement('a');a.href=href;a.textContent=label;$('confirmation').append(a);}if(basket.some(i=>[5,10].includes(i.id))){const box=document.createElement('div');box.className='artwork-links';const email=document.createElement('a');email.textContent='Send Artwork by Email';email.href='mailto:orders@netbud.com.au?subject='+encodeURIComponent('NetBud — Artwork Submission · Order #'+result.reference);const whatsapp=document.createElement('a');whatsapp.textContent='Send Artwork via WhatsApp';whatsapp.href='https://wa.me/61425714451?text='+encodeURIComponent('Hi NetBud, artwork for Order #'+result.reference);whatsapp.target='_blank';whatsapp.rel='noopener noreferrer';box.append(email,whatsapp);$('confirmation').append(box);}$('confirmation').hidden=false;$('confirmation').focus();$('checkout').hidden=true;document.dispatchEvent(new CustomEvent('netbud:order-created',{detail:{id:result.id,reference:result.reference,total_cents:result.total_cents,quoteRequired:estimate.items.some(item=>item.quote_required)}}));}catch(error){message(({test_email_required:'Please use a test email ending in .test.',invalid_delivery:'Check your Australian shipping address.',delivery_unavailable:'That delivery option is no longer available. Refresh to see current options.',discount_unavailable:'This discount is no longer available for your order. Remove it or enter another code.',invalid_input:'Check your details, quantities and card designs.',idempotency_conflict:'This request changed during retry. Reload before starting a different order.'})[error.message]||'We could not confirm your test order. Your details are kept. Retry unchanged to avoid a duplicate.');}finally{busy=false;$('place').textContent='Place test order';$('place').disabled=!estimate;}
};
(async()=>{try{const [rows,settings]=await Promise.all([api('catalogue'),getDeliverySettings()]);catalogue=rows;applyDeliverySettings(settings);try{loadSavedBasket();}catch{basket=[];message('Saved basket unavailable. Add products below or import its IDs and quantities.');}try{const seen=localStorage.getItem('netbud-nfc-price-revision-20261204');if(!seen&&basket.some(i=>[5,10].includes(i.id))){$('price-notice').hidden=false;$('price-notice').textContent='NFC card prices have been updated. Review the current per-card prices and total before payment.';localStorage.setItem('netbud-nfc-price-revision-20261204','1');}}catch{}render();}catch{message('The local checkout server is unavailable. Start node backend/local.mjs and reload.');}})();
