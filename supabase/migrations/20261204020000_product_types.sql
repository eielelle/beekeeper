-- Convert product_type from enum/text to a master table.

create table if not exists public.product_types (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  code        text,
  name        text not null,
  description text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, name)
);

create index if not exists product_types_org_id_idx on public.product_types (org_id);

alter table public.products
  add column if not exists product_type_id uuid references public.product_types (id) on delete set null;

create index if not exists products_product_type_id_idx on public.products (product_type_id);

-- Seed default product types for every organization.
insert into public.product_types (org_id, code, name)
select o.id, v.code, v.name
from public.organizations o
cross join (
  values
    ('finished', 'Finished'),
    ('raw_material', 'Raw Material'),
    ('semi_finished', 'Semi Finished'),
    ('service', 'Service')
) as v(code, name)
on conflict (org_id, name) do nothing;

-- Backfill product_type_id from the old text column when present.
do $$
declare
  r record;
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'products' and column_name = 'product_type'
  ) then
    update public.products p
    set product_type_id = pt.id
    from public.product_types pt
    where p.org_id = pt.org_id
      and pt.code = p.product_type;

    -- Drop any check constraint on product_type.
    for r in
      select c.conname
      from pg_constraint c
      join pg_class t on t.oid = c.conrelid
      join pg_namespace n on n.oid = t.relnamespace
      where n.nspname = 'public'
        and t.relname = 'products'
        and c.contype = 'c'
        and pg_get_constraintdef(c.oid) like '%product_type%'
    loop
      execute format('alter table public.products drop constraint if exists %I', r.conname);
    end loop;

    alter table public.products drop column if exists product_type;
  end if;
end $$;

alter table public.product_types enable row level security;

drop policy if exists tenant_select on public.product_types;
create policy tenant_select on public.product_types
  for select to authenticated
  using (org_id = public.current_org_id() and public.has_permission('products', 'view'));

drop policy if exists tenant_insert on public.product_types;
create policy tenant_insert on public.product_types
  for insert to authenticated
  with check (org_id = public.current_org_id() and public.has_permission('products', 'create'));

drop policy if exists tenant_update on public.product_types;
create policy tenant_update on public.product_types
  for update to authenticated
  using (org_id = public.current_org_id() and public.has_permission('products', 'update'))
  with check (org_id = public.current_org_id() and public.has_permission('products', 'update'));

drop policy if exists tenant_delete on public.product_types;
create policy tenant_delete on public.product_types
  for delete to authenticated
  using (org_id = public.current_org_id() and public.has_permission('products', 'delete'));
