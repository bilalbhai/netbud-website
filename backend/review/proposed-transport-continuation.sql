-- PROPOSED ONLY. Separate owner approval and a fresh complete negative Merchant
-- lookup are mandatory before application to netbud-staging. Never production.
-- No new intent, payment-status override, deletion or provider call.
begin;
do $patch$
declare definition text;needle text;addition text;
begin
 definition:=pg_get_functiondef('public.netbud_revolut(text,jsonb,uuid,text)'::regprocedure);
 if position('revolut_transport_resume_claimed' in definition)>0 then raise exception 'already_patched';end if;
 if position('revolut_dispatch_resume_claimed' in definition)=0 then raise exception 'missing_018_dependency';end if;
 needle:=$needle$  -- Only private, immutable, separately owner-approved evidence can permit this.$needle$;
 if position(needle in definition)=0 then raise exception 'migration_predicate_mismatch';end if;
 addition:=$body$
  -- One new claim for the same intent after confirmed pre-network Workers errors.
  if oid='a40d46d7-c5a1-4db9-8289-2756f9dbaddb'::uuid then
   select * into i from netbud.revolut_intents where id='e8cd1ab2-5d91-47b6-a754-279dca86cded' and order_id=oid for update;
   if i.id is not null and not exists(select 1 from netbud.audit where action='revolut_transport_resume_claimed' and metadata->>'intent_id'=i.id::text)
    and exists(select 1 from netbud.audit a where a.action='revolut_transport_resume_approved' and a.order_id=oid and a.metadata->>'intent_id'=i.id::text and a.created_at>now()-interval '15 minutes'
      and a.metadata->>'provider_http_status'='200' and a.metadata->>'orders_in_window'='0'
      and a.metadata->>'build'='sandbox-connection-read-20261129'
      and (a.metadata->>'diagnostic_cutoff')::timestamptz=(select max(d.created_at) from netbud.audit d where d.action='revolut_sandbox_diagnostic' and d.metadata->>'intent_id'=i.id::text)) then
    if p_actor is null or i.state<>'uncertain' or i.provider_order is not null or i.checkout_url is not null
     or i.amount_cents<>3900 or i.currency<>'AUD' or purpose<>'balance' or i.purpose<>purpose or item is not null or i.item_id is not null
     or (select count(*) from netbud.revolut_intents where order_id=oid)<>2
     or (select count(*) from netbud.audit where action='revolut_dispatch_resume_claimed' and metadata->>'intent_id'=i.id::text)<>1
     or not exists(select 1 from netbud.audit where action='revolut_sandbox_diagnostic' and metadata->>'intent_id'=i.id::text and metadata->>'error_code'='transport_error')
     or exists(select 1 from netbud.audit where action='revolut_sandbox_diagnostic' and metadata->>'intent_id'=i.id::text and metadata->>'stage' in ('provider_response','provider_order_observed','bind_failed'))
     or exists(select 1 from netbud.revolut_events where intent_id=i.id)
     or exists(select 1 from netbud.revolut_transactions where intent_id=i.id) then raise exception 'resume_evidence_changed';end if;
    insert into netbud.audit(actor,action,order_id,metadata) values(p_actor,'revolut_transport_resume_claimed',oid,jsonb_build_object('intent_id',i.id,'amount_cents',3900,'reason','One same-intent continuation after native Workers transport fix and complete negative Merchant lookup'));
    return to_jsonb(i)||'{"should_create":true,"sandbox":true}'::jsonb;
   end if;
  end if;
$body$;
 execute replace(definition,needle,addition||needle);
end $patch$;
do $$
declare i netbud.revolut_intents;cutoff timestamptz;
begin
 perform 1 from netbud.orders where id='a40d46d7-c5a1-4db9-8289-2756f9dbaddb' and test_only and status='accepted' for update;
 if not found then raise exception 'resume_precondition_changed';end if;
 select * into i from netbud.revolut_intents where id='e8cd1ab2-5d91-47b6-a754-279dca86cded' for update;
 if i.id is null or i.order_id<>'a40d46d7-c5a1-4db9-8289-2756f9dbaddb'::uuid or i.state<>'uncertain' or i.amount_cents<>3900 or i.currency<>'AUD' or i.provider_order is not null or i.checkout_url is not null
  or exists(select 1 from netbud.audit where action in ('revolut_transport_resume_approved','revolut_transport_resume_claimed') and metadata->>'intent_id'=i.id::text) then raise exception 'resume_precondition_changed';end if;
 select max(created_at) into cutoff from netbud.audit where action='revolut_sandbox_diagnostic' and metadata->>'intent_id'=i.id::text;
 if cutoff is null then raise exception 'missing_diagnostics';end if;
 insert into netbud.audit(action,order_id,metadata) values('revolut_transport_resume_approved',i.order_id,jsonb_build_object('intent_id',i.id,'amount_cents',3900,'provider_http_status',200,'orders_in_window',0,'build','sandbox-connection-read-20261129','diagnostic_cutoff',cutoff,'reason','Separate owner approval; fresh complete negative Merchant lookup required before executing this reviewed SQL'));
end $$;
commit;
