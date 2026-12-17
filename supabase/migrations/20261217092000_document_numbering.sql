-- ============================================================================
-- Centralized document and code numbering.
--
-- Each organization owns a list of numbering rules (prefix + next sequence).
-- Triggers fill auto-numbered columns on insert when the value is null/blank,
-- preserve explicit values (for seeds/imports), and keep the column read-only
-- on update. Generated values are unique per organization and target column.
-- ============================================================================

create table public.document_numbering (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete cascade,
  scope      text not null,
  label      text not null,
  prefix     text not null check (prefix ~ '^[A-Z0-9][A-Z0-9_-]{0,11}$'),
  padding    int not null default 4 check (padding between 1 and 12),
  next_value bigint not null default 1 check (next_value >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, scope)
);

create index document_numbering_org_idx on public.document_numbering (org_id);

create trigger set_updated_at before update on public.document_numbering
  for each row execute function public.set_updated_at();

alter table public.document_numbering enable row level security;

create policy numbering_select on public.document_numbering
  for select to authenticated
  using (
    org_id = public.current_org_id()
    and public.has_permission('administration', 'view')
  );

create policy numbering_update on public.document_numbering
  for update to authenticated
  using (
    org_id = public.current_org_id()
    and public.has_permission('administration', 'update')
  )
  with check (
    org_id = public.current_org_id()
    and public.has_permission('administration', 'update')
  );

grant select, update on public.document_numbering to authenticated;
grant all on public.document_numbering to service_role;

-- ---------------------------------------------------------------------------
-- Default rules for every organization.
-- ---------------------------------------------------------------------------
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
    ('employees.employee_no', 'Employee number', 'EMP'),
    ('accounts.account_no', 'Account number', 'ACC'),
    ('outlets.outlet_code', 'Outlet code', 'OUT'),
    ('products.sku', 'Product SKU', 'SKU'),
    ('batches.batch_no', 'Batch number', 'BAT'),
    ('production_orders.order_no', 'Production order number', 'MO'),
    ('orders.order_no', 'Sales order number', 'SO'),
    ('sales_transactions.txn_no', 'Sales transaction number', 'TXN'),
    ('expense_reports.report_no', 'Expense report number', 'ER'),
    ('invoices.invoice_no', 'Invoice number', 'INV'),
    ('payments.payment_no', 'Payment number', 'PAY'),
    ('service_tickets.ticket_no', 'Service ticket number', 'TKT')
  ) as v(scope, label, prefix)
  on conflict (org_id, scope) do nothing;
end;
$$;

create or replace function public.seed_document_numbering_on_organization()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.seed_document_numbering(new.id);
  return new;
end;
$$;

drop trigger if exists seed_document_numbering on public.organizations;
create trigger seed_document_numbering after insert on public.organizations
  for each row execute function public.seed_document_numbering_on_organization();

select public.seed_document_numbering(id) from public.organizations;

