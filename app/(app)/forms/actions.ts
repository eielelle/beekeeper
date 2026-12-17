"use server"

import { revalidatePath } from "next/cache"

import { requireOrganization } from "@/lib/auth"

export type FormBuilderState = { status: "idle" | "error" | "success"; message?: string }
export type FormActionResult = { ok: boolean; message: string }

type FieldInput = {
  key: string
  label: string
  field_type: string
  is_required: boolean
  options?: string[]
}

const FORM_STATUSES = ["draft", "published", "archived"] as const
type FormStatus = (typeof FORM_STATUSES)[number]

function isFormStatus(value: string): value is FormStatus {
  return (FORM_STATUSES as readonly string[]).includes(value)
}

export async function createFormDefinition(
  _previous: FormBuilderState,
  formData: FormData,
): Promise<FormBuilderState> {
  const session = await requireOrganization()
  if (!session.can("forms", "create")) {
    return { status: "error", message: "You can't create forms." }
  }

  const name = String(formData.get("name") ?? "").trim()
  const description = String(formData.get("description") ?? "").trim()
  const category = String(formData.get("category") ?? "").trim()
  const formType = String(formData.get("form_type") ?? "").trim()
  let fields: FieldInput[]

  try {
    fields = JSON.parse(String(formData.get("fields") ?? "[]"))
  } catch {
    return { status: "error", message: "The field definition is invalid." }
  }

  if (name.length < 2) return { status: "error", message: "Enter a form name." }
  if (!Array.isArray(fields) || fields.length === 0) {
    return { status: "error", message: "Add at least one field." }
  }

  const keys = fields.map((field) => String(field.key ?? "").trim())
  if (keys.some((key) => !/^[a-z0-9_]+$/.test(key)) || new Set(keys).size !== keys.length) {
    return { status: "error", message: "Field keys must be unique lowercase letters, numbers and underscores." }
  }

  const basePayload = {
    org_id: session.organization?.id ?? "",
    name,
    form_type: formType || category || null,
    version: 1,
    status: "draft" as const,
    schema: { fields: fields.map((field) => ({ key: field.key, label: field.label })) },
  }

  const extendedPayload = {
    ...basePayload,
    description: description || null,
    category: category || null,
    created_by: session.user.id,
  }

  let form: { id: string } | null = null
  let error: { message: string } | null = null

  const primary = await session.supabase
    .from("forms")
    .insert(extendedPayload)
    .select("id")
    .single()

  if (primary.error) {
    const fallback = await session.supabase
      .from("forms")
      .insert(basePayload)
      .select("id")
      .single()
    form = (fallback.data as { id: string } | null) ?? null
    error = fallback.error ? { message: fallback.error.message } : null
  } else {
    form = (primary.data as { id: string } | null) ?? null
  }

  if (error) return { status: "error", message: error.message }
  if (!form) return { status: "error", message: "Form was not created." }

  const { error: fieldsError } = await session.supabase.from("form_fields").insert(
    fields.map((field, index) => ({
      form_id: form.id,
      key: String(field.key).trim(),
      label: String(field.label).trim(),
      field_type: String(field.field_type),
      is_required: Boolean(field.is_required),
      options: Array.isArray(field.options) ? (field.options as never) : null,
      sort_order: index,
    })),
  )

  if (fieldsError) {
    await session.supabase.from("forms").delete().eq("id", form.id)
    return { status: "error", message: fieldsError.message }
  }

  await session.supabase.rpc("log_audit", {
    p_module: "forms",
    p_entity: "forms",
    p_entity_id: form.id,
    p_action: "create",
    p_changes: { name, fields: fields.length },
  })

  revalidatePath("/forms")
  return { status: "success", message: `Form “${name}” saved as a draft.` }
}

export async function setFormStatusAction(
  formId: string,
  status: string,
): Promise<FormActionResult> {
  const session = await requireOrganization()
  if (!session.can("forms", "update")) {
    return { ok: false, message: "You don't have permission to update forms." }
  }
  if (!isFormStatus(status)) {
    return { ok: false, message: "Invalid form status." }
  }

  const orgId = session.profile.org_id ?? ""
  const { data: existing, error: loadError } = await session.supabase
    .from("forms")
    .select("id, name, status")
    .eq("id", formId)
    .eq("org_id", orgId)
    .maybeSingle()

  if (loadError) return { ok: false, message: loadError.message }
  if (!existing) return { ok: false, message: "Form not found." }

  if (existing.status === status) {
    return { ok: true, message: `Form is already ${status}.` }
  }

  const { error } = await session.supabase
    .from("forms")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", formId)
    .eq("org_id", orgId)

  if (error) return { ok: false, message: error.message }

  await session.supabase.rpc("log_audit", {
    p_module: "forms",
    p_entity: "forms",
    p_entity_id: formId,
    p_action: "update",
    p_changes: { status: { from: existing.status, to: status }, name: existing.name },
  })

  revalidatePath("/forms")
  return { ok: true, message: `Form "${existing.name}" was ${status === "draft" ? "set to draft" : status}.` }
}

export async function deleteFormAction(formId: string): Promise<FormActionResult> {
  const session = await requireOrganization()
  if (!session.can("forms", "delete")) {
    return { ok: false, message: "You don't have permission to delete forms." }
  }

  const orgId = session.profile.org_id ?? ""
  const { data: existing, error: loadError } = await session.supabase
    .from("forms")
    .select("id, name")
    .eq("id", formId)
    .eq("org_id", orgId)
    .maybeSingle()

  if (loadError) return { ok: false, message: loadError.message }
  if (!existing) return { ok: false, message: "Form not found." }

  const { error } = await session.supabase
    .from("forms")
    .delete()
    .eq("id", formId)
    .eq("org_id", orgId)

  if (error) return { ok: false, message: error.message }

  await session.supabase.rpc("log_audit", {
    p_module: "forms",
    p_entity: "forms",
    p_entity_id: formId,
    p_action: "delete",
    p_changes: { name: existing.name },
  })

  revalidatePath("/forms")
  return { ok: true, message: `Form "${existing.name}" was deleted.` }
}
