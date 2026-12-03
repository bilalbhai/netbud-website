begin;
alter function public.netbud_admin_read(uuid,text,jsonb) rename to netbud_admin_read_before_profiles;
revoke all on function public.netbud_admin_read_before_profiles(uuid,text,jsonb) from public,anon,authenticated,service_role;
create function public.netbud_admin_read(p_actor uuid,p_resource text,p_query jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare n integer;s integer;term text;rows jsonb;
begin
 if p_resource<>'customers' then return public.netbud_admin_read_before_profiles(p_actor,p_resource,p_query);end if;
 if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied';end if;
 n:=coalesce((p_query->>'page')::integer,1);s:=coalesce((p_query->>'size')::integer,20);term:=coalesce(p_query->>'search','');
 if n<1 or n>10000 or s<1 or s>100 or length(term)>120 then raise exception 'invalid_input';end if;
 select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into rows from (
  select a.user_id as id,coalesce(nullif(btrim(concat_ws(' ',a.first_name,a.last_name)),''),c.name,'Profile incomplete') as name,
   a.verified_email as email,coalesce(a.phone,c.phone,'') as phone,a.created_at,
   a.first_name is not null and a.last_name is not null and a.phone is not null as profile_complete,
   (select count(*) from netbud.orders o where o.customer_id=a.contact_id) as orders
  from netbud.customer_accounts a left join netbud.customers c on c.id=a.contact_id
  where term='' or position(lower(term) in lower(concat_ws(' ',a.first_name,a.last_name,c.name,a.verified_email,a.phone,c.phone)))>0
  order by a.created_at desc,a.user_id limit s offset (n-1)*s
 ) x;
 return jsonb_build_object('rows',rows,'page',n,'page_size',s);
end $$;
revoke all on function public.netbud_admin_read(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.netbud_admin_read(uuid,text,jsonb) to service_role;
commit;
