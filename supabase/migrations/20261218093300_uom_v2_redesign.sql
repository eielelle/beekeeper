-- UOM redesign v2 (per user spec)
-- uoms: code/name + dimensions/weight/volume
-- uom_groups: code/name/description
-- uom_group_definitions: group + alt/base qty/uom
-- products: base_uom_id (existing) + uom_group_id

alter table public.uoms
  add column if not exists length numeric,
  add column if not exists width numeric,
  add column if not exists height numeric,
  add column if not exists volume numeric,
  add column if not exists weight numeric;

create table if not exists public.uom_groups (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  code text not null,
  name text not null,
  description text,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, code)
);

create table if not exists public.uom_group_definitions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  uom_group_id uuid not null references public.uom_groups (id) on delete cascade,
  alt_qty numeric not null check (alt_qty > 0),
  alt_uom_id uuid not null references public.uoms (id),
  base_qty numeric not null check (base_qty > 0),
  base_uom_id uuid not null references public.uoms (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (uom_group_id, alt_uom_id, base_uom_id)
);

alter table public.products
  add column if not exists uom_group_id uuid references public.uom_groups (id);

create index if not exists uom_groups_org_idx on public.uom_groups (org_id);
create index if not exists uom_group_definitions_group_idx on public.uom_group_definitions (uom_group_id);
create index if not exists products_uom_group_idx on public.products (uom_group_id);

-- RLS
alter table public.uom_groups enable row level security;
alter table public.uom_group_definitions enable row level security;

drop policy if exists tenant_select on public.uom_groups;
create policy tenant_select on public.uom_groups for select to authenticated
using (org_id = public.current_org_id() and public.has_permission('products', 'view'));
drop policy if exists tenant_insert on public.uom_groups;
create policy tenant_insert on public.uom_groups for insert to authenticated
with check (org_id = public.current_org_id() and public.has_permission('products', 'create'));
drop policy if exists tenant_update on public.uom_groups;
create policy tenant_update on public.uom_groups for update to authenticated
using (org_id = public.current_org_id() and public.has_permission('products', 'update'))
with check (org_id = public.current_org_id() and public.has_permission('products', 'update'));
drop policy if exists tenant_delete on public.uom_groups;
create policy tenant_delete on public.uom_groups for delete to authenticated
using (org_id = public.current_org_id() and public.has_permission('products', 'delete'));

drop policy if exists tenant_select on public.uom_group_definitions;
create policy tenant_select on public.uom_group_definitions for select to authenticated
using (org_id = public.current_org_id() and public.has_permission('products', 'view'));
drop policy if exists tenant_insert on public.uom_group_definitions;
create policy tenant_insert on public.uom_group_definitions for insert to authenticated
with check (org_id = public.current_org_id() and public.has_permission('products', 'create'));
drop policy if exists tenant_update on public.uom_group_definitions;
create policy tenant_update on public.uom_group_definitions for update to authenticated
using (org_id = public.current_org_id() and public.has_permission('products', 'update'))
with check (org_id = public.current_org_id() and public.has_permission('products', 'update'));
drop policy if exists tenant_delete on public.uom_group_definitions;
create policy tenant_delete on public.uom_group_definitions for delete to authenticated
using (org_id = public.current_org_id() and public.has_permission('products', 'delete'));

grant select, insert, update, delete on public.uom_groups to authenticated;
grant select, insert, update, delete on public.uom_group_definitions to authenticated;
