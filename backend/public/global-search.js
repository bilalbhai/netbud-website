const labels={order:'Orders',customer:'Customers',project:'Projects',enquiry:'Enquiries'};
function add(parent,tag,label,props={}){
 const node=document.createElement(tag);
 if(label)node.textContent=label;
 Object.assign(node,props);parent.append(node);return node;
}
export function mountGlobalSearch({container,api,activate}){
 const form=add(container,'form',null,{className:'toolbar',role:'search'});
 const label=add(form,'label','Search NetBud');
 const query=add(label,'input',null,{type:'search',minLength:3,maxLength:100,required:true,autocomplete:'off',placeholder:'Order number, customer or project'});
 const submit=add(form,'button','Search',{type:'submit'});
 const clear=add(form,'button','Clear results',{type:'button',hidden:true});
 const status=add(container,'p',null,{role:'status'});
 const results=add(container,'div',null,{className:'catalogue-admin-list',hidden:true});
 let sequence=0;
 function reset(){
  sequence++;results.replaceChildren();results.hidden=true;clear.hidden=true;submit.disabled=false;status.textContent='';
 }
 clear.onclick=()=>{reset();query.value='';query.focus();};
 form.onsubmit=async event=>{
  event.preventDefault();
  const value=query.value.trim();if(value.length<3){status.textContent='Enter at least three characters.';return;}
  const current=++sequence;submit.disabled=true;clear.hidden=false;
  status.textContent='Searching…';
  results.replaceChildren();results.hidden=false;
  try{
   const rows=await api('global-search',{query:value});
   if(current!==sequence)return;
   status.textContent=rows.length?rows.length+' matching records.':'No matching records.';
   for(const [kind,title] of Object.entries(labels)){
    const matches=rows.filter(row=>row.kind===kind);
    if(!matches.length)continue;
    const group=add(results,'section');
    add(group,'h3',title);
    for(const row of matches){
     const entry=add(group,'div',null,{className:'attention-row'});
     const details=add(entry,'div');
     add(details,'strong',row.title);
     add(details,'p',[row.subtitle,row.state?.replaceAll('_',' ')].filter(Boolean).join(' · '));
     add(entry,'button','Open '+row.title,{type:'button'}).onclick=()=>activate(row);
    }
   }
  }catch(error){if(current===sequence)status.textContent=error.message;}
  finally{if(current===sequence)submit.disabled=false;}
 };
 return reset;
}
