begin;
-- Native Supabase customer identities remain separate from privileged staff and contact records.
create table netbud.customer_accounts (
 user_id uuid primary key references auth.users(id), verified_email text unique not null,
 contact_id uuid unique references netbud.customers(id), created_at timestamptz not null default now(),
 check(verified_email=lower(trim(verified_email)) and length(verified_email) between 3 and 254)
);
create table netbud.customer_auth_sessions (
 token_hash text primary key check(token_hash~'^[a-f0-9]{64}$'),
 user_id uuid not null references netbud.customer_accounts(user_id), auth_session_id uuid not null,
 created_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '30 days',
 revoked_at timestamptz, check(expires_at<=created_at+interval '30 days')
);
alter table netbud.customer_accounts enable row level security;
alter table netbud.customer_auth_sessions enable row level security;
revoke all on netbud.customer_accounts,netbud.customer_auth_sessions from public,anon,authenticated,service_role;

create function netbud.customer_identity(p_user uuid,p_session uuid,p_email text) returns boolean
language sql stable security definer set search_path='' as $$
 select p_email=lower(trim(p_email)) and not exists(select 1 from netbud.staff where user_id=p_user)
 and exists(select 1 from auth.users where id=p_user and lower(email)=p_email and email_confirmed_at is not null and deleted_at is null and (banned_until is null or banned_until<now()))
 and exists(select 1 from auth.sessions where id=p_session and user_id=p_user and (not_after is null or not_after>now()))
$$;

create function public.netbud_customer_auth(p_action text,p_user uuid default null,p_session uuid default null,p_hash text default null,p_email text default null,p_order uuid default null,p_page integer default 0) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a netbud.customer_accounts;cid uuid;result jsonb;begin
 if p_action='eligible' then
  return jsonb_build_object('eligible',not exists(select 1 from auth.users u join netbud.staff s on s.user_id=u.id where lower(u.email)=p_email));
 end if;
 if not netbud.customer_identity(p_user,p_session,p_email) then raise exception 'access_denied';end if;
 if p_action='enrol' then
  perform pg_advisory_xact_lock(hashtextextended(p_user::text,0));
  select id into cid from netbud.customers where email=p_email;
  insert into netbud.customer_accounts(user_id,verified_email,contact_id) values(p_user,p_email,cid) on conflict(user_id) do nothing;
 end if;
 select * into a from netbud.customer_accounts where user_id=p_user and verified_email=p_email;
 if a.user_id is null then raise exception 'access_denied';end if;
 if p_action='enrol' then
  insert into netbud.customer_auth_sessions(token_hash,user_id,auth_session_id) values(p_hash,p_user,p_session);
  return jsonb_build_object('authenticated',true,'expires_in',2592000);
 end if;
 if not exists(select 1 from netbud.customer_auth_sessions where token_hash=p_hash and user_id=p_user and auth_session_id=p_session and revoked_at is null and expires_at>now()) then raise exception 'access_denied';end if;
 if p_action='logout' then update netbud.customer_auth_sessions set revoked_at=now() where token_hash=p_hash;return jsonb_build_object('signed_out',true);end if;
 if p_action='session' then return jsonb_build_object('authenticated',true);end if;
 if p_action<>'orders' or p_page is null or p_page not between 0 and 10000 then raise exception 'invalid_input';end if;
 -- No staff notes, private file paths, payment evidence, tokens or provider identifiers are projected.
 select coalesce(jsonb_agg(row_data order by created_at desc),'[]') into result from (
 select o.created_at,jsonb_build_object('id',o.id,'reference','NB-'||upper(o.id::text),'created_at',o.created_at,'status',o.status,
 'total_cents',(select effective_total from netbud.admin_orders where id=o.id),'shipping_cents',o.shipping_cents,'currency',o.currency,'delivery',o.delivery,'address',o.address,
 'payment_summary',netbud.payment_summary(o.id),
 'items',(select coalesce(jsonb_agg(jsonb_build_object('name',i.snapshot->>'name','quantity',i.quantity,'amount_cents',netbud.item_due(i.id),'tax_class',i.snapshot->>'tax_class','payment_status',i.payment_status,'quote_status',i.quote_status,'artwork_status',i.artwork_status,'production_status',i.fulfilment_status)),'[]') from netbud.order_items i where i.order_id=o.id),
 'shipments',(select coalesce(jsonb_agg(jsonb_build_object('tracking',s.tracking,'status',s.status,'updated_at',s.updated_at,'dispatched_at',s.dispatched_at,'carrier',s.carrier)),'[]') from netbud.deliveries s where s.order_id=o.id),
 'timeline',(select coalesce(jsonb_agg(jsonb_build_object('message',u.message,'created_at',u.created_at) order by u.created_at),'[]') from netbud.customer_updates u where u.order_id=o.id)
 ) row_data from netbud.orders o where o.customer_id=a.contact_id and (p_order is null or o.id=p_order)
 and (not o.test_only or not exists(select 1 from netbud.runtime_policy where environment='production'))
 order by o.created_at desc limit 20 offset p_page*20
 ) rows;
 return jsonb_build_object('authenticated',true,'orders',result,'page',p_page,'page_size',20);
end $$;

create function public.netbud_customer_create(p_user uuid,p_session uuid,p_hash text,p_email text,p_body jsonb,p_key uuid,p_request_hash text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a netbud.customer_accounts;result jsonb;cid uuid;begin
 perform public.netbud_customer_auth('session',p_user,p_session,p_hash,p_email);
 if p_body->'customer'->>'email' is distinct from p_email then raise exception 'access_denied';end if;
 result:=public.netbud_create(p_body,p_key,p_request_hash);
 select customer_id into cid from netbud.orders where id=(result->>'id')::uuid;
 update netbud.customer_accounts set contact_id=cid where user_id=p_user and (contact_id is null or contact_id=cid);
 if not found then raise exception 'access_denied';end if;
 return result;
end $$;
revoke all on function netbud.customer_identity(uuid,uuid,text),public.netbud_customer_auth(text,uuid,uuid,text,text,uuid,integer),public.netbud_customer_create(uuid,uuid,text,text,jsonb,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.netbud_customer_auth(text,uuid,uuid,text,text,uuid,integer),public.netbud_customer_create(uuid,uuid,text,text,jsonb,uuid,text) to service_role;
commit;
