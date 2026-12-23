/* eslint-disable @typescript-eslint/no-explicit-any -- PostgREST rows and query
 * builders are intentionally loosely typed at this API boundary. */
import { ewkt, iso, isUuid, pick } from "@/lib/api/v1/format"
import { getLookups } from "@/lib/api/v1/lookups"
import { errors } from "@/lib/api/v1/response"
import { serialize } from "@/lib/api/v1/serializers"
import type { ApiContext, Row } from "@/lib/api/v1/types"
import { isAutoNumberedField } from "@/lib/numbering"

type Config = {
  table: string
  parent?: { table: string; column: string }
  userScoped?: boolean
}

export const RESOURCES: Record<string, Config> = {
  truckings: { table: "truckings" },
  accounts: { table: "accounts" },
  contacts: { table: "contacts" },
  leads: { table: "leads" },
  opportunities: { table: "opportunities" },
  "opportunity-stages": { table: "opportunity_stages" },
  outlets: { table: "outlets" },
  "outlet-assignments": { table: "outlet_assignments" },
  products: { table: "products" },
  uoms: { table: "uoms" },
  "tax-rates": { table: "tax_rates" },
  "price-list-items": { table: "price_list_items", parent: { table: "price_lists", column: "price_list_id" } },
  "stock-levels": { table: "stock_levels", parent: { table: "warehouses", column: "warehouse_id" } },
  orders: { table: "orders" },
  "order-items": { table: "order_items", parent: { table: "orders", column: "order_id" } },
  visits: { table: "visits" },
  attendances: { table: "attendances" },
  expenses: { table: "expenses" },
  "expense-reports": { table: "expense_reports" },
  "expense-categories": { table: "expense_categories" },
  approvals: { table: "approvals" },
  notifications: { table: "notifications", userScoped: true },
}

const CLIENT_UUID_TABLES = new Set(["visits", "attendances", "expenses", "orders"])

const ALLOWED: Record<string, string[]> = {
  truckings: ["id", "org_id", "name", "model", "plate_number", "capacity", "unit_of_volume_id", "remarks", "is_active", "is_deleted", "created_at", "updated_at"],
  accounts: ["id", "org_id", "account_no", "name", "legal_name", "tax_id", "owner_id", "price_list_id", "payment_term_days", "credit_limit", "status", "account_type_id", "source_id", "parent_account_id", "account_site", "website", "is_partner", "rating", "industry", "number_of_employees", "ownership", "description"],
  contacts: ["id", "org_id", "account_id", "first_name", "last_name", "title", "email", "phone", "is_primary", "owner_id", "phone2", "date_of_birth", "source_id", "parent_contact_id", "country", "state", "city", "zip", "description"],
  leads: ["id", "org_id", "company", "email", "phone", "owner_id", "score", "location", "converted_account_id", "converted_at", "stage_id", "first_name", "last_name", "title", "industry", "country", "region", "city", "postal_code", "remarks", "source_id", "annual_revenue"],
  opportunities: ["id", "org_id", "account_id", "opportunity_name", "stage_id", "amount", "close_date", "owner_id", "lost_reason", "email", "quantity", "source_id", "description"],
  "opportunity-stages": ["id", "org_id", "name", "sort_order", "probability", "is_won", "is_lost"],
  outlets: ["id", "org_id", "account_id", "outlet_code", "name", "outlet_type_id", "tier", "address", "territory_id", "location", "geofence_radius_m", "visit_frequency", "status", "photos"],
  "outlet-assignments": ["id", "org_id", "outlet_id", "employee_id", "created_at", "updated_at"],
  products: ["id", "org_id", "sku", "barcode", "name", "description", "category_id", "brand_id", "product_type_id", "base_uom_id", "tax_rate_id", "cost", "is_batch_tracked", "is_active", "image_url"],
  uoms: ["id", "org_id", "code", "name"],
  "tax-rates": ["id", "org_id", "name", "rate", "is_inclusive"],
  "price-list-items": ["id", "price_list_id", "product_id", "uom_id", "price", "min_qty"],
  "stock-levels": ["id", "warehouse_id", "product_id", "batch_id", "on_hand", "reserved", "reorder_level"],
  orders: ["id", "org_id", "order_no", "account_id", "outlet_id", "opportunity_id", "visit_id", "salesperson_id", "warehouse_id", "order_date", "delivery_date", "status", "subtotal", "discount_total", "tax_total", "grand_total", "currency_code", "notes", "client_uuid", "synced_at"],
  "order-items": ["id", "order_id", "product_id", "uom_id", "quantity", "unit_price", "discount_amount", "tax_amount", "line_total", "promo_id", "is_free_item", "fulfilled_qty"],
  visits: ["id", "org_id", "employee_id", "outlet_id", "route_id", "planned_date", "status", "check_in_at", "check_out_at", "check_in_loc", "check_out_loc", "distance_from_outlet_m", "skip_reason", "notes", "client_uuid", "synced_at"],
  attendances: ["id", "org_id", "employee_id", "work_date", "direction", "occurred_at", "location", "photo", "status", "late_minutes", "overtime_minutes", "is_within_geofence", "remarks", "client_uuid", "synced_at"],
  expenses: ["id", "report_id", "org_id", "employee_id", "category_id", "date_from", "amount", "description", "status", "date_to", "outlet_id", "attachment_path", "is_reimbursable", "client_uuid", "synced_at"],
  "expense-reports": ["id", "org_id", "report_no", "employee_id", "title", "total_expense", "status", "submitted_at", "reimbursed_at", "total_reimbursable", "approved_amount"],
  "expense-categories": ["id", "org_id", "name", "max_amount", "requires_receipt"],
  approvals: ["id", "org_id", "workflow_id", "entity_type", "entity_id", "level", "approver_id", "status", "remarks", "acted_at"],
  notifications: ["id", "org_id", "user_id", "title", "body", "link", "read_at"],
}

