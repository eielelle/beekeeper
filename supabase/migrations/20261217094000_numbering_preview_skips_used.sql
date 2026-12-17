-- ============================================================================
-- Make numbering previews mirror generation.
--
-- If next_value points at a code that already exists in the organization, the
-- insert trigger skips to the next unused value. Previews must do the same
-- without modifying/consuming document_numbering.next_value.
-- ============================================================================

create or replace function public.next_available_document_number(
  p_org uuid,
  p_scope text,
  p_prefix text,
  p_next_value bigint,
  p_padding int
)
returns text
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_table     text := split_part(p_scope, '.', 1);
  v_column    text := split_part(p_scope, '.', 2);
  v_prefix    text := coalesce(nullif(btrim(p_prefix), ''), 'PREFIX');
  v_next      bigint := greatest(coalesce(p_next_value, 1), 1);
  v_padding   int := greatest(coalesce(p_padding, 4), 1);
  v_candidate text;
  v_used      boolean;
  v_attempt   int := 0;
begin
  if v_table = '' or v_column = '' or position('.' in p_scope) = 0 then
    raise exception 'Invalid document numbering scope %', p_scope;
  end if;

  loop
    v_attempt := v_attempt + 1;
    if v_attempt > 100000 then
      raise exception 'Could not allocate a unique document number for scope %', p_scope;
    end if;

    v_candidate := v_prefix || '-' ||
      lpad(v_next::text, greatest(v_padding, length(v_next::text)), '0');

    if v_table = 'batches' then
      -- Batches do not carry org_id; scope them through their product.
      execute format(
        'select exists (
           select 1
             from public.batches b
             join public.products p on p.id = b.product_id
            where p.org_id = $1
              and b.%I = $2
         )',
        v_column
      )
        into v_used
        using p_org, v_candidate;
    else
      execute format(
        'select exists (select 1 from public.%I where org_id = $1 and %I = $2)',
        v_table,
        v_column
      )
        into v_used
        using p_org, v_candidate;
    end if;

    exit when not v_used;
    v_next := v_next + 1;
  end loop;

  return v_candidate;
end;
$$;

revoke all on function public.next_available_document_number(uuid, text, text, bigint, int) from public, anon, authenticated;

create or replace function public.get_document_numbering_previews()
returns table (scope text, preview text)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  r     record;
  v_org uuid := public.current_org_id();
begin
  for r in
    select dn.scope, dn.prefix, dn.padding, dn.next_value
      from public.document_numbering dn
     where dn.org_id = v_org
     order by dn.scope
  loop
    scope := r.scope;
    preview := public.next_available_document_number(
      v_org,
      r.scope,
      r.prefix,
      r.next_value,
      r.padding
    );
    return next;
  end loop;
end;
$$;

revoke all on function public.get_document_numbering_previews() from public, anon;
grant execute on function public.get_document_numbering_previews() to authenticated, service_role;

create or replace function public.preview_document_numbering_rule(
  p_scope text,
  p_prefix text,
  p_next_value bigint,
  p_padding int default 4
)
returns text
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_org     uuid := public.current_org_id();
  v_scope   text;
  v_padding int;
begin
  if v_org is null then
    return null;
  end if;

  select dn.scope, dn.padding
    into v_scope, v_padding
    from public.document_numbering dn
   where dn.org_id = v_org
     and dn.scope = p_scope;

  if v_scope is null then
    return null;
  end if;

  if p_next_value is null or p_next_value < 1 then
    return null;
  end if;

  return public.next_available_document_number(
    v_org,
    v_scope,
    p_prefix,
    p_next_value,
    greatest(coalesce(p_padding, v_padding), 1)
  );
end;
$$;

revoke all on function public.preview_document_numbering_rule(text, text, bigint, int) from public, anon;
grant execute on function public.preview_document_numbering_rule(text, text, bigint, int) to authenticated, service_role;
