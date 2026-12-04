begin;

create function public.netbud_owner_pickup_queue(p_actor uuid,p_status text,p_page integer)
returns jsonb language plpgsql stable security definer set search_path='' as $function$
begin
 if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied';end if;
 if coalesce(p_status,'') not in ('all','awaiting','scheduled','past') or p_page is null or p_page not between 1 and 1000
 then raise exception 'invalid_input';end if;

 return (
  with ready as (
   select o.id as order_id,d.id as delivery_id,d.updated_at as ready_at,
     netbud.order_reference(o.id) as reference,c.name as customer,
     appointment.occurred_at as appointment_at,
     case when appointment.occurred_at is null then 'awaiting'
       when appointment.occurred_at < now() then 'past' else 'scheduled' end as status
   from netbud.deliveries d
    join netbud.orders o on o.id=d.order_id
    join netbud.customers c on c.id=o.customer_id
    left join lateral (
     select f.occurred_at from netbud.fulfilment_followup f
     where f.order_id=o.id and f.delivery_id=d.id and f.kind='pickup_schedule'
     order by f.recorded_at desc,f.id desc limit 1
    ) appointment on true
   where not o.test_only and o.delivery='pickup' and o.status='accepted' and d.status='ready'
  ), results as (
   select * from ready where p_status='all' or status=p_status
   order by case status when 'awaiting' then 0 when 'past' then 1 else 2 end,
     coalesce(appointment_at,ready_at),delivery_id
   limit 26 offset (p_page-1)*25
  ), ordered as (
   select *,row_number() over(order by case status when 'awaiting' then 0 when 'past' then 1 else 2 end,
     coalesce(appointment_at,ready_at),delivery_id) as position from results
  )
  select jsonb_build_object('rows',coalesce(jsonb_agg(to_jsonb(q)-'position' order by q.position)
    filter(where q.position<=25),'[]'::jsonb),'has_more',p_page<1000 and count(*)>25) from ordered q
 );
end
$function$;
revoke all on function public.netbud_owner_pickup_queue(uuid,text,integer) from public,anon,authenticated;
grant execute on function public.netbud_owner_pickup_queue(uuid,text,integer) to service_role;
commit;
