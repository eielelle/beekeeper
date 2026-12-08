-- Monthly coverage plans. A plan groups the individual visit details stored in
-- public.visits (planned_date, outlet, employee, check-in/out, notes).
create table public.visit_plans (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations (id) on delete cascade,
  name         text not null,
  plan_month   date not null,
  employee_id  uuid references public.employees (id) on delete set null,
  territory_id uuid references public.territories (id) on delete set null,
  status       text not null default 'draft'
               check (status in ('draft', 'active', 'completed', 'cancelled')),
  notes        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index visit_plans_org_month_idx on public.visit_plans (org_id, plan_month);

alter table public.visit_plans enable row level security;

create policy tenant_select on public.visit_plans
  for select to authenticated
  using (org_id = public.current_org_id() and public.has_permission('visits', 'view'));
create policy tenant_insert on public.visit_plans
  for insert to authenticated
  with check (org_id = public.current_org_id() and public.has_permission('visits', 'create'));
create policy tenant_update on public.visit_plans
  for update to authenticated
  using (org_id = public.current_org_id() and public.has_permission('visits', 'update'))
  with check (org_id = public.current_org_id() and public.has_permission('visits', 'update'));
create policy tenant_delete on public.visit_plans
  for delete to authenticated
  using (org_id = public.current_org_id() and public.has_permission('visits', 'delete'));

create trigger set_updated_at before update on public.visit_plans
  for each row execute function public.set_updated_at();
create trigger write_audit after insert or update or delete on public.visit_plans
  for each row execute function public.audit_trigger('visits');

grant all on public.visit_plans to authenticated, service_role;

alter table public.visits add column if not exists plan_id uuid references public.visit_plans (id) on delete set null;

create index visits_plan_idx on public.visits (plan_id, planned_date);
