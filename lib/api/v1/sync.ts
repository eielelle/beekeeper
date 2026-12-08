/* eslint-disable @typescript-eslint/no-explicit-any -- untyped PostgREST rows */
import { runAction } from "@/lib/api/v1/actions"
import { dec, iso } from "@/lib/api/v1/format"
import { errors } from "@/lib/api/v1/response"
import { createResource, deleteResource, listResource, RESOURCES, updateResource } from "@/lib/api/v1/resources"
import { serialize } from "@/lib/api/v1/serializers"
import type { ApiContext, Row } from "@/lib/api/v1/types"

export function mePayload(ctx: ApiContext) {
  return {
    user: {
      id: ctx.user.id,
      email: ctx.user.email,
      full_name: ctx.profile.full_name ?? "",
      avatar_url: ctx.profile.avatar_url ?? null,
      phone: ctx.profile.phone ?? null,
    },
    employee: ctx.employee
      ? {
          id: ctx.employee.id,
          employee_no: ctx.employee.employee_no ?? null,
          first_name: ctx.employee.first_name ?? null,
          last_name: ctx.employee.last_name ?? null,
        }
      : null,
    org: ctx.org
      ? {
          id: ctx.org.id,
          name: ctx.org.name,
          currency_code: ctx.org.currency_code ?? "USD",
          timezone: ctx.org.timezone ?? "UTC",
        }
      : null,
    roles: ctx.roles,
    permissions: ctx.permissions,
  }
}

export async function bootstrapPayload(ctx: ApiContext) {
  const serverTime = new Date().toISOString()
  const resources = await Promise.all(
    Object.entries(RESOURCES).map(async ([resource, config]) => {
      if (!config.table || config.parent) return null
      try {
        const result = await ctx.db
          .from(config.table)
          .select("updated_at")
          .eq("org_id", ctx.orgId)
          .order("updated_at", { ascending: false })
          .limit(1)
        const row = (result.data?.[0] ?? null) as Row | null
        return { resource, cursor: iso(row?.updated_at) }
      } catch {
        return { resource, cursor: null }
      }
    }),
  )
  return { server_time: serverTime, resources: resources.filter(Boolean) }
}

function today() {
  return new Date().toISOString().slice(0, 10)
}

async function safeRows(query: PromiseLike<{ data: any; error: any }>): Promise<Row[]> {
  try {
    const result = await query
    if (result.error) return []
    return (result.data ?? []) as Row[]
  } catch {
    return []
  }
}

export async function dashboardPayload(ctx: ApiContext) {
  const day = today()
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)

  const [visitRows, attendanceRows, approvalRows, orderRows, notificationResult, salesRows, targets, visitTargets] = await Promise.all([
    safeRows(
      ctx.db.from("visits").select("*").eq("org_id", ctx.orgId).eq("planned_date", day).is("deleted_at", null).order("planned_date"),
    ),
    safeRows(
      ctx.employee
        ? ctx.db.from("attendances").select("*").eq("org_id", ctx.orgId).eq("employee_id", ctx.employee.id).eq("work_date", day).order("direction", { ascending: true })
        : Promise.resolve({ data: [], error: null }),
    ),
    safeRows(
      ctx.profile.is_super_admin
        ? ctx.db.from("approvals").select("*").eq("org_id", ctx.orgId).eq("status", "pending")
        : ctx.db.from("approvals").select("*").eq("org_id", ctx.orgId).eq("status", "pending").or(`approver_id.eq.${ctx.user.id},approver_id.is.null`),
    ),
    safeRows(
      ctx.db
        .from("orders")
        .select("*")
        .eq("org_id", ctx.orgId)
        .in("status", ["draft", "submitted", "approved", "partially_fulfilled"])
        .is("deleted_at", null),
    ),
    ctx.db.from("notifications").select("id").eq("org_id", ctx.orgId).eq("user_id", ctx.user.id).is("read_at", null),
    safeRows(
      ctx.db
        .from("sales_transactions")
        .select("total_amount")
        .eq("org_id", ctx.orgId)
        .gte("txn_date", `${day}T00:00:00Z`)
        .lt("txn_date", `${tomorrow}T00:00:00Z`),
    ),
    safeRows(
      ctx.employee
        ? ctx.db
            .from("sales_targets")
            .select("target_value")
            .eq("org_id", ctx.orgId)
            .eq("employee_id", ctx.employee.id)
            .eq("metric", "revenue")
            .lte("period_start", day)
            .gte("period_end", day)
        : Promise.resolve({ data: [], error: null }),
    ),
    safeRows(
      ctx.employee
        ? ctx.db
            .from("sales_targets")
            .select("target_value")
            .eq("org_id", ctx.orgId)
            .eq("employee_id", ctx.employee.id)
            .eq("metric", "visits")
            .lte("period_start", day)
            .gte("period_end", day)
        : Promise.resolve({ data: [], error: null }),
    ),
  ])

  const todayVisits = await serialize("visits", visitRows, ctx)
  const attendanceItems = await serialize("attendances", attendanceRows, ctx)
  const clockIn = attendanceItems.find((item) => item.direction === "in")
  const clockOut = attendanceItems.find((item) => item.direction === "out")
  const attendance = clockIn
    ? { ...clockIn, clock_out_at: clockOut?.clock_out_at ?? null }
    : attendanceItems[0] ?? null
  const pendingApprovals = approvalRows.length
  const openOrders = orderRows.length
  const unread = notificationResult.data?.length ?? 0
  const salesToday = salesRows.reduce((sum, row) => sum + Number(row.total_amount ?? 0), 0)
  const target = targets.reduce((sum, row) => sum + Number(row.target_value ?? 0), 0)
  const visitTarget = visitTargets.reduce((sum, row) => sum + Number(row.target_value ?? 0), 0) || 5
  const clockedIn = Boolean(attendance?.clock_in_at)

  return {
    kpis: [
      { key: "visits", label: "Visits today", value: `${visitRows.length}/${visitTarget}` },
      { key: "attendance", label: "Attendance", value: clockedIn ? "Clocked in" : "Not clocked in" },
      { key: "approvals", label: "Pending approvals", value: String(pendingApprovals) },
      { key: "orders", label: "Open orders", value: String(openOrders) },
    ],
    today_visits: todayVisits,
    attendance: attendance ?? null,
    unread_notifications: unread,
    pending_approvals: pendingApprovals,
    open_orders: openOrders,
    sales: { today: dec(salesToday, 2), target: dec(target, 2) },
    currency: ctx.org?.currency_code ?? "USD",
    server_time: new Date().toISOString(),
  }
}

