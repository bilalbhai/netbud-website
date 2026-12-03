// Local allowlisted production build; every Auth/payment/bot API is mocked.
// No provider request, email, order or charge reaches an external service.
import http from 'node:http';import {readFile} from 'node:fs/promises';import path from 'node:path';import assert from 'node:assert/strict';import {buildStaging} from '../build.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const bundle=await buildStaging(path.resolve('.cache','production-browser-'+crypto.randomUUID()),{environment:'production'}),allowed=new Set(bundle.manifest.map(f=>f.path));
const server=http.createServer(async(q,r)=>{let name=new URL(q.url,'http://localhost').pathname.slice(1);if(!name||name.endsWith('/'))name+='index.html';if(!allowed.has(name)){r.writeHead(404).end();return;}r.setHeader('Content-Type',name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':name.endsWith('.svg')?'image/svg+xml':name.endsWith('.webp')?'image/webp':'text/html');r.end(await readFile(path.join(bundle.publicDir,name)));});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({headless:true,channel:'chrome'}),oid='10000000-0000-4000-8000-000000000001';
try{for(const width of [375,430,768,1024,1440]){
 const page=await browser.newPage({viewport:{width,height:900}});let orders=0,checkouts=0,statusReads=0,recordedPaid=false;
 await page.route('**/*',async route=>{const request=route.request(),url=new URL(request.url());
  if(url.hostname==='challenges.cloudflare.com')return route.fulfill({contentType:'application/javascript',body:'window.turnstile={render:(_el,o)=>{setTimeout(()=>o.callback("synthetic-bot"),0);return 1;},remove:()=>{}};'});
  if(url.hostname==='checkout.stripe.com')return route.fulfill({contentType:'text/html; charset=utf-8',body:'<h1>Mock Stripe destination</h1><p>No payment is made.</p>'});
  if(url.origin!==base)throw Error('Unexpected external request');
  if(url.pathname==='/api/customer/session')return route.fulfill({json:{authenticated:true,email:'synthetic@example.invalid'}});
  if(url.pathname==='/api/config')return route.fulfill({json:{turnstileSiteKey:'synthetic',guests:true,paymentsEnabled:true}});
  if(url.pathname==='/api/ordering/catalogue')return route.fulfill({json:[{id:5,name:'NFC Business Card',price_cents:3900,physical:true,sale_mode:'fixed'},{id:1,name:'Business Website',price_cents:0,physical:false,sale_mode:'quote'}]});
  if(url.pathname==='/api/ordering/estimate'){const data=request.postDataJSON(),shipping=data.delivery==='shipping'?1495:0;if(data.items[0]?.product_id===1){assert.equal(data.delivery,'none');return route.fulfill({json:{items:[{id:1,name:'Business Website',quantity:1,amount_cents:0,quote_required:true}],shipping_cents:0,total_cents:0}});}return route.fulfill({json:{items:[{id:5,name:'NFC Business Card',quantity:1,amount_cents:3900,quote_required:false}],shipping_cents:shipping,total_cents:3900+shipping}});}
  if(url.pathname==='/api/ordering/orders'){const data=request.postDataJSON();assert.equal(data.customer.email,'synthetic@example.invalid');assert.equal(data.delivery,'pickup');assert.equal(data.amount_cents,undefined);assert.equal(data.total_cents,undefined);orders++;return route.fulfill({status:201,json:{id:oid,reference:'NB-'+oid.toUpperCase(),total_cents:3900,test_only:false}});}
  if(url.pathname==='/api/ordering/payments/status'){statusReads++;return route.fulfill({json:checkouts?[{livemode:true,state:recordedPaid?'paid':'open',amount_cents:3900,refunded_cents:0}]:[]});}
  if(url.pathname==='/api/ordering/payments/checkout'){assert.deepEqual(request.postDataJSON(),{order_id:oid,purpose:'balance'});assert.ok(request.headers()['idempotency-key']);checkouts++;return route.fulfill({status:201,json:{livemode:true,state:'open',checkout_url:'https://checkout.stripe.com/c/pay/cs_live_synthetic'}});}
  if(url.pathname.startsWith('/api/'))throw Error('Unexpected API request');return route.continue();
 });
 await page.addInitScript(()=>localStorage.setItem('netbud-quote-basket-v1',JSON.stringify([{id:5,quantity:1}])));
 await page.goto(base+'/checkout/');await page.getByText('Your email is verified.',{exact:false}).waitFor();
 const artworkInstructions=await page.locator('body').innerText();assert.match(artworkInstructions,/orders@netbud\.com\.au/);assert.match(artworkInstructions,/full name and phone number/i);
 await page.getByLabel('Full name',{exact:true}).fill('Synthetic Customer');await page.getByLabel('Phone',{exact:true}).fill('0000000000');await page.getByLabel('Choose delivery',{exact:true}).selectOption('pickup');
 await page.getByRole('button',{name:'Place order',exact:true}).click();await page.getByRole('heading',{name:'Order received',exact:true}).waitFor();assert.equal(orders,1);
 const visible=await page.locator('body').innerText();for(const obsolete of ['Test orders only','Development preview','Start node','Basket JSON'])assert.ok(!visible.includes(obsolete),obsolete);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.getByRole('button',{name:'Continue to Stripe',exact:true}).click();await page.getByRole('heading',{name:'Mock Stripe destination',exact:true}).waitFor();assert.equal(checkouts,1);assert.equal(statusReads,1);
 await page.goto(base+'/payment/success/?paid=true&session_id=not-trusted');await page.getByRole('heading',{name:'Checking your payment',exact:true}).waitFor();assert.equal(checkouts,1);assert.equal(statusReads,1);
 await page.getByRole('button',{name:'Check recorded status',exact:true}).click();await page.getByText('Awaiting payment · $39.00',{exact:true}).waitFor();assert.equal(checkouts,1);
 recordedPaid=true;await page.getByRole('button',{name:'Check recorded status',exact:true}).click();await page.getByText('Payment confirmed · $39.00',{exact:true}).waitFor();assert.equal(checkouts,1);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.goto(base+'/checkout/');await page.getByRole('button',{name:'Remove NFC Business Card',exact:true}).click();await page.getByLabel('Add a product or service',{exact:true}).selectOption('1');await page.getByRole('button',{name:'Add to basket',exact:true}).click();await page.getByText('Digital delivery',{exact:true}).waitFor();assert.equal(await page.locator('#delivery-section').isVisible(),false);assert.equal(await page.locator('#address input[required]').count(),0);assert.equal(orders,1);assert.equal(checkouts,1);
 console.log(JSON.stringify({digitalServiceNoShipping:true,width,syntheticOrders:orders,mockedCheckoutSessions:checkouts,redirectDoesNotConfirmPayment:true,recordedStatusOnly:true,realProviderRequests:0,overflow:false}));await page.close();
}}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
