/* eslint-disable @typescript-eslint/no-explicit-any -- untyped PostgREST rows */
import type { Row } from "@/lib/api/v1/types"

/** Decimal strings avoid JSON floating-point drift on the client. Postgres
 *  numeric values arrive over PostgREST as JS numbers, so re-format with the
 *  column's known scale where one exists. */
export function dec(value: unknown, scale?: number): string | null {
  if (value === null || value === undefined || value === "") return null
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null
    if (scale !== undefined) return value.toFixed(scale)
    return plainNumber(value)
  }
  const text = String(value).trim()
  return text === "" ? null : text
}

function plainNumber(value: number) {
  const text = String(value)
  if (!/e/i.test(text)) return text
  const [mantissa, exponent] = text.toLowerCase().split("e")
  const power = Number(exponent)
  const negative = mantissa.startsWith("-")
  const digits = mantissa.replace("-", "").replace(".", "")
  const decimalAt = (mantissa.replace("-", "").split(".")[0] ?? "").length + power
  let out: string
  if (decimalAt <= 0) out = `0.${"0".repeat(-decimalAt)}${digits}`
  else if (decimalAt >= digits.length) out = digits + "0".repeat(decimalAt - digits.length)
  else out = `${digits.slice(0, decimalAt)}.${digits.slice(decimalAt)}`
  return negative ? `-${out}` : out
}

export function num(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export function bool(value: unknown): boolean {
  return value === true || value === "true" || value === 1 || value === "1"
}

export function pick(source: Row | undefined | null, keys: string[]): any {
  if (!source) return undefined
  for (const key of keys) {
    const value = source[key]
    if (value !== undefined && value !== null) return value
  }
  return undefined
}

export function iso(value: unknown): string | null {
  if (!value) return null
  const text = String(value)
  const normalized = text.includes(" ") && !text.includes("T") ? text.replace(" ", "T") : text
  if (/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return normalized
  return /[zZ]|[+-]\d{2}:?\d{2}$/.test(normalized) ? normalized : `${normalized}Z`
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
}

/** PostgREST returns geography as EWKT text or hex EWKB. GeoJSON objects are
 *  also accepted so stored JSON coordinates work. */
export function geo(value: unknown): { latitude: number | null; longitude: number | null } {
  const empty = { latitude: null, longitude: null }
  if (!value) return empty

  if (typeof value === "object" && "coordinates" in (value as Row)) {
    const coords = (value as Row).coordinates
    if (Array.isArray(coords) && coords.length >= 2) {
      return { longitude: num(coords[0]), latitude: num(coords[1]) }
    }
  }

  if (typeof value !== "string") return empty
  const text = value.trim()

  const wkt = text.match(/POINT\s*\(\s*(-?[\d.]+)\s+(-?[\d.]+)\s*\)/i)
  if (wkt) return { longitude: num(wkt[1]), latitude: num(wkt[2]) }

  if (/^[0-9a-f]+$/i.test(text) && text.length >= 42) {
    try {
      const bytes = new Uint8Array(text.length / 2)
      for (let i = 0; i < bytes.length; i += 1) bytes[i] = Number.parseInt(text.slice(i * 2, i * 2 + 2), 16)
      const view = new DataView(bytes.buffer)
      const little = bytes[0] === 1
      const type = view.getUint32(1, little)
      let offset = 5
      if ((type & 0x20000000) !== 0) offset += 4
      if ((type & 0x0fffffff) === 1) {
        return { longitude: view.getFloat64(offset, little), latitude: view.getFloat64(offset + 8, little) }
      }
    } catch {
      // Fall through to empty coordinates rather than failing a whole list.
    }
  }

  return empty
}

export function ewkt(latitude: unknown, longitude: unknown): string | null {
  const lat = num(latitude)
  const lng = num(longitude)
  if (lat === null || lng === null) return null
  return `SRID=4326;POINT(${lng} ${lat})`
}

/** Base fields every client record must carry. */
export function base(row: Row) {
  return {
    ...row,
    id: row.id ?? null,
    updated_at: iso(row.updated_at ?? row.created_at) ?? new Date().toISOString(),
    deleted_at: row.deleted_at ?? null,
  }
}

export function fullName(first: unknown, last: unknown) {
  return [first, last].filter((part) => typeof part === "string" && part.trim()).join(" ").trim()
}
