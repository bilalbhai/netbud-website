begin;
set local lock_timeout='3s';

create table netbud.document_payment_settings (
 singleton boolean primary key default true check(singleton),
 revision integer not null default 0,
 card_enabled boolean not null default true,
 bank_enabled boolean not null default false,
 payid_enabled boolean not null default false,
 details jsonb not null default '{}',
 verified_at timestamptz,
 verified_by uuid references netbud.staff(user_id),
 check(not(bank_enabled or payid_enabled) or verified_at is not null)
);
insert into netbud.document_payment_settings default values;
create table netbud.document_payment_overrides (
 invoice_id uuid primary key references netbud.financial_document_sources(invoice_id),
 card_enabled boolean not null, bank_enabled boolean not null, payid_enabled boolean not null
);
create table netbud.manual_settlements (
 payment_id uuid primary key references netbud.payments(id),
 document_id uuid references netbud.financial_document_sources(invoice_id),
 method text not null check(method in ('bank_transfer','payid')),
 payment_date date not null,
 transaction_reference text unique not null,
 verified_by uuid not null references netbud.staff(user_id),
 verified_at timestamptz not null default now()
);
alter table netbud.document_payment_settings enable row level security;
alter table netbud.document_payment_overrides enable row level security;
alter table netbud.manual_settlements enable row level security;
revoke all on netbud.document_payment_settings,netbud.document_payment_overrides,netbud.manual_settlements from public,anon,authenticated,service_role;
create trigger immutable_record before update or delete on netbud.manual_settlements for each row execute function netbud.immutable();

create function netbud.document_methods(p_id uuid) returns text[]
language sql stable set search_path='' as $methods$
 select array_remove(array[
  case when config.card_enabled and coalesce(option.card_enabled,true) and exists(select 1 from netbud.stripe_live_policy where enabled) then 'card' end,
  case when config.bank_enabled and coalesce(option.bank_enabled,true) then 'bank_transfer' end,
  case when config.payid_enabled and coalesce(option.payid_enabled,true) then 'payid' end],null)
 from netbud.document_payment_settings config left join netbud.document_payment_overrides option on option.invoice_id=p_id where config.singleton;
$methods$;
revoke all on function netbud.document_methods(uuid) from public,anon,authenticated,service_role;

