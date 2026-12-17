-- Store the contact created during lead conversion.
alter table public.leads
  add column if not exists converted_contact_id uuid references public.contacts (id) on delete set null;
