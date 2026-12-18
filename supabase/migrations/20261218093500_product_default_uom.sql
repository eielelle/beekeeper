-- Products: add default_uom_id (preferred) and keep base_uom_id in sync for compatibility

alter table public.products
  add column if not exists default_uom_id uuid references public.uoms (id);

update public.products
set default_uom_id = base_uom_id
where default_uom_id is null and base_uom_id is not null;

-- Keep base_uom_id synced when default_uom_id is provided.
create or replace function public.sync_product_default_uom()
returns trigger
language plpgsql
as $$
begin
  if new.default_uom_id is not null then
    new.base_uom_id := new.default_uom_id;
  elsif new.base_uom_id is not null and new.default_uom_id is null then
    new.default_uom_id := new.base_uom_id;
  end if;
  return new;
end;
$$;

drop trigger if exists sync_product_default_uom on public.products;
create trigger sync_product_default_uom
before insert or update on public.products
for each row execute function public.sync_product_default_uom();
