-- REVIEW ONLY: owner approval is required before application to hosted staging.
-- Additive Stripe TEST ledger. Never credits real payments, revenue or fulfilment.
begin;
create table netbud.stripe_attempts (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references netbud.orders,
 item_id uuid references netbud.order_items,
 purpose text not null check(purpose in ('balance','deposit')),
 request_key uuid unique not null,
 request_hash text not null check(length(request_hash) between 1 and 128),
 amount_cents integer not null check(amount_cents between 1 and 100000000),
 currency text not null default 'AUD' check(currency='AUD'),
 livemode boolean not null default false check(not livemode),
 state text not null default 'creating' check(state in ('creating','uncertain','open','pending','paid','expired','failed','refunded')),
 checkout_session text unique check(checkout_session~'^cs_test_[A-Za-z0-9_]+$'),
 checkout_url text check(checkout_url~'^https://checkout\.stripe\.com/c/pay/cs_test_[A-Za-z0-9_]+(#[A-Za-z0-9%_~.!$&''()*+,;=:@/?-]*)?$'),
 payment_intent text unique check(payment_intent~'^pi_[A-Za-z0-9_]+$'),
 refunded_cents integer not null default 0 check(refunded_cents between 0 and amount_cents),
 failure_code text check(failure_code in ('transport_error','transport_timeout','provider_rejected','invalid_provider_response','binding_failed','configuration_error')),
 http_status integer check(http_status between 100 and 599),
 provider_event_created bigint not null default 0 check(provider_event_created>=0),
 created_at timestamptz not null default now(),
 check(checkout_url is null or checkout_session is not null)
);
create index stripe_attempt_order on netbud.stripe_attempts(order_id);
create table netbud.stripe_events (
 event_id text primary key check(event_id~'^evt_[A-Za-z0-9_]+$'),
 attempt_id uuid not null references netbud.stripe_attempts,
 type text not null check(length(type)<=100 and type~'^[a-z_]+(\.[a-z_]+){1,3}$'),
 event_created bigint not null check(event_created>0),
 recorded_at timestamptz not null default now()
);
create table netbud.stripe_receipts (
 payment_intent text primary key check(payment_intent~'^pi_[A-Za-z0-9_]+$'),
 attempt_id uuid unique not null references netbud.stripe_attempts,
 amount_cents integer not null check(amount_cents>0),
 recorded_at timestamptz not null default now()
);
alter table netbud.stripe_attempts enable row level security;
alter table netbud.stripe_events enable row level security;
alter table netbud.stripe_receipts enable row level security;
revoke all on netbud.stripe_attempts,netbud.stripe_events,netbud.stripe_receipts from public,anon,authenticated;
create trigger immutable_stripe_event before update or delete on netbud.stripe_events for each row execute function netbud.immutable();
create trigger immutable_stripe_receipt before update or delete on netbud.stripe_receipts for each row execute function netbud.immutable();

create function netbud.stripe_attempt_integrity() returns trigger language plpgsql set search_path='' as $$ begin
 if not exists(select 1 from netbud.orders where id=new.order_id and test_only) then raise exception 'access_denied';end if;
 if new.item_id is not null and not exists(select 1 from netbud.order_items where id=new.item_id and order_id=new.order_id) then raise exception 'invalid_input';end if;
 if tg_op='UPDATE' and (new.id,new.order_id,new.item_id,new.purpose,new.request_key,new.request_hash,new.amount_cents,new.currency,new.livemode,new.created_at)
  is distinct from (old.id,old.order_id,old.item_id,old.purpose,old.request_key,old.request_hash,old.amount_cents,old.currency,old.livemode,old.created_at) then raise exception 'immutable_record';end if;
 if tg_op='INSERT' and (new.state<>'creating' or new.checkout_session is not null or new.payment_intent is not null or new.refunded_cents<>0) then raise exception 'invalid_transition';end if;
 if tg_op='UPDATE' and (new.refunded_cents<old.refunded_cents or (old.state in ('paid','refunded') and new.state not in ('paid','refunded')) or (old.state='refunded' and new.state<>'refunded')) then raise exception 'invalid_transition';end if;
 if new.state='refunded' and new.refunded_cents<>new.amount_cents then raise exception 'invalid_transition';end if;
 if new.state in ('paid','refunded') and not exists(select 1 from netbud.stripe_receipts r where r.attempt_id=new.id and r.payment_intent=new.payment_intent and r.amount_cents=new.amount_cents) then raise exception 'invalid_transition';end if;
 return new;end $$;
