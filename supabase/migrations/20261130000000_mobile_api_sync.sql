-- ============================================================================
-- MOBILE API: soft deletes and delta-sync support.
--
-- The mobile client pulls resources with ?updated_since=<cursor> and hides
-- rows whose deleted_at is set. Some tables predate that convention and lack
-- updated_at entirely; this migration brings every API-exposed resource in
-- line with the contract. Service role queries from /api/v1 set these
-- columns explicitly, but defaults and triggers keep direct writes honest.
-- ============================================================================

do $$
declare
  t text;
begin
  foreach t in array array[
    'accounts', 'contacts', 'leads', 'opportunities', 'opportunity_stages',
    'outlets', 'products', 'uoms', 'tax_rates', 'price_list_items',
    'stock_levels', 'orders', 'order_items', 'visits', 'attendances',
    'expenses', 'expense_reports', 'expense_categories', 'approvals',
    'notifications'
  ] loop
    if to_regclass(format('public.%I', t)) is not null then
      execute format(
        'alter table public.%I add column if not exists deleted_at timestamptz',
        t
      );

      if not exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = t and column_name = 'updated_at'
      ) then
        execute format(
          'alter table public.%I add column if not exists updated_at timestamptz not null default now()',
          t
        );
      end if;

      -- Some resources are exposed by id but had only composite keys.
      if not exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = t and column_name = 'id'
      ) then
        execute format(
          'alter table public.%I add column if not exists id uuid not null default gen_random_uuid() unique',
          t
        );
      end if;

      if not exists (
        select 1 from pg_trigger
        where tgrelid = format('public.%I', t)::regclass and tgname = 'set_updated_at'
      ) then
        execute format(
          'create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()',
          t
        );
      end if;

      if exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = t and column_name = 'org_id'
      ) then
        execute format(
          'create index if not exists %I on public.%I (org_id, updated_at)',
          format('%I_mobile_sync_idx', t),
          t
        );
      end if;
    end if;
  end loop;
end $$;
