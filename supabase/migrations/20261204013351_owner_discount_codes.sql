begin;

create table netbud.discount_codes (
 id uuid primary key default gen_random_uuid(),
 code text not null unique check(code ~ '^[A-Z0-9][A-Z0-9-]{2,23}$'),
 kind text not null check(kind in ('amount','percent')),
 value integer not null check(value>0),
 minimum_cents integer not null default 0,
 product_ids integer[] not null default '{}',
 starts_at timestamptz,
 expires_at timestamptz,
 maximum_uses integer,
 customer_limit integer,
 enabled boolean not null default false,
 revision integer not null default 1,
 created_at timestamptz not null default now()
);
create table netbud.discount_redemptions (
 order_id uuid primary key references netbud.orders(id),
 discount_id uuid not null references netbud.discount_codes(id),
 customer_id uuid not null references netbud.customers(id),
 discount_code text not null,
 amount_cents integer not null check(amount_cents>0),
 redeemed_at timestamptz not null default now()
);
create index discount_redemptions_usage_idx on netbud.discount_redemptions(discount_id,customer_id);
alter table netbud.discount_codes enable row level security;
alter table netbud.discount_redemptions enable row level security;
revoke all on netbud.discount_codes,netbud.discount_redemptions from public,anon,authenticated,service_role;

