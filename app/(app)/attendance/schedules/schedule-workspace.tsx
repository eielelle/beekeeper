"use client"

import * as React from "react"
import { toast } from "sonner"
import { LoaderCircleIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { loadScheduleFormData, saveEmployeeWorkSchedule, type DaySchedule, type ScheduleEmployee, type ScheduleShift } from "./actions"

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
const DEFAULT_DAYS: DaySchedule[] = [0,1,2,3,4,5,6].map((d) => ({ day_of_week: d, is_working: d >= 1 && d <= 5, shift_id: null }))

export function ScheduleWorkspace({ canManage = true }: { canManage?: boolean }) {
  const [employees, setEmployees] = React.useState<ScheduleEmployee[]>([])
  const [shifts, setShifts] = React.useState<ScheduleShift[]>([])
  const [employeeId, setEmployeeId] = React.useState("")
  const [effectiveFrom, setEffectiveFrom] = React.useState(() => new Date().toISOString().slice(0, 10))
  const [effectiveTo, setEffectiveTo] = React.useState("")
  const [days, setDays] = React.useState<DaySchedule[]>(DEFAULT_DAYS)
  const [loading, setLoading] = React.useState(true)
  const [saving, startSaving] = React.useTransition()

  React.useEffect(() => {
    void (async () => {
      setLoading(true)
      const res = await loadScheduleFormData()
      if (res.error) toast.error(res.error)
      setEmployees(res.employees ?? [])
      setShifts(res.shifts ?? [])
      if (res.days) setDays(res.days)
      if (res.effectiveFrom) setEffectiveFrom(res.effectiveFrom)
      setEffectiveTo(res.effectiveTo ?? "")
      setLoading(false)
    })()
  }, [])

  async function onEmployeeChange(nextId: string) {
    setEmployeeId(nextId)
    if (!nextId) {
      setDays(DEFAULT_DAYS)
      return
    }
    setLoading(true)
    const res = await loadScheduleFormData(nextId)
    if (res.error) toast.error(res.error)
    if (res.days) setDays(res.days)
    if (res.effectiveFrom) setEffectiveFrom(res.effectiveFrom)
    setEffectiveTo(res.effectiveTo ?? "")
    setLoading(false)
  }

  function setDay(dayOfWeek: number, patch: Partial<DaySchedule>) {
    setDays((current) => current.map((d) => d.day_of_week === dayOfWeek ? { ...d, ...patch } : d))
  }

  function applyPreset(preset: "mon-fri" | "mon-sat" | "all" | "clear") {
    setDays((current) => current.map((d) => {
      const working =
        preset === "clear" ? false :
        preset === "all" ? true :
        preset === "mon-sat" ? d.day_of_week >= 1 && d.day_of_week <= 6 :
        d.day_of_week >= 1 && d.day_of_week <= 5
      return { ...d, is_working: working, shift_id: working ? d.shift_id : null }
    }))
  }

  function applyShiftToWorking(shiftId: string) {
    setDays((current) => current.map((d) => d.is_working ? { ...d, shift_id: shiftId || null } : d))
  }

  function save() {
    if (!employeeId) { toast.error("Select an employee first."); return }
    startSaving(async () => {
      const result = await saveEmployeeWorkSchedule({
        employeeId,
        effectiveFrom,
        effectiveTo: effectiveTo || null,
        days,
      })
      if (!result.ok) {
        toast.error(result.error ?? "Could not save work schedule.")
        return
      }
      toast.success("Work schedule saved.")
    })
  }

  const selectedShiftForAll = ""

  return (
    <div className="space-y-4">
      <section className="rounded-lg border bg-card">
        <div className="border-b px-5 py-4">
          <h2 className="text-sm font-medium">Employee Schedule Setup</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">Set working/rest days for an employee in one save (no need to add days one by one).</p>
        </div>
        <div className="grid gap-4 p-5 md:grid-cols-3">
          <div className="md:col-span-1">
            <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Employee</label>
            <select value={employeeId} onChange={(e) => void onEmployeeChange(e.target.value)} className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-xs">
              <option value="">Select employee...</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.employeeNo})</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Effective From</label>
            <input type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-xs" />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Effective To (optional)</label>
            <input type="date" value={effectiveTo} onChange={(e) => setEffectiveTo(e.target.value)} className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-xs" />
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-lg border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
          <div>
            <h2 className="text-sm font-medium">Weekly Days</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Choose which days are working days. You can also assign a shift per day.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => applyPreset("mon-fri")}>Mon–Fri</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => applyPreset("mon-sat")}>Mon–Sat</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => applyPreset("all")}>All Days</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => applyPreset("clear")}>Clear</Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-b bg-muted/10 px-5 py-3">
          <label className="text-[11px] font-medium text-muted-foreground">Apply shift to all working days</label>
          <select
            defaultValue={selectedShiftForAll}
            onChange={(e) => applyShiftToWorking(e.target.value)}
            className="h-8 rounded-md border border-input bg-transparent px-2 text-xs"
          >
            <option value="">No shift / keep none</option>
            {shifts.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-xs">
            <thead>
              <tr className="bg-muted/30 text-left">
                <th className="border-b px-4 py-2 font-medium text-muted-foreground">Day</th>
                <th className="border-b px-4 py-2 font-medium text-muted-foreground">Working</th>
                <th className="border-b px-4 py-2 font-medium text-muted-foreground">Shift (optional)</th>
                <th className="border-b px-4 py-2 font-medium text-muted-foreground">Result</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={4} className="px-4 py-10 text-center text-muted-foreground"><span className="inline-flex items-center gap-2"><LoaderCircleIcon className="size-4 animate-spin" />Loading...</span></td></tr>
              ) : days.map((day) => (
                <tr key={day.day_of_week} className="border-b last:border-b-0">
                  <td className="px-4 py-3 font-medium">{DAY_NAMES[day.day_of_week]}</td>
                  <td className="px-4 py-3">
                    <label className="inline-flex items-center gap-2">
                      <input type="checkbox" checked={day.is_working} onChange={(e) => setDay(day.day_of_week, { is_working: e.target.checked, shift_id: e.target.checked ? day.shift_id : null })} className="size-4 accent-[var(--primary)]" />
                      <span className="text-muted-foreground">{day.is_working ? "Working day" : "Rest day"}</span>
                    </label>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={day.shift_id ?? ""}
                      onChange={(e) => setDay(day.day_of_week, { shift_id: e.target.value || null })}
                      disabled={!day.is_working}
                      className="h-8 w-full max-w-[260px] rounded-md border border-input bg-transparent px-2 text-xs disabled:opacity-50"
                    >
                      <option value="">No specific shift</option>
                      {shifts.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <span className={cn("inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium", day.is_working ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700")}>
                      {day.is_working ? "Working" : "Rest / Non-working"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between gap-3 border-t px-5 py-4">
          <p className="text-[11px] text-muted-foreground">Saving creates/updates all 7 day rules for the selected employee and effective date.</p>
          <Button size="sm" onClick={save} disabled={saving || loading || !employeeId || !canManage}>
            {saving ? <LoaderCircleIcon className="animate-spin" /> : null}
            Save Work Schedule
          </Button>
        </div>
      </section>
    </div>
  )
}
