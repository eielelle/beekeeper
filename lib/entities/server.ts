import "server-only"

import type { Session } from "@/lib/auth"
import { fieldDisplayLabel } from "./format"
import {
  FINANCE_CONFIG_META,
  FINANCE_CONFIG_RELATIONS,
  formatFinanceConfigDbError,
  isFinanceConfigEntity,
  isValidInt32,
  validateFinanceConfigInput,
} from "./finance-config-validation"
import { formatOperationsDbError, validateOperationsValues } from "./operations-validation"
import { validateEmployeeValues } from "./employee-validation"
import { getEntity } from "./registry"

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function isValidUuid(value: string) {
  return UUID_PATTERN.test(value)
}

function escapeIlikePattern(value: string) {
  return value.replace(/[\\%_]/g, "\\$&")
}
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
  type EntityConfig,
  type EntityRow,
  type FieldDef,
} from "./types"

/**
 * Only tables that actually have an `org_id` column can be scoped to the
 * current organization. Generated configs carry this from the migrations, so
 * we use it instead of a hardcoded global-table list.
 */
function isTenantScoped(table: string) {
  return getEntity(table)?.tenantScoped ?? false
}

type RelationLabelConfig = {
  /** Extra columns needed to build a friendly label. */
  columns: string[]
  orderBy: string
  label: (row: Record<string, unknown>) => string
}

function stringOr(value: unknown, fallback = "") {
  return value === null || value === undefined || value === "" ? fallback : String(value)
}

function datePart(value: unknown) {
  const raw = stringOr(value)
  return raw ? raw.slice(0, 10) : ""
}

/**
 * Generated relation metadata points at a single label column. Several tables
 * have no natural label (so the generator fell back to `id`), and employees are
 * friendlier as a full name. These specs fill that gap for tables that are used
 * as relation targets.
 */
const RELATION_LABEL_CONFIG: Record<string, RelationLabelConfig> = {
  users: {
    columns: ["full_name", "email"],
    orderBy: "full_name",
    label: (row) => stringOr(row.full_name, stringOr(row.email, stringOr(row.id))),
  },
  employees: {
    columns: ["employee_no", "first_name", "last_name", "email"],
    orderBy: "first_name",
    label: (row) => {
      const name = [row.first_name, row.last_name]
        .map((part) => stringOr(part).trim())
        .filter(Boolean)
        .join(" ")
      return name || stringOr(row.employee_no, stringOr(row.email, stringOr(row.id)))
    },
  },
  contacts: {
    columns: ["first_name", "last_name", "email"],
    orderBy: "first_name",
    label: (row) => {
      const name = [row.first_name, row.last_name]
        .map((part) => stringOr(part).trim())
        .filter(Boolean)
        .join(" ")
      return name || stringOr(row.email, stringOr(row.id))
    },
  },
  accounts: {
    columns: ["name", "account_no"],
    orderBy: "name",
    label: (row) =>
      stringOr(row.name, stringOr(row.account_no, stringOr(row.id))),
  },
  orders: {
    columns: ["order_no"],
    orderBy: "order_no",
    label: (row) => stringOr(row.order_no, "Order"),
  },
  invoices: {
    columns: ["invoice_no"],
    orderBy: "invoice_no",
    label: (row) => stringOr(row.invoice_no, "Invoice"),
  },
  payments: {
    columns: ["payment_no"],
    orderBy: "payment_no",
    label: (row) => stringOr(row.payment_no, "Payment"),
  },
  batches: {
    columns: ["batch_no"],
    orderBy: "batch_no",
    label: (row) => stringOr(row.batch_no, "Batch"),
  },
  sales_transactions: {
    columns: ["txn_no"],
    orderBy: "txn_no",
    label: (row) => stringOr(row.txn_no, "Transaction"),
  },
  visits: {
    columns: ["planned_date", "status"],
    orderBy: "planned_date",
    label: (row) => {
      const date = datePart(row.planned_date)
      const status = stringOr(row.status)
      if (date && status) return `Visit · ${date} (${status.replace(/_/g, " ")})`
      if (date) return `Visit · ${date}`
      return "Visit"
    },
  },
  bdf_reports: {
    columns: ["date_from", "date_to"],
    orderBy: "date_from",
    label: (row) => {
      const from = datePart(row.date_from)
      const to = datePart(row.date_to)
      return from ? `BDF report · ${from}${to && to !== from ? ` – ${to}` : ""}` : "BDF report"
    },
  },
  boms: {
    columns: ["version"],
    orderBy: "version",
    label: (row) => (row.version ? `BOM v${row.version}` : "BOM"),
  },
  stock_counts: {
    columns: ["counted_at"],
    orderBy: "counted_at",
    label: (row) => {
      const date = datePart(row.counted_at)
      return date ? `Stock count · ${date}` : "Stock count"
    },
  },
}

