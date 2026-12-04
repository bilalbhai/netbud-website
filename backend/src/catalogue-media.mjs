import {fail} from './core.mjs';

const limit=1024*1024;
const contentTypes=new Set(['image/jpeg','image/png','image/webp']);
const signature=(array,offset,pattern)=>pattern.every((value,index)=>array[offset+index]===value);

export function catalogueImageType(bytes){
 if(signature(bytes,0,[255,216,255])&&signature(bytes,bytes.length-2,[255,217]))return 'image/jpeg';
 if(signature(bytes,0,[137,80,78,71,13,10,26,10])&&signature(bytes,12,[73,72,68,82])&&signature(bytes,bytes.length-8,[73,69,78,68,174,66,96,130])){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const width=view.getUint32(16),height=view.getUint32(20);
  if(width>0&&width<=1600&&height>0&&height<=1600)return 'image/png';
 }
 if(bytes.length>=20&&signature(bytes,0,[82,73,70,70])&&signature(bytes,8,[87,69,66,80])){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(view.getUint32(4,true)===bytes.length-8&&signature(bytes,12,[86,80,56])&&[32,76,88].includes(bytes[15]))return 'image/webp';
 }
 return null;
}

export function catalogueMedia(env,fetcher=fetch){
 const key=env.SUPABASE_SERVICE_ROLE_KEY;
 const headers={apikey:key,...(key?.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+key})};
 const origin=env.SUPABASE_URL+'/storage/v1/object/';
 async function asset(method,id,options={},authenticated=false){
  const result=await fetcher(origin+(authenticated?'authenticated/':'')+'netbud-catalogue/'+id,{...options,method,
   headers:{...headers,...options.headers},redirect:'error',signal:AbortSignal.timeout(10000)});
  return result;
 }
 return {
  async upload(request){
   const type=request.headers.get('content-type');
   if(!contentTypes.has(type)||!request.body)fail(415,'invalid_catalogue_image');
   const reader=request.body.getReader();
   const bytes=new Uint8Array(limit);
   let size=0;
   for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    if(size+value.length>limit){await reader.cancel();fail(413,'invalid_catalogue_image');}
    bytes.set(value,size);size+=value.length;
   }
   const data=bytes.subarray(0,size);
   if(catalogueImageType(data)!==type)fail(400,'invalid_catalogue_image');
   const id=crypto.randomUUID();
   const result=await asset('POST',id,{headers:{'Content-Type':type},body:data});
   if(!result.ok)fail(503,'image_storage_unavailable');
   return {id,path:'/api/shop-images/'+id};
  },
  async download(id,isPublic=false){
   const result=await asset('GET',id,{},true);
   if(result.status===404)fail(404,'not_found');
   const type=result.headers.get('content-type');
   if(!result.ok||!contentTypes.has(type))fail(503,'image_storage_unavailable');
   return new Response(result.body,{headers:{'Content-Type':type,'X-Content-Type-Options':'nosniff',
    'Cache-Control':isPublic?'public, max-age=300':'no-store','Content-Security-Policy':"default-src 'none'"}});
  }
 };
}
