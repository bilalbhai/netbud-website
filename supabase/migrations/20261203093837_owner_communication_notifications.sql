begin;
create function netbud.owner_communication_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare oid uuid;kind text;dedupe text;
begin
 if tg_table_name='quote_acceptances' then
  select q.order_id into oid from netbud.quote_versions v join netbud.quotes q on q.id=v.quote_id where v.id=new.quote_version_id;
  kind:='owner_quote_accepted';dedupe:='owner-quote-accepted:'||new.quote_version_id;
 else
  if new.requirements='{}'::jsonb or (tg_op='UPDATE' and new.requirements is not distinct from old.requirements) then return new;end if;
  oid:=new.order_id;kind:='owner_requirements_received';dedupe:='owner-preview-requirements:'||oid||':'||md5(new.requirements::text);
 end if;
 insert into netbud.outbox(dedupe_key,message_type,recipient,order_id) values(dedupe,kind,'sales@netbud.com.au',oid) on conflict(dedupe_key) do nothing;
 return new;
end $$;
revoke all on function netbud.owner_communication_notice() from public,anon,authenticated,service_role;
create trigger owner_quote_accepted_notice after insert on netbud.quote_acceptances for each row execute function netbud.owner_communication_notice();
create trigger owner_preview_requirements_notice after insert or update of requirements on netbud.homepage_previews for each row execute function netbud.owner_communication_notice();
commit;
