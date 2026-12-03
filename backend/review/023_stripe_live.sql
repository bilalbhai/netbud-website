-- REVIEW ONLY. Not applied to any hosted database by this change.
-- Separate LIVE ledger: never imports or credits sandbox receipts.
begin;
create table netbud.stripe_live_policy (
 id boolean primary key default true check(id), enabled boolean not null default false,
 account_id text not null default 'acct_1Uh6iOJKlTLBGseb' check(account_id='acct_1Uh6iOJKlTLBGseb')
);
insert into netbud.stripe_live_policy default values;
create table netbud.stripe_live_attempts (
 id uuid primary key default gen_random_uuid(),order_id uuid not null references netbud.orders,
 item_id uuid references netbud.order_items,purpose text not null check(purpose in ('balance','deposit')),
 request_key uuid unique not null,request_hash text not null check(length(request_hash) between 1 and 128),
 amount_cents integer not null check(amount_cents between 1 and 100000000),
 currency text not null default 'AUD' check(currency='AUD'),
 state text not null default 'creating' check(state in ('creating','uncertain','open','pending','paid','expired','failed','refunded')),
 checkout_session text unique check(checkout_session~'^cs_live_[A-Za-z0-9]+$'),
 checkout_url text check(checkout_url~'^https://checkout\.stripe\.com/(c|g)/pay/cs_live_[A-Za-z0-9]+(#[A-Za-z0-9%_~.!$&''()*+,;=:@/?-]*)?$'),
 payment_intent text unique check(payment_intent~'^pi_[A-Za-z0-9]+$'),
 refunded_cents integer not null default 0 check(refunded_cents between 0 and amount_cents),
 failure_code text check(failure_code in ('transport_error','transport_timeout','provider_rejected','invalid_provider_response','binding_failed','configuration_error')),
 http_status integer check(http_status between 100 and 599),created_at timestamptz not null default now(),
 check(checkout_url is null or checkout_session is not null)
);
create unique index stripe_live_one_active_order on netbud.stripe_live_attempts(order_id) where state in ('creating','uncertain','open','pending');
create index stripe_live_order on netbud.stripe_live_attempts(order_id,created_at);
create table netbud.stripe_live_events (
 event_id text primary key check(event_id~'^evt_[A-Za-z0-9]+$'),attempt_id uuid not null references netbud.stripe_live_attempts,
 type text not null check(length(type) between 1 and 100),event_created bigint not null check(event_created>0),recorded_at timestamptz not null default now()
);
create table netbud.stripe_live_receipts (
 payment_intent text primary key check(payment_intent~'^pi_[A-Za-z0-9]+$'),
 attempt_id uuid unique not null references netbud.stripe_live_attempts,payment_id uuid unique not null references netbud.payments,
 amount_cents integer not null check(amount_cents>0),recorded_at timestamptz not null default now()
);
create table netbud.stripe_live_refunds (
 refund_id text primary key check(refund_id~'^re_[A-Za-z0-9]+$'),attempt_id uuid not null references netbud.stripe_live_attempts,
 payment_id uuid unique not null references netbud.payments,amount_cents integer not null check(amount_cents>0),recorded_at timestamptz not null default now()
);
create index stripe_live_refund_attempt on netbud.stripe_live_refunds(attempt_id);
create table netbud.stripe_live_disputes (
 dispute_id text primary key check(dispute_id~'^du_[A-Za-z0-9]+$'),attempt_id uuid not null references netbud.stripe_live_attempts,
 amount_cents integer not null check(amount_cents>0),requires_review boolean not null default true,created_at timestamptz not null default now()
);
create index stripe_live_dispute_attempt on netbud.stripe_live_disputes(attempt_id);
create table netbud.stripe_live_dispute_updates (
 event_id text primary key references netbud.stripe_live_events,dispute_id text not null references netbud.stripe_live_disputes,
 status text not null check(status in ('warning_needs_response','warning_under_review','warning_closed','needs_response','under_review','appeal_needs_response','appeal_under_review','won','lost','prevented','unknown')),
 withdrawn_cents integer not null check(withdrawn_cents>=0),recorded_at timestamptz not null default now()
);
create index stripe_live_dispute_history on netbud.stripe_live_dispute_updates(dispute_id,recorded_at);
do $$ declare t text;begin
 foreach t in array array['stripe_live_policy','stripe_live_attempts','stripe_live_events','stripe_live_receipts','stripe_live_refunds','stripe_live_disputes','stripe_live_dispute_updates'] loop
 execute format('alter table netbud.%I enable row level security',t);
 execute format('revoke all on netbud.%I from public,anon,authenticated,service_role',t);
 end loop;
 foreach t in array array['stripe_live_events','stripe_live_receipts','stripe_live_refunds','stripe_live_dispute_updates'] loop
 execute format('create trigger immutable_live_record before update or delete on netbud.%I for each row execute function netbud.immutable()',t);
 end loop;
