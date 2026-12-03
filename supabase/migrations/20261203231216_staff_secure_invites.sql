begin;
create table netbud.staff_enrolment (
 id uuid primary key default gen_random_uuid(),
 email text not null,
 role text not null check(role in ('designer','fulfilment','support')),
 display_name text not null check(length(display_name) between 1 and 120),
 auth_user_id uuid,
 token_digest text not null unique check(token_digest ~ '^[0-9a-f]{64}$'),
 created_by uuid not null references netbud.staff(user_id),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default (now()+interval '24 hours'),
 revoked_at timestamptz,
 accepted_at timestamptz,
 accepted_session uuid
);
alter table netbud.staff_enrolment enable row level security;
revoke all on netbud.staff_enrolment from public,anon,authenticated,service_role;

create function public.netbud_staff_invitation(p_actor uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare invite netbud.staff_enrolment; recipient text; identity_id uuid; role_text text; staff_name text;
begin
 if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied';end if;
 if p_action='list' then
  return jsonb_build_object('invitations',(select coalesce(jsonb_agg(to_jsonb(i) order by i.created_at desc),'[]'::jsonb)
   from (select id,email,role,display_name,created_at,expires_at,accepted_at,revoked_at from netbud.staff_enrolment order by created_at desc limit 50)i));
 end if;
 if p_action='revoke' then
  update netbud.staff_enrolment set revoked_at=now() where id=(p_data->>'id')::uuid and revoked_at is null and accepted_at is null returning * into invite;
  if not found then raise exception 'invalid_transition';end if;
  insert into netbud.audit(actor,action,metadata) values(p_actor,'staff_invitation_revoked',jsonb_build_object('invite_id',invite.id));
  return jsonb_build_object('id',invite.id);
 end if;
 if p_action is distinct from 'create' then raise exception 'invalid_input';end if;
 recipient:=lower(btrim(p_data->>'email'));role_text:=p_data->>'role';staff_name:=btrim(p_data->>'name');
 if coalesce(recipient,'') !~ '^[^[:space:]@]+@[^[:space:]@]+\.[a-z]{2,}$' or length(recipient)>254
  or role_text is null or role_text not in ('designer','fulfilment','support')
  or coalesce(length(staff_name),0) not between 1 and 120 or staff_name~'[[:cntrl:]]'
  or coalesce(p_data->>'digest','') !~ '^[0-9a-f]{64}$' then raise exception 'invalid_input';end if;
 perform pg_advisory_xact_lock(hashtextextended(recipient,173));
 select id into identity_id from auth.users where lower(email)=recipient order by email_confirmed_at desc nulls last limit 1;
 if exists(select 1 from netbud.staff where user_id=identity_id) or exists(select 1 from netbud.staff_enrolment
  where email=recipient and revoked_at is null and accepted_at is null and expires_at>now()) then raise exception 'invalid_transition';end if;
 if not public.netbud_rate('staff-invite:'||p_actor::text,20,3600) then raise exception 'rate_limited';end if;
 insert into netbud.staff_enrolment(email,role,display_name,auth_user_id,token_digest,created_by)
  values(recipient,role_text,staff_name,identity_id,p_data->>'digest',p_actor) returning * into invite;
 insert into netbud.audit(actor,action,metadata) values(p_actor,'staff_invitation_created',jsonb_build_object('invite_id',invite.id,'role',role_text));
 return jsonb_build_object('id',invite.id,'expires_at',invite.expires_at);
end
$function$;

create function public.netbud_accept_staff_invitation(p_actor uuid,p_session uuid,p_digest text)
returns boolean language plpgsql security definer set search_path='' as $function$
declare invite netbud.staff_enrolment; identity_email text;
begin
 select lower(u.email) into identity_email from auth.users u join auth.sessions s on s.user_id=u.id
  where u.id=p_actor and u.email_confirmed_at is not null and s.id=p_session
  and s.aal='aal2' and s.created_at>now()-interval '1 hour' and (s.not_after is null or s.not_after>now());
 if not found then raise exception 'access_denied';end if;
 select * into invite from netbud.staff_enrolment where token_digest=p_digest and revoked_at is null and expires_at>now() for update;
 if not found or invite.email is distinct from identity_email or (invite.auth_user_id is not null and invite.auth_user_id<>p_actor)
  then raise exception 'access_denied';end if;
 if invite.accepted_at is not null then
  if invite.auth_user_id=p_actor and invite.accepted_session=p_session and exists(select 1 from netbud.staff where user_id=p_actor and active)
   then return true;end if;
  raise exception 'access_denied';
 end if;
 insert into netbud.staff(user_id,role,display_name) values(p_actor,invite.role,invite.display_name) on conflict do nothing;
 if not found then raise exception 'access_denied';end if;
 update netbud.staff_enrolment set auth_user_id=p_actor,accepted_at=now(),accepted_session=p_session where id=invite.id;
 insert into netbud.audit(actor,action,metadata) values(p_actor,'staff_invitation_accepted',jsonb_build_object('invite_id',invite.id));
 return true;
end
$function$;
revoke all on function public.netbud_staff_invitation(uuid,text,jsonb),public.netbud_accept_staff_invitation(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.netbud_staff_invitation(uuid,text,jsonb),public.netbud_accept_staff_invitation(uuid,uuid,text) to service_role;
commit;
