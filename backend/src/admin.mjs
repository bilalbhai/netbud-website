import {fail,keys,text,uuid,digest,validateOrder} from './core.mjs';
import {editableMailTypes,mailTemplateProblem} from '../public/mail-template-format.js';
import {previewCustomerMail} from './launch-email.mjs';
import {normalisePhone} from '../public/customer-profile-validation.js';
import {downloadFinancialPdf} from './financial-pdf.mjs';
const fields={accept:['order_id'],reject:['order_id'],assign:['order_id','staff_id'],staff_permission:['staff_id','role','active'],invite:['email','role'],note:['order_id','note'],quote_draft:['order_id','item_id','amount_cents','deposit_cents','scope','milestones','validity_days'],quote_prepare:['order_id','version_id'],quote_accept:['order_id','version_id','evidence'],manual_payment:['order_id','item_id','amount_cents','kind','evidence','verified'],refund_approve:['order_id','amount_cents','reason'],production:['order_id','item_id','status'],complete:['order_id'],shipment:['order_id','shipment_id','status','tracking','dispatch_date','notes','items','pickup_confirmed'],enquiry_intake:['source','type','fields'],enquiry_assign:['enquiry_id','staff_id'],enquiry_status:['enquiry_id','status'],draft_email:['order_id','message'],request_artwork:['order_id','message'],request_payment:['order_id','message'],order_update:['order_id','message'],tracking_details:['order_id','message']};
Object.assign(fields,{retention_hold:['order_id','hold','reason'],retention_record:['order_id','evidence','verified'],refund_record:['order_id','approval_id','evidence','verified'],proof_prepare:['order_id','item_id','manifest','reference','reviewed'],proof_approve:['order_id','item_id','proof_id','reply_hash','from_email','evidence','received_at','verified']});
fields.dispute_review=['order_id','dispute','event_reference','evidence','verified'];
fields.preview_update=['order_id','stage','preview_url','message'];
fields.preview_website=['order_id'];
export function validateAdmin(action,value){
 if(action==='preview_update'&&(!['payment_received','awaiting_business_information','design_in_progress','homepage_preview_ready','awaiting_customer_feedback','preview_approved','full_website_project_commenced','completed'].includes(value.stage)||value.preview_url&&!/^https:\/\/[^\s]+$/.test(value.preview_url)))fail(400,'invalid_input');
 if(!fields[action])fail(400,'invalid_input');keys(value,fields[action]);
 for(const [key,v] of Object.entries(value)){
 if(key.endsWith('_id'))uuid(v);
 else if(['amount_cents','deposit_cents'].includes(key)){if(!Number.isSafeInteger(v)||v<0||v>100000000)fail(400,'invalid_input');}
 else if(key==='validity_days'){if(!Number.isInteger(v)||v<1||v>90)fail(400,'invalid_input');}
 else if(['verified','active','pickup_confirmed','reviewed','hold'].includes(key)){if(typeof v!=='boolean')fail(400,'invalid_input');}
 else if(!['items','fields','milestones','manifest'].includes(key))text(v,1,key==='scope'?4000:key==='message'||key==='note'||key==='notes'?1000:500);
 }
 if(action==='quote_draft'){
 if(!Array.isArray(value.milestones)||value.milestones.length>8)fail(400,'invalid_input');
 let sum=0;for(const m of value.milestones){keys(m,['label','amount_cents','due_date']);text(m.label,1,120);if(!Number.isSafeInteger(m.amount_cents)||m.amount_cents<1||!/^\d{4}-\d{2}-\d{2}$/.test(m.due_date))fail(400,'invalid_input');sum+=m.amount_cents;}if(value.milestones.length&&sum!==value.amount_cents)fail(400,'invalid_input');
 }
 if(action==='shipment'){if(!Array.isArray(value.items)||!value.items.length||value.items.length>20)fail(400,'invalid_input');const seen=new Set();for(const item of value.items){keys(item,['item_id','quantity']);uuid(item.item_id);if(seen.has(item.item_id)||!Number.isInteger(item.quantity)||item.quantity<1||item.quantity>100)fail(400,'invalid_input');seen.add(item.item_id);}if(value.dispatch_date&&!Number.isFinite(Date.parse(value.dispatch_date)))fail(400,'invalid_input');}
 if(action==='enquiry_intake'){keys(value.fields,['name','email','phone','message']);text(value.fields.name,1,120);text(value.fields.message,1,2000);if(value.fields.phone!==undefined)text(value.fields.phone,0,30);if(!/^[^\s@]+@[^\s@]+\.test$/.test(value.fields.email))fail(400,'test_email_required');if(!/^https:\/\//.test(value.source))fail(400,'invalid_input');}
 if(action==='proof_prepare'){if(!Array.isArray(value.manifest)||value.manifest.length<1||value.manifest.length>5)fail(400,'invalid_input');for(const m of value.manifest){keys(m,['design','sha256','reference']);if(!Number.isInteger(m.design)||m.design<1||m.design>5||!/^[a-f0-9]{64}$/.test(m.sha256))fail(400,'invalid_input');text(m.reference,5,500);}}
 if(action==='proof_approve'&&(!/^[a-f0-9]{64}$/.test(value.reply_hash)||!Number.isFinite(Date.parse(value.received_at))))fail(400,'invalid_input');
 if(action==='dispute_review'&&(!/^du_[A-Za-z0-9]+$/.test(value.dispute||'')||!/^evt_[A-Za-z0-9]+$/.test(value.event_reference||'')))fail(400,'invalid_input');
 return value;
}
export function csv(rows,emptyColumns){const cell=v=>{let s=String(v??'');if(/^[\s\u0000-\u001f]*[=+@-]|^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};const columns=rows.length?Object.keys(rows[0]):emptyColumns||['id','created_at_sydney','customer_name','email','phone','effective_total','received','outstanding','status'];return [columns.map(cell).join(','),...rows.map(row=>columns.map(k=>cell(row[k])).join(','))].join('\r\n');}
export function createAdmin({repo,authenticate,origin,localSession=null,livePayments=false,media=null,removeSignin=null}){
 return async({request,body,reply})=>{
 const u=new URL(request.url),path=u.pathname;
 if(localSession&&path.startsWith('/api/admin/session/')){if(!await repo.rpc('netbud_rate',{p_key:'admin-session:'+await digest(request.headers.get('user-agent')||'local'),p_max:20,p_seconds:600}))fail(429,'rate_limited');return localSession.route({request,body,reply});}
 const identity=await authenticate(request);if(identity.aal!=='aal2')fail(403,'mfa_required');
 if(request.method!=='GET'){
 if(request.headers.get('origin')!==origin)fail(403,'origin_denied');
 if(localSession)await localSession.csrf(request);
 if((path!=='/api/admin/global-search'||!media)&&
   (!Number.isFinite(identity.mfaAt)||Math.abs(Date.now()/1000-identity.mfaAt)>600))fail(403,'fresh_mfa_required');
 }
 if(path==='/api/admin/catalogue'&&media){
  if(request.method==='GET')return reply(200,await repo.rpc('netbud_owner_catalogue',{p_actor:identity.id,p_action:'list'}));
  if(request.method==='POST'){
   const value=await body();keys(value,['action','data']);
   const {action,data}=value;
   if(!['create','save','publish','disable','archive'].includes(action))fail(400,'invalid_input');
   const validInt=(v,min=1)=>Number.isSafeInteger(v)&&v>=min&&v<2147483647;
   if(action==='create'){keys(data,['key','product']);uuid(data.key);}
   else{
    keys(data,action==='save'?['id','revision','product']:['id','revision']);
    if(!validInt(data.id)||!validInt(data.revision,0))fail(400,'invalid_input');
   }
   if(action==='create'||action==='save'){
    const p=data.product;keys(p,['name','slug','description','category','price_cents','physical','sale_mode','image','variant_of']);
    text(p.name,1,120);text(p.slug,1,80);text(p.category,1,60);
    if(typeof p.description!=='string'||p.description.length>2000||typeof p.image!=='string'||p.image.length>160||
      !validInt(p.price_cents,0)||typeof p.physical!=='boolean'||!['fixed','quote','hybrid'].includes(p.sale_mode)||
      !(p.variant_of===null||validInt(p.variant_of)))fail(400,'invalid_input');
   }
   return reply(action==='create'?201:200,await repo.rpc('netbud_owner_catalogue',{p_actor:identity.id,p_action:action,p_data:data}));
  }
 }
 if(path==='/api/admin/catalogue-image'&&media){
  if(await repo.rpc('netbud_staff',{p_actor:identity.id})!=='owner')fail(403,'access_denied');
  if(request.method==='GET')return media.download(uuid(u.searchParams.get('id')));
  if(request.method==='POST'){
   if(!await repo.rpc('netbud_rate',{p_key:'catalogue-images:'+identity.id,p_max:15,p_seconds:3600}))fail(429,'rate_limited');
   return reply(201,await media.upload(request));
  }
 }
 if(path==='/api/admin/business-settings'&&media){
  if(request.method==='GET')return reply(200,await repo.rpc('netbud_owner_business',{p_actor:identity.id,p_action:'get'}));
  if(request.method==='POST'){
   const data=await body();
   keys(data,['revision','shipping_cents','free_shipping_cents','shipping_enabled','pickup_enabled','pickup_label','contact_email','contact_phone','whatsapp','hours','socials']);
   if(!Number.isSafeInteger(data.revision)||!Number.isSafeInteger(data.shipping_cents)||
      !(data.free_shipping_cents===null||Number.isSafeInteger(data.free_shipping_cents))||
      typeof data.shipping_enabled!=='boolean'||typeof data.pickup_enabled!=='boolean')fail(400,'invalid_input');
   for(const name of ['pickup_label','contact_email','contact_phone','whatsapp','hours'])if(typeof data[name]!=='string')fail(400,'invalid_input');
   keys(data.socials,['instagram','facebook','linkedin']);
   if(Object.values(data.socials).some(value=>typeof value!=='string'))fail(400,'invalid_input');
   return reply(200,await repo.rpc('netbud_owner_business',{p_actor:identity.id,p_action:'save',p_data:data}));
  }
 }
 if(path==='/api/admin/discounts'&&media){
  if(request.method==='GET')return reply(200,await repo.rpc('netbud_owner_discounts',{p_actor:identity.id,p_action:'list'}));
  if(request.method==='POST'){
   const data=await body();
   keys(data,['id','revision','code','kind','value','minimum_cents','product_ids','starts_at','expires_at','maximum_uses','customer_limit','enabled']);
   if(data.id!==null){uuid(data.id);if(!Number.isSafeInteger(data.revision))fail(400,'invalid_input');}
   text(data.code,3,24);
   if(!['amount','percent'].includes(data.kind)||typeof data.enabled!=='boolean'||
    !Number.isSafeInteger(data.value)||!Number.isSafeInteger(data.minimum_cents)||
    ![data.maximum_uses,data.customer_limit].every(v=>v===null||Number.isSafeInteger(v))||
    ![data.starts_at,data.expires_at].every(v=>v===null||(typeof v==='string'&&/^20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.000Z$/.test(v)&&!Number.isNaN(Date.parse(v))))||
    !Array.isArray(data.product_ids)||data.product_ids.length>300||!data.product_ids.every(p=>Number.isSafeInteger(p)&&p>0&&p<2147483647))fail(400,'invalid_input');
   return reply(200,await repo.rpc('netbud_owner_discounts',{p_actor:identity.id,p_action:'save',p_data:data}));
  }
 }
 if(path==='/api/admin/manual-orders'&&media){
  if(request.method==='GET'){
   const query=Object.fromEntries(u.searchParams);keys(query,['id','search']);
   if(query.id&&query.search)fail(400,'invalid_input');
   if(query.id)uuid(query.id);
   if(query.search)text(query.search,3,120);
   const action=query.id?'get':query.search?'customers':'list';
   return reply(200,await repo.rpc('netbud_owner_manual_order',{p_actor:identity.id,p_action:action,p_data:query}));
  }
  if(request.method==='POST'){
   const input=await body();keys(input,['action','data']);
   const {action,data}=input;
   if(!['save','estimate','create','discard'].includes(action))fail(400,'invalid_input');
   keys(data,action==='save'?['id','revision','payload','customer_id']:action==='create'?['id','revision','total_cents']:['id','revision']);
   uuid(data.id);
   if(!Number.isSafeInteger(data.revision)||data.revision<0||data.revision>=2147483647)fail(400,'invalid_input');
   if(action==='save'){
    if(data.customer_id!==null)uuid(data.customer_id);
    data.payload=validateOrder(data.payload,email=>/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)&&!email.endsWith('.test'),true);
   }
   if(action==='create'&&(!Number.isSafeInteger(data.total_cents)||data.total_cents<0||data.total_cents>=2147483647))fail(400,'invalid_input');
   const outcome=await repo.rpc('netbud_owner_manual_order',{p_actor:identity.id,p_action:action,p_data:data});
   return reply(action==='create'&&!outcome.replayed?201:200,outcome);
  }
 }
 if(path==='/api/admin/reporting'&&media&&request.method==='GET'){
  const params=Object.fromEntries(u.searchParams);keys(params,['view','from','to']);
  if(params.view==='attention'){
   if(params.from||params.to)fail(400,'invalid_input');
   return reply(200,await repo.rpc('netbud_owner_attention',{p_actor:identity.id}));
  }
  const validDate=value=>/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(value||'')&&!Number.isNaN(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
  if(!['analytics','projects'].includes(params.view)||!validDate(params.from)||!validDate(params.to)||params.to<params.from||Date.parse(params.to)-Date.parse(params.from)>366*86400000)
   fail(400,'invalid_input');
  if(params.view==='projects')return reply(200,await repo.rpc('netbud_owner_project_reporting',{p_actor:identity.id,p_from:params.from,p_to:params.to}));
  return reply(200,await repo.rpc('netbud_owner_reporting',{p_actor:identity.id,p_action:'analytics',p_from:params.from,p_to:params.to}));
 }
 if(path==='/api/admin/quote-proposals'&&media){
  if(request.method==='GET'){
   const query=Object.fromEntries(u.searchParams);keys(query,['order_id']);uuid(query.order_id);
   return reply(200,await repo.rpc('netbud_owner_proposal',{p_actor:identity.id,p_action:'list',p_data:query}));
  }
  if(request.method==='POST'){
   const input=await body();keys(input,['action','data']);
   const {action,data}=input;
   if(!['save','publish','discard'].includes(action))fail(400,'invalid_input');
   keys(data,action==='save'?['order_id','id','revision','replaces','contents']:['order_id','id','revision']);
   uuid(data.order_id);uuid(data.id);
   if(!Number.isSafeInteger(data.revision)||data.revision<0||data.revision>=2147483647)fail(400,'invalid_input');
   if(action==='save'){
    if(data.replaces!==null)uuid(data.replaces);
    const input=data.contents;keys(input,['scope','terms','validity_days','items','payment']);
    for(const field of ['scope','terms'])if(typeof input[field]!=='string'||input[field].length>2500||!input[field].trim()||
      /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(input[field]))fail(400,'invalid_input');
    if(!Number.isSafeInteger(input.validity_days)||input.validity_days<1||input.validity_days>90||
       !Array.isArray(input.items)||input.items.length<1||input.items.length>20)fail(400,'invalid_input');
    for(const item of input.items){
     keys(item,['id','unit_cents','discount_cents']);uuid(item.id);
     if(![item.unit_cents,item.discount_cents].every(value=>Number.isSafeInteger(value)&&value>=0&&value<=100000000))fail(400,'invalid_input');
    }
    if(input.payment!==undefined){
     const payment=input.payment;
     keys(payment,['mode','basis_points','fixed_cents','due_date','stages']);
     const validAmount=(cents,min,max)=>Number.isSafeInteger(cents)&&cents>=min&&cents<=max;
     const validDate=value=>typeof value==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(value)&&
      !Number.isNaN(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
     if(!['none','completion','percent','fixed'].includes(payment.mode)||
       (payment.mode==='percent'?!validAmount(payment.basis_points,0,10000):payment.basis_points!==undefined)||
       (payment.mode==='fixed'?!validAmount(payment.fixed_cents,0,100000000):payment.fixed_cents!==undefined)||
       (payment.due_date!==undefined&&!validDate(payment.due_date))||!Array.isArray(payment.stages)||payment.stages.length>8)fail(400,'invalid_input');
     for(const stage of payment.stages){
      keys(stage,['label','amount_cents','due_date']);text(stage.label,1,120);
      if(!validAmount(stage.amount_cents,1,100000000)||!validDate(stage.due_date))fail(400,'invalid_input');
     }
    }
   }
   return reply(200,await repo.rpc('netbud_owner_proposal',{p_actor:identity.id,p_action:action,p_data:data}));
  }
 }
 if(path==='/api/admin/quote-draft-pdf'&&media){
  if(request.method!=='GET')fail(405,'method_not_allowed');
  if(await repo.rpc('netbud_staff',{p_actor:identity.id})!=='owner')fail(403,'access_denied');
  const query=Object.fromEntries(u.searchParams);keys(query,['order_id','id']);
  const order_id=uuid(query.order_id), id=uuid(query.id);
  if(!await repo.rpc('netbud_rate',{p_key:'financial-documents:'+identity.id,p_max:24,p_seconds:600}))fail(429,'rate_limited');
  const proposals=await repo.rpc('netbud_owner_proposal',{p_actor:identity.id,p_action:'list',p_data:{order_id}});
  const proposal=proposals.find(proposal=>proposal.id===id&&proposal.status==='draft');
  if(!proposal)fail(404,'not_found');
  const [order,business]=await Promise.all([
   repo.rpc('netbud_admin_read',{p_actor:identity.id,p_resource:'order',p_query:{id:order_id}}),
   repo.rpc('netbud_public_business'),
  ]);
  const items=proposal.contents.items.map(line=>{
   const item=order.items.find(item=>item.id===line.id);
   if(!item)fail(409,'invalid_transition');
   return {name:item.name,quantity:item.quantity,unit_cents:line.unit_cents,
    amount_cents:item.quantity*line.unit_cents-line.discount_cents};
  });
  const subtotal=items.reduce((sum,item)=>sum+item.quantity*item.unit_cents,0);
  const total=items.reduce((sum,item)=>sum+item.amount_cents,0);
  return downloadFinancialPdf({kind:'quotation',template_version:1,draft:true,
   reference:'Draft v'+proposal.version,order_reference:order.reference,
   customer:{name:order.customer?.name||order.customer_name||order.name,email:order.customer?.email||order.email},
   seller:{name:'NetBud',email:business.contact_email},items,subtotal_cents:subtotal,
   discount_cents:subtotal-total,total_cents:total,scope:proposal.contents.scope,terms:proposal.contents.terms,
   schedule:[`Valid for ${proposal.contents.validity_days} days after issue. Any eligible homepage preview credit is applied when the quote is published.`,
    proposal.contents.payment?.mode==='percent'?`${proposal.contents.payment.basis_points/100}% upfront on the final quotation total.`:
    proposal.contents.payment?.mode==='fixed'?`Proposed upfront amount: A$${(proposal.contents.payment.fixed_cents/100).toFixed(2)}.`:
    proposal.contents.payment?.mode==='completion'?'Payment on completion.':null,
    ...((proposal.contents.payment?.stages||[]).map(stage=>`${stage.label} · A$${(stage.amount_cents/100).toFixed(2)} · ${stage.due_date}`)),
   ].filter(Boolean).join('\n'),
  },{origin});
 }
 if(path==='/api/admin/documents'&&media){
  if(await repo.rpc('netbud_staff',{p_actor:identity.id})!=='owner')fail(403,'access_denied');
  if(!await repo.rpc('netbud_rate',{p_key:'financial-documents:'+identity.id,p_max:24,p_seconds:600}))fail(429,'rate_limited');
  if(request.method==='GET'){
   const query=Object.fromEntries(u.searchParams);keys(query,['order_id','id']);
   const order=uuid(query.order_id);
   const principal={p_actor:identity.id,p_order:order};
   if(!query.id)return reply(200,await repo.rpc('netbud_owner_document',{...principal,p_action:'list'}));
   const snapshot=await repo.rpc('netbud_owner_document',{...principal,p_action:'get',p_data:{id:uuid(query.id)}});
   return downloadFinancialPdf(snapshot,{origin});
  }
  if(request.method==='POST'){
   const values=await body();
   if(values?.send!==undefined){
    keys(values,['order_id','send']);
    return reply(200,await repo.rpc('netbud_owner_document',{p_actor:identity.id,p_action:'share',p_order:uuid(values.order_id),p_data:{id:uuid(values.send)}}));
   }
   keys(values,['order_id','kind','source','amount_cents','stage_index']);
   const {kind,source}=values;
   if(!['quotation','invoice','deposit_invoice','balance_invoice','receipt','credit_note','statement'].includes(kind))fail(400,'invalid_input');
   if(values.stage_index!==undefined&&(kind!=='balance_invoice'||!Number.isInteger(values.stage_index)||values.stage_index<0||values.stage_index>7||values.amount_cents!==undefined))fail(400,'invalid_input');
   if(['quotation','receipt','credit_note'].includes(kind)||values.stage_index!==undefined)uuid(source);
   else if(source!==undefined)fail(400,'invalid_input');
   if(values.amount_cents!==undefined&&(kind!=='balance_invoice'||!Number.isSafeInteger(values.amount_cents)||values.amount_cents<1||values.amount_cents>100000000))fail(400,'invalid_input');
   const document=await repo.rpc('netbud_owner_document',{p_actor:identity.id,p_action:'issue',p_order:uuid(values.order_id),p_data:{kind,source,amount_cents:values.amount_cents,stage_index:values.stage_index}});
   return reply(200,{reference:document.reference});
  }
  fail(405,'method_not_allowed');
 }
 if(path==='/api/admin/document-payment-settings'&&media){
  if(await repo.rpc('netbud_staff',{p_actor:identity.id})!=='owner')fail(403,'access_denied');
  if(request.method==='GET')return reply(200,await repo.rpc('netbud_document_payment_admin',{p_actor:identity.id,p_action:'get'}));
  if(request.method!=='POST')fail(405,'method_not_allowed');
  const input=await body();keys(input,['action','data']);
  const {action,data}=input;
  const switches=['card_enabled','bank_enabled','payid_enabled'];
  if(action==='record'){
   keys(data,['key','order_id','item_id','document_id','kind','amount_cents','evidence','verified','method','transaction_reference','payment_date']);
   if(data.document_id!==undefined)uuid(data.document_id);
   uuid(data.key);text(data.transaction_reference,5,100);
   if(!['bank_transfer','payid'].includes(data.method)||!['deposit','balance'].includes(data.kind)||!/^20\d{2}-\d{2}-\d{2}$/.test(data.payment_date))fail(400,'invalid_input');
   validateAdmin('manual_payment',{order_id:data.order_id,item_id:data.item_id,kind:data.kind,amount_cents:data.amount_cents,evidence:data.evidence,verified:data.verified});
  }else if(['save','verify','override'].includes(action)){
   keys(data,[...switches,...(action==='override'?['document_id']:action==='save'?['revision','details']:['revision','verified'])]);
   if(switches.some(field=>typeof data[field]!=='boolean'))fail(400,'invalid_input');
   if(action==='override')uuid(data.document_id);
   else if(!Number.isSafeInteger(data.revision)||data.revision<0)fail(400,'invalid_input');
   if(action==='save'){
    keys(data.details,['bank_name','account_name','bsb','account_number','payid','payid_name','instructions']);
    if(Object.values(data.details).some(value=>typeof value!=='string'||value.length>500||/[\x00-\x1f]/.test(value)))fail(400,'invalid_input');
   }
   if(action==='verify'&&data.verified!==true)fail(400,'invalid_input');
  }else fail(400,'invalid_input');
  return reply(200,await repo.rpc('netbud_document_payment_admin',{p_actor:identity.id,p_action:action,p_data:data}));
 }
 if(path==='/api/admin/global-search'&&media&&request.method==='POST'){
  const input=await body();keys(input,['query']);
  return reply(200,await repo.rpc('netbud_owner_find',{p_actor:identity.id,p_search:text(input.query,3,100)}));
 }
 if(path==='/api/admin/enquiry'&&media&&request.method==='GET'){
  const input=Object.fromEntries(u.searchParams);keys(input,['id']);
  return reply(200,await repo.rpc('netbud_owner_find',{p_actor:identity.id,p_enquiry:uuid(input.id)}));
 }
 if(path==='/api/admin/customer-contact'&&media){
  if(request.method==='GET'){
   const input=Object.fromEntries(u.searchParams);keys(input,['id']);uuid(input.id);
   return reply(200,await repo.rpc('netbud_owner_contact',{p_actor:identity.id,p_action:'get',p_data:input}));
  }
  if(request.method==='POST'){
   const input=await body();keys(input,['id','version','first_name','last_name','phone','business']);
   uuid(input.id);
   if(typeof input.version!=='string'||!(/^[a-f0-9]{32}$/).test(input.version))fail(400,'invalid_input');
   input.first_name=text(input.first_name,1,60);input.last_name=text(input.last_name,1,60);
   input.business=text(input.business,0,160);
   input.phone=normalisePhone(text(input.phone,6,30));
   if(!input.phone)fail(400,'invalid_contact');
   return reply(200,await repo.rpc('netbud_owner_contact',{p_actor:identity.id,p_action:'save',p_data:input}));
  }
 }
 if(path==='/api/admin/pickup-queue'&&media&&request.method==='GET'){
  const input=Object.fromEntries(u.searchParams);keys(input,['status','page']);
  if(!['all','awaiting','scheduled','past'].includes(input.status)||!/^(?:[1-9][0-9]{0,2}|1000)$/.test(input.page||''))fail(400,'invalid_input');
  return reply(200,await repo.rpc('netbud_owner_pickup_queue',{p_actor:identity.id,p_status:input.status,p_page:Number(input.page)}));
 }
 if(path==='/api/admin/fulfilment-followup'&&media){
  if(request.method==='GET'){
   const input=Object.fromEntries(u.searchParams);keys(input,['order_id']);uuid(input.order_id);
   return reply(200,await repo.rpc('netbud_owner_fulfilment',{p_actor:identity.id,p_action:'list',p_data:input}));
  }
  if(request.method==='POST'){
   const input=await body();keys(input,['action','data']);
   const {action,data}=input;
   if(!['pickup_schedule','delivery_confirmation'].includes(action))fail(400,'invalid_input');
   const key=action==='pickup_schedule'?'instructions':'evidence';
   keys(data,['id','order_id','delivery_id','occurred_at',key]);
   uuid(data.id);uuid(data.order_id);uuid(data.delivery_id);
   if(typeof data.occurred_at!=='string'||!/^20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.000Z$/.test(data.occurred_at)||
     Number.isNaN(Date.parse(data.occurred_at))||typeof data[key]!=='string'||
     data[key].trim().length<5||data[key].length>(key==='instructions'?1200:400)||
     /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(data[key]))fail(400,'invalid_input');
   return reply(200,await repo.rpc('netbud_owner_fulfilment',{p_actor:identity.id,p_action:action,p_data:data}));
  }
 }
 if(path==='/api/admin/workspace'&&media){
  if(request.method==='GET'){
   const input=Object.fromEntries(u.searchParams);keys(input,['kind','focus_order']);
   if(!['artwork','projects'].includes(input.kind))fail(400,'invalid_input');
   if(input.focus_order)uuid(input.focus_order);
   return reply(200,await repo.rpc('netbud_owner_work',{p_actor:identity.id,p_action:input.kind,
    p_data:input.focus_order?{focus_order:input.focus_order}:{}}));
  }
  if(request.method==='POST'){
   const input=await body();keys(input,['action','data']);
   const {action,data}=input;
   if(action==='request_artwork'){
    keys(data,['order_id','item_id','request_id','message']);uuid(data.item_id);
   }else if(action==='save_project'){
    keys(data,['order_id','request_id','revision','stage','checklist','preview_url','message','notify']);
    if(!Number.isSafeInteger(data.revision)||data.revision<0||data.revision>=2147483647||typeof data.notify!=='boolean'||
     !Array.isArray(data.checklist)||data.checklist.length>6||
     data.checklist.some(v=>!['brief','copy','design','build','client_review','launch'].includes(v)))fail(400,'invalid_input');
    text(data.stage,1,20);
    if(typeof data.preview_url!=='string'||data.preview_url.length>1000)fail(400,'invalid_input');
    if(data.preview_url){
     let url;
     try{url=new URL(data.preview_url);}catch{fail(400,'invalid_input');}
     if(url.protocol!=='https:'||url.username||url.password)fail(400,'invalid_input');
    }
   }else fail(400,'invalid_input');
   uuid(data.order_id);uuid(data.request_id);
   if(typeof data.message!=='string'||data.message.length>1000||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(data.message))fail(400,'invalid_input');
   return reply(200,await repo.rpc('netbud_owner_work',{p_actor:identity.id,p_action:action,p_data:data}));
  }
 }
 if(path==='/api/admin/business-export'&&request.method==='GET'){
  if(!Number.isFinite(identity.mfaAt)||Math.abs(Date.now()/1000-identity.mfaAt)>600)fail(403,'fresh_mfa_required');
  const query=Object.fromEntries(u.searchParams);keys(query,['kind','from','to','page']);
  const columns={
   customers:['name','email','phone','registered_at','last_order_at','order_count'],
   orders:['order_number','created_at','status','delivery','shipping_cents','currency','total_cents','received_cents','outstanding_cents'],
   products:['id','slug','name','price_cents','physical','sale_mode','active'],
   quotations:['order_number','version','created_at','expires_at','stage','accepted_at','total_cents','deposit_cents'],
   fulfilment:['order_number','delivery','carrier','status','tracking','dispatched_at','updated_at'],
   payments:['order_number','recorded_at','kind','amount_cents','currency']
  };
  const day=value=>!value||/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(value)&&!Number.isNaN(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
  if(!Object.hasOwn(columns,query.kind)||!day(query.from)||!day(query.to)||
    (query.from&&query.to&&query.from>query.to)||(query.page&&!/^(?:[1-9][0-9]{0,2}|1000)$/.test(query.page)))fail(400,'invalid_input');
  const rows=await repo.rpc('netbud_owner_export',{p_actor:identity.id,p_kind:query.kind,p_from:query.from||null,p_to:query.to||null,p_page:Number(query.page||1)});
  return new Response(csv(rows,columns[query.kind]),{headers:{'Content-Type':'text/csv; charset=utf-8','Cache-Control':'no-store','Content-Disposition':'attachment; filename="netbud-'+query.kind+'.csv"','X-Content-Type-Options':'nosniff'}});
 }
 if(path==='/api/admin/communications'){
  if(request.method==='GET'){
   const query=Object.fromEntries(u.searchParams);keys(query,['page','status','order_id','customer_id','scope']);
   if(query.page&&!/^(?:[1-9][0-9]{0,2}|1000)$/.test(query.page))fail(400,'invalid_input');
   if(query.order_id)uuid(query.order_id);
   if(query.customer_id)uuid(query.customer_id);
   if(query.scope!==undefined){
    if(query.scope!=='customer'||!query.customer_id||query.order_id||query.status||query.page)fail(400,'invalid_input');
    return reply(200,await repo.rpc('netbud_owner_mail',{p_actor:identity.id,p_action:'customer',p_data:{customer_id:query.customer_id}}));
   }
   if(query.status&&!['queued','sending','accepted','delivered','failed','uncertain','bounced','expired','sent'].includes(query.status))fail(400,'invalid_input');
   return reply(200,await repo.rpc('netbud_owner_mail',{p_actor:identity.id,p_action:'list',p_data:query}));
  }
  if(request.method==='POST'){
   const value=await body();keys(value,['action','data']);
   if(value.action==='retry'){
    keys(value.data,['id']);uuid(value.data.id);
    return reply(202,await repo.rpc('netbud_owner_mail',{p_actor:identity.id,p_action:'retry',p_data:value.data}));
   }
   if(value.action!=='send')fail(400,'invalid_input');
   keys(value.data,['order_id','customer_id','subject','body','expected_recipient']);
   if((value.data.order_id!==undefined)===(value.data.customer_id!==undefined))fail(400,'invalid_input');
   uuid(value.data.order_id??value.data.customer_id);text(value.data.subject,1,140);text(value.data.expected_recipient,3,254);
   const message=value.data.body;
   if(typeof message!=='string'||!message.trim()||message.length>5000||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(message))fail(400,'invalid_input');
   const key=uuid(request.headers.get('idempotency-key'));
   return reply(202,await repo.rpc('netbud_owner_mail',{p_actor:identity.id,p_action:'send',p_data:value.data,p_key:key,p_hash:await digest(JSON.stringify(value.data))}));
  }
 }
 if(path==='/api/admin/staff-permissions'){
  if(request.method==='GET'){
   const query=Object.fromEntries(u.searchParams);keys(query,['id']);
   if(query.id)uuid(query.id);
   return reply(200,await repo.rpc('netbud_staff_permissions',{p_actor:identity.id,p_action:query.id?'member':'roles',p_data:query}));
  }
  if(request.method==='POST'){
   const requestBody=await body();keys(requestBody,['action','data']);
   const {action,data}=requestBody;
   if(action==='role_save'){
    keys(data,['id','label','base_role','capabilities']);if(data.id)uuid(data.id);text(data.label,1,80);
   }else if(action==='member_save'){
    keys(data,['id','role_id','capabilities']);uuid(data.id);if(data.role_id)uuid(data.role_id);
   }else fail(400,'invalid_input');
   if(!(action==='member_save'&&data.capabilities===null)&&(!Array.isArray(data.capabilities)||data.capabilities.length>12||data.capabilities.some(v=>typeof v!=='string'||!(/^[a-z_]{1,32}$/).test(v))))fail(400,'invalid_input');
   return reply(200,await repo.rpc('netbud_staff_permissions',{p_actor:identity.id,p_action:action,p_data:data}));
  }
 }
 if(path==='/api/admin/staff-invitations'){
  if(request.method==='GET')return reply(200,await repo.rpc('netbud_staff_invitation',{p_actor:identity.id,p_action:'list'}));
  if(request.method==='POST'){
   const requestBody=await body();keys(requestBody,['action','data']);
   if(requestBody.action==='revoke'){
    keys(requestBody.data,['id']);uuid(requestBody.data.id);
    return reply(200,await repo.rpc('netbud_staff_invitation',{p_actor:identity.id,p_action:'revoke',p_data:requestBody.data}));
   }
   if(requestBody.action!=='create')fail(400,'invalid_input');
   keys(requestBody.data,['email','name','role']);
   text(requestBody.data.email,3,254);text(requestBody.data.name,1,120);
   if(!['designer','fulfilment','support'].includes(requestBody.data.role))fail(400,'invalid_input');
   const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),byte=>byte.toString(16).padStart(2,'0')).join('');
   const record=await repo.rpc('netbud_staff_invitation',{p_actor:identity.id,p_action:'create',p_data:{...requestBody.data,digest:await digest(token)}});
   return reply(201,{...record,link:origin+'/admin/#invite='+token});
  }
 }
 if(path==='/api/admin/staff-management'){
  if(request.method==='GET'){
   const query=Object.fromEntries(u.searchParams);keys(query,['search','page','id']);
   if(query.id)uuid(query.id);
   if(query.search&&query.search.length>120)fail(400,'invalid_input');
   if(query.page&&!/^(?:[1-9][0-9]{0,2}|1000)$/.test(query.page))fail(400,'invalid_input');
   return reply(200,await repo.rpc('netbud_owner_staff',{p_actor:identity.id,p_action:query.id?'activity':'list',p_data:query}));
  }
  if(request.method==='POST'){
   const value=await body();keys(value,['action','data']);
   if(!['edit','suspend','reactivate','remove','revoke'].includes(value.action))fail(400,'invalid_input');
   keys(value.data,value.action==='edit'?['id','name','role']:['id']);uuid(value.data.id);
   if(value.action==='edit'){
    if(!['designer','fulfilment','support'].includes(value.data.role)||typeof value.data.name!=='string')fail(400,'invalid_input');
    if(value.data.name)text(value.data.name,1,120);
   }
   return reply(200,await repo.rpc('netbud_owner_staff',{p_actor:identity.id,p_action:value.action,p_data:value.data}));
  }
 }
 if(path==='/api/admin/staff-sign-in'&&removeSignin){
  const step=(id,action)=>repo.rpc('netbud_staff_signin_removal',{p_actor:identity.id,p_target:id,p_action:action});
  if(request.method==='GET'){
   const query=Object.fromEntries(u.searchParams);keys(query,['id']);
   return reply(200,await step(uuid(query.id),'status'));
  }
  if(request.method==='POST'){
   const value=await body();keys(value,['id','confirm']);uuid(value.id);
   if(value.confirm!=='DELETE SIGN-IN')fail(400,'invalid_input');
   const status=await step(value.id,'start');
   if(!status.authorised)return reply(200,status);
   let providerError;
   try{await removeSignin(value.id);}
   catch(error){providerError=error;}
   const verified=await step(value.id,'verify');
   if(verified.removed)return reply(200,verified);
   if(providerError)throw providerError;
   fail(503,'staff_removal_unconfirmed');
  }
 }
 if(path==='/api/admin/tracking-correction'&&request.method==='POST'){
  const value=await body();keys(value,['shipment_id','order_id','previous','tracking']);
  uuid(value.shipment_id);uuid(value.order_id);
  if(!/^[A-Za-z0-9]{8,40}$/.test(value.tracking||'')||!(value.previous===null||/^[A-Za-z0-9]{8,40}$/.test(value.previous||'')))fail(400,'invalid_input');
  return reply(200,await repo.rpc('netbud_correct_tracking',{
   p_actor:identity.id,p_shipment:value.shipment_id,p_order:value.order_id,p_previous:value.previous,p_tracking:value.tracking
  }));
 }
 if(path==='/api/admin/mail-templates'){
  if(request.method==='GET'){
   const query=Object.fromEntries(u.searchParams);keys(query,['kind']);
   if(!Object.hasOwn(editableMailTypes,query.kind))fail(400,'invalid_input');
   const state=await repo.rpc('netbud_mail_templates',{p_actor:identity.id,p_action:'list',p_kind:query.kind});
   const sample=previewCustomerMail(query.kind);
   return reply(200,{...state,sample:{subject:sample.subject,text:sample.text,order_number:'#620221401'}});
  }
  if(request.method==='POST'){
   const input=await body();keys(input,['action','kind','data']);
   if(!Object.hasOwn(editableMailTypes,input.kind))fail(400,'invalid_input');
   const args={p_actor:identity.id,p_action:input.action,p_kind:input.kind};
   if(input.action==='publish'){
    keys(input.data,['version','expected']);
    if(input.data.version!==null)uuid(input.data.version);
    if(input.data.expected!==null)uuid(input.data.expected);
    return reply(200,await repo.rpc('netbud_mail_templates',{...args,p_data:input.data}));
   }
   if(!['draft','test'].includes(input.action))fail(400,'invalid_input');
   keys(input.data,input.action==='draft'?['subject','body']:['subject','body','expected_recipient']);
   if(mailTemplateProblem(input.data.subject,input.data.body))fail(400,'invalid_input');
   const key=uuid(request.headers.get('idempotency-key'));
   let data=input.data;
   if(input.action==='test'){
    text(input.data.expected_recipient,3,254);
    const preview=previewCustomerMail(input.kind,data);
    data={subject:preview.subject,body:preview.text,expected_recipient:input.data.expected_recipient};
   }
   return reply(input.action==='test'?202:200,await repo.rpc('netbud_mail_templates',{...args,p_data:data,p_key:key}));
  }
 }
 if(request.method==='GET'){
 const resource=path.split('/')[3];
 if(resource==='operations')return reply(200,await repo.rpc('netbud_launch_ops',{p_actor:identity.id}));
 if(!['session','overview','orders','order','staff','enquiries','reports','export','customers'].includes(resource))fail(404,'not_found');
 const query=Object.fromEntries(u.searchParams);keys(query,['page','size','sort','search','status','id']);
 if(query.id)uuid(query.id);if(query.page&&!/^\d+$/.test(query.page))fail(400,'invalid_input');if(query.size&&!/^\d+$/.test(query.size))fail(400,'invalid_input');
 if(resource==='export'&&(!Number.isFinite(identity.mfaAt)||Math.abs(Date.now()/1000-identity.mfaAt)>600))fail(403,'fresh_mfa_required');
 const data=await repo.rpc('netbud_admin_read',{p_actor:identity.id,p_resource:resource,p_query:query});
 if(resource==='order'&&(await repo.rpc('netbud_staff',{p_actor:identity.id}))==='owner'){data.manual_proofs=await repo.rpc('netbud_manual_history',{p_actor:identity.id,p_order:query.id});data.manual_retention=await repo.rpc('netbud_manual_retention_status',{p_actor:identity.id,p_order:query.id});if(livePayments)data.stripe_live=await repo.rpc('netbud_stripe_live_history',{p_actor:identity.id,p_order:query.id});}
 if(resource==='export'){const r=new Response(csv(data),{headers:{'Content-Type':'text/csv; charset=utf-8','Cache-Control':'no-store','Content-Disposition':'attachment; filename="netbud-financial-page.csv"','X-Content-Type-Options':'nosniff'}});return r;}
 if(resource==='session'&&localSession)data.csrf=await localSession.csrfValue(request);
 if(resource==='session'){data.livePaymentsEnabled=livePayments;if(identity.email)data.email=identity.email;}
 return reply(200,data);
 }
 if(request.method==='POST'&&path==='/api/admin/action'){
 const v=await body();keys(v,['action','data']);validateAdmin(v.action,v.data);const key=uuid(request.headers.get('idempotency-key'));
 if(v.action==='dispute_review'){if(!livePayments)fail(404,'not_found');return reply(200,await repo.rpc('netbud_stripe_dispute_review',{p_actor:identity.id,p_data:v.data,p_key:key,p_hash:await digest(JSON.stringify(v))}));}
 return reply(200,await repo.rpc(v.action.startsWith('proof_')?'netbud_manual_proof':v.action.startsWith('retention_')?'netbud_manual_retention':v.action==='refund_record'?'netbud_record_refund':'netbud_admin_write',{p_actor:identity.id,...(v.action==='refund_record'?{}:{p_action:v.action}),p_data:v.data,p_key:key,p_hash:await digest(JSON.stringify(v))}));
 }
 fail(404,'not_found');
 };
}
