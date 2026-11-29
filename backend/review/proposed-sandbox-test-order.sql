-- PROPOSAL ONLY: requires explicit owner approval before any hosted execution.
-- Target MUST first be verified through management access as netbud-staging,
-- project pzorzppbxgqespexuers. This is data setup, NOT a migration.
-- One accepted test-only A$39 pickup order; no provider request or payment.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '15s';
do $$
declare
 actor constant uuid := 'bf9b95f7-54f8-4d1a-9101-0188702a601e';
 fixture_key constant uuid := '2a28136f-1da3-4b0a-a221-c017f3914a10';
 fixture_hash constant text := 'netbud-sandbox-owner-checkout-fixture-v1';
 product netbud.products;
 result jsonb;
 oid uuid;
 suppressed integer;
begin
 perform pg_advisory_xact_lock(hashtextextended(fixture_key::text,0));
 if public.netbud_staff(actor) <> 'owner' then raise exception 'fixture_owner_mismatch';end if;
 select id into oid from netbud.orders where idempotency_key=fixture_key;
 if found then
  if not exists(select 1 from netbud.orders where id=oid and test_only
    and request_hash=fixture_hash and total_cents=3900 and shipping_cents=0
    and delivery='pickup' and status='accepted') then raise exception 'fixture_replay_mismatch';end if;
  return;
 end if;
 if exists(select 1 from netbud.customers where email='sandbox-checkout-v1@fixture.example.test') then
  raise exception 'fixture_contact_already_exists';
 end if;
 select * into product from netbud.products where id=5 for update;
 if product.id is null or product.slug<>'custom-nfc-business-card' or product.price_cents<>3900
   or not product.physical or product.sale_mode<>'hybrid' or product.active then
  raise exception 'fixture_catalogue_mismatch';
 end if;
 -- This activation exists only inside this locked transaction and is restored
 -- before COMMIT. Other clients never see an active catalogue product.
 update netbud.products set active=true where id=5;
 result:=public.netbud_create(
  '{"customer":{"name":"NetBud Sandbox Test","email":"sandbox-checkout-v1@fixture.example.test","phone":"0000000000","business":"Synthetic test only"},"items":[{"product_id":5,"quantity":1}],"delivery":"pickup","designs":[]}',
  fixture_key,fixture_hash);
 oid:=(result->>'id')::uuid;
 perform public.netbud_update(actor,oid,'accepted');
 update netbud.products set active=product.active where id=5;
 -- Preserve truthful unsent notification evidence, with no future dispatch.
 update netbud.outbox set status='expired' where order_id=oid and status='queued' and attempts=0;
 get diagnostics suppressed = row_count;
 if suppressed<>2 then raise exception 'fixture_notification_mismatch';end if;
 insert into netbud.audit(actor,action,order_id,metadata) values(actor,'sandbox_fixture_prepared',oid,
  '{"purpose":"Owner-approved synthetic Merchant Sandbox checkout","notifications":"Two unsent notifications deliberately expired; no email attempted","real_payment":false}');
 if not exists(select 1 from netbud.orders where id=oid and test_only and total_cents=3900
   and shipping_cents=0 and status='accepted' and delivery='pickup')
   or exists(select 1 from netbud.order_items where order_id=oid and
    (payment_status<>'unpaid' or fulfilment_status<>'pending' or artwork_status<>'awaiting'))
   or exists(select 1 from netbud.payments where order_id=oid)
   or exists(select 1 from netbud.revolut_intents where order_id=oid)
   or exists(select 1 from netbud.outbox where order_id=oid and
    (status<>'expired' or attempts<>0 or sent_at is not null or delivered_at is not null)) then
  raise exception 'fixture_integrity_mismatch';
 end if;
end $$;
select id as order_uuid,'NB-'||upper(id::text) as reference,status,total_cents,shipping_cents,
 delivery,test_only from netbud.orders where idempotency_key='2a28136f-1da3-4b0a-a221-c017f3914a10';
commit;
