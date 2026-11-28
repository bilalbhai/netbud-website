-- PROPOSAL ONLY. Separate owner approval required. Do not edit/reapply 015.
begin;
alter table netbud.revolut_intents add constraint revolut_sandbox_checkout_url
 check(checkout_url is null or checkout_url ~ '^https://sandbox-checkout\.revolut\.com/payment-link/[A-Fa-f0-9-]{36}$');
do $$
declare definition text; changed text;
begin
 definition:=pg_get_functiondef('public.netbud_revolut(text,jsonb,uuid,text)'::regprocedure);
 changed:=replace(definition,
  $old$if p_data->>'checkout_url' !~ '^https://(sandbox-checkout|checkout)\.revolut\.com/' then raise exception 'invalid_input';end if;$old$,
  $new$if p_data->>'checkout_url' is null or p_data->>'checkout_url' !~ '^https://sandbox-checkout\.revolut\.com/payment-link/[A-Fa-f0-9-]{36}$' then raise exception 'invalid_input';end if;$new$);
 if changed=definition then raise exception 'migration_predicate_mismatch';end if;
 execute changed;
end $$;
commit;
