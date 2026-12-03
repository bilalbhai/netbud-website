function add(parent, tag, text, attributes={}) {
  const node=document.createElement(tag);
  if(text)node.textContent=text;
  Object.assign(node,attributes);
  parent.append(node);
  return node;
}

const roles={owner:'Super Administrator',designer:'Designer',fulfilment:'Fulfilment',support:'Customer Support'};

export async function showStaffManagement({container,api,date}) {
  container.replaceChildren();
  const filter=add(container,'form',null,{className:'toolbar'});
  const searchLabel=add(filter,'label','Search staff');
  const search=add(searchLabel,'input',null,{type:'search',maxLength:120});
  add(filter,'button','Search',{type:'submit'});
  const feedback=add(container,'p',null,{role:'status'});
  const list=add(container,'div',null,{className:'template-editor'});
  const output=add(container,'div',null,{className:'toolbar'});
  let page=1, isBusy=false;

  async function run(task) {
    if(isBusy)return;
    isBusy=true;container.setAttribute('aria-busy','true');
    try{await task();}catch(error){feedback.textContent=error.message;}
    finally{isBusy=false;container.removeAttribute('aria-busy');}
  }
  async function act(action,data,confirmation) {
    if(confirmation&&!window.confirm(confirmation))return;
    await run(async()=>{
      const result=await api('staff-management',{action,data});
      await load();
      feedback.textContent=result.changed?'Staff settings updated.':'Those settings were already recorded.';
    });
  }
  function member(record) {
    const details=add(list,'details',null,{className:'panel'});
    const heading=record.display_name||record.email||'Unnamed staff member';
    add(details,'summary',heading+' · '+roles[record.role]+' · '+(record.removed_at?'Removed':record.active?'Active':'Suspended'));
    if(record.email)add(details,'p',record.email);
    add(details,'p',record.last_sign_in_at?'Last sign-in '+date(record.last_sign_in_at):'No last sign-in recorded.');
    if(record.role!=='owner'&&!record.removed_at){
      const form=add(details,'form');
      const name=add(add(form,'label','Display name'),'input',null,{value:record.display_name||'',maxLength:120});
      const role=add(add(form,'label','Role'),'select');
      for(const key of ['designer','fulfilment','support'])role.append(new Option(roles[key],key));
      role.value=record.role;
      add(form,'button','Save staff details',{type:'submit'});
      form.onsubmit=event=>{
        event.preventDefault();
        act('edit',{id:record.user_id,name:name.value.trim(),role:role.value},
          role.value!==record.role?'Change '+heading+'’s role and end their current NetBud staff sessions?':null);
      };
      const controls=add(details,'div',null,{className:'order-shortcuts'});
      const change=record.active?'suspend':'reactivate';
      add(controls,'button',record.active?'Suspend access':'Reactivate access',{type:'button'}).onclick=
        ()=>act(change,{id:record.user_id},record.active?'Suspend access and end current NetBud staff sessions for '+heading+'?':null);
      if(record.active)add(controls,'button','Revoke staff sessions',{type:'button'}).onclick=
        ()=>act('revoke',{id:record.user_id},'End all current NetBud staff sessions for '+heading+'?');
      add(controls,'button','Remove staff access',{type:'button'}).onclick=
        ()=>act('remove',{id:record.user_id},'Permanently remove NetBud staff access for '+heading+'? Their business history will be retained.');
    }
    const activity=add(details,'div');
    add(details,'button','View recent activity',{type:'button'}).onclick=()=>run(async()=>{
      const data=await api('staff-management?'+new URLSearchParams({id:record.user_id}));
      activity.replaceChildren();
      if(!data.rows.length)add(activity,'p','No staff activity recorded.');
      for(const event of data.rows)add(activity,'p',date(event.created_at)+' · '+event.action.replaceAll('_',' '));
    });
  }
  async function load() {
    const result=await api('staff-management?'+new URLSearchParams({search:search.value.trim(),page}));
    list.replaceChildren();output.replaceChildren();
    if(!result.rows.length)add(list,'p','No staff match your search.');
    for(const record of result.rows)member(record);
    for(const [label,delta,enabled] of [['Previous',-1,page>1],['Next',1,result.rows.length===50]]){
      add(output,'button',label,{type:'button',disabled:!enabled}).onclick=()=>run(async()=>{page+=delta;await load();});
    }
  }
  filter.onsubmit=event=>{event.preventDefault();run(async()=>{page=1;await load();});};
  await run(load);
}
