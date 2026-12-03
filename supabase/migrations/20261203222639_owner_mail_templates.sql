begin;

create table netbud.mail_template_versions (
  id uuid primary key default gen_random_uuid(),
  kind text not null check(kind in ('order_received','order_accepted','order_cancelled','order_completed','quote_prepared','request_artwork','tracking_details')),
  subject text not null check(char_length(subject) between 1 and 140),
  body text not null check(char_length(body) between 1 and 5000),
  actor uuid not null references netbud.staff(user_id),
  created_at timestamptz not null default now(),
  request_key uuid not null unique,
  unique(kind,id)
);
create table netbud.mail_template_publication (
  kind text primary key,
  version uuid,
  foreign key(kind,version) references netbud.mail_template_versions(kind,id)
);
create table netbud.mail_template_tests (
  id uuid primary key references netbud.outbox(id),
  request_key uuid not null unique,
  kind text not null,
  subject text not null,
  body text not null
);
alter table netbud.mail_template_versions enable row level security;
alter table netbud.mail_template_publication enable row level security;
alter table netbud.mail_template_tests enable row level security;
revoke all on netbud.mail_template_versions,netbud.mail_template_publication,netbud.mail_template_tests from public,anon,authenticated,service_role;

alter table netbud.outbox add column mail_template_version uuid references netbud.mail_template_versions(id);
alter table netbud.outbox add constraint outbox_source_with_owner_template_test check (
  (num_nonnulls(order_id,enquiry_id,challenge_id)=1 and message_type<>'owner_template_test') or
  (num_nonnulls(order_id,enquiry_id,challenge_id)=0 and message_type='owner_template_test' and launch_managed and dedupe_key like 'template-test:%')
);
alter table netbud.outbox drop constraint outbox_one_source;

create function netbud.pin_mail_template() returns trigger language plpgsql security definer set search_path='' as $function$
begin
  if new.order_id is not null then
    select version into new.mail_template_version from netbud.mail_template_publication where kind=new.message_type;
  end if;
  return new;
end
$function$;
revoke all on function netbud.pin_mail_template() from public,anon,authenticated,service_role;
create trigger pin_mail_template before insert on netbud.outbox for each row execute function netbud.pin_mail_template();

