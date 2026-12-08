import type { Metadata } from "next"
import Link from "next/link"

import { PageHeader } from "@/components/panel"
import { Button } from "@/components/ui/button"
import { displayName, requireOrganization } from "@/lib/auth"
import { buildMonthlyAttendanceSheet, type MonthlyAttendanceEmployee } from "@/lib/attendance/monthly-timesheet"

import { MonthlyAttendanceSheet } from "./timesheet-view"

export const metadata: Metadata = { title: "Monthly Employee Attendance Sheet" }

export default async function AttendanceTimesheetPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; year?: string }>
}) {
  const session = await requireOrganization()
  if (!session.can("attendance", "view")) return null

  const params = await searchParams
  const now = new Date()
  const year = Math.min(2100, Math.max(2000, Number(params.year) || now.getFullYear()))
  const month = Math.min(12, Math.max(1, Number(params.month) || now.getMonth() + 1))

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = session.supabase as any
  const orgId = session.profile.org_id
  const monthStart = `${year}-${String(month).padStart(2, "0")}-01`
  const monthEnd = `${year}-${String(month).padStart(2, "0")}-${String(new Date(year, month, 0).getDate()).padStart(2, "0")}`

  const [{ data: employees }, { data: logs }, { data: leaves }, { data: leaveTypes }, { data: holidays }, { data: shifts }, { data: employeeShifts }, { data: schedules }] = await Promise.all([
    db.from("employees").select("id, first_name, last_name, employee_no, department_id, position_id, hire_date, employment_end_date, status").eq("org_id", orgId).order("first_name"),
    db.from("attendances").select("employee_id, work_date, status, direction, occurred_at").eq("org_id", orgId).gte("work_date", monthStart).lte("work_date", monthEnd).limit(10000),
    db.from("leaves").select("employee_id, leave_type_id, start_date, end_date, status").eq("org_id", orgId).in("status", ["approved", "pending", "rejected"]).lte("start_date", monthEnd).gte("end_date", monthStart),
    db.from("leave_types").select("id, is_paid, name").eq("org_id", orgId),
    db.from("holidays").select("holiday_date,is_recurring").eq("org_id", orgId),
    db.from("shifts").select("id, start_time, end_time, grace_minutes").eq("org_id", orgId),
    db.from("employee_shifts").select("employee_id, shift_id, effective_from, effective_to").lte("effective_from", monthEnd),
    db.from("employee_work_schedules").select("employee_id, day_of_week, is_working, shift_id, effective_from, effective_to").eq("org_id", orgId).lte("effective_from", monthEnd),
  ])

  const empRows = (employees ?? []) as any[]
  const deptIds = Array.from(new Set(empRows.map((e) => e.department_id).filter(Boolean)))
  const posIds = Array.from(new Set(empRows.map((e) => e.position_id).filter(Boolean)))
  const [deptRes, posRes] = await Promise.all([
    deptIds.length ? db.from("departments").select("id, name").in("id", deptIds) : Promise.resolve({ data: [] }),
    posIds.length ? db.from("positions").select("id, title").in("id", posIds) : Promise.resolve({ data: [] }),
  ])
  const deptMap = new Map(((deptRes.data ?? []) as any[]).map((d) => [String(d.id), String(d.name ?? "")]))
  const posMap = new Map(((posRes.data ?? []) as any[]).map((p) => [String(p.id), String(p.title ?? "")]))

  const employeesList: MonthlyAttendanceEmployee[] = empRows.map((e) => ({
    id: String(e.id),
    name: `${String(e.first_name ?? "")} ${String(e.last_name ?? "")}`.trim() || String(e.employee_no ?? "Employee"),
    title: e.position_id ? posMap.get(String(e.position_id)) ?? "" : "",
    department: e.department_id ? deptMap.get(String(e.department_id)) ?? "" : "",
    hireDate: e.hire_date ? String(e.hire_date).slice(0, 10) : null,
    employmentEndDate: e.employment_end_date ? String(e.employment_end_date).slice(0, 10) : null,
    status: e.status ? String(e.status) : null,
  }))

  const { rows, monthDays } = buildMonthlyAttendanceSheet({
    employees: employeesList,
    logs: ((logs ?? []) as any[]).map((l) => ({ employee_id: String(l.employee_id), work_date: String(l.work_date), status: l.status ?? null, direction: l.direction ?? null, occurred_at: l.occurred_at ?? null })),
    leaves: ((leaves ?? []) as any[]).map((l) => ({ employee_id: String(l.employee_id), leave_type_id: String(l.leave_type_id), start_date: String(l.start_date), end_date: String(l.end_date), status: String(l.status) })),
    leaveTypes: ((leaveTypes ?? []) as any[]).map((t) => ({ id: String(t.id), is_paid: Boolean(t.is_paid), name: String(t.name ?? "") })),
    holidays: ((holidays ?? []) as any[]).map((h) => ({ holiday_date: String(h.holiday_date), is_recurring: Boolean(h.is_recurring) })),
    shifts: ((shifts ?? []) as any[]).map((s) => ({ id: String(s.id), start_time: String(s.start_time ?? ""), end_time: String(s.end_time ?? ""), grace_minutes: s.grace_minutes == null ? 0 : Number(s.grace_minutes) })),
    employeeShifts: ((employeeShifts ?? []) as any[]).map((s) => ({ employee_id: String(s.employee_id), shift_id: String(s.shift_id), effective_from: String(s.effective_from), effective_to: s.effective_to ? String(s.effective_to) : null })),
    schedules: ((schedules ?? []) as any[]).map((s) => ({ employee_id: String(s.employee_id), day_of_week: Number(s.day_of_week), is_working: Boolean(s.is_working), shift_id: s.shift_id ? String(s.shift_id) : null, effective_from: String(s.effective_from), effective_to: s.effective_to ? String(s.effective_to) : null })),
    year,
    month,
    timeZone: session.organization?.timezone ?? "UTC",
  })

  return (
    <div className="mx-auto w-full max-w-[1800px] px-4 py-6 sm:px-6 lg:py-8">
      <PageHeader
        title="Monthly Employee Attendance Sheet"
        description="Read-only monthly attendance matrix."
        action={
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/attendance" />}>
            Back to attendance
          </Button>
        }
      />
      <div className="mt-6">
        <MonthlyAttendanceSheet
          rows={rows}
          month={month}
          year={year}
          monthDays={monthDays}
          preparedBy={displayName(session.profile)}
          businessName={session.organization?.name ?? "—"}
        />
      </div>
    </div>
  )
}