function labelConfigFor(table: string, labelField: string): RelationLabelConfig {
  const known = RELATION_LABEL_CONFIG[table]
  if (known) return known

  return {
    columns: labelField === "id" ? [] : [labelField],
    orderBy: labelField,
    label: (row) => {
      const id = stringOr(row.id)
      const fallback = labelField === "id" ? "" : stringOr(row[labelField])
      if (fallback) return fallback
      // Never leak a raw UUID into the UI.
      return id ? `Record ${id.slice(0, 8)}` : "Unnamed record"
    },
  }
}

function relationSelectColumns(labelConfig: RelationLabelConfig, valueField: string) {
  return [...new Set(["id", valueField, ...labelConfig.columns])].join(", ")
}

/**
 * The generated config table names are dynamic, so the Supabase query builder
 * is deliberately accessed through a narrow escape hatch here. Everything that
 * crosses this boundary is whitelisted by the entity registry and validated.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function from(session: Session, config: EntityConfig): any {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (session.supabase as any).from(config.table)
}

export function coerceValue(field: FieldDef, raw: unknown) {
  if (raw === "" || raw === null || raw === undefined) return null

  switch (field.type) {
    case "number": {
      const value = Number(raw)
      if (!Number.isFinite(value)) {
        throw new Error(`${fieldDisplayLabel(field)} must be a number.`)
      }
      return value
    }
    case "checkbox":
      return raw === true || raw === "true" || raw === "on" || raw === "1"
    case "json":
      try {
        return JSON.parse(String(raw))
      } catch {
        throw new Error(`${fieldDisplayLabel(field)} must be valid JSON.`)
      }
    case "attachments": {
      const parsed: unknown = JSON.parse(String(raw))
      if (!Array.isArray(parsed)) {
        throw new Error(`${fieldDisplayLabel(field)} must be a list of files.`)
      }
      return parsed
    }
    default:
      return String(raw)
  }
}

export class EntityValidationError extends Error {
  constructor(readonly fieldErrors: Record<string, string>) {
    super("Please correct the highlighted fields.")
    this.name = "EntityValidationError"
  }
}

export function validateValues(
  config: EntityConfig,
  values: Record<string, unknown>,
  isCreate: boolean,
  options?: { timeZone?: string },
) {
  const employeeErrors = validateEmployeeValues(config, values)
  if (Object.keys(employeeErrors).length) {
    throw new EntityValidationError(employeeErrors)
  }

  if (isFinanceConfigEntity(config.key)) {
    const { fieldErrors, normalized } = validateFinanceConfigInput(
      config.key,
      values,
      isCreate,
    )
    if (Object.keys(fieldErrors).length) {
      throw new EntityValidationError(fieldErrors)
    }
    return normalized
  }

  const data: Record<string, unknown> = {}

  for (const field of config.fields) {
    if (field.autoGenerated) continue
    if (field.readOnly) {
      // Computed totals are not shown in the form. On create they still need a
      // value because some tables declare them NOT NULL without a default.
      if (isCreate && field.required && field.type === "number") {
        data[field.name] = 0
      }
      continue
    }
    const raw = values[field.name]

    if (raw === undefined) {
      if (isCreate && field.required) {
        throw new Error(`${fieldDisplayLabel(field)} is required.`)
      }
      continue
    }

    const value = coerceValue(field, raw)

    if (value === null) {
      if (isCreate) {
        if (field.required) {
          throw new Error(`${fieldDisplayLabel(field)} is required.`)
        }
        // Let database defaults apply instead of overriding them with NULL.
        continue
      }

      // A NOT NULL column can't be cleared; keep the existing value.
      if (field.notNull) continue

      data[field.name] = null
      continue
    }

    data[field.name] = value
  }

  validateOperationsValues(config.key, values, data, {
    isCreate,
    timeZone: options?.timeZone,
  })

  return data
}

/**
 * Relation columns are stored as UUIDs. Resolve the displayed ones to friendly
 * labels in one query per target table, and attach them as `row.__labels` so
 * the table can render names while forms keep using the raw IDs.
 */
