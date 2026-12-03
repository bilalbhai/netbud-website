-- Owner-approved one-off staging recovery. No provider request or new intent.
begin;
set local lock_timeout='5s';
do $$
declare i netbud.revolut_intents; o netbud.orders;
begin
 select * into o from netbud.orders where id='a40d46d7-c5a1-4db9-8289-2756f9dbaddb' for update;
 select * into i from netbud.revolut_intents where id='cd2dbe7b-6da0-48c7-bd26-ec09aeed371e' for update;
 if o.id is null or not o.test_only or o.status<>'accepted' or i.id is null or i.order_id<>o.id
  or i.state<>'uncertain' or i.provider_order is not null or i.checkout_url is not null
  or i.amount_cents<>3900 or i.currency<>'AUD' or i.refunded_cents<>0
  or (select count(*) from netbud.revolut_intents where order_id=o.id)<>1
  or exists(select 1 from netbud.revolut_events where intent_id=i.id)
  or exists(select 1 from netbud.revolut_transactions where intent_id=i.id)
  or exists(select 1 from netbud.payments where order_id=o.id)
  or exists(select 1 from netbud.audit where order_id=o.id and action='revolut_uncertain_closed_no_provider') then raise exception 'recovery_precondition_changed';end if;
 -- 'failed' closes the local attempt; it does not assert a provider decline.
 update netbud.revolut_intents set state='failed' where id=i.id;
 insert into netbud.audit(action,order_id,metadata) values('revolut_uncertain_closed_no_provider',o.id,jsonb_build_object(
  'intent_id',i.id,'previous_state',i.state,'new_state','failed','amount_cents',i.amount_cents,'currency',i.currency,
  'reason','Owner-approved administrative closure after empty Sandbox order list; not a provider decline',
  'evidence_http_status',200,'evidence_orders',0,'evidence_from','2026-11-29T07:45:00.000Z','evidence_to','2026-11-29T08:42:29.807Z',
  'replacement_attempt_limit',1,'requires_verified_staging_build',true));
end $$;
commit;
