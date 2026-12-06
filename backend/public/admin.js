'use strict';
const $=id=>document.getElementById(id),money=v=>new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(v/100),date=v=>new Intl.DateTimeFormat('en-AU',{dateStyle:'short',timeStyle:'short',timeZone:'Australia/Sydney'}).format(new Date(v));
let session=null,view='orders',page=1,detail=null,staff=[],enquiry=null,busy=false,retry=null;
const labels={accept:'Accept order',reject:'Reject order',assign:'Assign staff',quote_draft:'Prepare revised quote draft',quote_prepare:'Prepare customer quote',quote_accept:'Record specific quote approval',manual_payment:'Record verified manual payment',refund_approve:'Approve refund (does not process funds)',production:'Authorise item processing / progress',shipment:'Record shipping or pickup',complete:'Complete order',draft_email:'Email customer — prepare draft',request_artwork:'Request artwork — mock queue',request_payment:'Request payment — mock queue, no link',order_update:'Email order update / private pickup instructions',tracking_details:'Send tracking details — mock queue',note:'Add private internal note',enquiry_intake:'Create synthetic enquiry',enquiry_assign:'Assign enquiry',enquiry_status:'Update enquiry status',invite:'Prepare staff invitation draft',staff_permission:'Change staff permissions'};
const config={accept:[],reject:[],assign:['staff_id'],quote_draft:['item_id','amount','deposit','scope','milestones','validity_days'],quote_prepare:['version_id'],quote_accept:['version_id','evidence'],manual_payment:['item_id','amount','kind','evidence','verified'],refund_approve:['amount','reason'],production:['item_id','production_status'],shipment:['shipment_id','shipment_status','tracking','dispatch_date','notes','shipment_items','pickup_confirmed'],complete:[],draft_email:['message'],request_artwork:['message'],request_payment:['message'],order_update:['message'],tracking_details:['message'],note:['note'],enquiry_intake:['name','email','phone','message','source','type'],enquiry_assign:['staff_id'],enquiry_status:['enquiry_status'],invite:['email','staff_role'],staff_permission:['staff_id','staff_role','active']};
Object.assign(labels,{retention_hold:'Place or release a lawful artwork retention hold',retention_record:'Record completed external artwork deletion',refund_record:'Record independently verified external refund',proof_prepare:'Register reviewed emailed proof version',proof_approve:'Record actual customer proof approval'});
Object.assign(config,{retention_hold:['hold','reason'],retention_record:['evidence','verified'],refund_record:['approval_id','evidence','verified'],proof_prepare:['item_id','manifest','reference','reviewed'],proof_approve:['item_id','proof_id','from_email','reply_hash','evidence','received_at','verified']});
labels.dispute_review='Review resolved Stripe dispute hold';config.dispute_review=['dispute','event_reference','evidence','verified'];
labels.preview_update='Update homepage preview and share link';config.preview_update=['stage','preview_url','message'];
labels.preview_website='Create full website quotation order';config.preview_website=[];
function say(s){$('feedback').textContent=s;$('feedback').focus();}
function out(){document.body.classList.remove('workspace-active');$('staff-identity').textContent='';$('attention').replaceChildren();$('recent-orders').replaceChildren();session=null;detail=null;staff=[];enquiry=null;retry=null;view='orders';page=1;$('global-search').hidden=true;$('global-search-fields').replaceChildren();$('enquiry-detail').replaceChildren();$('enquiry-detail').hidden=true;$('action-fields').replaceChildren();$('workspace').hidden=true;$('login').hidden=false;$('table').replaceChildren();$('detail').replaceChildren();$('customer-detail').replaceChildren();$('overview').replaceChildren();$('draft-body').value='';$('draft').hidden=true;}
async function api(path,body,key){const r=await fetch('/api/admin/'+path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':body instanceof Blob?body.type:'application/json',...(window.NetBudStaff?.token()?{Authorization:'Bearer '+window.NetBudStaff.token()}:{}),...(session?.csrf?{'X-CSRF-Token':session.csrf}:{}),...(key?{'Idempotency-Key':key}:{})},...(body?{body:body instanceof Blob?body:JSON.stringify(body)}:{})});if(!r.ok){const data=await r.json();if(r.status===401)out();const messages={access_denied:'You do not have permission for this record or action.',invalid_transition:'This action requires a different order stage, payment, quote or validated artwork.',artwork_validation_unavailable:'Physical production is blocked until secure artwork validation and approval are enabled.',fresh_mfa_required:'Sign out and sign in with your authenticator to confirm this change.',invalid_catalogue_image:'Choose a valid JPEG, PNG or WebP file under 1 MB after resizing.',image_storage_unavailable:'Image storage is temporarily unavailable. Try again shortly.',idempotency_conflict:'This record was changed. Reopen it before saving again.',discount_code_exists:'That discount code already exists. Open it to make changes.',price_changed:'The price has changed. Review a fresh total before creating the order.',quote_proposal_required:'Review or revise this item through its saved quotation.',staff_removal_unavailable:'Auth could not confirm removal. Check the archived sign-in status before trying again.',staff_removal_unconfirmed:'Removal is still being verified. Reopen the archived sign-in panel to check its status.',invalid_contact:'Enter the customer’s full name and a valid phone number.',invalid_input:'Please check the fields, amounts and selected records.',csrf_denied:'Refresh your session before trying again.',rate_limited:'Please wait before making more requests.'};throw Error(messages[data.error]||'Could not confirm the change. Keep the same fields and retry safely.');}return /^(export|business-export|quote-draft-pdf)(?:\?|$)/.test(path)||path.startsWith('catalogue-image?id=')||r.headers.get('Content-Type')==='application/pdf'?r.blob():r.json();}
function el(tag,text,parent){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(parent)parent.append(n);return n;}
function table(rows){$('table').replaceChildren();if(!rows.length){el('p','No matching records.',$('table'));return;}const t=el('table',undefined,$('table'));if(view==='orders'&&session?.role==='owner')t.className='owner-orders';const head=el('thead',undefined,t),hr=el('tr',undefined,head),columns=(view==='orders'?['reference','date','name','email','phone','products','total','received','outstanding','status','payment','assigned','tracking'].filter(k=>k in rows[0]):view==='customers'?['name','email','phone','created_at','orders'].filter(k=>k in rows[0]):Object.keys(rows[0]));for(const key of columns){const h=el('th',key.replaceAll('_',' '),hr);h.scope='col';}const body=el('tbody',undefined,t);for(const row of rows){const tr=el('tr',undefined,body);for(const key of columns){const td=el('td',undefined,tr),value=row[key];td.dataset.label=key.replaceAll('_',' ');if(key==='reference'||(key==='name'&&view==='customers')||(key==='id'&&['enquiries','staff'].includes(view))){const b=el('button',key==='reference'&&/^\d{9}$/.test(String(value))?'Order #'+value:String(value),td);b.type='button';b.className='record-link';b.title=String(value);b.setAttribute('aria-label','Open '+String(value));b.onclick=()=>act(async()=>{if(view==='orders')await openOrder(row.id);else if(view==='customers')await openCustomer(row);else if(view==='enquiries'){if(session.role==='owner'&&document.body.dataset.production==='true')await openEnquiry(row.id);else{enquiry=row.id;say('Enquiry selected. Choose an enquiry action below.');}}else say('Choose this staff member in the action form.');});}else if(['total','received','outstanding'].includes(key))td.textContent=money(value);else if(['date','created_at'].includes(key))td.textContent=date(value);else if(['status','payment'].includes(key)&&value){const badge=el('span',String(value).replaceAll('_',' '),td);badge.className='record-state';badge.dataset.state=value;}else td.textContent=value&&typeof value==='object'?JSON.stringify(value):String(value??'');}}}
async function overview(){const data=await api('overview');$('overview').replaceChildren();for(const key of ['new_orders','awaiting_acceptance','awaiting_payment','awaiting_artwork','in_production','ready_dispatch','completed','new_enquiries','received_cents','outstanding_cents','assigned_orders','assigned_enquiries'].filter(k=>k in data)){const value=data[key];const card=el('div',undefined,$('overview'));card.className='metric';el('span',({received_cents:'Money received',outstanding_cents:'Outstanding payments',ready_dispatch:'Ready to dispatch'})[key]||key.replaceAll('_',' '),card);el('strong',key.endsWith('_cents')?money(value):String(value),card);}}
async function refresh(){if(view==='overview'||view==='notifications'||view==='templates')return;const query=new URLSearchParams({page,size:20,search:$('search').value,status:$('status').value,sort:session.role==='owner'?$('sort').value:'date'});$('view-title').textContent=view[0].toUpperCase()+view.slice(1);if(view==='reports'){const data=await api('reports');table(Object.entries(data).filter(([,v])=>!Array.isArray(v)).map(([metric,value])=>({metric,value})));for(const [key,rows] of Object.entries(data))if(Array.isArray(rows)){const details=el('details',undefined,$('table'));el('summary',key.replaceAll('_',' '),details);for(const row of rows)el('p',Object.entries(row).map(([k,v])=>`${k}: ${['created_at','updated_at','recorded_at'].includes(k)?date(v):v}`).join(' · '),details);}}else if(view==='staff'){staff=await api('staff');table(staff);}else{const result=await api(view+'?'+query);table(view==='enquiries'?result.rows.map(e=>({id:e.id,created_at:e.created_at,name:e.fields.name,email:e.fields.email,phone:e.fields.phone,message:e.fields.message,source:e.source_url,type:e.form_type,assigned:e.assigned_to,status:e.status})):result.rows);$('next').disabled=result.rows.length<20;}$('previous').disabled=page===1;$('page-label').textContent='Page '+page;}
async function openOrder(id,pickupId=null){detail=await api('order?id='+encodeURIComponent(id));const box=$('detail');box.hidden=false;box.replaceChildren();el('h2',detail.reference&&/^\d{9}$/.test(detail.reference)?'Order #'+detail.reference:'Order '+(detail.reference||'NB-'+id.toUpperCase()),box);const copy=el('button','Copy order number',box);copy.type='button';copy.onclick=()=>navigator.clipboard.writeText(detail.reference||'NB-'+id.toUpperCase()).then(()=>say('Order reference copied.')).catch(()=>say('Select and copy the displayed order number.'));el('p','Order status: '+detail.status,box);const shortcuts=el('div',undefined,box);shortcuts.className='order-shortcuts';for(const [action,title] of [['accept','Accept order'],['shipment','Shipping or pickup'],['order_update','Email customer'],['note','Internal note'],['quote_draft','Prepare quote']]){if(![...$('action').options].some(o=>o.value===action)||action==='accept'&&detail.status!=='received'||action==='shipment'&&detail.delivery==='none')continue;const button=el('button',title,shortcuts);button.type='button';button.onclick=()=>{$('action').value=action;fields();$('action').focus();};}if(detail.customer)el('p',[detail.customer.name,detail.customer.email,detail.customer.phone].filter(Boolean).join(' · '),box);else if(detail.recipient)el('p',[detail.recipient,detail.phone].filter(Boolean).join(' · '),box);if(detail.total!==undefined)el('p','Total '+money(detail.total)+' · received '+money(detail.received)+' · outstanding '+money(Math.max(0,detail.total-detail.received)),box);if(detail.delivery)el('p','Delivery: '+detail.delivery,box);if(detail.address)el('p',[detail.address.line1,detail.address.line2,detail.address.suburb,detail.address.state,detail.address.postcode].filter(Boolean).join(', '),box);
for(const item of detail.items||[]){el('h3',item.quantity+' × '+item.name,box);el('p','Production: '+item.production+' · artwork: '+item.artwork+' · quote: '+item.quote+(item.payment?' · payment: '+item.payment:''),box);}for(const q of detail.quotes||[]){el('h3','Quote version '+q.version+' · '+q.stage,box);el('p',money(q.total_cents)+' · deposit '+money(q.deposit_cents)+' · valid until '+date(q.expires_at),box);el('p',q.scope,box);}for(const ship of detail.shipments||[])el('p','Shipment: '+ship.status+' · '+ship.carrier+(ship.tracking?' · '+ship.tracking:'')+(ship.dispatched_at?' · '+date(ship.dispatched_at):''),box);if(session.role==='owner'&&document.body.dataset.production==='true')for(const shipment of detail.shipments||[])addTrackingCorrection(box,detail,shipment);for(const payment of detail.payments||[])el('p','Recorded payment: '+payment.kind+' · '+money(payment.amount_cents)+' · '+payment.status,box);for(const refund of detail.refunds||[])el('p','Refund approved, not processed: '+money(refund.amount_cents)+' · '+refund.reason,box);for(const note of detail.notes||[])el('p','Private note: '+note.note,box);for(const d of detail.designs||[])el('p','Design: '+d.name+' · '+(d.instructions||'No instructions supplied'),box);el('p','Uploads and online approval remain disabled. Owner-managed emailed proofs require a registered version and actual customer reply evidence.',box);if(detail.manual_retention)el('p','Temporary artwork retention: '+detail.manual_retention.state+(detail.manual_retention.legal_hold?' · lawful hold in place':'')+(detail.manual_retention.ready?' · owner deletion review due':''),box);for(const p of detail.manual_proofs||[])el('p','Emailed proof '+p.version+' · '+(p.approval?'customer reply recorded':'awaiting actual customer reply')+' · '+p.id,box);for(const r of detail.stripe_live?.receipts||[])el('p','Verified Stripe receipt: '+money(r.amount_cents)+' · '+r.payment_intent,box);for(const d of detail.stripe_live?.disputes||[]){const latest=d.history.at(-1);el('p','Stripe dispute '+d.dispute_id+' · '+(latest?.status||'review pending')+' · disputed '+money(d.amount_cents)+(latest?' · recorded funds withdrawn '+money(latest.withdrawn_cents):'')+' · '+(d.requires_review?'production/payment hold — owner review required':'owner reviewed'),box);}if(session.role==='owner'&&document.body.dataset.production==='true'){if(detail.items?.some(item=>item.quote&&item.quote!=='not_required')){const {mountQuoteProposals}=await import('/admin/quote-proposals.js');mountQuoteProposals(box,{api,date,order:{...detail,id},compose:subject=>revealOrderEmail(subject)});}if(['shipping','pickup'].includes(detail.delivery)){const {mountFulfilmentFollowup}=await import('/admin/fulfilment-followup.js');mountFulfilmentFollowup(box,{api,date,order:{...detail,id},pickupId});}const {mountFinancialDocuments}=await import('/admin/financial-documents.js');mountFinancialDocuments(box,{api,date,order:{...detail,id}});composeOrderEmail(detail,detail.reference||'NB-'+id.toUpperCase(),box);}fields();if(!pickupId||detail.delivery!=='pickup')box.focus();}
function openProof(orderId,itemId,action){
 return act(async()=>{
  await go('orders');
  await openOrder(orderId);
  const item=detail.items?.find(record=>record.id===itemId);
  if(detail.status!=='accepted'||!item?.physical||item.production!=='pending'){
   say('Proofs can be recorded for an accepted physical item before production starts.');
   return;
  }
  if(![...$('action').options].some(option=>option.value===action))return;
  $('action').value=action;
  fields();
  $('f-item_id').value=itemId;
  $('f-item_id').dispatchEvent(new Event('change'));
  $('action').focus();
 });
}
function refreshProofOptions(){
 const item=$('f-item_id').value;
 const select=$('f-proof_id');
 const latest=(detail?.manual_proofs||[]).filter(proof=>proof.item_id===item)
  .reduce((current,proof)=>!current||proof.version>current.version?proof:current,null);
 select.replaceChildren(new Option(latest&&!latest.approval?'Select the proof that was approved':'No proof awaiting approval for this item',''));
 if(latest&&!latest.approval)select.append(new Option('Proof version '+latest.version,latest.id));
}
function addLocalDigest(container,input,title){
 const picker=el('input',undefined,el('label',title,container));
 picker.type='file';
 const status=el('p',undefined,container);
 status.setAttribute('role','status');
 let selection=0;
 picker.onchange=async()=>{
  const current=++selection;
  const file=picker.files[0];
  if(!file){input.setCustomValidity('');return;}
  input.value='';
  if(!file.size||file.size>10000000){
   input.setCustomValidity('');
   picker.value='';
   status.textContent='Choose a non-empty file of 10 MB or less.';
   return;
  }
  input.setCustomValidity('Wait for the file fingerprint to finish.');
  status.textContent='Calculating the file fingerprint…';
  try{
   const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
   if(current!==selection)return;
   input.value=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
   status.textContent='File fingerprint added.';
  }catch{
   if(current!==selection)return;
   status.textContent='Could not read the file. Choose it again or enter its SHA-256 fingerprint.';
  }
  input.setCustomValidity('');
  picker.value='';
 };
}
function fields(){const action=$('action').value;$('action-fields').replaceChildren();for(const key of config[action]||[]){const wrap=el('div',undefined,$('action-fields')),label=el('label',key.replaceAll('_',' '),wrap);label.textContent=({item_id:'Order item',manifest:'Proof version',reference:'Proof delivery / archive reference',reviewed:'I reviewed these proof files safely and matched every design',reply_hash:'SHA-256 of archived approval reply',from_email:'Customer reply email',received_at:'Actual approval reply time',hold:'Hold temporary artwork deletion',evidence:'Private evidence reference',approval_id:'Approved refund',proof_id:'Proof version to approve'})[key]||label.textContent;if(key==='manifest')label.hidden=true;label.htmlFor='f-'+key;let input;if(['staff_id','item_id','version_id','proof_id','approval_id','staff_role','kind','production_status','shipment_status','enquiry_status','shipment_id','dispute'].includes(key)){input=el('select',undefined,wrap);let options=[];if(key==='dispute')options=(detail?.stripe_live?.disputes||[]).filter(d=>d.requires_review).map(d=>[d.dispute_id,d.dispute_id+' · '+(d.history.at(-1)?.status||'review pending')]);if(key==='staff_id')options=staff.map(s=>[s.user_id,`${s.role} · ${s.user_id}`]);if(key==='item_id')options=(detail?.items||[]).filter(i=>!action.startsWith('proof_')||i.physical&&i.production==='pending').map(i=>[i.id,i.name]);if(key==='version_id')options=(detail?.quotes||[]).map(v=>[v.id,`Version ${v.version} · ${money(v.total_cents)} · ${v.stage}`]);if(key==='shipment_id')options=[['','New ready shipment'],...(detail?.shipments||[]).map(s=>[s.id,`${s.status} · ${s.id}`])];if(key==='approval_id')options=(detail?.refunds||[]).map(r=>[r.id,'Approved refund '+money(r.amount_cents)]);if(key==='proof_id')$('f-item_id').onchange=refreshProofOptions;if(key==='staff_role')options=['designer','fulfilment','support'].map(x=>[x,x]);if(key==='kind')options=[['deposit','Deposit'],['balance','Balance']];if(key==='production_status')options=['processing','ready','completed'].map(x=>[x,x]);if(key==='shipment_status')options=['ready','shipped','collected'].map(x=>[x,x]);if(key==='enquiry_status')options=['new','contacted','quoted','closed'].map(x=>[x,x]);for(const [value,title] of options){const o=el('option',title,input);o.value=value;}}
else if(key==='manifest'){input=el('fieldset',undefined,wrap);el('legend','Proofs for each design',input);el('p','Register every distinct design in this version. Use the exact reviewed file you sent and its private archive reference. File fingerprints are calculated on this device.',input);const add=el('button','Add proof design',input);add.type='button';const append=()=>{if(input.querySelectorAll('.proof-row').length>=5){say('Up to five proof designs are supported.');return;}const row=el('div',undefined,input);row.className='stage-row proof-row';for(const [name,title] of [['sha256','Proof SHA-256'],['reference','Private proof reference']]){const l=el('label',title,row),field=el('input',undefined,l);field.dataset.proof=name;field.required=true;field.maxLength=name==='sha256'?64:500;if(name==='sha256'){field.pattern='[a-fA-F0-9]{64}';addLocalDigest(row,field,'Choose the reviewed proof file');}else field.minLength=5;}const remove=el('button','Remove proof design',row);remove.type='button';remove.onclick=()=>row.remove();};add.onclick=append;append();}
else if(key==='milestones'){input=el('div',undefined,wrap);el('p','Optional payment stages must add up to the full quote amount. Include the deposit as a stage if you use stages.',input);const add=el('button','Add payment stage',input);add.type='button';add.onclick=()=>{if(input.querySelectorAll('.stage-row').length>=8){say('Up to eight payment stages are supported.');return;}const row=el('div',undefined,input);row.className='stage-row';for(const [name,title,type] of [['label','Stage description','text'],['amount','Amount (AUD)','number'],['due','Due date','date']]){const label=el('label',title,row),field=el('input',undefined,label);field.dataset.stage=name;field.type=type;field.required=true;if(type==='number'){field.min='0.01';field.step='0.01';}}const remove=el('button','Remove stage',row);remove.type='button';remove.onclick=()=>row.remove();};}
else if(key==='shipment_items'){input=el('div',undefined,wrap);for(const item of (detail?.items||[]).filter(i=>i.physical)){const l=el('label',item.name,input);l.className='item-check';const check=el('input',undefined,l);check.type='checkbox';check.dataset.item=item.id;const qty=el('input',undefined,l);qty.type='number';qty.min=1;qty.max=item.quantity;qty.value=1;qty.setAttribute('aria-label',item.name+' shipment quantity');}}
else{input=el(['scope','message','note','notes','milestones','manifest'].includes(key)?'textarea':'input',undefined,wrap);if(key==='validity_days'){input.type='number';input.min=1;input.max=90;input.value=14;}if(['amount','deposit'].includes(key)){input.type='number';input.min=0;input.step='0.01';input.value=0;}if(['verified','active','pickup_confirmed','reviewed','hold'].includes(key)){input.type='checkbox';input.checked=key==='active';}if(key==='email')input.type='email';if(key==='milestones'){input.value='[]';el('p','Optional stages as [{"label":"Deposit","amount_cents":100,"due_date":"2026-12-01"}]. Stages must sum to the quote total.',wrap);}if(key==='source')input.value='https://example.test/contact/';if(key==='type')input.value='Test enquiry';if(key==='dispatch_date'||key==='received_at')input.type='datetime-local';if(key==='manifest'){input.placeholder='[{"design":1,"sha256":"64 hex characters","reference":"private proof archive reference"}]';}if(key==='from_email')input.type='email';}
input.id='f-'+key;if(key==='proof_id')refreshProofOptions();if(key==='reply_hash'){input.pattern='[a-fA-F0-9]{64}';input.maxLength=64;addLocalDigest(wrap,input,'Choose the archived reply to calculate its fingerprint here');}if(key==='dispute')input.onchange=()=>{const d=detail?.stripe_live?.disputes?.find(d=>d.dispute_id===input.value),field=$('f-event_reference');if(field)field.value=d?.history.at(-1)?.event_id||'';};if(key==='event_reference'){input.readOnly=true;const selected=$('f-dispute')?.value,d=detail?.stripe_live?.disputes?.find(d=>d.dispute_id===selected);input.value=d?.history.at(-1)?.event_id||'';}if(!['shipment_items','milestones','tracking','dispatch_date','notes','shipment_id','active','pickup_confirmed','hold'].includes(key))input.required=true;}}
async function act(fn){if(busy)return;busy=true;$('save').disabled=true;try{await fn();}catch(e){say(e.message);}finally{busy=false;$('save').disabled=false;}}
function configure(){const owner=session.role==='owner',support=session.role==='support';$('role').textContent='Synthetic '+session.role;if($('customers-tab'))$('customers-tab').hidden=!owner;$('reports-tab').hidden=!owner;$('staff-tab').hidden=!owner;$('export').hidden=!owner;$('enquiries-tab').hidden=!allowed('enquiries',support);$('orders-tab').hidden=!allowed('orders');$('sort').disabled=!owner;$('action').replaceChildren();const actions=owner?Object.keys(config).filter(action=>action!=='dispute_review'||session.livePaymentsEnabled):session.role==='fulfilment'?['note','shipment']:support?['note','draft_email','request_artwork','order_update','tracking_details','enquiry_status']:['note'];for(const a of actions.filter(a=>allowed(a)&&(a==='enquiry_status'?allowed('enquiries',support):allowed('orders')))){const o=el('option',labels[a],$('action'));o.value=a;}fields();}
const viewTitles={overview:'Overview',orders:'Orders','manual-orders':'Manual Orders',pickups:'Pickup appointments',projects:'Website Projects',artwork:'Artwork',catalogue:'Products & Services',business:'Business Settings',customers:'Customers',enquiries:'Enquiries',reports:'Analytics & Reports',staff:'Staff & Access',notifications:'Email delivery history',templates:'Email templates'};
function allowed(permission,fallback=true){
 return session.role==='owner'||(Array.isArray(session.capabilities)?session.capabilities.includes(permission):fallback);
}
function canOpen(name){
 if(name==='overview')return true;
 if(name==='orders')return allowed('orders');
 if(['catalogue','business','manual-orders','pickups','projects','artwork','templates'].includes(name)&&document.body.dataset.production!=='true')return false;
 if(name==='enquiries')return allowed('enquiries',session.role==='support');
 return session.role==='owner'&&Object.hasOwn(viewTitles,name);
}
function showView(){
 for(const name of Object.keys(viewTitles))$(name+'-tab').setAttribute('aria-current',name===view?'page':'false');
 $('owner-overview').hidden=view!=='overview';
 $('owner-records').hidden=view==='overview';
 $('owner-filters').hidden=!['orders','customers','enquiries'].includes(view);
 $('owner-pagination').hidden=!['orders','customers','enquiries'].includes(view);
 $('owner-actions').hidden=!$('action').options.length||!['orders','enquiries','staff'].includes(view)||view==='staff'&&document.body.dataset.production==='true';
 $('business-exports').hidden=view!=='reports'||session.role!=='owner';
 $('detail').hidden=view!=='orders'||!detail;
 $('customer-detail').hidden=true;
 $('enquiry-detail').hidden=true;
 $('view-title').textContent=viewTitles[view];
}
async function attention(){
 if(!allowed('orders')){$('attention').replaceChildren();$('recent-orders').replaceChildren();return;}
 const [result,recent]=await Promise.all([api('orders?size=10&page=1&sort=date&status=received'),api('orders?size=5&page=1&sort=date')]);
 const activity=$('recent-orders');activity.replaceChildren();
 if(!recent.rows.length)el('p','No recent orders.',activity);
 for(const order of recent.rows){const row=el('div',undefined,activity);row.className='attention-row';el('strong','Order received · '+order.reference,row);if(order.date)el('time',date(order.date),row);}
 const box=$('attention');box.replaceChildren();
 if(session.role==='owner'&&document.body.dataset.production==='true'){
  try{
   const [{showAttention},queue]=await Promise.all([import('/admin/owner-reporting.js'),api('reporting?view=attention')]);
   showAttention(box,queue,row=>act(async()=>{
    if(row.section==='notifications'){await go('notifications',{orderId:row.record_id});return;}
    if(row.section==='artwork'||row.section==='projects'){await go(row.section,{focusOrder:row.record_id});return;}
    if(row.reason==='pickup'){await go('pickups');return;}
    await go(row.section);
    if(row.section==='orders')await openOrder(row.record_id);
    if(row.section==='enquiries')await openEnquiry(row.record_id);
   }),date);
   return;
  }catch{/* Show the existing order review list if the wider queue is unavailable. */}
 }
 if(!result.rows.length){el('p','No orders awaiting review.',box);return;}
 for(const order of result.rows){
  const hours=Math.max(0,Math.floor((Date.now()-Date.parse(order.date))/3600000));
  const row=el('div',undefined,box);row.className='attention-row';
  const text=el('div',undefined,row);
  el('strong',order.name||order.reference,text);
  const timing=Number.isFinite(hours)?' · '+hours+'h since submission':'';
  el('p',(hours>=24?'Review overdue':hours>=20?'Review deadline approaching':'Awaiting acceptance')+timing,text);
  const button=el('button','Open '+order.reference,row);button.type='button';
  button.onclick=()=>act(async()=>{await go('orders');await openOrder(order.id);});
 }
}
async function go(name,options){
 if(!canOpen(name))return;
 view=name;page=1;enquiry=null;history.replaceState(null,'','#'+name);closeMenu();showView();
 if(view==='overview'){await overview();try{await attention();if(session.role==='owner'&&document.body.dataset.production!=='true')await failedMailReminder();}catch{ $('attention').textContent='Order reminders are temporarily unavailable.';$('recent-orders').replaceChildren();}return;}
 if(view==='notifications'){await emailHistory(options);return;}
 if(view==='manual-orders'){
  const {showManualOrders}=await import('/admin/manual-orders.js');
  await showManualOrders({container:$('table'),api,date,viewOrder:id=>act(async()=>{await go('orders');await openOrder(id);})});return;
 }
 if(view==='pickups'){
  const {showPickupQueue}=await import('/admin/fulfilment-followup.js');
  await showPickupQueue({container:$('table'),api,openPickup:row=>act(async()=>{
   await go('orders');await openOrder(row.order_id,row.delivery_id);
  })});return;
 }
 if(view==='projects'||view==='artwork'){
  const {showProjectWorkspace}=await import('/admin/project-workspace.js');
  await showProjectWorkspace({container:$('table'),api,date,kind:view,
   viewOrder:id=>act(async()=>{await go('orders');await openOrder(id);}),openProof,compose:openOrderComposer,focusOrder:options?.focusOrder});return;
 }
 if(view==='catalogue'){
  const {showCatalogueManagement}=await import('/admin/catalogue-management.js');
  await showCatalogueManagement({container:$('table'),api});return;
 }
 if(view==='business'){
  const {showBusinessSettings}=await import('/admin/business-settings.js');
  await showBusinessSettings({container:$('table'),api});return;
 }
 if(view==='reports'&&document.body.dataset.production==='true'){
  const {showAnalytics}=await import('/admin/owner-reporting.js');
  await showAnalytics({container:$('table'),api});return;
 }
 if(view==='staff'&&document.body.dataset.production==='true'){
  const {showStaffManagement}=await import('/admin/staff-management.js');
  await showStaffManagement({container:$('table'),api,date});return;
 }
 if(view==='templates'){
  const {showMailTemplates}=await import('/admin/mail-template-editor.js');
  await showMailTemplates({container:$('table'),api,owner:session.email||'bilal@netbud.com.au',date});return;
 }
 await refresh();showView();
}

const mailStatuses={queued:'Queued',sending:'Sending',accepted:'Accepted by provider',delivered:'Delivered',failed:'Failed',uncertain:'Outcome unknown',bounced:'Bounced',expired:'Expired',sent:'Legacy handoff'};
async function failedMailReminder(){
 const {rows}=await api('communications?status=failed');
 if(!rows.length)return;
 const row=el('div',undefined,$('attention'));row.className='attention-row';
 el('strong','Order email failures need review',row);
 const open=el('button','Review failed emails',row);open.type='button';open.onclick=()=>act(()=>go('notifications',{status:'failed'}));
}
async function emailHistory({status='',orderId='',customerId='',currentPage=1}={}){
 const section=$('table');section.replaceChildren();
 const controls=el('div',undefined,section);controls.className='toolbar';
 const label=el('label','Delivery status',controls);label.htmlFor='mail-status';
 const filter=el('select',undefined,controls);filter.id='mail-status';filter.append(new Option('All statuses',''));
 for(const [value,title] of Object.entries(mailStatuses))filter.append(new Option(title,value));
 filter.value=status;filter.onchange=()=>act(()=>emailHistory({status:filter.value,orderId,customerId}));
 const params=new URLSearchParams({status,page:currentPage});if(orderId)params.set('order_id',orderId);if(customerId)params.set('customer_id',customerId);
 const list=el('div',undefined,section);list.setAttribute('aria-live','polite');list.textContent='Loading email records…';
 const {rows}=await api('communications?'+params);list.replaceChildren();
 if(!rows.length)el('p','No emails match this view.',list);
 for(const item of rows){
  const card=el('article',undefined,list);card.className='attention-row';
  const copy=el('div',undefined,card);
  el('strong',item.subject||item.message_type.replaceAll('_',' '),copy);
  el('p',[item.customer,item.recipient,item.order_number?'Order '+item.order_number:''].filter(Boolean).join(' · '),copy);
  el('p',mailStatuses[item.status]||item.status,copy);
  el('p',(item.recorded_at?date(item.recorded_at)+' · ':'')+item.attempts+' attempt(s)',copy);
  if(item.accepted_at)el('p','Accepted '+date(item.accepted_at),copy);
  if(item.delivered_at)el('p','Delivery reported '+date(item.delivered_at),copy);
  if(item.failure_event)el('p','Provider reported '+item.failure_event.replace('email.',''),copy);
  else if(item.dispatch_failure){
   const labels={render_or_configuration:'The email could not be prepared or sending was unavailable.',provider_rejected:'The email provider rejected the request.',provider_rate_limited:'Provider rate limit reached.',provider_outcome_unknown:'The provider result is uncertain.'};
   el('p',(labels[item.dispatch_failure]||'Email attempt needs review.')+(item.dispatch_http_status?' HTTP '+item.dispatch_http_status:''),copy);
  }else if(item.status==='failed')el('p','Failed before provider acceptance could be recorded.',copy);
  if(item.retry_eligible){const retryButton=el('button','Retry email',card);retryButton.type='button';retryButton.onclick=()=>act(async()=>{await api('communications',{action:'retry',data:{id:item.id}});await emailHistory({status,orderId,customerId,currentPage});say('Email queued for retry.');});}
 }
 const pagination=el('div',undefined,section);pagination.className='toolbar';
 for(const [title,delta,enabled] of [['Previous',-1,currentPage>1],['Next',1,rows.length===25]]){
  const button=el('button',title,pagination);button.type='button';button.disabled=!enabled;button.onclick=()=>act(()=>emailHistory({status,orderId,customerId,currentPage:currentPage+delta}));
 }
}
async function openCustomer(customer){
 const {rows,verified_recipient:recipient}=await api('communications?'+new URLSearchParams({scope:'customer',customer_id:customer.id}));
 const section=$('customer-detail');section.replaceChildren();section.hidden=false;
 const heading=el('h2',customer.name,section);
 const details=el('p',[customer.email,customer.phone].filter(Boolean).join(' · '),section);
 if(session.role==='owner'&&document.body.dataset.production==='true'){
  const {mountContactEditor}=await import('/admin/owner-contacts.js');
  mountContactEditor(section,customer,{api,onSaved:record=>{
   heading.textContent=[record.first_name,record.last_name].join(' ');
   details.textContent=[record.email,record.phone].filter(Boolean).join(' · ');
  }});
 }
 if(rows.length){
  const email=el('button','Email this customer about the latest order',section);email.type='button';
  email.onclick=()=>openOrderComposer(rows[0].id);
 }else if(recipient){
  mountEmailComposer(section,{target:{customer_id:customer.id},recipient,defaultSubject:'NetBud · Your account'});
 }else if(customer.email){
  const email=el('a','Open an email draft',section);
  email.href='mailto:'+encodeURIComponent(customer.email).replaceAll('%40','@')+'?subject='+encodeURIComponent('NetBud · Your account');
 }
 el('h3','Recent orders',section);
 if(!rows.length)el('p','No orders are linked to this account.',section);
 for(const order of rows){
  const row=el('div',undefined,section);row.className='attention-row';
  el('span',order.reference+' · '+order.status+' · '+date(order.created_at),row);
  const button=el('button','Open order and email options',row);button.type='button';
  button.onclick=()=>act(async()=>{await go('orders');await openOrder(order.id);});
 }
 const history=el('button','View customer email history',section);history.type='button';
 history.onclick=()=>act(()=>go('notifications',{customerId:customer.id}));
 section.focus();
}
async function openEnquiry(id){
 const result=await api('enquiry?'+new URLSearchParams({id}));
 enquiry=result.id;
 const {presentEnquiry}=await import('/admin/owner-contacts.js');
 presentEnquiry($('enquiry-detail'),result,{date,choose:action=>{
  $('action').value=action;fields();$('action').focus();
 }});
}
function configureGlobalSearch(){
 const search=$('global-search'),root=$('global-search-fields');
 search.hidden=session.role!=='owner'||document.body.dataset.production!=='true';
 root.replaceChildren();search.open=false;
 search.ontoggle=async()=>{
  if(!search.open||root.childElementCount||search.hidden)return;
  try{
   const {mountGlobalSearch}=await import('/admin/global-search.js');
   if(search.hidden||!session||session.role!=='owner')return;
   mountGlobalSearch({container:root,api,activate:row=>act(async()=>{
    search.open=false;
    if(row.kind==='customer'){await go('customers');await openCustomer(row);}
    else if(row.kind==='enquiry'){await go('enquiries');await openEnquiry(row.id);}
    else {await go('orders');await openOrder(row.id);}
   })});
  }catch(error){say(error.message);}
 };
}
function addTrackingCorrection(container,order,shipment){
 if(shipment.carrier!=='Australia Post'||shipment.status!=='shipped')return;
 const section=el('details',undefined,container);
 el('summary','Correct Australia Post tracking'+(shipment.tracking?' · '+shipment.tracking:''),section);
 const form=el('form',undefined,section),label=el('label','Tracking number',form),input=el('input',undefined,label);
 input.required=true;input.pattern='[A-Za-z0-9]{8,40}';input.maxLength=40;input.value=shipment.tracking||'';
 const button=el('button','Save and notify customer',form);button.type='submit';
 form.onsubmit=event=>{
  event.preventDefault();
  act(async()=>{
   const result=await api('tracking-correction',{shipment_id:shipment.id,order_id:order.id,previous:shipment.tracking||null,tracking:input.value.trim()});
   await openOrder(order.id);
   say(result.changed?'Tracking updated. The customer email has been queued.':'The tracking number is already recorded.');
  });
 };
}
function openOrderComposer(id,subject){
 return act(async()=>{await go('orders');await openOrder(id);revealOrderEmail(subject);});
}
function revealOrderEmail(prefill){
 const panel=$('order-email-composer');
 if(!panel){say('This order does not have an email recipient.');return;}
 panel.open=true;
 const subject=panel.querySelector('input');
 if(prefill)subject.value=prefill.slice(0,subject.maxLength);
 subject.focus();
}
function composeOrderEmail(order,reference,container){
 const recipient=order.customer?.email;if(!recipient)return;
 mountEmailComposer(container,{target:{order_id:order.id},recipient,defaultSubject:'NetBud · Order '+reference}).id='order-email-composer';
 const historyButton=el('button','View email history for this order',container);historyButton.type='button';
 historyButton.onclick=()=>act(()=>go('notifications',{orderId:order.id}));
}
function mountEmailComposer(container,{target,recipient,defaultSubject}){
 const panel=el('details',undefined,container);el('summary','Send an email to this customer',panel);
 const form=el('form',undefined,panel);el('p','To '+recipient,form);
 const subjectLabel=el('label','Subject',form);const subject=el('input',undefined,subjectLabel);
 subject.required=true;subject.maxLength=140;subject.value=defaultSubject;
 const bodyLabel=el('label','Message',form);const message=el('textarea',undefined,bodyLabel);message.required=true;message.maxLength=5000;message.rows=7;
 const send=el('button','Send email',form);send.type='submit';
 const result=el('p',undefined,form);result.setAttribute('role','status');
 let attempt;
 form.onsubmit=event=>{
  event.preventDefault();
  const data={...target,expected_recipient:recipient,subject:subject.value.trim(),body:message.value.trim()};
  if(!data.subject||!data.body){result.textContent='Enter a subject and message.';return;}
  const serialized=JSON.stringify(data);
  if(attempt?.serialized!==serialized)attempt={serialized,key:crypto.randomUUID()};
  if(send.disabled||!window.confirm('Queue this email to '+recipient+'?'))return;
  send.disabled=true;
  api('communications',{action:'send',data},attempt.key).then(()=>{
   result.textContent='Email queued. Check Email delivery history for its status.';message.value='';attempt=null;
  }).catch(error=>{result.textContent=error.message;}).finally(()=>{send.disabled=false;});
 };
 return panel;
}
const mobileNav=matchMedia('(max-width: 820px)');
function closeMenu(){if(mobileNav.matches)$('workspace').classList.remove('menu-open');$('owner-menu').setAttribute('aria-expanded',String($('workspace').classList.contains('menu-open')));}
$('owner-menu').onclick=()=>{const open=$('workspace').classList.toggle('menu-open');$('owner-menu').setAttribute('aria-expanded',String(open));};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&mobileNav.matches&&$('workspace').classList.contains('menu-open')){closeMenu();$('owner-menu').focus();}});
$('owner-search').onsubmit=e=>{e.preventDefault();$('search').value=$('owner-query').value.trim();act(()=>go('orders'));};
async function enter(){
 session=await api('session');
 $('login').hidden=true;$('workspace').hidden=false;
 document.body.classList.add('workspace-active');
 if(session.role==='owner')staff=await api('staff');
 configure();
 configureGlobalSearch();
 $('catalogue-tab').hidden=session.role!=='owner'||document.body.dataset.production!=='true';
 $('business-tab').hidden=$('catalogue-tab').hidden;
 $('manual-orders-tab').hidden=$('catalogue-tab').hidden;
 $('pickups-tab').hidden=$('catalogue-tab').hidden;
 $('projects-tab').hidden=$('catalogue-tab').hidden;
 $('artwork-tab').hidden=$('catalogue-tab').hidden;
 $('notifications-tab').hidden=session.role!=='owner';
 $('templates-tab').hidden=session.role!=='owner'||document.body.dataset.production!=='true';
 $('staff-identity').textContent=session.email||'';
 if(document.body.dataset.production==='true'&&session.role==='owner'){
  $('role').textContent='Super Administrator';
 }
 $('business-date').textContent=new Intl.DateTimeFormat('en-AU',{dateStyle:'full',timeZone:'Australia/Sydney'}).format(new Date());
 const requested=location.hash.slice(1);
 await go(canOpen(requested)?requested:document.body.dataset.production==='true'?'overview':'orders');
}
$('login-form').onsubmit=e=>{e.preventDefault();act(async()=>{await api('session/exchange',{capability:$('capability').value.trim()});$('capability').value='';await enter();say('Synthetic local session opened. No real MFA or provider account was used.');});};
$('logout').onclick=()=>act(async()=>{await api('session/logout',{});out();say('Session ended.');});
for(const name of Object.keys(viewTitles))$(name+'-tab').onclick=()=>act(()=>go(name));
$('previous').onclick=()=>act(async()=>{page=Math.max(1,page-1);await refresh();});$('next').onclick=()=>act(async()=>{page++;await refresh();});$('status').onchange=$('sort').onchange=()=>act(async()=>{page=1;await refresh();});let searchTimer;$('search').oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>act(async()=>{page=1;await refresh();}),400);};$('action').onchange=fields;
$('action-form').onsubmit=e=>{e.preventDefault();act(async()=>{const action=$('action').value,data={};if(!['staff_permission','invite','enquiry_intake','enquiry_status','enquiry_assign'].includes(action)){if(!detail)throw Error('Select an order first.');data.order_id=detail.id;}if(['enquiry_status','enquiry_assign'].includes(action)){if(!enquiry)throw Error('Select an enquiry first.');data.enquiry_id=enquiry;}
for(const key of config[action]){const input=$('f-'+key),value=input.value;if(key==='amount'||key==='deposit')data[key==='amount'?'amount_cents':'deposit_cents']=Math.round(Number(value)*100);else if(key==='manifest')data.manifest=[...input.querySelectorAll('.proof-row')].map((row,index)=>({design:index+1,sha256:row.querySelector('[data-proof=sha256]').value.trim().toLowerCase(),reference:row.querySelector('[data-proof=reference]').value.trim()}));else if(key==='validity_days')data.validity_days=Number(value);else if(['verified','active','pickup_confirmed','reviewed','hold'].includes(key))data[key]=input.checked;else if(key==='staff_role')data.role=value;else if(['production_status','shipment_status','enquiry_status'].includes(key))data.status=value;else if(key==='milestones')data.milestones=[...input.querySelectorAll('.stage-row')].map(row=>({label:row.querySelector('[data-stage=label]').value.trim(),amount_cents:Math.round(Number(row.querySelector('[data-stage=amount]').value)*100),due_date:row.querySelector('[data-stage=due]').value}));else if(key==='shipment_items')data.items=[...input.querySelectorAll('input[type=checkbox]:checked')].map(c=>({item_id:c.dataset.item,quantity:Number(c.parentElement.querySelector('input[type=number]').value)}));else if(key==='reply_hash')data.reply_hash=value.trim().toLowerCase();else if(value)data[key]=['dispatch_date','received_at'].includes(key)?new Date(value).toISOString():value;}
if(action==='enquiry_intake'){data.fields={name:data.name,email:data.email,phone:data.phone||'',message:data.message};for(const key of ['name','email','phone','message'])delete data[key];}
const payload={action,data},serialized=JSON.stringify(payload);if(retry?.payload!==serialized)retry={payload:serialized,key:crypto.randomUUID()};const result=await api('action',payload,retry.key);retry=null;
say('Recorded locally: '+String(result.state||result.status||'test action complete').replaceAll('_',' ')+'. No email sent or payment gateway used.');if(result.draft){$('draft').hidden=false;$('draft-body').value=`To: ${result.draft.to}\nSubject: ${result.draft.subject}\n\n${result.draft.body}`;$('draft-link').href='mailto:'+encodeURIComponent(result.draft.to)+'?subject='+encodeURIComponent(result.draft.subject)+'&body='+encodeURIComponent(result.draft.body);}
if(view==='overview'){await overview();await attention();}else await refresh();if(detail&&view==='orders')await openOrder(detail.id);if(enquiry&&view==='enquiries'&&session.role==='owner'&&document.body.dataset.production==='true')await openEnquiry(enquiry);
});};
$('business-export-kind').onchange=()=>{
 const dated=$('business-export-kind').value!=='products';
 $('business-export-from').disabled=!dated;
 $('business-export-to').disabled=!dated;
};
$('business-export-form').onsubmit=event=>{
 event.preventDefault();
 act(async()=>{
  const kind=$('business-export-kind').value;
  const params=new URLSearchParams({kind,page:$('business-export-page').value});
  if(kind!=='products')for(const field of ['from','to']){
   const value=$('business-export-'+field).value;if(value)params.set(field,value);
  }
  const file=await api('business-export?'+params);
  const url=URL.createObjectURL(file),link=document.createElement('a');
  link.href=url;link.download='netbud-'+kind+'-page-'+params.get('page')+'.csv';
  link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  say('CSV downloaded.');
 });
};
$('export').onclick=()=>act(async()=>{const blob=await api('export?page='+page+'&size=20');const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='netbud-financial-page-'+page+'.csv';a.click();URL.revokeObjectURL(a.href);});
enter().catch(()=>out());window.addEventListener('pageshow',e=>{if(e.persisted){out();enter().catch(()=>out());}});

setInterval(()=>{if(session&&!busy)api('session').catch(()=>{out();say('Your session ended. Authenticate again.');});},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&session)api('session').catch(()=>out());});
