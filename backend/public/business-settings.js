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
}
