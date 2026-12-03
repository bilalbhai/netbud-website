begin;
alter table netbud.outbox add column dispatch_subject text check(char_length(dispatch_subject) between 1 and 280),
  add column dispatch_failure text check(dispatch_failure in ('render_or_configuration','provider_rejected','provider_rate_limited','provider_outcome_unknown')),
  add column dispatch_http_status integer check(dispatch_http_status between 100 and 599);

create function public.netbud_launch_finish_recorded(p_id uuid,p_lease uuid,p_outcome text,p_provider text,p_subject text,p_failure text,p_http_status integer)
returns boolean language plpgsql security definer set search_path='' as $function$
declare saved boolean;
begin
  if p_subject is not null and (char_length(p_subject) not between 1 and 280 or p_subject~'[[:cntrl:]]') then raise exception 'invalid_input';end if;
  saved:=public.netbud_launch_finish(p_id,p_lease,p_outcome,p_provider);
  if saved then
    update netbud.outbox set dispatch_subject=coalesce(p_subject,dispatch_subject),
      dispatch_failure=p_failure,dispatch_http_status=p_http_status
      where id=p_id and challenge_id is null;
  end if;
  return saved;
end
$function$;
revoke all on function public.netbud_launch_finish_recorded(uuid,uuid,text,text,text,text,integer) from public,anon,authenticated;
grant execute on function public.netbud_launch_finish_recorded(uuid,uuid,text,text,text,text,integer) to service_role;
create or replace function public.netbud_owner_mail(p_actor uuid, p_action text, p_data jsonb, p_key uuid default null, p_hash text default null)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare
  prior netbud.owner_mail;
  message netbud.outbox;
  order_uuid uuid;
  recipient_address text;
  rows jsonb;
  page_no integer;
  contact_uuid uuid;
begin
  if public.netbud_staff(p_actor) <> 'owner' then raise exception 'access_denied'; end if;
  if p_action='customer' or (p_action='list' and p_data ? 'customer_id') then
    select coalesce(a.contact_id,c.id) into contact_uuid from netbud.customer_accounts a
    left join netbud.customers c on c.email=a.verified_email where a.user_id=(p_data->>'customer_id')::uuid;
    if not found then raise exception 'not_found';end if;
    if contact_uuid is null then return jsonb_build_object('rows','[]'::jsonb);end if;
  end if;
  if p_action='customer' then
    select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id desc),'[]'::jsonb) into rows
    from (select id,netbud.order_reference(id) as reference,created_at,status
      from netbud.orders where customer_id=contact_uuid and not test_only order by created_at desc,id desc limit 25) q;
    return jsonb_build_object('rows',rows);
  end if;
  if p_action='list' then
    page_no := greatest(1, least(1000, coalesce((p_data->>'page')::integer, 1)));
    order_uuid := (p_data->>'order_id')::uuid;
    select coalesce(jsonb_agg(to_jsonb(q) order by q.recorded_at desc nulls last, q.id desc),'[]'::jsonb)
    into rows from (
      select m.id, m.recipient, netbud.order_reference(m.order_id) as order_number,
        c.name as customer, m.message_type, coalesce(m.dispatch_subject,authored.subject) as subject, m.status, m.dispatch_failure, m.dispatch_http_status,
        m.accepted_at, m.delivered_at, m.attempts,
        coalesce(authored.created_at,m.first_attempt_at,m.accepted_at,m.sent_at) as recorded_at,
        (select e.kind from netbud.mail_events e where e.outbox_id=m.id
          and e.kind in ('email.bounced','email.failed','email.complained')
          order by e.received_at desc,e.event_id desc limit 1) as failure_event,
        coalesce((authored.id is not null or exists(select 1 from netbud.milestone_mail n where n.id=m.id)) and m.status='failed' and m.provider_id is null and
          m.accepted_at is null and m.attempts<5 and m.first_attempt_at>now()-interval '23 hours',false) as retry_eligible
      from netbud.outbox m join netbud.orders o on o.id=m.order_id and not o.test_only
      join netbud.customers c on c.id=o.customer_id
      left join netbud.owner_mail authored on authored.id=m.id
      where m.challenge_id is null and m.message_type not like 'owner\_%'
        and (order_uuid is null or m.order_id=order_uuid)
        and (contact_uuid is null or o.customer_id=contact_uuid)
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
      and (exists(select 1 from netbud.owner_mail authored where authored.id=m.id)
        or exists(select 1 from netbud.milestone_mail n where n.id=m.id))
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
commit;