end $$;
create function netbud.stripe_live_integrity() returns trigger language plpgsql set search_path='' as $$ begin
 if not exists(select 1 from netbud.orders where id=new.order_id and not test_only) then raise exception 'access_denied';end if;
 if new.item_id is not null and not exists(select 1 from netbud.order_items where id=new.item_id and order_id=new.order_id) then raise exception 'invalid_input';end if;
 if tg_op='UPDATE' then
  if (new.id,new.order_id,new.item_id,new.purpose,new.request_key,new.request_hash,new.amount_cents,new.currency,new.created_at) is distinct from
     (old.id,old.order_id,old.item_id,old.purpose,old.request_key,old.request_hash,old.amount_cents,old.currency,old.created_at) then raise exception 'immutable_record';end if;
  if (old.checkout_session is not null and old.checkout_session is distinct from new.checkout_session) or (old.payment_intent is not null and old.payment_intent is distinct from new.payment_intent) or new.refunded_cents<old.refunded_cents then raise exception 'invalid_transition';end if;
  if old.state in ('paid','refunded') and new.state not in ('paid','refunded') then raise exception 'invalid_transition';end if;
  if old.state='refunded' and new.state<>'refunded' then raise exception 'invalid_transition';end if;
 elsif new.state<>'creating' or new.checkout_session is not null or new.payment_intent is not null then raise exception 'invalid_transition';end if;
 if new.state in ('paid','refunded') and not exists(select 1 from netbud.stripe_live_receipts r where r.attempt_id=new.id and r.payment_intent=new.payment_intent and r.amount_cents=new.amount_cents) then raise exception 'invalid_transition';end if;
 if new.state='refunded' and new.refunded_cents<>new.amount_cents then raise exception 'invalid_transition';end if;
 return new;
end $$;
create trigger stripe_live_integrity before insert or update on netbud.stripe_live_attempts for each row execute function netbud.stripe_live_integrity();
create trigger preserve_stripe_live_attempt before delete on netbud.stripe_live_attempts for each row execute function netbud.immutable();
create function netbud.stripe_live_financial_integrity() returns trigger language plpgsql set search_path='' as $$ begin
 if tg_table_name='stripe_live_receipts' then
  if not exists(select 1 from netbud.stripe_live_attempts a join netbud.payments p on p.id=new.payment_id
   where a.id=new.attempt_id and a.amount_cents=new.amount_cents and p.order_id=a.order_id and p.amount_cents=new.amount_cents and p.status='confirmed'
   and p.kind=a.purpose and p.provider_reference='stripe-live:'||new.payment_intent) then raise exception 'payment_mismatch';end if;
 else
  if not exists(select 1 from netbud.stripe_live_attempts a join netbud.stripe_live_receipts r on r.attempt_id=a.id join netbud.payments p on p.id=new.payment_id
   where a.id=new.attempt_id and p.order_id=a.order_id and p.amount_cents=new.amount_cents and p.status='confirmed' and p.kind='refund' and p.provider_reference='stripe-live-refund:'||new.refund_id) then raise exception 'payment_mismatch';end if;
 end if;return new;
