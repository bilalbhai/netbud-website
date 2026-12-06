const labels={quotation:'Quotation',invoice:'Invoice',deposit_invoice:'Deposit invoice',balance_invoice:'Balance invoice',
 receipt:'Receipt',credit_note:'Credit note',statement:'Statement'};
const money=new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'});
function add(parent,tag,text){const node=document.createElement(tag);node.textContent=text||'';parent.append(node);return node;}
function button(parent,title,run){const node=add(parent,'button',title);node.type='button';node.onclick=run;return node;}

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
  let busy=false;
  async function run(task){
   if(busy)return;busy=true;el.setAttribute('aria-busy','true');
   try{await task();}catch(error){feedback.textContent=error.message;}
   finally{busy=false;el.removeAttribute('aria-busy');}
  }
  async function refresh(){
   const entries=await api('documents?'+query);
   list.replaceChildren();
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
   }
  }
  function issue(kind,source){return run(async()=>{
   const result=await api('documents',{order_id:order.id,kind,...(source?{source}:{})});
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
  await run(refresh);
 });
}
