const projectStages={brief:'Brief and requirements',design:'Design in progress',build:'Build in progress',client_review:'Ready for client review',
 revisions:'Revisions in progress',launched:'Launched',completed:'Completed'};
const checklistItems={brief:'Brief agreed',copy:'Content gathered',design:'Design ready',build:'Build complete',client_review:'Client review complete',launch:'Launch complete'};
const artworkStages={awaiting:'Artwork needed',review:'Proof awaiting approval',approved:'Artwork approved'};
function add(parent,tag,label,props={}){
 const node=document.createElement(tag);
 if(label)node.textContent=label;
 Object.assign(node,props);parent.append(node);return node;
}
function field(parent,label,tag,props){
 return add(add(parent,'label',label),tag,null,props);
}
function check(parent,label,checked){
 const wrap=add(parent,'label',null,{className:'item-check'});
 const input=add(wrap,'input',null,{type:'checkbox',checked});
 wrap.append(document.createTextNode(label));return input;
}

export async function showProjectWorkspace({container,api,date,viewOrder,openProof,compose,kind,focusOrder}){
 container.replaceChildren();
 const filter=field(container,kind==='projects'?'Find website projects':'Find artwork jobs','input',{type:'search',maxLength:120});
 const status=add(container,'p',null,{role:'status'});
 const cards=add(container,'div',null,{className:'catalogue-admin-list'});
 let records=[];
 function saveHandler(form,verb,button,values,done){
  let lastRequest=null;
  form.onsubmit=async event=>{
   event.preventDefault();button.disabled=true;
   try{
    const data=values();const signature=JSON.stringify(data);
    if(lastRequest?.signature!==signature)lastRequest={signature,id:crypto.randomUUID()};
    const response=await api('workspace',{action:verb,data:{...data,request_id:lastRequest.id}});
    done(response);
   }catch(error){status.textContent=error.message;}
   finally{button.disabled=false;}
  };
 }
 function draw(){
  cards.replaceChildren();
  const term=filter.value.trim().toLowerCase();
  const views=records.filter(r=>[r.reference,r.customer,r.product,r.items].join(' ').toLowerCase().includes(term));
  if(!views.length)add(cards,'p','No matching records.');
  for(const rec of views){
   const panel=add(cards,'details',null,{className:'panel'});
   add(panel,'summary',rec.reference+' · '+(rec.items||rec.product)+' · '+rec.customer);
   panel.open=rec.order_id===focusOrder;
   const stage=add(panel,'p',kind==='artwork'?artworkStages[rec.artwork_status]:rec.preview_stage?
    'Homepage preview · '+rec.preview_stage.replaceAll('_',' '):projectStages[rec.stage||'brief']);
   add(panel,'button','Open linked order',{type:'button'}).onclick=()=>viewOrder(rec.order_id);
   if(kind==='artwork'){
    if(rec.latest_proof)add(panel,'p','Recorded proof version '+rec.latest_proof);
    if(rec.artwork_status==='approved')continue;
    add(panel,'button','Register an emailed proof',{type:'button'}).onclick=()=>openProof(rec.order_id,rec.item_id,'proof_prepare');
    if(rec.latest_proof&&rec.artwork_status==='review'){
     add(panel,'button','Record customer approval',{type:'button'}).onclick=()=>openProof(rec.order_id,rec.item_id,'proof_approve');
    }
    const form=add(panel,'form',null,{className:'catalogue-edit'});
    const message=field(form,'Artwork request notes (optional)','textarea',{rows:3,maxLength:1000});
    const send=add(form,'button','Request artwork by email',{type:'submit'});
    form.addEventListener('submit',event=>{
     if(!window.confirm('Queue an artwork request for this customer?')){event.stopImmediatePropagation();event.preventDefault();}
    });
    saveHandler(form,'request_artwork',send,()=>({order_id:rec.order_id,item_id:rec.item_id,message:message.value.trim()}),()=>{
     status.textContent='Artwork request queued.';message.value='';
    });
    continue;
   }
   add(panel,'button','Email project customer',{type:'button'}).onclick=()=>compose(rec.order_id,'NetBud · Project '+rec.reference);
   for(const feedback of rec.feedback||[]){
    add(panel,'p','Customer feedback · '+date(feedback.created_at));
    add(panel,'p',feedback.feedback);
   }
   if(rec.preview_stage){
    add(panel,'p','Use the linked order to manage this homepage preview and its existing credit.');
    continue;
   }
   const form=add(panel,'form',null,{className:'catalogue-edit'});
   const progress=field(form,'Project stage','select',{ariaLabel:'Project stage'});
   progress.append(...Object.entries(projectStages).map(([key,label])=>new Option(label,key)));progress.value=rec.stage||'brief';
   const list=add(form,'fieldset');add(list,'legend','Project checklist');
   const boxes=Object.fromEntries(Object.entries(checklistItems).map(([key,label])=>[key,check(list,label,(rec.checklist||[]).includes(key))]));
   const preview=field(form,'Private HTTPS preview link','input',{type:'url',maxLength:1000,value:rec.preview_url||''});
   const message=field(form,'Customer progress update (optional)','textarea',{rows:3,maxLength:1000});
   const notify=check(form,'Email this project update to the customer',false);
   form.addEventListener('submit',event=>{
    if(notify.checked&&!window.confirm('Queue this update for the customer?')){event.stopImmediatePropagation();event.preventDefault();}
   });
   const save=add(form,'button','Save project',{type:'submit'});
   saveHandler(form,'save_project',save,()=>({order_id:rec.order_id,revision:rec.revision,stage:progress.value,
    checklist:Object.keys(boxes).filter(key=>boxes[key].checked),preview_url:preview.value.trim(),message:message.value.trim(),notify:notify.checked}),result=>{
    if(result.revision!==null)rec.revision=result.revision;
    rec.stage=progress.value;rec.checklist=Object.keys(boxes).filter(key=>boxes[key].checked);rec.preview_url=preview.value.trim();
    stage.textContent=projectStages[progress.value];message.value='';notify.checked=false;
    status.textContent=result.queued?'Project saved. Update queued.':'Project saved.';
   });
  }
 }
 filter.oninput=draw;
 const query={kind};
 if(focusOrder)query.focus_order=focusOrder;
 records=await api('workspace?'+new URLSearchParams(query));draw();
 if(focusOrder)cards.querySelector('details[open] summary')?.focus();
}
