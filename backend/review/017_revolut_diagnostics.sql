-- Staging only. Additive diagnostics; no payment confirmations or order creation.
begin;
create function public.netbud_revolut_diagnostic(p_intent uuid,p_stage text,p_http_status integer default null,p_error_code text default null,p_provider_order uuid default null,p_url_allowed boolean default null) returns void
language plpgsql security definer set search_path='' as $$
declare oid uuid;
begin
 if p_stage is null or p_stage not in ('create_started','provider_response','provider_order_observed','validation_failed','create_failed','bind_failed')
  or (p_http_status is not null and p_http_status not between 100 and 599)
  or (p_error_code is not null and p_error_code not in ('transport_timeout','transport_error','invalid_json','provider_rejected','provider_outcome_uncertain','invalid_provider_reference','invalid_provider_response','backend_unavailable','binding_failed')) then raise exception 'invalid_input';end if;
 select i.order_id into oid from netbud.revolut_intents i join netbud.orders o on o.id=i.order_id where i.id=p_intent and o.test_only;
 if oid is null then raise exception 'access_denied';end if;
 perform 1 from netbud.orders where id=oid for update;
 if (select count(*) from netbud.audit where action='revolut_sandbox_diagnostic' and metadata->>'intent_id'=p_intent::text)>=24 then raise exception 'capacity_unavailable';end if;
 insert into netbud.audit(action,order_id,metadata) values('revolut_sandbox_diagnostic',oid,jsonb_strip_nulls(jsonb_build_object('intent_id',p_intent,'stage',p_stage,'http_status',p_http_status,'error_code',p_error_code,'provider_order',p_provider_order,'checkout_url_allowed',p_url_allowed)));
end $$;
revoke all on function public.netbud_revolut_diagnostic(uuid,text,integer,text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.netbud_revolut_diagnostic(uuid,text,integer,text,uuid,boolean) to service_role;

-- One replacement attempt for this explicitly approved synthetic recovery.
-- An immutable authorisation audit entry activates the guard. Never auto-reset it.
create function netbud.limit_revolut_recovery() returns trigger language plpgsql set search_path='' as $$
declare previous_intent uuid;
begin
 select (metadata->>'intent_id')::uuid into previous_intent from netbud.audit where order_id=new.order_id and action='revolut_uncertain_closed_no_provider' order by id desc limit 1;
 if previous_intent is not null then
  perform 1 from netbud.orders where id=new.order_id for update;
  if not exists(select 1 from netbud.audit where order_id=new.order_id and action='revolut_recovery_build_verified') then raise exception 'sandbox_recovery_not_ready';end if;
  if exists(select 1 from netbud.revolut_intents where order_id=new.order_id and id<>previous_intent) then raise exception 'sandbox_recovery_limit';end if;
 end if;
 return new;
end $$;
revoke all on function netbud.limit_revolut_recovery() from public,anon,authenticated;
create trigger revolut_recovery_limit before insert on netbud.revolut_intents for each row execute function netbud.limit_revolut_recovery();
commit;
