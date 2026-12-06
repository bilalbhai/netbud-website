begin;
set local lock_timeout='3s';

create function netbud.add_quotation_email_footer() returns trigger
language plpgsql set search_path='' as $footer$
declare
 footer constant text := E'\n\nKind regards,\nNetBud\n0425 714 451 | sales@netbud.com.au\nhttps://www.netbud.com.au';
begin
 -- Quote notices use the proposal ID as their request key, while sent quote
 -- documents use the issued document ID. Match the order as well as the key.
 if exists (
  select 1 from netbud.outbox m
  where m.id=new.id and m.message_type='personal_order_email' and (
   exists (select 1 from netbud.quote_proposals p
    where p.id=new.request_key and p.order_id=m.order_id
     and new.subject='Your NetBud quotation · Order '||netbud.order_reference(m.order_id))
   or exists (select 1 from netbud.financial_document_sources s join netbud.invoices i on i.id=s.invoice_id
    where s.invoice_id=new.request_key and s.order_id=m.order_id and s.kind='quotation'
     and new.subject='Your NetBud document '||i.number)
  )
 ) then
  new.body:=new.body||footer;
 end if;
 return new;
end $footer$;

revoke all on function netbud.add_quotation_email_footer() from public,anon,authenticated,service_role;
create trigger add_quotation_email_footer before insert on netbud.owner_mail
for each row execute function netbud.add_quotation_email_footer();

commit;
