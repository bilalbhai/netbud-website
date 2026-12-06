import {execFileSync} from 'node:child_process';
import {readFile,writeFile,mkdir,lstat,copyFile,readdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import {build} from 'esbuild';
import {paidPreviewCopy} from './src/preview-copy.mjs';
import {correctPublicText,correctMain,correctProducts} from './src/public-corrections.mjs';
import vm from 'node:vm';
const root=fileURLToPath(new URL('../',import.meta.url));
const top=new Set(['about','cart','contact','css','custom-websites','free-preview','how-it-works','images','js','portfolio','previews','pricing','privacy','product','services','shop','terms','thank-you']);
const ext=new Set(['.html','.css','.js','.svg','.png','.jpg','.jpeg','.gif','.webp','.avif','.ico','.woff','.woff2','.ttf','.mp4','.webm']);
const heroManifest=/^images\/hero-animation\/(v1|v3)\/manifest\.json$/;
const sha=v=>createHash('sha256').update(v).digest('hex');
export async function buildStaging(output=path.join(root,'.cache/phase-h-bundle'),{diagnostics=false,environment='staging'}={}){
 if(!['staging','production'].includes(environment)||environment==='production'&&diagnostics)throw Error('Invalid release environment');
 const diagnosticBuildId=diagnostics?'netbud-staging-diag-'+randomUUID():null;
 const target=path.resolve(output);if(!target.startsWith(path.join(root,'.cache')+path.sep))throw Error('Build output must stay in workspace .cache');
 // Fresh directory only: never recursively delete an arbitrary caller-supplied path.
 await mkdir(target,{recursive:true});const publicDir=path.join(target,'public');
 try{if((await readdir(publicDir)).length)throw Error('Use a fresh build output directory');}catch(e){if(e.code!=='ENOENT')throw e;}
 await mkdir(publicDir,{recursive:true});const manifest=[];
 // Production starts from the latest reviewed marketing tree, never an older stacked backend branch.
 const marketingCommit=environment==='production'?execFileSync('git',['rev-parse','--verify','origin/main^{commit}'],{cwd:root,encoding:'utf8'}).trim():null;
 const files=execFileSync('git',marketingCommit?['ls-tree','-r','--name-only','-z',marketingCommit]:['ls-files','-z'],{cwd:root,encoding:'utf8'}).split('\0').filter(Boolean);
 for(const name of files){
  if(!((!name.includes('/')&&name.endsWith('.html'))||name==='robots.txt'||name==='sitemap.xml'||heroManifest.test(name)||(top.has(name.split('/')[0])&&ext.has(path.extname(name).toLowerCase()))))continue;
  if(name.split('/').some(p=>p.startsWith('.')||/^(node_modules|backend|docs|private-backups|tmp)$/i.test(p)))continue;
  const source=path.join(root,name);if(!marketingCommit&&!(await lstat(source)).isFile())throw Error('Non-file asset rejected');
  let bytes=marketingCommit?execFileSync('git',['show',marketingCommit+':'+name],{cwd:root,maxBuffer:50000000}):await readFile(source);
  if(environment==='production'&&/^js\/(main|products|config)(\.min)?\.js$/.test(name)){
   const kind=name.split('/')[1].split('.')[0],raw=execFileSync('git',['show',marketingCommit+':js/'+kind+'.js'],{cwd:root,maxBuffer:50000000}).toString('utf8');let text;
   if(kind==='main')text=correctMain(raw);else{const context={window:{}};vm.runInNewContext(raw,context,{timeout:1000});const key=kind==='products'?'NETBUD_PRODUCTS':'NETBUD_CONFIG';let data=context.window[key];if(kind==='products')data=correctProducts(data);if(kind==='config')for(const project of data.portfolio||[]){project.status='';if(project.demonstration)project.industry=project.industry.replace('fictional concept','design concept');}text='window.'+key+'='+JSON.stringify(data)+';';}
   bytes=Buffer.from((await build({stdin:{contents:correctPublicText(text,name),resolveDir:root},write:false,minify:name.includes('.min.'),target:'es2020'})).outputFiles[0].text);
  }
  if(environment==='production'&&(/\.(html|xml)$/.test(name)||/^js\/.*\.js$/.test(name)))bytes=Buffer.from(paidPreviewCopy(bytes.toString('utf8')));
  if(environment==='production'&&/\.(html|xml|js)$/.test(name))bytes=Buffer.from(correctPublicText(bytes.toString('utf8'),name));
  await mkdir(path.dirname(path.join(publicDir,name)),{recursive:true});await writeFile(path.join(publicDir,name),bytes);manifest.push({path:name,sha256:sha(bytes),unchanged:true});
 }
 const appFiles={'checkout/index.html':'checkout.html','checkout/checkout.js':'checkout.js','checkout/checkout.css':'checkout.css','track/index.html':'tracking.html','track/tracking.js':'tracking.js','admin/index.html':'admin.html','admin/admin.js':'admin.js','admin/admin.css':'admin.css','admin/staff-auth.js':'staff-auth.js','checkout/staging-bot.js':'staging-bot.js','admin/payments/index.html':'sandbox-payments.html','admin/payments.js':'sandbox-payments.js','payment/index.html':'payment.html','payment/success/index.html':'payment.html','payment/cancel/index.html':'payment.html','payment/payment.js':'payment.js'};
 if(environment==='production'){appFiles['admin/staff-management.js']='staff-management.js';appFiles['admin/mail-template-editor.js']='mail-template-editor.js';appFiles['admin/mail-template-format.js']='mail-template-format.js';delete appFiles['admin/payments/index.html'];delete appFiles['admin/payments.js'];appFiles['admin/setup/index.html']='production-setup.html';appFiles['admin/setup/setup.js']='production-setup.js';appFiles['admin/setup/login.css']='production-email.css';appFiles['account/index.html']='customer-account.html';appFiles['account/account.js']='customer-account.js';appFiles['account/account.css']='customer-account.css';appFiles['account/privacy/index.html']='customer-privacy.html';appFiles['checkout/customer.js']='customer-checkout.js';appFiles['payment/payment.js']='customer-payments.js';for(const dest of ['payment/index.html','payment/success/index.html','payment/cancel/index.html'])appFiles[dest]='customer-payment.html';}
 if(environment==='production'){appFiles['admin/catalogue-management.js']='catalogue-management.js';appFiles['admin/business-settings.js']='business-settings.js';appFiles['admin/manual-orders.js']='manual-orders.js';appFiles['admin/owner-reporting.js']='owner-reporting.js';appFiles['admin/quote-proposals.js']='quote-proposals.js';appFiles['admin/financial-documents.js']='financial-documents.js';appFiles['admin/global-search.js']='global-search.js';appFiles['admin/owner-contacts.js']='owner-contacts.js';appFiles['admin/fulfilment-followup.js']='fulfilment-followup.js';}
 if(environment==='production')appFiles['admin/project-workspace.js']='project-workspace.js';
 if(environment==='production'){appFiles['account/profile-validation.js']='customer-profile-validation.js';appFiles['account/phone-input.js']='phone-input.js';appFiles['images/au-flag.svg']='au-flag.svg';appFiles['account/dashboard.js']='customer-dashboard.js';appFiles['account/experience.css']='customer-experience.css';appFiles['js/session-intro.js']='session-intro.js';appFiles['js/public-arrival.js']='public-arrival.js';appFiles['css/public-theme.css']='public-theme.css';appFiles['css/intro-boot.css']='intro-boot.css';}
 if(environment==='production'){
  const script=await readFile(path.join(root,'js/storefront.js'));
  await writeFile(path.join(publicDir,'js/storefront.js'),script);
  const existing=manifest.find(x=>x.path==='js/storefront.js');
  if(existing)existing.sha256=sha(script);else manifest.push({path:'js/storefront.js',sha256:sha(script),application:true});
  for(const file of manifest.filter(x=>x.path.endsWith('.html'))){
   const target=path.join(publicDir,file.path);let html=await readFile(target,'utf8');
   html=html.replace('</body>','<script src="/js/storefront.js?v=20261204" defer></script></body>');
   await writeFile(target,html);file.sha256=sha(html);
  }
 }
 if(environment==='production'){
  for(const dest of ['homepage-preview/index.html','free-preview/index.html','free-preview.html'])appFiles[dest]='homepage-preview.html';
  appFiles['homepage-preview/preview.js']='homepage-preview.js';
  appFiles['account/preview-dashboard.js']='preview-dashboard.js';
  appFiles['admin/preview-dashboard.js']='preview-dashboard.js';
 }
 const transform=(text,destination)=>{
  if(environment==='production'&&destination==='admin/index.html')text=text.replace('<body class="owner-console">','<body class="owner-console" data-production="true">').replace('</body>','<script src="/account/preview-dashboard.js?v=preview50-v1" defer></script></body>').replace('<script src="/admin/admin.js" defer>','<script src="/js/products.min.js" defer></script><script src="/admin/admin.js" defer>');
  if(destination.endsWith('.html')){
   text=text.replace('Synthetic local workspace only. No actual MFA login, real mail, payment gateway or live carrier connection. All figures come from the local test database.','Isolated staging workspace. Synthetic orders only. Notifications remain off until the owner approves controlled testing.');
   if(destination==='admin/index.html'){
    text=text.replace('<script src="/admin/admin.js" defer>','<script src="/admin/staff-auth.js" defer></script><script src="/admin/admin.js" defer>');
    const start=text.indexOf('<section class="panel" id="login">'),end=text.indexOf('<div id="workspace"');if(start<0||end<0)throw Error('Login template boundary changed');
    text=text.slice(0,start)+'<section class="panel" id="login"><h2>Staff sign in</h2><p>Invited staff only. Customer accounts are not created.</p><form id="login-form"><label for="staff-email">Staff email</label><input id="staff-email" type="email" autocomplete="username" required><label for="staff-password">Password</label><input id="staff-password" type="password" autocomplete="current-password"><div id="staff-bot" aria-label="Security verification"></div><div id="staff-code-section" hidden><img id="enrol-qr" alt="Scan this QR code with your authenticator app" hidden><p id="enrol-secret"></p><label for="staff-code">Authenticator code</label><input id="staff-code" inputmode="numeric" pattern="[0-9]{6}" autocomplete="one-time-code"></div><button id="login-button">Continue securely</button></form></section>'+text.slice(end);
  }else if(destination.startsWith('checkout/')||destination.startsWith('track/')){text=text.replace('<script src=', '<script src="/checkout/staging-bot.js" defer></script><script src=');text=text.replace(/Local development only\.[\s\S]*?<\/p>/,'Isolated staging only. Use synthetic details and owner-approved test addresses. Test payments are disabled. Real email tests require separate owner approval.</p>');}
  }
  if(destination==='checkout/checkout.js')text=text.replaceAll('No payment taken or email sent.','No payment taken. Notification delivery is tracked separately.');
  if(destination.endsWith('.js'))text=text.replaceAll('/api/test/','/api/ordering/');
  if(destination==='admin/admin.js'){
   text=text.replace('async function api(path,body,key){const r=','async function api(path,body,key){await window.NetBudStaff.accessToken();const r=');
   text=text.replace(/^\$\('login-form'\)\.onsubmit=.*$/m,"window.NetBudStaff.bind(async()=>{await enter();say('Staff MFA session opened.');},say);");
   text=text.replace("await api('session/logout',{});","try{await window.NetBudStaff.logout();}finally{out();}");
   if(text.includes('capability')||text.includes('session/exchange'))throw Error('Local capability login leaked');
   text=text.replaceAll("'Synthetic '+session.role","'Staff '+session.role");
   text=text.replaceAll('No email sent or payment gateway used.','Notification delivery is tracked separately. No payment gateway is used.');
   text=text.replaceAll('Recorded locally: ','Recorded in staging: ').replaceAll('Synthetic local session','Staff session');
  }
  if(environment==='production'){
   if(destination==='checkout/checkout.js')text=text.replace("catalogue=rows;","catalogue=rows.filter(p=>p.id!==21);");
   if(destination==='account/index.html'||destination==='checkout/index.html')text=text.replace('<script src=', '<script src="/payment/payment.js" defer></script><script src=');
   if(destination==='checkout/index.html')text=text.replace('<script src=', '<script src="/checkout/customer.js" defer></script><script src=');
   if(destination==='checkout/index.html'){
    text=text.replace('Guest checkout · NetBud development','Secure checkout · NetBud').replace('Development preview','Your NetBud order')
     .replace('<details id="discount-panel" hidden>','<details id="discount-panel">')
     .replace('Test orders only. Use fictional details and an email ending in .test. No payment is taken and no email is sent.','Review your order and delivery details. Payment is taken separately through Stripe.')
     .replace('Uses NetBud’s existing quote-basket format. The editor below changes only your local development basket.','Choose products and services for your business.').replace('<details><summary>Bring a basket','<details hidden><summary>Bring a basket')
     .replace('Email (test address)','Email address').replace('placeholder="customer@example.test"','placeholder="you@example.com"')
     .replace('name="name" required maxlength="120" autocomplete="off"','name="name" required maxlength="120" autocomplete="name"')
     .replace('name="email" type="email"','name="email" autocomplete="email" type="email"').replace('placeholder="you@example.com" autocomplete="off"','placeholder="you@example.com"')
     .replace('name="phone" type="tel" required minlength="6" maxlength="30" autocomplete="off"','name="phone" type="tel" required minlength="6" maxlength="30" autocomplete="tel"')
     .replace('Artwork uploads are disabled while security testing continues. The planned limit is two JPG/PNG files per design, 10 MB each. Choose “send artwork later”; no files are accepted here.','Send artwork later by email: up to two JPG/PNG images per design, 10 MB per image. We need your approval of the final proof before production.')
     .replace('For a real approved order, artwork would be sent to bilal@netbud.com.au with its order reference. Please do not email test artwork.','For the best image quality, email your artwork to orders@netbud.com.au after ordering. Include your order reference, full name and phone number, and label each design and side.')
     .replace('No registration. Payment and production remain pending approval.','Sign in with an email code. No customer password is needed. Payment does not authorise production.')
     .replace('Quoted services are reviewed separately and are not included in the amount above. No charge will be made.','Quoted services are reviewed separately. Only approved amounts are payable. Review your final total in Stripe before paying.')
     .replace('JavaScript is needed for this local checkout. The existing website enquiry forms are unchanged.','JavaScript is needed for secure checkout. You can also contact NetBud using the existing enquiry form.');
   }
   if(destination.startsWith('checkout/'))text=text.replaceAll('Test order received','Order received').replaceAll('Placing test order','Placing order').replaceAll('Place test order','Place order').replaceAll('your test order','your order');
   if(destination==='checkout/checkout.js')text=text.replace('The local checkout server is unavailable. Start node backend/local.mjs and reload.','Checkout is temporarily unavailable. Your basket has been kept. Please try again later or contact NetBud.').replace('Please use a test email ending in .test.','Use the email address verified for your account.');
   if(destination==='admin/staff-auth.js')text=text.replaceAll('/api/staging/config','/api/config');
   text=text.replaceAll('/api/staging/config','/api/config').replaceAll('Recorded in staging: ','Recorded: ');
   text=text.replaceAll('Isolated staging workspace. Synthetic orders only. Notifications remain off until the owner approves controlled testing.','NetBud staff workspace. Access is restricted to authorised staff.');
   text=text.replaceAll('Isolated staging only. Use synthetic details and owner-approved test addresses. Test payments are disabled. Real email tests require separate owner approval.','Guest checkout. Payment and order confirmation are recorded separately.');
  }
  if(environment==='production'){
   text=correctPublicText(text,destination);
   if(destination.endsWith('.html')&&!destination.startsWith('admin/'))text=publicHead(text);
  }
  return text;
 };
 function publicHead(text){
  const bootHead='<link rel="stylesheet" href="/css/intro-boot.css?v=2"><link rel="preload" as="image" href="/images/logo-symbol.svg"><link rel="preload" as="image" href="/images/logo-wordmark.svg"><script src="/js/session-intro.js?v=2"></script><script src="/js/public-arrival.js?v=2" defer></script>';
  const bootScreen='<div id="brand-boot-screen" aria-hidden="true"><div class="brand-arrival__backdrop"></div><div class="brand-arrival__flight"><img src="/images/logo-symbol.svg" width="54" height="40" alt=""></div><div class="brand-arrival__welcome"><span>Welcome to</span><img src="/images/logo-wordmark.svg" width="174" height="58" alt=""></div></div>';
  return text
   .replace(/<script[^>]+src="[^"]*brand-arrival(?:\.min)?\.js[^"]*"[^>]*><\/script>/g,'')
   .replace(/(<head[^>]*>\s*(?:<meta charset="[^"]+"\s*\/?>)?)/i,'$1'+bootHead)
   .replace('</head>','<link rel="stylesheet" href="/css/brand-arrival.min.css"><link rel="stylesheet" href="/css/public-theme.css?v=2"></head>')
   .replace(/(<body[^>]*>)/i,'$1'+bootScreen);
 }
 if(environment==='production')for(const file of manifest.filter(f=>f.path.endsWith('.html'))){const target=path.join(publicDir,file.path);const text=publicHead(await readFile(target,'utf8'));await writeFile(target,text);file.sha256=sha(text);}
 for(const [dest,source] of Object.entries(appFiles)){let data=transform(await readFile(new URL('./public/'+source,import.meta.url),'utf8'),dest);if(dest==='account/profile-validation.js'){data=(await build({entryPoints:[fileURLToPath(new URL('./public/'+source,import.meta.url))],bundle:true,format:'esm',platform:'browser',write:false,minify:true,target:'es2020'})).outputFiles[0].text;}await mkdir(path.dirname(path.join(publicDir,dest)),{recursive:true});await writeFile(path.join(publicDir,dest),data);manifest.push({path:dest,sha256:sha(data),application:true});}
 if(environment==='production'){
  const name='images/netbud-email-logo.png';
  const bytes=await readFile(new URL('./public/netbud-email-logo.png',import.meta.url));
  await mkdir(path.join(publicDir,'images'),{recursive:true});
  await writeFile(path.join(publicDir,name),bytes);
  manifest.push({path:name,sha256:sha(bytes),application:true});
 }
 const result=await build({entryPoints:[fileURLToPath(new URL('./entry.mjs',import.meta.url))],outfile:path.join(publicDir,'_worker.js'),bundle:true,format:'esm',platform:'browser',target:'es2022',metafile:true,sourcemap:false,legalComments:'none',minify:true,
  define:{__NETBUD_DIAGNOSTIC_BUILD__:JSON.stringify(diagnosticBuildId)}});
 if(Object.keys(result.metafile.inputs).some(x=>/local-admin-session|\/test\/|backup\.mjs|local\.mjs/.test(x)))throw Error('Development code in server bundle');
 await writeFile(path.join(publicDir,'_routes.json'),JSON.stringify({version:1,include:['/api/*','/admin/*','/track/*','/checkout/*','/payment/*','/account/*','/homepage-preview/*','/_worker.js','/backend/*','/docs/*'],exclude:[]}));
 const edgeFiles=['_worker.js','_routes.json'];
 const heroVersions=manifest.map(file=>heroManifest.exec(file.path)?.[1]).filter(Boolean);
 if(heroVersions.length){
  await writeFile(path.join(publicDir,'_headers'),heroVersions.map(version=>'/images/hero-animation/'+version+'/*\n  Cache-Control: public, max-age=31536000, immutable\n').join(''));
  edgeFiles.push('_headers');
 }
 for(const name of edgeFiles)manifest.push({path:name,sha256:sha(await readFile(path.join(publicDir,name))),application:true});
 await writeFile(path.join(target,'manifest.json'),JSON.stringify({environment,source:'bilalbhai/netbud-website',marketingCommit,diagnosticBuildId,files:manifest,serverModules:Object.keys(result.metafile.inputs)},null,2));
 return {target,publicDir,assets:manifest.length,manifest,diagnosticBuildId};
}
if(process.argv[1]===fileURLToPath(import.meta.url))console.log(JSON.stringify(await buildStaging(process.argv[2]),(k,v)=>k==='manifest'?undefined:v));