async function attachRelationLabels(
  session: Session,
  config: EntityConfig,
  rows: EntityRow[],
): Promise<EntityRow[]> {
  const relationFields = config.fields.filter(
    (field) => field.type === "relation" && field.relation && field.name !== "org_id",
  )

  if (!rows.length || !relationFields.length) return rows

  type LabelRequest = {
    table: string
    valueField: string
    labelField: string
    ids: Set<string>
  }

  const requests = new Map<string, LabelRequest>()
  for (const field of relationFields) {
    const relation = field.relation!
    const requestKey = `${relation.table}.${relation.field}`
    const request =
      requests.get(requestKey) ??
      ({
        table: relation.table,
        valueField: relation.field,
        labelField: relation.labelField,
        ids: new Set<string>(),
      } satisfies LabelRequest)

    for (const row of rows) {
      const value = row[field.name]
      if (typeof value === "string" && value) request.ids.add(value)
    }
    requests.set(requestKey, request)
  }

  const labelsByRequest = new Map<string, Map<string, string>>()

  await Promise.all(
    [...requests.entries()].map(async ([requestKey, request]) => {
      if (!request.ids.size) return

      const labelConfig = labelConfigFor(request.table, request.labelField)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let query = (session.supabase as any)
        .from(request.table)
        .select(relationSelectColumns(labelConfig, request.valueField))
        .in(request.valueField, [...request.ids])

      if (isTenantScoped(request.table)) {
        query = query.eq("org_id", session.profile.org_id)
      }

      const { data, error } = await query.limit(request.ids.size)
      if (error) {
        console.error(`Could not load ${request.table} labels: ${error.message}`)
        return
      }

      const labels = new Map<string, string>()
      for (const target of (data ?? []) as Record<string, unknown>[]) {
        const value = target[request.valueField] ?? target.id
        if (value === null || value === undefined) continue
        labels.set(String(value), labelConfig.label(target))
      }
      labelsByRequest.set(requestKey, labels)
    }),
  )

  return rows.map((row) => {
    const labels: Record<string, string> = {}

    for (const field of relationFields) {
      const relation = field.relation!
      const value = row[field.name]
      if (typeof value !== "string" || !value) continue
      const label = labelsByRequest.get(`${relation.table}.${relation.field}`)?.get(value)
      if (label) labels[field.name] = label
    }

    return Object.keys(labels).length ? { ...row, __labels: labels } : row
  })
}

/**
 * Accounts have no phone column of their own: the contact number comes from
 * the account's primary contact (or its first contact with a phone).
 */
async function attachAccountContactNumbers(
  session: Session,
  config: EntityConfig,
  rows: EntityRow[],
): Promise<EntityRow[]> {
  if (config.key !== "accounts" || !rows.length) return rows

  const ids = rows
    .map((row) => row.id)
    .filter((id): id is string => typeof id === "string" && Boolean(id))
  if (!ids.length) return rows

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (session.supabase as any)
    .from("contacts")
    .select("account_id, phone, is_primary")
    .in("account_id", ids)
    .eq("org_id", session.profile.org_id)

  if (error) {
    console.error(`Could not load account contact numbers: ${error.message}`)
    return rows
  }

  const byAccount = new Map<string, string>()
  for (const contact of (data ?? []) as Record<string, unknown>[]) {
    const accountId = stringOr(contact.account_id)
    const phone = stringOr(contact.phone)
    if (!accountId || !phone) continue
    if (!byAccount.has(accountId) || contact.is_primary === true) {
      byAccount.set(accountId, phone)
    }
  }

  return rows.map((row) => ({
    ...row,
    contact_number: byAccount.get(stringOr(row.id)) ?? null,
  }))
}

