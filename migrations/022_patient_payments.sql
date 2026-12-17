begin;
set local lock_timeout='2s';
alter table public.case_medical_records add column if not exists patient_paid numeric
  check (patient_paid >= 0 and patient_paid < 'Infinity'::numeric);
comment on column public.case_medical_records.patient_paid is
  'Documented payment made by the patient to this provider. Excludes responsibility, outstanding balances and insurance payments.';
-- Keep insurance_paid for historical compatibility. Never move insurer payments to patient_paid.
commit;