const ALIASES: Record<string, Record<string, string>> = {
  truckings: { truck_name: "name", plate: "plate_number", volume_unit: "unit_of_volume_id", unit_of_volume: "unit_of_volume_id", active: "is_active", deleted: "is_deleted" },
  accounts: { account_code: "account_no", account_name: "name", terms: "payment_term_days", payment_terms: "payment_term_days", outstanding_balance: "balance" },
  contacts: { position: "title", account_code: "account_id" },
  leads: { lead_name: "first_name", notes: "remarks", description: "remarks" },
  opportunities: { name: "opportunity_name", value: "amount", expected_close_date: "close_date" },
  "opportunity-stages": {},
  outlets: { code: "outlet_code", territory_name: "territory_id", route: "route_name" },
  products: { product_name: "name", code: "sku", category_name: "category_id", uom_name: "base_uom_id", unit: "base_uom_id", uom: "base_uom_id", selling_price: "price", available_quantity: "stock", active: "is_active" },
  uoms: {},
  "tax-rates": {},
  "price-list-items": { unit_price: "price", qty: "min_qty" },
  "stock-levels": { quantity: "on_hand", available_quantity: "on_hand" },
  orders: { order_number: "order_no", total: "grand_total", discount: "discount_total", tax: "tax_total" },
  "order-items": { qty: "quantity", price: "unit_price", line_total: "line_total" },
  visits: { scheduled_at: "planned_date", visit_date: "planned_date", checked_in_at: "check_in_at", checked_out_at: "check_out_at" },
  attendances: { date: "work_date", attendance_date: "work_date", selfie_url: "photo", photo_url: "photo", notes: "remarks" },
  expenses: { date: "date_from", expense_date: "date_from", receipt_url: "attachment_path", attachment_url: "attachment_path", total: "amount" },
  "expense-reports": { total: "total_expense" },
  "expense-categories": {},
  approvals: {},
  notifications: {},
}

export function configFor(resource: string) {
  return RESOURCES[resource] ?? null
}

/** Apply tenant/user filters. This must stay synchronous: PostgREST builders
 *  are thenables, so returning one from an async helper would execute the query
 *  during `await` and yield `{ data, error }` instead of the builder. */
function scope(query: any, ctx: ApiContext, resource: string) {
  const config = RESOURCES[resource]!
  if (!config.parent) query = query.eq("org_id", ctx.orgId)
  if (config.userScoped) query = query.eq("user_id", ctx.user.id)
  if (resource === "approvals" && !ctx.profile.is_super_admin) {
    query = query.or(`approver_id.eq.${ctx.user.id},approver_id.is.null`)
  }
  return query
}

