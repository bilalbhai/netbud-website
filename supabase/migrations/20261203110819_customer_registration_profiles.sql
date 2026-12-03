begin;
-- Additive only: existing verified identities, sessions, orders and ledger rows stay intact.
alter table netbud.customer_accounts add column first_name text,add column last_name text,add column phone text,add column profile_updated_at timestamptz;
alter table netbud.customer_accounts add constraint customer_profile_shape check(
 (first_name is null or (length(btrim(first_name)) between 1 and 80 and first_name !~ '[[:cntrl:]<>]')) and
 (last_name is null or (length(btrim(last_name)) between 1 and 80 and last_name !~ '[[:cntrl:]<>]')) and
 (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'));
create function public.netbud_customer_profile(p_user uuid,p_session uuid,p_hash text,p_email text,p_profile jsonb default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a netbud.customer_accounts;c netbud.customers;f text;l text;ph text;
begin
 perform public.netbud_customer_auth('session',p_user,p_session,p_hash,p_email);
 select * into a from netbud.customer_accounts where user_id=p_user and verified_email=p_email for update;
 if a.user_id is null then raise exception 'access_denied';end if;
 if p_profile is not null then
  if jsonb_typeof(p_profile)<>'object' or p_profile-ARRAY['first_name','last_name','phone']<>'{}'::jsonb then raise exception 'invalid_input';end if;
  f:=btrim(p_profile->>'first_name');l:=btrim(p_profile->>'last_name');ph:=p_profile->>'phone';
  if f is null or l is null or ph is null or length(f) not between 1 and 80 or length(l) not between 1 and 80 or f~'[[:cntrl:]<>]' or l~'[[:cntrl:]<>]' or ph!~'^\+[1-9][0-9]{7,14}$' then raise exception 'invalid_input';end if;
  insert into netbud.customers(name,email,phone) values(f||' '||l,p_email,ph) on conflict(email) do update set name=excluded.name,phone=excluded.phone returning * into c;
  if a.contact_id is not null and a.contact_id<>c.id then raise exception 'access_denied';end if;
  update netbud.customer_accounts set first_name=f,last_name=l,phone=ph,profile_updated_at=now(),contact_id=c.id where user_id=p_user returning * into a;
  -- Contact edits do not modify immutable invoice snapshots or payment evidence.
 else
  select * into c from netbud.customers where email=p_email;
  if a.contact_id is null and c.id is not null then update netbud.customer_accounts set contact_id=c.id where user_id=p_user returning * into a;end if;
 end if;
 return jsonb_build_object('first_name',coalesce(a.first_name,''),'last_name',coalesce(a.last_name,''),'phone',coalesce(a.phone,c.phone,''),'email',a.verified_email,'complete',a.first_name is not null and a.last_name is not null and a.phone is not null);
end $$;
revoke all on function public.netbud_customer_profile(uuid,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.netbud_customer_profile(uuid,uuid,text,text,jsonb) to service_role;
commit;
