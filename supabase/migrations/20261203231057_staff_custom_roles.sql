begin;

create table netbud.staff_access_roles (
 id uuid primary key default gen_random_uuid(),
 label text not null check(char_length(label) between 1 and 80),
 base_role text not null check(base_role in ('designer','fulfilment','support')),
 capabilities text[] not null,
 unique(label,base_role)
);
alter table netbud.staff_access_roles enable row level security;
revoke all on netbud.staff_access_roles from public,anon,authenticated,service_role;
alter table netbud.staff add column access_role_id uuid references netbud.staff_access_roles(id),
 add column capability_limit text[];

create function netbud.staff_role_capabilities(p_role text) returns text[]
language sql immutable set search_path='' as $function$
 select case p_role
 when 'designer' then array['orders','artwork','note']
 when 'fulfilment' then array['orders','note','shipment']
 when 'support' then array['orders','note','enquiries','enquiry_status','draft_email','request_artwork','order_update','tracking_details']
 else array[]::text[] end
$function$;

create function netbud.staff_capabilities(p_actor uuid) returns text[]
language sql stable set search_path='' as $function$
 select coalesce(array(
   select capability from unnest(netbud.staff_role_capabilities(s.role)) capability
   where (s.access_role_id is null or (r.base_role=s.role and capability=any(r.capabilities)))
     and (s.capability_limit is null or capability=any(s.capability_limit))
 ),array[]::text[])
 from netbud.staff s left join netbud.staff_access_roles r on r.id=s.access_role_id
 where s.user_id=p_actor and s.active
$function$;

create function netbud.require_staff_capability(p_actor uuid,p_capability text) returns void
language plpgsql stable set search_path='' as $function$
begin
 if public.netbud_staff(p_actor)='owner' then return;end if;
 if not coalesce(p_capability=any(netbud.staff_capabilities(p_actor)),false) then raise exception 'access_denied';end if;
end
$function$;
revoke all on function netbud.staff_capabilities(uuid),netbud.staff_role_capabilities(text),netbud.require_staff_capability(uuid,text) from public,anon,authenticated,service_role;

