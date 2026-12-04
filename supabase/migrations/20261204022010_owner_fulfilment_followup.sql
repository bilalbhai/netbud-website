begin;

create table netbud.fulfilment_followup (
 id uuid primary key,
 order_id uuid not null references netbud.orders(id),
 delivery_id uuid not null references netbud.deliveries(id),
 kind text not null check(kind in ('pickup_schedule','delivery_confirmation')),
 occurred_at timestamptz not null,
 instructions text,
 evidence text,
 actor uuid not null references netbud.staff(user_id),
 recorded_at timestamptz not null default now(),
 check((kind='pickup_schedule' and instructions is not null and evidence is null)
   or (kind='delivery_confirmation' and instructions is null and evidence is not null))
);
create unique index fulfilment_single_confirmation on netbud.fulfilment_followup(delivery_id) where kind='delivery_confirmation';
create index fulfilment_followup_order on netbud.fulfilment_followup(order_id,recorded_at desc);
alter table netbud.fulfilment_followup enable row level security;
revoke all on netbud.fulfilment_followup from public,anon,authenticated,service_role;
create trigger immutable_fulfilment_followup before update or delete on netbud.fulfilment_followup for each row execute function netbud.immutable();

create function public.netbud_owner_fulfilment(p_actor uuid,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare
 order_row netbud.orders; delivery_row netbud.deliveries; recorded netbud.fulfilment_followup;
 oid uuid; did uuid; request_id uuid; kind_text text; when_value timestamptz;
 instructions_text text; evidence_text text; recipient text; reference_text text; subject_text text; message_text text; mail jsonb;
begin
 if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied';end if;
 oid:=(p_data->>'order_id')::uuid;
 if p_action='list' then
  return (select coalesce(jsonb_agg(to_jsonb(f) order by f.recorded_at desc),'[]') from netbud.fulfilment_followup f where order_id=oid);
 end if;
 if p_action is null or p_action not in ('pickup_schedule','delivery_confirmation') then raise exception 'invalid_input';end if;
 did:=(p_data->>'delivery_id')::uuid;request_id:=(p_data->>'id')::uuid;kind_text:=p_action;
 when_value:=(p_data->>'occurred_at')::timestamptz;
 if request_id is null or when_value is null then raise exception 'invalid_input';end if;
 instructions_text:=nullif(btrim(p_data->>'instructions'),'');evidence_text:=nullif(btrim(p_data->>'evidence'),'');
 select * into order_row from netbud.orders where id=oid and not test_only for update;
 if not found then raise exception 'not_found';end if;
 select * into delivery_row from netbud.deliveries where id=did and order_id=oid for update;
 if not found then raise exception 'not_found';end if;
 select * into recorded from netbud.fulfilment_followup where id=request_id;
 if found then
  if recorded.order_id<>oid or recorded.delivery_id<>did or recorded.kind<>kind_text or recorded.occurred_at<>when_value
    or recorded.instructions is distinct from instructions_text or recorded.evidence is distinct from evidence_text
    then raise exception 'idempotency_conflict';end if;
  return jsonb_build_object('id',recorded.id,'replayed',true);
 end if;
 if order_row.status not in ('accepted','completed') then raise exception 'invalid_transition';end if;
 reference_text:=netbud.order_reference(oid);
 if p_action='pickup_schedule' then
  if order_row.status<>'accepted' or order_row.delivery<>'pickup' or delivery_row.status<>'ready'
    then raise exception 'invalid_transition';end if;
  if coalesce(length(instructions_text),0) not between 5 and 1200 or evidence_text is not null
   or when_value<=now() then raise exception 'invalid_input';end if;
  select * into recorded from netbud.fulfilment_followup where delivery_id=did and kind=kind_text order by recorded_at desc,id desc limit 1;
  if found and recorded.occurred_at=when_value and recorded.instructions=instructions_text
   then return jsonb_build_object('id',recorded.id,'replayed',true);end if;
  subject_text:='Pickup appointment for NetBud order '||reference_text;
  message_text:='Pickup arranged for '||to_char(when_value at time zone 'Australia/Sydney','FMDD Mon YYYY, HH12:MI AM')||
   ' Sydney time.'||E'\n\n'||instructions_text;
 else
  if order_row.delivery<>'shipping' or delivery_row.status<>'shipped' or delivery_row.dispatched_at is null
    then raise exception 'invalid_transition';end if;
  if coalesce(length(evidence_text),0) not between 5 and 400 or instructions_text is not null
   or when_value>now() or when_value<delivery_row.dispatched_at then raise exception 'invalid_input';end if;
  if exists(select 1 from netbud.fulfilment_followup where delivery_id=did and kind=kind_text)
    then raise exception 'invalid_transition';end if;
  subject_text:='Delivery confirmed for NetBud order '||reference_text;
  message_text:='NetBud recorded delivery of this shipment on '||to_char(when_value at time zone 'Australia/Sydney','FMDD Mon YYYY')||
   case when delivery_row.tracking is null then '.' else '. Tracking number: '||delivery_row.tracking||'.' end;
 end if;
 insert into netbud.fulfilment_followup(id,order_id,delivery_id,kind,occurred_at,instructions,evidence,actor)
  values(request_id,oid,did,kind_text,when_value,instructions_text,evidence_text,p_actor);
 insert into netbud.customer_updates(order_id,message) values(oid,message_text);
 select email into strict recipient from netbud.customers where id=order_row.customer_id;
 mail:=jsonb_build_object('order_id',oid,'subject',subject_text,'body',message_text,'expected_recipient',recipient);
 perform public.netbud_owner_mail(p_actor,'send',mail,request_id,encode(sha256(convert_to(mail::text,'UTF8')),'hex'));
 insert into netbud.audit(actor,action,order_id,metadata) values(p_actor,'fulfilment_'||kind_text,oid,
  jsonb_build_object('delivery_id',did,'followup_id',request_id));
 return jsonb_build_object('id',request_id,'replayed',false);
end
$function$;
revoke all on function public.netbud_owner_fulfilment(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.netbud_owner_fulfilment(uuid,text,jsonb) to service_role;
commit;
