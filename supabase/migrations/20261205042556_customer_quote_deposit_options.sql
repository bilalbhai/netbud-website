begin;
set local lock_timeout='3s';

alter function public.netbud_customer_auth(text,uuid,uuid,text,text,uuid,integer) rename to netbud_customer_auth_before_deposit_options;
revoke all on function public.netbud_customer_auth_before_deposit_options(text,uuid,uuid,text,text,uuid,integer) from public,anon,authenticated,service_role;

create function public.netbud_customer_auth(p_action text,p_user uuid default null,p_session uuid default null,
 p_hash text default null,p_email text default null,p_order uuid default null,p_page integer default 0)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare result jsonb; visible_order jsonb; orders jsonb:='[]'; options jsonb;
begin
 result:=public.netbud_customer_auth_before_deposit_options(p_action,p_user,p_session,p_hash,p_email,p_order,p_page);
 if p_action<>'orders' or not exists(select 1 from netbud.stripe_live_policy where enabled) then return result;end if;
 for visible_order in select value from jsonb_array_elements(result->'orders') loop
  if visible_order->>'status'='accepted' and visible_order->'payment_summary'->>'state'<>'quote_pending' then
   select coalesce(jsonb_agg(jsonb_build_object('item_id',d.item_id,'name',d.name,'amount_cents',d.due) order by d.item_id),'[]')
   into options
   from (
    select i.id as item_id,i.snapshot->>'name' as name,least(
     (visible_order->'payment_summary'->>'outstanding_cents')::bigint,
     v.deposit_cents-coalesce((select sum(pa.amount_cents) from netbud.payment_allocations pa join netbud.payments p on p.id=pa.payment_id
       where pa.item_id=i.id and p.kind<>'refund' and p.status='confirmed'),0)) as due
    from netbud.order_items i
    join lateral (select v.deposit_cents from netbud.quote_versions v join netbud.quote_workflow w on w.version_id=v.id
      join netbud.quote_acceptances a on a.quote_version_id=v.id where w.item_id=i.id order by v.version desc limit 1) v on true
    where i.order_id=(visible_order->>'id')::uuid and i.quote_status='accepted'
     and not exists(select 1 from netbud.payments p where p.order_id=i.order_id and p.kind='refund' and p.status='confirmed')
     and not exists(select 1 from netbud.stripe_live_disputes d join netbud.stripe_live_attempts x on x.id=d.attempt_id
       where x.order_id=i.order_id and d.requires_review)
     and not exists(select 1 from netbud.homepage_credits c where c.target_order=i.order_id and
       (not exists(select 1 from netbud.stripe_live_attempts a where a.order_id=c.source_order and a.state='paid' and a.refunded_cents=0)
        or exists(select 1 from netbud.stripe_live_disputes d join netbud.stripe_live_attempts a on a.id=d.attempt_id
          where a.order_id=c.source_order and d.requires_review)))
   ) d where d.due>=50;
   visible_order:=visible_order||jsonb_build_object('deposit_options',options);
  end if;
  orders:=orders||jsonb_build_array(visible_order);
 end loop;
 return jsonb_set(result,'{orders}',orders);
end
$function$;

revoke all on function public.netbud_customer_auth(text,uuid,uuid,text,text,uuid,integer) from public,anon,authenticated;
grant execute on function public.netbud_customer_auth(text,uuid,uuid,text,text,uuid,integer) to service_role;
commit;
