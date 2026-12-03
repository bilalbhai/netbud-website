-- PROPOSED ONLY. Owner approval required before hosted application.
-- Continue an explicitly approved pre-provider dispatch once; never insert an intent.
begin;
do $patch$
declare definition text; needle text; addition text;
begin
 definition:=pg_get_functiondef('public.netbud_revolut(text,jsonb,uuid,text)'::regprocedure);
 if position('revolut_dispatch_resume_claimed' in definition)>0 then raise exception 'already_patched';end if;
 needle:=$needle$  select * into i from netbud.revolut_intents where request_key=(p_data->>'key')::uuid;$needle$;
 if position(needle in definition)=0 then raise exception 'migration_predicate_mismatch';end if;
 addition:=$body$
  -- Only private, immutable, separately owner-approved evidence can permit this.
  select r.* into i from netbud.revolut_intents r where r.order_id=oid and exists(
   select 1 from netbud.audit a where a.order_id=oid and a.action='revolut_dispatch_resume_approved'
    and a.metadata->>'intent_id'=r.id::text and a.metadata->>'amount_cents'=r.amount_cents::text)
   order by r.created_at desc limit 1 for update;
  if i.id is not null and not exists(select 1 from netbud.audit where action='revolut_dispatch_resume_claimed' and metadata->>'intent_id'=i.id::text) then
   if p_actor is null or i.state<>'dispatching' or i.provider_order is not null or i.checkout_url is not null
    or i.currency<>'AUD' or i.purpose<>purpose or i.item_id is distinct from item
    or not exists(select 1 from netbud.audit where action='revolut_sandbox_diagnostic' and metadata->>'intent_id'=i.id::text and metadata->>'stage'='create_failed' and metadata->>'error_code'='backend_unavailable')
    or exists(select 1 from netbud.audit where action='revolut_sandbox_diagnostic' and metadata->>'intent_id'=i.id::text and metadata->>'stage' in ('provider_response','provider_order_observed','bind_failed'))
    or exists(select 1 from netbud.revolut_events where intent_id=i.id)
    or exists(select 1 from netbud.revolut_transactions where intent_id=i.id) then raise exception 'resume_evidence_changed';end if;
   insert into netbud.audit(actor,action,order_id,metadata) values(p_actor,'revolut_dispatch_resume_claimed',oid,jsonb_build_object('intent_id',i.id,'amount_cents',i.amount_cents,'reason','one-time continuation after confirmed pre-provider 204 adapter failure'));
   return to_jsonb(i)||'{"should_create":true,"sandbox":true}'::jsonb;
  end if;
$body$;
 execute replace(definition,needle,addition||needle);
end $patch$;
commit;