async function parentIds(ctx: ApiContext, resource: string): Promise<string[] | null> {
  const parent = RESOURCES[resource]?.parent
  if (!parent) return null
  const result = await ctx.db.from(parent.table).select("id").eq("org_id", ctx.orgId)
  return ((result.data ?? []) as Row[]).map((row) => row.id as string)
}

/** Child tables have no org_id; their tenant boundary comes from parent ids. */
function applyParent(query: any, resource: string, parents: string[] | null) {
  const parent = RESOURCES[resource]?.parent
  return parent ? query.in(parent.column, parents ?? []) : query
}

async function runList(ctx: ApiContext, resource: string, cursor: string | null, limit: number) {
  // Delta pulls include tombstones: the client hides rows with deleted_at set.
  const parents = await parentIds(ctx, resource)
  if (parents && parents.length === 0) return []

  let query: any = scope(ctx.db.from(RESOURCES[resource]!.table).select("*"), ctx, resource)
  if (resource === "truckings") query = query.eq("is_deleted", false)
  query = applyParent(query, resource, parents)
  if (cursor) query = query.gt("updated_at", cursor)

  const result = await query.order("updated_at", { ascending: true }).limit(limit + 1)
  if (result.error) throw result.error
  return (result.data ?? []) as Row[]
}

export async function listResource(ctx: ApiContext, resource: string, url: URL) {
  const rawLimit = Number(url.searchParams.get("limit") ?? 200)
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 1000) : 200
  const cursor = iso(url.searchParams.get("updated_since"))
  const rows = await runList(ctx, resource, cursor, limit)
  const hasMore = rows.length > limit
  const page = hasMore ? rows.slice(0, limit) : rows
  const items = await serialize(resource, page, ctx)
  return { items, nextCursor: hasMore ? (items.at(-1)?.updated_at as string) ?? null : null }
}

async function rawById(ctx: ApiContext, resource: string, id: string) {
  const parents = await parentIds(ctx, resource)
  if (parents && parents.length === 0) return null

  const build = (withDeleted: boolean) => {
    let query: any = ctx.db.from(RESOURCES[resource]!.table).select("*").eq("id", id)
    query = scope(query, ctx, resource)
    query = applyParent(query, resource, parents)
    if (resource === "truckings") return query.eq("is_deleted", false)
    return withDeleted ? query : query.is("deleted_at", null)
  }

  try {
    const result = await build(false)
    if (result.error) throw result.error
    return (result.data ?? null) as Row | null
  } catch (error) {
    if (!String((error as Row)?.message ?? error).includes("deleted_at")) throw error
    const result = await build(true)
    if (result.error) throw result.error
    return (result.data ?? null) as Row | null
  }
}

export async function getResource(ctx: ApiContext, resource: string, id: string) {
  const row = await rawById(ctx, resource, id)
  if (!row) throw errors.notFound(`${resource} record not found`)
  const [item] = await serialize(resource, [row], ctx)
  return item
}

function normalize(value: unknown) {
  if (typeof value === "boolean") return value
  if (value === "true") return true
  if (value === "false") return false
  if (Array.isArray(value) || (typeof value === "object" && value !== null)) return value
  return value
}

