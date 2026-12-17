-- Apply alongside existing role checks. Restrict browser access only, including direct Data API reads.
begin;
set local lock_timeout='2s';
create or replace function public.current_firm_google_account() returns boolean
language sql stable security definer set search_path='' as $$
 select exists (
   select 1 from auth.users u join auth.identities i on i.user_id=u.id
   where u.id=auth.uid() and u.email_confirmed_at is not null and u.deleted_at is null
     and u.email ~* '^[^@[:space:]]+@ramosjames\.com$'
     and i.provider='google' and i.identity_data->>'email_verified'='true'
     and (i.identity_data->>'email') ~* '^[^@[:space:]]+@ramosjames\.com$'
 )
$$;
revoke all on function public.current_firm_google_account() from public, anon;
grant execute on function public.current_firm_google_account() to authenticated;
do $$ declare t text; begin
 foreach t in array array['case_expenses','case_medical_provider_aliases','case_medical_provider_reviews',
 'case_medical_records','case_medical_tracker','case_medical_tracker_versions','medical_import_jobs',
 'medical_provider_aliases','medical_providers','medical_tracker_attestations'] loop
 execute format('drop policy if exists firm_google_session on public.%I',t);
 execute format('create policy firm_google_session on public.%I as restrictive for all to authenticated using ((select public.current_firm_google_account())) with check ((select public.current_firm_google_account()))',t);
 end loop;
end $$;
-- The certification RPC runs with definer privileges and needs the same restriction.
create or replace function public.check_financial_reviewer() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if not public.current_firm_google_account() or new.reviewer_user_id is distinct from auth.uid() then
   raise exception 'A verified firm Google account is required to certify';
 end if;
 return new;
end $$;
revoke all on function public.check_financial_reviewer() from public,anon,authenticated;
drop trigger if exists require_firm_google on public.medical_tracker_attestations;
create trigger require_firm_google before insert on public.medical_tracker_attestations for each row execute function public.check_financial_reviewer();
commit;
