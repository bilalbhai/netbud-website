begin;
create table netbud.owner_mail (
  id uuid primary key references netbud.outbox(id),
  actor uuid not null references netbud.staff(user_id),
  request_key uuid not null unique,
  request_hash text not null,
  subject text not null check (char_length(subject) between 1 and 140),
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);
alter table netbud.owner_mail enable row level security;
revoke all on netbud.owner_mail from public, anon, authenticated, service_role;

create function public.netbud_owner_mail(p_actor uuid, p_action text, p_data jsonb, p_key uuid default null, p_hash text default null)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare
  prior netbud.owner_mail;
  message netbud.outbox;
  order_uuid uuid;
  recipient_address text;
  rows jsonb;
  page_no integer;
begin
  if public.netbud_staff(p_actor) <> 'owner' then raise exception 'access_denied'; end if;
  if p_action='list' then
    page_no := greatest(1, least(1000, coalesce((p_data->>'page')::integer, 1)));
    order_uuid := (p_data->>'order_id')::uuid;
    select coalesce(jsonb_agg(to_jsonb(q) order by q.recorded_at desc nulls last, q.id desc),'[]'::jsonb)
    into rows from (
      select m.id, m.recipient, netbud.order_reference(m.order_id) as order_number,
        c.name as customer, m.message_type, authored.subject, m.status,
        m.accepted_at, m.delivered_at, m.attempts,
        coalesce(authored.created_at,m.first_attempt_at,m.accepted_at,m.sent_at) as recorded_at,
        (select e.kind from netbud.mail_events e where e.outbox_id=m.id
          and e.kind in ('email.bounced','email.failed','email.complained')
          order by e.received_at desc,e.event_id desc limit 1) as failure_event,
        coalesce(authored.id is not null and m.status='failed' and m.provider_id is null and
          m.accepted_at is null and m.attempts<5 and m.first_attempt_at>now()-interval '23 hours',false) as retry_eligible
      from netbud.outbox m join netbud.orders o on o.id=m.order_id and not o.test_only
      join netbud.customers c on c.id=o.customer_id
      left join netbud.owner_mail authored on authored.id=m.id
      where m.challenge_id is null and m.message_type not like 'owner\_%'
        and (order_uuid is null or m.order_id=order_uuid)
        and (coalesce(p_data->>'status','')='' or m.status=p_data->>'status')
      order by recorded_at desc nulls last,m.id desc limit 25 offset (page_no-1)*25
    ) q;
    return jsonb_build_object('rows',rows);
  end if;
  if p_action='send' then
    if p_key is null or coalesce(p_hash,'') !~ '^[a-f0-9]{64}$'
      or coalesce(char_length(btrim(p_data->>'subject')),0) not between 1 and 140
      or p_data->>'subject' ~ '[[:cntrl:]]'
      or coalesce(char_length(btrim(p_data->>'body')),0) not between 1 and 5000
      then raise exception 'invalid_input'; end if;
    perform pg_advisory_xact_lock(hashtextextended(p_key::text,153));
    select * into prior from netbud.owner_mail where request_key=p_key;
    if found then
      if prior.actor<>p_actor or prior.request_hash<>p_hash then raise exception 'idempotency_conflict'; end if;
      return jsonb_build_object('id',prior.id,'replayed',true);
    end if;
    order_uuid := (p_data->>'order_id')::uuid;
    select c.email into recipient_address from netbud.orders o join netbud.customers c on c.id=o.customer_id
      where o.id=order_uuid and not o.test_only;
    if not found then raise exception 'not_found'; end if;
    if recipient_address is distinct from p_data->>'expected_recipient' then raise exception 'invalid_transition'; end if;
    if not public.netbud_rate('owner-mail:'||p_actor::text,20,3600) then raise exception 'rate_limited'; end if;
    insert into netbud.outbox(dedupe_key,message_type,recipient,order_id,launch_managed)
      values('owner-compose:'||p_key,'personal_order_email',recipient_address,order_uuid,true) returning * into message;
    insert into netbud.owner_mail(id,actor,request_key,request_hash,subject,body)
      values(message.id,p_actor,p_key,p_hash,btrim(p_data->>'subject'),btrim(p_data->>'body'));
    insert into netbud.audit(actor,action,order_id,metadata)
      values(p_actor,'order_email_queued',order_uuid,jsonb_build_object('message_id',message.id));
    return jsonb_build_object('id',message.id,'replayed',false);
  end if;
  if p_action='retry' then
    update netbud.outbox m set status='queued',available_at=now()
    where m.id=(p_data->>'id')::uuid and m.status='failed' and m.provider_id is null and m.accepted_at is null
      and m.attempts<5 and m.first_attempt_at>now()-interval '23 hours'
      and exists(select 1 from netbud.owner_mail authored where authored.id=m.id)
    returning * into message;
    if not found then raise exception 'invalid_transition'; end if;
    insert into netbud.audit(actor,action,order_id,metadata)
      values(p_actor,'order_email_retry',message.order_id,jsonb_build_object('message_id',message.id));
    return jsonb_build_object('id',message.id);
  end if;
  raise exception 'invalid_input';
end
$function$;
revoke all on function public.netbud_owner_mail(uuid,text,jsonb,uuid,text) from public,anon,authenticated;
grant execute on function public.netbud_owner_mail(uuid,text,jsonb,uuid,text) to service_role;

alter function public.netbud_launch_context(uuid,uuid) rename to netbud_launch_context_before_owner_mail;
revoke all on function public.netbud_launch_context_before_owner_mail(uuid,uuid) from public,anon,authenticated,service_role;
create function public.netbud_launch_context(p_id uuid,p_lease uuid) returns jsonb
language plpgsql security definer set search_path='' as $function$
declare existing jsonb; composed jsonb;
begin
  existing:=public.netbud_launch_context_before_owner_mail(p_id,p_lease);
  if existing is null then return null; end if;
  select jsonb_build_object('subject',subject,'body',body) into composed from netbud.owner_mail where id=p_id;
  if composed is null then return existing; end if;
  return existing||jsonb_build_object('owner_message',composed);
end
$function$;
revoke all on function public.netbud_launch_context(uuid,uuid) from public,anon,authenticated;
grant execute on function public.netbud_launch_context(uuid,uuid) to service_role;
commit;