/** Map the client's flexible payload onto canonical database columns. */
export async function mapWrite(ctx: ApiContext, resource: string, body: Row, mode: "create" | "update") {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw errors.validation("Request body must be a JSON object")
  }

  const lookups = await getLookups(ctx)
  const aliases = ALIASES[resource] ?? {}
  const extras: Row = {}
  const canonical: Row = {}

  for (const [key, value] of Object.entries(body)) {
    if (["org_id", "created_at", "updated_at", "deleted_at", "server_time", "next_cursor"].includes(key)) continue
    if (["customer_name", "account_name", "owner_name", "outlet_name", "product_name_display", "category_name_display"].includes(key)) continue
    const target = aliases[key] ?? key
    // Auto-numbered columns are always generated by the database; ignore any
    // value supplied by API clients on create and update.
    if (isAutoNumberedField(RESOURCES[resource]!.table, target)) continue
    if (target === "price" && resource === "products") extras.price = value
    if (target === "stock" && resource === "products") extras.stock = value
    if (["lines", "items", "order_items"].includes(key) && resource === "orders") extras.lines = value
    canonical[target] = value
  }

  switch (resource) {
    case "accounts": {
      const typeValue = pick(body, ["account_type", "type"])
      if (typeValue) {
        const type = [...lookups.accountTypes.values()].find(
          (item) => item.type === typeValue || item.code === typeValue,
        )
        canonical.account_type_id = type?.id ?? null
      }
      delete canonical.account_type
      break
    }
    case "contacts":
    case "leads": {
      const name = pick(body, ["full_name", "lead_name", "name"])
      if (typeof name === "string") {
        const parts = name.trim().split(/\s+/)
        canonical.first_name = parts[0] ?? ""
        canonical.last_name = parts.slice(1).join(" ") || null
      }
      delete canonical.full_name
      delete canonical.lead_name
      delete canonical.name
      break
    }
    case "leads": {
      const source = pick(body, ["source", "source_name"])
      if (source) {
        const found = [...lookups.leadSources.values()].find(
          (item) => item.name === source || item.code === source,
        )
        canonical.source_id = found?.id ?? null
      }
      delete canonical.source
      delete canonical.source_name
      const stage = pick(body, ["status", "stage_name", "stage"])
      if (stage) {
        const code = String(stage).toUpperCase()
        const found = [...lookups.leadStages.values()].find(
          (item) => String(item.code).toUpperCase() === code || item.name === stage,
        )
        canonical.stage_id = found?.id ?? null
      }
      delete canonical.status
      delete canonical.stage_name
      delete canonical.stage
      break
    }
    case "opportunities": {
      const stage = pick(body, ["stage", "stage_name"])
      if (stage) {
        const found = [...lookups.opportunityStages.values()].find(
          (item) => item.name === stage || String(item.id) === String(stage),
        )
        canonical.stage_id = found?.id ?? stage
      }
      delete canonical.stage
      delete canonical.stage_name
      delete canonical.status
      break
    }
    case "outlets": {
      const territory = pick(body, ["territory", "territory_name"])
      if (territory) {
        const found = [...lookups.territories.values()].find((item) => item.name === territory)
        canonical.territory_id = found?.id ?? null
      }
      const outletType = pick(body, ["outlet_type", "outlet_type_name", "type"])
      if (outletType) {
        const found = [...lookups.outletTypes.values()].find(
          (item) =>
            item.name === outletType ||
            item.code === outletType ||
            String(item.id) === String(outletType),
        )
        canonical.outlet_type_id = found?.id ?? null
      }
      delete canonical.outlet_type
      delete canonical.outlet_type_name
      delete canonical.type
      delete canonical.territory
      delete canonical.territory_name
      delete canonical.route
      delete canonical.route_name
      delete canonical.contact_name
      delete canonical.phone
      break
    }
    case "products": {
      const category = pick(body, ["category", "category_name"])
      if (category) {
        const found = [...lookups.categories.values()].find((item) => item.name === category)
        canonical.category_id = found?.id ?? null
      }
      delete canonical.category
      delete canonical.category_name
      const uom = pick(body, ["uom", "uom_name", "unit"])
      if (uom) {
        const found = [...lookups.uoms.values()].find(
          (item) => item.code === uom || item.name === uom || String(item.id) === String(uom),
        )
        canonical.base_uom_id = found?.id ?? uom
      }
      const tax = pick(body, ["tax_rate"])
      if (tax !== undefined) {
        const found = [...lookups.taxRates.values()].find((item) => Number(item.rate) === Number(tax))
        canonical.tax_rate_id = found?.id ?? null
      }
      delete canonical.tax_rate
      delete canonical.price
      delete canonical.selling_price
      delete canonical.stock
      delete canonical.available_quantity
      delete canonical.warehouse_stock
      break
    }
    case "stock-levels":
      delete canonical.available
      delete canonical.available_quantity
      break
    case "orders":
      delete canonical.total
      delete canonical.discount
      delete canonical.tax
      delete canonical.lines
      delete canonical.items
      delete canonical.order_items
      break
    case "order-items":
      delete canonical.price
      break
    case "attendances": {
      const lat = pick(body, ["latitude"])
      const lng = pick(body, ["longitude"])
      if (lat !== undefined || lng !== undefined) canonical.location = ewkt(lat, lng)
      delete canonical.latitude
      delete canonical.longitude
      delete canonical.accuracy_m
      delete canonical.is_mock
      break
    }
    case "visits":
      delete canonical.latitude
      delete canonical.longitude
      delete canonical.photos
      break
    case "expenses":
      delete canonical.receipt_url
      delete canonical.attachment_url
      delete canonical.distance_km
      delete canonical.visit_id
      break
    case "expense-reports":
      delete canonical.total
      break
    default:
      break
  }

  const allowed = ALLOWED[resource] ?? Object.keys(canonical)
  const payload: Row = {}
  for (const key of allowed) {
    if (!(key in canonical)) continue
    if (mode === "update" && ["org_id", "id", "client_uuid"].includes(key)) continue
    if (canonical[key] !== undefined) payload[key] = normalize(canonical[key])
  }
  return { payload, extras }
}

