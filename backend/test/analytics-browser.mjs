// Loopback only. Every Google/FormSubmit/API response below is mocked; no real analytics traffic.
import http from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fileURLToPath(new URL('../../',import.meta.url)),origin='http://127.0.0.1:8965';
const sandbox={window:{}};vm.runInNewContext(await readFile(path.join(root,'js/products.js'),'utf8'),sandbox);
const catalogue=sandbox.window.NETBUD_PRODUCTS.map(p=>({id:p.id,name:p.name,physical:p.physical,price_cents:p.price===null?null:Math.round(p.price*100),sale_mode:p.price===null?'quote':'fixed'}));
let orderRequests=0;const orders=new Map();
const server=http.createServer(async(req,res)=>{try{
 const u=new URL(req.url,origin);let p=u.pathname;
 if(p.startsWith('/api/test/')){let input='';for await(const chunk of req)input+=chunk;const data=input?JSON.parse(input):{};let result;
 if(p.endsWith('/catalogue'))result=catalogue;
 else if(p.endsWith('/estimate'))result={items:data.items.map(i=>({quantity:i.quantity,name:catalogue.find(p=>p.id===i.product_id).name,amount_cents:3900*i.quantity,quote_required:false})),total_cents:3900,shipping_cents:data.delivery==='shipping'?1495:0};
 else if(p.endsWith('/orders')&&req.method==='POST'){orderRequests++;const key=req.headers['idempotency-key'];if(!orders.has(key))orders.set(key,{id:crypto.randomUUID(),reference:'NB-SYNTHETIC',total_cents:3900});result=orders.get(key);}
 else if(p.endsWith('/tracking/request'))result={challenge:'synthetic',message:'Code prepared in mock inbox.'};
 else if(p.endsWith('/tracking/verify'))result={csrf:'synthetic'};
 else if(p.endsWith('/tracking/orders')){res.writeHead(401,{'Content-Type':'application/json'});res.end('{"error":"verification_required"}');return;}
 else throw Error('Unexpected mock API');res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(result));return;}
 const special={'/checkout/':'backend/public/checkout.html','/checkout/checkout.js':'backend/public/checkout.js','/checkout/checkout.css':'backend/public/checkout.css','/track/':'backend/public/tracking.html','/track/tracking.js':'backend/public/tracking.js','/admin/':'backend/public/admin.html','/admin/admin.js':'backend/public/admin.js','/admin/admin.css':'backend/public/admin.css'};
 p=special[p]||(p.endsWith('/')?p+'index.html':p);const file=path.resolve(root,p.replace(/^\//,''));if(!file.startsWith(path.resolve(root)+path.sep)||!/^\.(html|js|css|svg|png|jpg|jpeg|webp|woff2|gif|ico)$/.test(path.extname(file)))throw Error('Denied');let data=await readFile(file);
 if(p==='js/config.js'||p==='/js/config.js'){let s=data.toString().replace('analyticsEnabled: false','analyticsEnabled: true').replace('analyticsContainerReviewed: false','analyticsContainerReviewed: true').replace(/googleAnalyticsId:\s*"[^"]*"/,'googleAnalyticsId: "G-TESTONLY"').replace('analyticsAllowedOrigins: [','analyticsAllowedOrigins: ["'+origin+'",');data=Buffer.from(s);}
 res.writeHead(200,{'Content-Type':({'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store','Referrer-Policy':'no-referrer'});res.end(data);
 }catch{res.writeHead(404);res.end();}});
let browser;let assertions=0;
function check(value,message){assert(value,message);assertions++;}
const eventCount=(page,name)=>page.evaluate(n=>(window.dataLayer||[]).filter(x=>x.event===n).length,name);
async function context({consent,blocked=false,width=1440}={}){
 const ctx=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});let google=0,formSuccess=true;
 await ctx.route('**/*',async route=>{const url=route.request().url();if(url.startsWith(origin+'/'))return route.continue();if(url.startsWith('https://www.googletagmanager.com/')){google++;return blocked?route.abort():route.fulfill({contentType:'text/javascript',body:'/* GTM stub: no network, cookies, real property or tags. */'});}if(url.startsWith('https://formsubmit.co/'))return route.fulfill({status:formSuccess?200:503,contentType:'application/json',body:JSON.stringify({success:formSuccess?'true':'false',message:formSuccess?'Success':'Unavailable'})});return route.abort();});
 await ctx.addInitScript(({origin,consent})=>{if(location.origin===origin&&consent&&!localStorage.getItem('netbud-analytics-consent'))localStorage.setItem('netbud-analytics-consent',consent);},{origin,consent});return {ctx,page:await ctx.newPage(),google:()=>google,failForms:()=>{formSuccess=false;}};
}
async function finishPickupCheckout(page,email){
 await page.evaluate(()=>localStorage.setItem('netbud-quote-basket-v1',JSON.stringify([{id:5,quantity:1}])));
 await page.goto(origin+'/checkout/');
 await page.waitForFunction(()=>!document.querySelector('#place').disabled);
 await page.locator('input[name=fulfilment][value=pickup]').check();
 await page.fill('#checkout-first','Synthetic');
 await page.fill('#checkout-last','Customer');
 await page.fill('#email',email);
 await page.fill('#phone','0491570156');
 await page.click('#place');
 await page.waitForSelector('#confirmation:not([hidden])');
}
try{
 await new Promise(resolve=>server.listen(8965,'127.0.0.1',resolve));browser=await chromium.launch({channel:'msedge',headless:true});
 for(const width of [375,430,768,1024,1440]){
 const f=await context({width});await f.page.goto(origin+'/contact/');await f.page.waitForSelector('[data-analytics-yes]');check(f.google()===0,'No Google request before consent');check(await eventCount(f.page,'page_view')===0,'No preconsent events');await f.page.click('[data-analytics-no]');check(f.google()===0,'Reject blocks Google');await f.page.click('[data-analytics-preferences]');await f.page.click('[data-analytics-yes]');await f.page.waitForFunction(()=>window.dataLayer?.some(x=>x.event==='page_view'));check(f.google()===1,'GTM once after accept');await f.page.evaluate(()=>{NetBudAnalytics.view();NetBudAnalytics.view();});check(await eventCount(f.page,'page_view')===1,'No repeated page view');check(await f.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No horizontal overflow');
 await f.page.fill('#enquiry-name','Synthetic Test');await f.page.fill('#enquiry-email','analytics@example.test');await f.page.selectOption('#enquiry-services','websites');await f.page.fill('#enquiry-message','Synthetic test only; never sent to Google.');await f.page.locator('[data-enquiry-form] [type=submit]').click();await f.page.waitForFunction(()=>window.dataLayer.some(x=>x.event==='generate_lead'));check(await eventCount(f.page,'generate_lead')===1,'Confirmed enquiry conversion');check(!await f.page.evaluate(()=>JSON.stringify(window.dataLayer).includes('analytics@example.test')||JSON.stringify(window.dataLayer).includes('Synthetic Test')),'No entered customer data');
 f.failForms();await f.page.fill('#enquiry-name','Synthetic Failure');await f.page.fill('#enquiry-email','failure@example.test');await f.page.selectOption('#enquiry-services','websites');await f.page.fill('#enquiry-message','Synthetic failure test.');await f.page.locator('[data-enquiry-form] [type=submit]').click();await f.page.waitForSelector('.enquiry-review');check(await eventCount(f.page,'generate_lead')===1,'Failed delivery is not a conversion');
 await f.page.click('[data-analytics-preferences]');const navigation=f.page.waitForNavigation();await f.page.click('[data-analytics-no]');await navigation;check(f.google()===1,'Withdrawal prevents another Google load');check(await eventCount(f.page,'page_view')===0,'Fresh rejected page has no events');console.log(`PASS ${width}px consent, confirmed/failing forms, privacy, withdrawal, responsive layout`);await f.ctx.close();}
 const f=await context({consent:'v2:yes'});await f.page.goto(origin+'/shop/');await f.page.waitForFunction(()=>window.NetBudAnalytics&&window.dataLayer?.some(x=>x.event==='view_item_list'));await f.page.evaluate(()=>NetBudAnalytics.cart('add_to_cart',5,1));check(await eventCount(f.page,'add_to_cart')===1,'Basket event');
 await finishPickupCheckout(f.page,'checkout@example.test');await f.page.waitForFunction(()=>window.dataLayer?.some(x=>x.event==='order_submitted'));check(await eventCount(f.page,'begin_checkout')===1,'Checkout begins once');check(await eventCount(f.page,'add_shipping_info')===1,'Explicit pickup selection');check(await eventCount(f.page,'order_submitted')===1,'Successful unpaid order conversion');check(await eventCount(f.page,'purchase')===0,'Never purchase');
 const orderId=[...orders.values()].at(-1).id;await f.page.evaluate(async id=>{await NetBudAnalytics.order(id,[{id:5,quantity:1}],'pickup');},orderId);check(await eventCount(f.page,'order_submitted')===1,'Retry deduplication');await f.page.reload();await f.page.waitForFunction(()=>window.NetBudAnalytics);await f.page.evaluate(async id=>{await NetBudAnalytics.order(id,[{id:5,quantity:1}],'pickup');},orderId);check(await eventCount(f.page,'order_submitted')===0,'Reload deduplication');
 const before=f.google();await f.page.goto(origin+'/track/');await f.page.waitForFunction(()=>window.NetBudAnalytics);await f.page.evaluate(()=>{NetBudAnalytics.lookup('order_lookup_started');NetBudAnalytics.lookup('order_lookup_verified');});check(f.google()===before,'No Google on OTP/private order page');check(await f.page.evaluate(()=>window.dataLayer===undefined),'No private data layer');await f.page.goto(origin+'/');await f.page.waitForFunction(()=>window.dataLayer?.some(x=>x.event==='order_lookup_verified'));check(await eventCount(f.page,'order_lookup_verified')===1,'Anonymous lookup relay');
 await f.page.goto(origin+'/admin/');check(await f.page.locator('script[src*="analytics"]').count()===0,'Admin excludes analytics module');check(f.google()===before+1,'Admin untracked');await f.ctx.close();
 const blocked=await context({consent:'v2:yes',blocked:true});await blocked.page.goto(origin+'/shop/');await finishPickupCheckout(blocked.page,'blocked@example.test');check(orderRequests===2,'Ad-blocked checkout still submits');await blocked.ctx.close();
 console.log(`PASS ${assertions} browser assertions. Google, forms and APIs mocked; no real analytics or emails.`);
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
