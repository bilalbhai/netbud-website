begin;
-- Allow a composed message to a verified NetBud customer before their first order.
alter table netbud.outbox add column customer_account_id uuid references netbud.customer_accounts(user_id);
create index outbox_contact_history on netbud.outbox(customer_account_id, id) where customer_account_id is not null;
alter table netbud.outbox add constraint outbox_source_with_account_email check (
  (customer_account_id is null and (
    (num_nonnulls(order_id,enquiry_id,challenge_id)=1 and message_type not in ('owner_template_test','personal_customer_email')) or
    (num_nonnulls(order_id,enquiry_id,challenge_id)=0 and message_type='owner_template_test' and launch_managed and dedupe_key like 'template-test:%')
  )) or (customer_account_id is not null and num_nonnulls(order_id,enquiry_id,challenge_id)=0 and
         message_type='personal_customer_email' and launch_managed and dedupe_key like 'owner-compose:%')
);
alter table netbud.outbox drop constraint outbox_source_with_owner_template_test;

create function netbud.owner_mail_customer_address(p_id uuid) returns text
language sql stable security definer set search_path='' as $function$
 select a.verified_email
 from netbud.customer_accounts a join auth.users u on u.id=a.user_id and lower(u.email)=a.verified_email
 where a.user_id=p_id and u.email_confirmed_at is not null and u.deleted_at is null
   and (u.banned_until is null or u.banned_until<now())
   and not exists(select 1 from netbud.staff s where s.user_id=a.user_id)
$function$;
revoke all on function netbud.owner_mail_customer_address(uuid) from public,anon,authenticated,service_role;

alter function public.netbud_launch_context(uuid,uuid) rename to netbud_launch_context_before_contact_mail;
revoke all on function public.netbud_launch_context_before_contact_mail(uuid,uuid) from public,anon,authenticated,service_role;
create function public.netbud_launch_context(p_id uuid,p_lease uuid) returns jsonb
language plpgsql security definer set search_path='' as $function$
declare message record;
begin
 select o.recipient,o.customer_account_id,m.subject,m.body into message
 from netbud.outbox o join netbud.owner_mail m on m.id=o.id
 where o.id=p_id and o.message_type='personal_customer_email'
   and o.status='sending' and o.launch_managed and o.lease_token=p_lease and o.lease_until>now();
 if not found then return public.netbud_launch_context_before_contact_mail(p_id,p_lease);end if;
 if netbud.owner_mail_customer_address(message.customer_account_id) is distinct from message.recipient then return null;end if;
 return jsonb_build_object('production',true,'owner_message',jsonb_build_object('subject',message.subject,'body',message.body));
end
$function$;
revoke all on function public.netbud_launch_context(uuid,uuid) from public,anon,authenticated;
grant execute on function public.netbud_launch_context(uuid,uuid) to service_role;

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
  account_uuid uuid := (p_data->>'customer_id')::uuid;
