"use server"

import { revalidatePath } from "next/cache"

import { requireSession } from "@/lib/auth"
import { mapValues } from "@/lib/entities/convert-mapping"
import { getEntity } from "@/lib/entities/registry"
import { getNumberingPreviews } from "@/lib/numbering-server"
import {
  listEntities,
  relationOptions,
  removeEntity,
  saveEntity,
  validateRelations,
  validateValues,
} from "@/lib/entities/server"
async function resolveCurrentOwnerId(session: Awaited<ReturnType<typeof requireSession>>) {
  if (!session.profile.org_id) {
    console.log("[owner] no org_id on profile", { userId: session.user.id })
    return null
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = session.supabase as any
  const { data, error } = await db
    .from("employees")
    .select("id")
    .eq("org_id", session.profile.org_id)
    .eq("user_id", session.user.id)
    .maybeSingle()
  console.log("[owner] resolveCurrentOwnerId", {
    userId: session.user.id,
    orgId: session.profile.org_id,
    employeeId: data?.id ?? null,
    error: error?.message ?? null,
  })
  return data?.id ? String(data.id) : null
}


export async function fetchEntities(
  key: string,
  page: number,
  search: string,
  status: string,
  limit: number,
  filters: Record<string, string>,
  sort?: { field: string; direction: "asc" | "desc" },
) {
  const session = await requireSession()
  return listEntities(session, key, { page, search, status, limit, filters, sort })
}

export async function saveAccountWithContacts(
  values: Record<string, unknown>,
  contacts: {
    first_name: string
    last_name: string
    title: string
    email: string
    phone: string
    is_primary: boolean
  }[],
) {
  const session = await requireSession()
  if (!session.can("accounts", "create")) {
    return { ok: false, error: "You can't create accounts." }
  }

  const config = getEntity("accounts")
  if (!config) return { ok: false, error: "Unknown module." }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = session.supabase as any
  let accountId: string | null = null
  try {
    const data = validateValues(config, values, true)
    await validateRelations(session, config, data)
    data.org_id = session.profile.org_id
    const ownerId = await resolveCurrentOwnerId(session)
    if (ownerId) data.owner_id = ownerId

    const { data: account, error: accountError } = await supabase
      .from("accounts")
      .insert(data)
      .select("id")
      .single()
    if (accountError) return { ok: false, error: accountError.message }
    const newAccountId = String(account.id)
    accountId = newAccountId

    const rows = contacts
      .filter((contact) => contact.first_name.trim())
      .map((contact) => ({
        org_id: session.profile.org_id,
        account_id: newAccountId,
        first_name: contact.first_name.trim(),
        last_name: contact.last_name.trim() || null,
        title: contact.title.trim() || null,
        email: contact.email.trim() || null,
        phone: contact.phone.trim() || null,
        is_primary: contact.is_primary,
        ...(ownerId ? { owner_id: ownerId } : {}),
      }))

    if (rows.length) {
      const { error: contactsError } = await supabase.from("contacts").insert(rows)
      if (contactsError) throw new Error(contactsError.message)
    }

    await session.supabase.rpc("log_audit", {
      p_module: "accounts",
      p_entity: "accounts",
      p_entity_id: accountId,
      p_action: "create",
      p_changes: {
        fields: Object.keys(data),
        contacts: rows.length,
      },
    })

    revalidatePath("/accounts")
    return { ok: true, id: accountId }
  } catch (caught) {
    if (accountId) {
      await session.supabase.from("accounts").delete().eq("id", accountId)
    }
    return {
      ok: false,
      error: caught instanceof Error ? caught.message : "Could not save this account.",
    }
  }
}

export async function fetchRelationOptions(key: string, fieldName: string) {
  const session = await requireSession()
  return relationOptions(session, key, fieldName)
}

export async function fetchNumberingPreviewsAction() {
  const session = await requireSession()
  return { previews: await getNumberingPreviews(session) }
}

export async function fetchCurrentOwnerIdAction() {
  const session = await requireSession()
  const ownerId = await resolveCurrentOwnerId(session)
  let ownerLabel: string | null = null
  if (ownerId && session.profile.org_id) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = session.supabase as any
    const { data } = await db
      .from("employees")
      .select("id, first_name, last_name, email, employee_no")
      .eq("id", ownerId)
      .eq("org_id", session.profile.org_id)
      .maybeSingle()
    if (data) {
      const name = [data.first_name, data.last_name].filter(Boolean).join(" ").trim()
      ownerLabel = name || data.employee_no || data.email || ownerId
    }
  }
  return { ownerId, ownerLabel }
}

