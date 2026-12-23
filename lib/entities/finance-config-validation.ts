export const FINANCE_CONFIG_KEYS = [
  "cash_advance_purposes",
  "bdf_areas",
  "bdf_categories",
] as const

export type FinanceConfigKey = (typeof FINANCE_CONFIG_KEYS)[number]

const FINANCE_CONFIG_KEY_SET = new Set<string>(FINANCE_CONFIG_KEYS)

export function isFinanceConfigEntity(key: string): key is FinanceConfigKey {
  return FINANCE_CONFIG_KEY_SET.has(key)
}

export const FINANCE_CONFIG_STATUSES = ["active", "inactive"] as const
export const FINANCE_CONFIG_MAX_NAME_LENGTH = 120
export const FINANCE_CONFIG_MAX_DESCRIPTION_LENGTH = 1000
export const FINANCE_CONFIG_MAX_SORT_ORDER = 2_147_483_647

export const FINANCE_CONFIG_META: Record<
  FinanceConfigKey,
  {
    singular: string
    refTable: string
    refColumn: string
    refSingular: string
    refPlural: string
  }
> = {
  cash_advance_purposes: {
    singular: "cash advance purpose",
    refTable: "cash_advances",
    refColumn: "purpose_id",
    refSingular: "cash advance",
    refPlural: "cash advances",
  },
  bdf_areas: {
    singular: "BDF area",
    refTable: "bdf_reports",
    refColumn: "area_id",
    refSingular: "BDF report",
    refPlural: "BDF reports",
  },
  bdf_categories: {
    singular: "BDF category",
    refTable: "bdf_reports",
    refColumn: "category_id",
    refSingular: "BDF report",
    refPlural: "BDF reports",
  },
}

export const FINANCE_CONFIG_RELATIONS: Record<
  string,
  readonly { field: string; table: FinanceConfigKey; label: string }[]
> = {
  cash_advances: [
    { field: "purpose_id", table: "cash_advance_purposes", label: "Purpose" },
  ],
  bdf_reports: [
    { field: "area_id", table: "bdf_areas", label: "Area" },
    { field: "category_id", table: "bdf_categories", label: "Category" },
  ],
}

export type FinanceConfigValidationResult = {
  fieldErrors: Record<string, string>
  normalized: Record<string, unknown>
}

function isBlank(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    (typeof value === "string" && value.trim() === "")
  )
}

function parseStrictNonNegativeInt(raw: unknown): {
  ok: true
  value: number
} | {
  ok: false
  error: string
} {
  if (typeof raw === "boolean" || typeof raw === "object") {
    return { ok: false, error: "Sort Order must be a whole number." }
  }
  const text = String(raw).trim()
  if (!/^[+-]?\d+$/.test(text)) {
    return { ok: false, error: "Sort Order must be a whole number." }
  }
  const parsed = Number(text)
  if (!Number.isSafeInteger(parsed)) {
    return {
      ok: false,
      error: `Sort Order must be ${FINANCE_CONFIG_MAX_SORT_ORDER.toLocaleString("en-US")} or less.`,
    }
  }
  if (parsed < 0) {
    return { ok: false, error: "Sort Order cannot be negative." }
  }
  if (parsed > FINANCE_CONFIG_MAX_SORT_ORDER) {
    return {
      ok: false,
      error: `Sort Order must be ${FINANCE_CONFIG_MAX_SORT_ORDER.toLocaleString("en-US")} or less.`,
    }
  }
  return { ok: true, value: parsed }
}

/**
 * Authoritative validation and normalization for Finance Configuration
 * master tables (`cash_advance_purposes`, `bdf_areas`, `bdf_categories`).
 */