end $$;
create trigger stripe_live_receipt_integrity before insert on netbud.stripe_live_receipts for each row execute function netbud.stripe_live_financial_integrity();
create trigger stripe_live_refund_integrity before insert on netbud.stripe_live_refunds for each row execute function netbud.stripe_live_financial_integrity();
create function netbud.stripe_live_notice() returns trigger language plpgsql set search_path='' as $$
declare oid uuid;email_to text;kind text;key_base text;begin
 if tg_table_name='orders' then
  if new.test_only then return new;end if;
  if tg_op='INSERT' then oid:=new.id;kind:='owner_order_received';key_base:='live-order:'||new.id;
  elsif new.status='completed' and old.status<>'completed' then oid:=new.id;kind:='order_completed';key_base:='live-complete:'||new.id;
  else return new;end if;
 elsif tg_table_name='stripe_live_receipts' then select order_id into oid from netbud.stripe_live_attempts where id=new.attempt_id;kind:='payment_received';key_base:='live-paid:'||new.payment_intent;
 elsif tg_table_name='stripe_live_refunds' then select order_id into oid from netbud.stripe_live_attempts where id=new.attempt_id;kind:='payment_refunded';key_base:='live-refund:'||new.refund_id;
 else select a.order_id into oid from netbud.stripe_live_disputes d join netbud.stripe_live_attempts a on a.id=d.attempt_id where d.dispute_id=new.dispute_id;kind:='payment_dispute';key_base:='live-dispute:'||new.event_id;end if;
 select c.email into email_to from netbud.customers c join netbud.orders o on o.customer_id=c.id where o.id=oid;
 if kind not in ('payment_dispute','owner_order_received') then
  insert into netbud.outbox(dedupe_key,message_type,recipient,order_id) values(key_base||':customer',kind,email_to,oid) on conflict do nothing;
 end if;
 if kind<>'order_completed' then
  insert into netbud.outbox(dedupe_key,message_type,recipient,order_id) values(key_base||':owner',case when kind='payment_received' then 'owner_payment_received' else kind end,'sales@netbud.com.au',oid) on conflict do nothing;
 end if;
 return new;
