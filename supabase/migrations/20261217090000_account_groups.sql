-- Account groups (master data for Accounts).

create table public.account_groups (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  code        text not null,
  name        text not null,
  description text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, code)
);

alter table public.account_groups enable row level security;

create policy tenant_select on public.account_groups
  for select to authenticated
  using (org_id = public.current_org_id() and public.has_permission('accounts', 'view'));
create policy tenant_insert on public.account_groups
  for insert to authenticated
  with check (org_id = public.current_org_id() and public.has_permission('accounts', 'create'));
create policy tenant_update on public.account_groups
  for update to authenticated
  using (org_id = public.current_org_id() and public.has_permission('accounts', 'update'))
  with check (org_id = public.current_org_id() and public.has_permission('accounts', 'update'));
create policy tenant_delete on public.account_groups
  for delete to authenticated
  using (org_id = public.current_org_id() and public.has_permission('accounts', 'delete'));
