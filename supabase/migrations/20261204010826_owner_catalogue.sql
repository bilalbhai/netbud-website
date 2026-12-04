begin;

create sequence netbud.managed_product_id as integer start with 1000;
alter table netbud.products add column variant_of integer references netbud.products(id);
create index products_variant_of_idx on netbud.products(variant_of) where variant_of is not null;

create table netbud.catalogue_editor (
  product_id integer primary key references netbud.products(id),
  state text not null check(state in ('draft','published','disabled','archived')),
  revision integer not null default 1,
  draft jsonb,
  published jsonb,
  create_key uuid unique,
  create_fingerprint text
);
alter table netbud.catalogue_editor enable row level security;
revoke all on netbud.catalogue_editor from public,anon,authenticated,service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('netbud-catalogue','netbud-catalogue',false,1048576,array['image/jpeg','image/png','image/webp']);

create function public.netbud_owner_catalogue(p_actor uuid,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $function$
declare
  p netbud.products; parent netbud.products; e netbud.catalogue_editor; v jsonb;
  product_id_input integer; parent_id integer; price integer;
  title text; code text; description text; section text; image text; mode text;
  new_key uuid; next_state text; physical_item boolean;
begin
  if public.netbud_staff(p_actor)<>'owner' then raise exception 'access_denied'; end if;
  if p_action='list' then
    return (select coalesce(jsonb_agg(jsonb_build_object('id',p0.id,'slug',p0.slug,
      'name',p0.name,'price_cents',p0.price_cents,'sale_mode',p0.sale_mode,'physical',p0.physical,
      'variant_of',p0.variant_of,'state',coalesce(m.state,case when p0.active then 'published' else 'disabled' end),
      'revision',coalesce(m.revision,0),'draft',m.draft,'published',m.published,'has_draft',m.draft is not null) order by p0.id),'[]')
      from netbud.products p0 left join netbud.catalogue_editor m on m.product_id=p0.id where p0.id<>21);
  end if;
  if p_action is null or p_action not in ('create','save','publish','disable','archive') then raise exception 'invalid_input'; end if;
  -- Serialize catalogue edits so parent/variant eligibility stays consistent during concurrent changes.
  perform pg_advisory_xact_lock(hashtextextended('netbud:catalogue:write',0));
  if p_action='create' then
    new_key:=(p_data->>'key')::uuid;
    if new_key is null then raise exception 'invalid_input'; end if;
    select * into e from netbud.catalogue_editor where create_key=new_key;
    if found then
      if e.create_fingerprint is distinct from md5((p_data->'product')::text) then raise exception 'idempotency_conflict'; end if;
      return jsonb_build_object('id',e.product_id,'revision',e.revision,'state',e.state);
    end if;
    if (select count(*) from netbud.products)>=300 then raise exception 'capacity_unavailable'; end if;
    v:=p_data->'product';
  else
    product_id_input:=(p_data->>'id')::int;
    if product_id_input is null or product_id_input=21 then raise exception 'invalid_input'; end if;
    select * into p from netbud.products where id=product_id_input for update;
    if not found then raise exception 'not_found'; end if;
    select * into e from netbud.catalogue_editor where product_id=p.id;
    if (p_data->>'revision')::int is distinct from coalesce(e.revision,0) then raise exception 'idempotency_conflict'; end if;
    v:=case when p_action='save' then p_data->'product' else coalesce(e.draft,e.published) end;
  end if;

  if p_action in ('create','save','publish') then
    if jsonb_typeof(v) is distinct from 'object' then raise exception 'invalid_input'; end if;
    title:=btrim(v->>'name'); code:=v->>'slug'; description:=btrim(v->>'description'); section:=btrim(v->>'category');
    mode:=v->>'sale_mode'; price:=(v->>'price_cents')::int; physical_item:=(v->>'physical')::boolean;
    parent_id:=(v->>'variant_of')::integer; image:=v->>'image';
    if coalesce(length(title),0) not between 1 and 120 or title~'[[:cntrl:]]'
      or coalesce(code,'') !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(code)>80
      or description is null or length(description)>2000
      or coalesce(length(section),0) not between 1 and 60 or section~'[[:cntrl:]]'
      or mode is null or mode not in ('fixed','quote','hybrid') or price is null or price not between 0 and 1000000
      or (mode<>'quote' and price<100) or physical_item is null then raise exception 'invalid_input'; end if;
    if image is null or length(image)>160 or image like '%..%' or
      (image<>'' and image !~ '^images/[A-Za-z0-9_./-]+\.(png|jpe?g|webp|avif)$' and image !~ '^/api/shop-images/[0-9a-f-]{36}$')
      then raise exception 'invalid_input'; end if;
    if image like '/api/shop-images/%' and not exists
       (select 1 from storage.objects where bucket_id='netbud-catalogue' and name=substring(image from 18))
       then raise exception 'invalid_input'; end if;
    if parent_id is not null then
      select * into parent from netbud.products where id=parent_id and id not in (5,10,21) and variant_of is null;
      if not found or parent.id=product_id_input or physical_item is distinct from parent.physical or mode is distinct from parent.sale_mode
        or (p_action='publish' and not parent.active) then raise exception 'invalid_input'; end if;
    end if;
    if p_action<>'create' and (code<>p.slug or parent_id is distinct from p.variant_of
       or (p.id in (5,10) and physical_item is distinct from p.physical)) then raise exception 'invalid_input'; end if;
    if p_action='publish' and (physical_item is distinct from p.physical or mode is distinct from p.sale_mode)
      and exists(select 1 from netbud.products where variant_of=p.id) then raise exception 'invalid_transition'; end if;
    if p_action='publish' and (description='' or image='') then raise exception 'invalid_input'; end if;
    if p_action='create' and exists(select 1 from netbud.products where slug=code) then raise exception 'invalid_input'; end if;
    v:=jsonb_build_object('name',title,'slug',code,'description',description,'category',section,'image',image,
       'sale_mode',mode,'price_cents',price,'physical',physical_item,'variant_of',parent_id);
  end if;

  case p_action
  when 'create' then
    insert into netbud.products(id,slug,name,price_cents,physical,sale_mode,active,variant_of)
      values(nextval('netbud.managed_product_id'),code,title,price,physical_item,mode,false,parent_id) returning id into product_id_input;
    insert into netbud.catalogue_editor(product_id,state,draft,create_key,create_fingerprint)
      values(product_id_input,'draft',v,new_key,md5((p_data->'product')::text)) returning * into e;
  when 'save' then
    insert into netbud.catalogue_editor as m(product_id,state,draft)
      values(p.id,case when p.active then 'published' else 'draft' end,v)
      on conflict(product_id) do update set draft=excluded.draft,revision=m.revision+1 returning * into e;
  when 'publish' then
    update netbud.products set name=title,price_cents=price,physical=physical_item,sale_mode=mode,active=true,version=version+1 where id=p.id;
    update netbud.catalogue_editor set state='published',published=v,draft=null,revision=revision+1 where product_id=p.id returning * into e;
  else
    if exists(select 1 from netbud.products where variant_of=p.id and active) then raise exception 'invalid_transition'; end if;
    next_state:=case when p_action='archive' then 'archived' else 'disabled' end;
    update netbud.products set active=false,version=version+1 where id=p.id and active;
    insert into netbud.catalogue_editor as m(product_id,state) values(p.id,next_state)
      on conflict(product_id) do update set state=excluded.state,revision=m.revision+1 returning * into e;
  end case;
  insert into netbud.audit(actor,action,metadata) values(p_actor,'catalogue_'||p_action,
    jsonb_build_object('product_id',e.product_id,'revision',e.revision,'state',e.state));
  return jsonb_build_object('id',e.product_id,'revision',e.revision,'state',e.state);
end
$function$;

create function public.netbud_catalogue_display() returns jsonb
language sql stable security definer set search_path='' as $function$
  select coalesce(jsonb_agg(
    case when p.active then jsonb_build_object('id',p.id,'name',p.name,'price_cents',p.price_cents,'physical',p.physical,
      'sale_mode',p.sale_mode,'variant_of',p.variant_of,'display',m.published)
    else jsonb_build_object('id',p.id,'available',false) end order by p.id),'[]')
  from netbud.products p left join netbud.catalogue_editor m on m.product_id=p.id
  where p.id<>21 and (p.active or p.id<1000 or m.published is not null)
$function$;

create function public.netbud_catalogue_image(p_name text) returns boolean
language sql stable security definer set search_path='' as $function$
  select exists(select 1 from netbud.catalogue_editor m join netbud.products p on p.id=m.product_id
    where p.active and m.published->>'image'='/api/shop-images/'||p_name)
$function$;

revoke all on function public.netbud_owner_catalogue(uuid,text,jsonb),public.netbud_catalogue_display(),
 public.netbud_catalogue_image(text) from public,anon,authenticated;
grant execute on function public.netbud_owner_catalogue(uuid,text,jsonb),public.netbud_catalogue_display(),
 public.netbud_catalogue_image(text) to service_role;
commit;