-- ---------------------------------------------------------------------------
-- Atomic sequence allocation. The UPDATE row lock serializes concurrent
-- inserts for the same organization/scope until the inserting transaction
-- commits, which makes the trigger's collision check race-safe as well.
-- ---------------------------------------------------------------------------
create or replace function public.generate_document_number(p_org uuid, p_scope text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_prefix  text;
  v_padding int;
  v_seq     bigint;
begin
  update public.document_numbering
     set next_value = next_value + 1,
         updated_at = now()
   where org_id = p_org
     and scope = p_scope
  returning prefix, padding, next_value - 1
       into v_prefix, v_padding, v_seq;

  if not found then
    raise exception 'No document numbering rule configured for scope %', p_scope;
  end if;

  return v_prefix || '-' ||
    lpad(v_seq::text, greatest(v_padding, length(v_seq::text)), '0');
end;
$$;

-- ---------------------------------------------------------------------------
-- Trigger applied to every auto-numbered table/column. TG_ARGV[0] is the
-- numbering scope and TG_ARGV[1] is the target column.
-- ---------------------------------------------------------------------------
create or replace function public.apply_document_numbering()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_scope       text := tg_argv[0];
  v_column      text := tg_argv[1];
  v_value       text;
  v_org         uuid;
  v_product_id  uuid;
  v_candidate   text;
  v_available   boolean := false;
  v_attempt     int := 0;
begin
  -- Auto-numbered fields are immutable after insert.
  if tg_op = 'UPDATE' then
    new := jsonb_populate_record(
      new,
      jsonb_build_object(v_column, to_jsonb(old) -> v_column)
    );
    return new;
  end if;

  v_value := nullif(btrim(coalesce(to_jsonb(new) ->> v_column, '')), '');

  -- Preserve explicit values supplied by seeds, imports and integrations.
  if v_value is not null then
    return new;
  end if;

  if tg_table_name = 'batches' then
    -- Batches have no org_id; derive the tenant and uniqueness scope from the
    -- parent product.
    v_product_id := (to_jsonb(new) ->> 'product_id')::uuid;
    if v_product_id is null then
      return new;
    end if;
    select p.org_id into v_org
      from public.products p
     where p.id = v_product_id;
  else
    v_org := (to_jsonb(new) ->> 'org_id')::uuid;
  end if;

  if v_org is null then
    return new;
  end if;

  while v_attempt < 100000 loop
    v_attempt := v_attempt + 1;
    v_candidate := public.generate_document_number(v_org, v_scope);

    if tg_table_name = 'batches' then
      execute
        'select not exists (select 1 from public.batches where product_id = $1 and batch_no = $2)'
        into v_available
        using v_product_id, v_candidate;
    else
      execute format(
        'select not exists (select 1 from public.%I where org_id = $1 and %I = $2)',
        tg_table_name,
        v_column
      )
        into v_available
        using v_org, v_candidate;
    end if;

    exit when v_available;
  end loop;

  if not v_available then
    raise exception 'Could not allocate a unique document number for scope %', v_scope;
  end if;

  new := jsonb_populate_record(
    new,
    jsonb_build_object(v_column, v_candidate)
  );
  return new;
end;
$$;

-- Attach the trigger to every numbered table/column.
do $$
declare
  r record;
begin
  for r in
    select *
    from (values
      ('departments', 'code', 'departments.code'),
      ('product_brands', 'code', 'product_brands.code'),
      ('product_types', 'code', 'product_types.code'),
      ('warehouses', 'code', 'warehouses.code'),
      ('uoms', 'code', 'uoms.code'),
      ('promos', 'code', 'promos.code'),
      ('employment_types', 'code', 'employment_types.code'),
      ('account_types', 'code', 'account_types.code'),
      ('account_sources', 'code', 'account_sources.code'),
      ('account_groups', 'code', 'account_groups.code'),
      ('outlet_types', 'code', 'outlet_types.code'),
      ('lead_stages', 'code', 'lead_stages.code'),
      ('lead_sources', 'code', 'lead_sources.code'),
      ('contact_sources', 'code', 'contact_sources.code'),
      ('cash_advance_purposes', 'code', 'cash_advance_purposes.code'),
      ('bdf_areas', 'code', 'bdf_areas.code'),
      ('bdf_categories', 'code', 'bdf_categories.code'),
      ('employees', 'employee_no', 'employees.employee_no'),
      ('accounts', 'account_no', 'accounts.account_no'),
      ('outlets', 'outlet_code', 'outlets.outlet_code'),
      ('products', 'sku', 'products.sku'),
      ('batches', 'batch_no', 'batches.batch_no'),
      ('production_orders', 'order_no', 'production_orders.order_no'),
      ('orders', 'order_no', 'orders.order_no'),
      ('sales_transactions', 'txn_no', 'sales_transactions.txn_no'),
      ('expense_reports', 'report_no', 'expense_reports.report_no'),
      ('invoices', 'invoice_no', 'invoices.invoice_no'),
      ('payments', 'payment_no', 'payments.payment_no'),
      ('service_tickets', 'ticket_no', 'service_tickets.ticket_no')
    ) as v(table_name, column_name, scope)
  loop
    execute format(
      'drop trigger if exists apply_document_numbering on public.%I',
      r.table_name
    );
    execute format(
      'create trigger apply_document_numbering before insert or update on public.%I for each row execute function public.apply_document_numbering(%L, %L)',
      r.table_name,
      r.scope,
      r.column_name
    );
  end loop;
end;
$$;

-- Internal helpers are invoked by triggers and security-definer functions.
-- Keep them off the public RPC surface so callers cannot touch another
-- organization's sequences.
revoke all on function public.generate_document_number(uuid, text) from public, anon, authenticated;
revoke all on function public.seed_document_numbering(uuid) from public, anon, authenticated;
revoke all on function public.seed_document_numbering_on_organization() from public, anon, authenticated;
revoke all on function public.apply_document_numbering() from public, anon, authenticated;
