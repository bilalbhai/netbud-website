import http from 'node:http';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const root=path.resolve(process.env.NETBUD_ADMIN_BUILD);
const server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const name=pathname.endsWith('/')?pathname+'index.html':pathname;
  const file=path.resolve(root,'.'+name);
  if(!file.startsWith(root+path.sep))return res.writeHead(404).end();
  try{res.setHeader('Content-Type',name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':name.endsWith('.svg')?'image/svg+xml':'text/html');res.end(await fs.readFile(file));}catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({channel:'chrome',headless:true});
const owner={role:'owner',email:'owner@example.test'};
const order={id:'10000000-0000-4000-8000-000000000001',reference:'620221401',name:'Example Customer',products:'Custom NFC Business Card',date:new Date(Date.now()-25*3600000).toISOString(),total:5599,received:0,outstanding:5599,payment:'pending',status:'received'};
const label=process.env.NETBUD_ADMIN_LABEL;
const account={id:'90000000-0000-4000-8000-000000000009',name:'New account',email:'new@example.test',orders:0};
const output=path.resolve(process.env.NETBUD_SCREENSHOT_DIR||'docs/ordering/screenshots/owner-dashboard');await fs.mkdir(output,{recursive:true});
try{
 for(const width of [375,768,1440]){
  const context=await browser.newContext({viewport:{width,height:970}});
  let role='owner', sends=0;const errors=[],customRoles=[],invitations=[];
  const template={published:null,versions:[],tests:[],sample:{subject:'NetBud Order #620221401',text:'We will review your order within the next 24 hours.',order_number:'#620221401'}};
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());if(url.origin!==origin)return route.abort();
    if(url.pathname==='/admin/staff-auth.js')return route.fulfill({contentType:'application/javascript',body:'window.NetBudStaff={accessToken:async()=>null,token:()=>null,bind:()=>{},logout:async()=>{}};'});
    if(!url.pathname.startsWith('/api/'))return route.continue();
    if(url.pathname==='/api/admin/staff-management'){
      assert.equal(role,'owner');
      if(url.searchParams.has('id'))return route.fulfill({json:{rows:[{action:'order_accepted',created_at:order.date}]}});
      if(route.request().method()==='POST'){
        assert.equal(route.request().postDataJSON().action,'revoke');
        return route.fulfill({json:{changed:true}});
      }
      return route.fulfill({json:{rows:[{user_id:'90000000-0000-4000-8000-000000000003',display_name:'Example staff',email:'staff@example.test',role:'support',active:true}]}});
    }
    if(url.pathname==='/api/admin/staff-permissions'){
      assert.equal(role,'owner');
      if(route.request().method()==='GET')return route.fulfill({json:url.searchParams.has('id')
        ?{role_id:null,capabilities:null,available:['orders','note']}:{roles:customRoles}});
      const {action,data}=route.request().postDataJSON();
      if(action==='role_save'){
        const id=crypto.randomUUID();customRoles.push({...data,id});return route.fulfill({json:{id}});
      }
      assert.equal(action,'member_save');assert.deepEqual(data.capabilities,['orders']);
      return route.fulfill({json:{...data}});
    }
    if(url.pathname==='/api/admin/staff-invitations'){
      assert.equal(role,'owner');
      if(route.request().method()==='GET')return route.fulfill({json:{invitations}});
      const {action,data}=route.request().postDataJSON();assert.equal(action,'create');
      const id=crypto.randomUUID(),expires_at=new Date(Date.now()+3600000).toISOString();
      invitations.push({...data,id,expires_at,display_name:data.name});
      return route.fulfill({json:{id,expires_at,link:origin+'/admin/#invite='+'a'.repeat(64)}});
    }
    if(url.pathname==='/api/admin/mail-templates'){
      assert.equal(role,'owner');
      if(route.request().method()==='GET')return route.fulfill({json:template});
      const request=route.request().postDataJSON();
      if(request.action==='draft'){
        const id='90000000-0000-4000-8000-000000000001';
        template.versions.unshift({...request.data,id,created_at:order.date});
        return route.fulfill({json:{id}});
      }
      if(request.action==='publish'){
        template.published=request.data.version;return route.fulfill({json:{published:template.published}});
      }
      throw Error('Unexpected email template operation');
    }
    if(url.pathname==='/api/admin/communications'&&route.request().method()==='POST'){
      const request=route.request().postDataJSON();
      assert.equal(role,'owner');
      assert.equal(request.action,'send');
      if(request.data.customer_id===account.id){
        assert.equal(request.data.order_id,undefined);
        assert.equal(request.data.expected_recipient,account.email);
        assert.equal(request.data.body,'Welcome, synthetic customer.');
        return route.fulfill({status:202,json:{id:account.id}});
      }
      assert.equal(request.data.order_id,order.id);
      assert.equal(request.data.expected_recipient,'customer@example.test');
      assert.equal(request.data.body,'Synthetic order note.');
      assert.ok(route.request().headers()['idempotency-key']);
      sends++;
      return route.fulfill({status:202,json:{id:order.id}});
    }
    assert.equal(route.request().method(),'GET');
    if(url.pathname==='/api/admin/communications'&&url.searchParams.get('scope')==='customer'){
      assert.equal(role,'owner');
      if(url.searchParams.get('customer_id')===account.id)return route.fulfill({json:{rows:[],verified_recipient:account.email}});
      assert.equal(url.searchParams.get('customer_id'),'90000000-0000-4000-8000-000000000005');
      return route.fulfill({json:{rows:[{...order,created_at:order.date}]}});
    }
    if(url.pathname==='/api/admin/business-export'){
      assert.equal(role,'owner');assert.equal(url.searchParams.get('kind'),'orders');
      assert.equal(url.searchParams.get('from'),'2026-12-01');
      return route.fulfill({contentType:'text/csv',body:'order_number\n620221401'});
    }
    const data={session:{...owner,role,...(role==='designer'?{capabilities:[]}:{})},staff:[],overview:{new_orders:1,awaiting_acceptance:1,received_cents:0,outstanding_cents:5599,new_enquiries:0},orders:{rows:[order]},customers:{rows:[{id:'90000000-0000-4000-8000-000000000005',name:order.name,email:'customer@example.test',orders:1},account]},reports:{received_cents:0},enquiries:{rows:[]},operations:{mail:{failed:1,delivered:9}},communications:{rows:[{id:order.id,recipient:'customer@example.test',customer:order.name,order_number:order.reference,message_type:'personal_order_email',subject:'Your order update',status:'delivered',attempts:1,delivered_at:order.date}]},order:{...order,customer:{name:order.name,email:'customer@example.test'},delivery:'pickup',items:[]}};
    const resource=url.pathname.split('/').at(-1);
    if(role!=='owner'&&['staff','operations','customers','reports','orders'].includes(resource))throw Error('Staff UI requested forbidden '+resource);
    if(!Object.hasOwn(data,resource))throw Error('Unexpected API '+resource);
    return route.fulfill({json:data[resource]});
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/admin/'+(label==='contact-email'?'#customers':''));await page.locator('#workspace').waitFor();
  if(label==='before'){await page.locator('#table tbody button').waitFor();await page.screenshot({path:path.join(output,'before-'+width+'.png')});await context.close();continue;}
  const checkOverflow=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  if(label==='contact-email'){
   await page.getByRole('button',{name:'Open '+account.name,exact:true}).click();
   await page.locator('#customer-detail').getByText('Send an email to this customer',{exact:true}).click();
   await page.locator('#customer-detail').getByLabel('Message').fill('Welcome, synthetic customer.');
   page.once('dialog',dialog=>dialog.accept());
   await page.locator('#customer-detail').getByRole('button',{name:'Send email',exact:true}).click();
   await page.locator('#customer-detail').getByText('Email queued.',{exact:false}).waitFor();
   await checkOverflow();
   assert.deepEqual(errors,[]);
   console.log('Verified contact email at '+width+' px.');
   await context.close();
   continue;
  }
  await page.getByText('Review overdue',{exact:false}).waitFor();await checkOverflow();
  await page.screenshot({path:path.join(output,label+'-overview-'+width+'.png')});
  await page.getByRole('button',{name:'Open '+order.reference,exact:true}).click();await page.locator('#detail h2').getByText('Order #620221401',{exact:true}).waitFor();
  await page.locator('.order-shortcuts').getByRole('button',{name:'Accept order',exact:true}).click();assert.equal(await page.locator('#action').inputValue(),'accept');await checkOverflow();
  await page.getByText('Send an email to this customer',{exact:true}).click();await page.getByText('To customer@example.test',{exact:true}).waitFor();
  const composer=page.locator('#detail details').filter({hasText:'Send an email to this customer'});
  await composer.getByLabel('Message').fill('Synthetic order note.');
  await page.locator('#detail').screenshot({path:path.join(output,label+'-order-detail-'+width+'.png')});
  page.once('dialog',dialog=>dialog.dismiss());
  await composer.getByRole('button',{name:'Send email',exact:true}).click();
  assert.equal(sends,0);
  page.once('dialog',dialog=>dialog.accept());
  await composer.getByRole('button',{name:'Send email',exact:true}).click();
  await composer.getByText('Email queued.',{exact:false}).waitFor();
  assert.equal(sends,1);
  await page.reload();await page.getByRole('heading',{name:'Orders',exact:true}).waitFor();await page.locator('#table tbody button').waitFor();
  await page.screenshot({path:path.join(output,label+'-orders-'+width+'.png')});
  if(width<821){await page.locator('#owner-menu').click();assert.equal(await page.locator('#owner-sidebar').isVisible(),true);}
  await page.locator('#notifications-tab').click();await page.locator('#table article').getByText('Delivered',{exact:true}).waitFor();
  await page.screenshot({path:path.join(output,'email-history-'+width+'.png')});
  if(width<821)await page.locator('#owner-menu').click();
  await page.locator('#reports-tab').click();
  await page.locator('#business-export-from').fill('2026-12-01');
  const downloaded=page.waitForEvent('download');
  await page.getByRole('button',{name:'Download CSV',exact:true}).click();
  assert.equal((await downloaded).suggestedFilename(),'netbud-orders-page-1.csv');
  await page.screenshot({path:path.join(output,'business-exports-'+width+'.png')});
  if(width<821)await page.locator('#owner-menu').click();
  await page.locator('#templates-tab').click();
  await page.getByLabel('Subject',{exact:true}).fill('Thanks for your order {{order_number}}');
  await page.getByRole('button',{name:'Save draft',exact:true}).click();
  await page.getByText('Draft saved.',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Publish version',exact:true}).click();
  await page.getByText('Template published for future notifications.',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Mobile preview',exact:true}).click();
  await page.locator('.template-preview-mobile').getByText('Thanks for your order #620221401',{exact:true}).waitFor();
  await page.screenshot({path:path.join(output,'mail-templates-'+width+'.png')});
  if(width<821)await page.locator('#owner-menu').click();
  await page.locator('#staff-tab').click();
  await page.getByText('Staff invitations',{exact:true}).click();
  await page.getByLabel('Full name',{exact:true}).fill('Example invite');
  await page.locator('#table').getByLabel('Staff email',{exact:true}).fill('invite@example.test');
  await page.getByRole('button',{name:'Create invitation',exact:true}).click();
  await page.getByRole('button',{name:'Copy invitation link',exact:true}).waitFor();
  await page.getByText('Custom roles',{exact:true}).click();
  await page.getByLabel('Role name',{exact:true}).fill('Example role');
  await page.getByRole('button',{name:'Save role',exact:true}).click();
  await page.getByText('Custom role saved.',{exact:true}).waitFor();
  await page.getByText('Example staff · Customer Support · Active',{exact:true}).click();
  await page.getByText('Individual permissions',{exact:true}).click();
  const individual=page.locator('details').filter({has:page.locator('summary:text-is("Individual permissions")')}).last();
  await individual.getByLabel('Use access profile defaults').uncheck();
  await individual.getByLabel('Add internal order notes').uncheck();
  await individual.getByRole('button',{name:'Save permissions',exact:true}).click();
  await page.getByText('Individual permissions saved.',{exact:true}).waitFor();await checkOverflow();
  await page.getByRole('button',{name:'View recent activity',exact:true}).click();
  await page.getByText('order accepted',{exact:false}).waitFor();
  await page.screenshot({path:path.join(output,'staff-management-'+width+'.png')});
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Revoke staff sessions',exact:true}).click();
  await page.getByText('Staff settings updated.',{exact:true}).waitFor();
  if(width<821)await page.locator('#owner-menu').click();
  await page.locator('#customers-tab').click();
  await page.getByRole('button',{name:'Open '+order.name,exact:true}).click();
  await page.getByRole('button',{name:'Open order and email options',exact:true}).waitFor();
  await page.screenshot({path:path.join(output,'customer-email-'+width+'.png')});
  await page.getByRole('button',{name:'View customer email history',exact:true}).click();
  await page.locator('#table article').getByText('Delivered',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  role='designer';await page.goto(origin+'/admin/#notifications');await page.reload();await page.getByRole('heading',{name:'Business overview'}).waitFor();assert.equal(await page.locator('#staff-tab').isVisible(),false);assert.equal(await page.locator('#notifications-tab').isVisible(),false);
  assert.equal(await page.locator('#orders-tab').isVisible(),false);
  await context.close();console.log('Verified '+width+'px with synthetic owner and staff sessions.');
 }
}finally{await browser.close();await new Promise(r=>server.close(r));}
