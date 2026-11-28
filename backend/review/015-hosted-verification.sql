-- Synthetic rollback-only tests. Recheck netbud-staging identity before executing.
begin;
do $$
declare actor uuid; o jsonb; i jsonb; replay jsonb; receipt jsonb; item uuid;
 key uuid:=gen_random_uuid(); provider uuid:=gen_random_uuid(); transaction_id uuid:=gen_random_uuid();
 changed integer; previous_payments bigint;
begin
 select user_id into actor from netbud.staff where role='owner' and active limit 1;
 if actor is null then raise exception 'owner fixture prerequisite missing';end if;
 select count(*) into previous_payments from netbud.payments;
 update netbud.products set active=true,sale_mode='fixed' where id=5;
 o:=public.netbud_create('{"customer":{"name":"Sandbox hosted fixture","email":"hosted015@fixture.example.test","phone":"0000000000"},"items":[{"product_id":5,"quantity":1}],"delivery":"shipping","address":{"line1":"1 Test Street","suburb":"Test","state":"NSW","postcode":"2150","country":"AU"}}',gen_random_uuid(),'hosted015');
 perform public.netbud_update(actor,(o->>'id')::uuid,'accepted');
 i:=public.netbud_revolut('reserve',jsonb_build_object('order_id',o->>'id','purpose','balance','key',key,'hash','fixture'),actor);
 if (i->>'amount_cents')::int<>5395 or not (i->>'should_create')::boolean then raise exception 'server price assertion';end if;
 replay:=public.netbud_revolut('reserve',jsonb_build_object('order_id',o->>'id','purpose','balance','key',key,'hash','fixture'),actor);
 if replay->>'id'<>i->>'id' or (replay->>'should_create')::boolean then raise exception 'duplicate assertion';end if;
 perform public.netbud_revolut('bind',jsonb_build_object('intent_id',i->>'id','provider_order',provider,'checkout_url','https://sandbox-checkout.revolut.com/payment-link/'||gen_random_uuid()));
 receipt:=jsonb_build_object('intent_id',i->>'id','provider_order',provider,'amount_cents',5395,'currency','AUD','state','completed',
  'refunded_cents',0,'updated_at',now(),'fingerprint',repeat('a',64),'transactions',jsonb_build_array(jsonb_build_object('id',transaction_id,'amount_cents',5395)));
 begin
  perform public.netbud_revolut('reconcile',receipt||'{"amount_cents":1}'::jsonb);
  raise exception 'mismatch accepted';
 exception when raise_exception then if SQLERRM<>'invalid_input' then raise;end if;end;
 perform public.netbud_revolut('reconcile',receipt);
 if not (public.netbud_revolut('reconcile',receipt)->>'duplicate')::boolean then raise exception 'webhook replay assertion';end if;
 if (select count(*) from netbud.revolut_transactions where intent_id=(i->>'id')::uuid)<>1 then raise exception 'transaction uniqueness';end if;
 if (select received from netbud.admin_orders where id=(o->>'id')::uuid)<>0
  or (select count(*) from netbud.payments)<>previous_payments then raise exception 'real revenue affected';end if;
 select id into item from netbud.order_items where order_id=(o->>'id')::uuid;
 if (select payment_status from netbud.order_items where id=item)<>'unpaid' then raise exception 'real payment status affected';end if;
 begin
  perform public.netbud_admin_write(actor,'production',jsonb_build_object('order_id',o->>'id','item_id',item,'status','processing'),gen_random_uuid(),'hosted015');
  raise exception 'production incorrectly authorised';
 exception when raise_exception then if SQLERRM<>'invalid_transition' then raise;end if;end;
 perform public.netbud_revolut('reconcile',receipt||jsonb_build_object('refunded_cents',5395,'updated_at',now()+interval '1 second','fingerprint',repeat('b',64)));
 if (public.netbud_revolut('status',jsonb_build_object('order_id',o->>'id'),actor)->0->>'refunded_cents')::int<>5395 then raise exception 'refund snapshot assertion';end if;
 begin
  update netbud.revolut_events set provider_state='pending' where intent_id=(i->>'id')::uuid;
  raise exception 'immutable evidence changed';
 exception when raise_exception then if SQLERRM<>'immutable_record' then raise;end if;end;
end $$;
do $$
declare actor uuid; designer uuid:=gen_random_uuid(); o jsonb; other_order jsonb; q jsonb; i jsonb; item uuid; customer uuid;
begin
 select user_id into actor from netbud.staff where role='owner' and active limit 1;
 insert into auth.users(id) values(designer);
 insert into netbud.staff(user_id,role) values(designer,'designer');
 update netbud.products set active=true where id=1;
 o:=public.netbud_create('{"customer":{"name":"Quote fixture","email":"quote015@fixture.example.test","phone":"0000000000"},"items":[{"product_id":1,"quantity":1}],"delivery":"none"}',gen_random_uuid(),'quote015');
 perform public.netbud_update(actor,(o->>'id')::uuid,'accepted');
 select id into item from netbud.order_items where order_id=(o->>'id')::uuid;
 q:=public.netbud_admin_write(actor,'quote_draft',jsonb_build_object('order_id',o->>'id','item_id',item,'amount_cents',20000,'deposit_cents',2500,'scope','Synthetic approval fixture','milestones','[]'::jsonb),gen_random_uuid(),'quote015');
 perform public.netbud_admin_write(actor,'quote_prepare',jsonb_build_object('order_id',o->>'id','item_id',item,'version_id',q->>'version_id'),gen_random_uuid(),'quote015');
 perform public.netbud_admin_write(actor,'quote_accept',jsonb_build_object('order_id',o->>'id','item_id',item,'version_id',q->>'version_id','evidence','Synthetic written approval'),gen_random_uuid(),'quote015');
 i:=public.netbud_revolut('reserve',jsonb_build_object('order_id',o->>'id','item_id',item,'purpose','deposit','key',gen_random_uuid(),'hash','deposit015'),actor);
 if (i->>'amount_cents')::int<>2500 then raise exception 'quote deposit assertion';end if;
 begin
  perform public.netbud_revolut('status',jsonb_build_object('order_id',o->>'id'),designer);
  raise exception 'designer access accepted';
 exception when raise_exception then if SQLERRM<>'access_denied' then raise;end if;end;
 select customer_id into customer from netbud.orders where id=(o->>'id')::uuid;
 insert into netbud.guest_sessions(token_hash,customer_id,expires_at) values('hosted015-guest-a',customer,now()+interval '1 minute');
 if jsonb_array_length(public.netbud_revolut('status',jsonb_build_object('order_id',o->>'id'),null,'hosted015-guest-a'))<>1 then raise exception 'guest scoped status assertion';end if;
 other_order:=public.netbud_create('{"customer":{"name":"Other fixture","email":"other015@fixture.example.test","phone":"0000000000"},"items":[{"product_id":5,"quantity":1}],"delivery":"pickup"}',gen_random_uuid(),'other015');
 begin
  perform public.netbud_revolut('status',jsonb_build_object('order_id',other_order->>'id'),null,'hosted015-guest-a');
  raise exception 'cross-customer access accepted';
 exception when raise_exception then if SQLERRM<>'access_denied' then raise;end if;end;
end $$;
rollback;
