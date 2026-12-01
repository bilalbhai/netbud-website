// Loaded only by the production checkout. Anonymous browsing remains unrestricted.
window.NetBudCustomerCheckout=true;
(async()=>{
 const form=document.getElementById('checkout');if(!form)return;
 let verified=false;const notice=document.createElement('p'),link=document.createElement('a');link.href='/account/';link.textContent='Verify your email to place an order';notice.append(link);form.prepend(notice);
 form.addEventListener('submit',event=>{if(!verified){event.preventDefault();event.stopImmediatePropagation();link.focus();}},{capture:true});
 try{const r=await fetch('/api/customer/session',{credentials:'same-origin',cache:'no-store'});if(!r.ok)return;const data=await r.json();if(!data.authenticated)return;const email=document.getElementById('email');email.value=data.email;email.readOnly=true;verified=true;notice.textContent='Your email is verified. Order prices and availability are checked on the server.';}catch{/* The server refuses order creation without a verified customer session. */}
})();