async function applyDefaults(ctx: ApiContext, resource: string, payload: Row) {
  const lookups = await getLookups(ctx)
  if (!RESOURCES[resource]?.parent) payload.org_id = ctx.orgId

  if (CLIENT_UUID_TABLES.has(resource) && isUuid(payload.id)) payload.client_uuid = payload.id

  switch (resource) {
    case "accounts":
      payload.name = payload.name ?? "Unnamed account"
      break
    case "contacts":
      payload.first_name = payload.first_name ?? "Unnamed contact"
      break
    case "leads":
      payload.first_name = payload.first_name ?? "Unnamed lead"
      break
    case "opportunities":
      payload.opportunity_name = payload.opportunity_name ?? "Untitled opportunity"
      if (!payload.stage_id) {
        const stages = [...lookups.opportunityStages.values()].sort(
          (a, b) => Number(a.sort_order) - Number(b.sort_order),
        )
        if (stages[0]) payload.stage_id = stages[0].id
      }
      break
    case "opportunity-stages":
      payload.sort_order = payload.sort_order ?? 0
      break
    case "outlets":
      payload.name = payload.name ?? "Unnamed outlet"
      break
    case "products":
      payload.name = payload.name ?? "Unnamed product"
      if (!payload.base_uom_id && lookups.uoms.size) payload.base_uom_id = lookups.uoms.keys().next().value
      break
    case "uoms":
      payload.name = payload.name ?? "Unnamed UOM"
      break
    case "tax-rates":
      payload.name = payload.name ?? "Tax"
      payload.rate = payload.rate ?? 0
      break
    case "price-list-items":
      payload.price_list_id = payload.price_list_id ?? lookups.defaultPriceListId
      if (!payload.price_list_id) throw errors.validation("No default price list is configured")
      if (!payload.product_id) throw errors.validation("product_id is required", { product_id: ["required"] })
      if (!payload.uom_id) {
        payload.uom_id = lookups.products.get(String(payload.product_id))?.base_uom_id ?? null
      }
      payload.price = payload.price ?? 0
      payload.min_qty = payload.min_qty ?? 1
      break
    case "stock-levels": {
      if (!payload.warehouse_id) {
        const warehouse = await ctx.db.from("warehouses").select("id").eq("org_id", ctx.orgId).limit(1)
        payload.warehouse_id = (warehouse.data?.[0] as Row | undefined)?.id ?? null
      }
      if (!payload.warehouse_id) throw errors.validation("warehouse_id is required", { warehouse_id: ["required"] })
      if (!payload.product_id) throw errors.validation("product_id is required", { product_id: ["required"] })
      payload.on_hand = payload.on_hand ?? 0
      break
    }
    case "orders":
      payload.order_date = payload.order_date ?? new Date().toISOString().slice(0, 10)
      payload.currency_code = payload.currency_code ?? ctx.org?.currency_code ?? "USD"
      payload.salesperson_id = payload.salesperson_id ?? ctx.employee?.id ?? null
      if (!payload.account_id && payload.outlet_id) {
        payload.account_id = lookups.outlets.get(String(payload.outlet_id))?.account_id ?? null
      }
      if (!payload.account_id) throw errors.validation("account_id is required", { account_id: ["required"] })
      break
    case "order-items": {
      if (!payload.order_id) throw errors.validation("order_id is required", { order_id: ["required"] })
      if (!payload.product_id) throw errors.validation("product_id is required", { product_id: ["required"] })
      const product = lookups.products.get(String(payload.product_id))
      payload.uom_id = payload.uom_id ?? product?.base_uom_id
      payload.quantity = payload.quantity ?? 1
      payload.unit_price = payload.unit_price ?? lookups.priceByProduct.get(String(payload.product_id)) ?? 0
      payload.line_total = payload.line_total ?? Number(payload.quantity) * Number(payload.unit_price)
      break
    }
    case "visits":
      payload.employee_id = payload.employee_id ?? ctx.employee?.id
      if (!payload.employee_id) throw errors.validation("employee_id is required", { employee_id: ["required"] })
      if (!payload.outlet_id) throw errors.validation("outlet_id is required", { outlet_id: ["required"] })
      payload.status = payload.status ?? "planned"
      break
    case "attendances":
      payload.employee_id = payload.employee_id ?? ctx.employee?.id
      if (!payload.employee_id) throw errors.validation("employee_id is required", { employee_id: ["required"] })
      payload.work_date = payload.work_date ?? new Date().toISOString().slice(0, 10)
      payload.direction = payload.direction ?? "in"
      payload.occurred_at = payload.occurred_at ?? new Date().toISOString()
      payload.status = payload.status ?? "present"
      break
    case "expenses":
      payload.employee_id = payload.employee_id ?? ctx.employee?.id
      if (!payload.employee_id) throw errors.validation("employee_id is required", { employee_id: ["required"] })
      if (!payload.category_id && lookups.expenseCategories.size) {
        payload.category_id = lookups.expenseCategories.keys().next().value
      }
      if (!payload.category_id) throw errors.validation("category_id is required", { category_id: ["required"] })
      payload.date_from = payload.date_from ?? new Date().toISOString().slice(0, 10)
      if (payload.amount === undefined) throw errors.validation("Amount is required", { amount: ["required"] })
      break
    case "expense-reports":
      payload.employee_id = payload.employee_id ?? ctx.employee?.id
      if (!payload.employee_id) throw errors.validation("employee_id is required", { employee_id: ["required"] })
      payload.title = payload.title ?? "Expense report"
      break
    case "expense-categories":
      payload.name = payload.name ?? "Unnamed category"
      break
    case "approvals":
      if (!payload.entity_type || !payload.entity_id) {
        throw errors.validation("entity_type and entity_id are required")
      }
      payload.level = payload.level ?? 1
      payload.approver_id = payload.approver_id ?? ctx.user.id
      break
    case "notifications":
      payload.user_id = payload.user_id ?? ctx.user.id
      payload.title = payload.title ?? "Notification"
      break
    default:
      break
  }
  return payload
}

