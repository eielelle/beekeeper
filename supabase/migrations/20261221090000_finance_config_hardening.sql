-- ============================================================================
-- Finance Configuration hardening:
--   * cash_advance_purposes
--   * bdf_areas
--   * bdf_categories
--
-- Adds authoritative database checks (non-blank code/name, non-negative
-- sort_order), race-safe case-insensitive per-org name uniqueness, lookup
-- indexes, and revokes direct RPC execution on SECURITY DEFINER seed helpers.
-- ============================================================================

-- Keep internal SECURITY DEFINER seed helpers off the public RPC surface so
-- callers cannot seed or mutate another organization's configuration tables.
revoke all on function public.seed_cash_advance_purposes(uuid) from public, anon, authenticated;
revoke all on function public.seed_cash_advance_purposes_on_organization() from public, anon, authenticated;
revoke all on function public.seed_bdf_masters(uuid) from public, anon, authenticated;
revoke all on function public.seed_bdf_masters_on_organization() from public, anon, authenticated;

-- Enforce non-blank code/name and non-negative sort_order on all future writes
-- (NOT VALID preserves compatibility with any pre-existing legacy rows).
do $$
declare
  t text;
begin
  foreach t in array array['cash_advance_purposes', 'bdf_areas', 'bdf_categories'] loop
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_code_not_blank');
    execute format(
      'alter table public.%I add constraint %I check (btrim(code) <> '''') not valid',
      t,
      t || '_code_not_blank'
    );

    execute format('alter table public.%I drop constraint if exists %I', t, t || '_name_not_blank');
    execute format(
      'alter table public.%I add constraint %I check (btrim(name) <> '''') not valid',
      t,
      t || '_name_not_blank'
    );

    execute format('alter table public.%I drop constraint if exists %I', t, t || '_sort_order_non_negative');
    execute format(
      'alter table public.%I add constraint %I check (sort_order >= 0) not valid',
      t,
      t || '_sort_order_non_negative'
    );
  end loop;
end;
$$;

-- Race-safe per-organization case-insensitive name uniqueness on inserts and
-- name changes without breaking existing databases or idempotent org seeding.
create or replace function public.enforce_finance_config_name_unique()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_norm text := lower(btrim(coalesce(new.name, '')));
  v_code_exists boolean := false;
  v_dup_exists boolean := false;
begin
  if v_norm = '' or new.org_id is null then
    return new;
  end if;

  -- Allow non-name edits (such as deactivating a legacy duplicate row).
  if tg_op = 'UPDATE'
     and new.org_id = old.org_id
     and v_norm = lower(btrim(coalesce(old.name, ''))) then
    return new;
  end if;

  -- On insert, if the exact (org_id, code) already exists, let the table's
  -- unique(org_id, code) constraint or ON CONFLICT (org_id, code) handle it.
  if tg_op = 'INSERT' and nullif(btrim(coalesce(new.code, '')), '') is not null then
    execute format(
      'select exists (select 1 from public.%I where org_id = $1 and code = $2)',
      tg_table_name
    )
      into v_code_exists
      using new.org_id, new.code;

    if v_code_exists then
      return new;
    end if;
  end if;

  perform pg_advisory_xact_lock(
    hashtext(tg_table_name || ':' || new.org_id::text || ':' || v_norm)
  );

  execute format(
    'select exists (
       select 1
         from public.%I
        where org_id = $1
          and lower(btrim(name)) = $2
          and id is distinct from $3
     )',
    tg_table_name
  )
    into v_dup_exists
    using new.org_id, v_norm, new.id;

  if v_dup_exists then
    raise exception 'duplicate key value violates unique constraint "uq_%_org_name"', tg_table_name
      using errcode = '23505',
            constraint = 'uq_' || tg_table_name || '_org_name';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_finance_config_name_unique() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['cash_advance_purposes', 'bdf_areas', 'bdf_categories'] loop
    execute format('drop trigger if exists enforce_finance_config_name_unique on public.%I', t);
    execute format(
      'create trigger enforce_finance_config_name_unique before insert or update on public.%I for each row execute function public.enforce_finance_config_name_unique()',
      t
    );
  end loop;
end;
$$;

-- Supporting indexes for sorted active option lookups and delete-reference checks.
create index if not exists cash_advance_purposes_org_status_sort_idx
  on public.cash_advance_purposes (org_id, status, sort_order, name);
create index if not exists bdf_areas_org_status_sort_idx
  on public.bdf_areas (org_id, status, sort_order, name);
create index if not exists bdf_categories_org_status_sort_idx
  on public.bdf_categories (org_id, status, sort_order, name);
create index if not exists bdf_reports_area_idx
  on public.bdf_reports (area_id);
create index if not exists bdf_reports_category_idx
  on public.bdf_reports (category_id);