export function validateFinanceConfigInput(
  entityKey: string,
  rawValues: Record<string, unknown>,
  isCreate: boolean,
): FinanceConfigValidationResult {
  if (!isFinanceConfigEntity(entityKey)) {
    return { fieldErrors: {}, normalized: {} }
  }

  const fieldErrors: Record<string, string> = {}
  const normalized: Record<string, unknown> = {}

  const rawName = rawValues.name
  if (isCreate || rawName !== undefined) {
    if (typeof rawName === "boolean" || typeof rawName === "object") {
      fieldErrors.name = "Name must be text."
    } else if (isBlank(rawName)) {
      fieldErrors.name = "Name is required."
    } else {
      const trimmed = String(rawName).trim()
      if (trimmed.length > FINANCE_CONFIG_MAX_NAME_LENGTH) {
        fieldErrors.name = `Name must be ${FINANCE_CONFIG_MAX_NAME_LENGTH} characters or fewer.`
      } else {
        normalized.name = trimmed
      }
    }
  }

  const rawDescription = rawValues.description
  if (rawDescription !== undefined) {
    if (isBlank(rawDescription)) {
      normalized.description = null
    } else if (typeof rawDescription === "boolean" || typeof rawDescription === "object") {
      fieldErrors.description = "Description must be text."
    } else {
      const trimmed = String(rawDescription).trim()
      if (trimmed.length > FINANCE_CONFIG_MAX_DESCRIPTION_LENGTH) {
        fieldErrors.description = `Description must be ${FINANCE_CONFIG_MAX_DESCRIPTION_LENGTH.toLocaleString("en-US")} characters or fewer.`
      } else {
        normalized.description = trimmed
      }
    }
  }

  const rawSortOrder = rawValues.sort_order
  if (rawSortOrder !== undefined) {
    if (isBlank(rawSortOrder)) {
      normalized.sort_order = 0
    } else {
      const parsed = parseStrictNonNegativeInt(rawSortOrder)
      if (!parsed.ok) {
        fieldErrors.sort_order = parsed.error
      } else {
        normalized.sort_order = parsed.value
      }
    }
  } else if (isCreate) {
    normalized.sort_order = 0
  }

  const rawStatus = rawValues.status
  if (rawStatus !== undefined) {
    if (isBlank(rawStatus)) {
      fieldErrors.status = "Status is required."
    } else if (typeof rawStatus === "boolean" || typeof rawStatus === "object") {
      fieldErrors.status = "Status must be Active or Inactive."
    } else {
      const lowered = String(rawStatus).trim().toLowerCase()
      if (
        !(FINANCE_CONFIG_STATUSES as readonly string[]).includes(lowered)
      ) {
        fieldErrors.status = "Status must be Active or Inactive."
      } else {
        normalized.status = lowered
      }
    }
  } else if (isCreate) {
    normalized.status = "active"
  }

  return { fieldErrors, normalized }
}

export function isValidInt32(value: number): boolean {
  return (
    Number.isInteger(value) &&
    value >= -2_147_483_648 &&
    value <= FINANCE_CONFIG_MAX_SORT_ORDER
  )
}

export function formatFinanceConfigDbError(
  table: string,
  message: string,
): string {
  if (!isFinanceConfigEntity(table)) return message

  const singular = FINANCE_CONFIG_META[table].singular

  if (
    message.includes(`uq_${table}_org_name`) ||
    message.includes("duplicate key") && message.includes("_org_name")
  ) {
    return `A ${singular} with this name already exists.`
  }
  if (message.includes(`${table}_org_id_code_key`)) {
    return `A ${singular} with this code already exists.`
  }
  if (message.includes(`${table}_name_not_blank`)) {
    return "Name is required."
  }
  if (message.includes(`${table}_sort_order_non_negative`)) {
    return "Sort Order cannot be negative."
  }
  if (message.includes(`${table}_status_check`)) {
    return "Status must be Active or Inactive."
  }
  if (message.includes("invalid input syntax for type integer")) {
    return "Sort Order must be a whole number."
  }
  if (message.includes("is out of range for type integer")) {
    return `Sort Order must be ${FINANCE_CONFIG_MAX_SORT_ORDER.toLocaleString("en-US")} or less.`
  }

  return message
}
