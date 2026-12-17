import { base, bool, dec, fullName, geo, iso, num } from "@/lib/api/v1/format"
import { employeeName, getLookups } from "@/lib/api/v1/lookups"
import type { ApiContext, Row } from "@/lib/api/v1/types"

const LEAD_STATUS: Record<string, string> = {
  NEW: "new",
  CONT: "contacted",
  QUAL: "qualified",
  UNQ: "unqualified",
  CONV: "converted",
}

/** Serialize a page of rows for a resource. Batch-oriented so related rows
 *  (order lines, visit photos, pings) are fetched once per page. */
export async function serialize(resource: string, rows: Row[], ctx: ApiContext): Promise<Row[]> {
  if (rows.length === 0) return []
  const lookups = await getLookups(ctx)
  const currency = (ctx.org?.currency_code as string) ?? "USD"

  switch (resource) {
    case "accounts":
      return rows.map((row) => ({
        ...base(row),
        name: row.name,
        account_no: row.account_no,
        account_type:
          lookups.accountTypes.get(String(row.account_type_id))?.type ?? row.account_type ?? null,
        owner_name: employeeName(ctx, row.owner_id),
        credit_limit: dec(row.credit_limit, 2),
        balance: dec(lookups.accountBalances.get(row.id) ?? 0, 2),
        payment_term_days: num(row.payment_term_days) ?? 0,
        status: row.status,
        currency_code: currency,
        billing_address: row.billing_address ?? null,
        shipping_address: row.shipping_address ?? null,
      }))

    case "contacts":
      return rows.map((row) => ({
        ...base(row),
        first_name: row.first_name,
        last_name: row.last_name,
        full_name: fullName(row.first_name, row.last_name),
        name: fullName(row.first_name, row.last_name),
        account_id: row.account_id ?? null,
        title: row.title ?? null,
        position: row.title ?? null,
        email: row.email ?? null,
        phone: row.phone ?? null,
        status: "active",
      }))

    case "leads": {
      const byId = (id: unknown) => lookups.leadStages.get(String(id))
      return rows.map((row) => {
        const stage = byId(row.stage_id)
        const status = row.converted_at ? "converted" : LEAD_STATUS[String(stage?.code ?? "").toUpperCase()] ?? null
        const source = lookups.leadSources.get(String(row.source_id))
        return {
          ...base(row),
          first_name: row.first_name ?? null,
          last_name: row.last_name ?? null,
          lead_name: fullName(row.first_name, row.last_name),
          company: row.company ?? null,
          source: source?.name ?? null,
          source_name: source?.name ?? null,
          stage_name: stage?.name ?? null,
          status: status ?? String(stage?.code ?? "new").toLowerCase(),
          owner_name: employeeName(ctx, row.owner_id),
          phone: row.phone ?? null,
          email: row.email ?? null,
          annual_revenue: dec(row.annual_revenue, 2),
          remarks: row.remarks ?? null,
          notes: row.remarks ?? null,
          ...geo(row.location),
          converted_at: iso(row.converted_at),
          created_at: iso(row.created_at),
        }
      })
    }

    case "opportunities":
      return rows.map((row) => {
        const stage = lookups.opportunityStages.get(String(row.stage_id))
        const status = stage?.is_won ? "won" : stage?.is_lost || row.lost_reason ? "lost" : "open"
        return {
          ...base(row),
          opportunity_name: row.opportunity_name,
          name: row.opportunity_name,
          account_id: row.account_id,
          account_name: lookups.accounts.get(String(row.account_id))?.name ?? null,
          stage_id: row.stage_id,
          stage_name: stage?.name ?? null,
          stage: stage?.name ?? null,
          probability: num(stage?.probability) ?? 0,
          status,
          amount: dec(row.amount, 2),
          value: dec(row.amount, 2),
          close_date: row.close_date ?? null,
          expected_close_date: row.close_date ?? null,
          owner_name: employeeName(ctx, row.owner_id),
          lost_reason: row.lost_reason ?? null,
        }
      })

    case "opportunity-stages":
      return rows.map((row) => ({
        ...base(row),
        name: row.name,
        sort_order: num(row.sort_order) ?? 0,
        probability: num(row.probability) ?? 0,
        is_won: bool(row.is_won),
        is_lost: bool(row.is_lost),
      }))

    case "outlets": {
      const accountIds = [...new Set(rows.map((row) => row.account_id).filter(Boolean))] as string[]
      const contactByAccount = new Map<string, Row>()
      if (accountIds.length) {
        const result = await ctx.db
          .from("contacts")
          .select("account_id,first_name,last_name,phone,is_primary")
          .in("account_id", accountIds)
        for (const contact of (result.data ?? []) as Row[]) {
          if (!contactByAccount.has(contact.account_id) || contact.is_primary) {
            contactByAccount.set(contact.account_id, contact)
          }
        }
      }
      return rows.map((row) => {
        const contact = contactByAccount.get(row.account_id)
        const photos = Array.isArray(row.photos) ? row.photos : []
        return {
          ...base(row),
          name: row.name,
          outlet_code: row.outlet_code,
          code: row.outlet_code,
          account_id: row.account_id ?? null,
          outlet_type_id: row.outlet_type_id ?? null,
          outlet_type: lookups.outletTypes.get(String(row.outlet_type_id))?.name ?? null,
          territory: lookups.territories.get(String(row.territory_id))?.name ?? null,
          territory_name: lookups.territories.get(String(row.territory_id))?.name ?? null,
          route_name: lookups.routeByOutlet.get(row.id) ?? null,
          address: row.address ?? null,
          ...geo(row.location),
          geofence_radius_m: num(row.geofence_radius_m) ?? 100,
          status: row.status,
          contact_name: contact ? fullName(contact.first_name, contact.last_name) : null,
          phone: contact?.phone ?? null,
          photo_url: typeof photos[0] === "string" ? photos[0] : (photos[0]?.url ?? null),
        }
      })
    }

    case "products":
      return rows.map((row) => {
        const stock = lookups.stockByProduct.get(row.id) ?? { available: 0, onHand: 0 }
        return {
          ...base(row),
          name: row.name,
          product_name: row.name,
          sku: row.sku,
          code: row.sku,
          barcode: row.barcode ?? null,
          category: lookups.categories.get(String(row.category_id))?.name ?? null,
          category_name: lookups.categories.get(String(row.category_id))?.name ?? null,
          uom: lookups.uoms.get(String(row.base_uom_id))?.code ?? lookups.uoms.get(String(row.base_uom_id))?.name ?? null,
          uom_name: lookups.uoms.get(String(row.base_uom_id))?.name ?? null,
          price: dec(lookups.priceByProduct.get(row.id) ?? 0, 2),
          selling_price: dec(lookups.priceByProduct.get(row.id) ?? 0, 2),
          tax_rate: dec(lookups.taxRates.get(String(row.tax_rate_id))?.rate ?? 0, 3),
          stock: dec(stock.available, 3),
          available_quantity: dec(stock.available, 3),
          warehouse_stock: dec(stock.onHand, 3),
          image_url: row.image_url ?? null,
          is_active: bool(row.is_active),
          active: bool(row.is_active),
        }
      })

    case "uoms":
      return rows.map((row) => ({ ...base(row), id: row.id, code: row.code, name: row.name }))

    case "tax-rates":
      return rows.map((row) => ({
        ...base(row),
        id: row.id,
        name: row.name,
        rate: dec(row.rate, 3),
        is_inclusive: bool(row.is_inclusive),
      }))

    case "price-list-items":
      return rows.map((row) => ({
        ...base(row),
        id: row.id ?? `${row.price_list_id}:${row.product_id}:${row.uom_id}:${row.min_qty}`,
        price_list_id: row.price_list_id,
        product_id: row.product_id,
        product_name: lookups.products.get(String(row.product_id))?.name ?? null,
        uom_id: row.uom_id,
        uom: lookups.uoms.get(String(row.uom_id))?.code ?? null,
        price: dec(row.price, 2),
        min_qty: dec(row.min_qty, 3),
      }))

    case "stock-levels":
      return rows.map((row) => ({
        ...base(row),
        id: row.id,
        product_id: row.product_id,
        product_name: lookups.products.get(String(row.product_id))?.name ?? null,
        warehouse_id: row.warehouse_id,
        on_hand: dec(row.on_hand, 3),
        reserved: dec(row.reserved, 3),
        available: dec(row.available ?? Number(row.on_hand ?? 0) - Number(row.reserved ?? 0), 3),
        reorder_level: dec(row.reorder_level, 3),
      }))

    case "orders":
    case "order-items": {
      const orderIds = [...new Set(rows.map((row) => resource === "orders" ? row.id : row.order_id))] as string[]
      const itemsByOrder = new Map<string, Row[]>()
      if (orderIds.length) {
        const result = await ctx.db.from("order_items").select("*").in("order_id", orderIds)
        for (const item of (result.data ?? []) as Row[]) {
          const list = itemsByOrder.get(item.order_id) ?? []
          list.push(item)
          itemsByOrder.set(item.order_id, list)
        }
      }

      const line = (item: Row) => {
        const product = lookups.products.get(String(item.product_id))
        return {
          ...base(item),
          id: item.id,
          product_id: item.product_id,
          product_name: product?.name ?? null,
          sku: product?.sku ?? null,
          uom_id: item.uom_id,
          uom: lookups.uoms.get(String(item.uom_id))?.code ?? null,
          quantity: dec(item.quantity, 3),
          qty: dec(item.quantity, 3),
          unit_price: dec(item.unit_price, 2),
          price: dec(item.unit_price, 2),
          discount_amount: dec(item.discount_amount, 2),
          tax_amount: dec(item.tax_amount, 2),
          line_total: dec(item.line_total, 2),
        }
      }

      if (resource === "order-items") return rows.map(line)

      return rows.map((row) => ({
        ...base(row),
        order_no: row.order_no,
        order_number: row.order_no,
        account_id: row.account_id,
        account_name: lookups.accounts.get(String(row.account_id))?.name ?? null,
        outlet_id: row.outlet_id ?? null,
        outlet_name: lookups.outlets.get(String(row.outlet_id))?.name ?? null,
        status: row.status,
        order_date: row.order_date,
        delivery_date: row.delivery_date ?? null,
        subtotal: dec(row.subtotal, 2),
        discount_total: dec(row.discount_total, 2),
        discount: dec(row.discount_total, 2),
        tax_total: dec(row.tax_total, 2),
        tax: dec(row.tax_total, 2),
        grand_total: dec(row.grand_total, 2),
        total: dec(row.grand_total, 2),
        currency_code: row.currency_code ?? currency,
        notes: row.notes ?? null,
        lines: (itemsByOrder.get(row.id) ?? []).map(line),
        items: (itemsByOrder.get(row.id) ?? []).map(line),
        order_items: (itemsByOrder.get(row.id) ?? []).map(line),
      }))
    }

    case "visits": {
      const ids = rows.map((row) => row.id as string)
      const photoResult = await ctx.db.from("visit_photos").select("visit_id,file_url").in("visit_id", ids)
      const photosByVisit = new Map<string, string[]>()
      for (const photo of (photoResult.data ?? []) as Row[]) {
        const list = photosByVisit.get(photo.visit_id) ?? []
        list.push(photo.file_url)
        photosByVisit.set(photo.visit_id, list)
      }
      return rows.map((row) => {
        const outlet = lookups.outlets.get(String(row.outlet_id))
        const point = geo(row.check_in_loc ?? row.check_out_loc)
        return {
          ...base(row),
          outlet_id: row.outlet_id,
          outlet_name: outlet?.name ?? null,
          account_id: outlet?.account_id ?? null,
          account_name: lookups.accounts.get(String(outlet?.account_id))?.name ?? null,
          planned_date: row.planned_date ?? null,
          scheduled_at: row.planned_date ?? null,
          visit_date: row.planned_date ?? null,
          status: row.status,
          check_in_at: iso(row.check_in_at),
          checked_in_at: iso(row.check_in_at),
          check_out_at: iso(row.check_out_at),
          checked_out_at: iso(row.check_out_at),
          latitude: point.latitude,
          longitude: point.longitude,
          distance_from_outlet_m: dec(row.distance_from_outlet_m, 2),
          photos: photosByVisit.get(row.id) ?? [],
          notes: row.status === "skipped" ? (row.skip_reason ?? row.notes ?? null) : (row.notes ?? null),
          skip_reason: row.skip_reason ?? null,
        }
      })
    }

    case "attendances": {
      const times = rows.map((row) => iso(row.occurred_at)).filter(Boolean) as string[]
      const pings = new Map<string, Row>()
      if (times.length) {
        const from = new Date(Math.min(...times.map((time) => new Date(time).getTime())) - 5 * 60_000).toISOString()
        const to = new Date(Math.max(...times.map((time) => new Date(time).getTime())) + 5 * 60_000).toISOString()
        const result = await ctx.db
          .from("location_pings")
          .select("employee_id,recorded_at,accuracy_m,is_mock")
          .eq("org_id", ctx.orgId)
          .gte("recorded_at", from)
          .lte("recorded_at", to)
        for (const ping of (result.data ?? []) as Row[]) {
          const key = `${ping.employee_id}:${new Date(ping.recorded_at).getTime()}`
          pings.set(key, ping)
        }
      }

      return rows.map((row) => {
        const point = geo(row.location)
        const occurredAt = iso(row.occurred_at)
        const isIn = row.direction === "in"
        const ping = occurredAt
          ? [...pings.entries()]
              .filter(([key]) => key.startsWith(`${row.employee_id}:`))
              .map(([key, value]) => ({ value, delta: Math.abs(Number(key.split(":")[1]) - new Date(occurredAt).getTime()) }))
              .sort((a, b) => a.delta - b.delta)[0]?.value
          : null
        return {
          ...base(row),
          employee_id: row.employee_id,
          work_date: row.work_date,
          date: row.work_date,
          attendance_date: row.work_date,
          direction: row.direction ?? "in",
          occurred_at: occurredAt,
          clock_in_at: isIn ? occurredAt : null,
          clock_out_at: isIn ? null : occurredAt,
          clock_in_photo: isIn ? row.photo ?? null : null,
          clock_out_photo: isIn ? null : row.photo ?? null,
          photo: row.photo ?? null,
          latitude: point.latitude,
          longitude: point.longitude,
          accuracy_m: ping ? dec(ping.accuracy_m, 2) : null,
          is_mock: ping ? bool(ping.is_mock) : false,
          status: row.status,
          late_minutes: num(row.late_minutes) ?? 0,
          overtime_minutes: num(row.overtime_minutes) ?? 0,
          is_within_geofence: bool(row.is_within_geofence),
          remarks: row.remarks ?? null,
          notes: row.remarks ?? null,
        }
      })
    }

    case "expenses":
      return rows.map((row) => ({
        ...base(row),
        report_id: row.report_id ?? null,
        category_id: row.category_id,
        category_name: lookups.expenseCategories.get(String(row.category_id))?.name ?? null,
        amount: dec(row.amount, 2),
        date_from: row.date_from ?? row.expense_date ?? null,
        date: row.date_from ?? row.expense_date ?? null,
        expense_date: row.date_from ?? row.expense_date ?? null,
        description: row.description ?? null,
        attachment_path: row.attachment_path ?? row.receipt_url ?? null,
        receipt_url: row.receipt_url ?? row.attachment_path ?? null,
        attachment_url: row.receipt_url ?? row.attachment_path ?? null,
        status: row.status,
        distance_km: dec(row.distance_km, 2),
        visit_id: row.visit_id ?? null,
        currency_code: currency,
      }))

    case "expense-reports":
      return rows.map((row) => ({
        ...base(row),
        report_no: row.report_no,
        title: row.title ?? null,
        total_expense: dec(row.total_expense, 2),
        total: dec(row.total_expense, 2),
        status: row.status,
        submitted_at: iso(row.submitted_at),
        reimbursed_at: iso(row.reimbursed_at),
        currency_code: currency,
      }))

    case "expense-categories":
      return rows.map((row) => ({
        ...base(row),
        name: row.name,
        max_amount: dec(row.max_amount, 2),
        requires_receipt: bool(row.requires_receipt),
        is_active: true,
      }))

    case "approvals": {
      const workflowIds = [...new Set(rows.map((row) => row.workflow_id).filter(Boolean))] as string[]
      const expenseIds = rows.filter((row) => row.entity_type === "expenses").map((row) => row.entity_id as string)
      const [workflowsResult, expensesResult] = await Promise.all([
        workflowIds.length
          ? ctx.db.from("approval_workflows").select("id,module,name").in("id", workflowIds)
          : Promise.resolve({ data: [] as Row[] }),
        expenseIds.length
          ? ctx.db.from("expenses").select("id,amount,description").in("id", expenseIds)
          : Promise.resolve({ data: [] as Row[] }),
      ])
      const workflows = new Map(((workflowsResult.data ?? []) as Row[]).map((row) => [row.id, row]))
      const expenses = new Map(((expensesResult.data ?? []) as Row[]).map((row) => [row.id, row]))

      return rows.map((row) => {
        const entityType = String(row.entity_type ?? "").replace(/_/g, "-")
        const expenseReport = lookups.expenseReports.get(String(row.entity_id))
        const order = lookups.orders.get(String(row.entity_id))
        const expense = expenses.get(String(row.entity_id))
        const workflow = workflows.get(row.workflow_id)
        const requesterId = expenseReport?.employee_id ?? order?.salesperson_id ?? null
        const amount = expenseReport?.total_expense ?? order?.grand_total ?? expense?.amount ?? 0
        const title = expenseReport?.title ?? order?.order_no ?? expense?.description ?? null
        return {
          ...base(row),
          approval_type: workflow?.module ?? entityType,
          entity_type: row.entity_type,
          entity_id: row.entity_id,
          requester_name: employeeName(ctx, requesterId) ?? null,
          amount: dec(amount, 2),
          currency_code: currency,
          status: row.status,
          level: num(row.level) ?? 1,
          created_at: iso(row.created_at),
          acted_at: iso(row.acted_at),
          remarks: row.remarks ?? null,
          entity_snapshot: { title: title ?? null, amount: dec(amount, 2), order_no: order?.order_no ?? null },
        }
      })
    }

    case "notifications":
      return rows.map((row) => {
        const parsed = parseLink(row.link)
        return {
          ...base(row),
          title: row.title,
          body: row.body ?? null,
          link: row.link ?? null,
          type: parsed.entity_type,
          entity_type: parsed.entity_type,
          entity_id: parsed.entity_id,
          read_at: iso(row.read_at),
          created_at: iso(row.created_at),
        }
      })

    default:
      return rows.map((row) => base(row))
  }
}

function parseLink(link: unknown) {
  if (typeof link !== "string") return { entity_type: null, entity_id: null }
  const match = link.match(/(orders|approvals|visits|accounts|expense-reports|opportunities|leads|products)\/([0-9a-f-]{36})/i)
  if (!match) return { entity_type: null, entity_id: null }
  return { entity_type: match[1]!.toLowerCase(), entity_id: match[2] }
}
