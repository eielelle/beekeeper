"use server"

import { revalidatePath } from "next/cache"
import { requireSession } from "@/lib/auth"

export async function createMyLeave(input: {
  leave_type_id: string
  start_date: string
  end_date: string
  reason: string
}) {
  const session = await requireSession()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = session.supabase as any
  const orgId = session.profile.org_id
  const userId = session.user.id

  const { data: employee, error: empErr } = await db
    .from("employees")
    .select("id")
    .eq("org_id", orgId)
    .eq("user_id", userId)
    .maybeSingle()
  if (empErr) return { ok: false, error: empErr.message }
  if (!employee?.id) return { ok: false, error: "No employee record is linked to your account." }

  if (!input.leave_type_id) return { ok: false, error: "Leave type is required." }
  if (!input.start_date || !input.end_date) return { ok: false, error: "Start and end date are required." }
  if (input.end_date < input.start_date) return { ok: false, error: "End date must be on or after start date." }

  const start = new Date(input.start_date + "T00:00:00")
  const end = new Date(input.end_date + "T00:00:00")
  const days = Math.floor((end.getTime() - start.getTime()) / 86400000) + 1

  const { error } = await db.from("leaves").insert({
    org_id: orgId,
    employee_id: String(employee.id),
    leave_type_id: input.leave_type_id,
    start_date: input.start_date,
    end_date: input.end_date,
    days,
    reason: input.reason.trim() || null,
    status: "pending",
  })
  if (error) return { ok: false, error: error.message }

  revalidatePath("/leaves/mine")
  revalidatePath("/leaves")
  return { ok: true }
}
