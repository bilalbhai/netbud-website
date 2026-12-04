begin;

create table netbud.website_projects (
 order_id uuid primary key references netbud.orders(id),
 stage text not null check(stage in ('brief','design','build','client_review','revisions','launched','completed')),
 checklist text[] not null default '{}',
 preview_url text,
 revision integer not null default 1,
 updated_at timestamptz not null default now()
);
create table netbud.project_feedback (
 id uuid primary key,
 order_id uuid not null references netbud.website_projects(order_id),
 customer_id uuid not null references netbud.customers(id),
 feedback text not null check(length(feedback) between 1 and 2000),
 created_at timestamptz not null default now()
);
create table netbud.owner_work_requests (
 id uuid primary key,
 order_id uuid not null references netbud.orders(id),
 action text not null,
 payload_hash text not null,
 response jsonb not null
);
alter table netbud.website_projects enable row level security;
alter table netbud.project_feedback enable row level security;
alter table netbud.owner_work_requests enable row level security;
revoke all on netbud.website_projects,netbud.project_feedback,netbud.owner_work_requests from public,anon,authenticated,service_role;
create index project_feedback_recent on netbud.project_feedback(order_id,created_at desc);
create trigger immutable_project_feedback before update or delete on netbud.project_feedback for each row execute function netbud.immutable();

