begin;
set local lock_timeout = '3s';

create sequence netbud.financial_document_number;
create table netbud.financial_document_sources (
 invoice_id uuid primary key references netbud.invoices(id),
 order_id uuid not null references netbud.orders(id),
 kind text not null check(kind in ('quotation','invoice','deposit_invoice','balance_invoice','receipt','credit_note','statement')),
 source_key text not null,
 unique(order_id,kind,source_key)
);
alter table netbud.financial_document_sources enable row level security;
revoke all on netbud.financial_document_sources,netbud.financial_document_number from public,anon,authenticated,service_role;
create trigger immutable_record before update or delete on netbud.financial_document_sources
 for each row execute function netbud.immutable();

create function public.netbud_owner_document(p_actor uuid,p_action text,p_order uuid,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $document$
declare
 target netbud.orders; customer netbud.customers; payment netbud.payments; proposal netbud.quote_proposals;
 kind_name text; kind_prefix text; source text; document_number text; document_id uuid;
 items jsonb; projection jsonb; payload jsonb; issued_at timestamptz:=statement_timestamp();
 total bigint; net_paid bigint; list_total bigint; freight bigint; discount bigint; deposit_due bigint;
 amount_due bigint; payment_date timestamptz; expiry timestamptz;
begin
 if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied'; end if;
 if p_action='list' then
  return (select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'kind',s.kind,'reference',i.number,'issued_at',i.issued_at,'total_cents',i.total_cents)
    order by i.issued_at desc,i.id),'[]') from netbud.financial_document_sources s join netbud.invoices i on i.id=s.invoice_id
    where s.order_id=p_order);
 end if;
 if p_action in ('get','share') then
  select i.snapshot into payload from netbud.financial_document_sources s join netbud.invoices i on i.id=s.invoice_id
   where s.order_id=p_order and i.id=(p_data->>'id')::uuid;
  if not found then raise exception 'not_found'; end if;
  if p_action='share' then
   select c.email into source from netbud.orders o join netbud.customers c on c.id=o.customer_id where o.id=p_order and not o.test_only;
   if source is distinct from (payload->'customer'->>'email') then raise exception 'invalid_transition'; end if;
   projection:=jsonb_build_object('order_id',p_order,'expected_recipient',source,
    'subject','Your NetBud document '||(payload->>'reference'),
    'body','Sign in with the email address used for this order to view and download your NetBud document: https://www.netbud.com.au/account/#document='||(p_data->>'id'));
   return public.netbud_owner_mail(p_actor,'send',projection,(p_data->>'id')::uuid,encode(sha256(convert_to(projection::text,'UTF8')),'hex'));
  end if;
  return payload;
 end if;
 if p_action is distinct from 'issue' then raise exception 'invalid_input'; end if;
 kind_name:=p_data->>'kind';
 kind_prefix:=case kind_name when 'quotation' then 'Q' when 'invoice' then 'I' when 'deposit_invoice' then 'DI'
   when 'balance_invoice' then 'BI' when 'receipt' then 'R' when 'credit_note' then 'CN' when 'statement' then 'S' end;
 if kind_prefix is null then raise exception 'invalid_input'; end if;

 select * into target from netbud.orders where id=p_order and not test_only for update;
 if not found then raise exception 'not_found'; end if;
 select * into strict customer from netbud.customers where id=target.customer_id;
 projection:=netbud.payment_summary(p_order);
 select effective_total,received,shipping_cents into strict total,net_paid,freight from netbud.admin_orders where id=p_order;
 if total<0 or net_paid<0 then raise exception 'invalid_transition'; end if;

 if kind_name='quotation' then
  select * into proposal from netbud.quote_proposals where id=(p_data->>'source')::uuid and order_id=p_order;
  if not found or proposal.status not in ('sent','accepted') or target.status='cancelled' then raise exception 'invalid_transition'; end if;
  if proposal.status='sent' and proposal.expires_at<=now() then raise exception 'invalid_transition'; end if;
  source:=proposal.id::text; expiry:=proposal.expires_at;
  select jsonb_agg(jsonb_build_object('name',item.snapshot->>'name','quantity',item.quantity,
    'unit_cents',(line->>'unit_cents')::int,'amount_cents',v.total_cents) order by ordinality),
   sum(v.total_cents),sum((line->>'unit_cents')::bigint*item.quantity),sum(v.deposit_cents)
  into items,total,list_total,deposit_due
  from jsonb_array_elements(proposal.contents->'items') with ordinality l(line,ordinality)
  join netbud.order_items item on item.id=(line->>'id')::uuid
  join netbud.quote_proposal_versions map on map.proposal_id=proposal.id and map.item_id=item.id
  join netbud.quote_versions v on v.id=map.quote_version_id;
  net_paid:=0;discount:=list_total-total;freight:=0;
 elsif kind_name in ('receipt','credit_note') then
  select * into payment from netbud.payments where id=(p_data->>'source')::uuid and order_id=p_order
   and status='confirmed' and (kind='refund')=(kind_name='credit_note');
  if not found then raise exception 'invalid_transition'; end if;
  source:=payment.id::text; total:=payment.amount_cents; list_total:=total; net_paid:=null; freight:=0;
  payment_date:=payment.recorded_at;
  items:=jsonb_build_array(jsonb_build_object('name',case when kind_name='receipt' then 'Verified payment received' else 'Verified refund' end,
   'description',case when payment.provider_reference like 'stripe-live:%' or payment.provider_reference like 'stripe-live-refund:%'
    then 'Card payment' else 'Manually recorded after verification' end,'amount_cents',total));
 else
  if target.status not in ('accepted','completed') or exists(select 1 from netbud.order_items
    where order_id=p_order and quote_status not in ('not_required','accepted')) then raise exception 'invalid_transition'; end if;
  amount_due:=greatest(0,total-net_paid);
  source:='order';
  if kind_name='statement' then
   select encode(sha256(convert_to(coalesce(string_agg(id::text,',' order by id),''),'UTF8')),'hex') into source
    from netbud.payments where order_id=p_order and status='confirmed';
   select coalesce(jsonb_agg(jsonb_build_object('name',case when kind='refund' then 'Refund' else 'Verified payment' end,
     'description',to_char(recorded_at at time zone 'Australia/Sydney','DD Mon YYYY'),
     'amount_cents',case when kind='refund' then -amount_cents else amount_cents end) order by recorded_at,id),'[]') into items
     from netbud.payments where order_id=p_order and status='confirmed';
  elsif kind_name='deposit_invoice' then
   select coalesce(sum(greatest(0,v.deposit_cents-coalesce((select sum(a.amount_cents) from netbud.payment_allocations a
    join netbud.payments p on p.id=a.payment_id where a.item_id=w.item_id and p.status='confirmed' and p.kind<>'refund'),0))),0)
   into deposit_due from netbud.quote_workflow w join netbud.order_items i on i.id=w.item_id
    join netbud.quote_versions v on v.id=w.version_id join netbud.quote_acceptances a on a.quote_version_id=v.id
   where i.order_id=p_order and v.version=(select max(latest.version) from netbud.quote_versions latest where latest.quote_id=v.quote_id);
   amount_due:=least(amount_due,deposit_due);
  end if;
  if kind_name in ('deposit_invoice','balance_invoice') then
   if projection->>'state'='payment_review' or amount_due<1 or exists(select 1 from netbud.payments
    where order_id=p_order and kind='refund' and status='confirmed') then raise exception 'invalid_transition'; end if;
   items:=jsonb_build_array(jsonb_build_object('name',case when kind_name='deposit_invoice' then 'Deposit due' else 'Outstanding balance' end,'amount_cents',amount_due));
   list_total:=amount_due;freight:=0;
  elsif kind_name='invoice' then
   select coalesce(jsonb_agg(jsonb_build_object('name',i.snapshot->>'name','quantity',i.quantity,'amount_cents',netbud.item_due(i.id)) order by i.id),'[]'),
    coalesce(sum(netbud.item_due(i.id)),0) into items,list_total from netbud.order_items i where i.order_id=p_order;
   discount:=greatest(0,list_total+freight-total);
  end if;
 end if;

 select i.snapshot into payload from netbud.financial_document_sources s join netbud.invoices i on i.id=s.invoice_id
  where s.order_id=p_order and s.kind=kind_name and s.source_key=source;
 if found then return payload;end if;

 if total is null or items is null or not(total between 0 and 2147483647) then raise exception 'invalid_transition';end if;
 if kind_name='quotation' then amount_due:=coalesce(nullif(deposit_due,0),total); end if;
 document_id:=gen_random_uuid();
 document_number:='NB-'||kind_prefix||'-'||nextval('netbud.financial_document_number');
 payload:=jsonb_strip_nulls(jsonb_build_object('template_version',1,'kind',kind_name,'reference',document_number,
  'order_reference',netbud.order_reference(target.id),'issued_at',issued_at,'expires_at',expiry,
  'payment_recorded_at',payment_date,'customer',jsonb_build_object('name',customer.name,'email',customer.email,'business',customer.business),
  'seller',jsonb_build_object('name','NetBud','email',(select contact_email from netbud.business_settings where singleton)),
  'items',items,'subtotal_cents',list_total,'discount_cents',discount,'shipping_cents',freight,
  'total_cents',case when kind_name in ('deposit_invoice','balance_invoice') then amount_due else total end,
  'confirmed_cents',case when kind_name in ('deposit_invoice','balance_invoice') then null else net_paid end,
  'payable_cents',amount_due,
  'payment_url',case when kind_name in ('quotation','invoice','deposit_invoice','balance_invoice') and amount_due>=50 then '/account/#document='||document_id end,
  'payment_methods',case when kind_name in ('quotation','invoice','deposit_invoice','balance_invoice') and amount_due>=50
   and exists(select 1 from netbud.stripe_live_policy where enabled) then '["card"]'::jsonb end,
  'balance_cents',case when amount_due is not null then greatest(0,total-coalesce(net_paid,0)-amount_due) end,
  'project_total_cents',case when kind_name in ('deposit_invoice','balance_invoice') then total end,
  'later_balance_cents',case when kind_name in ('deposit_invoice','balance_invoice') then greatest(0,total-coalesce(net_paid,0)-amount_due) end,
  'scope',proposal.contents->>'scope','terms',proposal.contents->>'terms'));
 insert into netbud.invoices(id,order_id,number,snapshot,total_cents,gst_cents,issued_at)
  values(document_id,p_order,document_number,payload,(payload->>'total_cents')::int,0,issued_at);
 insert into netbud.financial_document_sources values(document_id,p_order,kind_name,source);
 insert into netbud.audit(actor,action,order_id,metadata) values(p_actor,'financial_document_issued',p_order,
  jsonb_build_object('document_id',document_id,'kind',kind_name,'reference',document_number));
 return payload;
