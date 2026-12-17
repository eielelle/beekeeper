"use server"

import { revalidatePath } from "next/cache"

import { requireOrganization, requireSession } from "@/lib/auth"
import {
  DEFAULT_NUMBERING_PADDING,
  normalizeNumberingPrefix,
  numberingPrefixError,
} from "@/lib/numbering"

export type NumberingActionState = {
  status: "idle" | "error" | "success"
  message?: string
}

export async function previewDocumentNumberingRule(input: {
  scope: string
  prefix: string
  nextValue: number
  padding: number
}): Promise<{ preview: string | null }> {
  const session = await requireSession()
  const orgId = session.profile.org_id
  if (!orgId) return { preview: null }

  const scope = typeof input.scope === "string" ? input.scope.trim() : ""
  const prefix = normalizeNumberingPrefix(input.prefix ?? "")
  if (!scope || numberingPrefixError(prefix)) return { preview: null }

  const nextValue = Number(input.nextValue)
  if (
    !Number.isInteger(nextValue) ||
    nextValue < 1 ||
    nextValue > MAX_NEXT_VALUE
  ) {
    return { preview: null }
  }

  const padding =
    Number.isInteger(input.padding) && input.padding >= 1 && input.padding <= 12
      ? input.padding
      : DEFAULT_NUMBERING_PADDING

  const { data, error } = await session.supabase.rpc(
    "preview_document_numbering_rule",
    {
      p_scope: scope,
      p_prefix: prefix,
      p_next_value: nextValue,
      p_padding: padding,
    },
  )
  if (error || typeof data !== "string") return { preview: null }
  return { preview: data }
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_NEXT_VALUE = 999_999_999

type RuleUpdate = {
  id: string
  prefix: string
  next_value: number
}

export async function updateDocumentNumbering(
  _previous: NumberingActionState,
  formData: FormData,
): Promise<NumberingActionState> {
  const session = await requireOrganization()
  if (!session.can("administration", "update")) {
    return {
      status: "error",
      message: "You can't change numbering rules in this organization.",
    }
  }

  const orgId = session.profile.org_id ?? ""
  if (!orgId) {
    return { status: "error", message: "No organization is selected." }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(String(formData.get("rules") ?? "[]"))
  } catch {
    return { status: "error", message: "The numbering rules payload is invalid." }
  }

  if (!Array.isArray(parsed) || parsed.length === 0 || parsed.length > 100) {
    return { status: "error", message: "No numbering rules to update." }
  }

  const updates: RuleUpdate[] = []
  const seenIds = new Set<string>()

  for (const item of parsed) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { status: "error", message: "Invalid numbering rule." }
    }
    const record = item as Record<string, unknown>
    const id = typeof record.id === "string" ? record.id.trim() : ""
    if (!UUID_PATTERN.test(id) || seenIds.has(id)) {
      return { status: "error", message: "Invalid numbering rule." }
    }
    seenIds.add(id)

    const prefix = normalizeNumberingPrefix(
      typeof record.prefix === "string" ? record.prefix : "",
    )
    const prefixError = numberingPrefixError(prefix)
    if (prefixError) return { status: "error", message: prefixError }

    const nextValue = Number(record.next_value)
    if (
      !Number.isInteger(nextValue) ||
      nextValue < 1 ||
      nextValue > MAX_NEXT_VALUE
    ) {
      return {
        status: "error",
        message: `Next number must be a whole number between 1 and ${MAX_NEXT_VALUE.toLocaleString("en-US")}.`,
      }
    }

    updates.push({ id, prefix, next_value: nextValue })
  }

  const ids = updates.map((update) => update.id)
  const { data: existingRows, error: loadError } = await session.supabase
    .from("document_numbering")
    .select("id, scope, prefix, next_value")
    .eq("org_id", orgId)
    .in("id", ids)

  if (loadError) {
    return { status: "error", message: loadError.message }
  }
  if ((existingRows ?? []).length !== updates.length) {
    return {
      status: "error",
      message: "One or more numbering rules don't belong to your organization.",
    }
  }

  const existingById = new Map(
    (existingRows ?? []).map((row) => [row.id, row]),
  )
  const changes: Array<{
    scope: string
    prefix: [string, string]
    next_value: [number, number]
  }> = []

  for (const update of updates) {
    const existing = existingById.get(update.id)
    if (!existing) {
      return {
        status: "error",
        message: "One or more numbering rules don't belong to your organization.",
      }
    }

    const { error } = await session.supabase
      .from("document_numbering")
      .update({ prefix: update.prefix, next_value: update.next_value })
      .eq("id", update.id)
      .eq("org_id", orgId)

    if (error) return { status: "error", message: error.message }

    const previousNext = Number(existing.next_value)
    if (
      existing.prefix !== update.prefix ||
      previousNext !== update.next_value
    ) {
      changes.push({
        scope: existing.scope,
        prefix: [existing.prefix, update.prefix],
        next_value: [previousNext, update.next_value],
      })
    }
  }

  if (changes.length) {
    await session.supabase.rpc("log_audit", {
      p_module: "administration",
      p_entity: "document_numbering",
      p_entity_id: orgId,
      p_action: "update",
      p_changes: { rules: changes },
    })
  }

  revalidatePath("/administration/numbering")
  return { status: "success", message: "Numbering rules saved." }
}
