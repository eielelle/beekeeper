-- Add document numbering rule for UOM Group code

insert into public.document_numbering (org_id, scope, label, prefix)
select o.id, 'uom_groups.code', 'UOM group code', 'UGP'
from public.organizations o
on conflict (org_id, scope) do nothing;

create or replace function public.seed_document_numbering(p_org uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.document_numbering (org_id, scope, label, prefix)
  select p_org, v.scope, v.label, v.prefix
  from (values
    ('departments.code', 'Department code', 'DEP'),
    ('product_brands.code', 'Product brand code', 'BRD'),
    ('product_types.code', 'Product type code', 'PTY'),
    ('warehouses.code', 'Warehouse code', 'WH'),
    ('uoms.code', 'Unit of measure code', 'UOM'),
    ('uom_groups.code', 'UOM group code', 'UGP'),
    ('promos.code', 'Promo code', 'PRM'),
    ('employment_types.code', 'Employment type code', 'EMT'),
    ('account_types.code', 'Account type code', 'ACT'),
    ('account_sources.code', 'Account source code', 'ACS'),
    ('account_groups.code', 'Account group code', 'ACG'),
    ('outlet_types.code', 'Outlet type code', 'OLT'),
    ('lead_stages.code', 'Lead stage code', 'LDS'),
    ('lead_sources.code', 'Lead source code', 'LSR'),
    ('contact_sources.code', 'Contact source code', 'CTS'),
    ('cash_advance_purposes.code', 'Cash advance purpose code', 'CAP'),
    ('bdf_areas.code', 'BDF area code', 'BDA'),
    ('bdf_categories.code', 'BDF category code', 'BDC'),
    ('payments.payment_no', 'Payment number', 'PAY'),
    ('service_tickets.ticket_no', 'Service ticket number', 'TKT')
  ) as v(scope, label, prefix)
  on conflict (org_id, scope) do nothing;
end;
$$;

drop trigger if exists apply_document_numbering on public.uom_groups;
create trigger apply_document_numbering
before insert or update on public.uom_groups
for each row execute function public.apply_document_numbering('uom_groups.code', 'code');