begin
  if public.netbud_staff(p_actor) is distinct from 'owner' then raise exception 'access_denied'; end if;
  if p_action='customer' or (p_action='list' and p_data ? 'customer_id') then
    select coalesce(a.contact_id,c.id) into contact_uuid from netbud.customer_accounts a
    left join netbud.customers c on c.email=a.verified_email where a.user_id=(p_data->>'customer_id')::uuid;
    if not found then raise exception 'not_found';end if;
  end if;
  if p_action='customer' then
    select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id desc),'[]'::jsonb) into rows
    from (select id,netbud.order_reference(id) as reference,created_at,status
      from netbud.orders where customer_id=contact_uuid and not test_only order by created_at desc,id desc limit 25) q;
    return jsonb_build_object('rows',rows,'verified_recipient',netbud.owner_mail_customer_address(account_uuid));
  end if;
  if p_action='list' then
    page_no := greatest(1, least(1000, coalesce((p_data->>'page')::integer, 1)));
    order_uuid := (p_data->>'order_id')::uuid;
    select coalesce(jsonb_agg(to_jsonb(q) order by q.recorded_at desc nulls last, q.id desc),'[]'::jsonb)
    into rows from (
      select m.id, m.recipient, case when o.id is not null then netbud.order_reference(o.id) end as order_number,
        coalesce(c.name,account_contact.name) as customer, m.message_type, coalesce(m.dispatch_subject,authored.subject) as subject, m.status, m.dispatch_failure, m.dispatch_http_status,
        m.accepted_at, m.delivered_at, m.attempts,
        coalesce(authored.created_at,m.first_attempt_at,m.accepted_at,m.sent_at) as recorded_at,
        (select e.kind from netbud.mail_events e where e.outbox_id=m.id
          and e.kind in ('email.bounced','email.failed','email.complained')
          order by e.received_at desc,e.event_id desc limit 1) as failure_event,
        coalesce((authored.id is not null or exists(select 1 from netbud.milestone_mail n where n.id=m.id)) and m.status='failed' and m.provider_id is null and
          m.accepted_at is null and m.attempts<5 and m.first_attempt_at>now()-interval '23 hours'
          and (m.customer_account_id is null or netbud.owner_mail_customer_address(m.customer_account_id)=m.recipient),false) as retry_eligible
      from netbud.outbox m
      left join netbud.orders o on o.id=m.order_id and not o.test_only
      left join netbud.customers c on c.id=o.customer_id
      left join netbud.customer_accounts account on account.user_id=m.customer_account_id
      left join netbud.customers account_contact on account_contact.id=account.contact_id
      left join netbud.owner_mail authored on authored.id=m.id
      where (o.id is not null or account.user_id is not null) and m.challenge_id is null and m.message_type not like 'owner\_%'
        and (order_uuid is null or m.order_id=order_uuid)
        and (account_uuid is null or m.customer_account_id=account_uuid or o.customer_id=contact_uuid)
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
    if num_nonnulls(order_uuid, account_uuid)<>1 then raise exception 'invalid_input';end if;
    if account_uuid is not null then
      recipient_address:=netbud.owner_mail_customer_address(account_uuid);
    else
      select c.email into recipient_address from netbud.orders o join netbud.customers c on c.id=o.customer_id
        where o.id=order_uuid and not o.test_only;
    end if;
    if recipient_address is null then raise exception 'not_found';end if;
    if recipient_address is distinct from p_data->>'expected_recipient' then raise exception 'invalid_transition'; end if;
    if not public.netbud_rate('owner-mail:'||p_actor::text,20,3600) then raise exception 'rate_limited'; end if;
    insert into netbud.outbox(dedupe_key,message_type,recipient,order_id,customer_account_id,launch_managed)
      values('owner-compose:'||p_key,case when account_uuid is null then 'personal_order_email' else 'personal_customer_email' end,recipient_address,order_uuid,account_uuid,true) returning * into message;
    insert into netbud.owner_mail(id,actor,request_key,request_hash,subject,body)
      values(message.id,p_actor,p_key,p_hash,btrim(p_data->>'subject'),btrim(p_data->>'body'));
    insert into netbud.audit(actor,action,order_id,metadata)
      values(p_actor,case when account_uuid is null then 'order_email_queued' else 'customer_email_queued' end,order_uuid,
        jsonb_strip_nulls(jsonb_build_object('message_id',message.id,'customer_id',account_uuid)));
    return jsonb_build_object('id',message.id,'replayed',false);
  end if;
  if p_action='retry' then
    update netbud.outbox m set status='queued',available_at=now()
    where m.id=(p_data->>'id')::uuid and m.status='failed' and m.provider_id is null and m.accepted_at is null
      and m.attempts<5 and m.first_attempt_at>now()-interval '23 hours'
      and (exists(select 1 from netbud.owner_mail authored where authored.id=m.id)
        or exists(select 1 from netbud.milestone_mail n where n.id=m.id))
      and (m.customer_account_id is null or netbud.owner_mail_customer_address(m.customer_account_id)=m.recipient)
    returning * into message;
    if not found then raise exception 'invalid_transition'; end if;
    insert into netbud.audit(actor,action,order_id,metadata)
      values(p_actor,case when message.customer_account_id is null then 'order_email_retry' else 'customer_email_retry' end,
        message.order_id,jsonb_strip_nulls(jsonb_build_object('message_id',message.id,'customer_id',message.customer_account_id)));
    return jsonb_build_object('id',message.id);
  end if;
  raise exception 'invalid_input';
end
$function$;
revoke all on function public.netbud_owner_mail(uuid,text,jsonb,uuid,text) from public,anon,authenticated;
grant execute on function public.netbud_owner_mail(uuid,text,jsonb,uuid,text) to service_role;
commit;