end $$;
create trigger stripe_live_receipt_notice after insert on netbud.stripe_live_receipts for each row execute function netbud.stripe_live_notice();
create trigger stripe_live_refund_notice after insert on netbud.stripe_live_refunds for each row execute function netbud.stripe_live_notice();
create trigger stripe_live_dispute_notice after insert on netbud.stripe_live_dispute_updates for each row execute function netbud.stripe_live_notice();
create trigger stripe_live_order_notice after insert or update of status on netbud.orders for each row execute function netbud.stripe_live_notice();
alter function public.netbud_launch_context(uuid,uuid) rename to netbud_launch_context_before_live;
revoke all on function public.netbud_launch_context_before_live(uuid,uuid) from public,anon,authenticated,service_role;
create function public.netbud_launch_context(p_id uuid,p_lease uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;m netbud.outbox;facts jsonb;begin
 result:=public.netbud_launch_context_before_live(p_id,p_lease);if result is null then return null;end if;
 select * into m from netbud.outbox where id=p_id;
 if m.message_type in ('payment_received','owner_payment_received') then
  select jsonb_build_object('verified',true,'amount_cents',r.amount_cents) into facts from netbud.stripe_live_receipts r join netbud.stripe_live_attempts a on a.id=r.attempt_id where r.payment_intent=split_part(m.dedupe_key,':',2) and a.order_id=m.order_id;
 elsif m.message_type='payment_refunded' then
  select jsonb_build_object('verified',true,'amount_cents',r.amount_cents) into facts from netbud.stripe_live_refunds r join netbud.stripe_live_attempts a on a.id=r.attempt_id where r.refund_id=split_part(m.dedupe_key,':',2) and a.order_id=m.order_id;
 elsif m.message_type='payment_dispute' then
  select jsonb_build_object('verified',true,'amount_cents',d.amount_cents,'status',u.status,'withdrawn_cents',u.withdrawn_cents) into facts from netbud.stripe_live_dispute_updates u join netbud.stripe_live_disputes d on d.dispute_id=u.dispute_id join netbud.stripe_live_attempts a on a.id=d.attempt_id where u.event_id=split_part(m.dedupe_key,':',2) and a.order_id=m.order_id;
 end if;
 if m.message_type in ('payment_received','owner_payment_received','payment_refunded','payment_dispute') and facts is null then return null;end if;
 return result||jsonb_build_object('production',true,'payment',facts);
end $$;
create function netbud.stripe_live_hold() returns trigger language plpgsql set search_path='' as $$
declare oid uuid;blocked boolean;begin
 if tg_table_name='orders' then oid:=new.id;blocked:=new.status='completed' and new.status is distinct from old.status;
 elsif tg_table_name='order_items' then oid:=new.order_id;blocked:=new.fulfilment_status is distinct from old.fulfilment_status;
 else oid:=new.order_id;blocked:=new.status in ('shipped','collected');end if;
 if blocked and exists(select 1 from netbud.stripe_live_disputes d join netbud.stripe_live_attempts a on a.id=d.attempt_id where a.order_id=oid and d.requires_review) then raise exception 'payment_review_required';end if;
 return new;
end $$;
create trigger stripe_live_item_hold before update of fulfilment_status on netbud.order_items for each row execute function netbud.stripe_live_hold();
create trigger stripe_live_order_hold before update of status on netbud.orders for each row execute function netbud.stripe_live_hold();
create trigger stripe_live_delivery_hold before insert or update on netbud.deliveries for each row execute function netbud.stripe_live_hold();
alter function netbud.payment_summary(uuid) rename to payment_summary_before_live;
revoke all on function netbud.payment_summary_before_live(uuid) from public,anon,authenticated,service_role;
create function netbud.payment_summary(oid uuid) returns jsonb language sql stable set search_path='' as $$
 select case when held then jsonb_set(data,'{state}','"payment_review"'::jsonb) else data end||jsonb_build_object('payment_review_required',held)
 from (select netbud.payment_summary_before_live(oid) data,exists(select 1 from netbud.stripe_live_disputes d join netbud.stripe_live_attempts a on a.id=d.attempt_id where a.order_id=oid and d.requires_review) held)s
$$;
create function public.netbud_stripe_live_history(p_actor uuid,p_order uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied';end if;
 return jsonb_build_object('receipts',(select coalesce(jsonb_agg(jsonb_build_object('payment_intent',r.payment_intent,'amount_cents',r.amount_cents,'recorded_at',r.recorded_at)),'[]') from netbud.stripe_live_receipts r join netbud.stripe_live_attempts a on a.id=r.attempt_id where a.order_id=p_order),
 'disputes',(select coalesce(jsonb_agg(jsonb_build_object('dispute_id',d.dispute_id,'amount_cents',d.amount_cents,'requires_review',d.requires_review,'history',(select coalesce(jsonb_agg(jsonb_build_object('event_id',u.event_id,'status',u.status,'withdrawn_cents',u.withdrawn_cents,'recorded_at',u.recorded_at) order by u.recorded_at,u.event_id),'[]') from netbud.stripe_live_dispute_updates u where u.dispute_id=d.dispute_id))),'[]') from netbud.stripe_live_disputes d join netbud.stripe_live_attempts a on a.id=d.attempt_id where a.order_id=p_order));
end $$;
create function public.netbud_stripe_dispute_review(p_actor uuid,p_data jsonb,p_key uuid,p_hash text) returns jsonb language plpgsql security definer set search_path='' as $$
declare d netbud.stripe_live_disputes;u netbud.stripe_live_dispute_updates;oid uuid;result jsonb;prior_hash text;begin
 if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied';end if;
 if p_key is null or p_hash is null then raise exception 'invalid_input';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_key::text,23));
 select response,hash into result,prior_hash from netbud.admin_requests where actor=p_actor and key=p_key;
 if found then if prior_hash<>p_hash then raise exception 'idempotency_conflict';end if;return result;end if;
 oid:=(p_data->>'order_id')::uuid;perform 1 from netbud.orders where id=oid for update;
 select x.* into d from netbud.stripe_live_disputes x join netbud.stripe_live_attempts a on a.id=x.attempt_id where a.order_id=oid and x.dispute_id=p_data->>'dispute' for update of x;
 if d.dispute_id is null or p_data->>'verified' is distinct from 'true' or length(coalesce(p_data->>'evidence','')) not between 5 and 500 then raise exception 'invalid_input';end if;
 select * into u from netbud.stripe_live_dispute_updates where dispute_id=d.dispute_id order by recorded_at desc,event_id desc limit 1;
 if u.event_id is distinct from p_data->>'event_reference' or u.recorded_at<now()-interval '10 minutes' or u.status not in ('won','warning_closed','prevented') or u.withdrawn_cents<>0 then raise exception 'payment_review_required';end if;
 update netbud.stripe_live_disputes set requires_review=false where dispute_id=d.dispute_id;
 result:=jsonb_build_object('status','owner_reviewed_resolved_dispute','dispute',d.dispute_id);
 insert into netbud.admin_requests values(p_actor,p_key,p_hash,result);
 insert into netbud.audit(actor,action,order_id,metadata) values(p_actor,'stripe_live_dispute_review',oid,jsonb_build_object('dispute_id',d.dispute_id,'event_id',u.event_id,'evidence',p_data->>'evidence'));
 return result;
