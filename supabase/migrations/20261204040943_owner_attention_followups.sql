begin;

create function public.netbud_owner_attention(p_actor uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $function$
declare existing jsonb;
begin
 existing:=public.netbud_owner_reporting(p_actor,'attention');
 return (
  with additional as (
   select o.id as record_id,o.created_at as changed_at,'artwork'::text as section,
     'artwork'::text as reason,netbud.order_reference(o.id) as reference
   from netbud.orders o where not o.test_only and o.status='accepted'
     and exists(select 1 from netbud.order_items i where i.order_id=o.id and i.artwork_status in ('awaiting','review'))
   union all
   select o.id,max(f.created_at),'projects','feedback',netbud.order_reference(o.id)
   from netbud.website_projects w join netbud.orders o on o.id=w.order_id
     join netbud.project_feedback f on f.order_id=w.order_id and f.created_at>w.updated_at
   where not o.test_only and o.status in ('received','accepted') and w.stage not in ('launched','completed')
   group by o.id
  ), ordered as (
   select *,row_number() over(partition by reason order by changed_at,record_id) as position from additional
  )
  select jsonb_build_object(
   'counts',(existing->'counts')||coalesce((select jsonb_object_agg(reason,total)
     from (select reason,count(*) as total from additional group by reason) grouped),'{}'),
   'rows',(existing->'rows')||coalesce((select jsonb_agg(to_jsonb(q)-'position' order by q.changed_at,q.record_id)
     from ordered q where q.position<=6),'[]'))
 );
end
$function$;
revoke all on function public.netbud_owner_attention(uuid) from public,anon,authenticated;
grant execute on function public.netbud_owner_attention(uuid) to service_role;

-- Reuse the existing owner-only record projections when following a queue link.
do $migration$
declare definition text;
 artwork_sort text:='order by o.created_at desc,i.id limit 50';
 project_sort text:='order by o.created_at desc,o.id limit 50';
 priority_sort text:='order by (o.id=(p_data->>''focus_order'')::uuid) desc nulls last, o.created_at desc,';
begin
 definition:=pg_get_functiondef('public.netbud_owner_work(uuid,text,jsonb)'::regprocedure);
 if strpos(definition,artwork_sort)=0 or strpos(definition,project_sort)=0 then
  raise exception 'Unexpected NetBud workspace definition';
 end if;
 execute replace(replace(definition,artwork_sort,priority_sort||'i.id limit 50'),project_sort,priority_sort||'o.id limit 50');
end
$migration$;
commit;
