begin;

create function public.netbud_owner_reporting(p_actor uuid,p_action text,p_from date default null,p_to date default null)
returns jsonb language plpgsql stable security definer set search_path='' as $function$
declare report jsonb; starts timestamptz; ends timestamptz;
begin
 if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied';end if;
 if p_action='attention' then
  with issues as (
   select o.id as record_id, o.created_at as changed_at, 'orders'::text as section,
     'review'::text as reason,netbud.order_reference(o.id) as reference
    from netbud.orders o where not o.test_only and o.status='received'
   union all
   select o.id,min(d.updated_at),'orders','dispatch',netbud.order_reference(o.id)
    from netbud.deliveries d join netbud.orders o on o.id=d.order_id
    where not o.test_only and o.status='accepted' and o.delivery='shipping' and d.status='ready' group by o.id
   union all
   select o.id,min(d.updated_at),'orders','pickup',netbud.order_reference(o.id)
    from netbud.deliveries d join netbud.orders o on o.id=d.order_id
    where not o.test_only and o.status='accepted' and o.delivery='pickup' and d.status='ready' group by o.id
   union all
   select id,created_at,'enquiries','enquiry',null from netbud.enquiries where status='new'
   union all
   select o.id,min(coalesce(m.first_attempt_at,o.created_at)),'notifications','email',netbud.order_reference(o.id)
    from netbud.outbox m join netbud.orders o on o.id=m.order_id
    where not o.test_only and m.challenge_id is null and m.status in ('failed','uncertain','bounced')
    group by o.id
  ), sorted as (
   select *,row_number() over(partition by reason order by changed_at,record_id) as row_position from issues
  )
  select jsonb_build_object('counts',coalesce((select jsonb_object_agg(reason,total) from (select reason,count(*) as total from issues group by reason)counts),'{}'),
   'rows',coalesce((select jsonb_agg(to_jsonb(s)-'row_position' order by s.changed_at,s.record_id) from sorted s where row_position<=6),'[]'))
  into report;
  return report;
 end if;
 if p_action is distinct from 'analytics' or p_from is null or p_to is null or p_to<p_from or p_to-p_from>366
  then raise exception 'invalid_input';end if;
 starts:=p_from::timestamp at time zone 'Australia/Sydney';
 ends:=(p_to+1)::timestamp at time zone 'Australia/Sydney';

 with period_orders as materialized (
  select id,customer_id,status,created_at,effective_total,received from netbud.admin_orders
  where not test_only and status<>'cancelled' and created_at>=starts and created_at<ends
 ), buyers as (
  select distinct customer_id from period_orders
 ), sales as (
  select i.product_id,p.name,sum(i.quantity) as units,count(distinct i.order_id) as orders,
   coalesce(sum(netbud.item_due(i.id)),0) as booked_cents
  from netbud.order_items i join period_orders o on o.id=i.order_id join netbud.products p on p.id=i.product_id
  group by i.product_id,p.name
 ), settled as (
  select p.recorded_at,p.kind,p.amount_cents
  from netbud.payments p join netbud.orders o on o.id=p.order_id
  where not o.test_only and p.status='confirmed' and p.recorded_at>=starts and p.recorded_at<ends
 ), daily_orders as (
  select (created_at at time zone 'Australia/Sydney')::date as day,count(*) as orders,sum(effective_total) as booked_cents
  from period_orders group by 1
 ), daily_payment as (
  select (recorded_at at time zone 'Australia/Sydney')::date as day,
   coalesce(sum(amount_cents) filter(where kind<>'refund'),0) as received_cents,
   coalesce(sum(amount_cents) filter(where kind='refund'),0) as refund_cents
  from settled group by 1
 ), activity as (
  select s.day::date,coalesce(o.orders,0) as orders,coalesce(o.booked_cents,0) as booked_cents,
   coalesce(p.received_cents,0) as received_cents,coalesce(p.refund_cents,0) as refund_cents
  from generate_series(p_from::timestamp,p_to::timestamp,interval '1 day') s(day)
  left join daily_orders o on o.day=s.day::date left join daily_payment p on p.day=s.day::date
 ), preview_cohort as (
  select h.order_id, target.id as target_order,case when target.id is not null then c.target_item end as target_item
  from netbud.homepage_previews h join period_orders o on o.id=h.order_id
   left join netbud.homepage_credits c on c.source_order=h.order_id
   left join netbud.orders target on target.id=c.target_order and not target.test_only and target.status<>'cancelled'
  where o.received>=5000
 )
 select jsonb_build_object(
  'sales',(select jsonb_build_object('orders',count(*),'completed',count(*) filter(where status='completed'),
    'booked_cents',coalesce(sum(effective_total),0),'average_cents',coalesce(round(avg(effective_total) filter(where effective_total>0)),0),
    'outstanding_cents',coalesce(sum(greatest(0,effective_total-received)),0)) from period_orders),
  'payments',(select jsonb_build_object('received_cents',coalesce(sum(amount_cents) filter(where kind<>'refund'),0),
    'refund_cents',coalesce(sum(amount_cents) filter(where kind='refund'),0)) from settled),
  'customers',jsonb_build_object('buyers',(select count(*) from buyers),
    'repeat_buyers',(select count(*) from buyers b where exists(select 1 from netbud.orders o where o.customer_id=b.customer_id and not o.test_only and o.status<>'cancelled' and o.created_at<starts)),
    'new_accounts',(select count(*) from netbud.customer_accounts where created_at>=starts and created_at<ends)),
  'products',coalesce((select jsonb_agg(to_jsonb(s) order by s.units desc,s.name) from sales s),'[]'),
  'days',coalesce((select jsonb_agg(to_jsonb(a) order by a.day) from activity a),'[]'),
  'previews',(select jsonb_build_object('paid',count(*),'website_quotes_started',count(target_order),
    'website_quotes_accepted',count(*) filter(where exists(select 1 from netbud.quote_workflow w join netbud.quote_acceptances x on x.quote_version_id=w.version_id where w.item_id=p.target_item)),
    'website_payments_recorded',count(*) filter(where exists(select 1 from netbud.admin_orders o where o.id=p.target_order and o.received>0))) from preview_cohort p)
 ) into report;
 return report;
end
$function$;
revoke all on function public.netbud_owner_reporting(uuid,text,date,date) from public,anon,authenticated;
grant execute on function public.netbud_owner_reporting(uuid,text,date,date) to service_role;
commit;
