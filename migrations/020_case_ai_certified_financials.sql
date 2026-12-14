-- Current certified summaries only. The assistant never has to recompute ledger arithmetic.
begin;
create or replace view public.case_ai_certified_financials with (security_invoker=true) as
select distinct on(a.case_id,k.kind)
 a.case_id, k.kind, a.id as attestation_id,a.attested_at,a.pdf_version,
 case when k.kind='medical' then a.snapshot#>'{medical,summary,totals}'
      else a.snapshot#>'{expenses,totals}' end as totals,
 case when k.kind='medical' then a.snapshot#>'{medical,summary,providers}' end as providers
from public.medical_tracker_attestations a
left join public.case_medical_tracker_versions v on v.case_id=a.case_id
cross join (values ('medical'),('expenses')) k(kind)
where a.scope in ('all',k.kind)
 and (a.scope='expenses' or a.tracker_version=coalesce(v.version,1))
 and (a.scope='medical' or a.expenses_version=coalesce(v.expenses_version,1))
 and jsonb_typeof(case when k.kind='medical' then a.snapshot#>'{medical,summary,totals}'
      else a.snapshot#>'{expenses,totals}' end)='object'
order by a.case_id,k.kind,a.attested_at desc,a.id;
revoke all on public.case_ai_certified_financials from anon,authenticated,public;
grant select on public.case_ai_certified_financials to service_role;
commit;
