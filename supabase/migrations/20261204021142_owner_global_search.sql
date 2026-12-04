begin;

create function public.netbud_owner_find(p_actor uuid,p_search text default null,p_enquiry uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $function$
declare term text; result jsonb;
begin
 if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied';end if;
 if p_enquiry is not null then
  if p_search is not null then raise exception 'invalid_input';end if;
  select jsonb_build_object('id',e.id,'date',e.created_at,'status',e.status,'type',e.form_type,
      'source',e.source_url,'fields',e.fields) into result from netbud.enquiries e where e.id=p_enquiry;
  if not found then raise exception 'not_found';end if;
  return result;
 end if;
 term:=lower(btrim(p_search));
 if coalesce(length(term),0) not between 3 and 100 or term~'[[:cntrl:]]' then raise exception 'invalid_input';end if;
 with matching_orders as (
   select jsonb_build_object('kind','order','id',o.id,'title','Order #'||netbud.order_reference(o.id),'subtitle',c.name,'state',o.status) as data
   from netbud.orders o join netbud.customers c on c.id=o.customer_id
   where not o.test_only and (strpos(lower(netbud.order_reference(o.id)),term)>0 or strpos(lower(c.name),term)>0 or strpos(c.email,term)>0
    or exists(select 1 from netbud.order_items i where i.order_id=o.id and strpos(lower(i.snapshot->>'name'),term)>0))
   order by o.created_at desc,o.id limit 8
 ), matching_customers as (
   select jsonb_build_object('kind','customer','id',c.id,'title',c.name,'subtitle',c.email,'name',c.name,'email',c.email,'phone',c.phone) as data
   from netbud.customers c where (strpos(lower(c.name),term)>0 or strpos(c.email,term)>0 or strpos(c.phone,term)>0)
    and (exists(select 1 from netbud.orders o where o.customer_id=c.id and not o.test_only)
      or exists(select 1 from netbud.customer_accounts a where a.contact_id=c.id))
   order by c.name,c.id limit 8
 ), matching_enquiries as (
   select jsonb_build_object('kind','enquiry','id',e.id,'title',coalesce(e.fields->>'name',e.form_type),
    'subtitle',e.form_type,'state',e.status) as data
   from netbud.enquiries e where strpos(lower(e.form_type),term)>0 or strpos(lower(e.fields->>'name'),term)>0
     or strpos(lower(e.fields->>'email'),term)>0 or strpos(e.fields->>'phone',term)>0
   order by e.created_at desc,e.id limit 8
 ), matching_projects as (
   select jsonb_build_object('kind','project','id',o.id,'title',i.snapshot->>'name',
    'subtitle','Order #'||netbud.order_reference(o.id),'state',coalesce(h.stage,i.fulfilment_status)) as data
   from netbud.order_items i join netbud.orders o on o.id=i.order_id and not o.test_only
   join netbud.customers c on c.id=o.customer_id left join netbud.homepage_previews h on h.order_id=o.id
   where i.product_id in (1,11,12,13,14,21)
     and (strpos(lower(i.snapshot->>'name'),term)>0 or strpos(lower(c.name),term)>0 or strpos(lower(netbud.order_reference(o.id)),term)>0)
   order by o.created_at desc,o.id,i.id limit 8
 )
 select coalesce(jsonb_agg(data),'[]') into result from (
   select * from matching_orders union all select * from matching_customers
   union all select * from matching_enquiries union all select * from matching_projects
 ) matches;
 return result;
end
$function$;
revoke all on function public.netbud_owner_find(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.netbud_owner_find(uuid,text,uuid) to service_role;

create function public.netbud_owner_contact(p_actor uuid,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare customer netbud.customers; account netbud.customer_accounts; result jsonb;
 given_name text; family_name text; phone_number text; business_name text; first_gap integer;
begin
 if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied';end if;
 if p_action is null or p_action not in ('get','save') then raise exception 'invalid_input';end if;
 select * into customer from netbud.customers where id=(p_data->>'id')::uuid for update;
 if not found then raise exception 'not_found';end if;
 select * into account from netbud.customer_accounts where contact_id=customer.id for update;
 if p_action='save' then
  if coalesce(p_data->>'version','') is distinct from md5(to_jsonb(customer)::text||coalesce(to_jsonb(account)::text,'')) then
   raise exception 'idempotency_conflict';end if;
  given_name:=btrim(p_data->>'first_name');
  family_name:=btrim(p_data->>'last_name');
  phone_number:=p_data->>'phone';
  business_name:=nullif(btrim(p_data->>'business'),'');
  if coalesce(length(given_name),0) not between 1 and 60 or coalesce(length(family_name),0) not between 1 and 60
   or length(given_name)+length(family_name)>119 or given_name~'[[:cntrl:]]' or family_name~'[[:cntrl:]]'
   or coalesce(phone_number,'')!~'^\+[1-9][0-9]{7,14}$' or length(business_name)>160 or business_name~'[[:cntrl:]]'
   then raise exception 'invalid_input';end if;
  update netbud.customers set name=given_name||' '||family_name,phone=phone_number,business=business_name where id=customer.id returning * into customer;
  if account.user_id is not null then
    update netbud.customer_accounts set first_name=given_name,last_name=family_name,phone=phone_number where user_id=account.user_id returning * into account;
  end if;
  insert into netbud.audit(actor,action,metadata) values(p_actor,'customer_contact_updated',jsonb_build_object('customer_id',customer.id));
 end if;
 first_gap:=strpos(customer.name,' ');
 result:=jsonb_build_object('id',customer.id,'email',customer.email,'first_name',coalesce(account.first_name,
    case when first_gap>0 then substring(customer.name from 1 for first_gap-1) else customer.name end),
  'last_name',coalesce(account.last_name,case when first_gap>0 then substring(customer.name from first_gap+1) else '' end),
  'phone',coalesce(account.phone,customer.phone),'business',customer.business,
  'version',md5(to_jsonb(customer)::text||coalesce(to_jsonb(account)::text,'')));
 return result;
end
$function$;
revoke all on function public.netbud_owner_contact(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.netbud_owner_contact(uuid,text,jsonb) to service_role;
commit;
