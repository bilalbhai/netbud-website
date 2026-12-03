begin;
-- Additive paid-preview ledger. Existing financial records are never rewritten.
alter table netbud.customers alter column phone drop not null;
create table netbud.homepage_previews (
 order_id uuid primary key references netbud.orders,
 request_key uuid unique not null,request_hash text not null,
 capability_hash text not null check(capability_hash~'^[a-f0-9]{64}$'),
 requirements jsonb not null default '{}',communication text not null check(communication in ('online','callback','email','phone')),
 contact_name text not null,contact_phone text,
 stage text not null default 'awaiting_payment' check(stage in ('awaiting_payment','payment_received','awaiting_business_information','design_in_progress','homepage_preview_ready','awaiting_customer_feedback','preview_approved','full_website_project_commenced','completed')),
 preview_url text check(preview_url is null or preview_url~'^https://[^[:space:]]+$'),
 created_at timestamptz not null default now()
);
create table netbud.homepage_credits (
 source_order uuid primary key references netbud.homepage_previews,
 target_order uuid unique not null references netbud.orders,
 target_item uuid unique not null references netbud.order_items,
 amount_cents integer not null default 5000 check(amount_cents=5000),
 created_at timestamptz not null default now()
);
alter table netbud.homepage_previews enable row level security;
alter table netbud.homepage_credits enable row level security;
revoke all on netbud.homepage_previews,netbud.homepage_credits from public,anon,authenticated,service_role;
insert into netbud.products(id,slug,name,price_cents,physical,sale_mode,tax_class,active)
select 21,'personalised-homepage-preview','Personalised Homepage Preview',5000,false,'fixed',tax_class,true from netbud.products where id=5;