export async function fetchMasterDataOptions(typeCode: string) {
  const session = await requireSession()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = session.supabase as any

  const { data: type } = await supabase
    .from("master_data_types")
    .select("id")
    .eq("org_id", session.profile.org_id)
    .eq("code", typeCode)
    .maybeSingle()

  if (!type) return { options: [] as { value: string; label: string }[] }

  const { data, error } = await supabase
    .from("master_data_items")
    .select("code, label, is_active, sort_order")
    .eq("type_id", type.id)
    .eq("is_active", true)
    .order("sort_order", { ascending: true })

  if (error) return { options: [] as { value: string; label: string }[], error: error.message }

  return {
    options: ((data ?? []) as { code: string; label: string }[]).map((item) => ({
      value: item.code,
      label: item.label,
    })),
  }
}

export async function searchRelationOptions(
  key: string,
  fieldName: string,
  query: string,
  limit = 10,
) {
  const session = await requireSession()
  return relationOptions(session, key, fieldName, { search: query, limit })
}

function revalidateModuleViews(entityModule: string) {
  const modulePath = `/${entityModule.replace("_", "-")}`
  revalidatePath(modulePath)
  if (entityModule === "expenses") {
    revalidatePath("/(app)/expenses/[entity]", "page")
  }
  // The pipeline board lives at a dashboard sub-route.
  if (entityModule === "opportunities") revalidatePath(`${modulePath}/dashboard`)
}

export async function saveEntityAction(
  key: string,
  id: string | null,
  values: Record<string, unknown>,
) {
  const session = await requireSession()
  const result = await saveEntity(session, key, id, values)
  if (result.ok) {
    const entityModule = getEntity(key)?.module
    if (entityModule) revalidateModuleViews(entityModule)
  }
  return result
}

export async function deleteEntityAction(key: string, id: string) {
  const session = await requireSession()
  const result = await removeEntity(session, key, id)
  if (result.ok) {
    const entityModule = getEntity(key)?.module
    if (entityModule) revalidateModuleViews(entityModule)
  }
  return result
}

