begin;
-- Remembered staff sessions remain bounded, revocable and tied to active staff.
-- AAL2 verification and the separate ten-minute fresh-MFA mutation checks remain unchanged.
create or replace function public.netbud_staff_session_live(p_actor uuid,p_session uuid) returns boolean
language plpgsql security definer set search_path='' as $$ begin
 perform public.netbud_staff(p_actor);
 return exists(select 1 from auth.sessions where id=p_session and user_id=p_actor
   and created_at>now()-interval '30 days' and (not_after is null or not_after>now()));
end $$;
revoke all on function public.netbud_staff_session_live(uuid,uuid) from public,anon,authenticated;
grant execute on function public.netbud_staff_session_live(uuid,uuid) to service_role;
commit;