create function public.netbud_document_payment_admin(p_actor uuid,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $payment_admin$
declare
 prior netbud.document_payment_settings; settings_details jsonb; active_card boolean; active_bank boolean; active_payid boolean;
 oid uuid; invoice uuid; written jsonb; payment uuid; existing netbud.manual_settlements; method text; transaction_id text; on_date date;
begin
 if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied';end if;
 if p_action='get' then return (select to_jsonb(s)-'singleton' from netbud.document_payment_settings s where singleton); end if;
 if p_action in ('save','verify','override') then
  if jsonb_typeof(p_data->'card_enabled') is distinct from 'boolean' or jsonb_typeof(p_data->'bank_enabled') is distinct from 'boolean'
   or jsonb_typeof(p_data->'payid_enabled') is distinct from 'boolean' then raise exception 'invalid_input';end if;
  active_card:=(p_data->>'card_enabled')::boolean;active_bank:=(p_data->>'bank_enabled')::boolean;active_payid:=(p_data->>'payid_enabled')::boolean;
  if p_action='override' then
   invoice:=(p_data->>'document_id')::uuid;
   select order_id into oid from netbud.financial_document_sources where invoice_id=invoice and kind in ('quotation','invoice','deposit_invoice','balance_invoice');
   if not found then raise exception 'not_found';end if;
   perform 1 from netbud.orders where id=oid for update;
   insert into netbud.document_payment_overrides values(invoice,active_card,active_bank,active_payid)
    on conflict(invoice_id) do update set card_enabled=excluded.card_enabled,bank_enabled=excluded.bank_enabled,payid_enabled=excluded.payid_enabled;
   insert into netbud.audit(actor,order_id,action,metadata) values(p_actor,oid,'document_methods_updated',jsonb_build_object('document_id',invoice));
   return jsonb_build_object('methods',netbud.document_methods(invoice));
  end if;
  select * into strict prior from netbud.document_payment_settings where singleton for update;
  if (p_data->>'revision')::int is distinct from prior.revision then raise exception 'idempotency_conflict';end if;
  settings_details:=case when p_action='save' then jsonb_strip_nulls(p_data->'details') else prior.details end;
  if jsonb_typeof(settings_details) is distinct from 'object' or (settings_details-'account_name'-'bank_name'-'bsb'-'account_number'-'payid'-'payid_name'-'instructions')<>'{}'::jsonb
   or exists(select 1 from jsonb_each(settings_details) d where jsonb_typeof(d.value) is distinct from 'string'
    or length(d.value#>>'{}')>500 or (d.value#>>'{}') ~ '[[:cntrl:]]') then raise exception 'invalid_input';end if;
  if p_action='verify' and p_data->'verified' is distinct from 'true'::jsonb then raise exception 'invalid_input';end if;
  if (active_bank or active_payid) and p_action='save' and (prior.verified_at is null or settings_details is distinct from prior.details) then raise exception 'invalid_transition';end if;
  if active_bank and (not coalesce((settings_details->>'bsb') ~ '^[0-9]{6}$',false) or not coalesce((settings_details->>'account_number') ~ '^[0-9]{6,10}$',false)
   or length(coalesce(settings_details->>'bank_name',''))<2 or length(coalesce(settings_details->>'account_name',''))<2) then raise exception 'invalid_input';end if;
  if active_payid and (length(coalesce(settings_details->>'payid','')) not between 5 and 254 or (settings_details->>'payid') ~ '[[:space:]]'
   or length(coalesce(settings_details->>'payid_name',''))<2) then raise exception 'invalid_input';end if;
  update netbud.document_payment_settings set revision=revision+1,card_enabled=active_card,bank_enabled=active_bank,payid_enabled=active_payid,
   verified_at=case when p_action='verify' then now() when settings_details is not distinct from prior.details then prior.verified_at end,
   verified_by=case when p_action='verify' then p_actor when settings_details is not distinct from prior.details then prior.verified_by end,
   details=settings_details where singleton;
  insert into netbud.audit(actor,action,metadata) values(p_actor,'document_payment_'||p_action,
   jsonb_build_object('card',active_card,'bank_transfer',active_bank,'payid',active_payid));
  return (select to_jsonb(s)-'singleton' from netbud.document_payment_settings s where singleton);
 end if;
 if p_action is distinct from 'record' then raise exception 'invalid_input';end if;
 oid:=(p_data->>'order_id')::uuid;invoice:=(p_data->>'document_id')::uuid;method:=p_data->>'method';transaction_id:=upper(btrim(p_data->>'transaction_reference'));
 on_date:=(p_data->>'payment_date')::date;
 if method not in ('bank_transfer','payid') or method is null or not coalesce(transaction_id ~ '^[A-Z0-9][A-Z0-9 _./-]{4,99}$',false)
  or on_date is null or on_date>(now() at time zone 'Australia/Sydney')::date or p_data->'verified' is distinct from 'true'::jsonb then raise exception 'invalid_input';end if;
 perform 1 from netbud.orders where id=oid and not test_only for update;
 if not found then raise exception 'not_found';end if;
 if invoice is not null and not exists(select 1 from netbud.financial_document_sources where invoice_id=invoice and order_id=oid
  and kind in ('quotation','invoice','deposit_invoice','balance_invoice')) then raise exception 'invalid_transition';end if;
 if exists(select 1 from netbud.stripe_live_attempts where order_id=oid and state in ('creating','open','pending','uncertain')) then raise exception 'invalid_transition';end if;
 written:=public.netbud_admin_write(p_actor,'manual_payment',p_data-'method'-'transaction_reference'-'payment_date'-'key'-'document_id',
  (p_data->>'key')::uuid,encode(sha256(convert_to(p_data::text,'UTF8')),'hex'));
 payment:=(written->>'payment_record')::uuid;
 select * into existing from netbud.manual_settlements where payment_id=payment;
 if not found then
  insert into netbud.manual_settlements values(payment,invoice,method,on_date,transaction_id,p_actor,now());
 end if;
 return written;
end $payment_admin$;
revoke all on function public.netbud_document_payment_admin(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.netbud_document_payment_admin(uuid,text,jsonb) to service_role;

create function public.netbud_document_instructions(p_user uuid,p_session uuid,p_hash text,p_email text,p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $instruction$
declare info jsonb; details jsonb; snapshot jsonb; methods text[]; amount bigint; received_for_document bigint; target_order uuid;
begin
 info:=public.netbud_customer_document(p_user,p_session,p_hash,p_email,'describe',p_id);
 if info->'payable' is distinct from 'true'::jsonb then return jsonb_build_object('methods','[]'::jsonb);end if;
 methods:=netbud.document_methods(p_id);
 if info->>'quotation_status'='sent' then return jsonb_build_object('methods','[]'::jsonb,'acceptance_required',true);end if;
 target_order:=(info->>'order_id')::uuid;
 if exists(select 1 from netbud.payments where order_id=target_order and kind='refund' and status='confirmed') then
  return jsonb_build_object('methods','[]'::jsonb);
 end if;
 select i.snapshot into strict snapshot from netbud.invoices i where i.id=p_id;
 select coalesce(sum(cents),0) into received_for_document from (
  select r.amount_cents as cents from netbud.stripe_live_receipts r join netbud.stripe_live_attempts a on a.id=r.attempt_id where a.document_id=p_id
  union all
  select p.amount_cents from netbud.manual_settlements m join netbud.payments p on p.id=m.payment_id where m.document_id=p_id
 ) matched_payments;
 amount:=least((info->>'outstanding_cents')::bigint,(snapshot->>'payable_cents')::bigint-received_for_document);
 if coalesce(amount,0)<=0 then return jsonb_build_object('methods','[]'::jsonb);end if;
 if amount<50 then methods:=array_remove(methods,'card');end if;
 select s.details into strict details from netbud.document_payment_settings s where singleton;
 return jsonb_strip_nulls(jsonb_build_object('amount_cents',amount,'reference',info->>'reference','methods',methods,
  'bank_transfer',case when 'bank_transfer'=any(methods) then jsonb_build_object('bank_name',details->>'bank_name','account_name',details->>'account_name',
   'bsb',details->>'bsb','account_number',details->>'account_number','instructions',details->>'instructions') end,
  'payid',case when 'payid'=any(methods) then jsonb_build_object('payid',details->>'payid','registered_name',details->>'payid_name',
   'instructions',details->>'instructions') end));
end $instruction$;
revoke all on function public.netbud_document_instructions(uuid,uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.netbud_document_instructions(uuid,uuid,text,text,uuid) to service_role;

alter table netbud.stripe_live_attempts add column document_id uuid references netbud.financial_document_sources(invoice_id);

do $scoped_checkout$
declare original text; updated text;
begin
 original:=pg_get_functiondef('public.netbud_stripe_live_before_preview(text,jsonb,uuid,uuid,text,text)'::regprocedure);
 updated:=replace(original,$before$deposit integer;$before$,$after$deposit integer; document uuid; instructions jsonb;$after$);
 if original=updated then raise exception 'stripe_document_declaration_mismatch';end if;
 original:=updated;
 updated:=replace(updated,$before$select * into a from netbud.stripe_live_attempts where request_key=$before$,
  $after$document:=(p_data->>'document_id')::uuid;
  if document is not null then
   if p_data->>'purpose'<>'balance' or p_data->>'item_id' is not null or not exists(select 1 from netbud.financial_document_sources
    where invoice_id=document and order_id=oid) then raise exception 'invalid_transition';end if;
   perform 1 from netbud.document_payment_settings where singleton for share;
   instructions:=public.netbud_document_instructions(p_user,p_session,p_hash,p_email,document);
   if not coalesce((instructions->'methods') ? 'card',false) then raise exception 'invalid_transition';end if;
  end if;
  select * into a from netbud.stripe_live_attempts where request_key=$after$);
 if original=updated then raise exception 'stripe_document_identity_mismatch';end if;
 original:=updated;
 updated:=replace(updated,$before$or a.item_id is distinct from (p_data->>'item_id')::uuid then raise exception 'idempotency_conflict';$before$,
  $after$or a.item_id is distinct from (p_data->>'item_id')::uuid or a.document_id is distinct from document then raise exception 'idempotency_conflict';$after$);
 updated:=replace(updated,$before$or prior.item_id is distinct from (p_data->>'item_id')::uuid then raise exception 'invalid_transition';$before$,
  $after$or prior.item_id is distinct from (p_data->>'item_id')::uuid or prior.document_id is distinct from document then raise exception 'invalid_transition';$after$);
 updated:=replace(updated,$before$if total is null or total<1 or total>100000000$before$,
  $after$if document is not null then total:=least(total,(instructions->>'amount_cents')::bigint);end if;
  if total is null or total<1 or total>100000000$after$);
 updated:=replace(updated,$before$(order_id,item_id,purpose,request_key,request_hash,amount_cents)
   values(oid,(p_data->>'item_id')::uuid,p_data->>'purpose',(p_data->>'key')::uuid,p_data->>'hash',total)$before$,
  $after$(order_id,item_id,purpose,request_key,request_hash,amount_cents,document_id)
   values(oid,(p_data->>'item_id')::uuid,p_data->>'purpose',(p_data->>'key')::uuid,p_data->>'hash',total,document)$after$);
 if original=updated or strpos(updated,'values(oid,(p_data->>''item_id'')::uuid,p_data->>''purpose'',(p_data->>''key'')::uuid,p_data->>''hash'',total,document)')=0
  or strpos(updated,'prior.document_id is distinct from document')=0 or strpos(updated,'a.document_id is distinct from document')=0
  or strpos(updated,'total:=least(total,(instructions->>''amount_cents'')::bigint)')=0 then raise exception 'stripe_document_reservation_mismatch';end if;
 execute updated;
end $scoped_checkout$;

do $document_methods$
declare original text; updated text;
begin
 original:=pg_get_functiondef('public.netbud_owner_document(uuid,text,uuid,jsonb)'::regprocedure);
 updated:=replace(original,$before$and exists(select 1 from netbud.stripe_live_policy where enabled) then '["card"]'::jsonb end,$before$,
  $after$then to_jsonb(netbud.document_methods(document_id)) end,$after$);
 if original=updated then raise exception 'financial_document_methods_mismatch';end if;
 original:=updated;
 updated:=replace(original,$before$if kind_name in ('deposit_invoice','balance_invoice') then
   if projection$before$,$after$if kind_name in ('deposit_invoice','balance_invoice') then
   if p_data ? 'amount_cents' then
    if kind_name<>'balance_invoice' or jsonb_typeof(p_data->'amount_cents') is distinct from 'number'
     or (p_data->>'amount_cents')::bigint not between 1 and amount_due then raise exception 'invalid_input';end if;
    amount_due:=(p_data->>'amount_cents')::bigint;
    source:='partial:'||net_paid||':'||amount_due;
   end if;
   if projection$after$);
 if original=updated then raise exception 'financial_partial_invoice_mismatch';end if;
 original:=updated;
 updated:=replace(updated,$before$'issued_at',i.issued_at,'total_cents',i.total_cents)$before$,
  $after$'issued_at',i.issued_at,'total_cents',i.total_cents,'method_overrides',
   (select to_jsonb(methods)-'invoice_id' from netbud.document_payment_overrides methods where methods.invoice_id=i.id))$after$);
 if original=updated then raise exception 'financial_method_projection_mismatch';end if;
 original:=updated;
 updated:=replace(updated,$before$payment_date timestamptz; expiry timestamptz;$before$,
  $after$payment_date timestamptz; expiry timestamptz; stage jsonb; stage_number integer; milestone_due date; milestone_label text;$after$);
 updated:=replace(updated,$before$if p_data ? 'amount_cents' then$before$,$after$if p_data ? 'stage_index' then
    stage_number:=(p_data->>'stage_index')::int;
    if kind_name<>'balance_invoice' or p_data ? 'amount_cents' or stage_number not between 0 and 7 then raise exception 'invalid_input';end if;
    select * into proposal from netbud.quote_proposals where id=(p_data->>'source')::uuid and order_id=p_order and status='accepted';
    if not found then raise exception 'invalid_transition';end if;
    stage:=proposal.contents->'approved_payment'->'stages'->stage_number;
    if stage is null or (stage->>'amount_cents')::bigint>amount_due then raise exception 'invalid_transition';end if;
    amount_due:=(stage->>'amount_cents')::bigint;
    milestone_due:=(stage->>'due_date')::date;milestone_label:=stage->>'label';
    source:='milestone:'||proposal.id||':'||stage_number;
    proposal:=null;
   elsif p_data ? 'amount_cents' then$after$);
 updated:=replace(updated,$before$then 'Deposit due' else 'Outstanding balance' end,$before$,
  $after$then 'Deposit due' else coalesce(milestone_label,'Outstanding balance') end,$after$);
 updated:=replace(updated,$before$'payable_cents',amount_due,$before$,$after$'payable_cents',amount_due,'payment_due_date',milestone_due,$after$);
 if original=updated or strpos(updated,'source:=''milestone:''')=0 or strpos(updated,'payment_due_date')=0 then raise exception 'financial_milestone_projection_mismatch';end if;
 execute updated;
end $document_methods$;
commit;