end $$;

create function public.netbud_stripe_live(p_action text,p_data jsonb,p_user uuid default null,p_session uuid default null,p_hash text default null,p_email text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare o netbud.orders;a netbud.stripe_live_attempts;prior netbud.stripe_live_attempts;oid uuid;cid uuid;total bigint;deposit integer;
 session_ref text;pi text;target text;refunds integer;rid text;r jsonb;payment uuid;leftover integer;part integer;item record;event_owner uuid;
begin
 if not exists(select 1 from netbud.runtime_policy where environment='production') then raise exception 'access_denied';end if;
 if p_action='seen' then return jsonb_build_object('seen',exists(select 1 from netbud.stripe_live_events where event_id=p_data->>'event_id'));end if;
 if p_action in ('reserve','status') then
  perform public.netbud_customer_auth('session',p_user,p_session,p_hash,p_email);
  select contact_id into cid from netbud.customer_accounts where user_id=p_user and verified_email=p_email;
  oid:=(p_data->>'order_id')::uuid;select * into o from netbud.orders where id=oid for update;
  if o.id is null or o.test_only or o.customer_id is distinct from cid then raise exception 'access_denied';end if;
  if p_action='status' then
   return coalesce((select jsonb_agg(jsonb_build_object('id',id,'purpose',purpose,'amount_cents',amount_cents,'currency',currency,'state',state,'refunded_cents',refunded_cents,'livemode',true) order by created_at) from netbud.stripe_live_attempts where order_id=oid),'[]');
  end if;
  if not exists(select 1 from netbud.stripe_live_policy where enabled) or not exists(select 1 from netbud.production_readiness where intake_enabled and business_verified and recovery_verified) then raise exception 'payments_disabled';end if;
  if o.status not in ('received','accepted') or p_data->>'purpose' not in ('balance','deposit') or p_data->>'purpose' is null
   or exists(select 1 from netbud.order_items where order_id=oid and quote_status not in ('not_required','accepted'))
   or exists(select 1 from netbud.payments where order_id=oid and kind='refund' and status='confirmed')
   or exists(select 1 from netbud.stripe_live_disputes d join netbud.stripe_live_attempts x on x.id=d.attempt_id where x.order_id=oid and d.requires_review) then raise exception 'invalid_transition';end if;
  if p_data->>'key' is null or length(coalesce(p_data->>'hash','')) not between 1 and 128 then raise exception 'invalid_input';end if;
  perform pg_advisory_xact_lock(hashtextextended((p_data->>'key')::uuid::text,23));
  select * into a from netbud.stripe_live_attempts where request_key=(p_data->>'key')::uuid;
  if found then
   if a.order_id<>oid or a.request_hash<>p_data->>'hash' or a.purpose<>p_data->>'purpose' or a.item_id is distinct from (p_data->>'item_id')::uuid then raise exception 'idempotency_conflict';end if;
   return to_jsonb(a)||'{"should_create":false}'::jsonb;
  end if;
  select * into prior from netbud.stripe_live_attempts where order_id=oid and state in ('creating','uncertain','open','pending');
  if found then
   if prior.purpose<>p_data->>'purpose' or prior.item_id is distinct from (p_data->>'item_id')::uuid then raise exception 'invalid_transition';end if;
   return to_jsonb(prior)||'{"should_create":false}'::jsonb;
  end if;
  select greatest(0,effective_total-received) into total from netbud.admin_orders where id=oid;
  if p_data->>'purpose'='deposit' then
   if o.status<>'accepted' then raise exception 'invalid_transition';end if;
   select v.deposit_cents into deposit from netbud.quote_versions v join netbud.quote_workflow w on w.version_id=v.id join netbud.quote_acceptances q on q.quote_version_id=v.id
    join netbud.order_items i on i.id=w.item_id where i.order_id=oid and i.id=(p_data->>'item_id')::uuid order by v.version desc limit 1;
   if deposit is null then raise exception 'invalid_input';end if;
   total:=least(total,deposit-coalesce((select sum(pa.amount_cents) from netbud.payment_allocations pa join netbud.payments p on p.id=pa.payment_id where pa.item_id=(p_data->>'item_id')::uuid and p.kind<>'refund' and p.status='confirmed'),0));
  elsif p_data->>'item_id' is not null then raise exception 'invalid_input';end if;
  if total is null or total<1 or total>100000000 then raise exception 'invalid_transition';end if;
  insert into netbud.stripe_live_attempts(order_id,item_id,purpose,request_key,request_hash,amount_cents)
   values(oid,(p_data->>'item_id')::uuid,p_data->>'purpose',(p_data->>'key')::uuid,p_data->>'hash',total) returning * into a;
  insert into netbud.audit(action,order_id,metadata) values('stripe_live_reserved',oid,jsonb_build_object('attempt_id',a.id));
  return to_jsonb(a)||'{"should_create":true}'::jsonb;
 end if;
 if p_action='find' then
  if p_data ? 'attempt_id' then select * into a from netbud.stripe_live_attempts where id=(p_data->>'attempt_id')::uuid;
  elsif p_data ? 'checkout_session' then select * into a from netbud.stripe_live_attempts where checkout_session=p_data->>'checkout_session';end if;
  return case when a.id is null then null else to_jsonb(a) end;
 end if;
 select order_id into oid from netbud.stripe_live_attempts where id=(p_data->>'attempt_id')::uuid;
 perform 1 from netbud.orders where id=oid and not test_only for update;if not found then raise exception 'access_denied';end if;
 select * into a from netbud.stripe_live_attempts where id=(p_data->>'attempt_id')::uuid for update;
 if p_action in ('uncertain','failed') then
  if a.state='creating' and a.checkout_session is null then update netbud.stripe_live_attempts set state=p_action,failure_code=p_data->>'error_code',http_status=(p_data->>'http_status')::int where id=a.id;end if;
  return '{"recorded":true}'::jsonb;
 end if;
 if p_action='dispute' then
  if p_data->>'dispute_id' is null or p_data->>'dispute_id'!~'^du_[A-Za-z0-9]+$' or p_data->'livemode' is distinct from 'true'::jsonb or p_data->>'currency' is distinct from 'aud'
   or p_data->>'payment_intent' is null or p_data->>'payment_intent'!~'^pi_[A-Za-z0-9]+$' or (a.payment_intent is not null and a.payment_intent<>p_data->>'payment_intent')
   or coalesce((p_data->>'amount_cents')::int,0) not between 1 and a.amount_cents or coalesce((p_data->>'withdrawn_cents')::int,-1) not between 0 and (p_data->>'amount_cents')::int
   or p_data->>'status' is null or p_data->>'status' not in ('warning_needs_response','warning_under_review','warning_closed','needs_response','under_review','appeal_needs_response','appeal_under_review','won','lost','prevented','unknown')
   or p_data->>'event_type' is null or p_data->>'event_type' not in ('charge.dispute.created','charge.dispute.updated','charge.dispute.closed','charge.dispute.funds_withdrawn','charge.dispute.funds_reinstated')
   or p_data->>'event_id' is null or p_data->>'event_id'!~'^evt_[A-Za-z0-9]+$' or coalesce((p_data->>'event_created')::bigint,0)<1 then raise exception 'payment_mismatch';end if;
  select attempt_id into event_owner from netbud.stripe_live_events where event_id=p_data->>'event_id';
  if found then if event_owner<>a.id then raise exception 'invalid_transition';end if;return '{"duplicate":true}'::jsonb;end if;
  if exists(select 1 from netbud.stripe_live_disputes where dispute_id=p_data->>'dispute_id' and (attempt_id<>a.id or amount_cents<>(p_data->>'amount_cents')::int)) then raise exception 'payment_mismatch';end if;
  insert into netbud.stripe_live_events values(p_data->>'event_id',a.id,p_data->>'event_type',(p_data->>'event_created')::bigint,now());
  insert into netbud.stripe_live_disputes(dispute_id,attempt_id,amount_cents) values(p_data->>'dispute_id',a.id,(p_data->>'amount_cents')::int)
   on conflict(dispute_id) do update set requires_review=true;
  insert into netbud.stripe_live_dispute_updates values(p_data->>'event_id',p_data->>'dispute_id',p_data->>'status',(p_data->>'withdrawn_cents')::int,now());
  insert into netbud.audit(action,order_id,metadata) values('stripe_live_dispute_hold',oid,jsonb_build_object('attempt_id',a.id,'dispute_id',p_data->>'dispute_id'));
  return '{"recorded":true,"review_required":true}'::jsonb;
 end if;
 session_ref:=p_data->>'checkout_session';pi:=p_data->>'payment_intent';
 if session_ref is null or session_ref!~'^cs_live_[A-Za-z0-9]+$' or (a.checkout_session is not null and a.checkout_session<>session_ref)
  or (p_data->>'amount_total')::int is distinct from a.amount_cents or p_data->>'currency' is distinct from 'aud'
  or p_data->'livemode' is distinct from 'true'::jsonb or p_data#>>'{metadata,netbud_payment_attempt}' is distinct from a.id::text
  or p_data#>>'{metadata,netbud_order}' is distinct from a.order_id::text then raise exception 'payment_mismatch';end if;
 if p_action='bind' then
  if p_data->>'checkout_url' is null or p_data->>'checkout_url'!~'^https://checkout\.stripe\.com/(c|g)/pay/cs_live_[A-Za-z0-9]+(#[A-Za-z0-9%_~.!$&''()*+,;=:@/?-]*)?$'
   or split_part(regexp_replace(p_data->>'checkout_url','^https://checkout\.stripe\.com/(c|g)/pay/',''),'#',1)<>session_ref
   or (a.checkout_url is not null and a.checkout_url<>p_data->>'checkout_url') then raise exception 'invalid_input';end if;
  update netbud.stripe_live_attempts set checkout_session=session_ref,checkout_url=p_data->>'checkout_url',state=case when state in ('creating','uncertain') then 'open' else state end where id=a.id;
  return '{"recorded":true}'::jsonb;
 end if;
 if p_action<>'reconcile' then raise exception 'invalid_input';end if;
 target:=p_data->>'state';refunds:=(p_data->>'refunded_cents')::int;
 if target is null or target not in ('open','pending','paid','expired','failed','refunded') or refunds is null or refunds not between 0 and a.amount_cents
  or p_data->>'event_id' is null or p_data->>'event_id'!~'^evt_[A-Za-z0-9]+$' or coalesce((p_data->>'event_created')::bigint,0)<=0
  or p_data->>'event_type' is null or p_data->>'event_type' not in ('checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed','checkout.session.expired','payment_intent.succeeded','payment_intent.processing','payment_intent.canceled','payment_intent.payment_failed','charge.refunded','refund.created','refund.updated','refund.failed') then raise exception 'invalid_input';end if;
 if pi is not null and (pi!~'^pi_[A-Za-z0-9]+$' or (a.payment_intent is not null and a.payment_intent<>pi)) then raise exception 'payment_mismatch';end if;
 if target in ('paid','refunded') then
  if pi is null or p_data->>'payment_intent_status' is distinct from 'succeeded' or (p_data->>'payment_intent_amount')::int is distinct from a.amount_cents or p_data->>'payment_intent_currency' is distinct from 'aud'
   or jsonb_typeof(p_data->'refunds') is distinct from 'array' or (target='refunded' and refunds<>a.amount_cents) then raise exception 'payment_mismatch';end if;
 elsif refunds<>0 then raise exception 'invalid_input';end if;
 select attempt_id into event_owner from netbud.stripe_live_events where event_id=p_data->>'event_id';
 if found then if event_owner<>a.id then raise exception 'invalid_transition';end if;return '{"duplicate":true}'::jsonb;end if;
 insert into netbud.stripe_live_events values(p_data->>'event_id',a.id,p_data->>'event_type',(p_data->>'event_created')::bigint,now());
 if (a.state in ('paid','refunded') and target not in ('paid','refunded')) or (a.state='refunded' and target<>'refunded') or refunds<a.refunded_cents then return '{"ignored":true}'::jsonb;end if;
 if target in ('paid','refunded') then
  select payment_id into payment from netbud.stripe_live_receipts where attempt_id=a.id and payment_intent=pi and amount_cents=a.amount_cents;
  if payment is null then
   if exists(select 1 from netbud.stripe_live_receipts where attempt_id=a.id or payment_intent=pi) then raise exception 'payment_mismatch';end if;
   insert into netbud.payments(order_id,provider_reference,kind,amount_cents,status,evidence_reference) values(oid,'stripe-live:'||pi,a.purpose,a.amount_cents,'confirmed','Stripe independently verified payment') returning id into payment;
   insert into netbud.stripe_live_receipts values(pi,a.id,payment,a.amount_cents,now());
   leftover:=a.amount_cents;
   for item in select i.id,netbud.item_due(i.id) due from netbud.order_items i where i.order_id=oid and (a.purpose='balance' or i.id=a.item_id) order by i.id loop
    select greatest(0,item.due-coalesce(sum(pa.amount_cents),0)) into part from netbud.payment_allocations pa join netbud.payments p on p.id=pa.payment_id where pa.item_id=item.id and p.status='confirmed' and p.kind<>'refund';
    part:=least(part,leftover);
    if part>0 then insert into netbud.payment_allocations values(payment,item.id,part);leftover:=leftover-part;end if;
    if (select coalesce(sum(pa.amount_cents),0) from netbud.payment_allocations pa join netbud.payments p on p.id=pa.payment_id where pa.item_id=item.id and p.kind<>'refund' and p.status='confirmed')>=item.due then update netbud.order_items set payment_status='paid' where id=item.id;end if;
   end loop;
   insert into netbud.audit(action,order_id,metadata) values('stripe_live_verified',oid,jsonb_build_object('attempt_id',a.id,'payment_id',payment));
  end if;
  -- Each successful refund has its own immutable negative financial record.
  if (select count(*) from jsonb_array_elements(p_data->'refunds'))>100 or (select count(distinct x->>'id') from jsonb_array_elements(p_data->'refunds') x)<>(select count(*) from jsonb_array_elements(p_data->'refunds')) then raise exception 'invalid_input';end if;
  for r in select * from jsonb_array_elements(p_data->'refunds') loop
   rid:=r->>'id';if rid is null or rid!~'^re_[A-Za-z0-9]+$' or r->>'status' is distinct from 'succeeded' or r->>'payment_intent' is distinct from pi or r->>'currency' is distinct from 'aud' or coalesce((r->>'amount')::int,0)<1 then raise exception 'payment_mismatch';end if;
   if exists(select 1 from netbud.stripe_live_refunds where refund_id=rid and (attempt_id<>a.id or amount_cents<>(r->>'amount')::int)) then raise exception 'payment_mismatch';end if;
   if not exists(select 1 from netbud.stripe_live_refunds where refund_id=rid) then
    insert into netbud.payments(order_id,provider_reference,kind,amount_cents,status,evidence_reference) values(oid,'stripe-live-refund:'||rid,'refund',(r->>'amount')::int,'confirmed','Stripe independently verified refund') returning id into payment;
    insert into netbud.stripe_live_refunds values(rid,a.id,payment,(r->>'amount')::int,now());
   end if;
  end loop;
  if (select coalesce(sum(amount_cents),0) from netbud.stripe_live_refunds where attempt_id=a.id)<>refunds then raise exception 'payment_mismatch';end if;
  if refunds>0 then update netbud.order_items set payment_status=case when refunds=a.amount_cents then 'refunded' else 'partially_refunded' end where order_id=oid and (a.purpose='balance' or id=a.item_id);end if;
 end if;
 update netbud.stripe_live_attempts set checkout_session=coalesce(checkout_session,session_ref),payment_intent=coalesce(payment_intent,pi),state=target,refunded_cents=refunds,failure_code=null,http_status=null where id=a.id;
 return '{"recorded":true}'::jsonb;
end $$;
revoke all on function netbud.stripe_live_integrity(),netbud.stripe_live_financial_integrity(),netbud.stripe_live_hold(),netbud.stripe_live_notice(),netbud.payment_summary(uuid),public.netbud_launch_context(uuid,uuid),public.netbud_stripe_live_history(uuid,uuid),public.netbud_stripe_dispute_review(uuid,jsonb,uuid,text),public.netbud_stripe_live(text,jsonb,uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.netbud_stripe_live(text,jsonb,uuid,uuid,text,text) to service_role;
grant execute on function public.netbud_stripe_live_history(uuid,uuid) to service_role;
grant execute on function public.netbud_stripe_dispute_review(uuid,jsonb,uuid,text) to service_role;
grant execute on function public.netbud_launch_context(uuid,uuid) to service_role;
commit;
