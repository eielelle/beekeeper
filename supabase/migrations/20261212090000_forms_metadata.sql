-- Add metadata fields for Digital Forms dashboard/builder.

alter table public.forms
  add column if not exists description text,
  add column if not exists category text,
  add column if not exists created_by uuid references public.users (id) on delete set null;
