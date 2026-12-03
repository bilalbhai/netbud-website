begin;
alter table netbud.staff add column display_name text check(char_length(display_name) between 1 and 120),
  add column sessions_revoked_before timestamptz,add column removed_at timestamptz;
alter table netbud.staff add constraint removed_staff_inactive check(removed_at is null or not active);

create function netbud.protect_staff_lifecycle() returns trigger language plpgsql set search_path='' as $function$
begin
  if old.role='owner' and (new.role<>'owner' or not new.active or new.removed_at is not null
    or new.sessions_revoked_before is distinct from old.sessions_revoked_before) then raise exception 'access_denied';end if;
  if old.removed_at is not null and new.removed_at is distinct from old.removed_at then raise exception 'access_denied';end if;
  if old.active is distinct from new.active or old.role<>new.role then new.sessions_revoked_before:=clock_timestamp();end if;
  return new;
end
$function$;
create trigger protect_staff_lifecycle before update on netbud.staff for each row execute function netbud.protect_staff_lifecycle();
revoke all on function netbud.protect_staff_lifecycle() from public,anon,authenticated,service_role;

create or replace function public.netbud_staff_session_live(p_actor uuid,p_session uuid) returns boolean
language plpgsql security definer set search_path='' as $function$
begin
  perform public.netbud_staff(p_actor);
  return exists(select 1 from auth.sessions a join netbud.staff s on s.user_id=a.user_id and s.active
    where a.id=p_session and a.user_id=p_actor and a.created_at>now()-interval '30 days'
      and (a.not_after is null or a.not_after>now())
      and (s.sessions_revoked_before is null or a.created_at>s.sessions_revoked_before));
end
$function$;

create function public.netbud_owner_staff(p_actor uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare target netbud.staff; new_role text; new_name text; result jsonb;
begin
  if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied';end if;
  if p_action='list' then
    select coalesce(jsonb_agg(to_jsonb(v) order by v.role,v.email,v.user_id),'[]') into result
    from (select s.user_id,s.display_name,u.email,s.role,s.active,s.removed_at,u.last_sign_in_at
      from netbud.staff s left join auth.users u on u.id=s.user_id
      where coalesce(p_data->>'search','')='' or concat_ws(' ',s.display_name,u.email,s.role) ilike '%'||(p_data->>'search')||'%'
      order by s.role,u.email,s.user_id limit 50 offset (greatest(1,least(1000,coalesce((p_data->>'page')::integer,1)))-1)*50) v;
    return jsonb_build_object('rows',result);
  end if;
  if p_action='activity' then
    select coalesce(jsonb_agg(to_jsonb(a) order by a.created_at desc,a.id desc),'[]') into result
    from (select id,action,created_at from netbud.audit where actor=(p_data->>'id')::uuid order by id desc limit 50) a;
    return jsonb_build_object('rows',result);
  end if;
  if p_action not in ('edit','suspend','reactivate','remove','revoke') then raise exception 'invalid_input';end if;
  select * into target from netbud.staff where user_id=(p_data->>'id')::uuid for update;
  if not found then raise exception 'not_found';end if;
  if target.role='owner' or target.user_id=p_actor or target.removed_at is not null then raise exception 'access_denied';end if;
  if p_action='edit' then
    new_role:=p_data->>'role';new_name:=nullif(btrim(p_data->>'name'),'');
    if new_role is null or new_role not in ('designer','fulfilment','support') or char_length(new_name)>120 or new_name~'[[:cntrl:]]'
      then raise exception 'invalid_input';end if;
    if target.role=new_role and target.display_name is not distinct from new_name then return jsonb_build_object('changed',false);end if;
    update netbud.staff set role=new_role,display_name=new_name where user_id=target.user_id;
  elsif p_action='revoke' then
    update netbud.staff set sessions_revoked_before=clock_timestamp() where user_id=target.user_id;
  elsif p_action='remove' then
    update netbud.staff set active=false,removed_at=clock_timestamp(),sessions_revoked_before=clock_timestamp() where user_id=target.user_id;
  elsif p_action='suspend' then
    if not target.active then return jsonb_build_object('changed',false);end if;
    update netbud.staff set active=false where user_id=target.user_id;
  elsif p_action='reactivate' then
    if target.active then return jsonb_build_object('changed',false);end if;
    update netbud.staff set active=true where user_id=target.user_id;
  end if;
  insert into netbud.audit(actor,action,metadata) values(p_actor,'owner_staff_'||p_action,
    jsonb_strip_nulls(jsonb_build_object('staff_id',target.user_id,'previous_role',target.role,'role',new_role)));
  return jsonb_build_object('changed',true);
end
$function$;
revoke all on function public.netbud_owner_staff(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.netbud_owner_staff(uuid,text,jsonb) to service_role;
commit;
