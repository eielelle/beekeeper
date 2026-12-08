export type AttendanceCode = "Y" | "P" | "U" | "N" | "H" | "R" | "L" | ""

export type MonthlyAttendanceEmployee = {
  id: string
  name: string
  title: string
  department: string
  hireDate: string | null
  employmentEndDate: string | null
  status: string | null
}

export type AttendanceLog = {
  employee_id: string
  work_date: string
  status: string | null
  direction: string | null
  occurred_at: string | null
}

export type LeaveRow = {
  employee_id: string
  leave_type_id: string
  start_date: string
  end_date: string
  status: string
}

export type LeaveTypeRow = { id: string; is_paid: boolean; name: string }
export type HolidayRow = { holiday_date: string; is_recurring?: boolean }
export type ShiftRow = { id: string; start_time: string; end_time: string; grace_minutes: number | null }
export type EmployeeShiftRow = { employee_id: string; shift_id: string; effective_from: string; effective_to: string | null }
export type WorkScheduleRow = { employee_id: string; day_of_week: number; is_working: boolean; shift_id: string | null; effective_from: string; effective_to: string | null }

export type MonthlySheetRow = {
  employee: MonthlyAttendanceEmployee
  codes: AttendanceCode[]
  attended: number
  sick: number
  unpaid: number
  holiday: number
  restDay: number
  unapprovedLeave: number
  noShow: number
  pct: number | null
}

function pad2(n: number) { return String(n).padStart(2, "0") }
function ymd(d: Date) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}` }
function daysInMonth(year: number, month: number) { return new Date(year, month, 0).getDate() }

function parseTimeToMinutes(value: string | null | undefined) {
  if (!value) return null
  const m = String(value).trim().match(/^(\d{1,2}):(\d{2})/)
  if (!m) return null
  const hh = Number(m[1]); const mm = Number(m[2])
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null
  return hh * 60 + mm
}

function getZonedParts(date: Date, timeZone: string) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  })
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]))
  return {
    ymd: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  }
}

function isShiftEnded(params: { dateStr: string; shift: ShiftRow | null; timeZone: string; now: Date }) {
  const { dateStr, shift, timeZone, now } = params
  const nowZ = getZonedParts(now, timeZone)
  if (nowZ.ymd < dateStr) return false
  // If no shift info, treat past day as ended; current day as ended only at end of day.
  if (!shift) return nowZ.ymd > dateStr

  const start = parseTimeToMinutes(shift.start_time)
  const end = parseTimeToMinutes(shift.end_time)
  if (start === null || end === null) return nowZ.ymd > dateStr

  const grace = Number(shift.grace_minutes ?? 0)
  const overnight = end <= start
  const endDateStr = overnight ? addDays(dateStr, 1) : dateStr
  const endMinutes = end + grace

  if (nowZ.ymd > endDateStr) return true
  if (nowZ.ymd < endDateStr) return false
  return nowZ.minutes >= endMinutes
}

function addDays(dateStr: string, days: number) {
  const d = new Date(`${dateStr}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function dayOfWeek(dateStr: string) {
  return new Date(`${dateStr}T00:00:00Z`).getUTCDay() // 0=Sun
}

function inRange(dateStr: string, from: string, to: string | null | undefined) {
  if (dateStr < from.slice(0, 10)) return false
  if (to && dateStr > to.slice(0, 10)) return false
  return true
}

function pickSchedule(schedules: WorkScheduleRow[], employeeId: string, dateStr: string, dow: number) {
  const matches = schedules
    .filter((s) => s.employee_id === employeeId && s.day_of_week === dow && inRange(dateStr, s.effective_from, s.effective_to))
    .sort((a, b) => b.effective_from.localeCompare(a.effective_from))
  return matches[0] ?? null
}

function pickEmployeeShift(assignments: EmployeeShiftRow[], employeeId: string, dateStr: string) {
  const matches = assignments
    .filter((a) => a.employee_id === employeeId && inRange(dateStr, a.effective_from, a.effective_to))
    .sort((a, b) => b.effective_from.localeCompare(a.effective_from))
  return matches[0] ?? null
}

function normalizeLeaveCode(leave: LeaveRow | undefined, leaveType: LeaveTypeRow | undefined): AttendanceCode | null {
  if (!leave) return null
  if (leave.status === "approved") {
    if (!leaveType) return "P"
    return leaveType.is_paid ? "P" : "U"
  }
  if (leave.status === "pending" || leave.status === "rejected") return "L"
  return null
}

function hasAttendance(logs: AttendanceLog[]) {
  return logs.some((l) => l.direction === "in" || l.direction === "out" || l.occurred_at)
}

function attendanceCodeFromLogs(logs: AttendanceLog[]): AttendanceCode {
  // Any actual attendance evidence means attended/present (including incomplete logs).
  const status = logs.find((l) => l.status)?.status
  if (status === "holiday") return "H"
  if (status === "on_leave") return "P"
  if (status === "absent") return "N"
  // present/late/half_day/default
  return "Y"
}

