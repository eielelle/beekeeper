-- ============================================================================
-- Read-only previews of the next generated number for the current organization.
--
-- Entity forms need the next number to display in read-only fields, but the
-- document_numbering table itself is restricted to administration.view. This
-- security-definer function exposes only the formatted preview for the caller's
-- own organization, without consuming a sequence value.
-- ============================================================================

create or replace function public.get_document_numbering_previews()
returns table (scope text, preview text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    dn.scope,
    dn.prefix || '-' ||
      lpad(
        dn.next_value::text,
        greatest(dn.padding, length(dn.next_value::text)),
        '0'
      ) as preview
  from public.document_numbering dn
  where dn.org_id = public.current_org_id()
  order by dn.scope;
$$;

revoke all on function public.get_document_numbering_previews() from public, anon;
grant execute on function public.get_document_numbering_previews() to authenticated, service_role;
