-- Attendance is now one row per clock event instead of one row per employee
-- and day with two timestamp columns. A day has a "time in" row and, once the
-- employee clocks out, a "time out" row.
drop view if exists public.rpt_attendance_daily;

alter table public.attendances add column if not exists direction text;
alter table public.attendances add column if not exists occurred_at timestamptz;
alter table public.attendances add column if not exists location extensions.geography(point, 4326);
alter table public.attendances add column if not exists photo text;

update public.attendances
   set direction = case when clock_in_at is not null then 'in' else 'out' end,
       occurred_at = coalesce(clock_in_at, clock_out_at, created_at),
       location = coalesce(clock_in_loc, clock_out_loc),
       photo = coalesce(clock_in_photo, clock_out_photo)
 where direction is null;

-- Keep the clock-out as its own row when the old record held both times.
insert into public.attendances (
  org_id, employee_id, work_date, direction, occurred_at, location, photo,
  status, late_minutes, overtime_minutes, is_within_geofence, remarks,
  synced_at, created_at, updated_at
)
select
  a.org_id, a.employee_id, a.work_date, 'out', a.clock_out_at,
  a.clock_out_loc, a.clock_out_photo, a.status, a.late_minutes,
  a.overtime_minutes, a.is_within_geofence, a.remarks,
  a.synced_at, a.created_at, a.updated_at
from public.attendances a
where a.clock_in_at is not null
  and a.clock_out_at is not null
  and not exists (
    select 1
    from public.attendances other
    where other.org_id = a.org_id
      and other.employee_id = a.employee_id
      and other.work_date = a.work_date
      and other.direction = 'out'
  );

alter table public.attendances alter column direction set default 'in';
alter table public.attendances alter column direction set not null;
alter table public.attendances alter column occurred_at set default now();
alter table public.attendances alter column occurred_at set not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'attendances_direction_check') then
    alter table public.attendances
      add constraint attendances_direction_check check (direction in ('in', 'out'));
  end if;
end;
$$;

alter table public.attendances drop column if exists clock_in_at;
alter table public.attendances drop column if exists clock_out_at;
alter table public.attendances drop column if exists clock_in_loc;
alter table public.attendances drop column if exists clock_out_loc;
alter table public.attendances drop column if exists clock_in_photo;
alter table public.attendances drop column if exists clock_out_photo;

-- Drop every one-row-per-day uniqueness, whatever the deployment named it
-- (PostgreSQL defaults, Supabase-generated and Prisma/Drizzle-style `uq_`
-- names have all been observed). A day now has an `in` row and an `out` row,
-- so any uniqueness on employee/day alone makes clock-out fail with 23505.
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
      and c.relname <> 'attendances_active_day_direction_key'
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

drop index if exists attendances_active_day_direction_key;

create unique index attendances_active_day_direction_key
  on public.attendances (org_id, employee_id, work_date, direction)
  where deleted_at is null;

create index if not exists attendances_org_date_direction_idx
  on public.attendances (org_id, work_date, direction);

-- Daily reporting view over the paired clock events.
create or replace view public.rpt_attendance_daily
with (security_invoker = true) as
select
  a.org_id,
  a.work_date as work_date,
  a.employee_id as employee_id,
  e.employee_no as employee_no,
  e.first_name || ' ' || e.last_name as employee_name,
  coalesce(
    max(a.status) filter (where a.direction = 'in'),
    max(a.status)
  ) as status,
  max(a.occurred_at) filter (where a.direction = 'in') as clock_in_at,
  max(a.occurred_at) filter (where a.direction = 'out') as clock_out_at,
  max(a.late_minutes) as late_minutes,
  max(a.overtime_minutes) as overtime_minutes,
  round(
    extract(epoch from (
      max(a.occurred_at) filter (where a.direction = 'out') -
      max(a.occurred_at) filter (where a.direction = 'in')
    )) / 3600.0,
    2
  ) as hours_worked
from public.attendances a
join public.employees e on e.id = a.employee_id
group by a.org_id, a.work_date, a.employee_id, e.employee_no, e.first_name, e.last_name;
