import { ApiError } from './core.mjs';
export function mapDatabaseError(error) {
  const message=String(error?.message||'');
  for(const [name,status] of Object.entries({access_denied:403,rate_limited:429,not_found:404,idempotency_conflict:409,invalid_transition:409,invalid_product:400,invalid_delivery:400,delivery_unavailable:409,discount_unavailable:409,discount_code_exists:409,price_changed:409,quote_proposal_required:409,invalid_input:400,capacity_unavailable:503,invalid_lease:409,artwork_validation_unavailable:409,sandbox_recovery_not_ready:409,sandbox_recovery_limit:409})) if(message.includes(name)) return new ApiError(status,name);
  if(['22P02','23502','23514','22003'].includes(error?.code)) return new ApiError(400,'invalid_input');
  return new ApiError(503,'backend_unavailable');
}
export function supabaseRepository(env, fetcher=fetch) {
  const origin=new URL(env.SUPABASE_URL); if(origin.protocol!=='https:') throw new Error('HTTPS required');
  return { async rpc(name,args={}) {
    if(!/^netbud_(preview|customer_auth|customer_profile|customer_reference|customer_create|stripe|stripe_live|stripe_live_history|stripe_dispute_review|revolut|revolut_diagnostic|manual_retention|manual_retention_status|record_refund|staff_session_live|manual_proof|manual_history|maintenance|admin_read|admin_write|owner_mail|mail_templates|correct_tracking|owner_staff|staff_permissions|staff_invitation|staff_signin_removal|accept_staff_invitation|owner_export|owner_catalogue|catalogue_display|catalogue_image|owner_business|public_business|owner_discounts|discount_estimate|owner_manual_order|owner_reporting|owner_project_reporting|owner_attention|owner_proposal|owner_document|customer_document|document_payment_admin|document_instructions|owner_find|owner_contact|owner_fulfilment|owner_pickup_queue|owner_work|customer_project|otp_begin|otp_verify|guest_orders|guest_logout|catalogue|estimate|staff|rate|create|order|update|artwork|claim_mail|finish_mail|launch_(attach_otp|claim|context|finish|finish_recorded|event|bot_once|ops|reserve|retention_prepare|retention_candidates))$/.test(name)) throw new Error('Unknown operation');
    // Modern secret keys are opaque API credentials, not bearer JWTs. Let the
    // hosted gateway establish service_role from apikey; retain legacy JWT
    // compatibility only for existing deployments during key rotation.
    const headers={apikey:env.SUPABASE_SERVICE_ROLE_KEY,'Content-Type':'application/json'};
    if(!env.SUPABASE_SERVICE_ROLE_KEY?.startsWith('sb_secret_'))headers.Authorization=`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`;
    let r; try { r=await fetcher(`${origin.origin}/rest/v1/rpc/${name}`,{method:'POST',headers,body:JSON.stringify(args),signal:AbortSignal.timeout(5000)}); }
    catch { throw new ApiError(503,'backend_unavailable'); }
    // PostgREST returns 204 for this VOID RPC. Its audit write has succeeded;
    // there is deliberately no JSON body. Data-returning RPCs stay strict.
    if(r.status===204){
      if(name==='netbud_revolut_diagnostic')return null;
      throw new ApiError(503,'backend_unavailable');
    }
    let body; try { body=await r.json(); } catch { throw new ApiError(503,'backend_unavailable'); }
    if(!r.ok) throw mapDatabaseError(body); return body;
  }};
}
