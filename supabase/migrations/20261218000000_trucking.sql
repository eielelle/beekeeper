-- ============================================================================
-- LOGISTICS: trucking fleet
-- ============================================================================

create table public.truckings (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references public.organizations (id) on delete cascade,
  name               text not null,
  model              text,
  plate_number       text not null,
  capacity           numeric(14, 3) not null default 0,
  unit_of_volume_id  uuid references public.uoms (id) on delete set null,
  remarks            text,
  is_active          boolean not null default true,
  is_deleted         boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (org_id, plate_number)
);

create index truckings_org_active_idx
  on public.truckings (org_id, is_active)
  where is_deleted = false;

create index truckings_plate_idx
  on public.truckings (org_id, plate_number);

alter table public.truckings enable row level security;

insert into public.permissions (module, action)
select 'trucking', action
from (values ('view'), ('create'), ('update'), ('delete'), ('approve'), ('export')) as a(action)
on conflict (module, action) do nothing;

insert into public.role_permissions (role_id, permission_id, data_scope)
select r.id, p.id,
  case r.name
    when 'Administrator' then 'org'
    when 'Manager' then 'team'
    else 'own'
  end
from public.roles r
join public.permissions p on p.module = 'trucking'
where lower(r.name) in ('administrator', 'manager', 'field staff', 'viewer')
  and (
    lower(r.name) = 'administrator'
    or lower(r.name) = 'manager'
    or (lower(r.name) = 'field staff' and p.action in ('view', 'create', 'update'))
    or (lower(r.name) = 'viewer' and p.action in ('view', 'export'))
  )
on conflict do nothing;

drop policy if exists tenant_select on public.truckings;
create policy tenant_select on public.truckings
  for select to authenticated
  using (org_id = public.current_org_id() and public.has_permission('trucking', 'view') and is_deleted = false);

drop policy if exists tenant_insert on public.truckings;
create policy tenant_insert on public.truckings
  for insert to authenticated
  with check (org_id = public.current_org_id() and public.has_permission('trucking', 'create'));

drop policy if exists tenant_update on public.truckings;
create policy tenant_update on public.truckings
  for update to authenticated
  using (org_id = public.current_org_id() and public.has_permission('trucking', 'update'))
  with check (org_id = public.current_org_id() and public.has_permission('trucking', 'update'));

drop policy if exists tenant_delete on public.truckings;
create policy tenant_delete on public.truckings
  for delete to authenticated
  using (org_id = public.current_org_id() and public.has_permission('trucking', 'delete'));

drop trigger if exists set_updated_at on public.truckings;
create trigger set_updated_at
  before update on public.truckings
  for each row execute function public.set_updated_at();
