// Owner-operated loopback credential injection. No token files, URLs, logs or env changes.
import http from 'node:http';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {inspectCloudflareBindings} from './inspect-cloudflare-bindings.mjs';
const escapeHtml=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const errors=new Set(['cloudflare_read_access_required','cloudflare_read_failed','cloudflare_invalid_response',
 'cloudflare_project_mismatch','cloudflare_canonical_deployment_unavailable','cloudflare_deployment_mismatch']);
export async function startReadAuthorisation({inspect=inspectCloudflareBindings,onResult=async()=>{},port=0}={}) {
 if(!Number.isInteger(port)||port<0||port>65535)throw Error('Invalid local authorisation port');
 const csrf=randomBytes(32).toString('hex');let busy=false,finished=false,origin;
 const page=content=>`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>NetBud Cloudflare read access</title><style>body{font:17px system-ui;max-width:650px;margin:50px auto;padding:24px;background:#f8f6f2;color:#202024}input,button{font:inherit;padding:14px;margin:12px 0;box-sizing:border-box;width:100%}button{background:#ed6953;border:0;border-radius:12px;cursor:pointer}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style><main>${content}</main></html>`;
 const server=http.createServer(async(req,res)=>{
  // A no-referrer policy can make a browser's navigation-form POST Origin
  // serialize as null. Keep same-origin form provenance without cross-site referrers.
  res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','same-origin');
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  const reply=(status,content)=>{res.writeHead(status,{'Content-Type':'text/html; charset=utf-8'});res.end(page(content));};
  try{
   const host=typeof req.headers.host==='string'?req.headers.host.toLowerCase():'';
   const port=new URL(origin).port;
   if(![`127.0.0.1:${port}`,`localhost:${port}`].includes(host))return reply(403,'Invalid local host.');
   const requestOrigin='http://'+host;
   const requestUrl=new URL(req.url,requestOrigin);
   if(requestUrl.origin!==requestOrigin)return reply(403,'Invalid local target.');
   const path=requestUrl.pathname;
   if(req.method==='GET'&&path==='/authorise')return reply(200,finished?'<h1>Read-only comparison complete</h1><p>Return to Codex. No Cloudflare settings were changed.</p>':`<h1>Allow NetBud read-only diagnosis</h1><p>This page runs only on your computer. Codex will perform two Cloudflare GET requests for netbud-staging, then inspect the sanitised result.</p><p>Use a token with <strong>Account → Cloudflare Pages → Read only</strong>, scoped to your NetBud account. No Write permission is needed.</p><p>If needed, <a href="https://dash.cloudflare.com/profile/api-tokens" target="_blank" rel="noopener noreferrer">create the read-only token in Cloudflare</a>, then return here. Never paste it into chat.</p><form method="post" action="/authorise" autocomplete="off"><input type="hidden" name="csrf" value="${csrf}"><label for="token">Pages Read-only API token</label><input id="token" name="token" type="password" autocomplete="off" spellcheck="false" required><button>Authorise the read-only comparison</button></form><p>The token is used in memory only. It is not saved, printed, put in a URL or added to environment variables. Only sanitised results are retained.</p>`);
   if(req.method!=='POST'||path!=='/authorise')return reply(404,'Not found.');
   // Match the actual requested alias, never a broad localhost-prefix allowlist.
   // Null/missing origins, foreign origins and cross-alias POSTs remain denied.
   if(req.headers.origin!==requestOrigin||req.headers['sec-fetch-site']==='cross-site')return reply(403,'Local origin required.');
   if(!req.headers['content-type']?.startsWith('application/x-www-form-urlencoded'))return reply(415,'Form submission required.');
   if(busy||finished)return reply(409,'A comparison is already running or complete.');
   const chunks=[];let size=0;
   for await(const chunk of req){size+=chunk.length;if(size>8192)return reply(413,'Form too large.');chunks.push(chunk);}
   const bytes=Buffer.concat(chunks);const form=new URLSearchParams(bytes.toString('utf8'));bytes.fill(0);
   const supplied=Buffer.from(form.get('csrf')||'');const expected=Buffer.from(csrf);
   if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return reply(403,'Local form verification failed.');
   let token=form.get('token');form.delete('token');
   if(typeof token!=='string'||!token)return reply(400,'Token required.');
   busy=true;
   try{
    const result=await inspect({token});token=null;
    await onResult(result);finished=true;
    return reply(200,'<h1>Read-only comparison complete</h1><p>The sanitised result is ready for Codex to inspect. No settings or deployments changed. Return to Codex.</p>');
   }catch(error){
    const code=errors.has(error?.message)||/^cloudflare_read_denied_[1-5]\d{2}$/.test(error?.message||'')?error.message:'cloudflare_read_failed';
    return reply(502,`<h1>Read access did not complete</h1><p>${escapeHtml(code)}</p><p>No changes were made. Return to Codex with this error code only; never share your token.</p>`);
   }finally{token=null;busy=false;}
  }catch{return reply(503,'Local read-only authorisation failed. No changes were made.');}
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
 origin='http://127.0.0.1:'+server.address().port;
 return {url:origin+'/authorise',close:()=>new Promise(resolve=>server.close(resolve))};
}
if(process.argv[1]===fileURLToPath(import.meta.url)) {
 await mkdir(new URL('../../.cache/full-launch/',import.meta.url),{recursive:true});
 const auth=await startReadAuthorisation({port:process.argv[2]===undefined?0:Number(process.argv[2]),onResult:async result=>{
  await writeFile(new URL('../../.cache/full-launch/cloudflare-binding-comparison.json',import.meta.url),JSON.stringify(result,null,2));
  await writeFile(new URL('../../.cache/full-launch/cloudflare-read-status.json',import.meta.url),'{"state":"complete"}');
 }});
 await writeFile(new URL('../../.cache/full-launch/cloudflare-read-status.json',import.meta.url),'{"state":"waiting_for_authorisation"}');
 console.log(JSON.stringify({localAuthorisationUrl:auth.url}));
 setTimeout(()=>auth.close(),60*60*1000).unref();
}
