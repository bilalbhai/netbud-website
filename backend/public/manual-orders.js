const amount=new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'});
function add(parent,tag,text,props={}){
 const node=document.createElement(tag);
 if(text)node.textContent=text;
 Object.assign(node,props);parent.append(node);return node;
}
function field(parent,label,tag='input',props={}){
 return add(add(parent,'label',label),tag,null,tag==='select'?{...props,ariaLabel:label}:props);
}
const stateCodes=['ACT','NSW','NT','QLD','SA','TAS','VIC','WA'];

export async function showManualOrders({container,api,date,viewOrder}){
 container.replaceChildren();
 const [products,deliveryOptions,drafts]=await Promise.all([api('catalogue'),api('business-settings'),api('manual-orders')]);
 const toolbar=add(container,'div',null,{className:'toolbar'});
 const create=add(toolbar,'button','New manual order',{type:'button'});
 const status=add(container,'p',null,{role:'status'});
 const panel=add(container,'div');
 const list=add(container,'div',null,{className:'catalogue-admin-list'});
 let records=drafts,busy=false;
 async function run(task){
  if(busy)return;
  busy=true;container.setAttribute('aria-busy','true');
  try{await task();}
  catch(error){status.textContent=error.message;}
  finally{busy=false;container.removeAttribute('aria-busy');}
 }
 async function refreshDrafts(){records=await api('manual-orders');showDrafts();}
 function showDrafts(){
  list.replaceChildren();
  add(list,'h2','Saved drafts');
  if(!records.length)add(list,'p','No open manual order drafts.');
  for(const row of records){
   const item=add(list,'article',null,{className:'attention-row'});
   const copy=add(item,'div');add(copy,'strong',row.customer_name);add(copy,'p','Updated '+date(row.updated_at));
   add(item,'button','Resume draft',{type:'button'}).onclick=()=>run(async()=>{
    open(await api('manual-orders?'+new URLSearchParams({id:row.id})));
   });
  }
 }

 function open(saved){
  panel.replaceChildren();
  let id=saved?.id||crypto.randomUUID(),revision=saved?.revision||0,customerId=saved?.customer_id||null,estimated=null;
  const original=saved?.payload;
  const heading=add(panel,'h2',saved?'Manual order draft':'New manual order',{tabIndex:-1});
  const picker=add(panel,'details',null,{className:'panel'});
  add(picker,'summary','Find an existing customer');
  const customerSearch=add(picker,'form',null,{className:'toolbar'});
  const term=field(customerSearch,'Name, email or phone','input',{type:'search',required:true,minLength:3,maxLength:120});
  add(customerSearch,'button','Search',{type:'submit'});
  const matches=add(picker,'div',null,{className:'catalogue-admin-list'});
  const form=add(panel,'form',null,{className:'panel catalogue-edit'});
  const info=add(form,'fieldset',null,{className:'catalogue-edit-grid'});
  add(info,'legend','Customer');
  const name=field(info,'Full name','input',{value:original?.customer.name||'',required:true,maxLength:120,autocomplete:'off'});
  const email=field(info,'Email address','input',{type:'email',value:original?.customer.email||'',required:true,maxLength:254,autocomplete:'off'});
  const phone=field(info,'Phone number','input',{type:'tel',value:original?.customer.phone||'',required:true,maxLength:30,autocomplete:'off'});
  const business=field(info,'Business (optional)','input',{value:original?.customer.business||'',maxLength:160,autocomplete:'off'});
  const selected=add(info,'p',customerId?'Using an existing customer.':'Enter a new customer or select an existing record.');
  const unselect=add(info,'button','Clear selected customer',{type:'button',hidden:!customerId});
  email.readOnly=Boolean(customerId);
  unselect.onclick=()=>{
   customerId=null;email.readOnly=false;unselect.hidden=true;selected.textContent='Enter a new customer or select an existing record.';
   estimated=null;totals.replaceChildren();email.focus();
  };
  customerSearch.onsubmit=event=>{
   event.preventDefault();run(async()=>{
    const rows=await api('manual-orders?'+new URLSearchParams({search:term.value.trim()}));
    matches.replaceChildren();
    if(!rows.length)add(matches,'p','No matching customers.');
    for(const customer of rows){
     const item=add(matches,'button',customer.name+' · '+customer.email,{type:'button'});
     item.onclick=()=>{
      customerId=customer.id;name.value=customer.name;email.value=customer.email;phone.value=customer.phone;
      email.readOnly=true;unselect.hidden=false;selected.textContent='Using '+customer.name+'’s customer record.';
      estimated=null;totals.replaceChildren();picker.open=false;name.focus();
     };
    }
   });
  };

  const items=add(form,'fieldset');add(items,'legend','Order items');
  const lines=add(items,'div');
  const active=products.filter(product=>product.state==='published');
  const options=()=>active.map(p=>new Option(p.name+' · '+(p.sale_mode==='quote'?'Quote':amount.format(p.price_cents/100)),p.id));
  function appendLine(item){
   const line=add(lines,'div',null,{className:'stage-row catalogue-edit-grid'});
   const select=field(line,'Product or service','select',{required:true});
   select.append(new Option('Choose an item',''),...options());
   if(item&&!active.some(p=>p.id===item.product_id))select.append(new Option('Unavailable item — select another',item.product_id,true,true));
   select.value=item?.product_id||'';
   const quantity=field(line,'Quantity','input',{type:'number',min:'1',max:'99',required:true,value:item?.quantity||1});
   add(line,'button','Remove item',{type:'button'}).onclick=()=>{
    line.remove();if(!lines.children.length)appendLine();estimated=null;totals.replaceChildren();adjustDelivery();
   };
   select.dataset.product='';quantity.dataset.quantity='';
  }
  add(items,'button','Add another item',{type:'button'}).onclick=()=>{
   if(lines.children.length>=20){status.textContent='An order can contain up to 20 items.';return;}
   appendLine();estimated=null;totals.replaceChildren();
  };
  if(original?.items?.length)original.items.forEach(appendLine);else appendLine();
  function itemRows(){
   return [...lines.children].map(row=>({product_id:Number(row.querySelector('[data-product]').value),quantity:Number(row.querySelector('[data-quantity]').value)}));
  }

  const fulfilment=add(form,'fieldset',null,{className:'catalogue-edit-grid'});
  add(fulfilment,'legend','Delivery');
  const method=field(fulfilment,'Delivery method','select');
  const methods=[['none','Digital delivery',true],['shipping','Australian shipping',deliveryOptions.shipping_enabled],['pickup','Local pickup',deliveryOptions.pickup_enabled]];
  for(const [value,label,enabled] of methods)if(enabled)method.append(new Option(label,value));
  method.value=original?.delivery||'none';
  const address=add(fulfilment,'div',null,{className:'catalogue-edit-grid'});
  const addresses={};
  for(const [key,label,max] of [['line1','Street address',160],['line2','Apartment or unit (optional)',160],['suburb','Suburb',100],['postcode','Postcode',4]]){
   addresses[key]=field(address,label,'input',{value:original?.address?.[key]||'',maxLength:max,...(key==='postcode'?{inputMode:'numeric',pattern:'[0-9]{4}'}:{})});
  }
  const state=field(address,'State or territory','select');
  for(const code of stateCodes)state.append(new Option(code,code));
  state.value=original?.address?.state||'NSW';
  function adjustDelivery(){
   const physical=itemRows().some(line=>active.some(product=>product.id===line.product_id&&product.physical));
   const digital=method.querySelector('[value=none]');
   digital.disabled=physical;
   if(!physical)method.value='none';
   if(physical&&(!method.value||method.value==='none'))method.value=deliveryOptions.shipping_enabled?'shipping':deliveryOptions.pickup_enabled?'pickup':'';
   method.disabled=!physical;method.required=physical;
   const shipping=method.value==='shipping';
   address.hidden=!shipping;
   for(const [key,input] of Object.entries(addresses))input.required=shipping&&key!=='line2';
  }
  const discount=field(form,'Discount code (optional)','input',{value:original?.discount_code||'',maxLength:24});
  const controls=add(form,'div',null,{className:'order-shortcuts'});
  const save=add(controls,'button','Save draft',{type:'submit'});
  const review=add(controls,'button','Check total',{type:'button'});
  const totals=add(form,'div',null,{ariaLive:'polite'});
  const payload=()=>{
   const delivery=method.value;
   return {customer:{name:name.value.trim(),email:email.value.trim(),phone:phone.value.trim(),...(business.value.trim()?{business:business.value.trim()}:{})},
    items:itemRows(),delivery,
    ...(delivery==='shipping'?{address:{...Object.fromEntries(Object.entries(addresses).filter(([key,input])=>key!=='line2'||input.value.trim()).map(([key,input])=>[key,input.value.trim()])),state:state.value,country:'AU'}}:{}),
    ...(discount.value.trim()?{discount_code:discount.value.trim()}:{})};
  };
  async function saveDraft(){
   const result=await api('manual-orders',{action:'save',data:{id,revision,payload:payload(),customer_id:customerId}});
   revision=result.revision;discard.hidden=false;await refreshDrafts();
   return {id,revision};
  }
  form.onsubmit=event=>{
   event.preventDefault();run(async()=>{save.disabled=true;try{await saveDraft();status.textContent='Draft saved.';}finally{save.disabled=false;}});
  };
  form.oninput=()=>{estimated=null;totals.replaceChildren();adjustDelivery();};
  review.onclick=()=>{
   if(!form.reportValidity())return;
   run(async()=>{
    const checked=JSON.stringify({payload:payload(),customerId});
    const draft=await saveDraft();
    const result=await api('manual-orders',{action:'estimate',data:draft});
    if(checked!==JSON.stringify({payload:payload(),customerId})){status.textContent='Details changed. Check the total again.';return;}
    totals.replaceChildren();estimated=result;
    for(const row of result.items)add(totals,'p',row.quantity+' × '+row.name+' · '+(row.quote_required?'Requires quotation':amount.format(row.amount_cents/100)));
    if(result.discount_cents>0)add(totals,'p','Discount −'+amount.format(result.discount_cents/100));
    add(totals,'p','Shipping '+amount.format(result.shipping_cents/100));
    add(totals,'strong','Total '+amount.format(result.total_cents/100));
    add(totals,'button','Create order and notify customer',{type:'button'}).onclick=()=>{
     if(!estimated||checked!==JSON.stringify({payload:payload(),customerId})||
       !window.confirm('Create this order in NetBud and queue a confirmation for '+email.value+'?'))return;
     run(async()=>{
      const placed=await api('manual-orders',{action:'create',data:{...draft,total_cents:estimated.total_cents}});
      panel.replaceChildren();
      add(panel,'h2','Order #'+placed.reference);
      add(panel,'p','Order saved. Confirmation queued.');
      add(panel,'button','Open order',{type:'button'}).onclick=()=>viewOrder(placed.order_id);
      await refreshDrafts();status.textContent='';
     });
    };
   });
  };
  const discard=add(controls,'button','Discard draft',{type:'button',hidden:!revision});
  discard.onclick=()=>{
   if(!window.confirm('Discard this draft?'))return;
   run(async()=>{await api('manual-orders',{action:'discard',data:{id,revision}});panel.replaceChildren();await refreshDrafts();status.textContent='Draft discarded.';});
  };
  adjustDelivery();heading.focus();
 }
 create.onclick=()=>{if(!busy)open();};showDrafts();
}
