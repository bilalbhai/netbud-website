import {downloadPdf} from './financial-documents.js';

const amount=new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'});
function add(parent,tag,label,props={}){
 const node=document.createElement(tag);
 if(label)node.textContent=label;
 Object.assign(node,props);parent.append(node);return node;
}
function field(parent,label,tag,props){
 return add(add(parent,'label',label),tag,null,props);
}

export function mountQuoteProposals(parent,{api,date,order,compose}){
 const items=(order.items||[]).filter(item=>item.quote&&item.quote!=='not_required');
 if(!items.length)return;
 const panel=add(parent,'details',null,{className:'panel'});
 add(panel,'summary','Quotations');
 panel.addEventListener('toggle',async()=>{
  if(!panel.open||panel.dataset.loaded)return;
  const section=add(panel,'div');panel.dataset.loaded='true';
  try{await editor(section,{api,date,order,items,compose});}
  catch(error){section.remove();delete panel.dataset.loaded;add(panel,'p',error.message);}
 });
}

async function editor(section,{api,date,order,items,compose}){
 const order_id=order.id;
 const url='quote-proposals?'+new URLSearchParams({order_id});
 const create=add(section,'button','New quotation',{type:'button',disabled:!['received','accepted'].includes(order.status)});
 const feedback=add(section,'p',null,{role:'status'});
 const formPanel=add(section,'div');
 const list=add(section,'div',null,{className:'catalogue-admin-list'});
 let proposals=[],busy=false;
 async function run(task){
  if(busy)return;
  busy=true;section.setAttribute('aria-busy','true');
  try{await task();}
  catch(error){feedback.textContent=error.message;}
  finally{busy=false;section.removeAttribute('aria-busy');}
 }
 async function refresh(){
  proposals=await api(url);
  list.replaceChildren();
  if(!proposals.length)add(list,'p','No multi-item quotations yet.');
  for(const proposal of proposals){
   const item=add(list,'article',null,{className:'attention-row'});
   const copy=add(item,'div');
   add(copy,'strong','Version '+proposal.version+' · '+proposal.status);
   const detail=[proposal.published_total_cents===null?'':amount.format(proposal.published_total_cents/100),
    proposal.expires_at?'Valid until '+date(proposal.expires_at):''].filter(Boolean).join(' · ');
   add(copy,'p',detail);
   if(proposal.status!=='draft'&&compose)
    add(item,'button','Email about this quotation',{type:'button'}).onclick=()=>compose('NetBud · Quotation '+order.reference+' v'+proposal.version);
   if(['sent','accepted'].includes(proposal.status))add(item,'button','Generate quotation PDF',{type:'button'}).onclick=()=>run(async()=>{
    const document=await api('documents',{order_id,kind:'quotation',source:proposal.id});
    const rows=await api('documents?'+new URLSearchParams({order_id}));
    const issued=rows.find(row=>row.reference===document.reference);
    if(!issued)throw Error('The document list could not be loaded.');
    downloadPdf(await api('documents?'+new URLSearchParams({order_id,id:issued.id})),document.reference.toLowerCase()+'.pdf');
    feedback.textContent='Quotation '+document.reference+' is available in Financial documents.';
   });
   if(proposal.status==='draft')add(item,'button','Edit draft',{type:'button'}).onclick=()=>open(proposal);
   if(['sent','rejected'].includes(proposal.status)&&['received','accepted'].includes(order.status))
    add(item,'button','Revise quotation',{type:'button'}).onclick=()=>open(null,proposal);
  }
 }
 function open(record,previous=null){
  formPanel.replaceChildren();
  const id=record?.id||crypto.randomUUID();
  const replaces=record?.replaces||previous?.id||null;
  const contents=record?.contents||previous?.contents;
  const form=add(formPanel,'form',null,{className:'catalogue-edit'});
  const scope=field(form,'Scope of work','textarea',{required:true,maxLength:2500,rows:4,value:contents?.scope||''});
  const terms=field(form,'Terms','textarea',{required:true,maxLength:2500,rows:4,value:contents?.terms||''});
  const validity=field(form,'Validity in days','input',{type:'number',required:true,min:'1',max:'90',value:contents?.validity_days||14});
  const lines=add(form,'fieldset');
  add(lines,'legend','Quotation items');
  const selections=items.filter(i=>i.quote!=='accepted').map(item=>{
   const old=contents?.items.find(i=>i.id===item.id);
   const entry=add(lines,'div',null,{className:'stage-row'});
   const label=add(entry,'label',item.quantity+' × '+item.name,{className:'item-check'});
   const choose=add(label,'input',null,{type:'checkbox',checked:Boolean(old)||!contents});
   const price=field(entry,'Price per unit (AUD)','input',{type:'number',min:'0',max:'10000',step:'0.01',
    value:old?old.unit_cents/100:'',required:choose.checked,disabled:!choose.checked});
   const discount=field(entry,'Line discount (AUD)','input',{type:'number',min:'0',step:'0.01',
    value:old?old.discount_cents/100:0,required:choose.checked,disabled:!choose.checked});
   choose.onchange=()=>{price.required=discount.required=choose.checked;price.disabled=discount.disabled=!choose.checked;};
   return {item,choose,price,discount};
  });
  const controls=add(form,'div',null,{className:'order-shortcuts'});
  add(controls,'button','Save quotation draft',{type:'submit',disabled:!selections.length});
  const preview=add(form,'div',null,{ariaLive:'polite'});
  const values=()=>selections.filter(s=>s.choose.checked).map(({item,price,discount})=>{
   const row={id:item.id,unit_cents:Math.round(Number(price.value)*100),discount_cents:Math.round(Number(discount.value)*100)};
   if(row.discount_cents>row.unit_cents*item.quantity)throw Error('A line discount cannot exceed that line’s total.');
   return row;
  });
  add(controls,'button','Preview quotation',{type:'button'}).onclick=()=>{
   if(!form.reportValidity())return;
   run(async()=>{
    const rows=values();preview.replaceChildren();
    let total=0;
    for(const row of rows){
     const item=items.find(i=>i.id===row.id);
     const subtotal=row.unit_cents*item.quantity-row.discount_cents;total+=subtotal;
     add(preview,'p',item.quantity+' × '+item.name+' · '+amount.format(subtotal/100));
    }
    add(preview,'strong','Subtotal before any eligible homepage preview credit: '+amount.format(total/100));
   });
  };
  let unsaved=false;
  form.oninput=()=>{unsaved=true;preview.replaceChildren();};
  form.onsubmit=event=>{
   event.preventDefault();run(async()=>{
    const lines=values();
    if(!lines.length)throw Error('Select at least one quotation item.');
    const result=await api('quote-proposals',{action:'save',data:{id,order_id,replaces,revision:record?.revision||0,
     contents:{scope:scope.value.trim(),terms:terms.value.trim(),validity_days:Number(validity.value),items:lines}}});
    await refresh();open(result);feedback.textContent='Quotation draft saved.';
   });
  };
  if(record?.status==='draft'){
   add(controls,'button','Download draft PDF',{type:'button'}).onclick=()=>{
    if(unsaved){feedback.textContent='Save the current edits before downloading.';return;}
    run(async()=>{
     const pdf=await api('quote-draft-pdf?'+new URLSearchParams({order_id,id}));
     downloadPdf(pdf,'netbud-quotation-draft.pdf');
    });
   };
   add(controls,'button','Send saved quotation',{type:'button'}).onclick=()=>{
    if(unsaved){feedback.textContent='Save the current edits before sending.';return;}
    if(!window.confirm('Publish this quotation to the customer’s account and queue one notification email?'))return;
    run(async()=>{
     await api('quote-proposals',{action:'publish',data:{id,order_id,revision:record.revision}});
     await refresh();formPanel.replaceChildren();feedback.textContent='Quotation published. Customer notification queued.';
    });
   };
   add(controls,'button','Discard quotation draft',{type:'button'}).onclick=()=>{
    if(!window.confirm('Discard this quotation draft?'))return;
    run(async()=>{await api('quote-proposals',{action:'discard',data:{id,order_id,revision:record.revision}});formPanel.replaceChildren();await refresh();});
   };
  }
  add(controls,'button','Close',{type:'button'}).onclick=()=>formPanel.replaceChildren();
  scope.focus();
 }
 create.onclick=()=>{if(!busy)open();};await refresh();
}
