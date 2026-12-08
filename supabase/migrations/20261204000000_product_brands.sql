-- Convert product brand from free text into a master table.

create table if not exists public.product_brands (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  code        text,
  name        text not null,
  description text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, name)
);

alter table public.product_brands
  add column if not exists code text,
  add column if not exists description text;

create index on public.product_brands (org_id);

alter table public.products
  add column if not exists brand_id uuid references public.product_brands (id) on delete set null;

create index if not exists products_brand_id_idx on public.products (brand_id);

-- Backfill existing text brands into the master table per organization.
insert into public.product_brands (org_id, name)
select distinct p.org_id, btrim(p.brand)
from public.products p
where p.brand is not null and btrim(p.brand) <> ''
on conflict (org_id, name) do nothing;

update public.products p
set brand_id = pb.id
from public.product_brands pb
where p.org_id = pb.org_id
  and pb.name = btrim(p.brand)
  and p.brand is not null
  and btrim(p.brand) <> '';

alter table public.products drop column if exists brand;

alter table public.product_brands enable row level security;

drop policy if exists tenant_select on public.product_brands;
create policy tenant_select on public.product_brands
  for select to authenticated
  using (org_id = public.current_org_id() and public.has_permission('products', 'view'));

drop policy if exists tenant_insert on public.product_brands;
create policy tenant_insert on public.product_brands
  for insert to authenticated
  with check (org_id = public.current_org_id() and public.has_permission('products', 'create'));

drop policy if exists tenant_update on public.product_brands;
create policy tenant_update on public.product_brands
  for update to authenticated
  using (org_id = public.current_org_id() and public.has_permission('products', 'update'))
  with check (org_id = public.current_org_id() and public.has_permission('products', 'update'));

drop policy if exists tenant_delete on public.product_brands;
create policy tenant_delete on public.product_brands
  for delete to authenticated
  using (org_id = public.current_org_id() and public.has_permission('products', 'delete'));
