-- REVIEW ONLY. Do not apply to a hosted project without separate authorisation.
-- Retire all new/replayed Revolut reservations while retaining historical data,
-- reconciliation operations, function ownership/security configuration and ACLs.
-- No table, ledger, intent, audit, event or transaction record is modified.
begin;
do $patch$
declare definition text;needle text;addition text;
begin
 definition:=pg_get_functiondef('public.netbud_revolut(text,jsonb,uuid,text)'::regprocedure);
 if position('revolut_creation_retired' in definition)>0 then raise exception 'already_retired';end if;
 needle:=$needle$ if p_action in ('reserve','status') then$needle$;
 if (length(definition)-length(replace(definition,needle,'')))<>length(needle) then
  raise exception 'retirement_predicate_mismatch';
 end if;
 addition:=$body$ -- Stripe-only decision: deny before any reservation lookup/write or resume claim.
 if p_action='reserve' then raise exception 'revolut_creation_retired';end if;
$body$;
 -- pg_get_functiondef emits CREATE OR REPLACE with the existing signature and
 -- security/search_path configuration. PostgreSQL preserves the existing ACL.
 execute replace(definition,needle,addition||needle);
end $patch$;
commit;
