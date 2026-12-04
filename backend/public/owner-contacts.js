function add(parent,tag,value,props={}){
 const element=document.createElement(tag);
 if(value)element.textContent=value;
 Object.assign(element,props);
 parent.append(element);return element;
}

export function mountContactEditor(container,customer,{api,onSaved}){
 const panel=add(container,'details');
 add(panel,'summary','Edit customer contact details');
 panel.addEventListener('toggle',async()=>{
  if(!panel.open||panel.dataset.loaded)return;
  panel.dataset.loaded='true';
  const feedback=add(panel,'p',null,{role:'status'});
  try{
   let record=await api('customer-contact?'+new URLSearchParams({id:customer.id}));
   const form=add(panel,'form',null,{className:'catalogue-edit-grid'});
   const inputs={};
   for(const [key,label,maxLength,required,type] of [
    ['first_name','First name',60,true,'text'],['last_name','Last name',60,true,'text'],
    ['phone','Phone',30,true,'tel'],['business','Business name',160,false,'text']
   ])inputs[key]=add(add(form,'label',label),'input',null,{value:record[key]||'',type,maxLength,required});
   add(form,'p','Sign-in email: '+record.email);
   const save=add(form,'button','Save contact details',{type:'submit'});
   form.onsubmit=async event=>{
    event.preventDefault();save.disabled=true;
    try{
     const values=Object.fromEntries(Object.entries(inputs).map(([key,input])=>[key,input.value.trim()]));
     record=await api('customer-contact',{id:record.id,version:record.version,...values});
     for(const key of Object.keys(inputs))inputs[key].value=record[key]||'';
     onSaved(record);feedback.textContent='Contact details saved.';
    }catch(error){feedback.textContent=error.message;}
    finally{save.disabled=false;}
   };
  }catch(error){feedback.textContent=error.message;delete panel.dataset.loaded;}
 });
}

export function presentEnquiry(container,enquiry,{date,choose}){
 container.replaceChildren();container.hidden=false;
 const {name,email,phone,message}=enquiry.fields||{};
 add(container,'h2',name||'Enquiry');
 add(container,'p',[enquiry.type,enquiry.status,enquiry.date?date(enquiry.date):''].filter(Boolean).join(' · '));
 add(container,'p',[email,phone].filter(Boolean).join(' · '));
 if(message)add(container,'p',message);
 if(/^https:\/\/[^\s]+$/i.test(enquiry.source||''))add(container,'a','Source page',{href:enquiry.source,target:'_blank',rel:'noopener noreferrer'});
 const actions=add(container,'div',null,{className:'order-shortcuts'});
 if(typeof email==='string'&&/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)){
  add(actions,'a','Draft reply',{href:'mailto:'+encodeURIComponent(email)+'?subject='+encodeURIComponent('NetBud enquiry')});
 }
 for(const [name,label] of [['enquiry_status','Update status'],['enquiry_assign','Assign enquiry']]){
  add(actions,'button',label,{type:'button'}).onclick=()=>choose(name);
 }
 container.focus();
}
