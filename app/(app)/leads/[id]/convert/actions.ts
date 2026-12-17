"use server"

import { revalidatePath } from "next/cache"

import { requireSession } from "@/lib/auth"
import { getEntity } from "@/lib/entities/registry"
import { validateRelations, validateValues } from "@/lib/entities/server"


async function resolveCurrentOwnerId(session: Awaited<ReturnType<typeof requireSession>>) {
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
type Values = Record<string, unknown>

export type MultiConvertState = {
  status: "idle" | "error" | "success"
  message?: string
}

export async function multiConvertLeadAction(input: {
  leadId: string
  createAccount: boolean
  createContact: boolean
  createOpportunity: boolean
  accountValues: Values
  contactValues: Values
  opportunityValues: Values
}): Promise<MultiConvertState> {
  const session = await requireSession()
  if (!session.can("leads", "update")) {
    return { status: "error", message: "You don't have permission to convert leads." }
  }
  if (!input.createAccount && !input.createContact && !input.createOpportunity) {
    return { status: "error", message: "Select at least one record to create." }
  }
  if (input.createAccount && !session.can("accounts", "create")) {
    return { status: "error", message: "You don't have permission to create accounts." }
  }
  if (input.createContact && !session.can("accounts", "create")) {
    return { status: "error", message: "You don't have permission to create contacts." }
  }
  if (input.createOpportunity && !session.can("opportunities", "create")) {
    return { status: "error", message: "You don't have permission to create opportunities." }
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
    if (leadErr || !lead) return { status: "error", message: "Lead not found." }

    const accountConfig = getEntity("accounts")
    const contactConfig = getEntity("contacts")
    const opportunityConfig = getEntity("opportunities")
    if (!accountConfig || !contactConfig || !opportunityConfig) {
      return { status: "error", message: "Conversion configuration is missing." }
    }

    let accountId = (lead.converted_account_id as string | null) ?? null
    let contactId = (lead.converted_contact_id as string | null) ?? null
    let opportunityId = (lead.converted_opportunity_id as string | null) ?? null
    const ownerId = await resolveCurrentOwnerId(session)

    if (input.createAccount) {
      if (accountId) return { status: "error", message: "This lead already has a converted account." }
      const data = validateValues(accountConfig, input.accountValues, true)
      await validateRelations(session, accountConfig, data)
      data.org_id = orgId
      if (ownerId) data.owner_id = ownerId
      const { data: created, error } = await supabase.from("accounts").insert(data).select("id").single()
      if (error) return { status: "error", message: error.message }
      accountId = String(created.id)
    }

    if (input.createContact) {
      if (contactId) return { status: "error", message: "This lead already has a converted contact." }
      const data = validateValues(contactConfig, input.contactValues, true)
      if (!data.account_id && accountId) data.account_id = accountId
      await validateRelations(session, contactConfig, data)
      data.org_id = orgId
      if (ownerId) data.owner_id = ownerId
      const { data: created, error } = await supabase.from("contacts").insert(data).select("id").single()
      if (error) return { status: "error", message: error.message }
      contactId = String(created.id)
    }

    if (input.createOpportunity) {
      if (opportunityId) return { status: "error", message: "This lead already has a converted opportunity." }
      const data = validateValues(opportunityConfig, input.opportunityValues, true)
      if (!data.account_id && accountId) data.account_id = accountId
      if (!data.account_id) return { status: "error", message: "Opportunity requires an account. Create or select an account." }
      await validateRelations(session, opportunityConfig, data)
      data.org_id = orgId
      if (ownerId) data.owner_id = ownerId
      if (!data.stage_id) {
        const { data: stages } = await supabase.from("opportunity_stages").select("id").eq("org_id", orgId).order("sort_order", { ascending: true }).limit(1)
        data.stage_id = stages?.[0]?.id
      }
      if (!data.stage_id) return { status: "error", message: "No opportunity stages configured." }
      const { data: created, error } = await supabase.from("opportunities").insert(data).select("id").single()
      if (error) return { status: "error", message: error.message }
      opportunityId = String(created.id)
    }

    const updatePayload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
      converted_at: (lead.converted_at as string | null) ?? new Date().toISOString(),
    }
    if (accountId) updatePayload.converted_account_id = accountId
    if (contactId) updatePayload.converted_contact_id = contactId
    if (opportunityId) updatePayload.converted_opportunity_id = opportunityId

    let { error: updErr } = await supabase.from("leads").update(updatePayload).eq("id", input.leadId).eq("org_id", orgId)
    if (updErr && String(updErr.message || "").includes("converted_contact_id")) {
      delete updatePayload.converted_contact_id
      ;({ error: updErr } = await supabase.from("leads").update(updatePayload).eq("id", input.leadId).eq("org_id", orgId))
    }
    if (updErr && String(updErr.message || "").includes("converted_opportunity_id")) {
      delete updatePayload.converted_opportunity_id
      ;({ error: updErr } = await supabase.from("leads").update(updatePayload).eq("id", input.leadId).eq("org_id", orgId))
    }
    if (updErr) return { status: "error", message: updErr.message }

    await session.supabase.rpc("log_audit", {
      p_module: "leads",
      p_entity: "leads",
      p_entity_id: input.leadId,
      p_action: "update",
      p_changes: { multi_convert: true, account_id: accountId, contact_id: contactId, opportunity_id: opportunityId },
    })

    revalidatePath("/leads")
    if (input.createAccount) revalidatePath("/accounts")
    if (input.createContact) revalidatePath("/contacts")
    if (input.createOpportunity) revalidatePath("/opportunities")
    return { status: "success", message: "Lead conversion completed." }
  } catch (caught) {
    return { status: "error", message: caught instanceof Error ? caught.message : "Could not convert lead." }
  }
}