async function writeLines(ctx: ApiContext, orderId: string, lines: unknown) {
  if (!Array.isArray(lines)) return
  await ctx.db.from("order_items").delete().eq("order_id", orderId)
  if (lines.length === 0) return
  const lookups = await getLookups(ctx)
  const rows = lines.map((entry) => {
    const line = entry as Row
    const productId = pick(line, ["product_id", "id"])
    const product = lookups.products.get(String(productId))
    const item: Row = {
      order_id: orderId,
      product_id: line.product_id ?? productId,
      uom_id: line.uom_id ?? product?.base_uom_id,
      quantity: pick(line, ["quantity", "qty"]) ?? 1,
      unit_price: pick(line, ["unit_price", "price"]) ?? 0,
      discount_amount: pick(line, ["discount_amount", "discount"]) ?? 0,
      tax_amount: pick(line, ["tax_amount", "tax"]) ?? 0,
      line_total:
        pick(line, ["line_total", "total"]) ??
        Number(pick(line, ["quantity", "qty"]) ?? 1) * Number(pick(line, ["unit_price", "price"]) ?? 0),
    }
    if (isUuid(line.id)) item.id = line.id
    return item
  })
  const result = await ctx.db.from("order_items").insert(rows)
  if (result.error) throw result.error
}

async function writeProductPrice(ctx: ApiContext, productId: string, price: unknown, stock: unknown) {
  const lookups = await getLookups(ctx)
  const product = lookups.products.get(String(productId))
  if (price !== undefined && lookups.defaultPriceListId) {
    const result = await ctx.db.from("price_list_items").upsert(
      {
        price_list_id: lookups.defaultPriceListId,
        product_id: productId,
        uom_id: product?.base_uom_id,
        price: Number(price),
        min_qty: 1,
      },
      { onConflict: "price_list_id,product_id,uom_id,min_qty" },
    )
    if (result.error) throw result.error
  }
  if (stock !== undefined) {
    const warehouse = await ctx.db.from("warehouses").select("id").eq("org_id", ctx.orgId).limit(1)
    const warehouseId = (warehouse.data?.[0] as Row | undefined)?.id
    if (warehouseId) {
      const result = await ctx.db
        .from("stock_levels")
        .update({ on_hand: Number(stock), updated_at: new Date().toISOString() })
        .eq("product_id", productId)
        .eq("warehouse_id", warehouseId)
      if (result.error) throw result.error
    }
  }
}

