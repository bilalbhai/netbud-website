begin;

alter table netbud.mail_template_versions drop constraint mail_template_versions_kind_check;
alter table netbud.mail_template_versions add constraint mail_template_versions_kind_check check(kind in (
 'order_received','order_accepted','order_cancelled','order_completed','quote_prepared','request_artwork','tracking_details',
 'pickup_scheduled','delivery_confirmed','website_project_update'));

do $editor$
declare existing text; previous text;
begin
 existing:=pg_get_functiondef('public.netbud_mail_templates(uuid,text,text,jsonb,uuid)'::regprocedure);
 previous:=$list$'order_received','order_accepted','order_cancelled','order_completed','quote_prepared','request_artwork','tracking_details'$list$;
 if strpos(existing,previous)=0 then raise exception 'Unexpected template kind validation; migration stopped';end if;
 execute replace(existing,previous,previous||$list$,'pickup_scheduled','delivery_confirmed','website_project_update'$list$);
end
$editor$;

-- Render into the existing private composer so subsequent edits preserve all
-- saved messages and retry snapshots.
create function netbud.apply_owner_workflow_template(p_kind text,p_mail jsonb,p_reference text) returns jsonb
language plpgsql stable set search_path='' as $function$
declare template netbud.mail_template_versions; subject text; body text;
begin
 select v.* into template from netbud.mail_template_publication p join netbud.mail_template_versions v on v.id=p.version
 where p.kind=p_kind;
 if not found then return p_mail;end if;
 subject:=replace(template.subject,'{{order_number}}',p_reference);
 body:=replace(replace(template.body,'{{order_number}}',p_reference),'{{message}}',p_mail->>'body');
 if length(subject)>140 or length(body)>5000 then return p_mail;end if;
 return p_mail||jsonb_build_object('subject',subject,'body',body);
end
$function$;
revoke all on function netbud.apply_owner_workflow_template(text,jsonb,text) from public,anon,authenticated,service_role;

do $workflows$
declare existing text; fn text; needle text; insertion text;
begin
 for fn,needle,insertion in values
  ('netbud_owner_fulfilment','perform public.netbud_owner_mail(p_actor,''send'',mail,',
    'mail:=netbud.apply_owner_workflow_template(case when kind_text=''pickup_schedule'' then ''pickup_scheduled'' else ''delivery_confirmed'' end,mail,reference_text); '),
  ('netbud_owner_work','perform public.netbud_owner_mail(p_actor,''send'',send_data,',
    'send_data:=netbud.apply_owner_workflow_template(case when p_action=''request_artwork'' then ''request_artwork'' else ''website_project_update'' end,send_data,netbud.order_reference(oid)); '),
  ('netbud_owner_proposal','perform public.netbud_owner_mail(p_actor,''send'',mail,',
    'mail:=netbud.apply_owner_workflow_template(''quote_prepared'',mail,netbud.order_reference(current_order)); ')
 loop
  existing:=pg_get_functiondef(to_regprocedure('public.'||fn||'(uuid,text,jsonb)'));
  if existing is null or strpos(existing,needle)=0 then raise exception 'Unexpected % email composer layout; migration stopped',fn;end if;
  execute replace(existing,needle,insertion||needle);
 end loop;
end
$workflows$;

-- Each multi-item proposal produces one owner acceptance notice.
do $template_notice$
declare existing text; needle text;
begin
 existing:=pg_get_functiondef('netbud.owner_communication_notice()'::regprocedure);
 needle:='dedupe:=''owner-quote-accepted:''||new.quote_version_id;';
 if strpos(existing,needle)=0 then raise exception 'Unexpected quote notice; migration stopped';end if;
 execute replace(existing,needle,$patch$dedupe:='owner-quote-accepted:'||coalesce((
  select proposal_id from netbud.quote_proposal_versions where quote_version_id=new.quote_version_id),new.quote_version_id);$patch$);
end
$template_notice$;
commit;
