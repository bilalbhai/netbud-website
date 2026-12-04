begin;

create function public.netbud_owner_project_reporting(p_actor uuid,p_from date,p_to date)
returns jsonb language plpgsql stable security definer set search_path='' as $function$
begin
 if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied';end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 then raise exception 'invalid_input';end if;
 return (
  with projects as (
   select coalesce(p.stage,case when o.status='completed' then 'completed' else 'brief' end) as stage
   from netbud.orders o
   left join netbud.website_projects p on p.order_id=o.id
   where not o.test_only and o.status<>'cancelled'
    and o.created_at >= (p_from::timestamp at time zone 'Australia/Sydney')
    and o.created_at < ((p_to+1)::timestamp at time zone 'Australia/Sydney')
    and not exists(select 1 from netbud.homepage_previews h where h.order_id=o.id)
    and (p.order_id is not null or exists(select 1 from netbud.order_items i
      left join netbud.catalogue_editor m on m.product_id=i.product_id
      where i.order_id=o.id and (i.product_id in (1,11,12,13,14) or lower(m.published->>'category')='websites')))
  ), stage_counts as (
   select stage,count(*) as total from projects group by stage
  )
  select jsonb_build_object('total',coalesce(sum(total),0),'stages',coalesce(jsonb_object_agg(stage,total),'{}')) from stage_counts
 );
end
$function$;
revoke all on function public.netbud_owner_project_reporting(uuid,date,date) from public,anon,authenticated;
grant execute on function public.netbud_owner_project_reporting(uuid,date,date) to service_role;
commit;