export async function pushPayload(ctx: ApiContext, body: Row) {
  const mutations = body?.mutations
  if (!Array.isArray(mutations)) {
    throw errors.validation("mutations must be an array", { mutations: ["required"] })
  }

  const results: Row[] = []
  const seenMutationIds = new Set<unknown>()
  for (const mutation of mutations as Row[]) {
    const mutationId = mutation.id ?? crypto.randomUUID()
    if (seenMutationIds.has(mutationId)) continue
    seenMutationIds.add(mutationId)
    try {
      const entityType = String(mutation.entity_type ?? "").replace(/^api\/v1\//, "").replace(/^\/+/, "")
      const operation = String(mutation.operation ?? "").toLowerCase()
      const payload = (mutation.payload ?? {}) as Row
      let data: unknown

      switch (operation) {
        case "create":
          if (!RESOURCES[entityType]) throw errors.notFound(`Unknown resource: ${entityType}`)
          data = await createResource(ctx, entityType, payload)
          break
        case "update": {
          if (!RESOURCES[entityType]) throw errors.notFound(`Unknown resource: ${entityType}`)
          const entityId = String(mutation.entity_id ?? payload.id ?? "")
          if (!entityId) throw errors.validation("entity_id is required")
          data = await updateResource(ctx, entityType, entityId, payload)
          break
        }
        case "delete": {
          if (!RESOURCES[entityType]) throw errors.notFound(`Unknown resource: ${entityType}`)
          const entityId = String(mutation.entity_id ?? payload.id ?? "")
          if (!entityId) throw errors.validation("entity_id is required")
          data = await deleteResource(ctx, entityType, entityId)
          break
        }
        case "action": {
          const endpoint = String(mutation.endpoint ?? payload.endpoint ?? payload.action ?? "")
            .replace(/^\/+/, "")
            .replace(/^api\/v1\//, "")
          const parts = endpoint.split("/").filter(Boolean)
          if (parts.length === 0) throw errors.validation("Action endpoint is required")
          const bodyForAction = (payload.body ?? payload.data ?? payload) as Row
          data = await runAction(ctx, parts[0]!, parts.slice(1), bodyForAction)
          break
        }
        default:
          throw errors.validation(`Unknown operation: ${operation}`)
      }

      results.push({ id: mutationId, status: "ok", data })
    } catch (error) {
      const message =
        error instanceof Error ? error.message : (error as Row)?.message ?? "Mutation failed"
      results.push({ id: mutationId, status: "error", error: message })
    }
  }

  return { results }
}

export async function syncResourcesPayload(ctx: ApiContext, url: URL) {
  const resources = url.searchParams.get("resources")?.split(",").filter(Boolean) ?? Object.keys(RESOURCES)
  return Promise.all(
    resources.map(async (resource) => {
      try {
        const { items } = await listResource(ctx, resource, url)
        return { resource, items }
      } catch {
        return { resource, items: [] }
      }
    }),
  )
}
