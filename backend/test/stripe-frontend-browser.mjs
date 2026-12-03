// Isolated browser UI test: provider/Auth calls are mocked, external requests blocked.
import http from 'node:http';
import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {buildStaging} from '../build.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fileURLToPath(new URL('../../',import.meta.url));
const bundle=await buildStaging(path.join(root,'.cache','stripe-browser-'+randomUUID()));
const files=new Set(bundle.manifest.map(f=>'/'+f.path));
const server=http.createServer(async(req,res)=>{
 try{const url=new URL(req.url,'http://127.0.0.1'),file=url.pathname+(url.pathname.endsWith('/')?'index.html':'');if(!files.has(file)){res.writeHead(404);res.end();return;}res.writeHead(200,{'Content-Type':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'application/octet-stream'});res.end(await readFile(path.join(bundle.publicDir,file)));}
 catch{res.writeHead(503);res.end();}
});
let browser;
try{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({channel:'msedge',headless:true});
 for(const width of [375,430,768,1024,1440]){
  const ctx=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'}),page=await ctx.newPage(),errors=[],calls=[];
  page.on('pageerror',e=>errors.push(e.message));
  await ctx.route('**/*',async route=>{
   const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();
   if(u.pathname==='/admin/staff-auth.js')return route.fulfill({contentType:'text/javascript',body:"window.NetBudStaff={token:()=> 'synthetic-test-token',bind:ready=>queueMicrotask(ready),logout:async()=>{}};"});
   if(u.pathname.startsWith('/api/')){
    calls.push({path:u.pathname,method:route.request().method(),body:route.request().postData()});
    if(u.pathname==='/api/ordering/tracking/orders')return route.fulfill({json:{orders:[{id:'10000000-0000-4000-8000-000000000001',reference:'NB-TEST'}],csrf:'synthetic-csrf'}});
    if(u.pathname.endsWith('/status'))return route.fulfill({json:[{id:randomUUID(),state:'open',amount_cents:3900,refunded_cents:0,livemode:false}]});
    return route.fulfill({status:202,json:{state:'creating',livemode:false,checkout_url:null}});
   }
   return route.continue();
  });
  await page.goto(origin+'/admin/payments/');await page.waitForSelector('#workspace:not([hidden])');
  assert.equal(await page.locator('h1').innerText(),'Stripe test payments');assert.equal(await page.locator('button').filter({hasText:/Revolut/}).count(),0);
  await page.fill('#order','10000000-0000-4000-8000-000000000001');await page.click('#status');await page.waitForFunction(()=>document.querySelector('#results').textContent.includes('Awaiting payment'));
  assert.match(await page.locator('#results').innerText(),/Stripe test.*39/);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.click('#create');await page.waitForFunction(()=>document.querySelector('#feedback').textContent.includes('awaiting server verification'));
  assert.equal(calls.filter(c=>c.path==='/api/admin/stripe/checkout').length,1);
  for(const route of ['success','cancel']){
   const before=calls.length;await page.goto(origin+'/payment/'+route+'/');assert.equal(calls.length,before);
   assert.match(await page.locator('#return-copy').innerText(),/does not confirm payment|No payment outcome/);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  await page.fill('#reference','NB-TEST');await page.locator('button[value=status]').click();await page.waitForFunction(()=>document.querySelector('#results').textContent.includes('Awaiting payment'));
  assert.equal(calls.at(-1).path,'/api/ordering/payments/status');assert.deepEqual(errors,[]);
  console.log('PASS '+width+'px: Stripe-only owner UI, pending checkout, authenticated guest status, truthful success/cancel, no overflow');await ctx.close();
 }
}finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