create function public.netbud_owner_discounts(p_actor uuid,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $function$
declare
 code_row netbud.discount_codes; canonical text; amount integer; min_order integer; kind_text text;
 products integer[]; start_time timestamptz; stop_time timestamptz; global_max integer; per_customer integer;
begin
 if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied';end if;
 if p_action='list' then
  return (select coalesce(jsonb_agg(to_jsonb(d)||jsonb_build_object('use_count',
    (select count(*) from netbud.discount_redemptions r join netbud.orders o on o.id=r.order_id
     where r.discount_id=d.id and o.status<>'cancelled')) order by d.created_at desc),'[]') from netbud.discount_codes d);
 end if;
 if p_action is distinct from 'save' then raise exception 'invalid_input';end if;
 canonical:=upper(btrim(p_data->>'code'));kind_text:=p_data->>'kind';amount:=(p_data->>'value')::int;
 min_order:=(p_data->>'minimum_cents')::int;start_time:=(p_data->>'starts_at')::timestamptz;stop_time:=(p_data->>'expires_at')::timestamptz;
 global_max:=(p_data->>'maximum_uses')::int;per_customer:=(p_data->>'customer_limit')::int;
 if coalesce(canonical,'') !~ '^[A-Z0-9][A-Z0-9-]{2,23}$' or kind_text is null or kind_text not in ('amount','percent')
   or amount is null or amount not between 1 and (case when kind_text='amount' then 1000000 else 10000 end)
   or min_order is null or min_order not between 0 and 2000000000
   or (start_time is not null and stop_time is not null and start_time>=stop_time)
   or (global_max is not null and global_max not between 1 and 10000) or (per_customer is not null and per_customer not between 1 and 10000)
   or jsonb_typeof(p_data->'enabled') is distinct from 'boolean'
   or jsonb_typeof(p_data->'product_ids') is distinct from 'array' then raise exception 'invalid_input';end if;
 select coalesce(array_agg(distinct p::int),'{}') into products from jsonb_array_elements_text(p_data->'product_ids') p;
 if cardinality(products)>300 or exists(select 1 from unnest(products) p
   where not exists(select 1 from netbud.products where id=p and id<>21 and sale_mode='fixed'))
   then raise exception 'invalid_input';end if;

 if p_data->>'id' is null then
  insert into netbud.discount_codes(code,kind,value,minimum_cents,product_ids,starts_at,expires_at,maximum_uses,customer_limit,enabled)
   values(canonical,kind_text,amount,min_order,products,start_time,stop_time,global_max,per_customer,(p_data->>'enabled')::boolean)
   returning * into code_row;
 else
  update netbud.discount_codes set code=canonical,kind=kind_text,value=amount,minimum_cents=min_order,product_ids=products,
   starts_at=start_time,expires_at=stop_time,maximum_uses=global_max,customer_limit=per_customer,
   enabled=(p_data->>'enabled')::boolean,revision=revision+1
   where id=(p_data->>'id')::uuid and revision=(p_data->>'revision')::int returning * into code_row;
  if not found then raise exception 'idempotency_conflict';end if;
 end if;
 insert into netbud.audit(actor,action,metadata) values(p_actor,'discount_settings_saved',jsonb_build_object('id',code_row.id,'revision',code_row.revision));
 return to_jsonb(code_row);
exception when unique_violation then raise exception 'discount_code_exists';
end
$function$;

-- Allocate a single discount across eligible item totals. Consecutive rounded
-- cumulative shares keep cents deterministic and the sum exactly equal to the discount.
create function netbud.price_discount(p_items jsonb,p_code text,p_customer_email text default null) returns jsonb
language plpgsql set search_path='' as $function$
declare rule netbud.discount_codes; eligible bigint; discount integer; allocation jsonb; used_total integer; used_customer integer;
begin
 if p_code is null then return jsonb_build_object('amount',0,'lines','{}'::jsonb);end if;
 if p_code !~ '^[A-Z0-9][A-Z0-9-]{2,23}$' then raise exception 'discount_unavailable';end if;
 if exists(select 1 from jsonb_array_elements(p_items) item group by (item->>'product_id')::int having count(*)>1)
   then raise exception 'invalid_input';end if;
 if p_customer_email is null then
  select * into rule from netbud.discount_codes where code=p_code;
 else
  select * into rule from netbud.discount_codes where code=p_code for update;
 end if;
 if not found or not rule.enabled or rule.starts_at>now() or rule.expires_at<=now() then raise exception 'discount_unavailable';end if;
 if rule.maximum_uses is not null or (p_customer_email is not null and rule.customer_limit is not null) then
  select count(*),count(*) filter(where c.email=p_customer_email) into used_total,used_customer
   from netbud.discount_redemptions r join netbud.orders o on o.id=r.order_id join netbud.customers c on c.id=r.customer_id
   where r.discount_id=rule.id and o.status<>'cancelled';
  if used_total>=rule.maximum_uses or used_customer>=rule.customer_limit then raise exception 'discount_unavailable';end if;
 end if;
 select coalesce(sum(p.price_cents::bigint*(item->>'quantity')::int),0) into eligible
  from jsonb_array_elements(p_items) item join netbud.products p on p.id=(item->>'product_id')::int
  where p.active and p.id<>21 and p.sale_mode='fixed' and (cardinality(rule.product_ids)=0 or p.id=any(rule.product_ids));
 if eligible=0 or eligible<rule.minimum_cents then raise exception 'discount_unavailable';end if;
 discount:=least(eligible,case when rule.kind='amount' then rule.value else round(eligible::numeric*rule.value/10000)::bigint end);
 if discount<=0 then raise exception 'discount_unavailable';end if;
 with line as (
  select p.id,p.price_cents::bigint*(item->>'quantity')::int as value
   from jsonb_array_elements(p_items) item join netbud.products p on p.id=(item->>'product_id')::int
   where p.active and p.id<>21 and p.sale_mode='fixed' and (cardinality(rule.product_ids)=0 or p.id=any(rule.product_ids))
 ), running as (
  select id,value,sum(value) over(order by id) as cumulative from line
 )
 select jsonb_object_agg(id::text,(floor(cumulative*discount/eligible)-floor((cumulative-value)*discount/eligible))::int)
  into allocation from running;
 return jsonb_build_object('id',rule.id,'code',rule.code,'amount',discount,'lines',allocation);
end
$function$;
revoke all on function netbud.price_discount(jsonb,text,text) from public,anon,authenticated,service_role;

create function public.netbud_discount_estimate(p_items jsonb,p_delivery text,p_code text) returns jsonb
language plpgsql security definer set search_path='' as $function$
declare base jsonb; discount jsonb; amount integer; total integer;
begin
 perform 1 from netbud.products p where p.id in
   (select (i->>'product_id')::int from jsonb_array_elements(p_items) i) order by p.id for share;
 base:=public.netbud_estimate(p_items,p_delivery);
 discount:=netbud.price_discount(p_items,p_code);amount:=(discount->>'amount')::int;
 total:=(base->>'total_cents')::int-amount;
 if total<50 then raise exception 'discount_unavailable';end if;
 return base||jsonb_build_object('subtotal_cents',(base->>'total_cents')::int-(base->>'shipping_cents')::int,
  'discount_cents',amount,'discount_code',discount->>'code','total_cents',total);
end
$function$;

-- Keep existing order snapshots, quote guards, customer matching and sequential reference generation.
do $upgrade$
declare original text; updated text; before_insert text; item_amount text; before_outbox text; replay text; success text;
begin
 original:=pg_get_functiondef('public.netbud_create_base(jsonb,uuid,text)'::regprocedure);
 before_insert:='insert into netbud.customers(email,name,phone,business)';
 item_amount:='case when p.sale_mode=''quote'' then 0 else p.price_cents*(x->>''quantity'')::int end,';
 before_outbox:='insert into netbud.outbox(dedupe_key,message_type,recipient,order_id)';
 replay:='''replayed'',true)';
 success:='''replayed'',false)';
 if strpos(original,'customer_email text;')=0 or strpos(original,before_insert)=0 or strpos(original,item_amount)=0 or strpos(original,before_outbox)=0
   or strpos(original,replay)=0 or strpos(original,success)=0 then
  raise exception 'Unexpected order writer layout; discount migration stopped';end if;
 updated:=replace(original,'customer_email text;','customer_email text; applied_discount jsonb; discount_amount integer:=0;');
 updated:=replace(updated,before_insert,$patch$
  if p_body ? 'discount_code' then
   applied_discount:=netbud.price_discount(p_body->'items',p_body->>'discount_code',customer_email);
   discount_amount:=(applied_discount->>'amount')::int;
   subtotal:=subtotal-discount_amount;
   if subtotal+shipping<50 then raise exception 'discount_unavailable';end if;
  end if;
  $patch$||before_insert);
 updated:=replace(updated,item_amount,'case when p.sale_mode=''quote'' then 0 else p.price_cents*(x->>''quantity'')::int-coalesce((applied_discount->''lines''->>p.id::text)::int,0) end,');
 updated:=replace(updated,before_outbox,$patch$
  if discount_amount>0 then
   insert into netbud.discount_redemptions(order_id,discount_id,customer_id,discount_code,amount_cents)
    values(oid,(applied_discount->>'id')::uuid,c,applied_discount->>'code',discount_amount);
  end if;
  $patch$||before_outbox);
 updated:=replace(updated,replay,$patch$'replayed',true,'discount_cents',coalesce((select amount_cents from netbud.discount_redemptions where order_id=o.id),0))$patch$);
 updated:=replace(updated,success,$patch$'replayed',false,'discount_cents',discount_amount)$patch$);
 execute updated;
end
$upgrade$;
revoke all on function public.netbud_owner_discounts(uuid,text,jsonb),public.netbud_discount_estimate(jsonb,text,text) from public,anon,authenticated;
grant execute on function public.netbud_owner_discounts(uuid,text,jsonb),public.netbud_discount_estimate(jsonb,text,text) to service_role;
commit;
