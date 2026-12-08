-- Territories are managed from the Outlets module as well as Master data.
-- RLS policies are permissive (OR-ed), so adding these keeps the existing
-- master_data access while letting outlet managers maintain territories.
drop policy if exists outlets_select on public.territories;
create policy outlets_select on public.territories
  for select to authenticated
  using (org_id = public.current_org_id() and public.has_permission('outlets', 'view'));

drop policy if exists outlets_insert on public.territories;
create policy outlets_insert on public.territories
  for insert to authenticated
  with check (org_id = public.current_org_id() and public.has_permission('outlets', 'create'));

drop policy if exists outlets_update on public.territories;
create policy outlets_update on public.territories
  for update to authenticated
  using (org_id = public.current_org_id() and public.has_permission('outlets', 'update'))
  with check (org_id = public.current_org_id() and public.has_permission('outlets', 'update'));

drop policy if exists outlets_delete on public.territories;
create policy outlets_delete on public.territories
  for delete to authenticated
  using (org_id = public.current_org_id() and public.has_permission('outlets', 'delete'));
