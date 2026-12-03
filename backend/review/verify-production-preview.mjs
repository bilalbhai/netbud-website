// Public boundary checks only. No credentials, OTP delivery, order/payment
// creation, financial writes, account changes or provider webhook replay.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const origin='https://netbud-production.pages.dev';
const results=[];
async function check(path,status,{method='GET',headers={},body,source,json}={}){
 const response=await fetch(origin+path,{method,redirect:'manual',headers,...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
 assert.equal(response.status,status,path);
 if(source){const actual=Buffer.from(await response.arrayBuffer()),expected=await readFile(new URL(source,import.meta.url));assert.equal(createHash('sha256').update(actual).digest('hex'),createHash('sha256').update(expected).digest('hex'),path+' source checksum');}
 else if(json)json(await response.json());
 results.push({path,method,status,sourceMatched:source?true:undefined});
}
await Promise.all([
 check('/account/',200),
 check('/account/account.js',200,{source:'../public/customer-account.js'}),
 check('/account/account.css',200,{source:'../public/customer-account.css'}),
 check('/account/privacy/',200),
 check('/api/customer/config',200,{json:value=>{assert.equal(value.enabled,true);assert.ok(value.turnstileSiteKey);assert.equal(value.serviceRoleKey,undefined);assert.equal(value.orderingEnabled,false);assert.equal(value.paymentsEnabled,false);}}),
 check('/api/customer/session',401),
 check('/api/customer/orders',401),
 check('/api/customer/request',403,{method:'POST',headers:{Origin:'https://unapproved.example','Content-Type':'application/json'},body:{email:'synthetic@example.invalid'}}),
 check('/admin/',404),check('/checkout/',404),
 check('/api/admin/overview',503),
 check('/api/production/readiness',200,{json:value=>{assert.equal(value.ready,true);assert.equal(value.scope,'production-auth-setup');}}),
 check('/api/stripe/events',405),
 check('/api/stripe/events',401,{method:'POST',headers:{'Stripe-Signature':'invalid','Content-Type':'application/json'},body:{id:'evt_synthetic'}}),
 check('/backend/review/021_production_boundary.sql',404),check('/docs/NETBUD_OWNER_GUIDE.md',404),check('/_worker.js',404),
]);
const evidence={checkedAt:new Date().toISOString(),origin,scope:'unauthenticated boundary/source checks; no real emails or transactions',checks:results.sort((a,b)=>a.path.localeCompare(b.path)),passed:results.length};
await writeFile(new URL('../../.cache/production-acceptance-20261201-hosted.json',import.meta.url),JSON.stringify(evidence,null,2)+'\n');
console.log(JSON.stringify(evidence));
