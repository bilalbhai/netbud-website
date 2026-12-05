import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const root=path.resolve(process.env.NETBUD_ADMIN_BUILD);
const mime={'.js':'application/javascript','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 const file=path.resolve(root,'.'+pathname+(pathname.endsWith('/')?'index.html':''));
 if(!file.startsWith(root+path.sep))return res.writeHead(404).end();
 try{
  const body=await readFile(file);
  res.setHeader('Content-Type',mime[path.extname(file)]||'text/html');res.end(body);
 }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({channel:'chrome',headless:true});
const draft={name:'Synthetic premium service',slug:'synthetic-premium-service',category:'Synthetic category',description:'A real listing layout with fictional content.',price_cents:5600,physical:false,sale_mode:'fixed',image:'images/demo-care.webp',variant_of:null};
const assetPath='/api/shop-images/10000000-0000-4000-8000-000000000001';
const testImage=await readFile(path.join(root,draft.image));
const main={...draft,id:1001,display:draft};
const option={...main,id:1002,name:'Synthetic larger option',slug:'synthetic-larger-option',variant_of:1001,price_cents:8100};
option.display={...draft,name:option.name,slug:option.slug,variant_of:1001,price_cents:8100};
const quoteOrder={id:'a0000000-0000-4000-8000-000000000012',reference:'620221412',name:'Example Buyer',status:'received',total:0,received:0,
 date:'2026-12-01T11:00:00Z',delivery:'none',customer:{name:'Example Buyer',email:'client@example.test'},
 items:[{id:'a0000000-0000-4000-8000-000000000013',name:'Website design',qty:1,quantity:1,quote:'awaiting_quote'},
  {id:'a0000000-0000-4000-8000-000000000014',name:'Website content',qty:2,quantity:2,quote:'awaiting_quote'}]};
try{
 for(const width of [375,768,1440]){
  const context=await browser.newContext({viewport:{width,height:950},reducedMotion:'reduce'});
  let ownerRows=[],published=false;
  let discountRules=[];
  let manualDrafts=[];
  let proposals=[];
  let customerDecision=null;
  let fulfilmentView=false,proofView=false;
  let followups=[];
  const pickup=width!==768;
  const delivery={id:'a0000000-0000-4000-8000-000000000018',status:pickup?'ready':'shipped',carrier:pickup?'pickup':'Australia Post',tracking:pickup?null:'SYNTH001'};
  const contact={id:'a0000000-0000-4000-8000-000000000016',version:'a'.repeat(32),first_name:'Example',last_name:'Buyer',email:'client@example.test',phone:'+61491570156',business:null};
  const enquiry={id:'a0000000-0000-4000-8000-000000000017',date:quoteOrder.date,status:'new',type:'Web design',source:'https://example.test/contact',
   fields:{name:'Buyer enquiry',email:'client@example.test',phone:'0491570156',message:'Request for a synthetic website quote.'}};
  const website={order_id:quoteOrder.id,reference:quoteOrder.reference,customer:quoteOrder.name,items:'Website design',stage:null,revision:0};
  const artwork={order_id:quoteOrder.id,reference:quoteOrder.reference,customer:quoteOrder.name,product:'NFC card',artwork_status:'review',latest_proof:2,
   item_id:'a0000000-0000-4000-8000-000000000022'};
  const archivedStaff={user_id:'a0000000-0000-4000-8000-000000000023',display_name:'Example archived staff',email:'archived@example.test',
   role:'support',active:false,removed_at:quoteOrder.date};
  let settings={revision:0,shipping_cents:1495,free_shipping_cents:9900,shipping_enabled:true,pickup_enabled:true,
   pickup_label:null,contact_email:null,contact_phone:null,whatsapp:null,hours:null,socials:{}};
  const errors=[];
  await context.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.origin!==origin)return route.abort();
   if(url.pathname==='/admin/staff-auth.js')return route.fulfill({contentType:'application/javascript',body:'window.NetBudStaff={accessToken:async()=>null,token:()=>null,bind:(ready)=>ready(),logout:async()=>{}};'});
   if(url.pathname==='/api/admin/session')return route.fulfill({json:{role:'owner',email:'owner@example.test'}});
   if(url.pathname==='/api/admin/staff')return route.fulfill({json:[]});
   if(url.pathname==='/api/admin/staff-management')return route.fulfill({json:{rows:[archivedStaff]}});
   if(url.pathname==='/api/admin/staff-sign-in'){
    if(route.request().method()==='GET')return route.fulfill({json:{eligible:true}});
    assert.deepEqual(route.request().postDataJSON(),{id:archivedStaff.user_id,confirm:'DELETE SIGN-IN'});
    return route.fulfill({json:{removed:true}});
   }
   if(url.pathname==='/api/admin/reporting'&&url.searchParams.get('view')==='projects')
    return route.fulfill({json:{total:2,stages:{design:1,client_review:1}}});
   if(url.pathname==='/api/admin/reporting'&&url.searchParams.get('view')==='analytics'){
    const from=url.searchParams.get('from');
    const data={sales:{orders:2,completed:1,booked_cents:14200,average_cents:7100,outstanding_cents:2000},
     payments:{received_cents:12200,refund_cents:500},customers:{buyers:2,repeat_buyers:1,new_accounts:1},
     days:[{day:from,orders:2,booked_cents:14200,received_cents:12200,refund_cents:500}],products:[{name:draft.name,units:2,orders:1,booked_cents:11200}],
     previews:{paid:2,website_quotes_started:1,website_quotes_accepted:1,website_payments_recorded:0}};
    return route.fulfill({json:data});
   }
   if(url.pathname==='/api/admin/reporting')return route.fulfill({json:{counts:{review:1,artwork:1,feedback:1},rows:[
    {record_id:quoteOrder.id,section:'orders',reason:'review',reference:quoteOrder.reference,changed_at:quoteOrder.date},
    {record_id:quoteOrder.id,section:'artwork',reason:'artwork',reference:quoteOrder.reference,changed_at:quoteOrder.date},
    {record_id:quoteOrder.id,section:'projects',reason:'feedback',reference:quoteOrder.reference,changed_at:quoteOrder.date}
   ]}});
   if(url.pathname==='/api/admin/overview')return route.fulfill({json:{new_orders:1}});
   if(url.pathname==='/api/admin/orders')return route.fulfill({json:{rows:process.env.NETBUD_VERIFY_QUOTES==='true'||fulfilmentView?[quoteOrder]:[]}});
   if(url.pathname==='/api/admin/order')return route.fulfill({json:fulfilmentView?
    {...quoteOrder,status:'accepted',delivery:pickup?'pickup':'shipping',items:[],shipments:[delivery]}:proofView?
    {...quoteOrder,status:'accepted',items:[
     {id:quoteOrder.items[0].id,name:'Different physical item',quantity:1,physical:true,production:'pending',artwork:'review'},
     {id:artwork.item_id,name:'NFC card',quantity:1,physical:true,production:'pending',artwork:'review'}],
     manual_proofs:[
      {id:'other-proof',item_id:quoteOrder.items[0].id,version:1},
      {id:'old-proof',item_id:artwork.item_id,version:1},
      {id:'latest-proof',item_id:artwork.item_id,version:2}]}:quoteOrder});
   if(url.pathname==='/api/admin/pickup-queue'){
    const status=url.searchParams.get('status');
    assert.equal(url.searchParams.get('page'),'1');
    const rows=status==='past'?[]:[{order_id:quoteOrder.id,delivery_id:delivery.id,reference:quoteOrder.reference,
     customer:quoteOrder.name,status:'awaiting',appointment_at:null}];
    return route.fulfill({json:{rows,has_more:false}});
   }
   if(url.pathname==='/api/admin/fulfilment-followup'){
    if(route.request().method()==='GET')return route.fulfill({json:followups});
    const {action,data}=route.request().postDataJSON();
    assert.equal(action,pickup?'pickup_schedule':'delivery_confirmation');
    assert.equal(data.delivery_id,delivery.id);
    followups=[{...data,kind:action}];
    return route.fulfill({json:{id:data.id,replayed:false}});
   }
   if(url.pathname==='/api/admin/global-search'){
    assert.equal(url.search,'');assert.equal(route.request().postDataJSON().query,'buyer');
    return route.fulfill({json:[
     {kind:'customer',id:contact.id,title:'Example Buyer',name:'Example Buyer',email:contact.email,phone:contact.phone},
     {kind:'enquiry',id:enquiry.id,title:enquiry.fields.name,state:enquiry.status}
    ]});
   }
   if(url.pathname==='/api/admin/customers'||url.pathname==='/api/admin/enquiries'||url.pathname==='/api/admin/communications')return route.fulfill({json:{rows:[]}});
   if(url.pathname==='/api/admin/enquiry')return route.fulfill({json:enquiry});
   if(url.pathname==='/api/admin/customer-contact'){
    if(route.request().method()==='POST'){
     const input=route.request().postDataJSON();
     assert.equal(input.version,'a'.repeat(32));assert.equal('email' in input,false);
     Object.assign(contact,input);
    }
    return route.fulfill({json:contact});
   }
   if(url.pathname==='/api/admin/workspace'){
    if(route.request().method()==='GET'){
     if(url.searchParams.has('focus_order'))assert.equal(url.searchParams.get('focus_order'),quoteOrder.id);
     return route.fulfill({json:url.searchParams.get('kind')==='projects'?[website]:[artwork]});
    }
    const {action,data}=route.request().postDataJSON();
    if(action==='save_project'){
     assert.equal(data.stage,'client_review');
     assert.deepEqual(data.checklist,['brief']);
     Object.assign(website,data,{revision:1});
     return route.fulfill({json:{revision:1,queued:true}});
    }
    assert.equal(action,'request_artwork');assert.equal(data.item_id,artwork.item_id);
    return route.fulfill({json:{queued:true}});
   }
   if(url.pathname==='/api/admin/quote-proposals'){
    if(route.request().method()==='GET')return route.fulfill({json:proposals});
    const {action,data}=route.request().postDataJSON();
    if(action==='save'){
     assert.equal(data.contents.items.length,2);
     proposals=[{...data,version:1,revision:1,status:'draft',published_total_cents:null}];
    }else{
     assert.equal(action,'publish');
     proposals[0]={...proposals[0],status:'sent',published_total_cents:24000,expires_at:'2099-12-04T00:00:00Z'};
    }
    return route.fulfill({json:proposals[0]});
   }
   if(url.pathname==='/api/customer/config')return route.fulfill({json:{orderingEnabled:true,paymentsEnabled:false}});
   if(url.pathname==='/api/customer/session')return route.fulfill({json:{email:'client@example.test',profile:{first_name:'Example',last_name:'Buyer',phone:'0491570156',complete:true}}});
   if(url.pathname==='/api/customer/project-list')return route.fulfill({json:website.stage?[website]:[]});
   if(url.pathname==='/api/customer/project-feedback'){
    const data=route.request().postDataJSON();assert.equal(data.id,website.order_id);
    website.feedback=[{feedback:data.message,created_at:quoteOrder.date}];
    return route.fulfill({json:{recorded:true}});
   }
   if(url.pathname==='/api/customer/orders'){
    const records=proposals.map(p=>({id:p.id,version:p.version,scope:p.contents.scope,terms:p.contents.terms,
     expires_at:p.expires_at,proposal:true,total_cents:p.published_total_cents,status:customerDecision||p.status,
     accepted:customerDecision==='accepted',items:[{name:quoteOrder.items[0].name,quantity:1,amount_cents:10000,credit_cents:0},
      {name:quoteOrder.items[1].name,quantity:2,amount_cents:14000,credit_cents:0}]}));
    return route.fulfill({json:{orders:[{...quoteOrder,created_at:quoteOrder.date,total_cents:0,quotes:records}]}});
   }
   if(['/api/customer/accept-quote','/api/customer/reject-quote'].includes(url.pathname)){
    assert.equal(route.request().postDataJSON().version_id,proposals[0].id);
    customerDecision=url.pathname.endsWith('reject-quote')?'rejected':'accepted';
    return route.fulfill({json:{status:customerDecision,accepted:customerDecision==='accepted'}});
   }
   if(url.pathname==='/api/admin/business-settings'){
    if(route.request().method()==='POST'){
     const input=route.request().postDataJSON();
     assert.equal(input.shipping_cents,1295);assert.equal(input.free_shipping_cents,7500);
     settings={...input,revision:settings.revision+1};
    }
    return route.fulfill({json:settings});
   }
   if(url.pathname==='/api/admin/discounts'){
    if(route.request().method()==='POST'){
     const input=route.request().postDataJSON();
     assert.equal(input.code,'TEST10');assert.equal(input.kind,'amount');assert.equal(input.value,1000);
     discountRules=[{...input,id:crypto.randomUUID(),revision:1,use_count:0}];
     return route.fulfill({json:discountRules[0]});
    }
    return route.fulfill({json:discountRules});
   }
   if(url.pathname==='/api/admin/manual-orders'){
    if(route.request().method()==='GET')return route.fulfill({json:manualDrafts});
    const {action,data}=route.request().postDataJSON();
    if(action==='save'){
     assert.deepEqual(data.payload.items,[{product_id:1001,quantity:2}]);
     assert.equal(data.payload.delivery,'none');
     manualDrafts=[{...data,revision:1,updated_at:new Date().toISOString(),customer_name:data.payload.customer.name}];
     return route.fulfill({json:{id:data.id,revision:1}});
    }
    if(action==='estimate')return route.fulfill({json:{items:[{name:draft.name,quantity:2,amount_cents:11200}],shipping_cents:0,total_cents:11200}});
    assert.equal(action,'create');assert.equal(data.total_cents,11200);
    manualDrafts=[];
    return route.fulfill({json:{order_id:crypto.randomUUID(),reference:'620221412',total_cents:11200}});
   }
   if(url.pathname==='/api/shop-settings')return route.fulfill({json:settings});
   if(url.pathname==='/api/admin/catalogue-image'){
    if(route.request().method()==='GET')return route.fulfill({contentType:'image/webp',body:testImage});
    assert.equal(route.request().headers()['content-type'],'image/webp');
    return route.fulfill({json:{path:assetPath}});
   }
   if(url.pathname==='/api/admin/catalogue'){
    if(route.request().method()==='GET')return route.fulfill({json:ownerRows});
    const {action,data}=route.request().postDataJSON();
    if(action==='create'){
     assert.equal(data.product.description,draft.description);
     assert.equal(data.product.image,assetPath);
     ownerRows=[{...data.product,id:1001,state:'draft',revision:1,draft:data.product}];
     return route.fulfill({json:{id:1001,revision:1,state:'draft'}});
    }
    assert.equal(action,'publish');assert.equal(data.revision,1);
    ownerRows=[{...ownerRows[0],draft:null,published:ownerRows[0].draft,state:'published',revision:2}];
    published=true;return route.fulfill({json:{id:1001,revision:2,state:'published'}});
   }
   if(url.pathname==='/api/shop-catalogue')return route.fulfill({json:published?[{id:5,available:false},main,option]:[]});
   if(url.pathname==='/api/ordering/catalogue')return route.fulfill({json:[main,option]});
   if(url.pathname==='/api/ordering/estimate'){
    const {items,delivery,discount_code}=route.request().postDataJSON();
    assert.equal(delivery,'none');assert.deepEqual(items,[{product_id:1002,quantity:1}]);
    if(discount_code&&discount_code!=='TEST10')return route.fulfill({status:409,json:{error:'discount_unavailable'}});
    if(discount_code)return route.fulfill({json:{items:[{name:option.name,quantity:1,amount_cents:8100,quote_required:false}],shipping_cents:0,subtotal_cents:8100,discount_cents:1000,discount_code,total_cents:7100}});
    return route.fulfill({json:{items:[{name:option.name,quantity:1,amount_cents:8100,quote_required:false}],shipping_cents:0,total_cents:8100}});
   }
   if(url.pathname==='/api/config')return route.fulfill({json:{}});
   if(url.pathname.startsWith('/api/'))return route.fulfill({status:401,json:{error:'authentication_required'}});
   return route.continue();
  });
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+'/admin/#catalogue');
  await page.getByRole('button',{name:'Add product or service'}).click();
  await page.getByLabel('Name',{exact:true}).fill(draft.name);
  await page.getByLabel('Category',{exact:true}).fill(draft.category);
  await page.getByLabel('Price in AUD').fill('56.00');
  await page.getByLabel('Description',{exact:true}).fill(draft.description);
  await page.getByLabel('Product image',{exact:true}).setInputFiles({name:'catalogue-test.webp',mimeType:'image/webp',buffer:testImage});
  await page.getByRole('button',{name:'Preview',exact:true}).click();
  await page.getByRole('heading',{name:draft.name,level:3}).waitFor();
  await page.getByRole('button',{name:'Save draft',exact:true}).click();
  await page.getByText('Draft saved.',{exact:true}).waitFor();
  assert.equal(published,false);
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Publish',exact:true}).click();
  await page.getByText('Product is published.',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  if(process.env.NETBUD_VERIFY_BUSINESS==='true'){
   if(width<821)await page.locator('#owner-menu').click();
   await page.getByRole('button',{name:'Business Settings',exact:true}).click();
   await page.getByLabel('Shipping charge (AUD)',{exact:true}).fill('12.95');
   await page.getByLabel('Free shipping from (AUD)',{exact:true}).fill('75');
   await page.getByLabel('Business hours',{exact:true}).fill('Saturday by appointment');
   page.once('dialog',dialog=>dialog.accept());
   await page.getByRole('button',{name:'Save business settings',exact:true}).click();
   await page.getByText('Business settings saved.',{exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   if(process.env.NETBUD_VERIFY_DISCOUNTS==='true'){
    await page.getByText('Discount codes',{exact:true}).click();
    await page.getByRole('button',{name:'New discount code',exact:true}).click();
    await page.getByLabel('Code',{exact:true}).fill('TEST10');
    await page.getByLabel('Amount or percentage',{exact:true}).fill('10');
    await page.getByLabel('Active',{exact:true}).check();
    await page.getByRole('button',{name:'Save discount',exact:true}).click();
    await page.getByText('Discount saved.',{exact:true}).waitFor();
   }
  }
  if(process.env.NETBUD_VERIFY_MANUAL==='true'){
   if(width<821)await page.locator('#owner-menu').click();
   await page.getByRole('button',{name:'Manual Orders',exact:true}).click();
   await page.getByRole('button',{name:'New manual order',exact:true}).click();
   await page.getByLabel('Full name',{exact:true}).fill('Example Buyer');
   await page.getByLabel('Email address',{exact:true}).fill('buyer@example.test');
   await page.getByLabel('Phone number',{exact:true}).fill('0491570156');
   await page.getByLabel('Product or service',{exact:true}).selectOption('1001');
   await page.getByLabel('Quantity',{exact:true}).fill('2');
   await page.getByRole('button',{name:'Check total',exact:true}).click();
   await page.getByText('Total $112.00',{exact:true}).waitFor();
   page.once('dialog',dialog=>dialog.accept());
   await page.getByRole('button',{name:'Create order and notify customer',exact:true}).click();
   await page.getByRole('heading',{name:'Order #620221412',exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  }
  if(process.env.NETBUD_VERIFY_REPORTING==='true'){
   if(width<821)await page.locator('#owner-menu').click();
   await page.getByRole('button',{name:'Analytics & Reports',exact:true}).click();
   await page.getByRole('heading',{name:'Homepage Preview conversion',exact:true}).waitFor();
   await page.getByRole('heading',{name:'Website projects',exact:true}).waitFor();
   assert.match(await page.locator('.reporting-panel').filter({hasText:'Website projects ordered'}).innerText(),/Website projects ordered\s+2/);
   await page.locator('#table').getByLabel('From',{exact:true}).fill('2026-12-01');
   await page.locator('#table').getByLabel('To',{exact:true}).fill('2026-12-04');
   await page.getByRole('button',{name:'Apply dates',exact:true}).click();
   await page.getByText('Report updated.',{exact:true}).waitFor();
   await page.getByLabel('Measure',{exact:true}).selectOption('received_cents');
   assert.match(await page.locator('[role=region] .reporting-series').innerText(),/122\.00/);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   if(width<821)await page.locator('#owner-menu').click();
   await page.locator('#overview-tab').click();
   await page.getByRole('heading',{name:'Orders awaiting acceptance · 1',exact:true}).waitFor();
  }
  if(process.env.NETBUD_VERIFY_QUOTES==='true'){
   await page.goto(origin+'/admin/?quote-test#orders');
   await page.getByRole('button',{name:'Open '+quoteOrder.reference,exact:true}).click();
   await page.locator('#detail summary').getByText('Quotations',{exact:true}).click({timeout:5000}).catch(async error=>{
    throw Error((await page.locator('#feedback').innerText())+' · '+errors.join(', '),{cause:error});
   });
   await page.getByRole('button',{name:'New quotation',exact:true}).click();
   await page.getByLabel('Scope of work',{exact:true}).fill('Prepare website copy and design.');
   await page.getByLabel('Terms',{exact:true}).fill('One round of edits is included.');
   await page.getByLabel('Price per unit (AUD)',{exact:true}).nth(0).fill('100');
   await page.getByLabel('Price per unit (AUD)',{exact:true}).nth(1).fill('75');
   await page.getByLabel('Line discount (AUD)',{exact:true}).nth(1).fill('10');
   await page.getByRole('button',{name:'Preview quotation',exact:true}).click();
   await page.getByText('Subtotal before any eligible homepage preview credit: $240.00',{exact:true}).waitFor();
   await page.getByRole('button',{name:'Save quotation draft',exact:true}).click();
   await page.getByText('Quotation draft saved.',{exact:true}).waitFor();
   page.once('dialog',dialog=>dialog.accept());
   await page.getByRole('button',{name:'Send saved quotation',exact:true}).click();
   await page.getByText('Quotation published. Customer notification queued.',{exact:true}).waitFor();
   await page.getByRole('button',{name:'Email about this quotation',exact:true}).click();
   assert.equal(await page.locator('#order-email-composer input').inputValue(),'NetBud · Quotation '+quoteOrder.reference+' v1');
   assert.equal(await page.locator('#order-email-composer input').evaluate(input=>input===document.activeElement),true);
   await page.goto(origin+'/account/#payments');
   await page.getByRole('heading',{name:'Quotation 1 · $240.00',exact:true}).waitFor();
   await page.getByText('Terms',{exact:true}).click();
   await page.getByText('One round of edits is included.',{exact:true}).waitFor();
   page.once('dialog',dialog=>dialog.accept());
   await page.getByRole('button',{name:width===375?'Decline quotation':'Accept this quote',exact:true}).click();
   await page.locator('.quote-card').getByText(width===375?'Declined':'Accepted',{exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  }
  if(process.env.NETBUD_VERIFY_SEARCH==='true'){
   await page.goto(origin+'/admin/?search-test#orders');
   const search=page.locator('#global-search');
   await search.getByText('Search across NetBud',{exact:true}).click();
   await search.getByRole('searchbox',{name:'Search NetBud',exact:true}).fill('buyer');
   await search.getByRole('button',{name:'Search',exact:true}).click();
   await search.getByRole('button',{name:'Open Example Buyer',exact:true}).click();
   assert.equal(await page.getByRole('link',{name:'Open an email draft',exact:true}).getAttribute('href'),
    'mailto:client@example.test?subject='+encodeURIComponent('NetBud · Your account'));
   await page.locator('#customer-detail').getByText('Edit customer contact details',{exact:true}).click();
   await page.getByLabel('First name',{exact:true}).fill('Updated');
   await page.getByRole('button',{name:'Save contact details',exact:true}).click();
   await page.getByRole('heading',{name:'Updated Buyer',exact:true}).waitFor();
   await search.getByText('Search across NetBud',{exact:true}).click();
   await search.getByRole('button',{name:'Open Buyer enquiry',exact:true}).click();
   await page.getByText(enquiry.fields.message,{exact:true}).waitFor();
   await page.getByRole('button',{name:'Update status',exact:true}).click();
   assert.equal(await page.locator('#action').inputValue(),'enquiry_status');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  }
  if(process.env.NETBUD_VERIFY_FULFILMENT==='true'){
   fulfilmentView=true;
   if(pickup){
    await page.goto(origin+'/admin/?fulfilment-test#pickups');
    const filter=page.getByRole('combobox',{name:'Appointment status',exact:true});
    await filter.selectOption('past');
    await page.getByText('No ready pickups match this filter.',{exact:true}).waitFor();
    await filter.selectOption('awaiting');
    await page.getByRole('button',{name:'Open pickup scheduling for '+quoteOrder.reference,exact:true}).click();
    assert.equal(await page.getByRole('combobox',{name:'Pickup record',exact:true}).inputValue(),delivery.id);
   }else{
    await page.goto(origin+'/admin/?fulfilment-test#orders');
    await page.getByRole('button',{name:'Open '+quoteOrder.reference,exact:true}).click();
    await page.locator('#detail summary').getByText('Delivery confirmation',{exact:true}).click();
   }
   await page.getByLabel(pickup?'Appointment (device time)':'Actual delivery (device time)',{exact:true}).fill('2026-12-04T15:00');
   await page.getByLabel(pickup?'Private pickup instructions for the customer':'Private evidence or confirmation reference',{exact:true}).fill('Synthetic reference checked.');
   page.once('dialog',dialog=>dialog.accept());
   await page.getByRole('button',{name:pickup?'Save pickup and notify customer':'Record delivery and notify customer',exact:true}).click();
   await page.getByText('Update recorded. Customer notification queued.',{exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  }
  if(process.env.NETBUD_VERIFY_PROJECTS==='true'){
   await page.goto(origin+'/admin/?project-test#overview');
   await page.getByRole('button',{name:'Open artwork job',exact:true}).click();
   await page.getByRole('button',{name:'Request artwork by email',exact:true}).waitFor();
   if(width<821)await page.locator('#owner-menu').click();
   await page.locator('#overview-tab').click();
   await page.getByRole('button',{name:'Review project feedback',exact:true}).click();
   await page.getByRole('combobox',{name:'Project stage',exact:true}).selectOption('client_review');
   await page.getByLabel('Brief agreed',{exact:true}).check();
   await page.getByLabel('Private HTTPS preview link',{exact:true}).fill('https://preview.example.test/private-layout');
   await page.getByLabel('Customer progress update (optional)',{exact:true}).fill('Synthetic progress.');
   await page.getByLabel('Email this project update to the customer',{exact:true}).check();
   page.once('dialog',dialog=>dialog.accept());
   await page.getByRole('button',{name:'Save project',exact:true}).click();
   await page.getByText('Project saved. Update queued.',{exact:true}).waitFor();
   await page.getByRole('button',{name:'Email project customer',exact:true}).click();
   await page.locator('#order-email-composer input:focus').waitFor();
   assert.equal(await page.locator('#order-email-composer input').inputValue(),'NetBud · Project '+website.reference);
   if(width<821)await page.locator('#owner-menu').click();
   await page.locator('#artwork-tab').click();
   await page.getByText(artwork.reference+' · '+artwork.product+' · '+artwork.customer,{exact:true}).click();
   page.once('dialog',dialog=>dialog.accept());
   await page.getByRole('button',{name:'Request artwork by email',exact:true}).click();
   await page.getByText('Artwork request queued.',{exact:true}).waitFor();
   proofView=true;
   await page.getByRole('button',{name:'Record customer approval',exact:true}).click();
   await page.locator('#f-proof_id').waitFor();
   assert.equal(await page.locator('#f-item_id').inputValue(),artwork.item_id);
   assert.deepEqual(await page.locator('#f-proof_id option').evaluateAll(options=>options.map(option=>option.value)),['','latest-proof']);
   await page.locator('#f-item_id').selectOption(quoteOrder.items[0].id);
   assert.deepEqual(await page.locator('#f-proof_id option').evaluateAll(options=>options.map(option=>option.value)),['','other-proof']);
   await page.locator('#action').selectOption('proof_prepare');
   const bytes=Buffer.from('Synthetic proof contents');
   await page.getByLabel('Choose the reviewed proof file').setInputFiles({name:'proof.jpg',mimeType:'image/jpeg',buffer:bytes});
   await page.getByText('File fingerprint added.',{exact:true}).waitFor();
   assert.equal(await page.locator('[data-proof=sha256]').inputValue(),createHash('sha256').update(bytes).digest('hex'));
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   await page.goto(origin+'/account/#projects');
   await page.getByRole('link',{name:'Open your website preview ↗',exact:true}).waitFor();
   await page.getByText('Share project feedback',{exact:true}).click();
   await page.getByLabel('Your feedback',{exact:true}).fill('Synthetic project feedback.');
   await page.getByRole('button',{name:'Save feedback',exact:true}).click();
   await page.getByText(/Synthetic project feedback\.$/).waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  }
  if(process.env.NETBUD_VERIFY_ARCHIVED_STAFF==='true'){
   await page.goto(origin+'/admin/?archive-test#staff');
   await page.getByText('Example archived staff · Customer Support · Removed',{exact:true}).click();
   await page.getByText('Archived staff sign-in',{exact:true}).click();
   const remove=page.getByRole('button',{name:'Permanently delete staff sign-in',exact:true});
   page.once('dialog',dialog=>dialog.dismiss());await remove.click();
   assert.equal(await page.getByText('The staff sign-in has been removed.',{exact:true}).count(),0);
   page.once('dialog',dialog=>dialog.accept());await remove.click();
   await page.getByText('The staff sign-in has been removed.',{exact:true}).waitFor();
  }
  await page.goto(origin+'/shop/');
  if(process.env.NETBUD_VERIFY_BUSINESS==='true')await page.locator('.site-footer').getByText('Saturday by appointment',{exact:true}).waitFor();
  const card=page.locator('[data-product-id="1001"]');
  await card.getByRole('link',{name:'Choose options'}).click();
  await page.getByRole('heading',{name:draft.name,exact:true}).waitFor();
  assert.equal(await page.locator('[data-product-id="1002"]').count(),0);
  await page.getByLabel('Product option',{exact:true}).selectOption('/product/?id=1002');
  await page.getByRole('heading',{name:option.name,exact:true}).waitFor();
  await page.getByRole('link',{name:'Add to Cart',exact:true}).click();
  await page.getByText(option.name,{exact:true}).waitFor();
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('netbud-quote-basket-v1'))),[{id:1002,quantity:1}]);
  if(process.env.NETBUD_VERIFY_DISCOUNTS==='true'){
   await page.getByText('Have a discount code?',{exact:true}).click();
   await page.getByLabel('Discount code',{exact:true}).fill('UNKNOWN');
   await page.getByRole('button',{name:'Apply code',exact:true}).click();
   await page.getByText('This discount does not apply to the current basket.',{exact:true}).waitFor();
   await page.getByLabel('Discount code',{exact:true}).fill('test10');
   await page.getByRole('button',{name:'Apply code',exact:true}).click();
   await page.getByText('Discount (TEST10)',{exact:true}).waitFor();
   assert.match(await page.locator('.total-row.grand').innerText(),/71\.00/);
   await page.getByRole('button',{name:'Remove code',exact:true}).click();
   await page.getByText('Discount removed.',{exact:true}).waitFor();
  }
  assert.equal(await page.locator('#delivery-section').isVisible(),false);
  await page.evaluate(()=>localStorage.setItem('netbud-quote-basket-v1',JSON.stringify([{id:1002,quantity:1},{id:5,quantity:1}])));
  await page.reload();
  await page.getByText(option.name,{exact:true}).waitFor();
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('netbud-quote-basket-v1'))),[{id:1002,quantity:1}]);
  assert.deepEqual(errors,[]);
  await context.close();
  console.log('Verified catalogue and basket at '+width+' px.');
 }
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
