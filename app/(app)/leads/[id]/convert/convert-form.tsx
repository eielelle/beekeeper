"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import { EntityForm } from "@/components/entity-form"
import { PageHeader } from "@/components/panel"
import { Button } from "@/components/ui/button"
import type { EntityConfig } from "@/lib/entities/types"
import { multiConvertLeadAction } from "./actions"

type Values = Record<string, unknown>
type RelationOptions = Record<string, { value: string; label: string }[]>

export function LeadMultiConvertForm({
  lead,
  accountConfig,
  contactConfig,
  opportunityConfig,
  initialAccountValues,
  initialContactValues,
  initialOpportunityValues,
  accountRelationOptions,
  contactRelationOptions,
  opportunityRelationOptions,
}: {
  lead: Record<string, unknown>
  accountConfig: EntityConfig
  contactConfig: EntityConfig
  opportunityConfig: EntityConfig
  initialAccountValues: Values
  initialContactValues: Values
  initialOpportunityValues: Values
  accountRelationOptions: RelationOptions
  contactRelationOptions: RelationOptions
  opportunityRelationOptions: RelationOptions
}) {
  const router = useRouter()
  const [createAccount, setCreateAccount] = React.useState(!lead.converted_account_id)
  const [createContact, setCreateContact] = React.useState(!lead.converted_contact_id && !lead.converted_at)
  const [createOpportunity, setCreateOpportunity] = React.useState(!lead.converted_opportunity_id)
  const [accountValues, setAccountValues] = React.useState<Values>(initialAccountValues)
  const [contactValues, setContactValues] = React.useState<Values>(initialContactValues)
  const [opportunityValues, setOpportunityValues] = React.useState<Values>(initialOpportunityValues)
  const [pending, startTransition] = React.useTransition()

  const leadName = [lead.first_name, lead.last_name].filter(Boolean).join(" ") || String(lead.company ?? "Lead")

  function submit() {
    startTransition(async () => {
      toast.loading("Converting lead...", { id: "multi-convert" })
      const result = await multiConvertLeadAction({
        leadId: String(lead.id),
        createAccount: createAccount && !lead.converted_account_id,
        createContact: createContact && !(lead.converted_contact_id || lead.converted_at),
        createOpportunity: createOpportunity && !lead.converted_opportunity_id,
        accountValues,
        contactValues,
        opportunityValues,
      })
      toast.dismiss("multi-convert")
      if (result.status === "error") {
        toast.error(result.message ?? "Could not convert lead.")
        return
      }
      toast.success(result.message ?? "Lead converted.")
      router.push("/leads")
      router.refresh()
    })
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Convert Lead"
        description={`Multi-conversion setup for ${leadName}. Select records to create and review prefilled fields.`}
        action={
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => router.push("/leads")}>Cancel</Button>
            <Button size="sm" onClick={submit} disabled={pending}>Convert selected</Button>
          </div>
        }
      />

      <div className="mt-6 space-y-6">
        <section className="border bg-card">
          <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={createAccount && !lead.converted_account_id} disabled={Boolean(lead.converted_account_id)} onChange={(e) => setCreateAccount(e.target.checked)} className="size-4 accent-[var(--primary)]" />
              Account
            </label>
            {lead.converted_account_id ? <span className="text-xs text-muted-foreground">Already converted</span> : null}
          </div>
          {createAccount && !lead.converted_account_id ? (
            <div className="p-4">
              <EntityForm config={accountConfig} values={accountValues} relationOptions={accountRelationOptions} onChange={(name, value) => setAccountValues((c) => ({ ...c, [name]: value }))} />
            </div>
          ) : null}
        </section>

        <section className="border bg-card">
          <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={createContact && !(lead.converted_contact_id || lead.converted_at)} disabled={Boolean(lead.converted_contact_id || lead.converted_at)} onChange={(e) => setCreateContact(e.target.checked)} className="size-4 accent-[var(--primary)]" />
              Contact
            </label>
            {lead.converted_contact_id || lead.converted_at ? <span className="text-xs text-muted-foreground">Already converted</span> : null}
          </div>
          {createContact && !(lead.converted_contact_id || lead.converted_at) ? (
            <div className="p-4">
              <p className="mb-4 text-xs text-muted-foreground">If you create an account in this conversion, it will be used when contact account is left empty.</p>
              <EntityForm config={contactConfig} values={contactValues} relationOptions={contactRelationOptions} onChange={(name, value) => setContactValues((c) => ({ ...c, [name]: value }))} />
            </div>
          ) : null}
        </section>

        <section className="border bg-card">
          <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={createOpportunity && !lead.converted_opportunity_id} disabled={Boolean(lead.converted_opportunity_id)} onChange={(e) => setCreateOpportunity(e.target.checked)} className="size-4 accent-[var(--primary)]" />
              Opportunity
            </label>
            {lead.converted_opportunity_id ? <span className="text-xs text-muted-foreground">Already converted</span> : null}
          </div>
          {createOpportunity && !lead.converted_opportunity_id ? (
            <div className="p-4">
              <p className="mb-4 text-xs text-muted-foreground">Opportunity requires an account. Select an existing account or create one in this conversion.</p>
              <EntityForm config={opportunityConfig} values={opportunityValues} relationOptions={opportunityRelationOptions} onChange={(name, value) => setOpportunityValues((c) => ({ ...c, [name]: value }))} />
            </div>
          ) : null}
        </section>
      </div>
    </div>
  )
}
