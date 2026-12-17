-- Annual revenue is a lead qualification field used by the CRM lead form.
alter table public.leads
  add column if not exists annual_revenue numeric(14, 2)
  check (annual_revenue is null or annual_revenue >= 0);
