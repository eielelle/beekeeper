/**
 * Centralized document and code numbering definitions.
 *
 * Keep this list in sync with the `document_numbering` seed values in
 * supabase/migrations/20261217092000_document_numbering.sql.
 */

export const DEFAULT_NUMBERING_PADDING = 4

/** Shape of a per-organization rule row from public.document_numbering. */
export type NumberingRule = {
  id: string
  scope: string
  label: string
  prefix: string
  padding: number
  next_value: number
}

/** Formatted next-number previews keyed by numbering scope. */
export type NumberingPreviews = Record<string, string>

export type NumberingDefinition = {
  scope: string
  table: string
  column: string
  label: string
  prefix: string
}

export const NUMBERING_DEFINITIONS: readonly NumberingDefinition[] = [
  {
    scope: "departments.code",
    table: "departments",
    column: "code",
    label: "Department code",
    prefix: "DEP",
  },
  {
    scope: "product_brands.code",
    table: "product_brands",
    column: "code",
    label: "Product brand code",
    prefix: "BRD",
  },
  {
    scope: "product_types.code",
    table: "product_types",
    column: "code",
    label: "Product type code",
    prefix: "PTY",
  },
  {
    scope: "warehouses.code",
    table: "warehouses",
    column: "code",
    label: "Warehouse code",
    prefix: "WH",
  },
  {
    scope: "uoms.code",
    table: "uoms",
    column: "code",
    label: "Unit of measure code",
    prefix: "UOM",
  },
  {
    scope: "uom_groups.code",
    table: "uom_groups",
    column: "code",
    label: "UOM group code",
    prefix: "UGP",
  },
  {
    scope: "promos.code",
    table: "promos",
    column: "code",
    label: "Promo code",
    prefix: "PRM",
  },
  {
    scope: "employment_types.code",
    table: "employment_types",
    column: "code",
    label: "Employment type code",
    prefix: "EMT",
  },
  {
    scope: "account_types.code",
    table: "account_types",
    column: "code",
    label: "Account type code",
    prefix: "ACT",
  },
  {
    scope: "account_sources.code",
    table: "account_sources",
    column: "code",
    label: "Account source code",
    prefix: "ACS",
  },
  {
    scope: "account_groups.code",
    table: "account_groups",
    column: "code",
    label: "Account group code",
    prefix: "ACG",
  },
  {
    scope: "outlet_types.code",
    table: "outlet_types",
    column: "code",
    label: "Outlet type code",
    prefix: "OLT",
  },
  {
    scope: "lead_stages.code",
    table: "lead_stages",
    column: "code",
    label: "Lead stage code",
    prefix: "LDS",
  },
  {
    scope: "lead_sources.code",
    table: "lead_sources",
    column: "code",
    label: "Lead source code",
    prefix: "LSR",
  },
  {
    scope: "contact_sources.code",
    table: "contact_sources",
    column: "code",
    label: "Contact source code",
    prefix: "CTS",
  },
  {
    scope: "cash_advance_purposes.code",
    table: "cash_advance_purposes",
    column: "code",
    label: "Cash advance purpose code",
    prefix: "CAP",
  },
  {
    scope: "bdf_areas.code",
    table: "bdf_areas",
    column: "code",
    label: "BDF area code",
    prefix: "BDA",
  },
  {
    scope: "bdf_categories.code",
    table: "bdf_categories",
    column: "code",
    label: "BDF category code",
    prefix: "BDC",
  },
  {
    scope: "employees.employee_no",
    table: "employees",
    column: "employee_no",
    label: "Employee number",
    prefix: "EMP",
  },
  {
    scope: "accounts.account_no",
    table: "accounts",
    column: "account_no",
    label: "Account number",
    prefix: "ACC",
  },
  {
    scope: "outlets.outlet_code",
    table: "outlets",
    column: "outlet_code",
    label: "Outlet code",
    prefix: "OUT",
  },
  {
    scope: "products.sku",
    table: "products",
    column: "sku",
    label: "Product SKU",
    prefix: "SKU",
  },
  {
    scope: "batches.batch_no",
    table: "batches",
    column: "batch_no",
    label: "Batch number",
    prefix: "BAT",
  },
  {
    scope: "production_orders.order_no",
    table: "production_orders",
    column: "order_no",
    label: "Production order number",
    prefix: "MO",
  },
  {
    scope: "orders.order_no",
    table: "orders",
    column: "order_no",
    label: "Sales order number",
    prefix: "SO",
  },
  {
    scope: "sales_transactions.txn_no",
    table: "sales_transactions",
    column: "txn_no",
    label: "Sales transaction number",
    prefix: "TXN",
  },
  {
    scope: "expense_reports.report_no",
    table: "expense_reports",
    column: "report_no",
    label: "Expense report number",
    prefix: "ER",
  },
  {
    scope: "invoices.invoice_no",
    table: "invoices",
    column: "invoice_no",
    label: "Invoice number",
    prefix: "INV",
  },
  {
    scope: "payments.payment_no",
    table: "payments",
    column: "payment_no",
    label: "Payment number",
    prefix: "PAY",
  },
  {
    scope: "service_tickets.ticket_no",
    table: "service_tickets",
    column: "ticket_no",
    label: "Service ticket number",
    prefix: "TKT",
  },
]

const numberingByField = new Map(
  NUMBERING_DEFINITIONS.map((definition) => [
    `${definition.table}.${definition.column}`,
    definition,
  ]),
)

const numberingByScope = new Map(
  NUMBERING_DEFINITIONS.map((definition, index) => [
    definition.scope,
    { definition, index },
  ]),
)

export function getNumberingDefinition(table: string, column: string) {
  return numberingByField.get(`${table}.${column}`) ?? null
}

export function isAutoNumberedField(table: string, column: string) {
  return numberingByField.has(`${table}.${column}`)
}

/** Sort database rules into the stable order used by the configuration page. */
export function numberingScopeOrder(scope: string) {
  return numberingByScope.get(scope)?.index ?? NUMBERING_DEFINITIONS.length
}

/** Return the next generated value for previews. */
export function formatNumberingPreview(
  prefix: string,
  nextValue: number,
  padding = DEFAULT_NUMBERING_PADDING,
) {
  const cleanPrefix = String(prefix ?? "").trim().toUpperCase() || "PREFIX"
  const sequence =
    Number.isFinite(nextValue) && nextValue >= 1 ? Math.trunc(nextValue) : 1
  const digits = String(sequence)
  const width = Math.max(1, padding, digits.length)
  return `${cleanPrefix}-${digits.padStart(width, "0")}`
}

/** Look up the preview for a specific auto-numbered table column. */
export function numberingPreviewFor(
  previews: NumberingPreviews | undefined,
  table: string,
  column: string,
) {
  if (!previews) return undefined
  const definition = getNumberingDefinition(table, column)
  return definition ? previews[definition.scope] : undefined
}

export const NUMBERING_PREFIX_PATTERN = /^[A-Z0-9][A-Z0-9_-]{0,11}$/

export function normalizeNumberingPrefix(value: string) {
  return value.trim().toUpperCase()
}

export function numberingPrefixError(value: string): string | null {
  const prefix = normalizeNumberingPrefix(value)
  if (!prefix) return "Enter a prefix."
  if (!NUMBERING_PREFIX_PATTERN.test(prefix)) {
    return "Use 1–12 letters, numbers, underscores or hyphens, starting with a letter or number."
  }
  return null
}
