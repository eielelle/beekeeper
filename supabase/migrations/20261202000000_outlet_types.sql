-- Outlet type master data (Configuration), and the outlet -> type link.
create table public.outlet_types (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  code        text not null,
  name        text not null,
  description text,
  sort_order  int not null default 0,
  status      text not null default 'active' check (status in ('active', 'inactive')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, code)
);

alter table public.outlet_types enable row level security;

create policy tenant_select on public.outlet_types
  for select to authenticated
  using (org_id = public.current_org_id() and public.has_permission('outlets', 'view'));
create policy tenant_insert on public.outlet_types
  for insert to authenticated
  with check (org_id = public.current_org_id() and public.has_permission('outlets', 'create'));
create policy tenant_update on public.outlet_types
  for update to authenticated
  using (org_id = public.current_org_id() and public.has_permission('outlets', 'update'))
  with check (org_id = public.current_org_id() and public.has_permission('outlets', 'update'));
create policy tenant_delete on public.outlet_types
  for delete to authenticated
  using (org_id = public.current_org_id() and public.has_permission('outlets', 'delete'));

create trigger set_updated_at before update on public.outlet_types
  for each row execute function public.set_updated_at();
create trigger write_audit after insert or update or delete on public.outlet_types
  for each row execute function public.audit_trigger('outlets');

grant all on public.outlet_types to authenticated, service_role;

create or replace function public.seed_outlet_types(p_org uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.outlet_types (org_id, code, name, description, sort_order)
  select p_org, v.code, v.name, v.description, v.sort_order
  from (values
    ('retail', 'Retail', 'Retail outlet', 1),
    ('wholesale', 'Wholesale', 'Wholesale outlet', 2),
    ('distributor', 'Distributor', 'Distributor outlet', 3),
    ('modern_trade', 'Modern Trade', 'Modern trade outlet', 4),
    ('horeca', 'Horeca', 'Hotel, restaurant or cafe outlet', 5),
    ('pharmacy', 'Pharmacy', 'Pharmacy outlet', 6)
  ) as v(code, name, description, sort_order)
  on conflict (org_id, code) do nothing;
end;
$$;

create or replace function public.seed_outlet_types_on_organization()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.seed_outlet_types(new.id);
  return new;
end;
$$;

drop trigger if exists seed_outlet_types on public.organizations;
create trigger seed_outlet_types after insert on public.organizations
  for each row execute function public.seed_outlet_types_on_organization();

select public.seed_outlet_types(id) from public.organizations;

alter table public.outlets add column if not exists outlet_type_id uuid references public.outlet_types (id) on delete set null;

create index outlets_type_idx on public.outlets (outlet_type_id);

-- Preserve existing values, which may have been stored as either the type code
-- or its label from the old free-text field.
update public.outlets o
   set outlet_type_id = ot.id
  from public.outlet_types ot
 where ot.org_id = o.org_id
   and (
     lower(ot.code) = lower(o.outlet_type)
     or lower(ot.name) = lower(o.outlet_type)
   )
   and o.outlet_type_id is null;

alter table public.outlets drop column if exists outlet_type;
