-- PROPOSED ONLY. Execute only after explicit approval and hosted fix verification.
-- No payment status update, provider request or new intent.
begin;
do $$
declare i netbud.revolut_intents;
begin
 perform 1 from netbud.orders where id='a40d46d7-c5a1-4db9-8289-2756f9dbaddb' and test_only and status='accepted' for update;
 if not found then raise exception 'resume_precondition_changed';end if;
 select * into i from netbud.revolut_intents where id='e8cd1ab2-5d91-47b6-a754-279dca86cded' for update;
 if i.id is null or i.order_id<>'a40d46d7-c5a1-4db9-8289-2756f9dbaddb'::uuid or i.state<>'dispatching' or i.provider_order is not null or i.checkout_url is not null or i.amount_cents<>3900 or i.currency<>'AUD'
  or (select count(*) from netbud.revolut_intents where order_id=i.order_id)<>2
  or exists(select 1 from netbud.audit where action in ('revolut_dispatch_resume_approved','revolut_dispatch_resume_claimed') and metadata->>'intent_id'=i.id::text) then raise exception 'resume_precondition_changed';end if;
 insert into netbud.audit(action,order_id,metadata) values('revolut_dispatch_resume_approved',i.order_id,jsonb_build_object('intent_id',i.id,'amount_cents',3900,'reason','Owner-approved continuation of same intent after verified RPC 204 acknowledgement failure before provider fetch','gateway_evidence','two diagnostic RPC HTTP 204 responses at 2026-11-29T09:03:51Z; no provider_response diagnostic','new_intent',false));
end $$;
commit;
