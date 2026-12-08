import { dec, ewkt, iso, isUuid, num, pick } from "@/lib/api/v1/format"
import { getLookups } from "@/lib/api/v1/lookups"
import { errors } from "@/lib/api/v1/response"
import { createResource, updateResource } from "@/lib/api/v1/resources"
import { serialize } from "@/lib/api/v1/serializers"
import type { ApiContext, Row } from "@/lib/api/v1/types"

async function rowById(ctx: ApiContext, table: string, id: string): Promise<Row> {
  const result = await ctx.db.from(table).select("*").eq("id", id).eq("org_id", ctx.orgId).maybeSingle()
  if (result.error) throw result.error
  if (!result.data) throw errors.notFound(`${table} record not found`)
  return result.data as Row
}

async function one(resource: string, row: Row, ctx: ApiContext) {
  const [item] = await serialize(resource, [row], ctx)
  return item
}

function today() {
  return new Date().toISOString().slice(0, 10)
}

async function recordPing(ctx: ApiContext, employeeId: string, body: Row, recordedAt: string) {
  const point = ewkt(pick(body, ["latitude"]), pick(body, ["longitude"]))
  if (!point) return
  const result = await ctx.db.from("location_pings").insert({
    org_id: ctx.orgId,
    employee_id: employeeId,
    recorded_at: recordedAt,
    location: point,
    accuracy_m: num(pick(body, ["accuracy_m"])) ?? null,
    is_mock: pick(body, ["is_mock"]) === true || pick(body, ["is_mock"]) === "true",
  })
  // Location tracking is best-effort; never block an attendance action on it.
  if (result.error) console.error("location_ping insert failed", result.error.message)
}

async function updateClockRow(ctx: ApiContext, id: string, patch: Row): Promise<Row> {
  const result = await ctx.db.from("attendances").update(patch).eq("id", id).select("*").single()
  if (result.error) throw result.error
  return result.data as Row
}

/** Find the row a clock event should update. The client id is the idempotency
 * key: a replayed offline mutation may carry a different work_date or
 * direction than the row the first attempt wrote, so resolving only by
 * work_date + direction can miss and surface a duplicate-key error. */
async function findClockRow(
  ctx: ApiContext,
  match: { clientId?: string; employeeId?: string; workDate?: string; direction?: "in" | "out" },
): Promise<Row | null> {
  if (match.clientId) {
    const byClientUuid = await ctx.db
      .from("attendances")
      .select("*")
      .eq("org_id", ctx.orgId)
      .eq("client_uuid", match.clientId)
      .limit(1)
      .maybeSingle()
    if (byClientUuid.error) throw byClientUuid.error
    if (byClientUuid.data) return byClientUuid.data as Row

    const byId = await ctx.db
      .from("attendances")
      .select("*")
      .eq("org_id", ctx.orgId)
      .eq("id", match.clientId)
      .limit(1)
      .maybeSingle()
    if (byId.error) throw byId.error
    if (byId.data) return byId.data as Row
  }

  if (match.employeeId && match.workDate && match.direction) {
    const byDay = await ctx.db
      .from("attendances")
      .select("*")
      .eq("org_id", ctx.orgId)
      .eq("employee_id", match.employeeId)
      .eq("work_date", match.workDate)
      .eq("direction", match.direction)
      .order("occurred_at", { ascending: false })
      .limit(1)
      .maybeSingle()
    if (byDay.error) throw byDay.error
    if (byDay.data) return byDay.data as Row
  }

  return null
}