create function public.netbud_owner_work(p_actor uuid,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $function$
declare
 project netbud.website_projects; order_record netbud.orders; oid uuid; item_id uuid; request_id uuid; prior netbud.owner_work_requests;
 stage_value text; link text; message text; recipient text; email_subject text; email_copy text; send_data jsonb;
 steps text[]; request_hash text; result jsonb;
begin
 if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied';end if;
 if p_action='artwork' then
  return (select coalesce(jsonb_agg(to_jsonb(a) order by a.created_at desc),'[]') from (
   select o.id as order_id,netbud.order_reference(o.id) as reference,i.id as item_id,i.snapshot->>'name' as product,
     i.artwork_status,c.name as customer,o.created_at,
     (select max(p.version) from netbud.manual_proofs p where p.item_id=i.id) as latest_proof
   from netbud.orders o join netbud.order_items i on i.order_id=o.id join netbud.customers c on c.id=o.customer_id
   where not o.test_only and o.status in ('received','accepted') and i.artwork_status<>'not_required'
   order by o.created_at desc,i.id limit 50
  ) a);
 end if;
 if p_action='projects' then
  return (select coalesce(jsonb_agg(to_jsonb(w) order by w.created_at desc),'[]') from (
   select o.id as order_id,netbud.order_reference(o.id) as reference,c.name as customer,o.status,o.created_at,
   h.stage as preview_stage,p.stage,p.checklist,p.preview_url,coalesce(p.revision,0) as revision,
   (select string_agg(distinct i.snapshot->>'name',', ') from netbud.order_items i where i.order_id=o.id) as items,
   (select coalesce(jsonb_agg(to_jsonb(f) order by f.created_at desc),'[]') from (
     select feedback,created_at from netbud.project_feedback where order_id=o.id order by created_at desc limit 8) f) as feedback
   from netbud.orders o join netbud.customers c on c.id=o.customer_id
   left join netbud.website_projects p on p.order_id=o.id left join netbud.homepage_previews h on h.order_id=o.id
   where not o.test_only and o.status<>'cancelled' and (
    p.order_id is not null or h.order_id is not null or exists(select 1 from netbud.order_items i
     left join netbud.catalogue_editor m on m.product_id=i.product_id where i.order_id=o.id and
      (i.product_id in (1,11,12,13,14) or lower(m.published->>'category')='websites')))
   order by o.created_at desc,o.id limit 50
  ) w);
 end if;
 if p_action is null or p_action not in ('save_project','request_artwork') then raise exception 'invalid_input';end if;
 oid:=(p_data->>'order_id')::uuid;
 select * into order_record from netbud.orders where id=oid and not test_only for update;
 if not found then raise exception 'not_found';end if;
 if order_record.status='cancelled' then raise exception 'invalid_transition';end if;
 request_id:=(p_data->>'request_id')::uuid;
 if request_id is null then raise exception 'invalid_input';end if;
 request_hash:=encode(sha256(convert_to(p_data::text,'UTF8')),'hex');
 select * into prior from netbud.owner_work_requests where id=request_id;
 if found then
  if prior.order_id<>oid or prior.action<>p_action or prior.payload_hash<>request_hash then raise exception 'idempotency_conflict';end if;
  return prior.response||jsonb_build_object('replayed',true);
 end if;
 if p_action='request_artwork' then
  item_id:=(p_data->>'item_id')::uuid;
  if order_record.status not in ('received','accepted') or not exists(select 1 from netbud.order_items
    where id=item_id and order_id=oid and artwork_status in ('awaiting','review')) then raise exception 'invalid_transition';end if;
  email_subject:='Artwork for NetBud order '||netbud.order_reference(oid);
  message:='Artwork requested for your order.';
  email_copy:='For the best image quality, email your artwork to orders@netbud.com.au. Include your order number, full name and phone number.';
  if coalesce(length(btrim(p_data->>'message')),0) not between 0 and 1000 then raise exception 'invalid_input';end if;
  email_copy:=email_copy||E'\n\n'||coalesce(btrim(p_data->>'message'),'');
 else
  if exists(select 1 from netbud.homepage_previews where order_id=oid)
   or not exists(select 1 from netbud.order_items i left join netbud.catalogue_editor m on m.product_id=i.product_id
      where i.order_id=oid and (i.product_id in (1,11,12,13,14) or lower(m.published->>'category')='websites'))
   then raise exception 'invalid_transition';end if;
  select * into project from netbud.website_projects where order_id=oid;
  if coalesce(project.revision,0) is distinct from (p_data->>'revision')::int then raise exception 'idempotency_conflict';end if;
  stage_value:=p_data->>'stage';link:=nullif(btrim(p_data->>'preview_url'),'');
  message:=nullif(btrim(p_data->>'message'),'');
  if stage_value is null or stage_value not in ('brief','design','build','client_review','revisions','launched','completed')
   or jsonb_typeof(p_data->'checklist') is distinct from 'array' or length(link)>1000 or link !~ '^https://[^[:space:]@]+$'
   or length(message)>1000 or jsonb_typeof(p_data->'notify') is distinct from 'boolean' then raise exception 'invalid_input';end if;
  select coalesce(array_agg(distinct value order by value),'{}') into steps from jsonb_array_elements_text(p_data->'checklist') value;
  if array_position(steps,null) is not null or not(steps <@ array['brief','copy','design','build','client_review','launch']) then raise exception 'invalid_input';end if;
  insert into netbud.website_projects as w(order_id,stage,checklist,preview_url) values(oid,stage_value,steps,link)
   on conflict(order_id) do update set stage=excluded.stage,checklist=excluded.checklist,preview_url=excluded.preview_url,
    revision=w.revision+1,updated_at=now() returning * into project;
  if message is not null or (p_data->>'notify')::boolean then
   message:=coalesce(message,'Website project update: '||replace(stage_value,'_',' ')||'.');
  end if;
  if (p_data->>'notify')::boolean then
   email_subject:='Website project update · NetBud order '||netbud.order_reference(oid);
   email_copy:=message||E'\n\nSign in at https://www.netbud.com.au/account/#projects to see your project progress and any shared preview.';
  end if;
 end if;
 if message is not null then insert into netbud.customer_updates(order_id,message) values(oid,message);end if;
 if email_subject is not null then
  select email into strict recipient from netbud.customers where id=order_record.customer_id;
  send_data:=jsonb_build_object('order_id',oid,'subject',email_subject,'body',email_copy,'expected_recipient',recipient);
  perform public.netbud_owner_mail(p_actor,'send',send_data,request_id,encode(sha256(convert_to(send_data::text,'UTF8')),'hex'));
 end if;
 insert into netbud.audit(actor,action,order_id,metadata) values(p_actor,p_action,oid,jsonb_build_object('revision',project.revision));
 result:=jsonb_build_object('recorded',true,'revision',project.revision,'queued',email_subject is not null);
 insert into netbud.owner_work_requests values(request_id,oid,p_action,request_hash,result);
 return result;
end
$function$;

create function public.netbud_customer_project(p_user uuid,p_session uuid,p_hash text,p_email text,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $function$
declare cid uuid; project_id uuid; request_id uuid; content text; entry netbud.project_feedback;
begin
 perform public.netbud_customer_auth('session',p_user,p_session,p_hash,p_email);
 select contact_id into cid from netbud.customer_accounts where user_id=p_user and verified_email=p_email;
 if p_action='list' then
  return (select coalesce(jsonb_agg(row_to_json(z) order by updated_at desc),'[]') from (
   select w.order_id,w.stage,w.preview_url,w.updated_at,
    (select coalesce(jsonb_agg(to_jsonb(f) order by f.created_at desc),'[]') from (
      select feedback,created_at from netbud.project_feedback where order_id=w.order_id and customer_id=cid order by created_at desc limit 10) f) as feedback
   from netbud.website_projects w join netbud.orders o on o.id=w.order_id
   where o.customer_id=cid and not o.test_only and o.status<>'cancelled' order by w.updated_at desc limit 50
  ) z);
 end if;
 if p_action is distinct from 'feedback' then raise exception 'invalid_input';end if;
 project_id:=(p_data->>'id')::uuid;request_id:=(p_data->>'request_id')::uuid;content:=btrim(p_data->>'message');
 if request_id is null or coalesce(length(content),0) not between 1 and 2000 then raise exception 'invalid_input';end if;
 if not exists(select 1 from netbud.website_projects w join netbud.orders o on o.id=w.order_id
   where w.order_id=project_id and o.customer_id=cid and not o.test_only and o.status in ('received','accepted'))
  then raise exception 'access_denied';end if;
 if not public.netbud_rate('project-feedback:'||p_user::text,20,3600) then raise exception 'rate_limited';end if;
 insert into netbud.project_feedback(id,order_id,customer_id,feedback)
  values(request_id,project_id,cid,content) on conflict(id) do nothing returning * into entry;
 if not found then
  select * into strict entry from netbud.project_feedback where id=request_id;
  if entry.order_id<>project_id or entry.customer_id<>cid or entry.feedback<>content then raise exception 'idempotency_conflict';end if;
  return jsonb_build_object('recorded',true,'replayed',true);
 end if;
 insert into netbud.audit(action,order_id,metadata) values('customer_project_feedback_received',project_id,jsonb_build_object('feedback_id',entry.id));
 return jsonb_build_object('recorded',true,'replayed',false);
end
$function$;
revoke all on function public.netbud_owner_work(uuid,text,jsonb),
 public.netbud_customer_project(uuid,uuid,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.netbud_owner_work(uuid,text,jsonb),
 public.netbud_customer_project(uuid,uuid,text,text,text,jsonb) to service_role;
commit;
