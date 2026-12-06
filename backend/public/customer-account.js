import {initialiseDashboard,renderDashboard,clearDashboard,openSection,showLinkedDocument} from './dashboard.js';
import {mountPhoneInputs} from './phone-input.js';
import {validateCustomerProfile,normalisePhone} from './profile-validation.js';
(() => {
 const $=id=>document.getElementById(id),money=v=>new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(v/100);
 const errors={invalid_profile:'Please check your contact details.',registration_details_required:'Your registration details expired. Complete the form and request a new code.',customer_login_unavailable:'Customer sign-in is not available yet. You can keep browsing.',email_delivery_unavailable:'We could not request your code. Please try again later.',rate_limited:'Too many attempts. Please wait before trying again.',invalid_or_expired_code:'That code is incorrect, expired or already used. Use the newest code or request a new one.',invalid_code:'Enter the six-digit code from your email.',email_verification_required:'Please verify your email to continue.',access_denied:'This account cannot use customer sign-in.',origin_denied:'Your request could not be verified. Refresh and try again.',bot_verification_required:'Security verification could not be completed. Please try again.'};
 let busy=false,config=null,retryAt=0,page=0,scriptPromise,requestedEmail=null,requestedMode='login';
 const fields={signup:{first_name:'first-name',last_name:'last-name',phone:'signup-phone',email:'signup-email'},profile:{first_name:'profile-first',last_name:'profile-last',phone:'profile-phone',email:'profile-email'}},touched=new Set();
 const details=kind=>Object.fromEntries(Object.entries(fields[kind]).map(([key,id])=>[key,key==='phone'?(normalisePhone($(id).value,$(id).dataset.country||'AU')||$(id).value):$(id).value]));
 function showErrors(kind,problems,all=false){for(const [key,id] of Object.entries(fields[kind])){const el=$(id+'-error');if(!el)continue;const message=(all||touched.has(id))?problems[key]||'':'';el.textContent=message;$(id).setAttribute('aria-invalid',String(Boolean(message)));}}
 const loginError=()=>validateCustomerProfile({email:$('email').value}).errors.email;
 function fillProfile(value){$('profile-reminder').hidden=Boolean(value?.complete);for(const [key,id] of Object.entries(fields.profile)){$(id).value=value?.[key]||'';if(key==='phone')$(id).dispatchEvent(new Event('phone:refresh'));}$('profile-prompt').textContent=value?.complete?'Keep your contact details up to date.':'Complete your contact details using this existing account. Your orders and sign-in stay the same.';controls();}
 const say=s=>$('status').textContent=s;
 function controls(){$('send').disabled=busy||!config||Date.now()<retryAt||Boolean(loginError());$('signup-send').disabled=busy||!config||Date.now()<retryAt||!validateCustomerProfile(details('signup')).valid;$('profile-save').disabled=busy||!config||!validateCustomerProfile(details('profile')).valid;$('verify').disabled=busy;$('logout').disabled=busy;}
 async function api(path,data){let r;try{r=await fetch('/api/customer/'+path,{method:data?'POST':'GET',credentials:'same-origin',cache:'no-store',headers:data?{'Content-Type':'application/json'}:{},...(data?{body:JSON.stringify(data)}:{})});}catch{throw Error('Connection unavailable. Your details have been kept. Please try again.');}const v=await r.json();if(!r.ok){if(v.fields)showErrors(path==='profile'?'profile':'signup',v.fields,true);throw Error(errors[v.error]||'This request could not be completed. Please try again later.');}if(path==='session'||path==='profile')fillProfile({email:v.email,...v.profile});return v;}
 async function work(fn){if(busy)return;busy=true;controls();try{await fn();}catch(e){say(e.message);}finally{busy=false;controls();}}
 async function bot(){
  if(!window.turnstile)await (scriptPromise ||=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';s.onload=resolve;s.onerror=()=>{scriptPromise=null;reject(Error('Security verification unavailable. Please try again.'));};document.head.append(s);}));
  return new Promise((resolve,reject)=>{let widget,ended=false;const finish=(error,value)=>{if(ended)return;ended=true;clearTimeout(timer);if(widget!==undefined)window.turnstile.remove(widget);$('bot').replaceChildren();error?reject(Error(error)):resolve(value);};const timer=setTimeout(()=>finish('Security verification expired. Please try again.'),120000);widget=window.turnstile.render($('bot'),{sitekey:config.turnstileSiteKey,action:'customer_login',callback:token=>finish(null,token),'error-callback':()=>finish('Security verification failed. Please try again.'),'expired-callback':()=>finish('Security verification expired. Please try again.')});});
 }
 function p(parent,text){const el=document.createElement('p');el.textContent=text;parent.append(el);}
 async function load(){
  const s=await api('session');
  $('identity').textContent=s.email;$('signin').hidden=true;$('account').hidden=false;
  $('auth-shell').hidden=true;$('auth-intro').hidden=true;$('checkout-link').hidden=!config.orderingEnabled;$('code').value='';
  const link=/^#document=([a-f0-9-]{36})$/i.exec(location.hash);
  const [data,websiteProjects,documents,linked]=await Promise.all([
   api('orders?page='+page),api('project-list').catch(()=>[]),api('documents').catch(()=>[]),
   link?api('documents?id='+encodeURIComponent(link[1])).catch(()=>null):null,
  ]);
  const settings={config,work,api,reload:load,profile:s.profile,websiteProjects,documents};
  renderDashboard(data.orders,settings);
  $('previous').hidden=page===0;$('next').hidden=data.orders.length<20;
  $('account-pagination').hidden=page===0&&data.orders.length<20;$('page-number').textContent='Orders · page '+(page+1);
  if(linked)showLinkedDocument(linked,{work,cardAvailable:config.paymentsEnabled,showPayments:()=>work(async()=>{
   const selected=await api('orders?order='+encodeURIComponent(linked.order_id));
   renderDashboard(selected.orders,settings);$('account-pagination').hidden=true;openSection('payments');
  })});
  say(link&&!linked?'This document is unavailable. Sign in with the email used for the order.':'Signed in securely.');
 }
 function mode(signup){$('email-form').hidden=signup;$('signup-form').hidden=!signup;$('choose-login').setAttribute('aria-pressed',String(!signup));$('choose-signup').setAttribute('aria-pressed',String(signup));$('code-form').hidden=true;$('code').value='';requestedEmail=null;say(signup?'Complete your details, then verify your email.':'Enter your email to receive a login code.');controls();}
 $('choose-login').onclick=()=>mode(false);$('choose-signup').onclick=()=>mode(true);
 for(const kind of ['signup','profile'])for(const id of Object.values(fields[kind]))for(const event of ['input','blur'])$(id).addEventListener(event,()=>{touched.add(id);showErrors(kind,validateCustomerProfile(details(kind)).errors);controls();});
 $('email').addEventListener('input',()=>{$('login-email-error').textContent=loginError()||'';controls();});$('email').addEventListener('blur',()=>{$('login-email-error').textContent=loginError()||'';});
 async function requestCode(kind,email,registration){say('Requesting your code…');const captchaToken=await bot();await api('request',{email,mode:kind,captchaToken,...(registration?{profile:registration}:{})});requestedEmail=email;requestedMode=kind;retryAt=Date.now()+60000;$('code-form').hidden=false;$('code-help').textContent='Enter the newest code sent to '+email+'. It expires in five minutes.';say('If eligible, your six-digit code will arrive by email.');$('code').focus();}
 $('email-form').addEventListener('submit',e=>{e.preventDefault();if(!config||Date.now()<retryAt||loginError()){$('login-email-error').textContent=loginError()||'';return;}work(()=>requestCode('login',$('email').value.trim().toLowerCase()));});
 $('signup-form').addEventListener('submit',e=>{e.preventDefault();const checked=validateCustomerProfile(details('signup'));showErrors('signup',checked.errors,true);if(!config||Date.now()<retryAt||!checked.valid)return;const {email,...registration}=checked.value;work(()=>requestCode('signup',email,registration));});
 $('code-form').addEventListener('submit',e=>{e.preventDefault();if(!requestedEmail){say('Request your email code first.');return;}work(async()=>{await api('verify',{email:requestedEmail,mode:requestedMode,code:$('code').value});page=0;await load();});});
 $('profile-form').addEventListener('submit',e=>{e.preventDefault();const checked=validateCustomerProfile(details('profile'));showErrors('profile',checked.errors,true);if(!checked.valid)return;const {email,...value}=checked.value;work(async()=>{await api('profile',value);say('Your contact details have been saved.');});});
 $('logout').addEventListener('click',()=>work(async()=>{await api('logout',{});$('account').hidden=true;$('signin').hidden=false;$('code-form').hidden=true;clearDashboard();fillProfile({});$('auth-shell').hidden=false;$('auth-intro').hidden=false;$('identity').textContent='';$('code').value='';say('Signed out securely.');}));
 $('previous').addEventListener('click',()=>work(async()=>{page=Math.max(0,page-1);await load();}));$('next').addEventListener('click',()=>work(async()=>{page++;await load();}));
 setInterval(controls,1000);window.addEventListener('pagehide',()=>{$('code').value='';});
 async function restoreAccount(){
  $('signin').hidden=true;say('Restoring your secure session…');
  try{config=await api('config');await load();}
  catch(e){$('signin').hidden=false;say(e.message);}
  controls();
 }
 mountPhoneInputs();initialiseDashboard();$('refresh-orders').onclick=()=>work(load);
 window.addEventListener('hashchange',()=>{
  if(/^#document=[a-f0-9-]{36}$/i.test(location.hash)&&!$('account').hidden)work(load);
 });
 restoreAccount();
})();
