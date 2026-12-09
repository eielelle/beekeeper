import type { EntityConfig, FieldDef } from "./types"

export type MappingSuggestion = {
  sourceField: string
  destField: string
  confidence: "exact" | "label" | "alias" | "type"
}

const ALIASES: string[][] = [
  ["company", "account_name", "name", "organization", "account"],
  ["first_name", "firstname", "given_name"],
  ["last_name", "lastname", "surname", "family_name"],
  ["email", "email_address"],
  ["phone", "phone_number", "telephone", "mobile", "contact_number"],
  ["website", "website_url", "url", "web"],
  ["industry"],
  ["description", "remarks", "notes", "about"],
  ["title", "job_title", "position"],
  ["country", "billing_country"],
  ["city", "billing_city"],
  ["region", "billing_region", "state"],
  ["postal_code", "billing_zip", "zip"],
  ["amount", "estimated_value", "deal_value", "revenue"],
]

function norm(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "")
}

function typeCompatible(sf: FieldDef, df: FieldDef) {
  if (sf.type !== df.type) {
    const texty = new Set(["text", "textarea", "email", "url"])
    if (texty.has(sf.type) && texty.has(df.type)) return true
    return false
  }
  if (sf.type === "relation") {
    return sf.relation?.table === df.relation?.table
  }
  return true
}

export function buildFieldMap(source: EntityConfig, dest: EntityConfig): Record<string, string> {
  const map: Record<string, string> = {}
  const destByNormName = new Map<string, FieldDef>()
  const destByNormLabel = new Map<string, FieldDef>()
  const destFields = dest.fields.filter((f) => !f.readOnly)

  for (const f of destFields) {
    destByNormName.set(norm(f.name), f)
    destByNormLabel.set(norm(f.label || f.name), f)
  }

  for (const sf of source.fields) {
    if (sf.readOnly) continue
    const sn = norm(sf.name)
    const sl = norm(sf.label || sf.name)

    const byName = destByNormName.get(sn)
    if (byName && typeCompatible(sf, byName)) {
      map[sf.name] = byName.name
      continue
    }
    const byLabel = destByNormLabel.get(sl)
    if (byLabel && typeCompatible(sf, byLabel)) {
      map[sf.name] = byLabel.name
      continue
    }
    for (const group of ALIASES) {
      const inGroup = group.some((g) => norm(g) === sn || norm(g) === sl)
      if (!inGroup) continue
      for (const g of group) {
        const gn = norm(g)
        const candidate = destByNormName.get(gn) || destByNormLabel.get(gn)
        if (candidate && typeCompatible(sf, candidate) && !Object.values(map).includes(candidate.name)) {
          map[sf.name] = candidate.name
          break
        }
      }
      if (map[sf.name]) break
    }
  }
  return map
}

export function mapValues(sourceRow: Record<string, unknown>, source: EntityConfig, dest: EntityConfig): Record<string, unknown> {
  const fieldMap = buildFieldMap(source, dest)
  const out: Record<string, unknown> = {}
  for (const [sf, df] of Object.entries(fieldMap)) {
    const v = sourceRow[sf]
    if (v === undefined || v === null || v === "") continue
    out[df] = v
  }
  return out
}
