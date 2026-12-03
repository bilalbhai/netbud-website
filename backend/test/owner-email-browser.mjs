// Synthetic browser coverage only: no email, OTP or provider requests leave localhost.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const paths={'/admin/setup/':'production-setup.html','/admin/setup/setup.js':'production-setup.js','/admin/setup/login.css':'production-email.css'};
const server=http.createServer(async(q,r)=>{const file=paths[q.url];if(!file){r.writeHead(404).end();return;}r.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html');r.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'");r.end(await readFile(new URL('../public/'+file,import.meta.url)));});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true,channel:'chrome'});
try{for(const width of [375,430,768,1024,1440]){
 const page=await browser.newPage({viewport:{width,height:900}});let sends=0,verifies=0,codeChecks=0;
 await page.route('**/api/**',async route=>{const path=new URL(route.request().url()).pathname;
  if(path==='/api/owner-email/config')return route.fulfill({json:{emailLoginEnabled:true}});
  if(path.endsWith('/session'))return route.fulfill({status:401,json:{error:'authentication_required'}});
  if(path.endsWith('/request')){sends++;return route.fulfill({json:{requested:true}});}
  if(path.endsWith('/verify')){verifies++;codeChecks++;return route.fulfill(codeChecks===1?{status:400,json:{error:'code_invalid_or_expired'}}:{json:{verified:true,assurance:'aal1',sensitiveActionsAvailable:false,expiresAt:Date.now()+900000}});}
  if(path.endsWith('/logout'))return route.fulfill({json:{signedOut:true}});
  throw Error('Unexpected route');
 });
 await page.goto(`http://127.0.0.1:${server.address().port}/admin/setup/`);
 await page.getByRole('button',{name:'Send sign-in code'}).click();await page.getByLabel('Six-digit email code').waitFor({state:'visible'});
 assert.equal(sends,1);assert.equal(await page.getByRole('button',{name:'Send sign-in code'}).isEnabled(),false);
 await page.getByLabel('Six-digit email code').fill('123456');await page.getByRole('button',{name:'Verify code'}).click();await page.getByText('That code is incorrect, expired or already used.',{exact:false}).waitFor();
 await page.getByRole('button',{name:'Verify code'}).click();await page.getByRole('button',{name:'Sign out',exact:true}).waitFor({state:'visible'});
 assert.equal(verifies,2);assert.match(await page.locator('#status').textContent(),/AAL2/);assert.equal(await page.locator('#owner-code').inputValue(),'');
 assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.getByText('Signed out securely.',{exact:true}).waitFor();
 console.log(JSON.stringify({width,emailRequest:true,duplicateSendBlocked:true,invalidCode:true,verifiedAal1Only:true,logout:true,overflow:false,realProviderCalls:0}));await page.close();
 }
 const page=await browser.newPage();await page.route('**/api/owner-email/config',r=>r.fulfill({json:{emailLoginEnabled:false}}));await page.goto(`http://127.0.0.1:${server.address().port}/admin/setup/`);await page.getByText('Email sign-in is awaiting verified email delivery.',{exact:false}).waitFor();assert.equal(await page.getByRole('button',{name:'Send sign-in code'}).isEnabled(),false);console.log('Unconfigured production email stays disabled.');await page.close();
}finally{await browser.close();server.close();}