export function buildMonthlyAttendanceSheet(input: {
  employees: MonthlyAttendanceEmployee[]
  logs: AttendanceLog[]
  leaves: LeaveRow[]
  leaveTypes: LeaveTypeRow[]
  holidays: HolidayRow[]
  shifts: ShiftRow[]
  employeeShifts: EmployeeShiftRow[]
  schedules: WorkScheduleRow[]
  year: number
  month: number
  timeZone: string
  now?: Date
}): { rows: MonthlySheetRow[]; monthDays: number } {
  const now = input.now ?? new Date()
  const timeZone = input.timeZone || "UTC"
  const monthDays = daysInMonth(input.year, input.month)
  const monthPrefix = `${input.year}-${pad2(input.month)}-`

  const holidaySet = new Set(input.holidays.map((h) => h.holiday_date.slice(0, 10)))
  const recurringHolidayMMDD = new Set(
    input.holidays.filter((h) => h.is_recurring).map((h) => h.holiday_date.slice(5, 10))
  )
  const leaveTypeMap = new Map(input.leaveTypes.map((t) => [t.id, t]))
  const shiftMap = new Map(input.shifts.map((s) => [s.id, s]))

  const logsByKey = new Map<string, AttendanceLog[]>()
  for (const log of input.logs) {
    const date = String(log.work_date ?? "").slice(0, 10)
    if (!date.startsWith(monthPrefix)) continue
    const key = `${log.employee_id}|${date}`
    const arr = logsByKey.get(key) ?? []
    arr.push(log)
    logsByKey.set(key, arr)
  }

  const leavesByEmp = new Map<string, LeaveRow[]>()
  for (const leave of input.leaves) {
    if (!["approved", "pending", "rejected"].includes(leave.status)) continue
    const arr = leavesByEmp.get(leave.employee_id) ?? []
    arr.push(leave)
    leavesByEmp.set(leave.employee_id, arr)
  }

  const rows: MonthlySheetRow[] = input.employees.map((employee) => {
    const codes: AttendanceCode[] = []
    let attended = 0, sick = 0, unpaid = 0, holiday = 0, restDay = 0, unapprovedLeave = 0, noShow = 0

    for (let d = 1; d <= monthDays; d++) {
      const dateStr = `${monthPrefix}${pad2(d)}`
      const dow = dayOfWeek(dateStr)
      const logs = logsByKey.get(`${employee.id}|${dateStr}`) ?? []

      // Future / outside employment period.
      const nowZ = getZonedParts(now, timeZone)
      const isFuture = dateStr > nowZ.ymd
      const hireDate = employee.hireDate?.slice(0, 10) || null
      const endDate = employee.employmentEndDate?.slice(0, 10) || null
      const beforeHire = hireDate ? dateStr < hireDate : false
      const afterEnd = endDate ? dateStr > endDate : false
      const inactive = ["resigned", "terminated", "inactive"].includes(String(employee.status ?? ""))
      // If inactive and no endDate, only block future days; historical records still show.
      const outsideEmployment = beforeHire || afterEnd || (inactive && !!endDate && dateStr > endDate)

      if (isFuture || outsideEmployment) {
        codes.push("")
        continue
      }

      // 1) Actual attendance records take priority.
      if (hasAttendance(logs)) {
        const code = attendanceCodeFromLogs(logs)
        codes.push(code)
        if (code === "Y") attended++; else if (code === "P") sick++; else if (code === "U") unpaid++; else if (code === "H") holiday++; else if (code === "N") noShow++;
        continue
      }

      // 2) Leave (approved takes precedence; pending/rejected shown as unapproved).
      const dayLeaves = (leavesByEmp.get(employee.id) ?? []).filter((l) => inRange(dateStr, l.start_date, l.end_date))
      const leave = dayLeaves.find((l) => l.status === "approved") ?? dayLeaves.find((l) => l.status === "pending") ?? dayLeaves[0]
      const leaveCode = normalizeLeaveCode(leave, leave ? leaveTypeMap.get(leave.leave_type_id) : undefined)
      if (leaveCode) {
        codes.push(leaveCode)
        if (leaveCode === "P") sick++; else if (leaveCode === "U") unpaid++; else if (leaveCode === "L") unapprovedLeave++;
        continue
      }

      // 3) Schedule / holiday / rest day.
      const schedule = pickSchedule(input.schedules, employee.id, dateStr, dow)
      const empShiftAssignment = pickEmployeeShift(input.employeeShifts, employee.id, dateStr)
      const shift = schedule?.shift_id ? shiftMap.get(schedule.shift_id) ?? null : (empShiftAssignment ? shiftMap.get(empShiftAssignment.shift_id) ?? null : null)

      const hasScheduleConfig = input.schedules.some((s) => s.employee_id === employee.id)
      const isWorkingDay = schedule ? schedule.is_working : (hasScheduleConfig ? false : (dow >= 1 && dow <= 5))
      const isHoliday = holidaySet.has(dateStr) || recurringHolidayMMDD.has(dateStr.slice(5, 10))

      if (isHoliday && !isWorkingDay) {
        codes.push("H"); holiday++; continue
      }
      if (!isWorkingDay) {
        codes.push("R"); restDay++; continue
      }
      if (isHoliday && isWorkingDay) {
        // Scheduled to work on holiday: normal attendance rules apply.
        // If shift not ended yet, leave blank.
        if (!isShiftEnded({ dateStr, shift, timeZone, now })) { codes.push(""); continue }
        codes.push("N"); noShow++; continue
      }

      // 4) Working day, no log, no leave, not holiday.
      if (!isShiftEnded({ dateStr, shift, timeZone, now })) {
        codes.push(""); continue
      }

      codes.push("N"); noShow++;
    }

    const denom = attended + sick + unpaid + noShow + unapprovedLeave
    const pct = denom > 0 ? Number(((attended / denom) * 100).toFixed(1)) : null
    return { employee, codes, attended, sick, unpaid, holiday, restDay, unapprovedLeave, noShow, pct }
  })

  return { rows, monthDays }
}
