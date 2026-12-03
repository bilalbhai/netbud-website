-- Review-only additive correction, prompted by a genuine Stripe TEST API response.
-- Stripe's current hosted_page session returned /g/pay/cs_test_... on checkout.stripe.com.
-- Preserve exact HTTPS host, test session prefix, no query/credentials/port restrictions.
begin;
alter table netbud.stripe_attempts drop constraint stripe_attempts_checkout_url_check;
alter table netbud.stripe_attempts add constraint stripe_attempts_checkout_url_check
 check(checkout_url~'^https://checkout\.stripe\.com/(c|g)/pay/cs_test_[A-Za-z0-9_]+(#[A-Za-z0-9%_~.!$&''()*+,;=:@/?-]*)?$');
do $patch$
declare definition text;
begin
 select pg_get_functiondef('public.netbud_stripe(text,jsonb,uuid,text)'::regprocedure) into definition;
 if position('stripe\.com/c/pay/cs_test_' in definition)=0
  or position('split_part(split_part(p_data->>''checkout_url'',''/c/pay/'',2),''#'',1)' in definition)=0 then
  raise exception 'unexpected_stripe_function_definition';
 end if;
 definition:=replace(definition,'stripe\.com/c/pay/cs_test_','stripe\.com/(c|g)/pay/cs_test_');
 definition:=replace(definition,'split_part(split_part(p_data->>''checkout_url'',''/c/pay/'',2),''#'',1)',
  'split_part(split_part(p_data->>''checkout_url'',''/pay/'',2),''#'',1)');
 execute definition;
end $patch$;
revoke all on function public.netbud_stripe(text,jsonb,uuid,text) from public,anon,authenticated;
grant execute on function public.netbud_stripe(text,jsonb,uuid,text) to service_role;
commit;
