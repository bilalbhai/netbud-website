// Presentation only: statuses, amounts and actions come from the verified customer API.
export const sections={overview:['Overview','A clear view of what’s happening next.'],orders:['My Orders','Every order, with the details that matter.'],projects:['My Projects','Your website projects and homepage previews.'],payments:['Quotes & Payments','Review agreed quotes and recorded balances.'],files:['Artwork & Files','Design requirements and recorded approval status.'],documents:['Invoices & Receipts','Payment documents and order references.'],profile:['Personal Details','Keep your contact information up to date.'],addresses:['Addresses','Delivery details recorded with your orders.'],support:['Help & Support','A real person when you need a hand.']};
const icons={overview:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',orders:'M5 7h14v14H5z M8 7V5a4 4 0 0 1 8 0v2',projects:'M3 5h18v13H3z M8 22h8 M12 18v4',payments:'M3 5h18v14H3z M3 10h18 M7 15h3',files:'M4 5h6l2 3h8v12H4z',documents:'M6 3h9l3 3v15H6z M9 11h6 M9 15h6',profile:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 22v-3a8 8 0 0 1 16 0v3',addresses:'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0 M14 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0',support:'M4 14v-3a8 8 0 0 1 16 0v3 M4 11H2v7h4v-7z M20 11h2v7h-4v-7z M20 18c0 3-4 3-8 3'};
const $=id=>document.getElementById(id),money=v=>new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format((Number.isSafeInteger(v)?v:0)/100),label=v=>String(v||'Not recorded').replaceAll('_',' '),date=v=>v&&!Number.isNaN(Date.parse(v))?new Intl.DateTimeFormat('en-AU',{dateStyle:'medium',timeZone:'Australia/Sydney'}).format(new Date(v)):'Date not recorded';
const orderTitle=ref=>/^\d{9}$/.test(String(ref))?'Order #'+ref:ref;
function el(tag,text,parent,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;parent?.append(n);return n;}
function icon(key){const n=document.createElementNS('http://www.w3.org/2000/svg','svg');n.setAttribute('viewBox','0 0 24 24');n.setAttribute('aria-hidden','true');const p=document.createElementNS(n.namespaceURI,'path');p.setAttribute('d',icons[key]||icons.orders);n.append(p);return n;}
export function safeLink(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port?u.href:null;}catch{return null;}}
export function progress(order){
 if(['rejected','cancelled'].includes(order.status))return {steps:['Order received',label(order.status)],index:1,stopped:true};
 if(order.homepage_preview){const v=order.homepage_preview.stage;const steps=['Payment received','Business details','Design in progress','Preview ready','Customer feedback','Preview approved','Website commenced','Completed'];const values=['payment_received','awaiting_business_information','design_in_progress','homepage_preview_ready','awaiting_customer_feedback','preview_approved','full_website_project_commenced','completed'];return {steps,index:values.indexOf(v),current:label(v)};}
 const physical=order.delivery!=='none';const items=order.items||[],shipments=order.shipments||[];
 const steps=physical?['Order received','Accepted','In production',order.delivery==='pickup'?'Ready for collection':'Ready',order.delivery==='pickup'?'Collected':'Dispatch started','Completed']:['Order received','Accepted','In progress','Completed'];
 let index=0;if(order.status==='accepted')index=1;
 if(items.some(i=>['processing','in_progress','ready','completed'].includes(i.production_status)))index=2;
 if(physical&&items.length&&items.every(i=>['ready','completed'].includes(i.production_status)))index=3;
 if(physical&&shipments.some(s=>['shipped','collected'].includes(s.status)))index=4;
 if(order.status==='completed')index=steps.length-1;
 return {steps,index,current:label(order.status)};
}
export function initialiseDashboard(){
 for(const [key,[title]] of Object.entries(sections)){if(key==='overview'||key==='profile')el('span',key==='overview'?'WORKSPACE':'ACCOUNT',$('account-nav'),'nav-group');const b=el('button',undefined,$('account-nav'));b.type='button';b.dataset.section=key;b.append(icon(key));el('span',title,b);b.onclick=()=>openSection(key);if($('mobile-section')){const option=el('option',title,$('mobile-section'));option.value=key;}}
 if($('mobile-section'))$('mobile-section').onchange=()=>openSection($('mobile-section').value);
 document.querySelectorAll('[data-open-section]').forEach(b=>b.onclick=()=>openSection(b.dataset.openSection));
 openSection(sections[location.hash.slice(1)]?location.hash.slice(1):'overview',false);
 window.addEventListener('hashchange',()=>{if(sections[location.hash.slice(1)])openSection(location.hash.slice(1),false);});
}
export function openSection(key,hash=true){
 if(!sections[key])key='overview';for(const s of document.querySelectorAll('[data-account-section]'))s.hidden=s.dataset.accountSection!==key;
 for(const b of document.querySelectorAll('#account-nav button')){b.setAttribute('aria-current',b.dataset.section===key?'page':'false');}
 $('section-title').textContent=sections[key][0];$('section-description').textContent=sections[key][1];
 if($('mobile-section'))$('mobile-section').value=key;
 if(hash&&location.hash!==`#${key}`)history.replaceState(null,'',`#${key}`);
}
function empty(parent,title,copy,href='/shop/',cta='Explore the shop'){const box=el('div',undefined,parent,'empty-state');box.append(icon('orders'));el('h3',title,box);el('p',copy,box);if(href){const a=el('a',cta,box,'button-link');a.href=href;}}
function action(parent,title,fn){const b=el('button',title,parent,'secondary-button');b.type='button';b.onclick=fn;return b;}
function mail(parent,title,subject){const a=el('a',title,parent,'inline-link');a.href='mailto:bilal@netbud.com.au?subject='+encodeURIComponent(subject);return a;}
function badge(parent,value){el('span',label(value),parent,'status-badge '+(['paid','completed','approved','payment_received'].includes(value)?'positive':''));}
function tracking(parent,o){
 for(const s of o.shipments||[]){const row=el('div',undefined,parent,'shipment-line');el('strong',s.carrier||'Shipment',row);badge(row,s.status);if(s.dispatched_at)el('span','Dispatched '+date(s.dispatched_at),row);if(s.estimated_delivery_at)el('span','Estimated delivery '+date(s.estimated_delivery_at),row);
  if(s.carrier==='Australia Post'&&/^[A-Za-z0-9]{8,40}$/.test(s.tracking||'')){const a=el('a','Track with Australia Post ↗',row,'inline-link');a.href='https://auspost.com.au/mypost/track/#/details/'+encodeURIComponent(s.tracking);a.target='_blank';a.rel='noopener noreferrer';}}
}
function image(parent,item){const product=(window.NETBUD_PRODUCTS||[]).find(p=>p.name===item.name),src=product?.image;if(src&&/^(?:\/)?images\/[A-Za-z0-9_./-]+$/.test(src)&&!src.includes('..')){const img=el('img',undefined,parent,'item-image');img.src='/'+src.replace(/^\//,'');img.alt=item.name;img.width=64;img.height=64;img.loading='lazy';}else{const wrap=el('span',undefined,parent,'item-placeholder');wrap.append(icon('projects'));}}
export function nextStep(orders,now=Date.now()){
 const active=orders.filter(o=>!['completed','rejected','cancelled'].includes(o.status));
 const preview=active.find(o=>['homepage_preview_ready','awaiting_customer_feedback'].includes(o.homepage_preview?.stage)&&safeLink(o.homepage_preview.preview_url));
 if(preview)return {order:preview,kind:'preview',title:'Your homepage preview is ready.',copy:'Take a look at your personalised design and share your feedback.',cta:'Review your preview',url:safeLink(preview.homepage_preview.preview_url)};
 const quoted=active.find(o=>(o.quotes||[]).some(q=>!q.accepted&&q.status!=='rejected'&&Date.parse(q.expires_at)>now));
 if(quoted)return {order:quoted,kind:'quote',title:'A quote is ready for your review.',copy:'Review the scope and agreed amount before you decide.',cta:'Review quote',section:'payments'};
 const payable=active.find(o=>o.payment_summary?.outstanding_cents>0&&o.payment_summary.state!=='quote_pending'&&['received','accepted'].includes(o.status));
 if(payable)return {order:payable,kind:'payment',title:'Your order has an outstanding balance.',copy:'Review the recorded balance and available payment options.',cta:'View balance',section:'payments'};
 return null;
}
function stageStrip(parent,o){const state=progress(o);const wrap=el('div',undefined,parent,'stage-strip'+(state.stopped?' stopped':''));const text=el('div',undefined,wrap);el('span','Current stage',text);el('strong',state.steps[state.index]||state.current||label(o.status),text);if(state.index>=0&&!state.stopped){const bar=el('progress',undefined,wrap);bar.max=state.steps.length;bar.value=state.index+1;bar.setAttribute('aria-label','Recorded stage '+(state.index+1)+' of '+state.steps.length);}}
function orderCard(parent,o,{config,work},compact=false){
 const card=el('article',undefined,parent,'order-card');const head=el('div',undefined,card,'order-card-header');const info=el('div',undefined,head);el('span',date(o.created_at),info,'order-date');el('h2',orderTitle(o.reference),info,'order-reference');
 const payment=o.payment_summary;
 const paidInFull=payment?.state==='paid_and_verified'&&payment.outstanding_cents===0;
 const active=['received','accepted'].includes(o.status);
 badge(head,active&&!paidInFull?(payment?.state||'order_saved'):o.homepage_preview?.stage||(active?'order_confirmed':o.status));
 const body=el('div',undefined,card,'order-card-body');for(const item of o.items||[]){const row=el('div',undefined,body,'order-item');image(row,item);const info=el('div',undefined,row,'item-info');el('h3',item.name,info);el('p','Quantity '+item.quantity+(item.quote_status==='awaiting_quote'?' · Quote pending':''),info);el('strong',item.quote_status==='awaiting_quote'?'Quote pending':money(item.amount_cents),row);}
 stageStrip(body,o);const facts=el('div',undefined,body,'order-facts');el('span','Order total',facts);el('strong',money(o.total_cents),facts);if(o.payment_summary){el('span','Payment',facts);badge(facts,o.payment_summary.state);}
 if(compact){action(body,'View order details →',()=>{openSection('orders');const target=$('orders').querySelector(`[data-order="${CSS.escape(o.id||o.reference)}"]`);if(target){target.open=true;target.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}});return card;}
 const detail=el('details',undefined,body,'order-detail');detail.dataset.order=o.id||o.reference;el('summary','Order progress & details',detail);const current=progress(o);el('p',current.current||label(o.status),detail,'progress-current');
 const list=el('ol',undefined,detail,'progress-tracker');list.setAttribute('aria-label','Recorded order progress');current.steps.forEach((step,i)=>{const li=el('li',step,list,i<=current.index?'reached':'');if(i===current.index)li.setAttribute('aria-current','step');});
 for(const item of o.items||[]){const row=el('div',undefined,detail,'detail-row');el('strong',item.name,row);el('p',`Artwork: ${label(item.artwork_status)} · Production: ${label(item.production_status)}`,row);}
 el('p',o.delivery==='pickup'?'Local pickup by arrangement':o.delivery==='none'?'Digital service · no shipping':'Shipping to your recorded delivery address',detail);
 if(o.address)el('p',[o.address.line1,o.address.line2,o.address.suburb,o.address.state,o.address.postcode,o.address.country].filter(Boolean).join(', '),detail);
 tracking(detail,o);if(o.estimated_delivery_at)el('p','Estimated delivery '+date(o.estimated_delivery_at),detail);
 if(o.timeline?.length){const timeline=el('details',undefined,detail,'timeline');el('summary','Order updates',timeline);for(const u of o.timeline){const row=el('div',undefined,timeline,'timeline-row');el('time',date(u.created_at),row);el('p',u.message,row);}}
 mail(detail,'Need help with this order?','Order '+o.reference);
 if(config.paymentsEnabled&&o.payment_summary?.outstanding_cents>0&&o.payment_summary.state!=='quote_pending'&&['received','accepted'].includes(o.status)&&window.NetBudCustomerPayments)action(body,'Pay outstanding balance · '+money(o.payment_summary.outstanding_cents),()=>work(()=>window.NetBudCustomerPayments.start(o.id,o.reference)));
 return card;
}
export function clearDashboard(){for(const id of ['orders','recent-orders','overview-metrics','projects','quotes-payments','artwork-files','documents','addresses','next-action','latest-updates'])$(id)?.replaceChildren();if($('customer-name'))$('customer-name').textContent='Your account';if($('account-avatar'))$('account-avatar').textContent='NB';}
function websiteProgress(card,project,order,options){
 const panel=el('section',undefined,card,'quote-card');
 el('h3','Website progress',panel);badge(panel,project.stage);
 const preview=safeLink(project.preview_url);
 if(preview){
  const link=el('a','Open your website preview ↗',panel,'button-link');
  link.href=preview;link.target='_blank';link.rel='noopener noreferrer';
 }
 for(const feedback of project.feedback||[])el('p',date(feedback.created_at)+' · '+feedback.feedback,panel);
 if(!['received','accepted'].includes(order.status))return;
 const channel=el('details',undefined,panel);
 el('summary','Share project feedback',channel);
 const form=el('form',undefined,channel),label=el('label','Your feedback',form);
 const field=el('textarea',undefined,label);field.required=true;field.maxLength=2000;field.rows=4;
 const submit=el('button','Save feedback',form,'secondary-button');submit.type='submit';
 let pending=null;
 form.onsubmit=event=>{
  event.preventDefault();const message=field.value.trim();if(!message)return;
  if(pending?.message!==message)pending={message,request_id:crypto.randomUUID()};
  options.work(async()=>{
   submit.disabled=true;
   try{await options.api('project-feedback',{id:order.id,...pending});await options.reload();}
   finally{submit.disabled=false;}
  });
 };
}
export function renderDashboard(orders,options){
 clearDashboard();const profile=options.profile||{},name=[profile.first_name,profile.last_name].filter(Boolean).join(' ');if($('customer-name'))$('customer-name').textContent=name||'Your account';if($('account-avatar'))$('account-avatar').textContent=([profile.first_name?.[0],profile.last_name?.[0]].filter(Boolean).join('')||'NB').toUpperCase();
 const next=nextStep(orders);if(next&&$('next-action')){const box=el('section',undefined,$('next-action'),'next-action-card');const copy=el('div',undefined,box);el('span','YOUR NEXT STEP',copy,'eyebrow');el('h2',next.title,copy);el('p',next.copy,copy);if(next.url){const a=el('a',next.cta+' ↗',box,'button-link');a.href=next.url;a.target='_blank';a.rel='noopener noreferrer';}else action(box,next.cta+' →',()=>openSection(next.section));}
 const updates=orders.flatMap(o=>(o.timeline||[]).map(u=>({...u,reference:o.reference}))).sort((a,b)=>(Date.parse(b.created_at)||0)-(Date.parse(a.created_at)||0)).slice(0,4);if($('latest-updates')){if(!updates.length)el('p','Updates from your NetBud team will appear here.',$('latest-updates'),'activity-empty');for(const u of updates){const row=el('div',undefined,$('latest-updates'),'activity-item');el('time',date(u.created_at),row);el('p',u.message,row);el('span',u.reference,row,'activity-reference');}}
 const metrics=[['Orders on this page',orders.length],['Projects',orders.filter(o=>o.homepage_preview||o.delivery==='none').length],['Outstanding on this page',money(orders.reduce((sum,o)=>sum+(o.payment_summary?.outstanding_cents||0),0))]];
 for(const [title,value] of metrics){const m=el('div',undefined,$('overview-metrics'),'metric');el('span',title,m);el('strong',String(value),m);}
 if(!orders.length)empty($('recent-orders'),'Your next step starts here.','Your orders and projects will appear here once placed with your verified email.');else orders.slice(0,3).forEach(o=>orderCard($('recent-orders'),o,options,true));
 function filterOrders(){const filter=$('order-filter').value,term=($('order-search')?.value||'').trim().toLowerCase();const shown=orders.filter(o=>(filter==='all'||(filter==='complete'?o.status==='completed':!['completed','rejected','cancelled'].includes(o.status)))&&(!term||[o.reference,...(o.items||[]).map(i=>i.name)].join(' ').toLowerCase().includes(term)));$('orders').replaceChildren();if(!shown.length)empty($('orders'),'No matching orders','Try a different search or filter.',null);shown.forEach(o=>orderCard($('orders'),o,options));}
 $('order-filter').onchange=filterOrders;if($('order-search'))$('order-search').oninput=filterOrders;filterOrders();
 const work=new Map((Array.isArray(options.websiteProjects)?options.websiteProjects:[]).map(row=>[row.order_id,row]));
 const projects=orders.filter(o=>o.homepage_preview||o.delivery==='none'||work.has(o.id));if(!projects.length)empty($('projects'),'Space for your next big idea.','Your homepage previews and website projects will appear here.','/homepage-preview/','Explore the A$50 homepage preview');
 for(const o of projects){const card=orderCard($('projects'),o,options);const url=safeLink(o.homepage_preview?.preview_url);if(url){const a=el('a','Open your homepage preview ↗',card,'button-link');a.href=url;a.target='_blank';a.rel='noopener noreferrer';}if(work.has(o.id))websiteProgress(card,work.get(o.id),o,options);}
 if(!orders.length)empty($('quotes-payments'),'You’re all up to date.','Quotes and balances will appear here when an order is placed.');
 for(const o of orders){const box=el('article',undefined,$('quotes-payments'),'panel');el('h2',orderTitle(o.reference),box,'order-reference');const p=o.payment_summary;if(p){badge(box,p.state);el('p','Recorded order total '+money(o.total_cents)+' · Outstanding '+money(p.outstanding_cents),box);}else el('p','No payment status has been recorded.',box);
  for(const q of o.quotes||[]){
   const quote=el('section',undefined,box,'quote-card');
   el('h3',(q.proposal?'Quotation '+q.version:'Quote')+' · '+money(q.total_cents),quote);
   el('p',q.scope,quote);
   if(q.proposal){
    const rows=el('ul',undefined,quote);
    for(const item of q.items||[]){
     el('li',item.quantity+' × '+item.name+' · '+money(item.amount_cents)+(item.credit_cents?' · Includes '+money(item.credit_cents)+' homepage preview credit':''),rows);
    }
    const terms=el('details',undefined,quote);el('summary','Terms',terms);el('p',q.terms,terms);
    const schedule=q.payment_schedule;
    if(schedule){
     const scheduleBox=el('div',undefined,quote,'detail-row');el('strong','Payment schedule',scheduleBox);
     el('p',schedule.deposit_cents?'Upfront payment '+money(schedule.deposit_cents):schedule.mode==='completion'?'Payment on completion':'No upfront payment',scheduleBox);
     for(const stage of schedule.stages||[])el('p',stage.label+' · '+money(stage.amount_cents)+' · '+date(stage.due_date),scheduleBox);
     if(schedule.balance_cents)el('p','Final balance '+money(schedule.balance_cents)+(schedule.due_date?' · '+date(schedule.due_date):''),scheduleBox);
    }
   }
   const current=!q.accepted&&q.status!=='rejected'&&Date.parse(q.expires_at)>Date.now();
   el('p',q.accepted?'Accepted':q.status==='rejected'?'Declined':current?'Valid until '+date(q.expires_at):'Expired',quote);
   if(current){
    action(quote,'Accept this quote',()=>options.work(async()=>{
     if(q.proposal&&!window.confirm('Accept this quotation and its terms for '+money(q.total_cents)+'?'))return;
     await options.api('accept-quote',{version_id:q.id});await options.reload();
    }));
    if(q.proposal)action(quote,'Decline quotation',()=>options.work(async()=>{
     if(!window.confirm('Decline this quotation?'))return;
     await options.api('reject-quote',{version_id:q.id});await options.reload();
    }));
   }
  }
  if(options.config.paymentsEnabled&&p?.outstanding_cents>0&&p.state!=='quote_pending'&&['received','accepted'].includes(o.status)&&window.NetBudCustomerPayments){
   for(const deposit of o.deposit_options||[]){
    action(box,'Pay deposit for '+deposit.name+' · '+money(deposit.amount_cents),
     ()=>options.work(()=>window.NetBudCustomerPayments.start(o.id,o.reference,deposit.item_id)));
   }
   action(box,'Pay outstanding balance securely',()=>options.work(()=>window.NetBudCustomerPayments.start(o.id,o.reference)));
  }
 }
 const artwork=orders.filter(o=>o.items?.some(i=>i.artwork_status&&i.artwork_status!=='not_required'));if(!artwork.length)empty($('artwork-files'),'No artwork needed right now.','Artwork requirements and approval status will appear with relevant orders.',null);
 for(const o of artwork){const box=el('article',undefined,$('artwork-files'),'panel');el('h2',orderTitle(o.reference),box,'order-reference');for(const i of o.items||[])if(i.artwork_status&&i.artwork_status!=='not_required'){el('h3',i.name,box);badge(box,i.artwork_status);}el('p','For original image quality, email your artwork with your order number, name and phone number.',box);const a=el('a','Email artwork to orders@netbud.com.au ↗',box,'inline-link');a.href='mailto:orders@netbud.com.au?subject='+encodeURIComponent('Artwork · '+orderTitle(o.reference));const wa=el('a','WhatsApp NetBud ↗',box,'inline-link');wa.href='https://wa.me/61425714451?text='+encodeURIComponent('Artwork for '+orderTitle(o.reference));wa.target='_blank';wa.rel='noopener noreferrer';}
 el('div','Receipts are emailed after verified payment. For an invoice or another copy, contact us with your order number.',$('documents'),'section-note');if(!orders.length)empty($('documents'),'Your documents, together.','Order-related documents can be requested here after placing an order.',null);
 for(const document of options.documents||[]){
  const row=el('article',undefined,$('documents'),'document-row');
  el('h2',document.reference,row,'order-reference');
  el('span',orderTitle(document.order_reference)+' · '+date(document.issued_at)+' · '+money(document.total_cents),row);
  const view=el('a','View document',row,'inline-link');view.href='/account/#document='+encodeURIComponent(document.id);
  const a=el('a','Download PDF',row,'inline-link');a.href='/api/customer/document-pdf?'+new URLSearchParams({id:document.id});
 }
 for(const o of orders){const box=el('article',undefined,$('documents'),'document-row');el('h2',orderTitle(o.reference),box,'order-reference');el('span',date(o.created_at)+' · '+money(o.total_cents),box);let links=0;for(const [title,value] of [['View invoice',o.invoice_url],['View receipt',o.receipt_url]]){const url=safeLink(value);if(url){const a=el('a',title+' ↗',box,'inline-link');a.href=url;a.target='_blank';a.rel='noopener noreferrer';links++;}}if(!links)mail(box,'Request a document','Invoice / receipt · '+o.reference);}
 const addresses=new Set();for(const o of orders){if(o.delivery!=='shipping'||!o.address)continue;const value=[o.address.line1,o.address.line2,o.address.suburb,o.address.state,o.address.postcode,o.address.country].filter(Boolean).join(', ');if(!value||addresses.has(value))continue;addresses.add(value);const box=el('article',undefined,$('addresses'),'panel');el('h2','Delivery address',box);el('p',value,box);el('span','Recorded with '+o.reference,box,'muted');}
 if(!addresses.size)empty($('addresses'),'No delivery addresses yet.','Addresses recorded with shipped orders will appear here. Digital services do not need a shipping address.',null);else el('p','Choose your delivery address at checkout for each new order.',$('addresses'),'section-note');
}

export function showLinkedDocument(document,{showPayments,work,cardAvailable}){
 openSection('documents',false);
 const box=el('article',undefined,null,'panel');$('documents').prepend(box);
 el('h2',document.reference,box,'order-reference');
 el('p',orderTitle(document.order_reference)+' · Document total '+money(document.total_cents),box);
 el('p','Confirmed payments '+money(document.confirmed_cents)+' · Order balance '+money(document.outstanding_cents),box);
 const a=el('a','Download PDF',box,'inline-link');a.href='/api/customer/document-pdf?'+new URLSearchParams({id:document.id});
 if(document.payment?.acceptance_required){action(box,'Review quotation',showPayments);return;}
 const methods=document.payment?.methods||[];
 if(!methods.length){el('p','No payment is available through this document.',box);return;}
 el('p','Amount payable '+money(document.payment.amount_cents),box);
 if(methods.includes('card')&&cardAvailable&&window.NetBudCustomerPayments)action(box,'Pay by card',()=>work(()=>
  window.NetBudCustomerPayments.start(document.order_id,document.order_reference,undefined,document.id)));
 for(const [key,title,fields] of [['bank_transfer','Bank transfer',[['bank_name','Bank'],['account_name','Account name'],['bsb','BSB'],['account_number','Account number']]],
  ['payid','PayID',[['payid','PayID'],['registered_name','Registered name']]]]){
  if(!methods.includes(key)||!document.payment[key])continue;
  const method=el('details',undefined,box,'quote-card');el('summary',title,method);
  const details=document.payment[key];
  for(const [name,label] of [...fields,['reference','Payment reference']]){
   const value=name==='reference'?document.payment.reference:details[name];if(!value)continue;
   const row=el('div',undefined,method,'detail-row');el('span',label+' · '+value,row);
   action(row,'Copy '+label,()=>work(async()=>{await navigator.clipboard.writeText(value);}));
  }
  if(details.instructions)el('p',details.instructions,method);
  el('p','We’ll update this payment after confirming the funds have arrived.',method);
 }
}
