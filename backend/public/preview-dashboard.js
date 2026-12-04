(() => {
 'use strict';
 const line=(parent,text)=>{const p=document.createElement('p');p.textContent=text;parent.append(p);return p;};
 const link=(parent,url)=>{try{const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password)return;const a=document.createElement('a');a.href=u.href;a.textContent='Open your homepage preview';a.target='_blank';a.rel='noopener noreferrer';parent.append(a);}catch{}};
 if(location.pathname.startsWith('/admin/')){
  new MutationObserver(()=>{const field=document.getElementById('f-stage');if(field&&field.tagName==='INPUT'){const select=document.createElement('select');select.id=field.id;select.required=true;for(const stage of ['payment_received','awaiting_business_information','design_in_progress','homepage_preview_ready','awaiting_customer_feedback','preview_approved','full_website_project_commenced','completed']){const option=document.createElement('option');option.value=stage;option.textContent=stage.replaceAll('_',' ');select.append(option);}field.replaceWith(select);}const url=document.getElementById('f-preview_url');if(url){url.required=false;url.type='url';}}).observe(document.body,{childList:true,subtree:true});
  let signature='';new MutationObserver(()=>{
   if(typeof detail==='undefined'||!detail?.homepage_preview)return;
   const current=detail.id+JSON.stringify(detail.homepage_preview);if(current===signature)return;signature=current;
   document.getElementById('homepage-preview-details')?.remove();
   const box=document.createElement('section');box.id='homepage-preview-details';box.className='panel';
   const p=detail.homepage_preview;line(box,'Homepage preview: '+p.stage.replaceAll('_',' '));line(box,'Preferred contact: '+p.communication);line(box,'Customer: '+p.contact_name+(p.contact_phone?' · '+p.contact_phone:''));
   for(const [key,value] of Object.entries(p.requirements||{}))line(box,key+': '+value);
   if(!Object.keys(p.requirements||{}).length)line(box,'Requirements not supplied. Contact within 24 business hours: phone when supplied, otherwise email.');
   if(p.preview_url)link(box,p.preview_url);document.querySelector('main').append(box);
  }).observe(document.body,{childList:true,subtree:true});return;
 }
 const orders=document.getElementById('orders');if(!orders)return;let busy=false,signature='';
 async function refresh(){if(busy||!orders.children.length)return;const refs=[...orders.querySelectorAll('article h2')].map(h=>h.textContent).join('|');if(refs===signature)return;busy=true;try{
  const r=await fetch('/api/customer/orders',{credentials:'same-origin',cache:'no-store'});if(!r.ok)return;const data=await r.json();signature=refs;
  for(const order of data.orders){const card=[...orders.querySelectorAll('article')].find(el=>[order.reference,'Order #'+order.reference].includes(el.querySelector('h2')?.textContent));if(!card)continue;
   if(order.homepage_preview){line(card,'Homepage preview: '+order.homepage_preview.stage.replaceAll('_',' '));if(order.homepage_preview.preview_url)link(card,order.homepage_preview.preview_url);}
   for(const quote of (order.quotes||[]).filter(item=>!item.proposal)){const section=document.createElement('section');line(section,'Website quote: '+new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(quote.total_cents/100));line(section,quote.scope);
    if(!quote.accepted&&Date.parse(quote.expires_at)>Date.now()){const button=document.createElement('button');button.type='button';button.textContent='Accept this quote';button.onclick=async()=>{button.disabled=true;try{const response=await fetch('/api/customer/accept-quote',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({version_id:quote.id})});if(!response.ok)throw Error();location.reload();}catch{line(section,'Quote could not be accepted. Please refresh and try again.');button.disabled=false;}};section.append(button);}card.append(section);
   }
  }
 }finally{busy=false;}}
 new MutationObserver(refresh).observe(orders,{childList:true});refresh();
})();
