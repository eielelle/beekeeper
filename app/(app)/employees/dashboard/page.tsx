import type { Metadata } from "next"
import Link from "next/link"
import type * as React from "react"
import {
  ArrowRightIcon,
  Building2Icon,
  CalendarClockIcon,
  CalendarDaysIcon,
  Clock3Icon,
  UserCheckIcon,
  UsersIcon,
  UserXIcon,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { requireOrganization } from "@/lib/auth"

import { AttendanceOverviewChart, DepartmentDistributionChart, EmployeeGrowthChart } from "./charts"

export const metadata: Metadata = { title: "Employees Dashboard" }

async function countTable(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  table: string,
  orgId: string,
  filters: Record<string, unknown> = {},
) {
  let query = supabase.from(table).select("id", { count: "exact", head: true }).eq("org_id", orgId)
  for (const [key, value] of Object.entries(filters)) query = query.eq(key, value)
  const { count, error } = await query
  if (error) return null
  return count ?? 0
}

function monthKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
}
function monthLabel(key: string) {
  const [y, m] = key.split("-").map(Number)
  return new Date(y, (m || 1) - 1, 1).toLocaleString([], { month: "short" })
}
function fmtDate(value: string | null | undefined) {
  if (!value) return "—"
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return String(value)
  return d.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })
}
function daysUntil(dateStr: string) {
  const today = new Date(); today.setHours(0,0,0,0)
  const d = new Date(dateStr + "T00:00:00"); d.setHours(0,0,0,0)
  return Math.round((d.getTime() - today.getTime()) / 86400000)
}

function StatCard({ label, value, note, icon: Icon, tone }: { label: string; value: string | number; note: string; icon: any; tone: string }) {
  return (
    <div className="rounded-xl border bg-card p-5 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-muted-foreground">{label}</p>
          <p className="mt-3 text-3xl font-semibold tracking-tight tabular-nums text-foreground">{value}</p>
          <p className="mt-2 text-xs text-muted-foreground">{note}</p>
        </div>
        <div className={`flex size-10 items-center justify-center rounded-lg ${tone}`}>
          <Icon className="size-5" />
        </div>
      </div>
    </div>
  )
}

function WidgetCard({ title, description, action, children }: { title: string; description?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border bg-card shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4">
        <div>
          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
          {description ? <p className="mt-1 text-xs text-muted-foreground">{description}</p> : null}
        </div>
        {action}
      </div>
      <div className="p-5">{children}</div>
    </div>
  )
}

