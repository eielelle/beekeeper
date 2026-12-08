-- Seed default shifts and sample holidays for existing organizations (fixed casts).

-- Default shifts (insert only if an org has no shifts yet)
insert into public.shifts (org_id, name, start_time, end_time, grace_minutes)
select o.id, v.name, v.start_time::time, v.end_time::time, v.grace_minutes
from public.organizations o
cross join (
  values
    ('Day Shift', '08:00', '17:00', 10),
    ('Night Shift', '22:00', '06:00', 10)
) as v(name, start_time, end_time, grace_minutes)
where not exists (
  select 1 from public.shifts s where s.org_id = o.id
);

-- Sample holidays (Philippines 2026) for existing orgs.
insert into public.holidays (org_id, name, holiday_date)
select o.id, v.name, v.holiday_date::date
from public.organizations o
cross join (
  values
    ('New Year''s Day', '2026-01-01'),
    ('Maundy Thursday', '2026-04-02'),
    ('Good Friday', '2026-04-03'),
    ('Araw ng Kagitingan', '2026-04-09'),
    ('Labor Day', '2026-05-01'),
    ('Independence Day', '2026-06-12'),
    ('National Heroes Day', '2026-08-31'),
    ('Bonifacio Day', '2026-11-30'),
    ('Christmas Day', '2026-12-25'),
    ('Rizal Day', '2026-12-30')
) as v(name, holiday_date)
where not exists (
  select 1 from public.holidays h
  where h.org_id = o.id and h.holiday_date = v.holiday_date::date and h.name = v.name
);
