"use client"

import * as React from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { DownloadIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { AttendanceCode, MonthlySheetRow } from "@/lib/attendance/monthly-timesheet"

const CODE_META: Record<Exclude<AttendanceCode, "">, { label: string; bg: string; text: string; cell: string }> = {
  Y: { label: "Present / Attended", bg: "bg-teal-600", text: "text-white", cell: "bg-teal-100 text-teal-900 dark:bg-teal-950 dark:text-teal-200" },
  P: { label: "Sick Leave / PTO (Approved)", bg: "bg-blue-600", text: "text-white", cell: "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200" },
  U: { label: "Unpaid Leave (Approved)", bg: "bg-orange-500", text: "text-white", cell: "bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200" },
  L: { label: "Leave (Unapproved/Pending)", bg: "bg-violet-500", text: "text-white", cell: "bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-200" },
  N: { label: "No Show / No Call", bg: "bg-gray-700", text: "text-white", cell: "bg-gray-200 text-gray-900 dark:bg-gray-800 dark:text-gray-100" },
  H: { label: "Holiday", bg: "bg-yellow-400", text: "text-yellow-950", cell: "bg-yellow-100 text-yellow-900 dark:bg-yellow-950 dark:text-yellow-200" },
  R: { label: "Rest Day / Non-Working Day", bg: "bg-slate-400", text: "text-slate-950", cell: "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200" },
}

function pad2(n: number) { return String(n).padStart(2, "0") }

export function MonthlyAttendanceSheet({
  rows,
  month,
  year,
  monthDays,
  preparedBy,
  businessName,
}: {
  rows: MonthlySheetRow[]
  month: number
  year: number
  monthDays: number
  preparedBy: string
  businessName: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [employeeFilter, setEmployeeFilter] = React.useState("all")
  const [departmentFilter, setDepartmentFilter] = React.useState("all")

  const departments = React.useMemo(
    () => Array.from(new Set(rows.map((r) => r.employee.department).filter(Boolean))).sort((a, b) => a.localeCompare(b)),
    [rows],
  )

  const visibleRows = React.useMemo(() => {
    return rows.filter((r) => {
      if (employeeFilter !== "all" && r.employee.id !== employeeFilter) return false
      if (departmentFilter !== "all" && r.employee.department !== departmentFilter) return false
      return true
    })
  }, [rows, employeeFilter, departmentFilter])

  const monthLabel = new Date(year, month - 1, 1).toLocaleDateString([], { month: "long", year: "numeric" })
  const years = Array.from({ length: 7 }, (_, i) => new Date().getFullYear() - 3 + i)
  const months = Array.from({ length: 12 }, (_, i) => ({ value: i + 1, label: new Date(2000, i, 1).toLocaleString([], { month: "long" }) }))

  function setMonthYear(nextMonth: number, nextYear: number) {
    const params = new URLSearchParams(searchParams.toString())
    params.set("month", String(nextMonth))
    params.set("year", String(nextYear))
    router.push(`${pathname}?${params.toString()}`)
  }

  function exportExcel() {
    const headers = ["Employee Name", "Employee Title", "Department Name", ...Array.from({ length: monthDays }, (_, i) => String(i + 1)), "Total Attended", "Total Sick/PTO (Approved)", "Total Unpaid Leave (Approved)", "Total Leave (Unapproved)", "Total Holidays", "Total Rest Days", "Total No Show/No Call", "Attendance %"]
    const escape = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`
    const lines = [
      ["MONTHLY EMPLOYEE ATTENDANCE SHEET"].map(escape).join(","),
      [`Business Name: ${businessName}`, `Prepared By: ${preparedBy}`, `Month/Year: ${monthLabel}`].map(escape).join(","),
      [],
      headers.map(escape).join(","),
      ...visibleRows.flatMap((r) => {
        const dataRow = [r.employee.name, r.employee.title, r.employee.department, ...r.codes.map((c) => c || ""), r.attended, r.sick, r.unpaid, r.unapprovedLeave, r.holiday, r.restDay, r.noShow, r.pct === null ? "N/A" : `${r.pct.toFixed(1)}%`].map(escape).join(",")
        const totalsRow = ["REPORT TOTALS", "", "", ...Array(monthDays).fill(""), `Attended: ${r.attended}`, `Sick/PTO: ${r.sick}`, `Unpaid: ${r.unpaid}`, `Unapproved Leave: ${r.unapprovedLeave}`, `Holiday: ${r.holiday}`, `Rest Day: ${r.restDay}`, `No Show: ${r.noShow}`, r.pct === null ? "N/A" : `${r.pct.toFixed(1)}%`].map(escape).join(",")
        return [dataRow, totalsRow]
      }),
    ]
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `monthly-attendance-${year}-${pad2(month)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const stickyName = "sticky left-0 z-20 bg-background"
  const stickyTitle = "sticky left-[180px] z-20 bg-background"
  const stickyDept = "sticky left-[340px] z-20 bg-background"
  const stickyNameHead = "sticky left-0 z-30 bg-muted"
  const stickyTitleHead = "sticky left-[180px] z-30 bg-muted"
  const stickyDeptHead = "sticky left-[340px] z-30 bg-muted"

  return (
    <div className="space-y-4">
      <div className="rounded-lg border bg-card p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Month</label>
            <select value={month} onChange={(e) => setMonthYear(Number(e.target.value), year)} className="h-9 rounded-md border border-input bg-transparent px-3 text-xs text-foreground [color-scheme:light] dark:[color-scheme:dark]">
              {months.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Year</label>
            <select value={year} onChange={(e) => setMonthYear(month, Number(e.target.value))} className="h-9 rounded-md border border-input bg-transparent px-3 text-xs text-foreground [color-scheme:light] dark:[color-scheme:dark]">
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
          <div className="min-w-[200px]">
            <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Employee</label>
            <select value={employeeFilter} onChange={(e) => setEmployeeFilter(e.target.value)} className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-xs text-foreground [color-scheme:light] dark:[color-scheme:dark]">
              <option value="all">All employees</option>
              {rows.map((r) => <option key={r.employee.id} value={r.employee.id}>{r.employee.name}</option>)}
            </select>
          </div>
          <div className="min-w-[180px]">
            <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Department</label>
            <select value={departmentFilter} onChange={(e) => setDepartmentFilter(e.target.value)} className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-xs text-foreground [color-scheme:light] dark:[color-scheme:dark]">
              <option value="all">All departments</option>
              {departments.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div className="ml-auto">
            <Button variant="outline" size="sm" onClick={exportExcel}>
              <DownloadIcon />
              Export to Excel
            </Button>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border bg-card text-card-foreground shadow-sm">
        <div className="border-b border-border bg-muted px-5 py-4">
          <div className="text-center">
            <h2 className="text-lg font-bold tracking-wide text-foreground">MONTHLY EMPLOYEE ATTENDANCE SHEET</h2>
          </div>
          <div className="mt-4 grid gap-2 text-xs text-muted-foreground sm:grid-cols-3">
            <div><span className="font-semibold">Prepared By:</span> {preparedBy}</div>
            <div><span className="font-semibold">Month and Year:</span> {monthLabel}</div>
            <div><span className="font-semibold">Business Name:</span> {businessName}</div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px]">
            <span className="font-semibold text-foreground">Legend:</span>
            {(Object.keys(CODE_META) as Array<Exclude<AttendanceCode, "">>).map((code) => (
              <span key={code} className="inline-flex items-center gap-1.5">
                <span className={cn("inline-flex h-5 min-w-5 items-center justify-center rounded-sm px-1 font-bold", CODE_META[code].bg, CODE_META[code].text)}>{code}</span>
                <span className="text-muted-foreground">{CODE_META[code].label}</span>
              </span>
            ))}
          </div>
        </div>

        <div className="overflow-auto">
          <table className="w-full min-w-[1400px] border-collapse text-[11px]">
            <thead>
              <tr>
                <th className={cn("border border-border px-2 py-2 text-left font-semibold text-foreground min-w-[180px]", stickyNameHead)}>Employee Name</th>
                <th className={cn("border border-border px-2 py-2 text-left font-semibold text-foreground min-w-[160px]", stickyTitleHead)}>Employee Title</th>
                <th className={cn("border border-border px-2 py-2 text-left font-semibold text-foreground min-w-[160px]", stickyDeptHead)}>Department Name</th>
                {Array.from({ length: monthDays }, (_, i) => i + 1).map((d) => (
                  <th key={d} className="border border-border bg-muted px-1 py-2 text-center font-semibold text-foreground min-w-[32px]">{d}</th>
                ))}
                <th className="border border-border bg-muted px-2 py-2 text-center font-semibold text-foreground min-w-[70px]">Attended</th>
                <th className="border border-border bg-muted px-2 py-2 text-center font-semibold text-foreground min-w-[70px]">Sick/PTO</th>
                <th className="border border-border bg-muted px-2 py-2 text-center font-semibold text-foreground min-w-[70px]">Unpaid</th>
                <th className="border border-border bg-muted px-2 py-2 text-center font-semibold text-foreground min-w-[74px]">Unapproved Leave</th>
                <th className="border border-border bg-muted px-2 py-2 text-center font-semibold text-foreground min-w-[70px]">Holidays</th>
                <th className="border border-border bg-muted px-2 py-2 text-center font-semibold text-foreground min-w-[70px]">Rest Days</th>
                <th className="border border-border bg-muted px-2 py-2 text-center font-semibold text-foreground min-w-[70px]">No Show</th>
                <th className="border border-border bg-muted px-2 py-2 text-center font-semibold text-foreground min-w-[80px]">Attendance %</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={3 + monthDays + 8} className="border border-border px-4 py-10 text-center text-muted-foreground">No employees found for the selected filters.</td>
                </tr>
              ) : visibleRows.map((r) => (
                <React.Fragment key={r.employee.id}>
                  <tr>
                    <td className={cn("border border-border px-2 py-1.5 font-medium text-foreground", stickyName)}>{r.employee.name}</td>
                    <td className={cn("border border-border px-2 py-1.5 text-muted-foreground", stickyTitle)}>{r.employee.title || "-"}</td>
                    <td className={cn("border border-border px-2 py-1.5 text-muted-foreground", stickyDept)}>{r.employee.department || "-"}</td>
                    {r.codes.map((code, i) => (
                      <td key={i} className={cn("border border-border px-1 py-1.5 text-center font-semibold", code ? CODE_META[code].cell : "bg-background text-muted-foreground")}>
                        {code || ""}
                      </td>
                    ))}
                    <td className="border border-border bg-muted/50 px-2 py-1.5 text-center font-semibold text-foreground">{r.attended}</td>
                    <td className="border border-border bg-muted/50 px-2 py-1.5 text-center font-semibold text-foreground">{r.sick}</td>
                    <td className="border border-border bg-muted/50 px-2 py-1.5 text-center font-semibold text-foreground">{r.unpaid}</td>
                    <td className="border border-border bg-muted/50 px-2 py-1.5 text-center font-semibold text-foreground">{r.unapprovedLeave}</td>
                    <td className="border border-border bg-muted/50 px-2 py-1.5 text-center font-semibold text-foreground">{r.holiday}</td>
                    <td className="border border-border bg-muted/50 px-2 py-1.5 text-center font-semibold text-foreground">{r.restDay}</td>
                    <td className="border border-border bg-muted/50 px-2 py-1.5 text-center font-semibold text-foreground">{r.noShow}</td>
                    <td className="border border-border bg-muted/50 px-2 py-1.5 text-center font-semibold text-foreground">{r.pct === null ? "N/A" : `${r.pct.toFixed(1)}%`}</td>
                  </tr>
                  <tr className="bg-muted/50">
                    <td className={cn("border border-border bg-muted px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-foreground", stickyName)}>Report Totals</td>
                    <td className={cn("border border-border bg-muted px-2 py-1 text-[10px] text-muted-foreground", stickyTitle)}>{r.employee.name}</td>
                    <td className={cn("border border-border bg-muted px-2 py-1 text-[10px] text-muted-foreground", stickyDept)}>{r.employee.department || "-"}</td>
                    <td colSpan={monthDays} className="border border-border px-2 py-1 text-[10px] text-muted-foreground">
                      <span className="mr-3">Attended: <strong className="text-foreground">{r.attended}</strong></span>
                      <span className="mr-3">Sick/PTO: <strong className="text-foreground">{r.sick}</strong></span>
                      <span className="mr-3">Unpaid: <strong className="text-foreground">{r.unpaid}</strong></span>
                      <span className="mr-3">Unapproved Leave: <strong className="text-foreground">{r.unapprovedLeave}</strong></span>
                      <span className="mr-3">Holidays: <strong className="text-foreground">{r.holiday}</strong></span>
                      <span className="mr-3">Rest Days: <strong className="text-foreground">{r.restDay}</strong></span>
                      <span className="mr-3">No Show: <strong className="text-foreground">{r.noShow}</strong></span>
                    </td>
                    <td className="border border-border px-2 py-1 text-center text-[10px] font-semibold text-foreground">{r.attended}</td>
                    <td className="border border-border px-2 py-1 text-center text-[10px] font-semibold text-foreground">{r.sick}</td>
                    <td className="border border-border px-2 py-1 text-center text-[10px] font-semibold text-foreground">{r.unpaid}</td>
                    <td className="border border-border px-2 py-1 text-center text-[10px] font-semibold text-foreground">{r.unapprovedLeave}</td>
                    <td className="border border-border px-2 py-1 text-center text-[10px] font-semibold text-foreground">{r.holiday}</td>
                    <td className="border border-border px-2 py-1 text-center text-[10px] font-semibold text-foreground">{r.restDay}</td>
                    <td className="border border-border px-2 py-1 text-center text-[10px] font-semibold text-foreground">{r.noShow}</td>
                    <td className="border border-border px-2 py-1 text-center text-[10px] font-semibold text-foreground">{r.pct === null ? "N/A" : `${r.pct.toFixed(1)}%`}</td>
                  </tr>
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
