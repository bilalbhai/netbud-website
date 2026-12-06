const labels={quotation:'Quotation',invoice:'Invoice',deposit_invoice:'Deposit invoice',balance_invoice:'Balance invoice',
 receipt:'Receipt',credit_note:'Credit note',statement:'Statement'};
const money=new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'});
function add(parent,tag,text){const node=document.createElement(tag);node.textContent=text||'';parent.append(node);return node;}
function button(parent,title,run){const node=add(parent,'button',title);node.type='button';node.onclick=run;return node;}
const methodFields=[['card_enabled','Card'],['bank_enabled','Bank transfer'],['payid_enabled','PayID']];
const destinationFields=[['account_name','Account name'],['bank_name','Bank name'],['bsb','BSB (six digits)'],['account_number','Account number'],
 ['payid','PayID'],['payid_name','Registered PayID name'],['instructions','Payment instructions']];
function field(parent,title,tag,properties){return Object.assign(add(add(parent,'label',title),tag),properties);}
function switches(parent,initial){
 const inputs=methodFields.map(([key,label])=>[key,field(parent,label,'input',{type:'checkbox',checked:initial?.[key]??true})]);
 return ()=>Object.fromEntries(inputs.map(([key,input])=>[key,input.checked]));
}

export function downloadPdf(blob,filename){
 const url=URL.createObjectURL(blob);
 const link=add(document.body,'a');link.href=url;link.download=filename;
 link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function mountFinancialDocuments(parent,{api,date,order}){
 const panel=add(parent,'details');panel.className='panel';add(panel,'summary','Financial documents');
 panel.addEventListener('toggle',async()=>{
  if(!panel.open||panel.dataset.loaded)return;
  panel.dataset.loaded='true';
  const el=add(panel,'section');
  const feedback=add(el,'p');feedback.setAttribute('role','status');
  const controls=add(el,'div');controls.className='order-shortcuts';
  const list=add(el,'div');
  const query=new URLSearchParams({order_id:order.id});
  let busy=false,settlementDocument;
  async function run(task){
   if(busy)return;busy=true;el.setAttribute('aria-busy','true');
   try{await task();}catch(error){feedback.textContent=error.message;}
   finally{busy=false;el.removeAttribute('aria-busy');}
  }
  async function refresh(){
   const entries=await api('documents?'+query);
   list.replaceChildren();
   if(settlementDocument){
    settlementDocument.replaceChildren();
    Object.assign(add(settlementDocument,'option','No linked document'),{value:''});
    for(const entry of entries.filter(row=>['quotation','invoice','deposit_invoice','balance_invoice'].includes(row.kind)))
     Object.assign(add(settlementDocument,'option',entry.reference+' · '+labels[entry.kind]),{value:entry.id});
   }
   if(!entries.length)add(list,'p','No documents have been issued for this order.');
   for(const entry of entries){
    const row=add(list,'article');row.className='attention-row';
    const info=add(row,'div');add(info,'strong',labels[entry.kind]+' '+entry.reference);
    add(info,'p',date(entry.issued_at)+' · '+money.format(entry.total_cents/100));
    const actions=add(row,'div');actions.className='order-shortcuts';
    button(actions,'Download PDF',()=>run(async()=>downloadPdf(await api('documents?'+new URLSearchParams({order_id:order.id,id:entry.id})),
     entry.reference.toLowerCase()+'.pdf')));
    const url=new URL('/account/#document='+entry.id,location.origin).href;
    button(actions,'Copy share link',()=>run(async()=>{await navigator.clipboard.writeText(url);feedback.textContent='Private account link copied.';}));
    button(actions,'Send via email',()=>run(async()=>{
     if(!window.confirm('Email this document link to the customer recorded on this order?'))return;
     const result=await api('documents',{order_id:order.id,send:entry.id});
     feedback.textContent=result?.replayed?'This document email was already queued.':'Document email queued.';
    }));
    if(['quotation','invoice','deposit_invoice','balance_invoice'].includes(entry.kind)){
     const choices=add(info,'details');add(choices,'summary','Payment methods for this document');
     const flags=switches(choices,entry.method_overrides);
     button(choices,'Save document methods',()=>run(async()=>{
      await api('document-payment-settings',{action:'override',data:{document_id:entry.id,...flags()}});
      feedback.textContent='Document payment methods saved.';await refresh();
     }));
    }
   }
  }
  function issue(kind,source,cents){return run(async()=>{
   const result=await api('documents',{order_id:order.id,kind,...(source?{source}:{}),...(cents?{amount_cents:cents}:{})});
   await refresh();feedback.textContent=labels[kind]+' '+result.reference+' is ready.';
  });}
  if(['accepted','completed'].includes(order.status)){
   for(const kind of ['invoice','deposit_invoice','balance_invoice','statement'])button(controls,'Generate '+labels[kind].toLowerCase(),()=>issue(kind));
  }
  for(const payment of order.payments||[]){
   if(payment.status!=='confirmed')continue;
   const kind=payment.kind==='refund'?'credit_note':'receipt';
   button(controls,'Generate '+labels[kind].toLowerCase()+' · '+money.format(payment.amount_cents/100),()=>issue(kind,payment.id));
  }
  if(order.status==='accepted'&&order.total>order.received)settlementDocument=mountPartialPayments(el,{api,run,order,issue,feedback});
  mountDestinations(el,{api,run,date});
  await run(refresh);
 });
}

function mountPartialPayments(parent,{api,run,order,issue,feedback}){
 const payment=add(parent,'details');add(payment,'summary','Request or record a partial payment');
 const max=(order.total-order.received)/100;
 const amount=field(payment,'Amount (AUD)','input',{type:'number',step:'0.01',min:'0.01',max:String(max),required:true});
 button(payment,'Issue partial-payment invoice',()=>{if(amount.reportValidity())issue('balance_invoice',null,Math.round(Number(amount.value)*100));});
 const record=add(payment,'form');record.className='catalogue-edit';
 const item=field(record,'Allocate to','select',{required:true});
 for(const entry of order.items||[])Object.assign(add(item,'option',entry.name),{value:entry.id});
 const method=field(record,'Verified payment method','select',{required:true});
 for(const [value,label] of [['bank_transfer','Bank transfer'],['payid','PayID']])Object.assign(add(method,'option',label),{value});
 const document=field(record,'Related financial document','select',{});
 const received=field(record,'Amount received (AUD)','input',{type:'number',step:'0.01',min:'0.01',max:String(max),required:true});
 const day=field(record,'Payment date','input',{type:'date',required:true});
 const transaction=field(record,'Bank transaction reference','input',{required:true,minLength:5,maxLength:100});
 const evidence=field(record,'Private verification evidence','input',{required:true,minLength:5,maxLength:500});
 const confirmed=field(record,'I independently verified the funds have arrived','input',{type:'checkbox',required:true});
 Object.assign(add(record,'button','Record verified funds'),{type:'submit'});
 let attempt=null;
 record.onsubmit=event=>{event.preventDefault();run(async()=>{
  const data={order_id:order.id,item_id:item.value,kind:'balance',method:method.value,...(document.value?{document_id:document.value}:{}),
   amount_cents:Math.round(Number(received.value)*100),transaction_reference:transaction.value.trim(),payment_date:day.value,
   evidence:evidence.value.trim(),verified:confirmed.checked};
  const snapshot=JSON.stringify(data);
  if(attempt?.snapshot!==snapshot)attempt={snapshot,key:crypto.randomUUID()};
  await api('document-payment-settings',{action:'record',data:{...data,key:attempt.key}});
  attempt=null;record.reset();feedback.textContent='Verified funds recorded. Reopen the order to refresh its payment summary.';
 });};
 return document;
}

function mountDestinations(parent,{api,run,date}){
 const settings=add(parent,'details');add(settings,'summary','NetBud payment destinations');
 settings.addEventListener('toggle',()=>{
  if(!settings.open||settings.dataset.loaded)return;
  run(async()=>{
   let current=await api('document-payment-settings');
   settings.dataset.loaded='true';
   const form=add(settings,'form');form.className='catalogue-edit';
   form.onsubmit=event=>event.preventDefault();
   const fields=destinationFields.map(([key,label])=>[key,field(form,label,'input',{value:current.details[key]||'',maxLength:500})]);
   const flags=switches(form,current);
   const confirmation=field(form,'I checked these saved business payment details independently','input',{type:'checkbox'});
   const status=add(form,'p',current.verified_at?'Destination details verified '+date(current.verified_at):'Save the details, then verify them before enabling transfers.');
   const read=()=>Object.fromEntries(fields.map(([key,input])=>[key,input.value.trim()]));
   const unchanged=()=>fields.every(([key,input])=>input.value.trim()===(current.details[key]||''));
   button(form,'Save destination settings',()=>run(async()=>{
    const changed=!unchanged();const selected=flags();
    current=await api('document-payment-settings',{action:'save',data:{...selected,...(changed?{bank_enabled:false,payid_enabled:false}:{}),revision:current.revision,details:read()}});
    confirmation.checked=false;status.textContent=changed?'Saved. Transfers stay off until these details are independently verified.':'Saved.';
   }));
   button(form,'Verify saved destinations and apply methods',()=>run(async()=>{
    if(!unchanged()||!confirmation.checked)throw Error('Save the details and confirm that you checked them independently.');
    current=await api('document-payment-settings',{action:'verify',data:{...flags(),revision:current.revision,verified:true}});
    confirmation.checked=false;status.textContent='Verified payment methods saved.';
   }));
  });
 });
}
