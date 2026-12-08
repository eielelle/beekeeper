-- Follow-up for databases where the event-row migration already ran but the
-- legacy one-row-per-day uniqueness survived under a generated name such as
-- uq_attendances_employee_id_work_date_b4d3f36b. Clock-out writes a second row
-- for the same employee/day, so that constraint makes it fail with 23505.
-- Identify the constraint by its columns, not by its name.
do $$
declare
  idx record;
begin
  for idx in
    select c.relname as index_name,
           array_agg(a.attname::text order by k.ord) as key_columns
    from pg_index i
    join pg_class c on c.oid = i.indexrelid
    join pg_namespace n on n.oid = c.relnamespace
    cross join lateral unnest(i.indkey) with ordinality as k(attnum, ord)
    join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
    where i.indrelid = 'public.attendances'::regclass
      and n.nspname = 'public'
      and i.indisunique
      and not i.indisprimary
    group by c.relname
  loop
    if idx.key_columns = array['employee_id', 'work_date']::text[]
       or idx.key_columns = array['org_id', 'employee_id', 'work_date']::text[] then
      begin
        execute format('alter table public.attendances drop constraint %I', idx.index_name);
      exception
        when undefined_object then
          execute format('drop index if exists public.%I', idx.index_name);
      end;
    end if;
  end loop;
end $$;
