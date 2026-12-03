import http from 'node:http';import path from 'node:path';import {readFile} from 'node:fs/promises';import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);const root=process.env.NETBUD_PREVIEW_BUILD;
const server=http.createServer(async(req,res)=>{try{const pathname=new URL(req.url,'http://local').pathname;const file=path.join(root,pathname.endsWith('/')?pathname+'index.html':pathname);res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'application/octet-stream');res.end(await readFile(file));}catch{res.writeHead(404).end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,channel:'chrome'});let checks=0;
try{for(const width of [375,1440]){const page=await browser.newPage({viewport:{width,height:900}});let submitted=0;const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://challenges.cloudflare.com/**',r=>r.fulfill({contentType:'application/javascript',body:'window.turnstile={render:(el,o)=>{setTimeout(()=>o.callback("mock-token"),0);return 1},remove:()=>{}};'}));
 await page.route('https://checkout.stripe.com/**',r=>r.fulfill({body:'Mocked Stripe Checkout'}));
 await page.route('**/api/**',r=>{const p=new URL(r.request().url()).pathname;if(p==='/api/config')return r.fulfill({json:{turnstileSiteKey:'mock',guests:true,paymentsEnabled:true}});if(p==='/api/homepage-preview/checkout'){submitted++;const data=r.request().postDataJSON();assert.equal(data.phone,'');assert.deepEqual(data.requirements,{});assert.ok(!('amount_cents' in data));return r.fulfill({status:201,json:{order_id:'10000000-0000-4000-8000-000000000099',reference:'NB-SYNTHETIC',checkout_url:'https://checkout.stripe.com/c/pay/cs_live_synthetic'}});}return r.fulfill({json:[]});});
 await page.goto((process.env.NETBUD_TEST_ORIGIN||'http://127.0.0.1:'+server.address().port)+'/homepage-preview/');await page.locator('#name').fill('Synthetic Example');await page.locator('#email').fill('synthetic@example.test');
 assert.equal(await page.locator('#phone').getAttribute('required'),null);checks++;
 assert.equal(await page.locator('#preview-checkout [required]').count(),2);checks++;
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));checks++;
 await page.locator('#pay').click();await page.waitForURL('https://checkout.stripe.com/**');assert.equal(submitted,1);checks++;
 assert.deepEqual(errors,[]);checks++;await page.close();
}console.log(JSON.stringify({checks,widths:[375,1440],payments:'mocked; no real charge',failures:0}));}finally{await browser.close();await new Promise(r=>server.close(r));}
