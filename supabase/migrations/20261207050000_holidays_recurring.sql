-- Support recurring annual holidays.

alter table public.holidays
  add column if not exists is_recurring boolean not null default false;
