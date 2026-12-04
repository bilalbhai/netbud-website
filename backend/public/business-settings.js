const labels={instagram:'Instagram',facebook:'Facebook',linkedin:'LinkedIn'};
function add(parent,tag,label,props={}){
 const node=document.createElement(tag);
 if(label)node.textContent=label;
 Object.assign(node,props);parent.append(node);return node;
}
function field(parent,label,attrs){
 return add(add(parent,'label',label),'input',null,attrs);
}
function check(parent,label,checked){
 const wrap=add(parent,'label',null,{className:'item-check'});
 const input=add(wrap,'input',null,{type:'checkbox',checked});
 wrap.append(document.createTextNode(label));return input;
}
export async function showBusinessSettings({container,api}){
 container.replaceChildren();
 let settings=await api('business-settings');
 const form=add(container,'form',null,{className:'panel catalogue-edit'});
 const delivery=add(form,'fieldset',null,{className:'catalogue-edit-grid'});
 add(delivery,'legend','Delivery and pickup');
 const shipping=field(delivery,'Shipping charge (AUD)',{type:'number',min:'0',max:'1000',step:'0.01',required:true,value:settings.shipping_cents/100});
 const threshold=field(delivery,'Free shipping from (AUD)',{type:'number',min:'0.01',max:'100000',step:'0.01',value:settings.free_shipping_cents===null?'':settings.free_shipping_cents/100});
 add(delivery,'p','Leave the threshold blank to apply the shipping charge to every shipment.');
 const shippingEnabled=check(delivery,'Offer shipping',settings.shipping_enabled);
 const pickupEnabled=check(delivery,'Offer local pickup',settings.pickup_enabled);
 const pickup=field(delivery,'Public pickup area',{value:settings.pickup_label||'',maxLength:100,placeholder:'Westfield Parramatta area, NSW 2150'});
 const contact=add(form,'fieldset',null,{className:'catalogue-edit-grid'});
 add(contact,'legend','Public contact details');
 add(contact,'p','Blank contact fields keep the current website defaults. Private pickup instructions and email routing are managed separately.');
 const email=field(contact,'Website contact email',{type:'email',value:settings.contact_email||'',maxLength:254});
 const phone=field(contact,'Public phone number',{type:'tel',value:settings.contact_phone||'',placeholder:'+61425714451',pattern:'[+][1-9][0-9]{7,14}'});
 const whatsapp=field(contact,'WhatsApp number',{type:'tel',value:settings.whatsapp||'',placeholder:'+61425714451',pattern:'[+][1-9][0-9]{7,14}'});
 const hours=field(contact,'Business hours',{value:settings.hours||'',maxLength:140,placeholder:'Monday–Friday, 9 am–5 pm'});
 const socialFields=Object.fromEntries(Object.entries(labels).map(([network,label])=>
  [network,field(contact,label+' profile',{type:'url',value:settings.socials?.[network]||'',maxLength:250})]));
 const save=add(form,'button','Save business settings',{type:'submit'});
 const result=add(form,'p',null,{role:'status'});
 form.onsubmit=async event=>{
  event.preventDefault();
  if(!window.confirm('Save these settings for the live website and new orders?'))return;
  save.disabled=true;
  try{
   settings=await api('business-settings',{
    revision:settings.revision,shipping_cents:Math.round(Number(shipping.value)*100),
    free_shipping_cents:threshold.value===''?null:Math.round(Number(threshold.value)*100),
    shipping_enabled:shippingEnabled.checked,pickup_enabled:pickupEnabled.checked,pickup_label:pickup.value.trim(),
    contact_email:email.value.trim(),contact_phone:phone.value.trim(),whatsapp:whatsapp.value.trim(),hours:hours.value.trim(),
    socials:Object.fromEntries(Object.entries(socialFields).map(([key,input])=>[key,input.value.trim()]).filter(([,value])=>value))
   });
   result.textContent='Business settings saved.';
  }catch(error){result.textContent=error.message;}
  finally{save.disabled=false;}
 };
 const discounts=add(container,'details',null,{className:'panel catalogue-edit'});
 add(discounts,'summary','Discount codes');
 discounts.addEventListener('toggle',async()=>{
  if(!discounts.open||discounts.dataset.loaded)return;
  discounts.dataset.loaded='true';
  try{await showDiscounts(discounts,api);}
  catch(error){delete discounts.dataset.loaded;result.textContent=error.message;}
 });
}

