begin;

create table netbud.staff_signin_removals (
 user_id uuid primary key references netbud.staff(user_id),
 requested_by uuid not null references netbud.staff(user_id),
 requested_at timestamptz not null default now(),
 confirmed_at timestamptz
);
alter table netbud.staff_signin_removals enable row level security;
revoke all on netbud.staff_signin_removals from public,anon,authenticated,service_role;

create function public.netbud_staff_signin_removal(p_actor uuid,p_target uuid,p_action text)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare item netbud.staff; identity auth.users; removal netbud.staff_signin_removals;
begin
 if public.netbud_staff(p_actor)<>'owner' or p_actor=p_target then raise exception 'access_denied';end if;
 if p_action is null or p_action not in ('status','start','verify') then raise exception 'invalid_input';end if;
 select * into item from netbud.staff where user_id=p_target;
 if not found or item.role='owner' then raise exception 'access_denied';end if;
 if item.active or item.removed_at is null then
  return jsonb_build_object('eligible',false,'reason','archive_staff_first');
 end if;

 perform pg_advisory_xact_lock(hashtextextended(p_target::text,211));
 select * into removal from netbud.staff_signin_removals where user_id=p_target;
 select * into identity from auth.users where id=p_target;
 if not found then return jsonb_build_object('eligible',false,'reason','missing_identity');end if;
 if identity.deleted_at is not null then
  if removal.user_id is not null and removal.confirmed_at is null and p_action in ('start','verify') then
   update netbud.staff_signin_removals set confirmed_at=now() where user_id=p_target and confirmed_at is null;
   insert into netbud.audit(actor,action,metadata) values(p_actor,'archived_staff_signin_removed',jsonb_build_object('staff_id',p_target));
  end if;
  return jsonb_build_object('eligible',false,'removed',true);
 end if;

 if exists(select 1 from netbud.customer_accounts a where a.user_id=p_target or a.verified_email=lower(identity.email))
  or exists(select 1 from netbud.customers c where c.email=lower(identity.email)) then
  return jsonb_build_object('eligible',false,'reason','customer_identity_retained');
 end if;
 if exists(select 1 from storage.objects where owner_id=p_target::text) then
  return jsonb_build_object('eligible',false,'reason','storage_owner_retained');
 end if;
 if p_action='verify' then return jsonb_build_object('eligible',true,'removed',false);end if;
 if removal.requested_at>now()-interval '60 seconds' then
  return jsonb_build_object('eligible',false,'reason','verification_pending');
 end if;
 if p_action='status' then return jsonb_build_object('eligible',true);end if;

 insert into netbud.staff_signin_removals(user_id,requested_by) values(p_target,p_actor)
  on conflict(user_id) do update set requested_at=now(),requested_by=excluded.requested_by,confirmed_at=null;
 insert into netbud.audit(actor,action,metadata) values(p_actor,'archived_staff_signin_removal_requested',jsonb_build_object('staff_id',p_target));
 return jsonb_build_object('eligible',true,'authorised',true);
end
$function$;
revoke all on function public.netbud_staff_signin_removal(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.netbud_staff_signin_removal(uuid,uuid,text) to service_role;
commit;
