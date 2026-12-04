begin;

create table netbud.business_settings (
 singleton boolean primary key default true check(singleton),
 revision integer not null default 0,
 shipping_cents integer not null default 1495 check(shipping_cents between 0 and 100000),
 free_shipping_cents integer default 9900 check(free_shipping_cents>0),
 shipping_enabled boolean not null default true,
 pickup_enabled boolean not null default true,
 pickup_label text,
 contact_email text,
 contact_phone text,
 whatsapp text,
 hours text,
 socials jsonb not null default '{}'
);
alter table netbud.business_settings enable row level security;
revoke all on netbud.business_settings from public,anon,authenticated,service_role;
insert into netbud.business_settings default values;

create function netbud.delivery_price(p_method text,p_physical_cents integer) returns integer
language plpgsql stable set search_path='' as $function$
declare settings netbud.business_settings;
begin
 if p_method='none' then return 0;end if;
 select * into strict settings from netbud.business_settings where singleton;
 if (p_method='shipping' and not settings.shipping_enabled) or (p_method='pickup' and not settings.pickup_enabled)
   then raise exception 'delivery_unavailable';end if;
 if p_method='shipping' and (settings.free_shipping_cents is null or p_physical_cents<settings.free_shipping_cents)
   then return settings.shipping_cents;end if;
 return 0;
end
$function$;
revoke all on function netbud.delivery_price(text,integer) from public,anon,authenticated,service_role;

-- The price is calculated once in each existing estimate and creation transaction.
-- Hosted deployments previously wrapped the original order writer as netbud_create_base.
do $upgrade$
declare sig regprocedure; original text; updated text; anchor text; child text;
begin
 foreach child in array array['netbud_create_base','netbud_create'] loop
  sig:=to_regprocedure('public.'||child||'(jsonb,uuid,text)');
  if sig is null then continue;end if;
  original:=pg_get_functiondef(sig);
  anchor:='if physical<9900 then shipping:=1495; end if; end if;';
  if strpos(original,anchor)>0 then
   updated:=replace(original,anchor,'end if; shipping:=netbud.delivery_price(p_body->>''delivery'',physical);');
   execute updated;
   exit;
  end if;
 end loop;
 if coalesce(updated,'')='' then raise exception 'Unexpected order shipping calculation; migration stopped';end if;
 original:=pg_get_functiondef('public.netbud_estimate(jsonb,text)'::regprocedure);
 anchor:='if p_delivery=''shipping'' and physical<9900 then shipping:=1495;end if;';
 if strpos(original,anchor)=0 then raise exception 'Unexpected estimate shipping calculation; migration stopped';end if;
 execute replace(original,anchor,'shipping:=netbud.delivery_price(p_delivery,physical);');
end
$upgrade$;

alter table netbud.orders add constraint orders_shipping_amount_check check(shipping_cents between 0 and 100000);
alter table netbud.orders drop constraint orders_shipping_cents_check;

create function public.netbud_public_business() returns jsonb
language sql stable security definer set search_path='' as $function$
 select to_jsonb(s)-'singleton'-'revision' from netbud.business_settings s where singleton
$function$;

create function public.netbud_owner_business(p_actor uuid,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $function$
declare
 current_settings netbud.business_settings; freight integer; threshold integer; pickup text;
 email_address text; phone_number text; whatsapp_number text; operating_hours text; links jsonb; item record;
begin
 if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied';end if;
 if p_action='get' then return public.netbud_public_business()||jsonb_build_object('revision',(select revision from netbud.business_settings where singleton));end if;
 if p_action is distinct from 'save' then raise exception 'invalid_input';end if;
 select * into strict current_settings from netbud.business_settings where singleton for update;
 if (p_data->>'revision')::integer is distinct from current_settings.revision then raise exception 'idempotency_conflict';end if;
 freight:=(p_data->>'shipping_cents')::int;threshold:=(p_data->>'free_shipping_cents')::int;
 pickup:=nullif(btrim(p_data->>'pickup_label'),'');
 email_address:=nullif(lower(btrim(p_data->>'contact_email')),'');
 phone_number:=nullif(btrim(p_data->>'contact_phone'),'');
 whatsapp_number:=nullif(btrim(p_data->>'whatsapp'),'');
 operating_hours:=nullif(btrim(p_data->>'hours'),'');
 links:=p_data->'socials';
 if freight is null or freight not between 0 and 100000 or (threshold is not null and threshold not between 1 and 10000000)
   or jsonb_typeof(p_data->'shipping_enabled') is distinct from 'boolean' or jsonb_typeof(p_data->'pickup_enabled') is distinct from 'boolean'
   or length(pickup)>100 or pickup~'[[:cntrl:]]' or length(operating_hours)>140 or operating_hours~'[[:cntrl:]]'
   or length(email_address)>254 or email_address!~'^[a-z0-9][a-z0-9._+%-]*@[a-z0-9.-]+\.[a-z]{2,}$'
   or phone_number!~'^\+[1-9][0-9]{7,14}$' or whatsapp_number!~'^\+[1-9][0-9]{7,14}$'
   or jsonb_typeof(links) is distinct from 'object' then raise exception 'invalid_input';end if;
 for item in select * from jsonb_each_text(links) loop
   if item.key not in ('instagram','facebook','linkedin') or item.value is null or length(item.value)>250
     or item.value !~ ('^https://(www\.)?'||item.key||'\.com/[a-zA-Z0-9_.@/-]+/?$') or item.value like '%..%'
     then raise exception 'invalid_input';end if;
 end loop;
 update netbud.business_settings set revision=revision+1,shipping_cents=freight,free_shipping_cents=threshold,
   shipping_enabled=(p_data->>'shipping_enabled')::boolean,pickup_enabled=(p_data->>'pickup_enabled')::boolean,
   pickup_label=pickup,contact_email=email_address,contact_phone=phone_number,whatsapp=whatsapp_number,hours=operating_hours,socials=links
   where singleton returning * into current_settings;
 insert into netbud.audit(actor,action,metadata) values(p_actor,'business_settings_saved',jsonb_build_object('revision',current_settings.revision));
 return to_jsonb(current_settings)-'singleton';
end
$function$;
revoke all on function public.netbud_public_business(),public.netbud_owner_business(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.netbud_public_business(),public.netbud_owner_business(uuid,text,jsonb) to service_role;
commit;
