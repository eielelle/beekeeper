-- Allow orders without an account.

alter table public.orders
  alter column account_id drop not null;
