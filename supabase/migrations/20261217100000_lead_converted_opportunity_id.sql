-- Store the opportunity created during lead conversion.
alter table public.leads
  add column if not exists converted_opportunity_id uuid references public.opportunities (id) on delete set null;
