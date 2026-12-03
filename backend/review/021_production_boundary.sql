begin;
-- Fresh, isolated production baseline only. Never apply this to the staging database.
do $$ begin
 if exists(select 1 from netbud.orders) or exists(select 1 from netbud.payments)
 or exists(select 1 from netbud.runtime_policy where environment<>'local') then
  raise exception 'production_bootstrap_requires_empty_unconfigured_database';
 end if;
end $$;
create table netbud.production_readiness (
 id boolean primary key default true check(id),
 project_ref text not null default 'qaydlwohoeumjxbsihcf' check(project_ref='qaydlwohoeumjxbsihcf'),
 intake_enabled boolean not null default false,
 email_verified boolean not null default false,
 bot_verified boolean not null default false,
 recovery_verified boolean not null default false,
 business_verified boolean not null default false,
 updated_at timestamptz not null default now(),
 check(not intake_enabled or (email_verified and bot_verified and recovery_verified and business_verified))
);
insert into netbud.production_readiness default values;
alter table netbud.production_readiness enable row level security;
revoke all on netbud.production_readiness from public,anon,authenticated,service_role;
alter table netbud.runtime_policy drop constraint runtime_policy_environment_check;
alter table netbud.runtime_policy add constraint runtime_policy_environment_check check(environment in ('local','staging','production'));
update netbud.runtime_policy set environment='production';
alter table netbud.orders drop constraint orders_test_only_check;
alter table netbud.orders alter column test_only set default false;
create or replace function netbud.email_allowed(value text) returns boolean language sql stable set search_path='' as $$
 select value~'^[^[:space:]@]+@[^[:space:]@]+\.[A-Za-z]{2,}$'
 and value!~'\.test$'
 and exists(select 1 from netbud.production_readiness where intake_enabled)
$$;
create function netbud.production_order_boundary() returns trigger language plpgsql set search_path='' as $$ begin
 if new.test_only or not exists(select 1 from netbud.production_readiness where intake_enabled)
 or exists(select 1 from netbud.products where active and tax_class='unconfirmed') then
  raise exception 'production_intake_not_verified';
 end if;
 return new;
end $$;
create trigger production_order_boundary before insert on netbud.orders for each row execute function netbud.production_order_boundary();
revoke all on function netbud.production_order_boundary(),netbud.email_allowed(text) from public,anon,authenticated,service_role;
commit;