export default async function EmployeeDashboardPage() {
  const session = await requireOrganization()
  if (!session.can("employees", "view")) return null

  const orgId = session.profile.org_id ?? ""
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = session.supabase as any
  const today = new Date().toISOString().slice(0, 10)
  const now = new Date()
  const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`
  const monthEnd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()).padStart(2, "0")}`

  const [
    totalEmployees, activeEmployees, inactiveEmployees,
    presentTodayRes, pendingLeavesRes, approvedLeavesRes, rejectedLeavesRes,
    onLeaveTodayRes, recentLeavesRes, leaveTypesRes,
    employeesRes, departmentsRes, attendanceMonthRes, recentAttendanceRes,
    holidaysRes,
  ] = await Promise.all([
    countTable(supabase, "employees", orgId),
    countTable(supabase, "employees", orgId, { status: "active" }),
    countTable(supabase, "employees", orgId, { status: "inactive" }),
    supabase.from("attendances").select("employee_id,status").eq("org_id", orgId).eq("work_date", today).in("status", ["present", "late", "half_day"]).limit(2000),
    countTable(supabase, "leaves", orgId, { status: "pending" }),
    countTable(supabase, "leaves", orgId, { status: "approved" }),
    countTable(supabase, "leaves", orgId, { status: "rejected" }),
    supabase.from("leaves").select("employee_id").eq("org_id", orgId).eq("status", "approved").lte("start_date", today).gte("end_date", today),
    supabase.from("leaves").select("id,employee_id,leave_type_id,start_date,end_date,days,status,created_at").eq("org_id", orgId).order("created_at", { ascending: false }).limit(6),
    supabase.from("leave_types").select("id,name").eq("org_id", orgId),
    supabase.from("employees").select("id,first_name,last_name,employee_no,department_id,position_id,hire_date,created_at,status").eq("org_id", orgId).order("created_at", { ascending: false }).limit(2000),
    supabase.from("departments").select("id,name").eq("org_id", orgId).order("name"),
    supabase.from("attendances").select("status").eq("org_id", orgId).gte("work_date", monthStart).lte("work_date", monthEnd).limit(5000),
    supabase.from("attendances").select("id,employee_id,work_date,status,direction,occurred_at").eq("org_id", orgId).order("created_at", { ascending: false }).limit(8),
    supabase.from("holidays").select("id,name,holiday_date").eq("org_id", orgId).order("holiday_date", { ascending: true }).limit(500),
  ])

  const employees = ((employeesRes.data ?? []) as any[])
  const departments = ((departmentsRes.data ?? []) as any[])
  const leaveTypes = ((leaveTypesRes.data ?? []) as any[])
  const recentLeaves = ((recentLeavesRes.data ?? []) as any[])
  const recentAttendance = ((recentAttendanceRes.data ?? []) as any[])
  const holidays = ((holidaysRes.data ?? []) as any[])
  const presentToday = new Set(((presentTodayRes.data ?? []) as any[]).map((r) => String(r.employee_id))).size
  const onLeaveToday = new Set(((onLeaveTodayRes.data ?? []) as any[]).map((r) => String(r.employee_id))).size

  const deptName = new Map(departments.map((d: any) => [String(d.id), String(d.name ?? "Unnamed")]))
  const leaveTypeName = new Map(leaveTypes.map((t: any) => [String(t.id), String(t.name ?? "Leave")]))
  const empName = new Map(employees.map((e: any) => [String(e.id), `${String(e.first_name ?? "")} ${String(e.last_name ?? "")}`.trim() || String(e.employee_no ?? "Employee")]))

  const deptCounts = new Map<string, number>()
  for (const e of employees) {
    const name = e.department_id ? (deptName.get(String(e.department_id)) ?? "Unassigned") : "Unassigned"
    deptCounts.set(name, (deptCounts.get(name) ?? 0) + 1)
  }
  const deptData = Array.from(deptCounts.entries()).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 8)

  const attRows = ((attendanceMonthRes.data ?? []) as any[])
  const attMap = new Map<string, number>()
  for (const r of attRows) { const s = String(r.status ?? "unknown"); attMap.set(s, (attMap.get(s) ?? 0) + 1) }
  const attData = [
    { label: "Present", value: (attMap.get("present") ?? 0) + (attMap.get("half_day") ?? 0), color: "#10b981" },
    { label: "Late", value: attMap.get("late") ?? 0, color: "#f59e0b" },
    { label: "Absent", value: attMap.get("absent") ?? 0, color: "#ef4444" },
    { label: "On Leave", value: attMap.get("on_leave") ?? 0, color: "#8b5cf6" },
  ]

  const months: string[] = []
  for (let i = 5; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push(monthKey(d)) }
  const growthMap = new Map(months.map((m) => [m, 0]))
  for (const e of employees) {
    const raw = e.hire_date || e.created_at
    if (!raw) continue
    const d = new Date(String(raw))
    if (Number.isNaN(d.getTime())) continue
    const k = monthKey(d)
    if (growthMap.has(k)) growthMap.set(k, (growthMap.get(k) ?? 0) + 1)
  }
  const growthData = months.map((m) => ({ label: monthLabel(m), count: growthMap.get(m) ?? 0 }))

  const recentEmployees = employees.slice(0, 5)

  const leaveTypeCounts = new Map<string, number>()
  const { data: allLeaveTypeRows } = await supabase.from("leaves").select("leave_type_id").eq("org_id", orgId).limit(2000)
  for (const l of ((allLeaveTypeRows ?? []) as any[])) {
    const name = leaveTypeName.get(String(l.leave_type_id)) ?? "Other"
    leaveTypeCounts.set(name, (leaveTypeCounts.get(name) ?? 0) + 1)
  }
  const leaveTypeData = Array.from(leaveTypeCounts.entries()).map(([name, count]) => ({ name, count })).sort((a,b)=>b.count-a.count).slice(0,6)

  const upcomingHolidays = holidays.filter((h: any) => String(h.holiday_date) >= today).slice(0, 5)
  const nextHoliday = upcomingHolidays[0] as any | undefined
  const nextHolidayDays = nextHoliday ? daysUntil(String(nextHoliday.holiday_date)) : null
  const year = now.getFullYear()
  const holidayMonthCounts = Array.from({ length: 12 }, (_, i) => {
    const m = `${year}-${String(i + 1).padStart(2, "0")}`
    const count = holidays.filter((h: any) => String(h.holiday_date ?? "").startsWith(m)).length
    return { label: new Date(year, i, 1).toLocaleString([], { month: "short" }), count }
  })

  const summaryCards = [
    { label: "Total Employees", value: totalEmployees ?? employees.length, note: "Registered employees", icon: UsersIcon, tone: "bg-blue-50 text-blue-600" },
    { label: "Present Today", value: presentToday, note: "Checked in today", icon: UserCheckIcon, tone: "bg-emerald-50 text-emerald-600" },
    { label: "Pending Leaves", value: pendingLeavesRes ?? 0, note: "Awaiting approval", icon: Clock3Icon, tone: "bg-amber-50 text-amber-600" },
    { label: "Upcoming Holidays", value: upcomingHolidays.length, note: nextHoliday ? `Next: ${fmtDate(String(nextHoliday.holiday_date))}` : "No upcoming holiday", icon: CalendarDaysIcon, tone: "bg-violet-50 text-violet-600" },
  ]

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">People Overview</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-foreground">Employees Dashboard</h1>
          <p className="mt-1 text-sm text-muted-foreground">A unified view of employees, attendance, leaves, and holidays.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/employees" />}>Employees</Button>
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/attendance" />}>Attendance</Button>
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {summaryCards.map((card) => <StatCard key={card.label} {...card} />)}
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-3">
        <WidgetCard title="Employee Overview" description="Workforce status and distribution" action={<Link href="/employees" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">View all <ArrowRightIcon className="size-3.5" /></Link>}>
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-lg bg-muted/40 p-3"><p className="text-[11px] text-muted-foreground">Total</p><p className="mt-1 text-xl font-semibold tabular-nums">{totalEmployees ?? employees.length}</p></div>
            <div className="rounded-lg bg-emerald-50 p-3"><p className="text-[11px] text-emerald-700">Active</p><p className="mt-1 text-xl font-semibold tabular-nums text-emerald-700">{activeEmployees ?? 0}</p></div>
            <div className="rounded-lg bg-amber-50 p-3"><p className="text-[11px] text-amber-700">Inactive</p><p className="mt-1 text-xl font-semibold tabular-nums text-amber-700">{inactiveEmployees ?? 0}</p></div>
          </div>
          <div className="mt-5">
            <p className="mb-3 text-xs font-medium text-muted-foreground">Distribution by department</p>
            <DepartmentDistributionChart data={deptData} />
          </div>
        </WidgetCard>

        <WidgetCard title="Attendance Overview" description="Current month attendance breakdown" action={<Link href="/attendance" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">View all <ArrowRightIcon className="size-3.5" /></Link>}>
          <div className="mb-4 grid grid-cols-2 gap-3">
            {[
              { label: "Present Today", value: presentToday },
              { label: "Absent (Month)", value: attMap.get("absent") ?? 0 },
              { label: "Late (Month)", value: attMap.get("late") ?? 0 },
              { label: "On Leave Today", value: onLeaveToday },
            ].map((s) => (
              <div key={s.label} className="rounded-lg bg-muted/40 p-3">
                <p className="text-[11px] text-muted-foreground">{s.label}</p>
                <p className="mt-1 text-lg font-semibold tabular-nums">{s.value}</p>
              </div>
            ))}
          </div>
          <AttendanceOverviewChart data={attData} />
        </WidgetCard>

        <WidgetCard title="Employee Growth" description="New hires in the last 6 months">
          <EmployeeGrowthChart data={growthData} />
          <div className="mt-5 border-t pt-4">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-xs font-medium text-muted-foreground">Recently added employees</p>
              <Link href="/employees" className="text-xs font-medium text-primary hover:underline">View all</Link>
            </div>
            <div className="space-y-3">
              {recentEmployees.length === 0 ? <p className="text-sm text-muted-foreground">No employees yet.</p> : recentEmployees.map((e: any) => (
                <div key={String(e.id)} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{`${String(e.first_name ?? "")} ${String(e.last_name ?? "")}`.trim() || String(e.employee_no ?? "Employee")}</p>
                    <p className="truncate text-xs text-muted-foreground">{e.department_id ? deptName.get(String(e.department_id)) ?? "—" : "—"}</p>
                  </div>
                  <Badge variant="outline" className="capitalize">{String(e.status ?? "—")}</Badge>
                </div>
              ))}
            </div>
          </div>
        </WidgetCard>
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-2">
        <WidgetCard title="Leaves Overview" description="Requests and leave distribution" action={<Link href="/leaves" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">View all <ArrowRightIcon className="size-3.5" /></Link>}>
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-lg bg-amber-50 p-3"><p className="text-[11px] text-amber-700">Pending</p><p className="mt-1 text-xl font-semibold tabular-nums text-amber-700">{pendingLeavesRes ?? 0}</p></div>
            <div className="rounded-lg bg-emerald-50 p-3"><p className="text-[11px] text-emerald-700">Approved</p><p className="mt-1 text-xl font-semibold tabular-nums text-emerald-700">{approvedLeavesRes ?? 0}</p></div>
            <div className="rounded-lg bg-rose-50 p-3"><p className="text-[11px] text-rose-700">Rejected</p><p className="mt-1 text-xl font-semibold tabular-nums text-rose-700">{rejectedLeavesRes ?? 0}</p></div>
          </div>
          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <div>
              <p className="mb-3 text-xs font-medium text-muted-foreground">Recent leave applications</p>
              <div className="space-y-3">
                {recentLeaves.length === 0 ? <p className="text-sm text-muted-foreground">No leave applications yet.</p> : recentLeaves.slice(0,5).map((l: any) => (
                  <div key={String(l.id)} className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{empName.get(String(l.employee_id)) ?? "Employee"}</p>
                      <p className="truncate text-xs text-muted-foreground">{leaveTypeName.get(String(l.leave_type_id)) ?? "Leave"} · {fmtDate(l.start_date)}</p>
                    </div>
                    <Badge variant="outline" className="capitalize">{String(l.status ?? "—")}</Badge>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-3 text-xs font-medium text-muted-foreground">Leave type distribution</p>
              {leaveTypeData.length === 0 ? <p className="text-sm text-muted-foreground">No leave data yet.</p> : <DepartmentDistributionChart data={leaveTypeData} />}
            </div>
          </div>
        </WidgetCard>

        <WidgetCard title="Holidays" description="Upcoming holidays and calendar overview" action={<Link href="/attendance/holidays" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">View all <ArrowRightIcon className="size-3.5" /></Link>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg bg-violet-50 p-4">
              <p className="text-[11px] font-medium uppercase tracking-wide text-violet-700">Next holiday</p>
              {nextHoliday ? (
                <>
                  <p className="mt-2 text-lg font-semibold text-foreground">{String(nextHoliday.name ?? "Holiday")}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{fmtDate(String(nextHoliday.holiday_date))}</p>
                  <p className="mt-3 text-2xl font-semibold tabular-nums text-violet-700">{nextHolidayDays === 0 ? "Today" : `${nextHolidayDays} day${nextHolidayDays === 1 ? "" : "s"}`}</p>
                  <p className="text-xs text-muted-foreground">countdown</p>
                </>
              ) : <p className="mt-2 text-sm text-muted-foreground">No upcoming holidays.</p>}
            </div>
            <div>
              <p className="mb-3 text-xs font-medium text-muted-foreground">Upcoming holidays</p>
              <div className="space-y-3">
                {upcomingHolidays.length === 0 ? <p className="text-sm text-muted-foreground">No upcoming holidays.</p> : upcomingHolidays.map((h: any) => (
                  <div key={String(h.id)} className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{String(h.name ?? "Holiday")}</p>
                      <p className="text-xs text-muted-foreground">{fmtDate(String(h.holiday_date))}</p>
                    </div>
                    <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{daysUntil(String(h.holiday_date))}d</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="mt-5 border-t pt-4">
            <p className="mb-3 text-xs font-medium text-muted-foreground">Monthly holiday overview ({year})</p>
            <div className="grid grid-cols-6 gap-2 sm:grid-cols-12">
              {holidayMonthCounts.map((m) => (
                <div key={m.label} className="rounded-lg bg-muted/40 px-2 py-2 text-center">
                  <p className="text-[10px] text-muted-foreground">{m.label}</p>
                  <p className="mt-1 text-sm font-semibold tabular-nums">{m.count}</p>
                </div>
              ))}
            </div>
          </div>
        </WidgetCard>
      </div>

      <div className="mt-6">
        <WidgetCard title="Recent Attendance Records" description="Latest attendance activity across employees" action={<Link href="/attendance" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">View all <ArrowRightIcon className="size-3.5" /></Link>}>
          {recentAttendance.length === 0 ? (
            <p className="text-sm text-muted-foreground">No attendance records yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="pb-3 pr-4 font-medium">Employee</th>
                    <th className="pb-3 pr-4 font-medium">Date</th>
                    <th className="pb-3 pr-4 font-medium">Status</th>
                    <th className="pb-3 font-medium">Time</th>
                  </tr>
                </thead>
                <tbody>
                  {recentAttendance.map((r: any) => (
                    <tr key={String(r.id)} className="border-b last:border-0">
                      <td className="py-3 pr-4 font-medium">{empName.get(String(r.employee_id)) ?? "Employee"}</td>
                      <td className="py-3 pr-4 text-muted-foreground">{fmtDate(String(r.work_date ?? ""))}</td>
                      <td className="py-3 pr-4"><Badge variant="outline" className="capitalize">{String(r.status ?? "—").replace("_", " ")}</Badge></td>
                      <td className="py-3 text-muted-foreground">{r.occurred_at ? new Date(String(r.occurred_at)).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </WidgetCard>
      </div>
    </div>
  )
}
