begin;

create table netbud.milestone_mail (
  id uuid primary key references netbud.outbox(id),
  customer_message text not null check(char_length(customer_message) between 1 and 2000)
);
alter table netbud.milestone_mail enable row level security;
revoke all on netbud.milestone_mail from public,anon,authenticated,service_role;

create function netbud.queue_milestone_mail(order_uuid uuid,event_key text,kind text,message text)
returns void language plpgsql set search_path='' as $function$
declare message_id uuid;
begin
  insert into netbud.outbox(dedupe_key,message_type,recipient,order_id,launch_managed)
    select 'milestone:'||event_key,kind,c.email,o.id,true
    from netbud.orders o join netbud.customers c on c.id=o.customer_id
    where o.id=order_uuid and not o.test_only
    on conflict (dedupe_key) do nothing returning id into message_id;
  if message_id is not null then insert into netbud.milestone_mail values(message_id,message);end if;
end
$function$;

create function netbud.delivery_milestone_mail() returns trigger
language plpgsql security definer set search_path='' as $function$
declare message text; event_key text;
begin
  event_key:=new.id::text||':'||new.status;
  if tg_op='UPDATE' and new.status=old.status then
    if new.status<>'shipped' or new.tracking is not distinct from old.tracking then return new;end if;
    if new.tracking is null or new.carrier<>'Australia Post' then return new;end if;
    event_key:=new.id::text||':tracking:'||gen_random_uuid()::text;
    message:='The Australia Post tracking number for your order has been updated to '||new.tracking||'.';
  elsif new.status='shipped' and new.carrier='Australia Post' and new.tracking is not null then
    message:='A shipment for your order has been dispatched with Australia Post. Tracking number: '||new.tracking||'.';
  elsif new.status='ready' and new.carrier='pickup' then
    message:='Your order has been marked ready for collection. Please wait for your private collection instructions before travelling.';
  elsif new.status='ready' then
    message:='A shipment for your order is ready for dispatch. We will send tracking once it has been dispatched.';
  elsif new.status='collected' and new.carrier='pickup' then
    message:='Collection has been recorded. Please reply if you need help with your order.';
  else return new;
  end if;
  if new.status='shipped' then message:=message||E'\n\nTrack with Australia Post: https://auspost.com.au/mypost/track/#/details/'||new.tracking;end if;
  perform netbud.queue_milestone_mail(new.order_id,event_key,'tracking_details',message);
  return new;
end
$function$;
create trigger delivery_milestone_mail after insert or update of status,tracking on netbud.deliveries for each row execute function netbud.delivery_milestone_mail();

create function netbud.production_milestone_mail() returns trigger
language plpgsql security definer set search_path='' as $function$
begin
  if new.fulfilment_status='processing' and old.fulfilment_status is distinct from new.fulfilment_status then
    perform netbud.queue_milestone_mail(new.order_id,new.order_id::text||':processing','order_update',
      'Work has started on one or more items in your order. We will let you know when the next step is ready.');
  end if;
  return new;
end
$function$;
create trigger production_milestone_mail after update of fulfilment_status on netbud.order_items for each row execute function netbud.production_milestone_mail();

create function public.netbud_correct_tracking(p_actor uuid,p_shipment uuid,p_order uuid,p_previous text,p_tracking text)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare shipment netbud.deliveries;
begin
  if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied';end if;
  if coalesce(p_tracking,'') !~ '^[A-Za-z0-9]{8,40}$' then raise exception 'invalid_input';end if;
  select d.* into shipment from netbud.deliveries d join netbud.orders o on o.id=d.order_id
    where d.id=p_shipment and d.order_id=p_order and d.carrier='Australia Post'
      and d.status='shipped' and not o.test_only for update of d;
  if not found then raise exception 'not_found';end if;
  if shipment.tracking=p_tracking then return jsonb_build_object('changed',false);end if;
  if shipment.tracking is distinct from p_previous then raise exception 'invalid_transition';end if;
  update netbud.deliveries set tracking=p_tracking,updated_at=now() where id=p_shipment;
  insert into netbud.customer_updates(order_id,message) values(p_order,'Australia Post tracking number updated.');
  insert into netbud.audit(actor,action,order_id,metadata) values(p_actor,'shipment_tracking_corrected',p_order,
    jsonb_build_object('shipment_id',p_shipment,'previous',p_previous,'tracking',p_tracking));
  return jsonb_build_object('changed',true);
end
$function$;
revoke all on function public.netbud_correct_tracking(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.netbud_correct_tracking(uuid,uuid,uuid,text,text) to service_role;

alter function public.netbud_launch_context(uuid,uuid) rename to netbud_launch_context_before_milestones;
revoke all on function public.netbud_launch_context_before_milestones(uuid,uuid) from public,anon,authenticated,service_role;
create function public.netbud_launch_context(p_id uuid,p_lease uuid) returns jsonb
language plpgsql security definer set search_path='' as $function$
declare existing jsonb; snapshot text;
begin
  existing:=public.netbud_launch_context_before_milestones(p_id,p_lease);
  if existing is null then return null;end if;
  select customer_message into snapshot from netbud.milestone_mail where id=p_id;
  if snapshot is null then return existing;end if;
  return existing||jsonb_build_object('draft',jsonb_build_object('body',snapshot));
end
$function$;
revoke all on function public.netbud_launch_context(uuid,uuid) from public,anon,authenticated;
grant execute on function public.netbud_launch_context(uuid,uuid) to service_role;
revoke all on function netbud.queue_milestone_mail(uuid,text,text,text),netbud.production_milestone_mail(),netbud.delivery_milestone_mail() from public,anon,authenticated,service_role;

commit;