create function public.netbud_preview(p_action text,p_data jsonb,p_hash text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare pr netbud.homepage_previews;o netbud.orders;a netbud.stripe_live_attempts;c uuid;oid uuid;item uuid;begin
 if not exists(select 1 from netbud.runtime_policy where environment='production') then raise exception 'access_denied';end if;
 if p_action='create' then
  if not exists(select 1 from netbud.production_readiness where intake_enabled and business_verified and recovery_verified) or not exists(select 1 from netbud.stripe_live_policy where enabled) then raise exception 'access_denied';end if;
  perform pg_advisory_xact_lock(hashtextextended(p_data->>'key',50));
  select * into pr from netbud.homepage_previews where request_key=(p_data->>'key')::uuid;
  if found then
   if pr.request_hash is distinct from p_data->>'hash' or pr.capability_hash is distinct from p_hash then raise exception 'idempotency_conflict';end if;
   select * into a from netbud.stripe_live_attempts where order_id=pr.order_id;
   return to_jsonb(a)||jsonb_build_object('should_create',false,'reference','NB-'||upper(pr.order_id::text));
  end if;
  if p_hash !~ '^[a-f0-9]{64}$' or coalesce(length(p_data->>'name'),0) not between 1 and 120 or coalesce(length(p_data->>'email'),0) not between 3 and 254 or not netbud.email_allowed(p_data->>'email') or jsonb_typeof(p_data->'requirements')<>'object' or octet_length(p_data::text)>14000 then raise exception 'invalid_input';end if;
  if pg_database_size(current_database())>(select database_soft_bytes from netbud.limits) then raise exception 'capacity_unavailable';end if;
  insert into netbud.customers(name,email,phone,business) values(p_data->>'name',p_data->>'email',nullif(p_data->>'phone',''),nullif(p_data->'requirements'->>'business','')) on conflict(email) do update set email=excluded.email returning id into c;
  insert into netbud.orders(customer_id,idempotency_key,request_hash,total_cents,shipping_cents,delivery,test_only)
   values(c,(p_data->>'key')::uuid,p_data->>'hash',5000,0,'none',false) returning id into oid;
  insert into netbud.order_items(order_id,product_id,quantity,snapshot,amount_cents,quote_status,artwork_status)
   select oid,id,1,jsonb_build_object('name',name,'price_cents',price_cents,'version',version,'tax_class',tax_class),5000,'not_required','not_required' from netbud.products where id=21 and active and price_cents=5000;
  if not found then raise exception 'invalid_product';end if;
  insert into netbud.homepage_previews(order_id,request_key,request_hash,capability_hash,requirements,communication,contact_name,contact_phone)
   values(oid,(p_data->>'key')::uuid,p_data->>'hash',p_hash,p_data->'requirements',p_data->>'communication',p_data->>'name',nullif(p_data->>'phone',''));
  insert into netbud.stripe_live_attempts(order_id,purpose,request_key,request_hash,amount_cents) values(oid,'balance',(p_data->>'key')::uuid,p_data->>'hash',5000) returning * into a;
  insert into netbud.audit(action,order_id,metadata) values('homepage_preview_reserved',oid,jsonb_build_object('attempt_id',a.id));
  return to_jsonb(a)||jsonb_build_object('should_create',true,'reference','NB-'||upper(oid::text));
 end if;
 select * into pr from netbud.homepage_previews where order_id=(p_data->>'order_id')::uuid;
 if pr.order_id is null or pr.capability_hash is distinct from p_hash then raise exception 'access_denied';end if;
 if p_action='status' then
  select * into a from netbud.stripe_live_attempts where order_id=pr.order_id;
  return jsonb_build_object('reference','NB-'||upper(pr.order_id::text),'state',a.state,'stage',pr.stage,'amount_cents',5000,'refunded_cents',a.refunded_cents);
 end if;
 raise exception 'invalid_input';
end $$;
revoke all on function public.netbud_preview(text,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.netbud_preview(text,jsonb,text) to service_role;

create function netbud.preview_paid() returns trigger language plpgsql set search_path='' as $$
declare oid uuid;begin
 select order_id into oid from netbud.stripe_live_attempts where id=new.attempt_id;
 update netbud.homepage_previews set stage=case when requirements='{}' then 'awaiting_business_information' else 'payment_received' end where order_id=oid and stage='awaiting_payment';
 return new;
end $$;
revoke all on function netbud.preview_paid() from public,anon,authenticated,service_role;
create trigger homepage_preview_paid after insert on netbud.stripe_live_receipts for each row execute function netbud.preview_paid();

alter function public.netbud_admin_write(uuid,text,jsonb,uuid,text) rename to netbud_admin_write_before_preview;
revoke all on function public.netbud_admin_write_before_preview(uuid,text,jsonb,uuid,text) from public,anon,authenticated,service_role;
create function public.netbud_admin_write(p_actor uuid,p_action text,p_data jsonb,p_key uuid,p_hash text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare oid uuid;cid uuid;source uuid;result jsonb;old_hash text;remaining integer;st jsonb;stages jsonb:='[]';gross integer;begin
 if p_action='preview_website' then
  if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied';end if;
  perform pg_advisory_xact_lock(hashtextextended(p_key::text,51));
  select response,hash into result,old_hash from netbud.admin_requests where actor=p_actor and key=p_key;
  if found then if old_hash<>p_hash then raise exception 'idempotency_conflict';end if;return result;end if;
  source:=(p_data->>'order_id')::uuid;perform public.netbud_order(p_actor,source);
  perform pg_advisory_xact_lock(hashtextextended(source::text,52));
  if not exists(select 1 from netbud.homepage_previews where order_id=source) then raise exception 'invalid_input';end if;
  select target_order into oid from netbud.homepage_credits where source_order=source;
  if oid is null then
   select id into oid from netbud.orders where request_hash='preview-website:'||source::text;
  end if;
  if oid is null then
   select customer_id into cid from netbud.orders where id=source;
   insert into netbud.orders(customer_id,idempotency_key,request_hash,total_cents,shipping_cents,delivery,test_only) values(cid,p_key,'preview-website:'||source::text,0,0,'none',false) returning id into oid;
   insert into netbud.order_items(order_id,product_id,quantity,snapshot,amount_cents,quote_status,artwork_status) select oid,id,1,jsonb_build_object('name',name,'price_cents',price_cents,'version',version,'tax_class',tax_class),0,'awaiting_quote','not_required' from netbud.products where id=1;
   insert into netbud.audit(actor,action,order_id,metadata) values(p_actor,'preview_website_created',oid,jsonb_build_object('preview_order',source));
  end if;
  result:=jsonb_build_object('order_id',oid,'reference','NB-'||upper(oid::text));insert into netbud.admin_requests values(p_actor,p_key,p_hash,result);return result;
 end if;
 if p_action='preview_update' then
  if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied';end if;
  perform pg_advisory_xact_lock(hashtextextended(p_key::text,51));
  select response,hash into result,old_hash from netbud.admin_requests where actor=p_actor and key=p_key;
  if found then if old_hash<>p_hash then raise exception 'idempotency_conflict';end if;return result;end if;
  oid:=(p_data->>'order_id')::uuid;perform public.netbud_order(p_actor,oid);
  if not exists(select 1 from netbud.stripe_live_receipts r join netbud.stripe_live_attempts a on a.id=r.attempt_id where a.order_id=oid and a.refunded_cents=0 and a.state='paid') then raise exception 'invalid_transition';end if;
  update netbud.homepage_previews set stage=p_data->>'stage',preview_url=nullif(p_data->>'preview_url','') where order_id=oid;
  if not found then raise exception 'invalid_input';end if;
  insert into netbud.audit(actor,action,order_id,metadata) values(p_actor,'preview_update',oid,jsonb_build_object('stage',p_data->>'stage'));
  return public.netbud_admin_write_before_preview(p_actor,'order_update',jsonb_build_object('order_id',oid,'message',(p_data->>'message')||E'\nProgress: '||replace(p_data->>'stage','_',' ')||case when nullif(p_data->>'preview_url','') is null then '' else E'\nYour homepage preview: '||(p_data->>'preview_url') end),p_key,p_hash);
 end if;
 if p_action='quote_draft' then
  if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied';end if;
  oid:=(p_data->>'order_id')::uuid;select customer_id into cid from netbud.orders where id=oid;
  perform pg_advisory_xact_lock(hashtextextended(cid::text,50));
  if exists(select 1 from netbud.order_items where id=(p_data->>'item_id')::uuid and order_id=oid and product_id in (1,11,12,13,14)) then
   select p.order_id into source from netbud.homepage_previews p join netbud.orders o on o.id=p.order_id
    where o.customer_id=cid and exists(select 1 from netbud.stripe_live_attempts a join netbud.stripe_live_receipts r on r.attempt_id=a.id where a.order_id=p.order_id and a.state='paid' and a.amount_cents=5000 and a.refunded_cents=0)
    and not exists(select 1 from netbud.stripe_live_disputes d join netbud.stripe_live_attempts a on a.id=d.attempt_id where a.order_id=p.order_id and d.requires_review)
    and not exists(select 1 from netbud.homepage_credits cr where cr.source_order=p.order_id and (cr.target_order<>oid or cr.target_item<>(p_data->>'item_id')::uuid)) order by p.created_at limit 1;
   gross:=(p_data->>'amount_cents')::int;
   if source is not null and gross>=5000 then
    insert into netbud.homepage_credits(source_order,target_order,target_item) values(source,oid,(p_data->>'item_id')::uuid) on conflict(source_order) do nothing;
    remaining:=5000;
    for st in select * from jsonb_array_elements(p_data->'milestones') loop
     if (st->>'amount_cents')::int<=remaining then remaining:=remaining-(st->>'amount_cents')::int;
     else stages:=stages||jsonb_build_array(jsonb_set(st,'{amount_cents}',to_jsonb((st->>'amount_cents')::int-remaining)));remaining:=0;end if;
    end loop;
    p_data:=p_data||jsonb_build_object('amount_cents',gross-5000,'deposit_cents',greatest(0,(p_data->>'deposit_cents')::int-5000),'milestones',stages,'scope',(p_data->>'scope')||E'\nOriginal total: A$'||(gross/100.0)::text||E'\nHomepage preview credit: A$50.00');
   end if;
  end if;
 end if;
 return public.netbud_admin_write_before_preview(p_actor,p_action,p_data,p_key,p_hash);
end $$;
revoke all on function public.netbud_admin_write(uuid,text,jsonb,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.netbud_admin_write(uuid,text,jsonb,uuid,text) to service_role;
alter function public.netbud_admin_read(uuid,text,jsonb) rename to netbud_admin_read_before_preview;
revoke all on function public.netbud_admin_read_before_preview(uuid,text,jsonb) from public,anon,authenticated,service_role;
create function public.netbud_admin_read(p_actor uuid,p_resource text,p_query jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;pr jsonb;begin
 result:=public.netbud_admin_read_before_preview(p_actor,p_resource,p_query);
 if p_resource='order' then
  select jsonb_build_object('stage',stage,'requirements',requirements,'communication',communication,'contact_name',contact_name,'contact_phone',contact_phone,'preview_url',preview_url) into pr from netbud.homepage_previews where order_id=(p_query->>'id')::uuid;
  if pr is not null then result:=result||jsonb_build_object('homepage_preview',pr);end if;
 end if;return result;
end $$;
revoke all on function public.netbud_admin_read(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.netbud_admin_read(uuid,text,jsonb) to service_role;

alter function public.netbud_customer_auth(text,uuid,uuid,text,text,uuid,integer) rename to netbud_customer_auth_before_preview;
revoke all on function public.netbud_customer_auth_before_preview(text,uuid,uuid,text,text,uuid,integer) from public,anon,authenticated,service_role;
create function public.netbud_customer_auth(p_action text,p_user uuid default null,p_session uuid default null,p_hash text default null,p_email text default null,p_order uuid default null,p_page integer default 0) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;rows jsonb:='[]';o jsonb;pr jsonb;q netbud.quote_versions;item uuid;cid uuid;oid uuid;begin
 if p_action='accept_quote' then
  perform public.netbud_customer_auth_before_preview('session',p_user,p_session,p_hash,p_email,null,0);
  select contact_id into cid from netbud.customer_accounts where user_id=p_user and verified_email=p_email;
  select v.* into q from netbud.quote_versions v join netbud.quotes x on x.id=v.quote_id join netbud.orders z on z.id=x.order_id where v.id=p_order and z.customer_id=cid and not z.test_only for update of v;
  if q.id is null or q.expires_at<=now() or q.version<>(select max(version) from netbud.quote_versions where quote_id=q.quote_id) then raise exception 'access_denied';end if;
  select w.item_id into item from netbud.quote_workflow w where w.version_id=q.id and w.stage='prepared';
  if item is null then raise exception 'invalid_transition';end if;
  insert into netbud.quote_acceptances(quote_version_id,customer_id,accepted_at) values(q.id,cid,now()) on conflict do nothing;
  update netbud.quote_workflow set approval_evidence='Verified customer email OTP account acceptance' where version_id=q.id;
  update netbud.order_items set quote_status='accepted' where id=item;
  select order_id into oid from netbud.order_items where id=item;
  insert into netbud.audit(action,order_id,metadata) values('customer_quote_accepted',oid,jsonb_build_object('version_id',q.id));
  return jsonb_build_object('accepted',true);
 end if;
 result:=public.netbud_customer_auth_before_preview(p_action,p_user,p_session,p_hash,p_email,p_order,p_page);
 if p_action='enrol' then update netbud.customer_accounts a set contact_id=c.id from netbud.customers c where a.user_id=p_user and a.verified_email=p_email and c.email=p_email and (a.contact_id is null or a.contact_id=c.id);end if;
 if p_action='orders' then
  for o in select * from jsonb_array_elements(result->'orders') loop
   select jsonb_build_object('stage',stage,'preview_url',preview_url) into pr from netbud.homepage_previews where order_id=(o->>'id')::uuid;
   o:=o||jsonb_build_object('quotes',(select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'version',v.version,'scope',v.scope,'total_cents',v.total_cents,'expires_at',v.expires_at,'accepted',exists(select 1 from netbud.quote_acceptances ac where ac.quote_version_id=v.id))),'[]') from netbud.quotes x join netbud.quote_versions v on v.quote_id=x.id join netbud.quote_workflow w on w.version_id=v.id where x.order_id=(o->>'id')::uuid and w.stage='prepared' and v.version=(select max(version) from netbud.quote_versions where quote_id=x.id)));
   rows:=rows||jsonb_build_array(case when pr is null then o else o||jsonb_build_object('homepage_preview',pr) end);
  end loop;result:=jsonb_set(result,'{orders}',rows);
 end if;return result;
end $$;
revoke all on function public.netbud_customer_auth(text,uuid,uuid,text,text,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.netbud_customer_auth(text,uuid,uuid,text,text,uuid,integer) to service_role;
alter function public.netbud_stripe_live(text,jsonb,uuid,uuid,text,text) rename to netbud_stripe_live_before_preview;
revoke all on function public.netbud_stripe_live_before_preview(text,jsonb,uuid,uuid,text,text) from public,anon,authenticated,service_role;
create function public.netbud_stripe_live(p_action text,p_data jsonb,p_user uuid default null,p_session uuid default null,p_hash text default null,p_email text default null) returns jsonb language plpgsql security definer set search_path='' as $$ begin
 if p_action='reserve' and exists(select 1 from netbud.homepage_credits c where c.target_order=(p_data->>'order_id')::uuid and (not exists(select 1 from netbud.stripe_live_attempts a where a.order_id=c.source_order and a.state='paid' and a.refunded_cents=0) or exists(select 1 from netbud.stripe_live_disputes d join netbud.stripe_live_attempts a on a.id=d.attempt_id where a.order_id=c.source_order and d.requires_review))) then raise exception 'invalid_transition';end if;
 return public.netbud_stripe_live_before_preview(p_action,p_data,p_user,p_session,p_hash,p_email);
end $$;
revoke all on function public.netbud_stripe_live(text,jsonb,uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.netbud_stripe_live(text,jsonb,uuid,uuid,text,text) to service_role;
commit;
