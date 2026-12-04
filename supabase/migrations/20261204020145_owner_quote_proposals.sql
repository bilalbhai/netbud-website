begin;

create table netbud.quote_proposals (
 id uuid primary key,
 order_id uuid not null references netbud.orders(id),
 replaces uuid references netbud.quote_proposals(id),
 version integer not null,
 revision integer not null default 1,
 status text not null default 'draft' check(status in ('draft','sent','accepted','rejected','superseded','discarded')),
 contents jsonb not null,
 created_at timestamptz not null default now(),
 expires_at timestamptz,
 decided_at timestamptz,
 unique(order_id,version)
);
create unique index one_sent_quote_proposal on netbud.quote_proposals(order_id) where status='sent';
create table netbud.quote_proposal_versions (
 proposal_id uuid not null references netbud.quote_proposals(id),
 quote_version_id uuid not null unique references netbud.quote_versions(id),
 item_id uuid not null references netbud.order_items(id),
 primary key(proposal_id,item_id)
);
alter table netbud.quote_proposals enable row level security;
alter table netbud.quote_proposal_versions enable row level security;
revoke all on netbud.quote_proposals,netbud.quote_proposal_versions from public,anon,authenticated,service_role;

alter function public.netbud_admin_write(uuid,text,jsonb,uuid,text) rename to netbud_admin_write_before_proposals;
revoke all on function public.netbud_admin_write_before_proposals(uuid,text,jsonb,uuid,text) from public,anon,authenticated,service_role;
create function public.netbud_admin_write(p_actor uuid,p_action text,p_data jsonb,p_key uuid,p_hash text)
returns jsonb language plpgsql security definer set search_path='' as $function$
begin
 perform public.netbud_staff(p_actor);
 if p_action in ('quote_draft','quote_prepare','quote_accept') then
  perform 1 from netbud.orders where id=(p_data->>'order_id')::uuid for update;
  if exists(select 1 from netbud.quote_proposal_versions pv join netbud.quote_proposals p on p.id=pv.proposal_id
    where (p_action='quote_draft' and pv.item_id=(p_data->>'item_id')::uuid and p.status in ('sent','accepted'))
       or (p_action<>'quote_draft' and pv.quote_version_id=(p_data->>'version_id')::uuid))
   then raise exception 'quote_proposal_required';end if;
 end if;
 return public.netbud_admin_write_before_proposals(p_actor,p_action,p_data,p_key,p_hash);
end
$function$;