async function clock(ctx: ApiContext, body: Row, direction: "in" | "out") {
  const employeeId = (body.employee_id as string) ?? ctx.employee?.id
  if (!employeeId) throw errors.validation("employee_id is required", { employee_id: ["required"] })
  // The mobile client sends a plain YYYY-MM-DD date; the column is a date, so
  // always store just the calendar day.
  const rawWorkDate = pick(body, ["date", "attendance_date", "work_date"]) ?? today()
  const workDate = String(rawWorkDate).slice(0, 10)
  const now = new Date().toISOString()
  const point = ewkt(pick(body, ["latitude"]), pick(body, ["longitude"]))
  const photo = pick(body, ["photo", "selfie_url", "photo_url", "clock_in_photo", "clock_out_photo"])
  // The mobile client marks a clock-out as "completed", which is not one of
  // attendances.status's allowed values. Keep the stored row valid.
  const allowedStatuses = new Set(["present", "late", "absent", "half_day", "on_leave", "holiday"])
  const requestedStatus = (body.status as string) ?? "present"
  const status = allowedStatuses.has(requestedStatus) ? requestedStatus : "present"
  const timestamp = (direction === "in" ? pick(body, ["clock_in_at"]) : pick(body, ["clock_out_at"])) ?? now
  const clientId = isUuid(body.id) ? String(body.id) : undefined
  const patch: Row = {
    updated_at: now,
    synced_at: now,
    status,
    occurred_at: iso(timestamp),
  }
  if (point) patch.location = point
  if (photo) patch.photo = photo

  const existing = await findClockRow(ctx, { employeeId, workDate, direction })
  let row: Row
  if (existing) {
    row = await updateClockRow(ctx, existing.id, patch)
  } else {
    const payload: Row = {
      org_id: ctx.orgId,
      employee_id: employeeId,
      work_date: workDate,
      direction,
      occurred_at: iso(timestamp),
      status,
      created_at: now,
      updated_at: now,
      synced_at: now,
    }
    if (point) payload.location = point
    if (photo) payload.photo = photo
    if (clientId) {
      payload.id = clientId
      payload.client_uuid = clientId
    }
    const result = await ctx.db.from("attendances").insert(payload).select("*").single()
    if (result.error) {
      // A replayed offline mutation must resolve to the row the first attempt
      // created, not fail with `attendances_pkey` or the per-day unique index.
      if (result.error.code === "23505") {
        const replay = await findClockRow(ctx, {
          clientId,
          employeeId,
          workDate,
          direction,
        })
        if (!replay) throw result.error
        // Same client id means the first attempt already wrote this event;
        // return it unchanged instead of applying a second clock-out time.
        row = clientId && replay.client_uuid === clientId
          ? replay
          : await updateClockRow(ctx, replay.id, patch)
      } else {
        throw result.error
      }
    } else {
      row = result.data as Row
    }
  }

  await recordPing(ctx, employeeId, body, iso(timestamp) ?? now)
  return one("attendances", row, ctx)
}

async function visitAction(ctx: ApiContext, id: string, action: string, body: Row) {
  const visit = await rowById(ctx, "visits", id)
  const now = new Date().toISOString()
  const patch: Row = { updated_at: now, synced_at: now }

  switch (action) {
    case "check-in": {
      patch.status = "in_progress"
      patch.check_in_at = iso(pick(body, ["device_time", "check_in_at"])) ?? now
      const point = ewkt(pick(body, ["latitude"]), pick(body, ["longitude"]))
      if (point) patch.check_in_loc = point
      if (body.distance_from_outlet_m !== undefined) {
        patch.distance_from_outlet_m = num(body.distance_from_outlet_m)
      }
      break
    }
    case "check-out": {
      patch.status = "completed"
      patch.check_out_at = iso(pick(body, ["device_time", "check_out_at"])) ?? now
      const point = ewkt(pick(body, ["latitude"]), pick(body, ["longitude"]))
      if (point) patch.check_out_loc = point
      if (body.notes !== undefined) patch.notes = body.notes
      break
    }
    case "skip": {
      patch.status = "skipped"
      patch.skip_reason = (body.reason as string) ?? null
      patch.notes = (body.reason as string) ?? visit.notes ?? null
      break
    }
    default:
      throw errors.notFound(`Unknown visit action: ${action}`)
  }

  const result = await ctx.db.from("visits").update(patch).eq("id", id).eq("org_id", ctx.orgId).select("*").single()
  if (result.error) throw result.error
  return one("visits", result.data as Row, ctx)
}

async function addVisitPhoto(ctx: ApiContext, id: string, body: Row) {
  await rowById(ctx, "visits", id)
  const url = body.url ?? body.file_url
  if (!url) throw errors.validation("url is required", { url: ["required"] })
  const result = await ctx.db.from("visit_photos").insert({
    visit_id: id,
    file_url: url,
    caption: body.caption ?? null,
  })
  if (result.error) throw result.error
  return { ok: true }
}

async function addLeadActivity(ctx: ApiContext, id: string, body: Row) {
  await rowById(ctx, "leads", id)
  const type = (body.type as string) ?? "note"
  if (!["call", "visit", "email", "note"].includes(type)) {
    throw errors.validation("Invalid activity type", { type: ["must be call, visit, email or note"] })
  }
  const result = await ctx.db.from("activities").insert({
    org_id: ctx.orgId,
    entity_type: "leads",
    entity_id: id,
    type,
    subject: body.subject ?? null,
    notes: body.notes ?? null,
    done_at: new Date().toISOString(),
    owner_id: ctx.employee?.id ?? null,
  })
  if (result.error) throw result.error
  return { ok: true }
}