create trigger stripe_attempt_integrity before insert or update on netbud.stripe_attempts for each row execute function netbud.stripe_attempt_integrity();
revoke all on function netbud.stripe_attempt_integrity() from public,anon,authenticated;
create function netbud.stripe_receipt_integrity() returns trigger language plpgsql set search_path='' as $$ begin
 if not exists(select 1 from netbud.stripe_attempts where id=new.attempt_id and amount_cents=new.amount_cents) then raise exception 'invalid_input';end if;return new;end $$;
create trigger stripe_receipt_integrity before insert on netbud.stripe_receipts for each row execute function netbud.stripe_receipt_integrity();
revoke all on function netbud.stripe_receipt_integrity() from public,anon,authenticated;

create function public.netbud_stripe(p_action text,p_data jsonb,p_actor uuid default null,p_guest_hash text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare o netbud.orders;i netbud.stripe_attempts;prior netbud.stripe_attempts;
 oid uuid;item uuid;purpose text;total bigint;paid bigint;deposit integer;session text;pi text;target text;refunds integer;event_time bigint;prior_event uuid;
begin
 if p_action in ('reserve','status') then
  oid:=(p_data->>'order_id')::uuid;
  select * into o from netbud.orders where id=oid for update;
  if o.id is null or not o.test_only then raise exception 'access_denied';end if;
  if p_actor is not null then
   if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied';end if;
  elsif not exists(select 1 from netbud.guest_sessions where token_hash=p_guest_hash and customer_id=o.customer_id and revoked_at is null and expires_at>now()) then raise exception 'access_denied';end if;
  if p_action='status' then
   return coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'purpose',r.purpose,'amount_cents',r.amount_cents,'currency',r.currency,'state',r.state,'refunded_cents',r.refunded_cents,'livemode',false,'test',true,'failure_code',r.failure_code,'http_status',r.http_status) order by r.created_at,r.id) from netbud.stripe_attempts r where r.order_id=oid),'[]');
  end if;
  item:=(p_data->>'item_id')::uuid;purpose:=p_data->>'purpose';
  if purpose is null or purpose not in ('balance','deposit') or o.status<>'accepted'
   or exists(select 1 from netbud.order_items where order_id=oid and quote_status not in ('accepted','not_required'))
   or p_data->>'key' is null or length(coalesce(p_data->>'hash','')) not between 1 and 128 then raise exception 'invalid_transition';end if;
  perform pg_advisory_xact_lock(hashtextextended((p_data->>'key')::uuid::text,1));
  select * into i from netbud.stripe_attempts where request_key=(p_data->>'key')::uuid;
  if found then
   if i.order_id<>oid or i.request_hash<>p_data->>'hash' or i.purpose<>purpose or i.item_id is distinct from item then raise exception 'idempotency_conflict';end if;
   return to_jsonb(i)||'{"should_create":false,"test":true}'::jsonb;
  end if;
  select * into prior from netbud.stripe_attempts where order_id=oid and state in ('creating','uncertain','open','pending') order by created_at desc,id limit 1;
  if found then
   if prior.purpose<>purpose or prior.item_id is distinct from item then raise exception 'invalid_transition';end if;
   return to_jsonb(prior)||'{"should_create":false,"test":true}'::jsonb;
  end if;
  select effective_total,received into total,paid from netbud.admin_orders where id=oid;
  -- TEST receipts reduce TEST balances only. Revolut records are never credited.
  paid:=paid+coalesce((select sum(r.amount_cents-a.refunded_cents) from netbud.stripe_receipts r join netbud.stripe_attempts a on a.id=r.attempt_id where a.order_id=oid),0);
  total:=total-paid;
  if purpose='deposit' then
   select v.deposit_cents into deposit from netbud.quote_workflow w join netbud.quote_versions v on v.id=w.version_id join netbud.quote_acceptances a on a.quote_version_id=v.id
    join netbud.order_items x on x.id=w.item_id where x.order_id=oid and x.id=item order by v.version desc limit 1;
   if deposit is null then raise exception 'invalid_input';end if;
   deposit:=deposit-coalesce((select sum(a.amount_cents) from netbud.payment_allocations a join netbud.payments p on p.id=a.payment_id where a.item_id=item and p.status='confirmed' and p.kind<>'refund'),0)
    -coalesce((select sum(r.amount_cents-a.refunded_cents) from netbud.stripe_receipts r join netbud.stripe_attempts a on a.id=r.attempt_id where a.order_id=oid and a.item_id=item),0);
   total:=least(total,deposit);
  elsif item is not null then raise exception 'invalid_input';end if;
  if total is null or total<=0 or total>100000000 then raise exception 'invalid_transition';end if;
  insert into netbud.stripe_attempts(order_id,item_id,purpose,request_key,request_hash,amount_cents) values(oid,item,purpose,(p_data->>'key')::uuid,p_data->>'hash',total) returning * into i;
  return to_jsonb(i)||'{"should_create":true,"test":true}'::jsonb;
 end if;
 -- Trusted server only. No browser role can execute the RPC or access the tables.
 if p_action='find' then
  if p_data ? 'attempt_id' then select * into i from netbud.stripe_attempts where id=(p_data->>'attempt_id')::uuid;
  elsif p_data ? 'checkout_session' then select * into i from netbud.stripe_attempts where checkout_session=p_data->>'checkout_session';end if;
  return case when i.id is null then null else to_jsonb(i) end;
 end if;
 select order_id into oid from netbud.stripe_attempts where id=(p_data->>'attempt_id')::uuid;
 perform 1 from netbud.orders where id=oid and test_only for update;
 if not found then raise exception 'access_denied';end if;
 select * into i from netbud.stripe_attempts where id=(p_data->>'attempt_id')::uuid for update;
 if i.id is null then raise exception 'access_denied';end if;
 if p_action in ('uncertain','failed') then
  if i.state='creating' and i.checkout_session is null then
   update netbud.stripe_attempts set state=p_action,failure_code=p_data->>'error_code',http_status=(p_data->>'http_status')::int where id=i.id;
  end if;
 elsif p_action='bind' then
  session:=p_data->>'checkout_session';
  if session is null or session!~'^cs_test_[A-Za-z0-9_]+$' or p_data->>'checkout_url' is null
   or p_data->>'checkout_url'!~'^https://checkout\.stripe\.com/c/pay/cs_test_[A-Za-z0-9_]+(#[A-Za-z0-9%_~.!$&''()*+,;=:@/?-]*)?$'
   or split_part(split_part(p_data->>'checkout_url','/c/pay/',2),'#',1)<>session
   or (p_data->>'amount_total')::int is distinct from i.amount_cents or p_data->>'currency' is distinct from 'aud'
   or p_data->'livemode' is distinct from 'false'::jsonb or p_data#>>'{metadata,netbud_payment_attempt}' is distinct from i.id::text
   or p_data#>>'{metadata,netbud_order}' is distinct from i.order_id::text then raise exception 'invalid_input';end if;
  if i.checkout_session is not null and (i.checkout_session<>session or i.checkout_url<>p_data->>'checkout_url') then raise exception 'invalid_transition';end if;
  if i.state not in ('creating','uncertain','open') then raise exception 'invalid_transition';end if;
  update netbud.stripe_attempts set checkout_session=session,checkout_url=p_data->>'checkout_url',state='open',failure_code=null,http_status=null where id=i.id;
 elsif p_action='reconcile' then
  session:=p_data->>'checkout_session';pi:=p_data->>'payment_intent';target:=p_data->>'state';refunds:=(p_data->>'refunded_cents')::int;event_time:=(p_data->>'event_created')::bigint;
  if session is null or session!~'^cs_test_[A-Za-z0-9_]+$' or (i.checkout_session is not null and i.checkout_session<>session)
   or target is null or target not in ('open','pending','paid','expired','failed','refunded')
   or (p_data->>'amount_total')::int is distinct from i.amount_cents or p_data->>'currency' is distinct from 'aud'
   or p_data->'livemode' is distinct from 'false'::jsonb or p_data#>>'{metadata,netbud_payment_attempt}' is distinct from i.id::text
   or p_data#>>'{metadata,netbud_order}' is distinct from i.order_id::text
   or refunds is null or refunds<0 or refunds>i.amount_cents or event_time is null or event_time<=0
   or p_data->>'event_id' is null or p_data->>'event_id'!~'^evt_[A-Za-z0-9_]+$'
   or p_data->>'event_type' is null or p_data->>'event_type' not in ('checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed','checkout.session.expired','payment_intent.succeeded','payment_intent.processing','payment_intent.canceled','payment_intent.payment_failed','charge.refunded','refund.created','refund.updated','refund.failed') then raise exception 'invalid_input';end if;
  if pi is not null and (pi!~'^pi_[A-Za-z0-9_]+$' or (i.payment_intent is not null and i.payment_intent<>pi)) then raise exception 'invalid_transition';end if;
  if target in ('paid','refunded') then
   if pi is null or p_data->>'payment_intent_status' is distinct from 'succeeded'
    or (p_data->>'payment_intent_amount')::int is distinct from i.amount_cents or p_data->>'payment_intent_currency' is distinct from 'aud'
    or (target='refunded' and refunds<>i.amount_cents) then raise exception 'invalid_input';end if;
  elsif refunds<>0 then raise exception 'invalid_input';end if;
  select attempt_id into prior_event from netbud.stripe_events where event_id=p_data->>'event_id';
  if found then
   if prior_event<>i.id then raise exception 'invalid_transition';end if;
   return '{"duplicate":true,"test":true}'::jsonb;
  end if;
  insert into netbud.stripe_events(event_id,attempt_id,type,event_created) values(p_data->>'event_id',i.id,p_data->>'event_type',event_time);
  -- event.created orders webhook generation, not this freshly fetched canonical
  -- snapshot. Old events may discover a current successful payment or refund.
  -- Retain event time as information only; financial state remains monotonic.
  if (i.state in ('paid','refunded') and target not in ('paid','refunded')) or (i.state='refunded' and target<>'refunded') then
   update netbud.stripe_attempts set provider_event_created=greatest(provider_event_created,event_time) where id=i.id;
   return '{"ignored":true,"test":true}'::jsonb;
  end if;
  if refunds<i.refunded_cents then
   update netbud.stripe_attempts set provider_event_created=greatest(provider_event_created,event_time) where id=i.id;
   return '{"stale":true,"test":true}'::jsonb;
  end if;
  if target in ('paid','refunded') then
   if exists(select 1 from netbud.stripe_receipts where (payment_intent=pi and attempt_id<>i.id) or (attempt_id=i.id and (payment_intent<>pi or amount_cents<>i.amount_cents))) then raise exception 'invalid_transition';end if;
   insert into netbud.stripe_receipts(payment_intent,attempt_id,amount_cents) values(pi,i.id,i.amount_cents) on conflict do nothing;
  end if;
  update netbud.stripe_attempts set checkout_session=coalesce(checkout_session,session),payment_intent=coalesce(payment_intent,pi),state=target,refunded_cents=refunds,provider_event_created=greatest(provider_event_created,event_time),failure_code=null,http_status=null where id=i.id;
 else raise exception 'invalid_input';end if;
 return '{"recorded":true,"test":true}'::jsonb;
end $$;
revoke all on function public.netbud_stripe(text,jsonb,uuid,text) from public,anon,authenticated;
grant execute on function public.netbud_stripe(text,jsonb,uuid,text) to service_role;
commit;