create function public.netbud_owner_proposal(p_actor uuid,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare
 order_data netbud.orders; item_data netbud.order_items;
 proposal netbud.quote_proposals; predecessor netbud.quote_proposals; id_value uuid; current_order uuid;
 payload jsonb; line jsonb; items jsonb; owner_data jsonb; version_data jsonb; mail jsonb;
 scope_text text; terms_text text; recipient text; expiry timestamptz; created_version uuid;
 item_uuid uuid; saved_ids uuid[]:='{}'; line_total integer; subtotal integer; discount_amount integer;
 validity integer;
begin
 if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied';end if;
 current_order:=(p_data->>'order_id')::uuid;
 if p_action='list' then
  return (select coalesce(jsonb_agg(to_jsonb(p)||jsonb_build_object('published_total_cents',(
   select sum(v.total_cents) from netbud.quote_proposal_versions pv join netbud.quote_versions v on v.id=pv.quote_version_id where pv.proposal_id=p.id)) order by version desc),'[]')
   from netbud.quote_proposals p where p.order_id=current_order and p.status<>'discarded');
 end if;
 if p_action is null or p_action not in ('save','publish','discard') then raise exception 'invalid_input';end if;
 select * into order_data from netbud.orders where id=current_order and not test_only for update;
 if not found then raise exception 'not_found';end if;
 if order_data.status not in ('received','accepted') then raise exception 'invalid_transition';end if;
 id_value:=(p_data->>'id')::uuid;
 if id_value is null then raise exception 'invalid_input';end if;
 select * into proposal from netbud.quote_proposals where id=id_value and order_id=current_order for update;
 if exists(select 1 from netbud.quote_proposals where id=id_value and order_id<>current_order) then raise exception 'invalid_input';end if;
 if p_action='publish' and proposal.status='sent' then return to_jsonb(proposal);end if;
 if proposal.id is not null and (proposal.status<>'draft' or proposal.revision is distinct from (p_data->>'revision')::int)
  then raise exception 'idempotency_conflict';end if;
 if p_action<>'save' and proposal.id is null then raise exception 'not_found';end if;
 if p_action='discard' then
  update netbud.quote_proposals set status='discarded' where id=proposal.id returning * into proposal;
  return to_jsonb(proposal);
 end if;
 select * into predecessor from netbud.quote_proposals
  where id=coalesce(proposal.replaces,(p_data->>'replaces')::uuid) and order_id=current_order;
 if coalesce(proposal.replaces,(p_data->>'replaces')::uuid) is not null
   and (predecessor.id is null or predecessor.status not in ('sent','rejected')) then raise exception 'invalid_transition';end if;
 payload:=case when p_action='save' then p_data->'contents' else proposal.contents end;
 scope_text:=btrim(payload->>'scope');terms_text:=btrim(payload->>'terms');validity:=(payload->>'validity_days')::int;
 items:=payload->'items';
 if coalesce(length(scope_text),0) not between 1 and 2500 or coalesce(length(terms_text),0) not between 1 and 2500
   or validity is null or validity not between 1 and 90
   or jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items) not between 1 and 20 then raise exception 'invalid_input';end if;
 for line in select * from jsonb_array_elements(items) loop
  item_uuid:=(line->>'id')::uuid;
  select * into item_data from netbud.order_items where id=item_uuid and order_id=current_order for update;
  subtotal:=(line->>'unit_cents')::int;discount_amount:=(line->>'discount_cents')::int;
  if not found or item_uuid=any(saved_ids) or item_data.quote_status not in ('awaiting_quote','sent')
    or subtotal is null or subtotal not between 0 and 1000000 or discount_amount is null
    or discount_amount not between 0 and subtotal*item_data.quantity then raise exception 'invalid_input';end if;
  if exists(select 1 from netbud.quote_proposal_versions pvi join netbud.quote_proposals active on active.id=pvi.proposal_id
    where pvi.item_id=item_uuid and active.status in ('sent','accepted') and active.id is distinct from predecessor.id) then raise exception 'invalid_transition';end if;
  saved_ids:=array_append(saved_ids,item_uuid);
 end loop;
 if p_action='save' then
  if proposal.id is null then
   if (p_data->>'revision')::int is distinct from 0 then raise exception 'idempotency_conflict';end if;
   insert into netbud.quote_proposals(id,order_id,replaces,version,contents)
    values(id_value,current_order,predecessor.id,1+coalesce((select max(v.version) from netbud.quote_proposals v where v.order_id=current_order),0),payload)
    returning * into proposal;
  else
   update netbud.quote_proposals set contents=payload,revision=revision+1 where id=proposal.id returning * into proposal;
  end if;
  return to_jsonb(proposal);
 end if;

 if exists(select 1 from netbud.quote_proposals where order_id=current_order and status='sent' and id is distinct from predecessor.id)
   then raise exception 'invalid_transition';end if;
 expiry:=now()+make_interval(days=>validity);
 if predecessor.status='sent' then update netbud.quote_proposals set status='superseded' where id=predecessor.id;end if;
 update netbud.order_items set quote_status='awaiting_quote' where id in
   (select item_id from netbud.quote_proposal_versions where proposal_id=predecessor.id)
   and not(id=any(saved_ids)) and quote_status='sent';

 for line in select * from jsonb_array_elements(items) loop
  item_uuid:=(line->>'id')::uuid;
  select * into strict item_data from netbud.order_items where id=item_uuid;
  line_total:=(line->>'unit_cents')::int*item_data.quantity-(line->>'discount_cents')::int;
  owner_data:=jsonb_build_object('order_id',current_order,'item_id',item_uuid,'amount_cents',line_total,
    'deposit_cents',0,'scope',scope_text,'validity_days',validity,'milestones','[]'::jsonb);
  version_data:=public.netbud_admin_write_before_proposals(p_actor,'quote_draft',owner_data,
   gen_random_uuid(),encode(sha256(convert_to(owner_data::text,'UTF8')),'hex'));
  created_version:=(version_data->>'version_id')::uuid;
  insert into netbud.quote_proposal_versions(proposal_id,quote_version_id,item_id) values(proposal.id,created_version,item_uuid);
  update netbud.quote_workflow set stage='prepared' where version_id=created_version;
  update netbud.order_items set quote_status='sent' where id=item_uuid;
 end loop;

 select email into strict recipient from netbud.customers where id=order_data.customer_id;
 mail:=jsonb_build_object('order_id',current_order,'expected_recipient',recipient,
  'subject','Your NetBud quotation · Order '||netbud.order_reference(current_order),
  'body','Your quotation is ready. Sign in at https://www.netbud.com.au/account/ to review the items, pricing and terms for order '||
    netbud.order_reference(current_order)||'. You can accept or decline the quotation from your account.');
 perform public.netbud_owner_mail(p_actor,'send',mail,proposal.id,encode(sha256(convert_to(mail::text,'UTF8')),'hex'));
 update netbud.quote_proposals set status='sent',expires_at=expiry where id=proposal.id returning * into proposal;
 insert into netbud.audit(actor,action,order_id,metadata) values(p_actor,'quote_proposal_sent',current_order,jsonb_build_object('proposal',proposal.id));
 return to_jsonb(proposal);
end
$function$;

