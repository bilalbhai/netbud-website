// Owner-only callers provide a trusted database intent. Every upstream call is GET.
export async function inspectSandboxIntent(provider,intent,now=Date.now()) {
 const created=Date.parse(intent.created_at);
 if(!Number.isFinite(created)||created>now||!Number.isSafeInteger(intent.amount_cents))throw Error('Invalid trusted intent');
 const result={sandbox:true,read_only:true,complete:false,http_status:null,provider_requests:0,matching_orders:[],unlinked_amount_candidates:0};
 const errors={unauthenticated:'Authentication failed',forbidden:'Access denied',invalid_request:'Invalid request',not_found:'Not found',rate_limit_exceeded:'Rate limited'};
 async function get(path){
  result.provider_requests++;
  let r;
  try{r=await provider.fetcher('https://sandbox-merchant.revolut.com/api/'+path,{method:'GET',redirect:'manual',headers:{Authorization:'Bearer '+provider.key,'Revolut-Api-Version':'2026-10-06'},signal:AbortSignal.timeout(5000)});}
  catch{result.outcome='transport_error';return null;}
  result.http_status=r.status;
  // Bound the body and never return raw provider JSON/messages/customer data.
  let raw='';const reader=r.body?.getReader();
  if(reader){let bytes=0;const decoder=new TextDecoder();while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>1048576){await reader.cancel();result.outcome='response_too_large';return null;}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}
  let data;try{data=JSON.parse(raw);}catch{result.outcome='invalid_provider_json';return null;}
  if(!r.ok){result.outcome='provider_read_rejected';result.error_code=Object.hasOwn(errors,data?.code)?data.code:'provider_error';result.error_message=errors[result.error_code]||'Provider rejected the read-only request; raw response withheld';return null;}
  return data;
 }
 try{
  const params=new URLSearchParams({from:new Date(created-60000).toISOString(),to:new Date(now).toISOString(),limit:'100'});
  const data=await get('orders?'+params);if(!data)return result;
  if(!Array.isArray(data.orders)){result.outcome='unexpected_response_shape';return result;}
  if(data.orders.length>=100||data.has_more||data.next_cursor||data.next){result.outcome='incomplete_page';return result;}
  result.orders_in_window=data.orders.length;
  for(let order of data.orders){
   const id=order?.id;
   if(typeof id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)){result.outcome='invalid_provider_reference';return result;}
   if(!order.metadata){
    if(result.provider_requests>=11){result.outcome='detail_limit_reached';return result;}
    order=await get('orders/'+id);if(!order)return result;
    if(order.id!==id){result.outcome='provider_reference_mismatch';return result;}
   }
   if(order.metadata?.netbud_payment_intent===intent.id){
    result.matching_orders.push({id,state:['pending','processing','authorised','completed','failed','cancelled','refunded'].includes(order.state)?order.state:'unknown',expected_amount_and_currency:order.amount===intent.amount_cents&&order.currency==='AUD',has_checkout_url:typeof order.checkout_url==='string'});
   }else if(!order.metadata?.netbud_payment_intent&&order.amount===intent.amount_cents&&order.currency==='AUD')result.unlinked_amount_candidates++;
  }
  result.complete=result.unlinked_amount_candidates===0;
  result.outcome=result.matching_orders.length?'matching_order_found':result.complete?'no_matching_order_in_window':'unlinked_candidate_requires_review';
  return result;
 }catch{result.outcome='read_failed';return result;}
}