/** Department and position are read from the selected employee, not stored on the advance. */
async function attachCashAdvanceEmployeeDetails(
  session: Session,
  config: EntityConfig,
  rows: EntityRow[],
): Promise<EntityRow[]> {
  if (config.key !== "cash_advances" || !rows.length) return rows

  const employeeIds = [
    ...new Set(rows.map((row) => stringOr(row.employee_id)).filter(Boolean)),
  ]
  if (!employeeIds.length) return rows

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = session.supabase as any
  const { data: employees, error } = await db
    .from("employees")
    .select("id, department_id, position_id")
    .in("id", employeeIds)
    .eq("org_id", session.profile.org_id)

  if (error) {
    console.error(`Could not load cash advance employees: ${error.message}`)
    return rows
  }

  const departmentIds = [
    ...new Set((employees ?? []).map((item: Record<string, unknown>) => stringOr(item.department_id)).filter(Boolean)),
  ]
  const positionIds = [
    ...new Set((employees ?? []).map((item: Record<string, unknown>) => stringOr(item.position_id)).filter(Boolean)),
  ]

  const [departmentsResult, positionsResult] = await Promise.all([
    departmentIds.length
      ? db.from("departments").select("id, name").in("id", departmentIds).eq("org_id", session.profile.org_id)
      : Promise.resolve({ data: [] }),
    positionIds.length
      ? db.from("positions").select("id, title").in("id", positionIds).eq("org_id", session.profile.org_id)
      : Promise.resolve({ data: [] }),
  ])

  const departments = new Map<string, string>()
  for (const department of departmentsResult.data ?? []) {
    departments.set(String(department.id), stringOr(department.name))
  }
  const positions = new Map<string, string>()
  for (const position of positionsResult.data ?? []) {
    positions.set(String(position.id), stringOr(position.title))
  }
  const employeesById = new Map<string, Record<string, unknown>>()
  for (const employee of (employees ?? []) as Record<string, unknown>[]) {
    employeesById.set(String(employee.id), employee)
  }

  return rows.map((row) => {
    const employee = employeesById.get(stringOr(row.employee_id))
    return {
      ...row,
      department: employee ? departments.get(stringOr(employee.department_id)) ?? "" : "",
      position: employee ? positions.get(stringOr(employee.position_id)) ?? "" : "",
    }
  })
}

async function attachLeadConversionStatus(
  session: Session,
  config: EntityConfig,
  rows: EntityRow[],
): Promise<EntityRow[]> {
  if (config.table !== "leads" || rows.length === 0) return rows

  return rows.map((row) => ({
    ...row,
    converted_account: Boolean(row.converted_account_id),
    converted_contact: Boolean(row.converted_contact_id ?? row.converted_at),
    converted_opportunity: Boolean(row.converted_opportunity_id),
  }))
}

