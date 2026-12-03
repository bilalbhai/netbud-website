// Invited staff only. Tokens exist in memory; no localStorage, registration or role selection.
window.NetBudStaff=(()=>{
 let config,token=null,expires=0,preMfa=null,factor=null,botScript,restoring;
 const invitation=document.body?.dataset.production==='true'&&location.hash.match(/^#invite=([0-9a-f]{64})$/)?.[1];
 if(invitation)history.replaceState(null,'',location.pathname+location.search);
 const $=id=>document.getElementById(id);
 function clearQr(){const image=$('enrol-qr');if(image){image.removeAttribute('src');image.hidden=true;}}
 function showQr(svg){
  const image=$('enrol-qr');if(!image)return;
  // Supabase's SVGo response includes an XML declaration and generator comment.
  // Strip only inert leading metadata; never permit entities or active SVG content.
  if(typeof svg!=='string'||svg.length>100000){clearQr();return false;}
  svg=svg.replace(/^\uFEFF/,'').replace(/^\s*<\?xml\s[^?]*\?>/i,'').replace(/^(?:\s*<!--[\s\S]*?-->)+/,'').trim();
  if(!/^<svg[\s>]/i.test(svg)||/<!DOCTYPE|<!ENTITY|<\?|<script|foreignObject|(?:href|src)\s*=/i.test(svg)){clearQr();return false;}
  image.setAttribute('src','data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg));image.hidden=false;
  return true;
 }
 async function provider(path,body,jwt){
  try{
   const r=await fetch(config.supabaseUrl+'/auth/v1/'+path,{method:body?'POST':'GET',headers:{apikey:config.publishableKey,'Content-Type':'application/json',...(jwt?{Authorization:'Bearer '+jwt}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(!r.ok){
    let code;try{const v=await r.json();code=v?.error_code||v?.code;}catch{}
    if(code==='mfa_verification_failed')throw Object.assign(new Error('The authenticator code was not accepted. Enter a fresh code from your existing NetBud authenticator.'),{authCode:code});
    if(r.status===401&&jwt)throw Object.assign(new Error('Your sign-in session expired. Sign in again.'),{authCode:'pending_session_expired'});
    throw Error('rejected');
   }
   // Supabase logout may succeed with no response body. No other Auth operation
   // may treat an empty response as a token, factor or MFA verification result.
   if(r.status===204&&path==='logout?scope=local')return null;
   const v=await r.json();if(!v||typeof v!=='object'||Array.isArray(v))throw Error('invalid response');return v;
  }catch(error){if(['mfa_verification_failed','pending_session_expired'].includes(error.authCode))throw error;throw Error('Authentication could not be completed. Check your details or contact the owner.');}
 }
 async function bot(){
  if(!config?.turnstileSiteKey)throw Error('Security verification is not configured.');
  if(!window.turnstile)await(botScript ||=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';s.onload=resolve;s.onerror=()=>{botScript=null;reject(Error('Security verification is temporarily unavailable.'));};document.head.append(s);}));
  const box=$('staff-bot');if(!box)throw Error('Security verification is temporarily unavailable.');box.replaceChildren();
  return new Promise((resolve,reject)=>{let widget,done=false;const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);if(widget!==undefined)window.turnstile.remove(widget);box.replaceChildren();error?reject(Error(error)):resolve(value);};const timer=setTimeout(()=>finish('Security verification expired. Please try again.'),120000);widget=window.turnstile.render(box,{sitekey:config.turnstileSiteKey,action:'staff_login',callback:value=>finish(null,value),'error-callback':()=>finish('Security verification failed. Please try again.'),'expired-callback':()=>finish('Security verification expired. Please try again.')});});
 }
 async function loadConfig(){
  if(config)return config;
  try{
   const r=await fetch('/api/staging/config',{cache:'no-store',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('unavailable');
   const v=await r.json();if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(v?.supabaseUrl)||typeof v.publishableKey!=='string'||!v.publishableKey||typeof v.turnstileSiteKey!=='string'||!v.turnstileSiteKey)throw Error('invalid');
   config=v;return config;
  }catch{throw Error('Staff authentication is not configured or is temporarily unavailable. Please try again.');}
 }
 function clear(){token=null;expires=0;preMfa=null;factor=null;clearQr();if($('enrol-secret'))$('enrol-secret').textContent='';if($('staff-code'))$('staff-code').value='';}
 async function session(method='GET',body){const r=await fetch('/api/staff-session',{method,credentials:'same-origin',cache:'no-store',headers:body?{'Content-Type':'application/json'}:{},...(body?{body:JSON.stringify(body)}:{})});if(!r.ok){const error=Object.assign(Error(r.status===401?'Sign in to continue.':'Your session is temporarily unavailable. Please try again.'),{status:r.status});throw error;}const v=await r.json();if(method!=='DELETE'){if(typeof v.access_token!=='string'||!Number.isFinite(v.expires_in))throw Error('Session unavailable.');token=v.access_token;expires=Date.now()+v.expires_in*1000;}return v;}
 async function restore(){if(!restoring)restoring=session().finally(()=>{restoring=null;});return restoring;}
 return {
 token(){if(Date.now()>=expires){token=null;return null;}return token;},
 async accessToken(){if(!token||expires<=Date.now()+60000)await restore();return token;},
 async logout(){try{if(!token||expires<=Date.now()+60000)await restore();await session('DELETE');}finally{clear();}},
 bind(onReady,say){
  const email=$('staff-email'),password=$('staff-password'),button=$('login-button'),form=$('login-form');
  const otpLabel=document.createElement('label'),otp=document.createElement('input');
  otpLabel.textContent='Email verification code';otpLabel.hidden=true;otp.id='staff-email-otp';otp.inputMode='numeric';otp.autocomplete='one-time-code';otp.pattern='[0-9]{6}';otp.maxLength=6;otpLabel.append(otp);form.insertBefore(otpLabel,$('staff-code-section'));
  const resend=document.createElement('button');resend.type='button';resend.hidden=true;resend.textContent='Resend email code';form.insertBefore(resend,button);
  let emailMode=Boolean(invitation),codeSent=false,nextSend=0;
  async function sendInviteCode(){
   if(Date.now()<nextSend)throw Error('Wait 60 seconds before requesting another code.');
   nextSend=Date.now()+60000;
   const captchaToken=await bot();
   await provider('otp',{email:email.value.trim(),create_user:Boolean(invitation),gotrue_meta_security:{captcha_token:captchaToken}});
   codeSent=true;email.readOnly=true;otpLabel.hidden=false;otp.required=true;resend.hidden=false;button.textContent='Verify email code';otp.focus();
   say('Enter the six-digit code sent to your invited email address.');
  }
  const applyMode=()=>{
   password.hidden=emailMode;password.disabled=emailMode;
   const label=form.querySelector('label[for="staff-password"]');if(label)label.hidden=emailMode;
   button.textContent=emailMode?'Send email code':'Continue securely';
  };
  if(document.body?.dataset.production==='true'){
   resend.onclick=async()=>{resend.disabled=true;try{await sendInviteCode();}catch(error){say(error.message);}finally{resend.disabled=false;}};
   if(!invitation){
    const toggle=document.createElement('button');toggle.type='button';toggle.textContent='Use an email code';form.append(toggle);
    toggle.onclick=()=>{
     clear();emailMode=!emailMode;codeSent=false;email.readOnly=false;otp.value='';otp.required=false;otpLabel.hidden=true;resend.hidden=true;
     $('staff-code-section').hidden=true;$('staff-code').required=false;
     toggle.textContent=emailMode?'Use my password':'Use an email code';applyMode();email.focus();
    };
   }
   if(invitation)applyMode();
  }
  const remember=document.createElement('label'),checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.id='staff-remember';checkbox.checked=true;remember.append(checkbox,document.createTextNode(' Remember me on this device'));$('login-form').insertBefore(remember,$('login-button'));
  if(invitation)say('Sign in with the email address that received the staff invitation.');
  else{
   form.hidden=true;say('Restoring your secure session…');
   loadConfig().then(()=>restore()).then(()=>onReady()).catch(error=>{if(error.status!==401)say(error.message);else say('Sign in securely.');}).finally(()=>{form.hidden=false;});
  }
  $('login-form').onsubmit=async e=>{
   e.preventDefault();$('login-button').disabled=true;
   try{
    await loadConfig();
    if(!preMfa){
     if(emailMode&&!codeSent){await sendInviteCode();return;}
     const captchaToken=await bot();
     const suppliedPassword=password.value;password.value='';
     const v=emailMode
      ?await provider('verify',{email:email.value.trim(),token:otp.value.trim(),type:'email',gotrue_meta_security:{captcha_token:captchaToken}})
      :await provider('token?grant_type=password',{email:email.value.trim(),password:suppliedPassword,gotrue_meta_security:{captcha_token:captchaToken}});
     preMfa=v.access_token;
     if(typeof preMfa!=='string')throw Error('Authentication failed.');
     const user=await provider('user',null,preMfa),factors=Array.isArray(user.factors)?user.factors:[];
     factor=factors.find(x=>x.factor_type==='totp'&&x.status==='verified')?.id;
     if(!factor){
      const pending=factors.filter(x=>x.factor_type==='totp'&&x.status==='unverified');
      if(pending.length>1)throw Error('More than one pending authenticator exists. Contact the owner to review them; none has been changed.');
      factor=pending[0]?.id;
     }
     if(!factor){const enrol=await provider('factors',{factor_type:'totp',friendly_name:'NetBud staff'},preMfa);factor=enrol.id;if(!enrol.totp?.secret)throw Error('Could not prepare TOTP enrollment.');$('enrol-secret').textContent='Add a new NetBud entry in your authenticator. Manual setup key (time based): '+enrol.totp.secret;showQr(enrol.totp.qr_code);}
     otp.value='';otpLabel.hidden=true;otp.required=false;resend.hidden=true;password.disabled=true;email.readOnly=true;button.textContent='Verify authenticator code';$('staff-code-section').hidden=false;$('staff-code').required=true;$('staff-code').focus();say('Enter the six-digit code from your authenticator.');return;
    }
    const challenge=await provider('factors/'+encodeURIComponent(factor)+'/challenge',{},preMfa);
    const v=await provider('factors/'+encodeURIComponent(factor)+'/verify',{challenge_id:challenge.id,code:$('staff-code').value.trim()},preMfa);
    $('staff-code').value='';$('enrol-secret').textContent='';clearQr();if(typeof v.access_token!=='string'||!v.access_token||!Number.isFinite(v.expires_in)||v.expires_in<=0)throw Error('MFA verification failed.');
    await session('POST',{access_token:v.access_token,refresh_token:v.refresh_token,expires_in:v.expires_in,remember:$('staff-remember').checked,...(invitation?{invitation}:{})});preMfa=null;factor=null;password.disabled=emailMode;email.readOnly=false;await onReady();
   }catch(error){
    if(preMfa&&factor&&error.authCode!=='pending_session_expired'){$('staff-code').value='';$('staff-code').focus();say(error.message);}
    else{clear();password.disabled=emailMode;email.readOnly=codeSent;button.textContent=emailMode?(codeSent?'Verify email code':'Send email code'):'Continue securely';otpLabel.hidden=!codeSent;otp.required=codeSent;resend.hidden=!codeSent;$('staff-code-section').hidden=true;$('staff-code').required=false;say(error.message);}
   }
   finally{$('login-button').disabled=false;}
  };
 },
 };
})();
