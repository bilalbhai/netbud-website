begin;
set local lock_timeout='3s';

create function netbud.quotation_payment_plan(p_order uuid,p_contents jsonb)
returns jsonb language plpgsql set search_path='' as $plan$
declare
 customer uuid; reserved netbud.homepage_credits; candidate record; terms jsonb:=p_contents->'payment'; stage jsonb;
 lines jsonb:='[]'; proposed jsonb; net_total bigint:=0; before_credit bigint; after_credit bigint;
 deposit bigint:=0; milestones bigint:=0; credit integer:=0; planned_credit boolean:=false;
begin
 select customer_id into strict customer from netbud.orders where id=p_order;
 perform pg_advisory_xact_lock(hashtextextended(customer::text,50));
 select * into reserved from netbud.homepage_credits where target_order=p_order;

 for candidate in select i.id,i.product_id,i.quantity,(entry->>'unit_cents')::integer unit_cents,
  (entry->>'discount_cents')::integer discount_cents from jsonb_array_elements(p_contents->'items') with ordinality items(entry,ordinality)
  join netbud.order_items i on i.id=(entry->>'id')::uuid and i.order_id=p_order order by ordinality loop
  before_credit:=candidate.unit_cents*candidate.quantity-candidate.discount_cents;
  credit:=0;
  if before_credit>=5000 and candidate.product_id in (1,11,12,13,14) and not planned_credit
   and (reserved.source_order is null or reserved.target_item=candidate.id) then
   -- The existing quote writer authoritatively applies the credit. This locks
   -- its eligible receipt before calculating the schedule and the caller cross-checks
   -- each resulting immutable quote version before committing.
   perform 1 from netbud.homepage_previews p join netbud.orders source on source.id=p.order_id
    join netbud.stripe_live_attempts a on a.order_id=p.order_id join netbud.stripe_live_receipts r on r.attempt_id=a.id
    where source.customer_id=customer and a.state='paid' and a.amount_cents=5000 and a.refunded_cents=0
     and not exists(select 1 from netbud.stripe_live_disputes d where d.attempt_id=a.id and d.requires_review)
     and not exists(select 1 from netbud.homepage_credits cr where cr.source_order=p.order_id
      and (cr.target_order<>p_order or cr.target_item<>candidate.id))
    order by p.created_at limit 1 for update of a;
   if found then credit:=5000;planned_credit:=true;end if;
  end if;
  after_credit:=before_credit-credit;
  lines:=lines||jsonb_build_array(jsonb_build_object('item_id',candidate.id,'amount_cents',after_credit,'credit_cents',credit));
  net_total:=net_total+after_credit;
 end loop;

 if terms is null then return jsonb_build_object('lines',lines,'deposit_cents',0,'balance_cents',net_total,'stages','[]'::jsonb);end if;
 if jsonb_typeof(terms) is distinct from 'object' or (terms-'mode'-'basis_points'-'fixed_cents'-'due_date'-'stages')<>'{}'::jsonb
  or coalesce(terms->>'mode','') not in ('none','completion','percent','fixed') then raise exception 'invalid_input';end if;
 if terms->>'mode'='percent' then
  if jsonb_typeof(terms->'basis_points') is distinct from 'number' or (terms->>'basis_points')::int not between 0 and 10000
    or terms ? 'fixed_cents' then raise exception 'invalid_input';end if;
  deposit:=(net_total*(terms->>'basis_points')::int+5000)/10000;
 elsif terms->>'mode'='fixed' then
  if jsonb_typeof(terms->'fixed_cents') is distinct from 'number' or terms ? 'basis_points' then raise exception 'invalid_input';end if;
  deposit:=(terms->>'fixed_cents')::bigint;
 elsif terms ? 'basis_points' or terms ? 'fixed_cents' then
  raise exception 'invalid_input';
 end if;
 if deposit not between 0 and net_total or (terms->>'due_date' is not null and
  ((terms->>'due_date') !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' or (terms->>'due_date')::date::text<>terms->>'due_date')) then
  raise exception 'invalid_input';
 end if;
 proposed:=coalesce(terms->'stages','[]'::jsonb);
 if jsonb_typeof(proposed) is distinct from 'array' or jsonb_array_length(proposed)>8 then raise exception 'invalid_input';end if;
 for stage in select value from jsonb_array_elements(proposed) loop
  if jsonb_typeof(stage) is distinct from 'object' or (stage-'label'-'amount_cents'-'due_date')<>'{}'::jsonb
    or length(coalesce(btrim(stage->>'label'),'')) not between 1 and 120
    or jsonb_typeof(stage->'amount_cents') is distinct from 'number' or (stage->>'amount_cents')::int<1
    or not coalesce((stage->>'due_date') ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$',false)
    or (stage->>'due_date')::date::text<>stage->>'due_date' then raise exception 'invalid_input';end if;
  milestones:=milestones+(stage->>'amount_cents')::int;
 end loop;
 if deposit+milestones>net_total then raise exception 'invalid_input';end if;
 return jsonb_strip_nulls(jsonb_build_object('lines',lines,'mode',terms->>'mode','deposit_cents',deposit,
  'balance_cents',net_total-deposit-milestones,'due_date',terms->>'due_date','stages',proposed));
end $plan$;
revoke all on function netbud.quotation_payment_plan(uuid,jsonb) from public,anon,authenticated,service_role;


create or replace function public.netbud_owner_proposal(p_actor uuid,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare
 order_data netbud.orders; item_data netbud.order_items;
 proposal netbud.quote_proposals; predecessor netbud.quote_proposals; id_value uuid; current_order uuid;
 payload jsonb; line jsonb; items jsonb; owner_data jsonb; version_data jsonb; mail jsonb;
 scope_text text; terms_text text; recipient text; expiry timestamptz; created_version uuid;
 item_uuid uuid; saved_ids uuid[]:='{}'; line_total integer; subtotal integer; discount_amount integer;
 validity integer; plan jsonb; planned_line jsonb; deposit_remaining bigint; line_deposit integer;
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
 payload:=(case when p_action='save' then p_data->'contents' else proposal.contents end)-'approved_payment';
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
 if payload ? 'payment' then
  plan:=netbud.quotation_payment_plan(current_order,payload);
  deposit_remaining:=(plan->>'deposit_cents')::bigint;
 end if;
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
  line_deposit:=0;
  if plan is not null then
   select x into strict planned_line from jsonb_array_elements(plan->'lines') x where (x->>'item_id')::uuid=item_uuid;
   line_deposit:=least(deposit_remaining,(planned_line->>'amount_cents')::int);
   deposit_remaining:=deposit_remaining-line_deposit;
  end if;
  owner_data:=jsonb_build_object('order_id',current_order,'item_id',item_uuid,'amount_cents',line_total,
    'deposit_cents',line_deposit+coalesce((planned_line->>'credit_cents')::int,0),'scope',scope_text,'validity_days',validity,'milestones','[]'::jsonb);
  version_data:=public.netbud_admin_write_before_proposals(p_actor,'quote_draft',owner_data,
   gen_random_uuid(),encode(sha256(convert_to(owner_data::text,'UTF8')),'hex'));
  created_version:=(version_data->>'version_id')::uuid;
  if plan is not null and not exists(select 1 from netbud.quote_versions
     where id=created_version and total_cents=(planned_line->>'amount_cents')::int and deposit_cents=line_deposit)
   then raise exception 'price_changed';end if;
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
 update netbud.quote_proposals set status='sent',expires_at=expiry,
  contents=case when plan is null then contents else contents||jsonb_build_object('approved_payment',plan-'lines') end where id=proposal.id returning * into proposal;
 insert into netbud.audit(actor,action,order_id,metadata) values(p_actor,'quote_proposal_sent',current_order,jsonb_build_object('proposal',proposal.id));
 return to_jsonb(proposal);
end
$function$;

create or replace function public.netbud_customer_auth_before_deposit_options(p_action text,p_user uuid default null,p_session uuid default null,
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
     'total_cents',sum(v.total_cents),'payment_schedule',p.contents->'approved_payment','expires_at',p.expires_at,'accepted',p.status='accepted','status',p.status,'proposal',true,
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

do $document_schedule$
declare original text; updated text;
begin
 original:=pg_get_functiondef('public.netbud_owner_document(uuid,text,uuid,jsonb)'::regprocedure);
 updated:=replace(original,$before$'scope',proposal.contents->>'scope','terms',proposal.contents->>'terms'$before$,
  $after$'payment_schedule',proposal.contents->'approved_payment','scope',proposal.contents->>'scope','terms',proposal.contents->>'terms'$after$);
 if original=updated then raise exception 'financial_document_schedule_mismatch';end if;
 updated:=replace(updated,$before$if kind_name='quotation' then amount_due:=coalesce(nullif(deposit_due,0),total); end if;$before$,
  $after$if kind_name='quotation' then amount_due:=case when proposal.contents->'approved_payment'->>'mode'='completion'
   then 0 else coalesce(nullif(deposit_due,0),total) end; end if;$after$);
 execute updated;
end $document_schedule$;
commit;
