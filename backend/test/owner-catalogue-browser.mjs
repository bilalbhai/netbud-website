import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';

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
try{
 for(const width of [375,768,1440]){
  const context=await browser.newContext({viewport:{width,height:950},reducedMotion:'reduce'});
  let ownerRows=[],published=false;
  let discountRules=[];
  let settings={revision:0,shipping_cents:1495,free_shipping_cents:9900,shipping_enabled:true,pickup_enabled:true,
   pickup_label:null,contact_email:null,contact_phone:null,whatsapp:null,hours:null,socials:{}};
  const errors=[];
  await context.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.origin!==origin)return route.abort();
   if(url.pathname==='/admin/staff-auth.js')return route.fulfill({contentType:'application/javascript',body:'window.NetBudStaff={accessToken:async()=>null,token:()=>null,bind:(ready)=>ready(),logout:async()=>{}};'});
   if(url.pathname==='/api/admin/session')return route.fulfill({json:{role:'owner',email:'owner@example.test'}});
   if(url.pathname==='/api/admin/staff')return route.fulfill({json:[]});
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
