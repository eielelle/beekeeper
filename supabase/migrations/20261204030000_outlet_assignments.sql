-- Outlet assignments: assign outlets to employees.

create table if not exists public.outlet_assignments (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  outlet_id   uuid not null references public.outlets (id) on delete cascade,
  employee_id uuid not null references public.employees (id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, outlet_id, employee_id)
);

create index if not exists outlet_assignments_org_id_idx on public.outlet_assignments (org_id);
create index if not exists outlet_assignments_outlet_id_idx on public.outlet_assignments (outlet_id);
create index if not exists outlet_assignments_employee_id_idx on public.outlet_assignments (employee_id);

alter table public.outlet_assignments enable row level security;

drop policy if exists tenant_select on public.outlet_assignments;
create policy tenant_select on public.outlet_assignments
  for select to authenticated
  using (org_id = public.current_org_id() and public.has_permission('outlets', 'view'));

drop policy if exists tenant_insert on public.outlet_assignments;
create policy tenant_insert on public.outlet_assignments
  for insert to authenticated
  with check (org_id = public.current_org_id() and public.has_permission('outlets', 'create'));

drop policy if exists tenant_update on public.outlet_assignments;
create policy tenant_update on public.outlet_assignments
  for update to authenticated
  using (org_id = public.current_org_id() and public.has_permission('outlets', 'update'))
  with check (org_id = public.current_org_id() and public.has_permission('outlets', 'update'));

drop policy if exists tenant_delete on public.outlet_assignments;
create policy tenant_delete on public.outlet_assignments
  for delete to authenticated
  using (org_id = public.current_org_id() and public.has_permission('outlets', 'delete'));
