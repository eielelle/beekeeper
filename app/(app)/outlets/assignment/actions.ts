"use server"

import { revalidatePath } from "next/cache"

import { requireSession } from "@/lib/auth"

export type AssignmentEmployee = {
  id: string
  employee_no: string
  first_name: string
  last_name: string
  status: string
  department_name: string | null
  position_title: string | null
}

export type AssignmentOutlet = {
  id: string
  name: string
  outlet_code: string
  address: string | null
  city: string | null
  region: string | null
  status: string
}

function employeeName(e: { first_name: string; last_name: string }) {
  return `${e.first_name} ${e.last_name}`.trim()
}

export async function searchAssignmentEmployees(query: string) {
  const session = await requireSession()
  if (!session.can("outlets", "view")) return { employees: [] as AssignmentEmployee[] }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = session.supabase as any
  let q = db
    .from("employees")
    .select("id, employee_no, first_name, last_name, status, department_id, position_id")
    .eq("org_id", session.profile.org_id)
    .order("first_name")
    .limit(20)

  const term = query.trim()
  if (term) {
    q = q.or(`first_name.ilike.%${term}%,last_name.ilike.%${term}%,employee_no.ilike.%${term}%`)
  }

  const { data, error } = await q
  if (error) return { employees: [] as AssignmentEmployee[], error: error.message }

  const rows = (data ?? []) as any[]
  const deptIds = Array.from(new Set(rows.map((r) => r.department_id).filter(Boolean)))
  const posIds = Array.from(new Set(rows.map((r) => r.position_id).filter(Boolean)))

  const [deptRes, posRes] = await Promise.all([
    deptIds.length ? db.from("departments").select("id, name").in("id", deptIds) : Promise.resolve({ data: [] }),
    posIds.length ? db.from("positions").select("id, title").in("id", posIds) : Promise.resolve({ data: [] }),
  ])

  const deptMap = new Map(((deptRes.data ?? []) as any[]).map((d) => [String(d.id), String(d.name ?? "")]))
  const posMap = new Map(((posRes.data ?? []) as any[]).map((p) => [String(p.id), String(p.title ?? "")]))

  return {
    employees: rows.map((row) => ({
      id: row.id as string,
      employee_no: String(row.employee_no ?? ""),
      first_name: String(row.first_name ?? ""),
      last_name: String(row.last_name ?? ""),
      status: String(row.status ?? ""),
      department_name: row.department_id ? deptMap.get(String(row.department_id)) ?? null : null,
      position_title: row.position_id ? posMap.get(String(row.position_id)) ?? null : null,
    })),
  }
}

export async function fetchAssignmentData(employeeId: string) {
  const session = await requireSession()
  if (!session.can("outlets", "view")) return { error: "No access." }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = session.supabase as any
  const orgId = session.profile.org_id

  const [employeeRes, outletsRes, assignmentsRes] = await Promise.all([
    db
      .from("employees")
      .select("id, employee_no, first_name, last_name, status, department_id, position_id")
      .eq("org_id", orgId)
      .eq("id", employeeId)
      .maybeSingle(),
    db
      .from("outlets")
      .select("id, name, outlet_code, address, status, territory_id")
      .eq("org_id", orgId)
      .order("name"),
    db
      .from("outlet_assignments")
      .select("outlet_id")
      .eq("org_id", orgId)
      .eq("employee_id", employeeId),
  ])

  if (employeeRes.error) return { error: employeeRes.error.message }
  if (!employeeRes.data) return { error: "Employee not found." }
  if (outletsRes.error) return { error: outletsRes.error.message }
  if (assignmentsRes.error) return { error: assignmentsRes.error.message }

  const e = employeeRes.data as any
  const deptId = e.department_id ? String(e.department_id) : null
  const posId = e.position_id ? String(e.position_id) : null
  const [deptRes, posRes] = await Promise.all([
    deptId ? db.from("departments").select("id, name").eq("id", deptId).maybeSingle() : Promise.resolve({ data: null }),
    posId ? db.from("positions").select("id, title").eq("id", posId).maybeSingle() : Promise.resolve({ data: null }),
  ])

  const employee: AssignmentEmployee = {
    id: e.id,
    employee_no: String(e.employee_no ?? ""),
    first_name: String(e.first_name ?? ""),
    last_name: String(e.last_name ?? ""),
    status: String(e.status ?? ""),
    department_name: (deptRes.data as any)?.name ?? null,
    position_title: (posRes.data as any)?.title ?? null,
  }

  const outletRows = (outletsRes.data ?? []) as any[]
  const territoryIds = Array.from(new Set(outletRows.map((o) => o.territory_id).filter(Boolean)))
  const terrRes = territoryIds.length
    ? await db.from("territories").select("id, name").in("id", territoryIds)
    : { data: [] as any[] }
  const terrMap = new Map(((terrRes.data ?? []) as any[]).map((t) => [String(t.id), String(t.name ?? "")]))

  const outlets: AssignmentOutlet[] = outletRows.map((o) => ({
    id: o.id as string,
    name: String(o.name ?? ""),
    outlet_code: String(o.outlet_code ?? ""),
    address: o.address ? String(o.address) : null,
    city: null,
    region: o.territory_id ? terrMap.get(String(o.territory_id)) ?? null : null,
    status: String(o.status ?? ""),
  }))

  const assignedOutletIds = ((assignmentsRes.data ?? []) as any[]).map((r) => String(r.outlet_id))

  return { employee, outlets, assignedOutletIds }
}

export async function saveOutletAssignments(
  employeeId: string,
  desiredOutletIds: string[],
) {
  const session = await requireSession()
  if (!session.can("outlets", "update") && !session.can("outlets", "create")) {
    return { ok: false, error: "You don't have permission to manage outlet assignments." }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = session.supabase as any
  const orgId = session.profile.org_id

  const { data: existing, error: existingError } = await db
    .from("outlet_assignments")
    .select("id, outlet_id")
    .eq("org_id", orgId)
    .eq("employee_id", employeeId)
  if (existingError) return { ok: false, error: existingError.message }

  const existingIds = new Set(((existing ?? []) as any[]).map((r) => String(r.outlet_id)))
  const desiredSet = new Set(desiredOutletIds)
  const toAdd = desiredOutletIds.filter((id) => !existingIds.has(id))
  const toRemove = ((existing ?? []) as any[])
    .filter((r) => !desiredSet.has(String(r.outlet_id)))
    .map((r) => String(r.id))

  if (toAdd.length) {
    const rows = toAdd.map((outletId) => ({
      org_id: orgId,
      outlet_id: outletId,
      employee_id: employeeId,
    }))
    const { error } = await db.from("outlet_assignments").insert(rows)
    if (error) return { ok: false, error: error.message }
  }

  if (toRemove.length) {
    const { error } = await db
      .from("outlet_assignments")
      .delete()
      .in("id", toRemove)
      .eq("org_id", orgId)
    if (error) return { ok: false, error: error.message }
  }

  revalidatePath("/outlets/assignment")
  revalidatePath("/outlets")
  return { ok: true, added: toAdd.length, removed: toRemove.length }
}