create function public.netbud_staff_permissions(p_actor uuid,p_action text,p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $function$
declare target netbud.staff; custom netbud.staff_access_roles; base text; label_text text; mask text[]; custom_id uuid; result jsonb;
begin
 if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied';end if;
 if p_action='roles' then
  select coalesce(jsonb_agg(to_jsonb(r) order by r.label,r.id),'[]') into result from netbud.staff_access_roles r;
  return jsonb_build_object('roles',result);
 end if;
 if p_action='role_save' then
  base:=p_data->>'base_role';label_text:=btrim(p_data->>'label');
  if base is null or base not in ('designer','fulfilment','support') or coalesce(length(label_text),0) not between 1 and 80
    or label_text~'[[:cntrl:]]' or jsonb_typeof(p_data->'capabilities') is distinct from 'array' then raise exception 'invalid_input';end if;
  select coalesce(array_agg(distinct c order by c),array[]::text[]) into mask from jsonb_array_elements_text(p_data->'capabilities') c;
  if array_position(mask,null) is not null or not (mask <@ netbud.staff_role_capabilities(base)) then raise exception 'invalid_input';end if;
  custom_id:=(p_data->>'id')::uuid;
  if custom_id is null then
   insert into netbud.staff_access_roles(label,base_role,capabilities) values(label_text,base,mask) returning id into custom_id;
  else
   update netbud.staff_access_roles set label=label_text,capabilities=mask where id=custom_id and base_role=base;
   if not found then raise exception 'not_found';end if;
  end if;
  insert into netbud.audit(actor,action,metadata) values(p_actor,'staff_custom_role_saved',jsonb_build_object('role_id',custom_id,'base_role',base,'capabilities',mask));
  return jsonb_build_object('id',custom_id);
 end if;
 if p_action is null or p_action not in ('member','member_save') then raise exception 'invalid_input';end if;
 select * into target from netbud.staff where user_id=(p_data->>'id')::uuid and role<>'owner' and removed_at is null for update;
 if not found then raise exception 'not_found';end if;
 if p_action='member_save' then
  custom_id:=(p_data->>'role_id')::uuid;
  if custom_id is not null then
   select * into custom from netbud.staff_access_roles where id=custom_id and base_role=target.role;
   if not found then raise exception 'invalid_input';end if;
  end if;
  if p_data->'capabilities'='null'::jsonb then mask:=null;
  else
   if jsonb_typeof(p_data->'capabilities') is distinct from 'array' then raise exception 'invalid_input';end if;
   select coalesce(array_agg(distinct c order by c),array[]::text[]) into mask from jsonb_array_elements_text(p_data->'capabilities') c;
   if array_position(mask,null) is not null or not (mask <@ netbud.staff_role_capabilities(target.role)) or
     (custom_id is not null and not (mask <@ custom.capabilities)) then raise exception 'invalid_input';end if;
  end if;
  update netbud.staff set access_role_id=custom_id,capability_limit=mask where user_id=target.user_id returning * into target;
  insert into netbud.audit(actor,action,metadata) values(p_actor,'staff_individual_permissions_saved',
    jsonb_build_object('staff_id',target.user_id,'role_id',custom_id,'capabilities',mask));
 end if;
 return jsonb_build_object('role_id',target.access_role_id,'capabilities',target.capability_limit,'available',netbud.staff_role_capabilities(target.role));
end
$function$;
revoke all on function public.netbud_staff_permissions(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.netbud_staff_permissions(uuid,text,jsonb) to service_role;

-- Preserve the original eligibility rules, assignment checks and business invariants.
alter function public.netbud_admin_read(uuid,text,jsonb) rename to netbud_admin_read_before_access;
alter function public.netbud_admin_write(uuid,text,jsonb,uuid,text) rename to netbud_admin_write_before_access;
alter function public.netbud_order(uuid,uuid) rename to netbud_order_before_access;
alter function public.netbud_artwork(uuid,uuid) rename to netbud_artwork_before_access;
revoke all on function public.netbud_admin_read_before_access(uuid,text,jsonb),public.netbud_admin_write_before_access(uuid,text,jsonb,uuid,text),
 public.netbud_order_before_access(uuid,uuid),public.netbud_artwork_before_access(uuid,uuid) from public,anon,authenticated,service_role;

create function public.netbud_admin_read(p_actor uuid,p_resource text,p_query jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $function$
declare r text;result jsonb;
begin
 r:=public.netbud_staff(p_actor);
 if p_resource in ('order','orders') then perform netbud.require_staff_capability(p_actor,'orders');end if;
 if p_resource='enquiries' then perform netbud.require_staff_capability(p_actor,'enquiries');end if;
 if p_resource='overview' and r<>'owner' then
  result:='{}'::jsonb;
  if 'orders'=any(netbud.staff_capabilities(p_actor)) then
   result:=result||jsonb_build_object('assigned_orders',(select count(*) from netbud.assignments where user_id=p_actor));
  end if;
  if 'enquiries'=any(netbud.staff_capabilities(p_actor)) then
   result:=result||jsonb_build_object('assigned_enquiries',(select count(*) from netbud.enquiries where assigned_to=p_actor));
  end if;
  return result;
 end if;
 result:=public.netbud_admin_read_before_access(p_actor,p_resource,p_query);
 if r<>'owner' and p_resource='order' and not ('artwork'=any(netbud.staff_capabilities(p_actor))) then
  result:=result-'designs';
 end if;
 if r<>'owner' and p_resource='session' then result:=result||jsonb_build_object('capabilities',netbud.staff_capabilities(p_actor));end if;
 return result;
end
$function$;
create function public.netbud_admin_write(p_actor uuid,p_action text,p_data jsonb,p_key uuid,p_hash text) returns jsonb
language plpgsql security definer set search_path='' as $function$
begin
 perform netbud.require_staff_capability(p_actor,p_action);
 if p_data ? 'order_id' then perform netbud.require_staff_capability(p_actor,'orders');end if;
 if p_action='enquiry_status' then perform netbud.require_staff_capability(p_actor,'enquiries');end if;
 return public.netbud_admin_write_before_access(p_actor,p_action,p_data,p_key,p_hash);
end
$function$;

create function public.netbud_order(p_actor uuid,p_order uuid) returns jsonb
language plpgsql security definer set search_path='' as $function$
begin
 perform netbud.require_staff_capability(p_actor,'orders');
 return public.netbud_order_before_access(p_actor,p_order);
end
$function$;

create function public.netbud_artwork(p_actor uuid,p_order uuid) returns jsonb
language plpgsql security definer set search_path='' as $function$
begin
 perform netbud.require_staff_capability(p_actor,'orders');
 perform netbud.require_staff_capability(p_actor,'artwork');
 return public.netbud_artwork_before_access(p_actor,p_order);
end
$function$;
revoke all on function public.netbud_admin_read(uuid,text,jsonb),public.netbud_admin_write(uuid,text,jsonb,uuid,text),public.netbud_order(uuid,uuid),public.netbud_artwork(uuid,uuid) from public,anon,authenticated;
grant execute on function public.netbud_admin_read(uuid,text,jsonb),public.netbud_admin_write(uuid,text,jsonb,uuid,text),public.netbud_order(uuid,uuid),public.netbud_artwork(uuid,uuid) to service_role;

commit;
