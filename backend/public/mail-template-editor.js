import {editableMailTypes,mailTemplateProblem,applyMailTemplate} from './mail-template-format.js';

function add(parent, tag, label, properties={}) {
  const node=document.createElement(tag);
  if(label)node.textContent=label;
  Object.assign(node,properties);
  parent.append(node);
  return node;
}

export async function showMailTemplates({container,api,owner,date}) {
  container.replaceChildren();
  const editor=add(container,'div',null,{className:'template-editor'});
  const kindLabel=add(editor,'label','Email template',{htmlFor:'template-kind'});
  const kind=add(kindLabel,'select',null,{id:'template-kind'});
  for(const [value,label] of Object.entries(editableMailTypes))kind.append(new Option(label,value));
  const status=add(editor,'p',null,{role:'status'});
  let state, actionKey;

  function report(message) { status.textContent=message; }
  function changed() { actionKey=null; }

  const versionsLabel=add(editor,'label','Saved versions',{htmlFor:'template-version'});
  const versions=add(versionsLabel,'select',null,{id:'template-version'});
  const versionButton=add(editor,'button','Load version',{type:'button'});
  const subjectLabel=add(editor,'label','Subject',{htmlFor:'template-subject'});
  const subject=add(subjectLabel,'input',null,{id:'template-subject',maxLength:140});
  const bodyLabel=add(editor,'label','Message',{htmlFor:'template-body'});
  const body=add(bodyLabel,'textarea',null,{id:'template-body',maxLength:5000,rows:8});
  add(editor,'p','Use {{order_number}} in the subject and {{message}} once in the message. {{message}} inserts the standard NetBud update, including the 24-hour review commitment where applicable.');
  const buttons=add(editor,'div',null,{className:'order-shortcuts'});
  const save=add(buttons,'button','Save draft',{type:'button'});
  const publish=add(buttons,'button','Publish version',{type:'button'});
  const restore=add(buttons,'button','Restore default',{type:'button'});
  const test=add(buttons,'button','Send test to '+owner,{type:'button'});
  const previews=add(editor,'div',null,{className:'order-shortcuts'});
  const desktop=add(previews,'button','Desktop preview',{type:'button'});
  const mobile=add(previews,'button','Mobile preview',{type:'button'});
  const preview=add(editor,'section',null,{className:'template-preview'});
  const testHistory=add(editor,'div');
  let loadedId=null;

  function current() { return {subject:subject.value.trim(),body:body.value.trim()}; }
  function valid() {
    const error=mailTemplateProblem(subject.value,body.value);
    if(error)throw Error(error);
  }
  function drawPreview() {
    if(!state)return;
    preview.replaceChildren();
    const error=mailTemplateProblem(subject.value,body.value);
    if(error){add(preview,'p',error);return;}
    const message=applyMailTemplate(current(),state.sample.order_number,state.sample);
    add(preview,'strong',message.subject);
    add(preview,'p',message.text,{className:'template-preview-text'});
  }
  function loadVersion(id) {
    const entry=state.versions.find(version=>version.id===id);
    loadedId=entry?.id||null;
    subject.value=entry?.subject||state.sample.subject.replaceAll(state.sample.order_number,'{{order_number}}');
    body.value=entry?.body||'{{message}}';
    changed();drawPreview();
  }
  async function load(selectedId) {
    state=await api('mail-templates?'+new URLSearchParams({kind:kind.value}));
    versions.replaceChildren(new Option('Standard NetBud template',''));
    for(const entry of state.versions){
      const label=date(entry.created_at)+(entry.id===state.published?' (Published)':'');
      versions.append(new Option(label,entry.id));
    }
    versions.value=selectedId??state.published??'';
    loadVersion(versions.value);
    testHistory.replaceChildren();
    add(testHistory,'h3','Recent owner tests');
    if(!state.tests.length)add(testHistory,'p','No test emails recorded for this template.');
    for(const item of state.tests){
      const delivery=item.delivered_at?'Delivery reported '+date(item.delivered_at):item.accepted_at?'Provider accepted '+date(item.accepted_at):item.status;
      add(testHistory,'p',delivery+' · '+item.attempts+' attempt(s)');
    }
  }
  function guarded(task) {
    return async ()=>{
      if(editor.getAttribute('aria-busy')==='true')return;
      editor.setAttribute('aria-busy','true');
      const controls=[...editor.querySelectorAll('button,input,textarea,select')];
      controls.forEach(control=>{control.disabled=true;});
      try{await task();}catch(error){report(error.message);}finally{
        controls.forEach(control=>{control.disabled=false;});editor.removeAttribute('aria-busy');
      }
    };
  }
  function submit(action,data,withKey=false) {
    const serialized=JSON.stringify({action,kind:kind.value,data});
    if(withKey&&actionKey?.serialized!==serialized)actionKey={serialized,id:crypto.randomUUID()};
    return api('mail-templates',{action,kind:kind.value,data},withKey?actionKey.id:undefined);
  }
  kind.onchange=guarded(async()=>{report('');await load();});
  versionButton.onclick=()=>loadVersion(versions.value);
  for(const field of [subject,body])field.oninput=()=>{loadedId=null;changed();drawPreview();};
  desktop.onclick=()=>{preview.classList.remove('template-preview-mobile');desktop.setAttribute('aria-pressed','true');mobile.setAttribute('aria-pressed','false');};
  mobile.onclick=()=>{preview.classList.add('template-preview-mobile');desktop.setAttribute('aria-pressed','false');mobile.setAttribute('aria-pressed','true');};
  desktop.setAttribute('aria-pressed','true');mobile.setAttribute('aria-pressed','false');
  save.onclick=guarded(async()=>{valid();const result=await submit('draft',current(),true);await load(result.id);report('Draft saved.');});
  publish.onclick=guarded(async()=>{
    if(!loadedId)throw Error('Save a draft or load a saved version before publishing.');
    await submit('publish',{version:loadedId,expected:state.published});
    await load();report('Template published for future notifications.');
  });
  restore.onclick=guarded(async()=>{
    await submit('publish',{version:null,expected:state.published});await load();report('Standard NetBud template restored.');
  });
  test.onclick=guarded(async()=>{
    valid();if(!window.confirm('Queue one example email to '+owner+'?'))return;
    await submit('test',{...current(),expected_recipient:owner},true);
    report('Test email queued. Reopen this section to check its delivery status.');changed();
  });
  await guarded(load)();
}