async function convertLead(ctx: ApiContext, id: string) {
  const lead = await rowById(ctx, "leads", id)
  const lookups = await getLookups(ctx)
  const company = (lead.company as string) || [lead.first_name, lead.last_name].filter(Boolean).join(" ") || "Converted lead"

  const account = await createResource(ctx, "accounts", {
    name: company,
    legal_name: company,
    owner_id: lead.owner_id ?? ctx.employee?.id ?? undefined,
  })
  const contact = await createResource(ctx, "contacts", {
    first_name: lead.first_name ?? "Unknown",
    last_name: lead.last_name ?? null,
    company,
    account_id: account.id,
    email: lead.email ?? null,
    phone: lead.phone ?? null,
    title: lead.title ?? null,
    description: lead.remarks ?? null,
  })
  const convertedStage = [...lookups.leadStages.values()].find((stage) => String(stage.code).toUpperCase() === "CONV")
  const result = await ctx.db
    .from("leads")
    .update({
      converted_at: new Date().toISOString(),
      converted_account_id: account.id,
      stage_id: convertedStage?.id ?? lead.stage_id ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("org_id", ctx.orgId)
  if (result.error) throw result.error

  return { account, contact, accounts: account, contacts: contact }
}

async function setOpportunityStage(ctx: ApiContext, id: string, body: Row) {
  await updateResource(ctx, "opportunities", id, body)
  const row = await rowById(ctx, "opportunities", id)
  return one("opportunities", row, ctx)
}

async function quote(ctx: ApiContext, body: Row) {
  const lookups = await getLookups(ctx)
  const lines = Array.isArray(body.lines ?? body.items ?? body.order_items) ? (body.lines ?? body.items ?? body.order_items) as Row[] : []
  let subtotal = 0
  let discountTotal = 0
  let taxTotal = 0
  const computed = lines.map((line) => {
    const quantity = num(pick(line, ["quantity", "qty"])) ?? 0
    const unitPrice = num(pick(line, ["unit_price", "price"])) ?? 0
    const discount = num(pick(line, ["discount_amount", "discount"])) ?? 0
    const lineSubtotal = quantity * unitPrice
    const tax = num(pick(line, ["tax_amount", "tax"])) ?? 0
    subtotal += lineSubtotal
    discountTotal += discount
    taxTotal += tax
    return {
      ...line,
      quantity: dec(quantity, 3),
      unit_price: dec(unitPrice, 2),
      discount_amount: dec(discount, 2),
      tax_amount: dec(tax, 2),
      line_total: dec(pick(line, ["line_total"]) ?? lineSubtotal - discount + tax, 2),
    }
  })

  const total = subtotal - discountTotal + taxTotal
  const warnings: string[] = []
  const accountId = body.account_id
  if (accountId && isUuid(accountId)) {
    const account = await ctx.db
      .from("accounts")
      .select("credit_limit")
      .eq("id", accountId)
      .eq("org_id", ctx.orgId)
      .maybeSingle()
    const creditLimit = num((account.data as Row | null)?.credit_limit) ?? 0
    const balance = lookups.accountBalances.get(String(accountId)) ?? 0
    if (creditLimit > 0 && balance + total > creditLimit) {
      warnings.push("Credit limit exceeded")
    }
  }

  return {
    subtotal: dec(subtotal, 2),
    discount: dec(discountTotal, 2),
    tax: dec(taxTotal, 2),
    total: dec(total, 2),
    warnings,
    credit_warnings: warnings,
    lines: computed,
    items: computed,
  }
}

async function submitOrder(ctx: ApiContext, id: string, body: Row) {
  await updateResource(ctx, "orders", id, { ...body, status: "submitted" })
  const row = await rowById(ctx, "orders", id)
  return one("orders", row, ctx)
}

async function submitReport(ctx: ApiContext, id: string) {
  const now = new Date().toISOString()
  const result = await ctx.db
    .from("expense_reports")
    .update({ status: "submitted", submitted_at: now, updated_at: now })
    .eq("id", id)
    .eq("org_id", ctx.orgId)
    .select("*")
    .single()
  if (result.error) throw result.error
  await ctx.db.from("expenses").update({ status: "submitted", updated_at: now }).eq("report_id", id)
  return one("expense-reports", result.data as Row, ctx)
}

async function decideApproval(ctx: ApiContext, id: string, decision: "approve" | "reject", body: Row) {
  const approval = await rowById(ctx, "approvals", id)
  const now = new Date().toISOString()
  const status = decision === "approve" ? "approved" : "rejected"
  const result = await ctx.db
    .from("approvals")
    .update({ status, remarks: body.remarks ?? null, acted_at: now, updated_at: now })
    .eq("id", id)
    .eq("org_id", ctx.orgId)
    .select("*")
    .single()
  if (result.error) throw result.error

  const entityStatus = decision === "approve" ? "approved" : "rejected"
  const entityTable =
    approval.entity_type === "expense_reports" || approval.entity_type === "expense-reports"
      ? "expense_reports"
      : approval.entity_type === "expenses"
        ? "expenses"
        : approval.entity_type === "orders"
          ? "orders"
          : null
  if (entityTable) {
    const patch: Row = { status: entityTable === "orders" && decision === "reject" ? "cancelled" : entityStatus, updated_at: now }
    if (entityTable === "expense_reports" && decision === "approve") patch.submitted_at = approval.acted_at ?? now
    await ctx.db.from(entityTable).update(patch).eq("id", approval.entity_id).eq("org_id", ctx.orgId)
  }
  return one("approvals", result.data as Row, ctx)
}

async function markNotificationRead(ctx: ApiContext, id: string) {
  const result = await ctx.db
    .from("notifications")
    .update({ read_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("org_id", ctx.orgId)
    .eq("user_id", ctx.user.id)
    .select("*")
    .single()
  if (result.error) throw result.error
  return one("notifications", result.data as Row, ctx)
}

const BUCKETS: Record<string, string> = {
  visits: "visit-photos",
  outlets: "outlet-photos",
  expenses: "expense-receipts",
  "expense-reports": "expense-receipts",
  employees: "employee-documents",
  products: "attachments",
}

async function presign(ctx: ApiContext, body: Row) {
  const filename = String(body.filename ?? "upload.bin")
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120)
  const entityType = String(body.entity_type ?? "attachments").replace(/[^a-z0-9-]/gi, "") || "attachments"
  const entityId = String(body.entity_id ?? "misc").replace(/[^a-zA-Z0-9-]/g, "")
  const path = `${ctx.orgId}/${entityType}/${entityId}/${Date.now()}-${safeName}`
  const bucket = BUCKETS[entityType] ?? "attachments"
  const result = await ctx.db.storage.from(bucket).createSignedUploadUrl(path)
  if (result.error) throw result.error
  const publicUrl = ctx.db.storage.from(bucket).getPublicUrl(path).data.publicUrl
  return {
    upload_url: result.data.signedUrl,
    token: result.data.token,
    path,
    storage_url: publicUrl,
    bucket,
  }
}

/** Execute an action route. `segments` are the path parts after the resource. */
export async function runAction(ctx: ApiContext, resource: string, segments: string[], body: Row) {
  const [first, second] = segments

  if (resource === "attendances") {
    if (first === "clock-in") return clock(ctx, body, "in")
    if (first === "clock-out") return clock(ctx, body, "out")
    if (second === "correction") {
      await ctx.db.from("audit_logs").insert({
        org_id: ctx.orgId,
        user_id: ctx.user.id,
        module: "attendance",
        entity_type: "attendances",
        entity_id: first,
        action: "correction",
        changes: { reason: body.reason ?? null },
      })
      return { ok: true }
    }
  }

  if (resource === "visits" && second === "photos") return addVisitPhoto(ctx, first!, body)
  if (resource === "visits" && second) return visitAction(ctx, first!, second, body)
  if (resource === "leads" && second === "activities") return addLeadActivity(ctx, first!, body)
  if (resource === "leads" && second === "convert") return convertLead(ctx, first!)
  if (resource === "opportunities" && second === "stage") return setOpportunityStage(ctx, first!, body)

  if (resource === "orders") {
    if (first === "quote") return quote(ctx, body)
    if (second === "submit") return submitOrder(ctx, first!, body)
    if (second === "cancel") {
      await updateResource(ctx, "orders", first!, { status: "cancelled" })
      const row = await rowById(ctx, "orders", first!)
      return one("orders", row, ctx)
    }
  }

  if (resource === "expense-reports" && second === "submit") return submitReport(ctx, first!)
  if (resource === "approvals" && second === "approve") return decideApproval(ctx, first!, "approve", body)
  if (resource === "approvals" && second === "reject") return decideApproval(ctx, first!, "reject", body)
  if (resource === "notifications") {
    if (first === "read-all") {
      const result = await ctx.db
        .from("notifications")
        .update({ read_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("org_id", ctx.orgId)
        .eq("user_id", ctx.user.id)
        .is("read_at", null)
      if (result.error) throw result.error
      return { ok: true }
    }
    if (second === "read") return markNotificationRead(ctx, first!)
  }

  if (resource === "uploads" && first === "presign") return presign(ctx, body)

  throw errors.notFound(`Unknown action: /${resource}/${segments.join("/")}`)
}