end $document$;

revoke all on function public.netbud_owner_document(uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.netbud_owner_document(uuid,text,uuid,jsonb) to service_role;

create function public.netbud_customer_document(p_user uuid,p_session uuid,p_hash text,p_email text,p_action text,p_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $customer_document$
declare
 customer uuid; result jsonb; source netbud.financial_document_sources; order_status text;
 proposal_status text; expires_at timestamptz; totals jsonb;
begin
 perform public.netbud_customer_auth('session',p_user,p_session,p_hash,p_email);
 select contact_id into customer from netbud.customer_accounts where user_id=p_user and verified_email=p_email;
 if p_action='list' then
  return (select coalesce(jsonb_agg(entry order by issued_at desc,invoice_id),'[]') from (
   select i.id invoice_id,i.issued_at,jsonb_build_object('id',i.id,'kind',s.kind,'reference',i.number,
    'order_reference',i.snapshot->>'order_reference','issued_at',i.issued_at,'total_cents',i.total_cents) entry
   from netbud.financial_document_sources s join netbud.invoices i on i.id=s.invoice_id join netbud.orders o on o.id=s.order_id
   where o.customer_id=customer and not o.test_only and i.snapshot->'customer'->>'email'=p_email
   order by i.issued_at desc,i.id limit 100) records);
 end if;
 if p_action not in ('describe','download') then raise exception 'invalid_input'; end if;
 select s.*,i.snapshot,o.status into source.invoice_id,source.order_id,source.kind,source.source_key,result,order_status
  from netbud.financial_document_sources s join netbud.invoices i on i.id=s.invoice_id join netbud.orders o on o.id=s.order_id
  where s.invoice_id=p_id and o.customer_id=customer and not o.test_only and i.snapshot->'customer'->>'email'=p_email;
 if not found then raise exception 'not_found'; end if;
 if p_action='download' then return result; end if;
 if source.kind='quotation' then
  select p.status,p.expires_at into proposal_status,expires_at from netbud.quote_proposals p where p.id=source.source_key::uuid;
  if proposal_status='sent' and expires_at<=now() then proposal_status:='expired'; end if;
 end if;
 totals:=netbud.payment_summary(source.order_id);
 return jsonb_build_object('id',p_id,'kind',source.kind,'order_id',source.order_id,'reference',result->>'reference',
  'order_reference',result->>'order_reference','total_cents',result->'total_cents','order_total_cents',
  (select effective_total from netbud.admin_orders where id=source.order_id),'confirmed_cents',
  (select received from netbud.admin_orders where id=source.order_id),'outstanding_cents',totals->'outstanding_cents',
  'payable',coalesce(source.kind in ('quotation','invoice','deposit_invoice','balance_invoice') and order_status not in ('cancelled','completed')
    and (source.kind<>'quotation' or proposal_status in ('accepted','sent')) and totals->>'state'<>'payment_review'
    and ((totals->>'outstanding_cents')::bigint>0 or proposal_status='sent'),false),
  'quotation_status',proposal_status);
end $customer_document$;
revoke all on function public.netbud_customer_document(uuid,uuid,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.netbud_customer_document(uuid,uuid,text,text,text,uuid) to service_role;
commit;
