-- Attendance schedule/support fields for monthly attendance sheet calculations.

alter table public.employees
  add column if not exists employment_end_date date;

create table if not exists public.employee_work_schedules (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations (id) on delete cascade,
  employee_id    uuid not null references public.employees (id) on delete cascade,
  day_of_week    smallint not null check (day_of_week between 0 and 6), -- 0=Sunday
  is_working     boolean not null default true,
  shift_id       uuid references public.shifts (id) on delete set null,
  effective_from date not null default current_date,
  effective_to   date,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (org_id, employee_id, day_of_week, effective_from)
);

create index if not exists employee_work_schedules_emp_idx
  on public.employee_work_schedules (employee_id, day_of_week, effective_from);

alter table public.employee_work_schedules enable row level security;

drop policy if exists tenant_select on public.employee_work_schedules;
create policy tenant_select on public.employee_work_schedules
  for select to authenticated
  using (org_id = public.current_org_id() and public.has_permission('attendance', 'view'));

drop policy if exists tenant_insert on public.employee_work_schedules;
create policy tenant_insert on public.employee_work_schedules
  for insert to authenticated
  with check (org_id = public.current_org_id() and public.has_permission('attendance', 'create'));

drop policy if exists tenant_update on public.employee_work_schedules;
create policy tenant_update on public.employee_work_schedules
  for update to authenticated
  using (org_id = public.current_org_id() and public.has_permission('attendance', 'update'))
  with check (org_id = public.current_org_id() and public.has_permission('attendance', 'update'));

drop policy if exists tenant_delete on public.employee_work_schedules;
create policy tenant_delete on public.employee_work_schedules
  for delete to authenticated
  using (org_id = public.current_org_id() and public.has_permission('attendance', 'delete'));