create function public.netbud_mail_templates(p_actor uuid,p_action text,p_kind text,p_data jsonb default '{}'::jsonb,p_key uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare
  snapshot netbud.mail_template_versions;
  active uuid;
  target uuid;
  test_message_id uuid;
  recipient text;
  content_subject text;
  content_body text;
begin
  if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied'; end if;
  if p_kind is null or p_kind not in ('order_received','order_accepted','order_cancelled','order_completed','quote_prepared','request_artwork','tracking_details')
    then raise exception 'invalid_input'; end if;
  if p_action='list' then
    return jsonb_build_object('published',(select version from netbud.mail_template_publication where kind=p_kind),
      'versions',(select coalesce(jsonb_agg(to_jsonb(v) order by v.created_at desc,v.id desc),'[]'::jsonb)
        from (select id,subject,body,created_at from netbud.mail_template_versions where kind=p_kind order by created_at desc,id desc limit 50) v),
      'tests',(select coalesce(jsonb_agg(to_jsonb(e) order by e.available_at desc),'[]'::jsonb)
        from (select m.status,m.attempts,m.available_at,m.accepted_at,m.delivered_at
          from netbud.mail_template_tests t join netbud.outbox m on m.id=t.id where t.kind=p_kind
          order by m.available_at desc limit 10) e));
  end if;
  if p_action='draft' then
    content_subject:=btrim(p_data->>'subject');content_body:=btrim(p_data->>'body');
    if p_key is null or coalesce(char_length(content_subject),0) not between 1 and 140 or content_subject ~ '[[:cntrl:]]'
      or coalesce(char_length(content_body),0) not between 1 and 5000 or position('{{order_number}}' in content_subject)=0
      or position('{{message}}' in content_body)=0 or regexp_replace(content_subject,'\{\{order_number\}\}','') ~ '[{}]'
      or regexp_replace(replace(content_body,'{{order_number}}',''),'\{\{message\}\}','') ~ '[{}]'
      then raise exception 'invalid_input';end if;
    perform pg_advisory_xact_lock(hashtextextended(p_key::text,154));
    select * into snapshot from netbud.mail_template_versions where request_key=p_key;
    if found then
      if snapshot.kind<>p_kind or snapshot.actor<>p_actor or snapshot.subject<>content_subject or snapshot.body<>content_body then raise exception 'idempotency_conflict';end if;
      return jsonb_build_object('id',snapshot.id);
    end if;
    insert into netbud.mail_template_versions(kind,subject,body,actor,request_key)
      values(p_kind,content_subject,content_body,p_actor,p_key) returning * into snapshot;
    insert into netbud.audit(actor,action,metadata) values(p_actor,'mail_template_draft',jsonb_build_object('kind',p_kind,'version',snapshot.id));
    return jsonb_build_object('id',snapshot.id);
  end if;
  if p_action='publish' then
    perform pg_advisory_xact_lock(hashtextextended(p_kind,155));
    target:=(p_data->>'version')::uuid;
    select version into active from netbud.mail_template_publication where kind=p_kind;
    if active is not distinct from target then return jsonb_build_object('published',active);end if;
    if active is distinct from (p_data->>'expected')::uuid then raise exception 'invalid_transition';end if;
    if target is not null and not exists(select 1 from netbud.mail_template_versions where kind=p_kind and id=target) then raise exception 'not_found';end if;
    insert into netbud.mail_template_publication(kind,version) values(p_kind,target)
      on conflict(kind) do update set version=excluded.version;
    insert into netbud.audit(actor,action,metadata) values(p_actor,'mail_template_publish',
      jsonb_build_object('kind',p_kind,'previous',active,'version',target));
    return jsonb_build_object('published',target);
  end if;
  if p_action='test' then
    if p_key is null then raise exception 'invalid_input';end if;
    select email into recipient from auth.users where id=p_actor and email_confirmed_at is not null;
    if recipient is distinct from 'bilal@netbud.com.au' or recipient is distinct from p_data->>'expected_recipient' then raise exception 'access_denied';end if;
    content_subject:=p_data->>'subject';content_body:=p_data->>'body';
    if coalesce(char_length(content_subject),0) not between 1 and 240 or content_subject ~ '[[:cntrl:]]'
      or coalesce(char_length(content_body),0) not between 1 and 9000 then raise exception 'invalid_input';end if;
    perform pg_advisory_xact_lock(hashtextextended(p_key::text,156));
    select id into test_message_id from netbud.mail_template_tests where request_key=p_key;
    if found then
      if not exists(select 1 from netbud.mail_template_tests where id=test_message_id and subject=content_subject and body=content_body) then raise exception 'idempotency_conflict';end if;
      return jsonb_build_object('id',test_message_id);
    end if;
    if not public.netbud_rate('owner-template-tests:'||p_actor::text,5,3600) then raise exception 'rate_limited';end if;
    insert into netbud.outbox(dedupe_key,message_type,recipient,launch_managed)
      values('template-test:'||p_key,'owner_template_test',recipient,true) returning id into test_message_id;
    insert into netbud.mail_template_tests values(test_message_id,p_key,p_kind,content_subject,content_body);
    insert into netbud.audit(actor,action,metadata) values(p_actor,'mail_template_test',jsonb_build_object('kind',p_kind,'message_id',test_message_id));
    return jsonb_build_object('id',test_message_id);
  end if;
  raise exception 'invalid_input';
end
$function$;
revoke all on function public.netbud_mail_templates(uuid,text,text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.netbud_mail_templates(uuid,text,text,jsonb,uuid) to service_role;

create or replace function public.netbud_launch_context(p_id uuid,p_lease uuid) returns jsonb
language plpgsql security definer set search_path='' as $function$
declare existing jsonb; composed jsonb; chosen jsonb; test_message jsonb;
begin
  select jsonb_build_object('subject',t.subject,'body',t.body) into test_message
    from netbud.mail_template_tests t join netbud.outbox m on m.id=t.id
    where m.id=p_id and m.message_type='owner_template_test' and m.launch_managed and m.status='sending'
      and m.lease_token=p_lease and m.lease_until>now();
  if test_message is not null then return jsonb_build_object('template_test',test_message);end if;
  existing:=public.netbud_launch_context_before_owner_mail(p_id,p_lease);
  if existing is null then return null; end if;
  select jsonb_build_object('subject',subject,'body',body) into composed from netbud.owner_mail where id=p_id;
  select jsonb_build_object('subject',v.subject,'body',v.body) into chosen from netbud.outbox m
    join netbud.mail_template_versions v on v.id=m.mail_template_version where m.id=p_id and m.message_type=v.kind;
  return existing||jsonb_strip_nulls(jsonb_build_object('owner_message',composed,'mail_template',chosen));
end
$function$;
commit;
