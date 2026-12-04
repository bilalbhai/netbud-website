import {fail,uuid} from './core.mjs';

export function staffSigninRemoval(env,fetcher=fetch){
 const key=env.SUPABASE_SERVICE_ROLE_KEY;
 const auth=new URL('/auth/v1/admin/users/',env.SUPABASE_URL);
 const headers={apikey:key,...(key?.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+key})};
 return async id=>{
  const url=new URL(uuid(id),auth);
  try{
   const identity=await fetcher(url,{method:'GET',headers,redirect:'error',signal:AbortSignal.timeout(5000)});
   if(!identity.ok)fail(503,'staff_removal_unavailable');
   const details=await identity.json();
   const user=details?.user??details;
   if(user?.id!==id||user.deleted_at)fail(503,'staff_removal_unavailable');
   const result=await fetcher(url,{method:'DELETE',headers:{...headers,'Content-Type':'application/json'},
    body:JSON.stringify({should_soft_delete:true}),redirect:'error',signal:AbortSignal.timeout(10000)});
   if(!result.ok)fail(503,'staff_removal_unavailable');
  }catch{fail(503,'staff_removal_unavailable');}
 };
}
