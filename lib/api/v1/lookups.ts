/* eslint-disable @typescript-eslint/no-explicit-any -- untyped PostgREST rows */
import type { ApiContext, Lookups, Row } from "@/lib/api/v1/types"

type Query = PromiseLike<{ data: any; error: any }>

async function rows(query: Query): Promise<Row[]> {
  try {
    const result = await query
    if (result.error) console.error("[api/v1/lookups] query failed", result.error)
    return (result.data ?? []) as Row[]
  } catch (error) {
    console.error("[api/v1/lookups] query threw", error)
    return []
  }
}

function toMap(items: Row[], key = "id") {
  return new Map(items.map((item) => [item[key] as string, item]))
}

/** Per-request, org-scoped lookup cache. Serializers use it to compose names
 *  and derived values without issuing one query per row. */
export async function getLookups(ctx: ApiContext): Promise<Lookups> {
  if (ctx.lookups) return ctx.lookups

  const db = ctx.db
  const org = ctx.orgId

  const [
    employees,
    accounts,
    outlets,
    products,
    uoms,
    taxRates,
    categories,
    accountTypes,
    outletTypes,
    leadStages,
    leadSources,
    opportunityStages,
    expenseCategories,
    territories,
    routes,
    expenseReports,
    orders,
    invoices,
    priceLists,
    warehouses,
  ] = await Promise.all([
    rows(db.from("employees").select("id,first_name,last_name,employee_no").eq("org_id", org)),
    rows(db.from("accounts").select("id,name,account_no,owner_id").eq("org_id", org)),
    rows(db.from("outlets").select("id,name,outlet_code,account_id,photos").eq("org_id", org)),
    rows(db.from("products").select("id,name,sku,base_uom_id,tax_rate_id,category_id").eq("org_id", org)),
    rows(db.from("uoms").select("id,code,name").eq("org_id", org)),
    rows(db.from("tax_rates").select("id,name,rate").eq("org_id", org)),
    rows(db.from("product_categories").select("id,name").eq("org_id", org)),
    rows(db.from("account_types").select("id,type,code").eq("org_id", org)),
    rows(db.from("outlet_types").select("id,code,name").eq("org_id", org)),
    rows(db.from("lead_stages").select("id,code,name,status").eq("org_id", org)),
    rows(db.from("lead_sources").select("id,code,name,status").eq("org_id", org)),
    rows(db.from("opportunity_stages").select("id,name,probability,is_won,is_lost,sort_order").eq("org_id", org)),
    rows(db.from("expense_categories").select("id,name,max_amount,requires_receipt").eq("org_id", org)),
    rows(db.from("territories").select("id,name").eq("org_id", org)),
    rows(db.from("routes").select("id,name").eq("org_id", org)),
    rows(db.from("expense_reports").select("id,title,total_expense,employee_id").eq("org_id", org)),
    rows(db.from("orders").select("id,order_no,grand_total,salesperson_id").eq("org_id", org)),
    rows(db.from("invoices").select("id,account_id,total,amount_paid,status").eq("org_id", org)),
    rows(db.from("price_lists").select("id,is_default,currency_code").eq("org_id", org)),
    rows(db.from("warehouses").select("id").eq("org_id", org)),
  ])

  const outletIds = outlets.map((item) => item.id as string)
  const priceListIds = priceLists.map((item) => item.id as string)
  const warehouseIds = warehouses.map((item) => item.id as string)

  const [routeStops, priceListItems, stockLevels] = await Promise.all([
    rows(db.from("route_stops").select("route_id,outlet_id,sequence").in("outlet_id", outletIds)),
    rows(db.from("price_list_items").select("price_list_id,product_id,uom_id,price,min_qty").in("price_list_id", priceListIds)),
    rows(db.from("stock_levels").select("product_id,on_hand,available,warehouse_id").in("warehouse_id", warehouseIds)),
  ])

  const defaultPriceList = priceLists.find((item) => item.is_default)
  const defaultPriceListId = (defaultPriceList?.id as string) ?? priceListIds[0] ?? null

  const priceByProduct = new Map<string, number>()
  for (const item of priceListItems) {
    if (defaultPriceListId && item.price_list_id === defaultPriceListId && Number(item.min_qty) <= 1) {
      priceByProduct.set(item.product_id as string, Number(item.price))
    }
  }

  const stockByProduct = new Map<string, { available: number; onHand: number }>()
  for (const item of stockLevels) {
    const key = item.product_id as string
    const current = stockByProduct.get(key) ?? { available: 0, onHand: 0 }
    current.available += Number(item.available ?? 0)
    current.onHand += Number(item.on_hand ?? 0)
    stockByProduct.set(key, current)
  }

  const routeByOutlet = new Map<string, string>()
  for (const stop of [...routeStops].sort((a, b) => Number(a.sequence) - Number(b.sequence))) {
    if (!routeByOutlet.has(stop.outlet_id)) {
      routeByOutlet.set(stop.outlet_id, routes.find((route) => route.id === stop.route_id)?.name ?? "")
    }
  }

  const accountBalances = new Map<string, number>()
  for (const invoice of invoices) {
    if (invoice.status === "void") continue
    const outstanding = Number(invoice.total ?? 0) - Number(invoice.amount_paid ?? 0)
    accountBalances.set(invoice.account_id, (accountBalances.get(invoice.account_id) ?? 0) + outstanding)
  }

  ctx.lookups = {
    employees: toMap(employees),
    accounts: toMap(accounts),
    outlets: toMap(outlets),
    products: toMap(products),
    uoms: toMap(uoms),
    taxRates: toMap(taxRates),
    categories: toMap(categories),
    accountTypes: toMap(accountTypes),
    outletTypes: toMap(outletTypes),
    leadStages: toMap(leadStages),
    leadSources: toMap(leadSources),
    opportunityStages: toMap(opportunityStages),
    expenseCategories: toMap(expenseCategories),
    territories: toMap(territories),
    routes: toMap(routes),
    routeByOutlet,
    expenseReports: toMap(expenseReports),
    orders: toMap(orders),
    accountBalances,
    defaultPriceListId,
    priceByProduct,
    stockByProduct,
  }
  return ctx.lookups
}

export function employeeName(ctx: ApiContext, id: unknown) {
  if (!id) return null
  const employee = ctx.lookups?.employees.get(String(id))
  if (!employee) return null
  return [employee.first_name, employee.last_name].filter(Boolean).join(" ") || null
}

export async function lookupById(ctx: ApiContext, table: string, id: unknown) {
  if (!id) return null
  const lookups = await getLookups(ctx)
  const key = table as keyof Lookups
  const candidate = lookups[key]
  return candidate instanceof Map ? ((candidate as Map<string, Row>).get(String(id)) ?? null) : null
}
