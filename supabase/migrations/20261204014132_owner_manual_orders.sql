begin;

create table netbud.manual_order_drafts (
 id uuid primary key,
 actor uuid not null references netbud.staff(user_id),
 state text not null default 'draft' check(state in ('draft','created','discarded')),
 revision integer not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 payload jsonb,
 customer_id uuid references netbud.customers(id),
 order_id uuid unique references netbud.orders(id),
 check((state='draft')=(payload is not null)),
 check((state='created')=(order_id is not null))
);
create index manual_order_drafts_recent on netbud.manual_order_drafts(updated_at desc) where state='draft';
alter table netbud.manual_order_drafts enable row level security;
revoke all on netbud.manual_order_drafts from public,anon,authenticated,service_role;

create function public.netbud_owner_manual_order(p_actor uuid,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $function$
declare
 draft netbud.manual_order_drafts; selection uuid; draft_id uuid; expected_rev integer;
 input_order jsonb; prepared jsonb; outcome jsonb; contact text; order_uid uuid;
 query_text text;
begin
 if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied';end if;
 if p_action='customers' then
  query_text:=lower(btrim(p_data->>'search'));
  if coalesce(length(query_text),0) not between 3 and 120 then raise exception 'invalid_input';end if;
  return (select coalesce(jsonb_agg(to_jsonb(hits)),'[]') from (
    select id,name,email,phone from netbud.customers
    where strpos(lower(name),query_text)>0 or strpos(email,query_text)>0 or strpos(phone,query_text)>0
    order by name,id limit 20) hits);
 end if;
 if p_action='list' then
  return (select coalesce(jsonb_agg(to_jsonb(open_drafts) order by updated_at desc),'[]') from (
    select id,revision,updated_at,payload->'customer'->>'name' as customer_name
    from netbud.manual_order_drafts where state='draft' order by updated_at desc limit 50
  ) open_drafts);
 end if;
 if p_action is null or p_action not in ('get','save','estimate','create','discard') then raise exception 'invalid_input';end if;
 draft_id:=(p_data->>'id')::uuid;
 if draft_id is null then raise exception 'invalid_input';end if;
 perform pg_advisory_xact_lock(hashtextextended(draft_id::text,87));
 select * into draft from netbud.manual_order_drafts where id=draft_id for update;
 if p_action='save' then
  expected_rev:=(p_data->>'revision')::int;
  input_order:=p_data->'payload';selection:=(p_data->>'customer_id')::uuid;
  if expected_rev is null or jsonb_typeof(input_order) is distinct from 'object' then raise exception 'invalid_input';end if;
  if selection is not null and not exists(select 1 from netbud.customers where id=selection and email=input_order->'customer'->>'email')
   then raise exception 'invalid_input';end if;
  if draft.id is null and expected_rev=0 then
   insert into netbud.manual_order_drafts(id,actor,payload,customer_id) values(draft_id,p_actor,input_order,selection) returning * into draft;
  elsif draft.state='draft' and draft.payload=input_order and draft.customer_id is not distinct from selection
     and draft.revision in (expected_rev,expected_rev+1) then
   return jsonb_build_object('id',draft.id,'revision',draft.revision);
  elsif draft.state='draft' and draft.revision=expected_rev then
   update netbud.manual_order_drafts set payload=input_order,customer_id=selection,revision=revision+1,updated_at=now()
    where id=draft.id returning * into draft;
  else raise exception 'idempotency_conflict';end if;
  return jsonb_build_object('id',draft.id,'revision',draft.revision);
 end if;
 if draft.id is null then raise exception 'not_found';end if;
 if p_action='create' and draft.state='created' then
  return (select jsonb_build_object('order_id',o.id,'reference',netbud.order_reference(o.id),'total_cents',o.total_cents,'replayed',true)
   from netbud.orders o where o.id=draft.order_id);
 end if;
 if draft.state<>'draft' then raise exception 'invalid_transition';end if;
 if p_action='get' then
  return jsonb_build_object('id',draft.id,'revision',draft.revision,'payload',draft.payload,'customer_id',draft.customer_id);
 end if;
 if (p_data->>'revision')::int is distinct from draft.revision then raise exception 'idempotency_conflict';end if;
 if p_action='discard' then
  update netbud.manual_order_drafts set state='discarded',payload=null,customer_id=null,updated_at=now() where id=draft.id;
  insert into netbud.audit(actor,action,metadata) values(p_actor,'manual_order_draft_discarded',jsonb_build_object('draft_id',draft.id));
  return jsonb_build_object('state','discarded');
 end if;
 input_order:=draft.payload;
 if p_action='create' then
  perform 1 from netbud.business_settings where singleton for share;
  perform 1 from netbud.products where id in (select (x->>'product_id')::int from jsonb_array_elements(input_order->'items') x) order by id for share;
  if input_order ? 'discount_code' then
   perform 1 from netbud.discount_codes where code=input_order->>'discount_code' for update;
  end if;
 end if;
 if input_order ? 'discount_code' then
  prepared:=public.netbud_discount_estimate(input_order->'items',input_order->>'delivery',input_order->>'discount_code');
 else
  prepared:=public.netbud_estimate(input_order->'items',input_order->>'delivery');
 end if;
 if p_action='estimate' then return prepared;end if;
 if (prepared->>'total_cents')::int is distinct from (p_data->>'total_cents')::int then raise exception 'price_changed';end if;
 contact:=input_order->'customer'->>'email';
 outcome:=public.netbud_create(input_order,draft.id,encode(sha256(convert_to(input_order::text,'UTF8')),'hex'));
 if (outcome->>'replayed')::boolean is true then raise exception 'idempotency_conflict';end if;
 order_uid:=(outcome->>'id')::uuid;
 select customer_id into strict selection from netbud.orders where id=order_uid;
 update netbud.customer_accounts set contact_id=selection where verified_email=contact and contact_id is null;
 insert into netbud.audit(actor,action,order_id,metadata)
  values(p_actor,'manual_order_created',order_uid,jsonb_build_object('draft_id',draft.id));
 update netbud.manual_order_drafts set state='created',payload=null,customer_id=selection,order_id=order_uid,updated_at=now()
  where id=draft.id;
 return jsonb_build_object('order_id',order_uid,'reference',netbud.order_reference(order_uid),'total_cents',(outcome->>'total_cents')::int,'replayed',false);
end
$function$;
revoke all on function public.netbud_owner_manual_order(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.netbud_owner_manual_order(uuid,text,jsonb) to service_role;
commit;
