-- Link accounts to account groups.

alter table public.accounts
  add column if not exists account_group_id uuid references public.account_groups (id) on delete set null;

create index if not exists accounts_account_group_id_idx on public.accounts (account_group_id);
