begin;
set local lock_timeout='3s';

alter function public.netbud_launch_context(uuid,uuid) rename to netbud_launch_context_before_documents;
revoke all on function public.netbud_launch_context_before_documents(uuid,uuid) from public,anon,authenticated,service_role;

create function public.netbud_launch_context(p_id uuid,p_lease uuid) returns jsonb
language plpgsql security definer set search_path='' as $attachments$
declare context jsonb; data record;
begin
 context:=public.netbud_launch_context_before_documents(p_id,p_lease);
 if context is null then return null;end if;
 select i.snapshot,m.recipient,c.email into data
 from netbud.outbox m join netbud.owner_mail authored on authored.id=m.id
 join netbud.financial_document_sources s on s.invoice_id=authored.request_key and s.order_id=m.order_id
 join netbud.invoices i on i.id=s.invoice_id
 join netbud.orders o on o.id=s.order_id and not o.test_only join netbud.customers c on c.id=o.customer_id
 where m.id=p_id and m.message_type='personal_order_email' and m.status='sending' and m.launch_managed
  and m.lease_token=p_lease and m.lease_until>now() and authored.subject='Your NetBud document '||i.number
  and split_part(authored.body,E'\n\n',1)='Sign in with the email address used for this order to view and download your NetBud document: https://www.netbud.com.au/account/#document='||i.id;
 if not found then return context;end if;
 if data.recipient is distinct from data.email or data.recipient is distinct from (data.snapshot->'customer'->>'email') then return null;end if;
 return context||jsonb_build_object('financial_document',data.snapshot);
end $attachments$;
revoke all on function public.netbud_launch_context(uuid,uuid) from public,anon,authenticated;
grant execute on function public.netbud_launch_context(uuid,uuid) to service_role;
commit;