export async function fetchChildRows(
  childKey: string,
  fkField: string,
  parentId: string,
) {
  const session = await requireSession()
  const config = getEntity(childKey)
  if (!config?.child || !session.can(config.module, "view")) {
    return { rows: [], error: "No access." }
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let query = (session.supabase as any)
    .from(config.table)
    .select("*")
    .eq(fkField, parentId)
  if (config.tenantScoped) {
    query = query.eq("org_id", session.profile.org_id)
  }
  const { data, error } = await query.order(config.defaultOrder, { ascending: false })
  if (error) return { rows: [], error: error.message }
  return { rows: (data ?? []) as Record<string, unknown>[] }
}

export async function saveChildRow(
  childKey: string,
  values: Record<string, unknown>,
  keys: Record<string, unknown>,
  isCreate: boolean,
) {
  const session = await requireSession()
  const config = getEntity(childKey)
  if (!config?.child) return { ok: false, error: "Unknown child table." }
  const action = isCreate ? "create" : "update"
  if (!session.can(config.module, action)) {
    return { ok: false, error: `You can't ${action} here.` }
  }

  try {
    const data = validateValues(config, values, isCreate, {
      timeZone: session.organization?.timezone,
    })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const table = (session.supabase as any).from(config.table)
    const { error } = isCreate
      ? await table.insert(data)
      : await table.update(data).match(keys)
    if (error) return { ok: false, error: error.message }
    return { ok: true }
  } catch (caught) {
    return {
      ok: false,
      error: caught instanceof Error ? caught.message : "Could not save this child row.",
    }
  }
}

export async function removeChildRow(childKey: string, keys: Record<string, unknown>) {
  const session = await requireSession()
  const config = getEntity(childKey)
  if (!config?.child) return { ok: false, error: "Unknown child table." }
  if (!session.can(config.module, "delete")) {
    return { ok: false, error: "You can't delete here." }
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (session.supabase as any).from(config.table).delete().match(keys)
  if (error) return { ok: false, error: error.message }
  return { ok: true }
}

export async function saveOrderWithItems(
  values: Record<string, unknown>,
  items: {
    product_id: string
    uom_id: string
    quantity: number
    unit_price: number
    discount_amount: number
    tax_amount: number
    line_total: number
    promo_id: string | null
    is_free_item: boolean
  }[],
) {
  const session = await requireSession()
  if (!session.can("orders", "create")) {
    return { ok: false, error: "You can't create orders." }
  }

  const config = getEntity("orders")
  if (!config) return { ok: false, error: "Unknown module." }

  if (!items.length) {
    return { ok: false, error: "Add at least one order item." }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = session.supabase as any
  let orderId: string | null = null

  try {
    const data = validateValues(config, values, true)
    await validateRelations(session, config, data)
    data.org_id = session.profile.org_id
    const ownerId = await resolveCurrentOwnerId(session)
    if (ownerId) data.owner_id = ownerId

    const sanitizedItems = items.map((item) => {
      const quantity = Number(item.quantity) || 0
      const unitPrice = Number(item.unit_price) || 0
      const discountAmount = Number(item.discount_amount) || 0
      const taxAmount = Number(item.tax_amount) || 0
      return {
        product_id: item.product_id,
        uom_id: item.uom_id,
        quantity,
        unit_price: unitPrice,
        discount_amount: discountAmount,
        tax_amount: taxAmount,
        line_total: Math.max(0, quantity * unitPrice - discountAmount + taxAmount),
        promo_id: item.promo_id || null,
        is_free_item: Boolean(item.is_free_item),
        fulfilled_qty: 0,
      }
    })

    // Enforce UOM selection against product UOM group definitions and block incomplete products.
    const productIds = [...new Set(sanitizedItems.map((item) => item.product_id).filter(Boolean))]
    if (productIds.length) {
      const { data: products, error: productsError } = await supabase
        .from("products")
        .select("id, name, uom_group_id, base_uom_id, default_uom_id")
        .in("id", productIds)
        .eq("org_id", session.profile.org_id)
      if (productsError) return { ok: false, error: productsError.message }
      const productRows = (products ?? []) as Array<{ id: string; name: string | null; uom_group_id: string | null; base_uom_id: string | null; default_uom_id: string | null }>
      const byId = new Map(productRows.map((p) => [String(p.id), p]))
      for (const pid of productIds) {
        const p = byId.get(String(pid))
        if (!p) return { ok: false, error: "A selected product was not found." }
        if (!p.uom_group_id || !(p.default_uom_id ?? p.base_uom_id)) {
          return { ok: false, error: `Product "${p.name ?? pid}" is incomplete for UOM setup (missing UOM group/default UOM).` }
        }
      }
      const groupIds = [...new Set(productRows.map((p) => String(p.uom_group_id)).filter(Boolean))]
      const { data: defs, error: defsError } = await supabase
        .from("uom_group_definitions")
        .select("uom_group_id, alt_uom_id, base_uom_id")
        .in("uom_group_id", groupIds)
        .eq("org_id", session.profile.org_id)
      if (defsError) return { ok: false, error: defsError.message }
      const allowedByGroup = new Map<string, Set<string>>()
      for (const d of (defs ?? []) as Array<{ uom_group_id: string; alt_uom_id: string; base_uom_id: string }>) {
        const g = String(d.uom_group_id)
        const set = allowedByGroup.get(g) ?? new Set<string>()
        set.add(String(d.alt_uom_id)); set.add(String(d.base_uom_id))
        allowedByGroup.set(g, set)
      }
      for (const item of sanitizedItems) {
        const p = byId.get(String(item.product_id))
        if (!p) continue
        const allowed = new Set<string>([String((p.default_uom_id ?? p.base_uom_id)), ...(allowedByGroup.get(String(p.uom_group_id)) ?? [])])
        if (!allowed.has(String(item.uom_id))) {
          return { ok: false, error: `Selected UOM is not allowed for product "${p.name ?? item.product_id}".` }
        }
      }
    }

    const subtotal = sanitizedItems.reduce((sum, item) => sum + item.quantity * item.unit_price, 0)
    const discountTotal = sanitizedItems.reduce((sum, item) => sum + item.discount_amount, 0)
    const taxTotal = sanitizedItems.reduce((sum, item) => sum + item.tax_amount, 0)
    data.subtotal = subtotal
    data.discount_total = discountTotal
    data.tax_total = taxTotal
    data.grand_total = subtotal - discountTotal + taxTotal

    const { data: order, error: orderError } = await supabase
      .from("orders")
      .insert(data)
      .select("id")
      .single()
    if (orderError) return { ok: false, error: orderError.message }
    orderId = String(order.id)

    const rows = sanitizedItems.map((item) => ({ ...item, order_id: orderId }))

    const { error: itemsError } = await supabase.from("order_items").insert(rows)
    if (itemsError) throw new Error(itemsError.message)

    await session.supabase.rpc("log_audit", {
      p_module: "orders",
      p_entity: "orders",
      p_entity_id: orderId,
      p_action: "create",
      p_changes: {
        fields: Object.keys(data),
        items: rows.length,
      },
    })

    revalidatePath("/orders")
    return { ok: true, id: orderId }
  } catch (caught) {
    if (orderId) {
      await session.supabase.from("order_items").delete().eq("order_id", orderId)
      await session.supabase.from("orders").delete().eq("id", orderId)
    }
    return {
      ok: false,
      error: caught instanceof Error ? caught.message : "Could not save this order.",
    }
  }
}

export async function convertLeadEntityAction(input: {
  leadId: string
  target: "account" | "contact" | "opportunity"
  values: Record<string, unknown>
}) {
  const session = await requireSession()
  if (!session.can("leads", "update")) {
    return { ok: false, error: "You don't have permission to convert leads." }
  }
  const targetConfigKey = input.target === "account" ? "accounts" : input.target === "contact" ? "contacts" : "opportunities"
  const module = input.target === "account" ? "accounts" : input.target === "contact" ? "accounts" : "opportunities"
  if (!session.can(module, "create")) {
    return { ok: false, error: `You don't have permission to create ${input.target}s.` }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = session.supabase as any
  const orgId = session.profile.org_id

  try {
    const { data: lead, error: leadErr } = await supabase
      .from("leads")
      .select("*")
      .eq("id", input.leadId)
      .eq("org_id", orgId)
      .single()
    if (leadErr || !lead) return { ok: false, error: "Lead not found." }

    const config = getEntity(targetConfigKey)
    if (!config) return { ok: false, error: "Unknown target." }
    const data = validateValues(config, input.values, true)
    await validateRelations(session, config, data)
    data.org_id = orgId

    if (input.target === "account") {
      if (lead.converted_account_id) return { ok: false, error: "This lead already has a converted account." }
      const ownerId = await resolveCurrentOwnerId(session)
      if (ownerId) data.owner_id = ownerId
      else if (!data.owner_id && lead.owner_id) data.owner_id = lead.owner_id
      const { data: created, error } = await supabase.from("accounts").insert(data).select("id").single()
      if (error) return { ok: false, error: error.message }
      const { error: updErr } = await supabase.from("leads").update({
        converted_account_id: created.id,
        updated_at: new Date().toISOString(),
      }).eq("id", input.leadId).eq("org_id", orgId)
      if (updErr) return { ok: false, error: updErr.message }
      await session.supabase.rpc("log_audit", { p_module: "leads", p_entity: "leads", p_entity_id: input.leadId, p_action: "update", p_changes: { converted_account_id: created.id } })
      revalidatePath("/leads")
      revalidatePath("/accounts")
      return { ok: true, id: String(created.id) }
    }

    if (input.target === "contact") {
      if (lead.converted_contact_id) return { ok: false, error: "This lead already has a converted contact." }
      const ownerId = await resolveCurrentOwnerId(session)
      if (ownerId) data.owner_id = ownerId
      if (data.account_id) {
        const { data: acc, error: accErr } = await supabase.from("accounts").select("id").eq("id", data.account_id).eq("org_id", orgId).single()
        if (accErr || !acc) return { ok: false, error: "Selected account not found." }
      }
      const { data: created, error } = await supabase.from("contacts").insert(data).select("id").single()
      if (error) return { ok: false, error: error.message }
      const payload: Record<string, unknown> = {
        converted_contact_id: created.id,
        updated_at: new Date().toISOString(),
      }
      // If contact is linked to an account and lead has no converted account, don't overwrite converted_account_id.
      let { error: updErr } = await supabase.from("leads").update(payload).eq("id", input.leadId).eq("org_id", orgId)
      if (updErr && String(updErr.message || "").includes("converted_contact_id")) {
        delete payload.converted_contact_id
        ;({ error: updErr } = await supabase.from("leads").update(payload).eq("id", input.leadId).eq("org_id", orgId))
      }
      if (updErr) return { ok: false, error: updErr.message }
      await session.supabase.rpc("log_audit", { p_module: "leads", p_entity: "leads", p_entity_id: input.leadId, p_action: "update", p_changes: { converted_contact_id: created.id } })
      revalidatePath("/leads")
      revalidatePath("/contacts")
      return { ok: true, id: String(created.id) }
    }

    // opportunity
    if (lead.converted_opportunity_id) return { ok: false, error: "This lead already has a converted opportunity." }
    if (!data.account_id) return { ok: false, error: "Select an account for the opportunity." }
    const { data: acc, error: accErr } = await supabase.from("accounts").select("id").eq("id", data.account_id).eq("org_id", orgId).single()
    if (accErr || !acc) return { ok: false, error: "Selected account not found." }
    if (!data.stage_id) {
      const { data: stages } = await supabase.from("opportunity_stages").select("id").eq("org_id", orgId).order("sort_order", { ascending: true }).limit(1)
      data.stage_id = stages?.[0]?.id
    }
    if (!data.stage_id) return { ok: false, error: "No opportunity stages configured." }
    const ownerId = await resolveCurrentOwnerId(session)
    if (ownerId) data.owner_id = ownerId
    else if (!data.owner_id && lead.owner_id) data.owner_id = lead.owner_id
    const { data: created, error } = await supabase.from("opportunities").insert(data).select("id").single()
    if (error) return { ok: false, error: error.message }
    const payload: Record<string, unknown> = {
      converted_at: lead.converted_at ?? new Date().toISOString(),
      converted_opportunity_id: created.id,
      updated_at: new Date().toISOString(),
    }
    let { error: updErr } = await supabase.from("leads").update(payload).eq("id", input.leadId).eq("org_id", orgId)
    if (updErr && String(updErr.message || "").includes("converted_opportunity_id")) {
      delete payload.converted_opportunity_id
      ;({ error: updErr } = await supabase.from("leads").update(payload).eq("id", input.leadId).eq("org_id", orgId))
    }
    if (updErr) return { ok: false, error: updErr.message }
    await session.supabase.rpc("log_audit", { p_module: "leads", p_entity: "leads", p_entity_id: input.leadId, p_action: "update", p_changes: { converted_opportunity_id: created.id } })
    revalidatePath("/leads")
    revalidatePath("/opportunities")
    return { ok: true, id: String(created.id) }
  } catch (caught) {
    return { ok: false, error: caught instanceof Error ? caught.message : "Could not convert lead." }
  }
}

export async function convertLeadAction(input: {
  leadId: string
  accountId?: string | null
  createOpportunity?: boolean
  opportunityName?: string
  accountOverrides?: Record<string, unknown>
  contactOverrides?: Record<string, unknown>
}) {
  const session = await requireSession()
  if (!session.can("leads", "update")) {
    return { ok: false, error: "You don't have permission to convert leads." }
  }
  if (!session.can("accounts", "create") && !input.accountId) {
    return { ok: false, error: "You don't have permission to create accounts." }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = session.supabase as any
  const orgId = session.profile.org_id

  try {
    // Load lead
    const { data: lead, error: leadErr } = await supabase
      .from("leads")
      .select("*")
      .eq("id", input.leadId)
      .eq("org_id", orgId)
      .single()
    if (leadErr || !lead) return { ok: false, error: "Lead not found." }
    if (lead.converted_at) return { ok: false, error: "This lead has already been converted." }

    const leadConfig = getEntity("leads")
    const accountConfig = getEntity("accounts")
    const contactConfig = getEntity("contacts")
    const oppConfig = getEntity("opportunities")

    let accountId = input.accountId ?? null

    // Get or create account
    if (!accountId) {
      const mapped = leadConfig && accountConfig ? mapValues(lead, leadConfig, accountConfig) : {}
      const company = String(lead.company || [lead.first_name, lead.last_name].filter(Boolean).join(" ") || "Converted Lead")
      const accountPayload: Record<string, unknown> = {
        ...mapped,
        ...(input.accountOverrides || {}),
        org_id: orgId,
        owner_id: (await resolveCurrentOwnerId(session)) ?? (input.accountOverrides?.owner_id as string) ?? (mapped.owner_id as string) ?? lead.owner_id ?? null,
      }
      // Don't copy lead source_id into account (different reference tables)
      delete accountPayload.source_id
      if (!accountPayload.name) accountPayload.name = company
      if (!("legal_name" in accountPayload) || !accountPayload.legal_name) accountPayload.legal_name = String(accountPayload.name || company)
      const { data: acc, error: accErr } = await supabase
        .from("accounts")
        .insert(accountPayload)
        .select("id")
        .single()
      if (accErr) return { ok: false, error: accErr.message }
      accountId = String(acc.id)
    } else {
      // Verify existing account belongs to org
      const { data: existingAcc, error: accCheckErr } = await supabase
        .from("accounts")
        .select("id")
        .eq("id", accountId)
        .eq("org_id", orgId)
        .single()
      if (accCheckErr || !existingAcc) return { ok: false, error: "Selected account not found." }
    }

    // Create contact from lead (dynamic mapping)
    const mappedContact = leadConfig && contactConfig ? mapValues(lead, leadConfig, contactConfig) : {}
    const contactPayload: Record<string, unknown> = {
      ...mappedContact,
      ...(input.contactOverrides || {}),
      org_id: orgId,
      account_id: accountId,
      is_primary: false,
    }
    if (!contactPayload.first_name) contactPayload.first_name = String((input.contactOverrides?.first_name as string) || lead.first_name || "Unknown")
    if (!contactPayload.last_name && lead.last_name) contactPayload.last_name = lead.last_name
    const { error: contactErr } = await supabase.from("contacts").insert(contactPayload)
    if (contactErr) return { ok: false, error: contactErr.message }

    let createdOpportunityId: string | null = null

    // Optionally create opportunity
    if (input.createOpportunity) {
      if (!session.can("opportunities", "create")) {
        return { ok: false, error: "You don't have permission to create opportunities." }
      }
      const { data: stages } = await supabase
        .from("opportunity_stages")
        .select("id")
        .eq("org_id", orgId)
        .order("sort_order", { ascending: true })
        .limit(1)
      const stageId = stages?.[0]?.id
      if (!stageId) return { ok: false, error: "No opportunity stages configured." }
      const mappedOpp = leadConfig && oppConfig ? mapValues(lead, leadConfig, oppConfig) : {}
      const oppName = input.opportunityName?.trim() || String(mappedOpp.opportunity_name || mappedOpp.name || `${String(lead.company || lead.first_name || "Lead")} Opportunity`)
      const oppPayload: Record<string, unknown> = {
        ...mappedOpp,
        org_id: orgId,
        account_id: accountId,
        opportunity_name: oppName,
        stage_id: stageId,
        owner_id: (await resolveCurrentOwnerId(session)) ?? (mappedOpp.owner_id as string) ?? lead.owner_id ?? null,
        source_id: (mappedOpp.source_id as string) ?? lead.source_id ?? null,
        amount: mappedOpp.amount ?? 0,
      }
      const { data: opp, error: oppErr } = await supabase
        .from("opportunities")
        .insert(oppPayload)
        .select("id")
        .single()
      if (oppErr) return { ok: false, error: oppErr.message }
      createdOpportunityId = String(opp.id)
    }

    // Find CONV stage for leads
    const { data: leadStages } = await supabase
      .from("lead_stages")
      .select("id, code")
      .eq("org_id", orgId)
    const convStage = (leadStages ?? []).find((s: any) => String(s.code || "").toUpperCase() === "CONV")

    // Update lead as converted
    const updatePayload: any = {
      converted_at: new Date().toISOString(),
      converted_account_id: accountId,
      updated_at: new Date().toISOString(),
    }
    if (createdOpportunityId) updatePayload.converted_opportunity_id = createdOpportunityId
    if (convStage?.id) updatePayload.stage_id = convStage.id

    let { error: updErr } = await supabase
      .from("leads")
      .update(updatePayload)
      .eq("id", input.leadId)
      .eq("org_id", orgId)
    if (updErr && createdOpportunityId && String(updErr.message || "").includes("converted_opportunity_id")) {
      delete updatePayload.converted_opportunity_id
      ;({ error: updErr } = await supabase
        .from("leads")
        .update(updatePayload)
        .eq("id", input.leadId)
        .eq("org_id", orgId))
    }
    if (updErr) return { ok: false, error: updErr.message }

    await session.supabase.rpc("log_audit", {
      p_module: "leads",
      p_entity: "leads",
      p_entity_id: input.leadId,
      p_action: "update",
      p_changes: { converted: true, account_id: accountId },
    })

    revalidatePath("/leads")
    if (input.createOpportunity) revalidatePath("/opportunities")
    return { ok: true, accountId }
  } catch (caught) {
    return { ok: false, error: caught instanceof Error ? caught.message : "Could not convert lead." }
  }
}






export async function fetchProductUomsAction(productId: string, _purpose: "sales" | "purchase" | "all" = "all") {
  const session = await requireSession()
  if (!session.profile.org_id) return { options: [] as { value: string; label: string }[], defaultUomId: null as string | null }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = session.supabase as any
  const { data: product } = await db.from("products").select("id, uom_group_id, base_uom_id, default_uom_id").eq("id", productId).eq("org_id", session.profile.org_id).maybeSingle()
  if (!product?.uom_group_id) return { options: [], defaultUomId: product?.base_uom_id ?? null }
  const { data: defs } = await db
    .from("uom_group_definitions")
    .select("alt_uom_id, base_uom_id")
    .eq("uom_group_id", product.uom_group_id)
    .eq("org_id", session.profile.org_id)
  const ids = new Set<string>()
  if ((product.default_uom_id ?? product.base_uom_id)) ids.add(String((product.default_uom_id ?? product.base_uom_id)))
  for (const d of (defs ?? []) as Array<{ alt_uom_id: string; base_uom_id: string }>) {
    ids.add(String(d.alt_uom_id)); ids.add(String(d.base_uom_id))
  }
  const idList = [...ids]
  if (!idList.length) return { options: [], defaultUomId: null }
  const { data: uoms } = await db.from("uoms").select("id,name,code").in("id", idList).eq("org_id", session.profile.org_id)
  const labelById = new Map<string, string>()
  for (const u of (uoms ?? []) as Array<{ id: string; name: string; code: string }>) {
    labelById.set(String(u.id), u.code ? u.code + " - " + u.name : u.name)
  }
  const options = idList.map((id) => ({ value: id, label: labelById.get(id) ?? id }))
  return { options, defaultUomId: (product.default_uom_id ?? product.base_uom_id) ? String((product.default_uom_id ?? product.base_uom_id)) : (options[0]?.value ?? null) }
}

export async function fetchProductSalesUomsAction(productId: string) {
  return fetchProductUomsAction(productId, "sales")
}


export async function fetchUomGroupDefinitionsAction(uomGroupId: string) {
  const session = await requireSession()
  if (!session.profile.org_id) return { rows: [] as any[] }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = session.supabase as any
  const { data, error } = await db
    .from("uom_group_definitions")
    .select("id, alt_qty, alt_uom_id, base_qty, base_uom_id")
    .eq("org_id", session.profile.org_id)
    .eq("uom_group_id", uomGroupId)
    .order("created_at", { ascending: true })
  if (error) return { rows: [], error: error.message }
  return { rows: data ?? [] }
}

export async function saveUomGroupDefinitionsAction(uomGroupId: string, rows: Array<{ id?: string; alt_qty: number; alt_uom_id: string; base_qty: number; base_uom_id: string }>) {
  const session = await requireSession()
  if (!session.can("products", "update")) return { ok: false, error: "You don't have permission to update products." }
  if (!session.profile.org_id) return { ok: false, error: "Organization not found." }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = session.supabase as any

  // Validate group belongs to org
  const { data: group } = await db.from("uom_groups").select("id").eq("id", uomGroupId).eq("org_id", session.profile.org_id).maybeSingle()
  if (!group) return { ok: false, error: "UOM Group not found." }

  const cleaned = rows.map((r) => ({
    id: r.id || undefined,
    alt_qty: Number(r.alt_qty),
    alt_uom_id: String(r.alt_uom_id || ""),
    base_qty: Number(r.base_qty),
    base_uom_id: String(r.base_uom_id || ""),
  }))
  for (const r of cleaned) {
    if (!(r.alt_qty > 0) || !(r.base_qty > 0)) return { ok: false, error: "Alt Qty and Base Qty must be greater than 0." }
    if (!r.alt_uom_id || !r.base_uom_id) return { ok: false, error: "Alt UOM and Base UOM are required." }
  }

  // Replace strategy: delete removed, upsert existing/new
  const { data: existing } = await db.from("uom_group_definitions").select("id").eq("org_id", session.profile.org_id).eq("uom_group_id", uomGroupId)
  const existingIds = new Set(((existing ?? []) as Array<{id:string}>).map((r) => String(r.id)))
  const keepIds = new Set(cleaned.map((r) => r.id).filter(Boolean) as string[])
  const toDelete = [...existingIds].filter((id) => !keepIds.has(id))
  if (toDelete.length) {
    const { error } = await db.from("uom_group_definitions").delete().in("id", toDelete).eq("org_id", session.profile.org_id).eq("uom_group_id", uomGroupId)
    if (error) return { ok: false, error: error.message }
  }

  for (const r of cleaned) {
    const payload = {
      org_id: session.profile.org_id,
      uom_group_id: uomGroupId,
      alt_qty: r.alt_qty,
      alt_uom_id: r.alt_uom_id,
      base_qty: r.base_qty,
      base_uom_id: r.base_uom_id,
      updated_at: new Date().toISOString(),
    }
    if (r.id && existingIds.has(r.id)) {
      const { error } = await db.from("uom_group_definitions").update(payload).eq("id", r.id).eq("org_id", session.profile.org_id)
      if (error) return { ok: false, error: error.message }
    } else {
      const { error } = await db.from("uom_group_definitions").insert(payload)
      if (error) return { ok: false, error: error.message }
    }
  }

  revalidatePath("/products/uom-groups")
  return { ok: true }
}


export async function fetchUomGroupUomsAction(uomGroupId: string) {
  const session = await requireSession()
  if (!session.profile.org_id || !uomGroupId) return { options: [] as { value: string; label: string }[] }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = session.supabase as any
  const { data: defs, error } = await db
    .from("uom_group_definitions")
    .select("base_uom_id")
    .eq("uom_group_id", uomGroupId)
    .eq("org_id", session.profile.org_id)
  if (error) return { options: [], error: error.message }
  const ids = new Set<string>()
  for (const d of (defs ?? []) as Array<{ base_uom_id: string }>) {
    if (d.base_uom_id) ids.add(String(d.base_uom_id))
  }
  const idList = [...ids]
  if (!idList.length) return { options: [] as { value: string; label: string }[] }
  const { data: uoms } = await db.from("uoms").select("id,name,code").in("id", idList).eq("org_id", session.profile.org_id)
  const labelById = new Map<string, string>()
  for (const u of (uoms ?? []) as Array<{ id: string; name: string; code: string }>) {
    labelById.set(String(u.id), u.code ? u.code + " - " + u.name : u.name)
  }
  return { options: idList.map((id) => ({ value: id, label: labelById.get(id) ?? id })) }
}
