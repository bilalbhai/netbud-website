function add(parent,tag,label,props={}){
 const node=document.createElement(tag);
 if(label)node.textContent=label;
 Object.assign(node,props);parent.append(node);return node;
}
function field(parent,label,tag,props){
 return add(add(parent,'label',label),tag,null,props);
}
function deviceTime(date){
 return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
export function mountFulfilmentFollowup(container,{api,date,order,pickupId}){
 if(order.delivery!=='pickup'&&order.delivery!=='shipping')return;
 const panel=add(container,'details',null,{className:'panel'});
 add(panel,'summary',order.delivery==='pickup'?'Pickup scheduling':'Delivery confirmation');
 panel.addEventListener('toggle',async()=>{
  if(!panel.open||panel.dataset.loaded)return;
  panel.dataset.loaded='true';
  const section=add(panel,'div');
  try{await setup(section,{api,date,order,pickupId});}
  catch(error){section.remove();delete panel.dataset.loaded;add(panel,'p',error.message);}
 });
 if(pickupId&&order.delivery==='pickup'){
  panel.open=true;
  panel.querySelector('summary').focus();
 }
}

export async function showPickupQueue({container,api,openPickup}){
 container.replaceChildren();
 const controls=add(container,'div',null,{className:'toolbar'});
 const filter=field(controls,'Appointment status','select',{ariaLabel:'Appointment status'});
 const statuses={all:'All ready pickups',awaiting:'Needs an appointment',scheduled:'Scheduled',past:'Past appointment'};
 filter.append(...Object.entries(statuses).map(([value,label])=>new Option(label,value)));
 const feedback=add(container,'p',null,{role:'status'});
 const list=add(container,'div',null,{className:'catalogue-admin-list'});
 const controlsBelow=add(container,'div',null,{className:'toolbar'});
 const previous=add(controlsBelow,'button','Previous page',{type:'button',disabled:true});
 const next=add(controlsBelow,'button','Next page',{type:'button',disabled:true});
 const localDate=new Intl.DateTimeFormat('en-AU',{dateStyle:'medium',timeStyle:'short',timeZone:'Australia/Sydney'});
 let page=1,request=0;
 async function load(){
  const current=++request;
  feedback.textContent='Loading pickups…';
  previous.disabled=true;next.disabled=true;list.replaceChildren();
  try{
   const result=await api('pickup-queue?'+new URLSearchParams({status:filter.value,page}));
   if(current!==request)return;
   feedback.textContent=result.rows.length?'Page '+page:'No ready pickups match this filter.';
   previous.disabled=page===1;next.disabled=!result.has_more;
   for(const row of result.rows){
    const card=add(list,'article',null,{className:'attention-row'});
    const info=add(card,'div');
    add(info,'strong','Order '+(/^\d{9}$/.test(row.reference)?'#':'')+row.reference+' · '+row.customer);
    add(info,'p',statuses[row.status]);
    if(row.appointment_at)add(info,'time',localDate.format(new Date(row.appointment_at))+' Sydney time',{dateTime:row.appointment_at});
    add(card,'button','Open pickup scheduling',{type:'button',ariaLabel:'Open pickup scheduling for '+row.reference}).onclick=()=>openPickup(row);
   }
  }catch(error){
   if(current!==request)return;
   feedback.textContent=error.message;previous.disabled=page===1;
  }
 }
 filter.onchange=()=>{page=1;load();};
 previous.onclick=()=>{page--;load();};
 next.onclick=()=>{page++;load();};
 await load();
}

async function setup(section,{api,date,order,pickupId}){
 const isPickup=order.delivery==='pickup';
 const order_id=order.id;
 const kind=isPickup?'pickup_schedule':'delivery_confirmation';
 const feedback=add(section,'p',null,{role:'status'});
 const records=add(section,'div');
 const editor=add(section,'div');
 let events=[];
 async function load(){
  events=await api('fulfilment-followup?'+new URLSearchParams({order_id}));
  records.replaceChildren();editor.replaceChildren();
  for(const event of events){
   const record=add(records,'article',null,{className:'attention-row'});
   const text=add(record,'div');
   add(text,'strong',(event.kind==='pickup_schedule'?'Pickup appointment':'Delivery recorded')+' · '+date(event.occurred_at));
   add(text,'p',event.instructions||event.evidence);
  }
  const deliveries=(order.shipments||[]).filter(s=>isPickup?s.status==='ready':
   s.status==='shipped'&&!events.some(event=>event.delivery_id===s.id&&event.kind==='delivery_confirmation'));
  if(!deliveries.length){
   if(!events.length)add(editor,'p',isPickup?'Mark the pickup ready before scheduling a collection.':'Only dispatched shipments can be confirmed as delivered.');
   return;
  }
  const form=add(editor,'form',null,{className:'catalogue-edit'});
  const shipment=field(form,isPickup?'Pickup record':'Shipment','select',{ariaLabel:isPickup?'Pickup record':'Shipment'});
  for(const entry of deliveries)shipment.append(new Option(entry.tracking||entry.carrier||'Local pickup',entry.id));
  if(deliveries.some(entry=>entry.id===pickupId))shipment.value=pickupId;
  const time=field(form,isPickup?'Appointment (device time)':'Actual delivery (device time)','input',
   {type:'datetime-local',required:true,value:isPickup?'':deviceTime(new Date())});
  const note=field(form,isPickup?'Private pickup instructions for the customer':'Private evidence or confirmation reference','textarea',
   {rows:3,required:true,minLength:5,maxLength:isPickup?1200:400});
  function choose(){
   if(!isPickup)return;
   const existing=events.find(e=>e.delivery_id===shipment.value&&e.kind===kind);
   time.value=existing?deviceTime(new Date(existing.occurred_at)):'';
   note.value=existing?.instructions||'';
  }
  choose();shipment.onchange=choose;
  const submit=add(form,'button',isPickup?'Save pickup and notify customer':'Record delivery and notify customer',{type:'submit'});
  let request=null;
  form.onsubmit=async event=>{
   event.preventDefault();
   if(!window.confirm(isPickup?'Save this appointment and send the customer their private pickup instructions?':
     'Confirm you verified the shipment was delivered and queue an update to the customer?'))return;
   submit.disabled=true;
   try{
    const data={order_id,delivery_id:shipment.value,occurred_at:new Date(time.value).toISOString(),
     [isPickup?'instructions':'evidence']:note.value.trim()};
    const signature=JSON.stringify(data);
    if(request?.signature!==signature)request={signature,id:crypto.randomUUID()};
    const result=await api('fulfilment-followup',{action:kind,data:{...data,id:request.id}});
    await load();feedback.textContent=result.replayed?'That update was already recorded.':'Update recorded. Customer notification queued.';
   }catch(error){feedback.textContent=error.message;}
   finally{submit.disabled=false;}
  };
 }
 await load();
}
