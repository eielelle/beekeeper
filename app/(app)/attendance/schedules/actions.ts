"use server"

import { revalidatePath } from "next/cache"
import { requireSession } from "@/lib/auth"

export type ScheduleEmployee = { id: string; name: string; employeeNo: string }
export type ScheduleShift = { id: string; name: string }

export type DaySchedule = {
  day_of_week: number
  is_working: boolean
  shift_id: string | null
}

export async function loadScheduleFormData(employeeId?: string) {
  const session = await requireSession()
  if (!session.can("attendance", "view")) return { error: "No access." }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = session.supabase as any
  const orgId = session.profile.org_id

  const [{ data: employees, error: empErr }, { data: shifts, error: shiftErr }] = await Promise.all([
    db.from("employees").select("id, employee_no, first_name, last_name").eq("org_id", orgId).order("first_name").limit(500),
    db.from("shifts").select("id, name").eq("org_id", orgId).order("name"),
  ])
  if (empErr) return { error: empErr.message }
  if (shiftErr) return { error: shiftErr.message }

  let days: DaySchedule[] = [0,1,2,3,4,5,6].map((d) => ({ day_of_week: d, is_working: d >= 1 && d <= 5, shift_id: null }))
  let effectiveFrom = new Date().toISOString().slice(0, 10)
  let effectiveTo: string | null = null

  if (employeeId) {
    const { data: existing } = await db
      .from("employee_work_schedules")
      .select("day_of_week, is_working, shift_id, effective_from, effective_to")
      .eq("org_id", orgId)
      .eq("employee_id", employeeId)
      .order("effective_from", { ascending: false })
      .limit(50)

    const rows = (existing ?? []) as any[]
    if (rows.length) {
      // Use the latest effective_from set
      const latestFrom = String(rows[0].effective_from).slice(0, 10)
      const latestRows = rows.filter((r) => String(r.effective_from).slice(0, 10) === latestFrom)
      effectiveFrom = latestFrom
      effectiveTo = latestRows[0].effective_to ? String(latestRows[0].effective_to).slice(0, 10) : null
      days = [0,1,2,3,4,5,6].map((d) => {
        const found = latestRows.find((r) => Number(r.day_of_week) === d)
        return {
          day_of_week: d,
          is_working: found ? Boolean(found.is_working) : false,
          shift_id: found?.shift_id ? String(found.shift_id) : null,
        }
      })
    }
  }

  return {
    employees: ((employees ?? []) as any[]).map((e) => ({
      id: String(e.id),
      employeeNo: String(e.employee_no ?? ""),
      name: `${String(e.first_name ?? "")} ${String(e.last_name ?? "")}`.trim() || String(e.employee_no ?? "Employee"),
    })) as ScheduleEmployee[],
    shifts: ((shifts ?? []) as any[]).map((s) => ({ id: String(s.id), name: String(s.name ?? "") })) as ScheduleShift[],
    days,
    effectiveFrom,
    effectiveTo,
  }
}

export async function saveEmployeeWorkSchedule(input: {
  employeeId: string
  effectiveFrom: string
  effectiveTo: string | null
  days: DaySchedule[]
}) {
  const session = await requireSession()
  if (!session.can("attendance", "create") && !session.can("attendance", "update")) {
    return { ok: false, error: "You don't have permission to manage work schedules." }
  }
  if (!input.employeeId) return { ok: false, error: "Select an employee." }
  if (!input.effectiveFrom) return { ok: false, error: "Effective from date is required." }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = session.supabase as any
  const orgId = session.profile.org_id

  // Replace the schedule set for this employee + effective_from.
  const { error: delErr } = await db
    .from("employee_work_schedules")
    .delete()
    .eq("org_id", orgId)
    .eq("employee_id", input.employeeId)
    .eq("effective_from", input.effectiveFrom)
  if (delErr) return { ok: false, error: delErr.message }

  const rows = input.days.map((d) => ({
    org_id: orgId,
    employee_id: input.employeeId,
    day_of_week: d.day_of_week,
    is_working: Boolean(d.is_working),
    shift_id: d.is_working ? (d.shift_id || null) : null,
    effective_from: input.effectiveFrom,
    effective_to: input.effectiveTo || null,
  }))

  const { error: insErr } = await db.from("employee_work_schedules").insert(rows)
  if (insErr) return { ok: false, error: insErr.message }

  revalidatePath("/attendance/schedules")
  revalidatePath("/attendance/timesheet")
  return { ok: true }
}
