function add(parent, tag, text, attributes={}) {
  const node=document.createElement(tag);
  if(text)node.textContent=text;
  Object.assign(node,attributes);
  parent.append(node);
  return node;
}

const roles={owner:'Super Administrator',designer:'Designer',fulfilment:'Fulfilment',support:'Customer Support'};
const teamRoles=['designer','fulfilment','support'];
const permissions={orders:'Read assigned orders',note:'Add internal order notes',artwork:'Access assigned artwork',shipment:'Update shipping and pickup',enquiries:'Read assigned enquiries',enquiry_status:'Update enquiry status',draft_email:'Prepare customer emails',request_artwork:'Request artwork',order_update:'Send order updates',tracking_details:'Prepare tracking updates'};
const defaults={designer:['orders','artwork','note'],fulfilment:['orders','note','shipment'],support:['orders','note','enquiries','enquiry_status','draft_email','request_artwork','order_update','tracking_details']};

function rolePicker(form) {
  const select=add(add(form,'label','Team role'),'select');
  for(const key of teamRoles)select.append(new Option(roles[key],key));
  return select;
}
function permissionFields(form) {
  const fields=add(form,'fieldset');
  return {
    render(available,selected,disabled=false){
      fields.replaceChildren();fields.disabled=disabled;
      add(fields,'legend','Permissions');
      for(const name of available){
        const label=add(fields,'label',null,{className:'item-check'});
        add(label,'input',null,{type:'checkbox',value:name,checked:selected.includes(name)});
        label.append(document.createTextNode(permissions[name]));
      }
    },
    checked(){return Array.from(fields.querySelectorAll('input:checked'),input=>input.value);}
  };
}

