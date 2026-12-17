import { dateInTimeZone } from "@/lib/dashboard"

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const ISO_MONTH_RE = /^\d{4}-\d{2}$/

function isValidCalendarDate(dateStr: string): boolean {
  if (!ISO_DATE_RE.test(dateStr)) return false
  const [year, month, day] = dateStr.split("-").map(Number)
  const parsed = new Date(Date.UTC(year, month - 1, day))
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  )
}

function isEmptyInput(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === "string" && value.trim() === "")
}

/**
 * Operations-only validation rules for `visit_plans` and `visits`.
 * Other modules are untouched.
 */
export function validateOperationsValues(
  entityKey: string,
  rawValues: Record<string, unknown>,
  data: Record<string, unknown>,
  options: { isCreate: boolean; timeZone?: string },
) {
  if (entityKey !== "visit_plans" && entityKey !== "visits") return

  const today = dateInTimeZone(new Date(), options.timeZone || "UTC")

  if (entityKey === "visit_plans") {
    const rawMonth = rawValues.plan_month
    const monthValue = data.plan_month

    if (rawMonth !== undefined && isEmptyInput(rawMonth)) {
      throw new Error("Plan Month is required.")
    }

    if (monthValue !== undefined && monthValue !== null) {
      let normalized = String(monthValue).trim()
      if (ISO_MONTH_RE.test(normalized)) normalized = `${normalized}-01`
      if (!isValidCalendarDate(normalized)) {
        throw new Error("Plan Month must be a valid date (YYYY-MM-01).")
      }
      if (!normalized.endsWith("-01")) {
        throw new Error("Plan Month must be the first day of the coverage month (YYYY-MM-01).")
      }
      if (options.isCreate && normalized < `${today.slice(0, 7)}-01`) {
        throw new Error("Plan Month cannot be in the past.")
      }
      data.plan_month = normalized
    }
    return
  }

  // entityKey === "visits"
  const rawPlannedDate = rawValues.planned_date
  const plannedDate = data.planned_date

  if (options.isCreate && isEmptyInput(plannedDate)) {
    throw new Error("Planned Date is required.")
  }
  if (!options.isCreate && rawPlannedDate !== undefined && isEmptyInput(rawPlannedDate)) {
    throw new Error("Planned Date is required.")
  }

  if (plannedDate !== undefined && plannedDate !== null) {
    const dateStr = String(plannedDate).trim().slice(0, 10)
    if (!isValidCalendarDate(dateStr)) {
      throw new Error("Planned Date must be a valid date (YYYY-MM-DD).")
    }
    if (options.isCreate && dateStr < today) {
      throw new Error("Planned Date cannot be in the past.")
    }
    data.planned_date = dateStr
  }

  const checkIn = data.check_in_at
  const checkOut = data.check_out_at
  const hasCheckIn = !isEmptyInput(checkIn)
  const hasCheckOut = !isEmptyInput(checkOut)

  if (hasCheckIn && Number.isNaN(Date.parse(String(checkIn)))) {
    throw new Error("Check In At must be a valid date and time.")
  }
  if (hasCheckOut && Number.isNaN(Date.parse(String(checkOut)))) {
    throw new Error("Check Out At must be a valid date and time.")
  }
  if (hasCheckOut && !hasCheckIn && (options.isCreate || rawValues.check_in_at !== undefined)) {
    throw new Error("Check Out time requires a Check In time.")
  }
  if (hasCheckIn && hasCheckOut && Date.parse(String(checkOut)) < Date.parse(String(checkIn))) {
    throw new Error("Check Out time must be after Check In time.")
  }
}

export function formatOperationsDbError(table: string, message: string): string {
  if (table === "visits" && message.includes("ck_visits_checkout_order")) {
    return "Check Out time must be after Check In time."
  }
  return message
}