export async function getEntityRow(
  session: Session,
  key: string,
  id: string,
): Promise<{ config: EntityConfig | null; row: EntityRow | null; error?: string }> {
  const config = getEntity(key)
  if (!config) return { config: null, row: null, error: "Unknown module." }
  if (!session.can(config.module, "view")) {
    return { config, row: null, error: "You can't view this module." }
  }
  if (config.tenantScoped && !session.profile.org_id) {
    return { config, row: null, error: "No organization is selected." }
  }
  if (isFinanceConfigEntity(config.key) && !isValidUuid(id)) {
    return { config, row: null, error: "Invalid record ID." }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let query = (session.supabase as any).from(config.table).select("*").eq("id", id)
  if (config.tenantScoped) {
    query = query.eq("org_id", session.profile.org_id)
  }
  const { data, error } = await query.maybeSingle()

  if (error) return { config, row: null, error: error.message }
  if (!data) return { config, row: null, error: "Record not found." }

  const related = await attachRelationLabels(session, config, [data as EntityRow])
  const withContacts = await attachAccountContactNumbers(session, config, related)
  const withCashAdvance = await attachCashAdvanceEmployeeDetails(session, config, withContacts)
  const [row] = await attachLeadConversionStatus(session, config, withCashAdvance)
  return { config, row: row ?? (data as EntityRow) }
}

export async function listEntities(
  session: Session,
  key: string,
  options: {
    page: number
    search?: string
    status?: string
    limit?: number
    filters?: Record<string, string>
    sort?: { field: string; direction: "asc" | "desc" }
  },
): Promise<{ rows: EntityRow[]; total: number; error?: string }> {
  const config = getEntity(key)
  if (!config) return { rows: [], total: 0, error: "Unknown module." }
  if (!session.can(config.module, "view")) {
    return { rows: [], total: 0, error: "You can't view this module." }
  }
  if (config.tenantScoped && !session.profile.org_id) {
    return { rows: [], total: 0, error: "No organization is selected." }
  }

  // The dropdown is an untrusted input; only allow the published page sizes.
  const pageSize =
    options.limit && (PAGE_SIZE_OPTIONS as readonly number[]).includes(options.limit)
      ? options.limit
      : DEFAULT_PAGE_SIZE
  const start = Math.max(0, options.page - 1) * pageSize
  let query = from(session, config).select("*", { count: "exact" })

  if (config.tenantScoped) {
    query = query.eq("org_id", session.profile.org_id)
  }
  if (config.fields.some((field) => field.name === "is_deleted")) {
    query = query.eq("is_deleted", false)
  }
  if (options.search?.trim() && config.searchColumns.length) {
    const cleanSearch = options.search.trim().replace(/[%(),]/g, "")
    if (cleanSearch) {
      const terms = config.searchColumns
        .map((column) => `${column}.ilike.%${cleanSearch}%`)
        .join(",")
      query = query.or(terms)
    }
  }
  if (options.status && options.status !== "all") {
    query = query.eq("status", options.status)
  }

  // Only fields declared on the entity can be filtered, so arbitrary column
  // names and values from the client never reach the query builder.
  for (const field of config.fields) {
    if (field.type === "json") continue
    const raw = options.filters?.[field.name]
    if (raw === undefined || raw === null || raw === "") continue

    let value: unknown
    try {
      value = coerceValue(field, raw)
    } catch {
      continue
    }
    if (value === null || value === undefined) continue

    if (field.type === "date") {
      const day = String(value).slice(0, 10)
      if (/^\d{4}-\d{2}-\d{2}$/.test(day)) query = query.eq(field.name, day)
    } else if (field.type === "datetime") {
      const day = String(value).slice(0, 10)
      if (/^\d{4}-\d{2}-\d{2}$/.test(day)) {
        const next = new Date(`${day}T00:00:00Z`)
        next.setUTCDate(next.getUTCDate() + 1)
        query = query
          .gte(field.name, `${day}T00:00:00`)
          .lt(field.name, `${next.toISOString().slice(0, 10)}T00:00:00`)
      }
    } else if (
      field.type === "select" ||
      field.type === "relation" ||
      field.type === "checkbox" ||
      field.type === "number"
    ) {
      if (
        field.type === "number" &&
        field.name === "sort_order" &&
        (typeof value !== "number" || !isValidInt32(value))
      ) {
        return { rows: [], total: 0 }
      }
      query = query.eq(field.name, value)
    } else {
      const term = String(value).replace(/[%,]/g, "")
      if (term) query = query.ilike(field.name, `%${term}%`)
    }
  }

  const requestedSort = options.sort
  const requestedField =
    requestedSort?.field === "full_name" && key === "employees"
      ? "last_name"
      : requestedSort?.field
  const sortField =
    requestedField && config.fields.some((field) => field.name === requestedField)
      ? requestedField
      : null
  const defaultAscending =
    isFinanceConfigEntity(config.key) && config.defaultOrder === "sort_order"
  query = query.order(sortField ?? config.defaultOrder, {
    ascending: sortField ? requestedSort!.direction === "asc" : defaultAscending,
  })
  if (
    !sortField &&
    defaultAscending &&
    config.fields.some((field) => field.name === "name")
  ) {
    query = query.order("name", { ascending: true })
  }
  query = query.range(start, start + pageSize - 1)

  const { data, count, error } = await query
  if (error) return { rows: [], total: 0, error: error.message }

  const related = await attachRelationLabels(session, config, (data ?? []) as EntityRow[])
  const withContacts = await attachAccountContactNumbers(session, config, related)
  const withCashAdvance = await attachCashAdvanceEmployeeDetails(session, config, withContacts)
  const rows = await attachLeadConversionStatus(session, config, withCashAdvance)
  return { rows, total: count ?? 0 }
}

export async function relationOptions(
  session: Session,
  key: string,
  fieldName: string,
  options: { search?: string; limit?: number } = {},
): Promise<{ options: { value: string; label: string }[]; error?: string }> {
  const config = getEntity(key)
  const field = config?.fields.find((item) => item.name === fieldName && item.type === "relation")
  if (!config || !field?.relation) return { options: [], error: "Unknown field." }
  if (!session.can(config.module, "view")) return { options: [], error: "No access." }

  const { table, field: valueField, labelField } = field.relation
  if (isTenantScoped(table) && !session.profile.org_id) {
    return { options: [], error: "No organization is selected." }
  }
  const labelConfig = labelConfigFor(table, labelField)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let query = (session.supabase as any)
    .from(table)
    .select(relationSelectColumns(labelConfig, valueField))

  if (isTenantScoped(table)) {
    query = query.eq("org_id", session.profile.org_id)
  }

  if (isFinanceConfigEntity(table)) {
    query = query.eq("status", "active")
  }

  const search = options.search?.trim().replace(/[%(),]/g, "")
  if (search) {
    const columns = labelConfig.columns.length ? labelConfig.columns : [valueField]
    query = query.or(columns.map((column) => `${column}.ilike.%${search}%`).join(","))
  }

  const limit = options.limit && options.limit > 0 ? Math.min(options.limit, 100) : 200
  if (isFinanceConfigEntity(table)) {
    query = query
      .order("sort_order", { ascending: true })
      .order(labelConfig.orderBy, { ascending: true })
  } else {
    query = query.order(labelConfig.orderBy, { ascending: true })
  }
  const { data, error } = await query.limit(limit)
  if (error) return { options: [], error: error.message }

  return {
    options: ((data ?? []) as Record<string, unknown>[]).map((row) => ({
      value: String(row[valueField]),
      label: labelConfig.label(row),
    })),
  }
}

export async function validateRelations(
  session: Session,
  config: EntityConfig,
  data: Record<string, unknown>,
) {
  for (const field of config.fields) {
    if (field.type !== "relation" || !field.relation) continue
    const value = data[field.name]
    if (
      value === null ||
      value === undefined ||
      !isTenantScoped(field.relation.table)
    ) {
      continue
    }
    if (field.name === "org_id") continue

    const { data: belongs, error } = await session.supabase.rpc("parent_belongs_to_org", {
      p_table: field.relation.table,
      p_field: field.relation.field,
      p_id: String(value),
      p_org: session.profile.org_id ?? "",
    })
    if (error || !belongs) {
      throw new Error(`${fieldDisplayLabel(field)} must belong to your organization.`)
    }
  }
}

async function resolveCurrentOwnerId(session: Session) {
  if (!session.profile.org_id) return null
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = session.supabase as any
  const { data } = await db
    .from("employees")
    .select("id")
    .eq("org_id", session.profile.org_id)
    .eq("user_id", session.user.id)
    .maybeSingle()
  return data?.id ? String(data.id) : null
}

export async function saveEntity(
  session: Session,
  key: string,
  id: string | null,
  values: Record<string, unknown>,
): Promise<{
  ok: boolean
  id?: string
  error?: string
  fieldErrors?: Record<string, string>
}> {
  const config = getEntity(key)
  if (!config) return { ok: false, error: "Unknown module." }
  if (config.readOnly) return { ok: false, error: "This module is read-only." }
  const action = id ? "update" : "create"
  if (!session.can(config.module, action)) {
    return { ok: false, error: `You can't ${action} in this module.` }
  }
  if (config.tenantScoped && !session.profile.org_id) {
    return { ok: false, error: "No organization is selected." }
  }
  if (id && isFinanceConfigEntity(config.key) && !isValidUuid(id)) {
    return { ok: false, error: "Invalid record ID." }
  }

  try {
    const data = validateValues(config, values, !id, {
      timeZone: session.organization?.timezone,
    })
    await validateRelations(session, config, data)

    if (isFinanceConfigEntity(config.key)) {
      if (id && Object.keys(data).length === 0) {
        return { ok: false, error: "No valid fields provided to update." }
      }

      if (typeof data.name === "string" && session.profile.org_id) {
        const orgId = session.profile.org_id
        const targetLower = data.name.trim().toLowerCase()
        let unchangedExistingName = false

        if (id) {
          const { data: existingRow, error: existingErr } = await from(session, config)
            .select("id, name")
            .eq("id", id)
            .eq("org_id", orgId)
            .maybeSingle()
          if (existingErr) {
            return { ok: false, error: existingErr.message }
          }
          if (!existingRow) {
            return { ok: false, error: "Record not found." }
          }
          unchangedExistingName =
            String(existingRow.name ?? "").trim().toLowerCase() === targetLower
        }

        if (!unchangedExistingName) {
          const { data: candidates, error: dupErr } = await from(session, config)
            .select("id, name")
            .eq("org_id", orgId)
            .ilike("name", `%${escapeIlikePattern(data.name)}%`)
          if (dupErr) {
            return { ok: false, error: dupErr.message }
          }
          const duplicate = ((candidates ?? []) as { id: string; name: string | null }[]).some(
            (row) =>
              String(row.id) !== String(id ?? "") &&
              String(row.name ?? "").trim().toLowerCase() === targetLower,
          )
          if (duplicate) {
            const singular = FINANCE_CONFIG_META[config.key].singular
            throw new EntityValidationError({
              name: `A ${singular} with this name already exists.`,
            })
          }
        }
      }
    }

    const financeRelations = FINANCE_CONFIG_RELATIONS[config.key]
    if (financeRelations?.length && session.profile.org_id) {
      const orgId = session.profile.org_id
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const db = session.supabase as any
      let existingRecord: Record<string, unknown> | null = null
      if (id) {
        const { data: current } = await from(session, config)
          .select(financeRelations.map((rel) => rel.field).join(", "))
          .eq("id", id)
          .eq("org_id", orgId)
          .maybeSingle()
        existingRecord = (current as Record<string, unknown> | null) ?? null
      }

      const relErrors: Record<string, string> = {}
      for (const rel of financeRelations) {
        const nextVal = data[rel.field]
        if (typeof nextVal !== "string" || !nextVal) continue
        if (existingRecord && String(existingRecord[rel.field] ?? "") === nextVal) {
          continue
        }
        const { data: targetRow, error: targetErr } = await db
          .from(rel.table)
          .select("id, status")
          .eq("id", nextVal)
          .eq("org_id", orgId)
          .maybeSingle()
        if (targetErr) {
          return { ok: false, error: targetErr.message }
        }
        if (!targetRow) {
          relErrors[rel.field] = `${rel.label} must belong to your organization.`
        } else if (String(targetRow.status) !== "active") {
          relErrors[rel.field] =
            `Selected ${rel.label.toLowerCase()} is inactive. Choose an active option.`
        }
      }
      if (Object.keys(relErrors).length) {
        throw new EntityValidationError(relErrors)
      }
    }

    // UOM rules (v2): UOM group + group definitions define allowed conversions.
    if (config.key === "products") {
      const groupId = String(data.uom_group_id ?? "")
      const defaultUomId = String(data.default_uom_id ?? data.base_uom_id ?? "")
      if (defaultUomId) {
        data.default_uom_id = defaultUomId
        data.base_uom_id = defaultUomId
      }
      if (!groupId) throw new Error("UOM Group is required.")
      if (!defaultUomId) throw new Error("Default UOM is required.")
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const db = session.supabase as any
      const { data: group } = await db.from("uom_groups").select("id").eq("id", groupId).eq("org_id", session.profile.org_id).maybeSingle()
      if (!group) throw new Error("Selected UOM Group was not found.")
      const { data: defs } = await db
        .from("uom_group_definitions")
        .select("alt_uom_id, base_uom_id")
        .eq("uom_group_id", groupId)
        .eq("org_id", session.profile.org_id)
      const allowed = new Set<string>()
      for (const d of (defs ?? []) as Array<{ alt_uom_id: string; base_uom_id: string }>) {
        allowed.add(String(d.alt_uom_id))
        allowed.add(String(d.base_uom_id))
      }
      if (allowed.size > 0 && !allowed.has(defaultUomId)) {
        throw new Error("Default UOM must be part of the selected UOM Group definitions.")
      }
    }

    if (config.key === "uom_group_definitions") {
      const altQty = Number(data.alt_qty ?? 0)
      const baseQty = Number(data.base_qty ?? 0)
      const altUom = String(data.alt_uom_id ?? "")
      const baseUom = String(data.base_uom_id ?? "")
      if (!(altQty > 0) || !(baseQty > 0)) throw new Error("Alt Qty and Base Qty must be greater than 0.")
      if (!altUom || !baseUom) throw new Error("Alt UOM and Base UOM are required.")
    }

    if (config.key === "price_list_items") {
      const productId = String(data.product_id ?? "")
      const uomId = String(data.uom_id ?? "")
      if (productId && uomId) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const db = session.supabase as any
        const { data: product } = await db.from("products").select("id, name, uom_group_id, base_uom_id, default_uom_id").eq("id", productId).eq("org_id", session.profile.org_id).maybeSingle()
        if (!product) throw new Error("Selected product was not found.")
        if (!product.uom_group_id || !(product.default_uom_id ?? product.base_uom_id)) {
          throw new Error(`Product "${product.name ?? productId}" is incomplete for UOM setup.`)
        }
        const { data: defs } = await db
          .from("uom_group_definitions")
          .select("alt_uom_id, base_uom_id")
          .eq("uom_group_id", product.uom_group_id)
          .eq("org_id", session.profile.org_id)
        const allowed = new Set<string>([String((product.default_uom_id ?? product.base_uom_id))])
        for (const d of (defs ?? []) as Array<{ alt_uom_id: string; base_uom_id: string }>) {
          allowed.add(String(d.alt_uom_id))
          allowed.add(String(d.base_uom_id))
        }
        if (!allowed.has(uomId)) {
          throw new Error("Selected UOM is not allowed for this product's UOM Group.")
        }
      }
    }

    // Block incomplete products from activation.
    if (config.key === "products") {
      const isActive = data.is_active === true || data.is_active === "true" || data.is_active === 1
      if (isActive) {
        const groupId = String(data.uom_group_id ?? "")
        const baseUomId = String(data.base_uom_id ?? "")
        if (!groupId || !baseUomId) {
          throw new Error("Cannot activate product: UOM Group and Base / Inventory UOM are required.")
        }
      }
    }

    if (!id && config.tenantScoped) {
      data.org_id = session.profile.org_id
    }

    const hasOwner = config.fields.some((field) => field.name === "owner_id")
    if (hasOwner) {
      if (!id) {
        const ownerId = await resolveCurrentOwnerId(session)
        if (ownerId) data.owner_id = ownerId
      } else {
        // Owner is always the creator and cannot be changed.
        delete data.owner_id
      }
    }

    let savedId = id
    let updateQuery = id ? from(session, config).update(data).eq("id", id) : null
    if (updateQuery && isFinanceConfigEntity(config.key) && config.tenantScoped) {
      updateQuery = updateQuery.eq("org_id", session.profile.org_id)
    }
    const { data: result, error } = updateQuery
      ? await updateQuery.select("id").single()
      : await from(session, config).insert(data).select("id").single()

    if (error) {
      const formatted = formatFinanceConfigDbError(
        config.table,
        formatOperationsDbError(config.table, error.message),
      )
      return { ok: false, error: formatted }
    }
    savedId = String(result?.id ?? id ?? "")

    await session.supabase.rpc("log_audit", {
      p_module: config.module,
      p_entity: config.table,
      p_entity_id: savedId,
      p_action: action,
      p_changes: { fields: Object.keys(data) },
    })

    return { ok: true, id: savedId }
  } catch (caught) {
    if (caught instanceof EntityValidationError) {
      return {
        ok: false,
        error: caught.message,
        fieldErrors: caught.fieldErrors,
      }
    }
    return {
      ok: false,
      error: caught instanceof Error ? caught.message : "Could not save this record.",
    }
  }
}

