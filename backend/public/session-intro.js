// Functional, anonymous browser-session marker. No authentication or tracking identifier.
(function(){
 'use strict';var path=location.pathname;if(/^\/(admin|api)(\/|$)/.test(path))return;
 window.NetBudIntroReady=(async function(){
  function claim(){if(document.hidden||matchMedia('(prefers-reduced-motion: reduce)').matches||document.cookie.split(';').some(function(c){return c.trim()==='netbud_intro_seen=1';}))return false;
   var domain=/(^|\.)netbud\.com\.au$/.test(location.hostname)?'; Domain=netbud.com.au':'';
   document.cookie='netbud_intro_seen=1; Path=/; SameSite=Lax'+domain+(location.protocol==='https:'?'; Secure':'');
   window.__netbudIntroClaimed=true;document.documentElement.classList.add('brand-boot');window.__netbudBootTimer=setTimeout(function(){document.documentElement.classList.remove('brand-boot');window.__netbudBootExpired=true;},8000);return true;
  }
  if(navigator.locks)return navigator.locks.request('netbud-intro-session',function(){return claim();});return claim();
 })();
 window.addEventListener('pageshow',function(e){if(e.persisted)document.documentElement.classList.remove('brand-boot');});
}());
