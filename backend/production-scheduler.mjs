import {runOperations} from './src/integration.mjs';
// Cron only: no public HTTP, dispatch or maintenance endpoint is exported.
export default {
 async scheduled(_event,env){
  if(env.ENVIRONMENT!=='production')throw Error('NetBud production environment required');
  try{const result=await runOperations(env);console.log(JSON.stringify({job:'netbud-production-operations',disabled:!!result.disabled,attempts:result.attempts??0}));}
  catch{throw Error('NetBud production operations failed');}
 }
};
