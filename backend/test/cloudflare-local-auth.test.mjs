import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {startReadAuthorisation} from '../review/cloudflare-read-authorisation.mjs';
function request(port,host,{method='GET',origin,body,site}={}){
 return new Promise((resolve,reject)=>{
  const data=body?.toString();
  const req=http.request({hostname:'127.0.0.1',port,path:'/authorise',method,headers:{Host:host,
   ...(origin!==undefined?{Origin:origin}:{}),...(site?{'Sec-Fetch-Site':site}:{}),
   ...(data?{'Content-Type':'application/x-www-form-urlencoded','Content-Length':Buffer.byteLength(data)}:{})}},res=>{
   const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString()}));
  });req.on('error',reject);req.end(data);
 });
}
test('credential form preserves same-origin provenance and works on either loopback host alias',async()=>{
 for(const hostname of ['127.0.0.1','localhost']){
  let calls=0;
  const auth=await startReadAuthorisation({inspect:async({token})=>{calls++;assert.equal(token,'SYNTHETIC_ONLY');return {project:'netbud-staging'};}});
  try{
   const port=Number(new URL(auth.url).port),host=hostname+':'+port;
   const page=await request(port,host);
   assert.equal(page.status,200);assert.equal(page.headers['referrer-policy'],'same-origin');
   assert.equal(page.headers['cache-control'],'no-store');assert.ok(page.headers['content-security-policy'].includes("form-action 'self'"));
   assert.ok(page.body.includes('type="password"'));
   const csrf=/name="csrf" value="([a-f0-9]{64})"/.exec(page.body)[1];
   const response=await request(port,host,{method:'POST',origin:'http://'+host,site:'same-origin',body:new URLSearchParams({csrf,token:'SYNTHETIC_ONLY'})});
   assert.equal(response.status,200);assert.equal(calls,1);assert.equal(response.body.includes('SYNTHETIC_ONLY'),false);
  }finally{await auth.close();}
 }
});
test('foreign, null, absent, cross-alias origins and bad CSRF/Host remain denied',async()=>{
 let calls=0;const auth=await startReadAuthorisation({inspect:async()=>{calls++;return {project:'netbud-staging'};}});
 try{
  const port=Number(new URL(auth.url).port),host='127.0.0.1:'+port;
  const page=await request(port,host);const csrf=/name="csrf" value="([a-f0-9]{64})"/.exec(page.body)[1];
  for(const origin of ['https://untrusted.invalid','null',undefined,'http://localhost:'+port]){
   assert.equal((await request(port,host,{method:'POST',origin,body:new URLSearchParams({csrf,token:'SYNTHETIC_ONLY'})})).status,403);
  }
  assert.equal((await request(port,'evil.localhost:'+port)).status,403);
  assert.equal((await request(port,host,{method:'POST',origin:'http://'+host,site:'cross-site',body:new URLSearchParams({csrf,token:'SYNTHETIC_ONLY'})})).status,403);
  assert.equal((await request(port,host,{method:'POST',origin:'http://'+host,body:new URLSearchParams({csrf:'wrong',token:'SYNTHETIC_ONLY'})})).status,403);
  assert.equal(calls,0);
 }finally{await auth.close();}
});
