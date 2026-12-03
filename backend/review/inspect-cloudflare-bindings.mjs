// READ ONLY. No deployment, settings update, secret output or response persistence.
import {fileURLToPath} from 'node:url';
import {describeFlag} from '../src/flag-shape.mjs';
const account = '5f9b0457d320a612a9ee70b75d181328';
const projectName = 'netbud-staging';
const bindingName = 'REVOLUT_SANDBOX_APPROVED';
function bindingSummary(bindings) {
 const entry = bindings?.[bindingName];
 const value = entry?.type === 'plain_text' ? entry.value : undefined;
 return {present:!!entry,bindingType:['plain_text','secret_text'].includes(entry?.type)?entry.type:'unavailable',
  valueVisible:entry?.type==='plain_text'&&typeof value==='string',...describeFlag(value),
  lookalikeBindingNamePresent:Object.keys(bindings||{}).some(key=>key!==bindingName
   && key.normalize('NFKC').replace(/[\p{Cf}]/gu,'').trim().toUpperCase()===bindingName)};
}
export async function inspectCloudflareBindings({token,fetcher=fetch}) {
 if(typeof token!=='string'||!token)throw Error('cloudflare_read_access_required');
 const base=`https://api.cloudflare.com/client/v4/accounts/${account}/pages/projects/${projectName}`;
 async function get(url) {
  let response;try{response=await fetcher(url,{method:'GET',redirect:'error',headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(10000)});}
  catch{throw Error('cloudflare_read_failed');}
  // Never include provider error payloads: they may contain sensitive metadata.
  if(!response.ok)throw Error('cloudflare_read_denied_'+response.status);
  let data;try{data=await response.json();}catch{throw Error('cloudflare_invalid_response');}
  if(data.success!==true||!data.result)throw Error('cloudflare_invalid_response');
  return data.result;
 }
 const project=await get(base);
 if(project.name!==projectName)throw Error('cloudflare_project_mismatch');
 const id=project.canonical_deployment?.id;
 if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id||''))throw Error('cloudflare_canonical_deployment_unavailable');
 const deployment=await get(base+'/deployments/'+id);
 if(deployment.id!==id||deployment.project_name!==projectName||deployment.environment!=='production')throw Error('cloudflare_deployment_mismatch');
 const production=project.deployment_configs?.production?.env_vars;
 const preview=project.deployment_configs?.preview?.env_vars;
 const active=deployment.env_vars;
 const deploymentUrl=typeof deployment.url==='string'&&/^https:\/\/[a-f0-9]{8}\.netbud-staging\.pages\.dev$/.test(deployment.url)?deployment.url:null;
 return {
  project:projectName,canonicalDeploymentId:id,canonicalDeploymentUrl:deploymentUrl,
  deploymentSucceeded:deployment.latest_stage?.status==='success',
  latestDeploymentIsCanonical:project.latest_deployment?.id===id,
  productionBindingsReturned:!!production&&typeof production==='object',
  activeBindingsReturned:!!active&&typeof active==='object',
  production:bindingSummary(production),preview:bindingSummary(preview),activeDeployment:bindingSummary(active),
  productionValueMatchesDeployment:production?.[bindingName]?.type==='plain_text'&&active?.[bindingName]?.type==='plain_text'
   && typeof production[bindingName].value==='string'&&typeof active[bindingName].value==='string'
   ? production[bindingName].value===active[bindingName].value : null
 };
}
if(process.argv[1]===fileURLToPath(import.meta.url)) {
 try{console.log(JSON.stringify(await inspectCloudflareBindings({token:process.env.CLOUDFLARE_API_TOKEN}),null,2));}
 catch(error){
  const allowed=new Set(['cloudflare_read_access_required','cloudflare_read_failed','cloudflare_invalid_response',
   'cloudflare_project_mismatch','cloudflare_canonical_deployment_unavailable','cloudflare_deployment_mismatch']);
  const message=typeof error?.message==='string'?error.message:'';
  console.error(allowed.has(message)||/^cloudflare_read_denied_[1-5]\d{2}$/.test(message)?message:'cloudflare_read_failed');
  process.exitCode=1;
 }
}