export async function showStaffManagement({container,api,date}) {
  container.replaceChildren();
  const invitations=add(container,'details',null,{className:'panel'});
  add(invitations,'summary','Staff invitations');
  const customRoles=add(container,'details',null,{className:'panel'});
  add(customRoles,'summary','Custom roles');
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
  const roleList=async()=>(await api('staff-permissions')).roles;
  function lazy(details,task){
    details.addEventListener('toggle',async()=>{
      if(!details.open||details.dataset.loaded)return;
      details.dataset.loaded='true';
      try{await task();}catch(error){delete details.dataset.loaded;feedback.textContent=error.message;}
    });
  }
  lazy(invitations,async()=>{
    const form=add(invitations,'form');
    const name=add(add(form,'label','Full name'),'input',null,{required:true,maxLength:120,autocomplete:'off'});
    const email=add(add(form,'label','Staff email'),'input',null,{type:'email',required:true,maxLength:254,autocomplete:'off'});
    const role=rolePicker(form);
    add(form,'button','Create invitation',{type:'submit'});
    const share=add(invitations,'div',null,{role:'status'});
    const records=add(invitations,'div');
    async function refreshInvitations(){
      const {invitations:rows}=await api('staff-invitations');records.replaceChildren();
      for(const row of rows){
        const entry=add(records,'div',null,{className:'attention-row'});
        const pending=!row.accepted_at&&!row.revoked_at&&Date.parse(row.expires_at)>Date.now();
        add(entry,'p',row.display_name+' · '+row.email+' · '+roles[row.role]+' · '+(row.accepted_at?'Accepted':row.revoked_at?'Revoked':pending?'Expires '+date(row.expires_at):'Expired'));
        if(pending)add(entry,'button','Revoke invitation',{type:'button'}).onclick=()=>{
          if(window.confirm('Revoke this unaccepted invitation?'))run(async()=>{
            await api('staff-invitations',{action:'revoke',data:{id:row.id}});
            share.replaceChildren();await refreshInvitations();
          });
        };
      }
      if(!rows.length)add(records,'p','No staff invitations yet.');
    }
    form.onsubmit=event=>{
      event.preventDefault();
      run(async()=>{
        const invited=await api('staff-invitations',{action:'create',data:{email:email.value.trim(),name:name.value.trim(),role:role.value}});
        share.replaceChildren();
        add(share,'p','Share this private link with '+email.value.trim()+' before '+date(invited.expires_at)+'. They will verify their email and set up an authenticator.');
        const link=add(add(share,'label','Invitation link'),'input',null,{readOnly:true,value:invited.link});
        add(share,'button','Copy invitation link',{type:'button'}).onclick=async()=>{
          try{await navigator.clipboard.writeText(invited.link);feedback.textContent='Invitation link copied.';}
          catch{link.select();}
        };
        form.reset();await refreshInvitations();
      });
    };
    await refreshInvitations();
  });
  lazy(customRoles,async()=>{
    const all=await roleList();
    const form=add(customRoles,'form');
    const picker=add(add(form,'label','Custom role'),'select');
    const name=add(add(form,'label','Role name'),'input',null,{required:true,maxLength:80});
    const base=rolePicker(form),mask=permissionFields(form);
    const selected=()=>all.find(role=>role.id===picker.value);
    function render(){
      const current=selected();name.value=current?.label||'';base.disabled=Boolean(current);
      base.value=current?.base_role||teamRoles[0];mask.render(defaults[base.value],current?.capabilities||defaults[base.value]);
    }
    function listRoles(value){
      picker.replaceChildren(new Option('Create a custom role',''),...all.map(role=>new Option(role.label+' · '+roles[role.base_role],role.id)));
      picker.value=value;render();
    }
    picker.onchange=render;base.onchange=()=>mask.render(defaults[base.value],defaults[base.value]);
    add(form,'button','Save role',{type:'submit'});
    form.onsubmit=event=>{
      event.preventDefault();
      run(async()=>{
        const result=await api('staff-permissions',{action:'role_save',data:{id:picker.value||null,label:name.value.trim(),base_role:base.value,capabilities:mask.checked()}});
        all.splice(0,all.length,...await roleList());listRoles(result.id);feedback.textContent='Custom role saved.';
      });
    };
    listRoles('');
  });
  function individual(details,record){
    const section=add(details,'details');
    add(section,'summary','Individual permissions');
    lazy(section,async()=>{
      const [current,custom]=await Promise.all([api('staff-permissions?'+new URLSearchParams({id:record.user_id})),roleList()]);
      const form=add(section,'form');
      const role=add(add(form,'label','Access profile'),'select');
      role.append(new Option('Standard '+roles[record.role],''));
      const eligible=custom.filter(profile=>profile.base_role===record.role);
      for(const profile of eligible)role.append(new Option(profile.label,profile.id));
      if(current.role_id&&!eligible.some(profile=>profile.id===current.role_id)){
        role.append(new Option('Previous role profile. Choose a new one.',current.role_id));
      }
      role.value=current.role_id||'';
      const standard=add(form,'label',null,{className:'item-check'});
      const useProfile=add(standard,'input',null,{type:'checkbox',checked:current.capabilities===null});
      standard.append(document.createTextNode(' Use access profile defaults'));
      const mask=permissionFields(form);
      const available=()=>role.value?(eligible.find(profile=>profile.id===role.value)?.capabilities||[]):current.available;
      mask.render(available(),current.capabilities||available(),useProfile.checked);
      role.onchange=()=>mask.render(available(),available(),useProfile.checked);
      useProfile.onchange=()=>mask.render(available(),useProfile.checked?available():mask.checked(),useProfile.checked);
      add(form,'button','Save permissions',{type:'submit'});
      form.onsubmit=event=>{
        event.preventDefault();
        run(async()=>{
          await api('staff-permissions',{action:'member_save',data:{id:record.user_id,role_id:role.value||null,capabilities:useProfile.checked?null:mask.checked()}});
          feedback.textContent='Individual permissions saved.';
        });
      };
    });
  }
  function archivedSignin(details,record){
    const panel=add(details,'details');
    add(panel,'summary','Archived staff sign-in');
    const result=add(panel,'p',null,{role:'status'});
    const remove=add(panel,'button','Permanently delete staff sign-in',{type:'button',hidden:true});
    const query='staff-sign-in?'+new URLSearchParams({id:record.user_id});
    const messages={
      missing_identity:'The archived staff sign-in is already unavailable.',
      customer_identity_retained:'This sign-in is linked to a customer account or order. Keep the archived staff record.',
      storage_owner_retained:'This sign-in is linked to stored files. Review file ownership before removing it.',
      verification_pending:'Removal is being checked. Reopen this panel to refresh the result.',
      archive_staff_first:'Archive the staff record first.'
    };
    function render(state){
      remove.hidden=!state.eligible;
      result.textContent=state.removed?'The staff sign-in has been removed.':
        state.eligible?'Removing this sign-in is permanent. NetBud order and audit history will be retained.':
        messages[state.reason]||'This sign-in is unavailable for removal.';
    }
    panel.addEventListener('toggle',()=>{
      if(panel.open)run(async()=>render(await api(query)));
    });
    remove.onclick=()=>{
      if(!window.confirm('Permanently delete this archived staff sign-in? NetBud order and audit history will be retained.'))return;
      run(async()=>{
        remove.disabled=true;
        try{render(await api('staff-sign-in',{id:record.user_id,confirm:'DELETE SIGN-IN'}));}
        finally{remove.disabled=false;}
      });
    };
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
      individual(details,record);
      const controls=add(details,'div',null,{className:'order-shortcuts'});
      const change=record.active?'suspend':'reactivate';
      add(controls,'button',record.active?'Suspend access':'Reactivate access',{type:'button'}).onclick=
        ()=>act(change,{id:record.user_id},record.active?'Suspend access and end current NetBud staff sessions for '+heading+'?':null);
      if(record.active)add(controls,'button','Revoke staff sessions',{type:'button'}).onclick=
        ()=>act('revoke',{id:record.user_id},'End all current NetBud staff sessions for '+heading+'?');
      add(controls,'button','Remove staff access',{type:'button'}).onclick=
        ()=>act('remove',{id:record.user_id},'Permanently remove NetBud staff access for '+heading+'? Their business history will be retained.');
    }
    if(record.role!=='owner'&&record.removed_at)archivedSignin(details,record);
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
