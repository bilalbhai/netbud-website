begin;
-- Additive references only. Historic orders keep their existing UUID-based references.
alter table netbud.orders add column reference_number bigint unique check(reference_number between 620221401 and 999999999);
create table netbud.order_reference_counter(singleton boolean primary key default true check(singleton),next_number bigint not null check(next_number between 620221401 and 1000000000));
insert into netbud.order_reference_counter values(true,620221401);
alter table netbud.order_reference_counter enable row level security;
revoke all on netbud.order_reference_counter from public,anon,authenticated,service_role;
create function netbud.order_reference(p_order uuid) returns text language sql stable set search_path='' as $ref$
 select coalesce((select reference_number::text from netbud.orders where id=p_order),'NB-'||upper(p_order::text));
$ref$;
revoke all on function netbud.order_reference(uuid) from public,anon,authenticated,service_role;
create function netbud.assign_order_reference() returns trigger language plpgsql security definer set search_path='' as $assign$
declare number bigint;begin
 if tg_op='UPDATE' then if new.reference_number is distinct from old.reference_number then raise exception 'immutable_order_reference';end if;return new;end if;
 if new.reference_number is not null then raise exception 'order_reference_server_only';end if;
 if not new.test_only then
  update netbud.order_reference_counter set next_number=next_number+1 where singleton and next_number<=999999999 returning next_number-1 into number;
  if number is null then raise exception 'order_reference_capacity';end if;new.reference_number:=number;
 end if;return new;
end $assign$;
revoke all on function netbud.assign_order_reference() from public,anon,authenticated,service_role;
create trigger assign_order_reference before insert or update of reference_number on netbud.orders for each row execute function netbud.assign_order_reference();
-- Reviewed existing serializers: replace presentation references, never UUID keys or security checks.
do $patch$
declare f record;original text;changed text;begin
 for f in select p.oid,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any(array['netbud_create','netbud_guest_orders_before_h','netbud_admin_read_before_preview','netbud_admin_write_before_preview','netbud_customer_auth_before_preview','netbud_launch_context_before_live','netbud_admin_write','netbud_preview']) loop
  original:=pg_get_functiondef(f.oid);changed:=replace(original,'''NB-''||upper(result->>''id'')','netbud.order_reference((result->>''id'')::uuid)');
  changed:=regexp_replace(changed,$pattern$'NB-'[[:space:]]*\|\|[[:space:]]*upper\(([a-z_]+(?:\.[a-z_]+)?)::text\)$pattern$,'netbud.order_reference(\1)','g');
  changed:=replace(changed,'''Order NB-''||upper(oid::text)','''Order #''||netbud.order_reference(oid)');
  if changed=original then raise exception 'reference_serializer_review_mismatch: %',f.proname;end if;execute changed;
 end loop;
end $patch$;
-- Add reference to authorised owner detail after the existing access checks.
do $detail$
declare original text;changed text;begin
 original:=pg_get_functiondef('public.netbud_admin_read_before_profiles(uuid,text,jsonb)'::regprocedure);
 changed:=replace(original,'if p_resource=''order'' then','if p_resource=''order'' then result:=result||jsonb_build_object(''reference'',netbud.order_reference((p_query->>''id'')::uuid));');
 if changed=original then raise exception 'admin_reference_review_mismatch';end if;execute changed;
end $detail$;
-- Customer reference lookup remains email/session scoped. Predictability is not authorisation.
create function public.netbud_customer_reference(p_user uuid,p_session uuid,p_hash text,p_email text,p_reference text) returns jsonb language plpgsql security definer set search_path='' as $lookup$
declare cid uuid;oid uuid;begin
 perform public.netbud_customer_auth('session',p_user,p_session,p_hash,p_email);
 if p_reference !~ '^[0-9]{9}$' then raise exception 'invalid_input';end if;
 select contact_id into cid from netbud.customer_accounts where user_id=p_user and verified_email=p_email;
 select id into oid from netbud.orders where customer_id=cid and reference_number::text=p_reference and not test_only;
 if oid is null then raise exception 'not_found';end if;
 return jsonb_build_object('order_id',oid,'reference',netbud.order_reference(oid));
end $lookup$;
revoke all on function public.netbud_customer_reference(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.netbud_customer_reference(uuid,uuid,text,text,text) to service_role;
-- Preserve verified financial context; append safe order details for notification templates.
do $context$
declare original text;changed text;begin
 original:=pg_get_functiondef('public.netbud_launch_context(uuid,uuid)'::regprocedure);
 changed:=replace(original,'''production'',true,''payment'',facts','''production'',true,''payment'',facts,''order'',(select jsonb_build_object(''delivery'',o.delivery,''payment_summary'',netbud.payment_summary(o.id),''shipping_cents'',o.shipping_cents,''total_cents'',(select effective_total from netbud.admin_orders where id=o.id),''items'',(select coalesce(jsonb_agg(jsonb_build_object(''name'',i.snapshot->>''name'',''quantity'',i.quantity,''amount_cents'',i.amount_cents)),''[]'') from netbud.order_items i where i.order_id=o.id)) from netbud.orders o where o.id=m.order_id)');
 if changed=original then raise exception 'notification_reference_review_mismatch';end if;execute changed;
end $context$;
-- Include business references on new hosted Checkout sessions while retaining UUID metadata.
do $stripe$
declare original text;changed text;begin
 original:=pg_get_functiondef('public.netbud_stripe_live_before_preview(text,jsonb,uuid,uuid,text,text)'::regprocedure);
 changed:=replace(original,'return to_jsonb(a)||','return to_jsonb(a)||jsonb_build_object(''reference'',netbud.order_reference(a.order_id))||');
 changed:=replace(changed,'return to_jsonb(prior)||','return to_jsonb(prior)||jsonb_build_object(''reference'',netbud.order_reference(prior.order_id))||');
 if changed=original then raise exception 'stripe_reference_review_mismatch';end if;execute changed;
end $stripe$;
-- New purchases only: historical snapshots, payments and receipts are not updated.
update netbud.products set price_cents=3899,version=version+1 where id=10 and slug='nfc-google-review-card';
update netbud.products set price_cents=5599,version=version+1 where id=5 and slug='custom-nfc-business-card';
commit;
