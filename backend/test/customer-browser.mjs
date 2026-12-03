// All provider/auth calls mocked; no real email or customer record is created.
import http from 'node:http';import {readFile} from 'node:fs/promises';import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const files={'/account/':'customer-account.html','/account/account.js':'customer-account.js','/account/account.css':'customer-account.css'};
const server=http.createServer(async(q,r)=>{if(!files[q.url]){r.writeHead(404).end();return;}r.setHeader('Content-Type',q.url.endsWith('.js')?'application/javascript':q.url.endsWith('.css')?'text/css':'text/html');r.end(await readFile(new URL('../public/'+files[q.url],import.meta.url)));});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const browser=await chromium.launch({headless:true,channel:'chrome'});
try{for(const width of [375,430,768,1024,1440]){const page=await browser.newPage({viewport:{width,height:900}});let logged=false,sends=0;
 await page.route('https://challenges.cloudflare.com/**',r=>r.fulfill({contentType:'application/javascript',body:'window.turnstile={render:(el,o)=>{setTimeout(()=>o.callback("synthetic-turnstile"),0);return 1;},remove:()=>{}};'}));
 await page.route('**/api/customer/**',async route=>{const url=new URL(route.request().url()),p=url.pathname;
 if(p.endsWith('/config'))return route.fulfill({json:{enabled:true,turnstileSiteKey:'synthetic'}});
 if(p.endsWith('/request')){sends++;return route.fulfill({status:202,json:{requested:true}});}
 if(p.endsWith('/verify')){if(JSON.parse(route.request().postData()).code==='000000')return route.fulfill({status:400,json:{error:'invalid_or_expired_code'}});logged=true;return route.fulfill({json:{authenticated:true}});}
 if(p.endsWith('/session'))return route.fulfill(logged?{json:{authenticated:true,email:'synthetic@example.test',expiresAt:Date.now()+2592000000}}:{status:401,json:{error:'email_verification_required'}});
 if(p.endsWith('/orders'))return route.fulfill({json:{orders:[{reference:'NB-SYNTHETIC',created_at:'2026-12-01T00:00:00Z',status:'received',total_cents:3900,payment_summary:{state:'awaiting_payment',outstanding_cents:3900},delivery:'pickup',items:[{name:'<img src=x onerror="window.injected=true">',quantity:1,amount_cents:3900,artwork_status:'awaiting',production_status:'pending'}],timeline:[],shipments:[]}]}});
 if(p.endsWith('/logout')){logged=false;return route.fulfill({json:{signedOut:true}});}throw Error('Unexpected route');});
 const url=`http://127.0.0.1:${server.address().port}/account/`;await page.goto(url);await page.getByLabel('Email address',{exact:true}).fill('synthetic@example.test');await page.getByRole('button',{name:'Send code',exact:true}).click();await page.getByLabel('Six-digit code',{exact:true}).waitFor({state:'visible'});assert.equal(sends,1);
 await page.getByLabel('Six-digit code',{exact:true}).fill('000000');await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.getByText('That code is incorrect, expired or already used.',{exact:false}).waitFor();
 await page.getByLabel('Six-digit code',{exact:true}).fill('123456');await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.getByText('Signed in securely.',{exact:true}).waitFor();assert.equal(await page.locator('#code').inputValue(),'');assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);assert.equal(await page.evaluate(()=>Boolean(window.injected)),false);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.reload();await page.getByText('Signed in securely.',{exact:true}).waitFor();assert.equal(sends,1);await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.getByText('Signed out securely.',{exact:true}).waitFor();
 console.log(JSON.stringify({width,newCustomer:true,returningWithoutOtp:true,invalidCode:true,logout:true,overflow:false,unsafeHtmlExecuted:false,realProviderCalls:0}));await page.close();}
}finally{await browser.close();server.close();}