alter function public.netbud_customer_auth(text,uuid,uuid,text,text,uuid,integer) rename to netbud_customer_auth_before_proposals;
revoke all on function public.netbud_customer_auth_before_proposals(text,uuid,uuid,text,text,uuid,integer) from public,anon,authenticated,service_role;
create function public.netbud_customer_auth(p_action text,p_user uuid default null,p_session uuid default null,
 p_hash text default null,p_email text default null,p_order uuid default null,p_page integer default 0)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare
 proposal netbud.quote_proposals; member record; result jsonb; output jsonb:='[]'; item jsonb; packs jsonb;
 target_order uuid; contact_id uuid; state_text text;
begin
 if p_action in ('accept_quote','reject_quote') then
  perform public.netbud_customer_auth_before_proposals('session',p_user,p_session,p_hash,p_email,null,0);
  select a.contact_id into contact_id from netbud.customer_accounts a where a.user_id=p_user and a.verified_email=p_email;
  select p.order_id into target_order from netbud.quote_proposals p join netbud.orders o on o.id=p.order_id
   where p.id=p_order and o.customer_id=contact_id and not o.test_only for update of o;
  if target_order is not null then
   select * into strict proposal from netbud.quote_proposals where id=p_order for update;
   state_text:=case when p_action='accept_quote' then 'accepted' else 'rejected' end;
   if proposal.status=state_text then return jsonb_build_object('accepted',state_text='accepted','status',state_text);end if;
   if proposal.status<>'sent' or proposal.expires_at<=now() or not exists
      (select 1 from netbud.orders where id=target_order and status in ('received','accepted')) then raise exception 'invalid_transition';end if;
   for member in select * from netbud.quote_proposal_versions where proposal_id=proposal.id order by item_id loop
    if state_text='accepted' then
     perform public.netbud_customer_auth_before_proposals('accept_quote',p_user,p_session,p_hash,p_email,member.quote_version_id,0);
    else
     update netbud.order_items set quote_status='awaiting_quote' where id=member.item_id and quote_status='sent';
    end if;
   end loop;
   update netbud.quote_proposals set status=state_text,decided_at=now() where id=proposal.id;
   insert into netbud.audit(action,order_id,metadata) values('quote_proposal_'||state_text,target_order,jsonb_build_object('proposal',proposal.id));
   return jsonb_build_object('accepted',state_text='accepted','status',state_text);
  end if;
  if p_action='reject_quote' or exists(select 1 from netbud.quote_proposal_versions where quote_version_id=p_order)
    then raise exception 'access_denied';end if;
  perform 1 from netbud.orders o where o.customer_id=contact_id and o.id=(select q.order_id
   from netbud.quote_versions v join netbud.quotes q on q.id=v.quote_id where v.id=p_order) for update;
 end if;
 result:=public.netbud_customer_auth_before_proposals(p_action,p_user,p_session,p_hash,p_email,p_order,p_page);
 if p_action<>'orders' then return result;end if;
 for item in select * from jsonb_array_elements(result->'orders') loop
  select coalesce(jsonb_agg(q.data order by q.version),'[]') into packs
   from (
    select p.version,jsonb_build_object('id',p.id,'version',p.version,'scope',p.contents->>'scope','terms',p.contents->>'terms',
     'total_cents',sum(v.total_cents),'expires_at',p.expires_at,'accepted',p.status='accepted','status',p.status,'proposal',true,
     'items',jsonb_agg(jsonb_build_object('name',i.snapshot->>'name','quantity',i.quantity,'amount_cents',v.total_cents,
       'credit_cents',greatest(0,((l->>'unit_cents')::int*i.quantity-(l->>'discount_cents')::int)-v.total_cents)) order by i.id)) as data
    from netbud.quote_proposals p join netbud.quote_proposal_versions pv on pv.proposal_id=p.id
    join netbud.quote_versions v on v.id=pv.quote_version_id join netbud.order_items i on i.id=pv.item_id
    join lateral jsonb_array_elements(p.contents->'items') l on (l->>'id')::uuid=i.id
    where p.order_id=(item->>'id')::uuid and p.status in ('sent','accepted','rejected')
    group by p.id
   ) q;
   item:=jsonb_set(item,'{quotes}',coalesce((select jsonb_agg(q) from jsonb_array_elements(coalesce(item->'quotes','[]')) q
      where not exists(select 1 from netbud.quote_proposal_versions where quote_version_id=(q->>'id')::uuid)),'[]')||packs);
   output:=output||jsonb_build_array(item);
 end loop;
 return jsonb_set(result,'{orders}',output);
end
$function$;
revoke all on function public.netbud_admin_write(uuid,text,jsonb,uuid,text),public.netbud_owner_proposal(uuid,text,jsonb),
 public.netbud_customer_auth(text,uuid,uuid,text,text,uuid,integer) from public,anon,authenticated;
grant execute on function public.netbud_admin_write(uuid,text,jsonb,uuid,text),public.netbud_owner_proposal(uuid,text,jsonb),
 public.netbud_customer_auth(text,uuid,uuid,text,text,uuid,integer) to service_role;
commit;
