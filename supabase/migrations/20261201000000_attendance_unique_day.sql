-- One attendance record per employee per calendar day.
-- The mobile API looks up a row by (org_id, employee_id, work_date) before
-- inserting, so this index turns a race or a replayed offline mutation into a
-- no-op instead of a duplicate row.
create unique index if not exists attendances_org_employee_work_date_key
  on public.attendances (org_id, employee_id, work_date);