export async function removeEntity(
  session: Session,
  key: string,
  id: string,
): Promise<{ ok: boolean; error?: string }> {
  const config = getEntity(key)
  if (!config) return { ok: false, error: "Unknown module." }
  if (config.readOnly) return { ok: false, error: "This module is read-only." }
  if (!session.can(config.module, "delete")) {
    return { ok: false, error: "You can't delete in this module." }
  }
  if (config.tenantScoped && !session.profile.org_id) {
    return { ok: false, error: "No organization is selected." }
  }
  if (isFinanceConfigEntity(config.key) && !isValidUuid(id)) {
    return { ok: false, error: "Invalid record ID." }
  }

  if (isFinanceConfigEntity(config.key) && session.profile.org_id) {
    const meta = FINANCE_CONFIG_META[config.key]
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = session.supabase as any
    const { count, error: refError } = await db
      .from(meta.refTable)
      .select("id", { count: "exact", head: true })
      .eq("org_id", session.profile.org_id)
      .eq(meta.refColumn, id)

    if (refError) {
      return { ok: false, error: refError.message }
    }
    if ((count ?? 0) > 0) {
      const noun = count === 1 ? meta.refSingular : meta.refPlural
      return {
        ok: false,
        error: `Cannot delete this ${meta.singular} because it is used by ${count} ${noun}. Set its status to Inactive instead.`,
      }
    }
  }

  if (isFinanceConfigEntity(config.key)) {
    const { data: deleted, error } = await from(session, config)
      .delete()
      .eq("id", id)
      .eq("org_id", session.profile.org_id)
      .select("id")
    if (error) return { ok: false, error: error.message }
    if (!deleted?.length) return { ok: false, error: "Record not found." }
  } else {
    const softDelete = config.fields.some((field) => field.name === "is_deleted")
    const deleteQuery = softDelete
      ? from(session, config).update({ is_deleted: true }).eq("id", id)
      : from(session, config).delete().eq("id", id)
    const { error } = await deleteQuery
    if (error) return { ok: false, error: error.message }
  }

  await session.supabase.rpc("log_audit", {
    p_module: config.module,
    p_entity: config.table,
    p_entity_id: id,
    p_action: "delete",
    p_changes: {},
  })

  return { ok: true }
}
