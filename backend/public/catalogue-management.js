const statusName={draft:'Draft',published:'Published',disabled:'Disabled',archived:'Archived'};
const modes={fixed:'Direct purchase',quote:'Request a quote',hybrid:'Starting price with options'};
const money=new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'});

function add(parent,tag,label,props={}){
 const node=document.createElement(tag);
 if(label)node.textContent=label;
 Object.assign(node,props);parent.append(node);return node;
}
function field(parent,label,tag='input',props={}){
 return add(add(parent,'label',label),tag,null,props);
}
function slug(name){
 return name.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,80).replace(/-$/,'');
}
function dataUrl(blob){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(reader.result);
  reader.onerror=()=>reject(Error('Could not display that image.'));
  reader.readAsDataURL(blob);
 });
}
async function resize(file){
 if(file.size>15*1024*1024||!/^image\/(jpeg|png|webp)$/.test(file.type))throw Error('Choose a PNG, JPEG or WebP image under 15 MB.');
 let bitmap;
 try{bitmap=await createImageBitmap(file);}
 catch{throw Error('This image could not be opened. Try another file.');}
 try{
  const scale=Math.min(1,1200/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',0.82));
  if(!blob||blob.type!=='image/webp'||blob.size>1024*1024)throw Error('This image is too large after resizing. Try another image.');
  return blob;
 }finally{bitmap.close();}
}

export async function showCatalogueManagement({container,api}){
 container.replaceChildren();
 const toolbar=add(container,'div',null,{className:'toolbar'});
 const search=field(toolbar,'Search catalogue','input',{type:'search',maxLength:120});
 const filter=field(toolbar,'Status','select');
 filter.append(new Option('All products and services',''),...Object.entries(statusName).map(([value,name])=>new Option(name,value)));
 const create=add(toolbar,'button','Add product or service',{type:'button'});
 const feedback=add(container,'p',null,{role:'status'});
 const editor=add(container,'div');
 const list=add(container,'div',null,{className:'catalogue-admin-list'});
 let rows=[],busy=false;

 async function run(task){
  if(busy)return;
  busy=true;container.setAttribute('aria-busy','true');
  try{await task();}
  catch(error){feedback.textContent=error.message;}
  finally{busy=false;container.removeAttribute('aria-busy');}
 }
 function renderList(){
  list.replaceChildren();
  const term=search.value.trim().toLowerCase();
  const matches=rows.filter(row=>{
   const name=(row.draft?.name||row.name).toLowerCase();
   return (!filter.value||row.state===filter.value)&&(!term||name.includes(term)||row.slug.includes(term));
  });
  for(const row of matches){
   const item=add(list,'article',null,{className:'attention-row'});
   const info=add(item,'div');
   add(info,'strong',row.draft?.name||row.name);
   const parent=rows.find(p=>p.id===row.variant_of);
   add(info,'p',[statusName[row.state],row.has_draft&&row.state==='published'?'Unpublished changes':'',
    row.sale_mode==='quote'?'Quote':money.format(row.price_cents/100),parent?'Option for '+parent.name:''].filter(Boolean).join(' · '));
   add(item,'button','Edit',{type:'button'}).onclick=()=>open(row);
  }
  if(!matches.length)add(list,'p','No matching products or services.');
 }
 async function reload(){rows=await api('catalogue');renderList();}

 function open(row){
  editor.replaceChildren();
  const legacy=(window.NETBUD_PRODUCTS||[]).find(p=>p.id===row?.id);
  const existing=row?.draft||row?.published||{
   name:row?.name,slug:row?.slug,category:legacy?.category,description:legacy?.description,
   image:legacy?.image,sale_mode:row?.sale_mode,physical:row?.physical,price_cents:row?.price_cents,variant_of:row?.variant_of
  };
  const key=crypto.randomUUID();
  const form=add(editor,'form',null,{className:'panel catalogue-edit'});
  const heading=add(form,'h2',row?(row.draft?.name||row.name):'New product or service',{tabIndex:-1});
  add(form,'p',row?statusName[row.state]:'New items start as drafts.');
  const grid=add(form,'div',null,{className:'catalogue-edit-grid'});
  const name=field(grid,'Name','input',{value:existing.name||'',required:true,maxLength:120});
  const category=field(grid,'Category','input',{value:existing.category||'',required:true,maxLength:60});
  const delivery=field(grid,'Fulfilment','select');
  delivery.append(new Option('Digital or service','digital'),new Option('Physical product','physical'));
  delivery.value=existing.physical?'physical':'digital';delivery.disabled=[5,10].includes(row?.id);
  const mode=field(grid,'Pricing','select');
  mode.append(...Object.entries(modes).map(([value,label])=>new Option(label,value)));mode.value=existing.sale_mode||'fixed';
  const price=field(grid,'Price in AUD','input',{type:'number',min:'0',max:'10000',step:'0.01',required:true,value:(existing.price_cents||0)/100});
  const variant=field(grid,'Variation of','select');
  variant.append(new Option('Standalone item',''),...rows.filter(p=>!p.variant_of&&p.id!==row?.id&&![5,10].includes(p.id)&&p.state!=='archived').map(p=>new Option(p.name,p.id)));
  variant.value=existing.variant_of||'';variant.disabled=Boolean(row);
  if(existing.variant_of){
   variant.value=existing.variant_of;delivery.disabled=true;mode.disabled=true;
  }
  variant.onchange=()=>{
   const parent=rows.find(p=>p.id===Number(variant.value));
   delivery.disabled=Boolean(parent);mode.disabled=Boolean(parent);
   if(parent){
    delivery.value=parent.physical?'physical':'digital';mode.value=parent.sale_mode;
    if(!category.value)category.value=parent.published?.category||(window.NETBUD_PRODUCTS||[]).find(p=>p.id===parent.id)?.category||'';
   }
  };
  const description=field(form,'Description','textarea',{value:existing.description||'',rows:4,maxLength:2000});
  const upload=field(form,'Product image','input',{type:'file',accept:'image/jpeg,image/png,image/webp'});
  const preview=add(form,'section',null,{className:'catalogue-product-preview',hidden:true,ariaLabel:'Product preview'});
  const controls=add(form,'div',null,{className:'order-shortcuts'});
  const save=add(controls,'button','Save draft',{type:'submit'});
  add(controls,'button','Preview',{type:'button'}).onclick=()=>run(drawPreview);
  let image=existing.image||'';
  let uploadedFile=null;

  async function drawPreview(){
   const file=upload.files[0];
   preview.hidden=false;preview.replaceChildren();
   const photo=add(preview,'img',null,{alt:'',hidden:true,width:320,height:200});
   const src=file?await dataUrl(await resize(file)):image.startsWith('/api/shop-images/')
    ?await dataUrl(await api('catalogue-image?'+new URLSearchParams({id:image.split('/').at(-1)}))):image?'/'+image:'';
   if(src){photo.src=src;photo.hidden=false;}
   add(preview,'h3',name.value.trim()||'Product preview');
   add(preview,'p',mode.value==='quote'?'Request a quote':money.format(Number(price.value)));
   add(preview,'p',description.value.trim());
  }
  if(row?.draft||(row?.published&&row.state!=='published')){
   add(controls,'button',row.state==='published'?'Publish draft':'Publish',{type:'button'}).onclick=()=>{
    if(!window.confirm('Publish the saved version to the online shop and checkout?'))return;
    run(async()=>{
     await api('catalogue',{action:'publish',data:{id:row.id,revision:row.revision}});
     await reload();open(rows.find(p=>p.id===row.id));feedback.textContent='Product is published.';
    });
   };
  }
  for(const [action,label,enabled] of [['disable','Disable',row?.state==='published'],['archive','Archive',row&&row.state!=='archived']]){
   if(!enabled)continue;
   add(controls,'button',label,{type:'button'}).onclick=()=>{
    if(!window.confirm(label+' this listing and remove it from new purchases? Existing orders will retain their details.'))return;
    run(async()=>{
     await api('catalogue',{action,data:{id:row.id,revision:row.revision}});
     await reload();open(rows.find(p=>p.id===row.id));feedback.textContent=label==='Archive'?'Product archived.':'Product disabled.';
    });
   };
  }
  add(controls,'button','Close editor',{type:'button'}).onclick=()=>{editor.replaceChildren();create.focus();};
  form.onsubmit=event=>{
   event.preventDefault();
   run(async()=>{
    save.disabled=true;
    try{
     const code=row?.slug||slug(name.value);
     if(!code)throw Error('Enter a name using at least one letter or number.');
     const file=upload.files[0];
     if(file&&file!==uploadedFile){
      image=(await api('catalogue-image',await resize(file))).path;uploadedFile=file;
     }
     const product={name:name.value.trim(),slug:code,category:category.value.trim(),description:description.value.trim(),image,
      price_cents:Math.round(Number(price.value)*100),physical:delivery.value==='physical',sale_mode:mode.value,
      variant_of:Number(variant.value)||null};
     const response=await api('catalogue',{action:row?'save':'create',
      data:row?{id:row.id,revision:row.revision,product}:{key,product}});
     await reload();open(rows.find(p=>p.id===response.id));feedback.textContent='Draft saved.';
    }finally{save.disabled=false;}
   });
  };
  heading.focus();
 }
 create.onclick=()=>{if(!busy)open();};
 search.oninput=filter.onchange=renderList;
 await run(reload);
}
