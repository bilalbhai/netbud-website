-- Synthetic rollback-only test. Verify netbud-staging identity before executing.
begin;
do $$
declare actor uuid; o jsonb; i jsonb; link text; provider uuid:=gen_random_uuid();
begin
 select user_id into actor from netbud.staff where role='owner' and active limit 1;
 update netbud.products set active=true,sale_mode='fixed' where id=5;
 o:=public.netbud_create('{"customer":{"name":"URL fixture","email":"url016@fixture.example.test","phone":"0000000000"},"items":[{"product_id":5,"quantity":1}],"delivery":"pickup"}',gen_random_uuid(),'url016');
 perform public.netbud_update(actor,(o->>'id')::uuid,'accepted');
 i:=public.netbud_revolut('reserve',jsonb_build_object('order_id',o->>'id','purpose','balance','key',gen_random_uuid(),'hash','url016'),actor);
 foreach link in array array[
  null,
  'https://checkout.revolut.com/payment-link/10000000-0000-4000-8000-000000000001',
  'https://sandbox-checkout.revolut.com.evil.test/payment-link/10000000-0000-4000-8000-000000000001',
  'https://sandbox-checkout.revolut.com/payment-link/10000000-0000-4000-8000-000000000001?redirect=production',
  'https://user@sandbox-checkout.revolut.com/payment-link/10000000-0000-4000-8000-000000000001',
  'http://sandbox-checkout.revolut.com/payment-link/10000000-0000-4000-8000-000000000001'
 ] loop
  begin
   perform public.netbud_revolut('bind',jsonb_build_object('intent_id',i->>'id','provider_order',provider,'checkout_url',link));
   raise exception 'unsafe RPC URL accepted';
  exception when raise_exception then if SQLERRM<>'invalid_input' then raise;end if;end;
  if link is not null then
   begin
    update netbud.revolut_intents set checkout_url=link where id=(i->>'id')::uuid;
    raise exception 'unsafe direct URL accepted';
   exception when check_violation then null;end;
  end if;
 end loop;
 perform public.netbud_revolut('bind',jsonb_build_object('intent_id',i->>'id','provider_order',provider,'checkout_url','https://sandbox-checkout.revolut.com/payment-link/'||gen_random_uuid()));
end $$;
rollback;
