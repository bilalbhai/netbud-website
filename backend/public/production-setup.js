window.NetBudStaff.bind(async()=>{
 await window.NetBudStaff.logout();
 document.getElementById('login-form').hidden=true;
 document.getElementById('status').textContent='Authenticator verified. This setup session has been signed out. Return to Codex for independent verification.';
},message=>{document.getElementById('status').textContent=message;});