export async function createResource(ctx: ApiContext, resource: string, body: Row) {
  const { payload, extras } = await mapWrite(ctx, resource, body, "create")
  await applyDefaults(ctx, resource, payload)
  const now = new Date().toISOString()
  payload.updated_at = now

  const result = await ctx.db.from(RESOURCES[resource]!.table).insert(payload).select("*").single()
  if (result.error) {
    // Idempotent replay of an offline mutation with the same client UUID.
    if (result.error.code === "23505" && payload.client_uuid) {
      const existing = await ctx.db
        .from(RESOURCES[resource]!.table)
        .select("*")
        .eq("org_id", ctx.orgId)
        .eq("client_uuid", payload.client_uuid)
        .maybeSingle()
      if (existing.data) {
        const [item] = await serialize(resource, [existing.data as Row], ctx)
        return item
      }
    }
    throw result.error
  }

  const row = result.data as Row
  if (resource === "orders" && extras.lines) await writeLines(ctx, row.id, extras.lines)
  if (resource === "products") await writeProductPrice(ctx, row.id, extras.price, extras.stock)

  const [item] = await serialize(resource, [row], ctx)
  return item
}

export async function updateResource(ctx: ApiContext, resource: string, id: string, body: Row) {
  const existing = await rawById(ctx, resource, id)
  if (!existing) throw errors.notFound(`${resource} record not found`)

  const { payload, extras } = await mapWrite(ctx, resource, body, "update")

  if (resource === "opportunities" && body.status) {
    const status = String(body.status).toLowerCase()
    const lookups = await getLookups(ctx)
    if (status === "won" || status === "lost") {
      const stage = [...lookups.opportunityStages.values()].find((item) =>
        status === "won" ? item.is_won : item.is_lost,
      )
      if (stage) payload.stage_id = stage.id
      if (status === "lost" && body.lost_reason) payload.lost_reason = body.lost_reason
    }
  }

  const table = RESOURCES[resource]!.table
  payload.updated_at = new Date().toISOString()
  if (["visits", "orders", "expenses", "sales_transactions", "attendances"].includes(table)) {
    payload.synced_at = payload.updated_at
  }

  if (Object.keys(payload).length > 1) {
    const parents = await parentIds(ctx, resource)
    let query: any = ctx.db.from(table).update(payload).eq("id", id)
    query = scope(query, ctx, resource)
    query = applyParent(query, resource, parents)
    const result = await query.select("*").single()
    if (result.error) throw result.error
  }

  if (resource === "orders" && extras.lines) await writeLines(ctx, id, extras.lines)
  if (resource === "products") await writeProductPrice(ctx, id, extras.price, extras.stock)

  const updated = await rawById(ctx, resource, id)
  if (!updated) throw errors.notFound(`${resource} record not found`)
  const [item] = await serialize(resource, [updated], ctx)
  return item
}

export async function deleteResource(ctx: ApiContext, resource: string, id: string) {
  const existing = await rawById(ctx, resource, id)
  if (!existing) throw errors.notFound(`${resource} record not found`)
  const now = new Date().toISOString()
  const parents = await parentIds(ctx, resource)
  if (resource === "truckings") {
    let query: any = ctx.db
      .from(RESOURCES[resource]!.table)
      .update({ is_deleted: true, updated_at: now })
      .eq("id", id)
    query = scope(query, ctx, resource)
    query = applyParent(query, resource, parents)
    const result = await query
    if (result.error) throw result.error
    return { ok: true, id, is_deleted: true }
  }
  let query: any = ctx.db
    .from(RESOURCES[resource]!.table)
    .update({ deleted_at: now, updated_at: now })
    .eq("id", id)
  query = scope(query, ctx, resource)
  query = applyParent(query, resource, parents)
  const result = await query
  if (result.error) throw result.error
  return { ok: true, id, deleted_at: now }
}
