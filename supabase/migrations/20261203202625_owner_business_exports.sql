begin;
create function public.netbud_owner_export(p_actor uuid,p_kind text,p_from date default null,p_to date default null,p_page integer default 1)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare results jsonb;
begin
  if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied'; end if;
  if p_kind not in ('customers','orders','products','quotations','fulfilment','payments')
    or p_kind is null or p_page is null or p_page not between 1 and 1000
    or (p_from is not null and p_to is not null and p_from>p_to)
    or (p_kind='products' and (p_from is not null or p_to is not null))
    then raise exception 'invalid_input'; end if;
  with export_rows as (
    select coalesce(a.created_at,orders.last_order) as occurred,coalesce(c.id::text,a.user_id::text) as key,
      jsonb_build_object('name',coalesce(nullif(concat_ws(' ',a.first_name,a.last_name),''),c.name),
        'email',coalesce(a.verified_email,c.email),'phone',coalesce(a.phone,c.phone),
        'registered_at',a.created_at,'last_order_at',orders.last_order,'order_count',coalesce(orders.order_count,0)) as data
    from netbud.customers c full join netbud.customer_accounts a on a.contact_id=c.id
    left join lateral (select count(*) as order_count,max(o.created_at) as last_order
      from netbud.orders o where o.customer_id=c.id and not o.test_only) orders on true
    where p_kind='customers' and (a.user_id is not null or orders.order_count>0)
    union all
    select o.created_at,o.id::text,jsonb_build_object('order_number',netbud.order_reference(o.id),
      'created_at',o.created_at,'status',o.status,'delivery',o.delivery,'shipping_cents',o.shipping_cents,
      'currency',o.currency,'total_cents',summary.effective_total,'received_cents',summary.received,
      'outstanding_cents',greatest(0,summary.effective_total-summary.received))
    from netbud.orders o join netbud.admin_orders summary on summary.id=o.id
    where p_kind='orders' and not o.test_only
    union all
    select null::timestamptz,lpad(p.id::text,10,'0'),jsonb_build_object('id',p.id,'slug',p.slug,'name',p.name,
      'price_cents',p.price_cents,'physical',p.physical,'sale_mode',p.sale_mode,'active',p.active)
    from netbud.products p where p_kind='products'
    union all
    select v.created_at,v.id::text,jsonb_build_object('order_number',netbud.order_reference(o.id),
      'version',v.version,'created_at',v.created_at,'expires_at',v.expires_at,'stage',w.stage,
      'accepted_at',a.accepted_at,'total_cents',v.total_cents,'deposit_cents',v.deposit_cents)
    from netbud.quote_versions v join netbud.quotes q on q.id=v.quote_id
    join netbud.orders o on o.id=q.order_id and not o.test_only
    left join netbud.quote_workflow w on w.version_id=v.id
    left join netbud.quote_acceptances a on a.quote_version_id=v.id
    where p_kind='quotations'
    union all
    select d.updated_at,d.id::text,jsonb_build_object('order_number',netbud.order_reference(o.id),
      'delivery',o.delivery,'carrier',d.carrier,'status',d.status,'tracking',d.tracking,
      'dispatched_at',d.dispatched_at,'updated_at',d.updated_at)
    from netbud.deliveries d join netbud.orders o on o.id=d.order_id and not o.test_only
    where p_kind='fulfilment'
    union all
    select p.recorded_at,p.id::text,jsonb_build_object('order_number',netbud.order_reference(o.id),
      'recorded_at',p.recorded_at,'kind',p.kind,'amount_cents',p.amount_cents,'currency',o.currency)
    from netbud.payments p join netbud.orders o on o.id=p.order_id and not o.test_only
    where p_kind='payments' and p.status='confirmed'
  ), page_rows as (
    select * from export_rows
    where (p_from is null or occurred >= (p_from::timestamp at time zone 'Australia/Sydney'))
      and (p_to is null or occurred < ((p_to+1)::timestamp at time zone 'Australia/Sydney'))
    order by occurred desc nulls last,key desc limit 500 offset (p_page-1)*500
  )
  select coalesce(jsonb_agg(data order by occurred desc nulls last,key desc),'[]'::jsonb) into results from page_rows;
  insert into netbud.audit(actor,action,metadata) values(p_actor,'owner_csv_export',
    jsonb_build_object('dataset',p_kind,'from',p_from,'to',p_to,'page',p_page,'row_count',jsonb_array_length(results)));
  return results;
end
$function$;
revoke all on function public.netbud_owner_export(uuid,text,date,date,integer) from public,anon,authenticated;
grant execute on function public.netbud_owner_export(uuid,text,date,date,integer) to service_role;
commit;