function localDate(value){
 if(!value)return '';
 const date=new Date(value);
 return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
const iso=value=>value?new Date(value).toISOString():null;
const money=new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'});

async function showDiscounts(container,api){
 const [initial,catalogue]=await Promise.all([api('discounts'),api('catalogue')]);
 let codes=initial;
 const toolbar=add(container,'div',null,{className:'order-shortcuts'});
 const create=add(toolbar,'button','New discount code',{type:'button'});
 const status=add(container,'p',null,{role:'status'});
 const edit=add(container,'div'),list=add(container,'div',null,{className:'catalogue-admin-list'});
 function render(){
  list.replaceChildren();
  for(const rule of codes){
   const row=add(list,'article',null,{className:'attention-row'});
   const info=add(row,'div');
   add(info,'strong',rule.code);
   const amount=rule.kind==='percent'?rule.value/100+'%':money.format(rule.value/100);
   const state=!rule.enabled?'Inactive':rule.expires_at&&new Date(rule.expires_at)<=new Date()?'Expired':
     rule.starts_at&&new Date(rule.starts_at)>new Date()?'Scheduled':'Active';
   add(info,'p',[amount,state,rule.use_count+' used'].join(' · '));
   add(row,'button','Edit '+rule.code,{type:'button'}).onclick=()=>open(rule);
  }
  if(!codes.length)add(list,'p','No discount codes yet.');
 }
 function open(rule){
  edit.replaceChildren();
  const form=add(edit,'form');
  const grid=add(form,'fieldset',null,{className:'catalogue-edit-grid'});
  add(grid,'legend',rule?'Edit '+rule.code:'New discount');
  const code=field(grid,'Code',{value:rule?.code||'',required:true,maxLength:24,minLength:3,pattern:'[A-Za-z0-9][A-Za-z0-9-]{2,23}'});
  const kind=add(add(grid,'label','Discount type'),'select');
  kind.append(new Option('Fixed amount in AUD','amount'),new Option('Percentage','percent'));kind.value=rule?.kind||'amount';
  const value=field(grid,'Amount or percentage',{type:'number',required:true,step:'0.01',min:'0.01',value:rule?rule.value/100:''});
  const minimum=field(grid,'Minimum eligible subtotal (AUD)',{type:'number',step:'0.01',min:'0',required:true,value:(rule?.minimum_cents||0)/100});
  const start=field(grid,'Starts (device time)',{type:'datetime-local',value:localDate(rule?.starts_at)});
  const end=field(grid,'Expires (device time)',{type:'datetime-local',value:localDate(rule?.expires_at)});
  const max=field(grid,'Total use limit',{type:'number',min:'1',max:'10000',value:rule?.maximum_uses??''});
  const perBuyer=field(grid,'Uses allowed per customer',{type:'number',min:'1',max:'10000',value:rule?.customer_limit??''});
  const enabled=check(form,'Active',rule?.enabled||false);
  const eligibleItems=add(form,'details');
  add(eligibleItems,'summary','Eligible products');
  add(eligibleItems,'p','Leave all items unchecked to include every fixed-price product. Quotes and the Homepage Preview are excluded.');
  const products=catalogue.filter(product=>product.sale_mode==='fixed'||rule?.product_ids.includes(product.id));
  const eligible=products.map(product=>{
   const box=check(eligibleItems,product.name,rule?.product_ids.includes(product.id)||false);
   box.value=product.id;return box;
  });
  const save=add(form,'button','Save discount',{type:'submit'});
  add(form,'button','Cancel editing',{type:'button'}).onclick=()=>edit.replaceChildren();
  form.onsubmit=async event=>{
   event.preventDefault();save.disabled=true;
   try{
    const data={id:rule?.id||null,revision:rule?.revision||null,code:code.value.trim().toUpperCase(),kind:kind.value,
     value:Math.round(Number(value.value)*100),minimum_cents:Math.round(Number(minimum.value)*100),product_ids:eligible.filter(box=>box.checked).map(box=>Number(box.value)),
     starts_at:iso(start.value),expires_at:iso(end.value),maximum_uses:max.value?Number(max.value):null,customer_limit:perBuyer.value?Number(perBuyer.value):null,enabled:enabled.checked};
    await api('discounts',data);codes=await api('discounts');render();edit.replaceChildren();
    status.textContent='Discount saved.';
   }catch(error){status.textContent=error.message;}
   finally{save.disabled=false;}
  };
  code.focus();
 }
 create.onclick=()=>open();render();
}
