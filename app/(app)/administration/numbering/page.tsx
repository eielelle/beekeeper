import type { Metadata } from "next"
import Link from "next/link"

import { PageHeader, Panel } from "@/components/panel"
import { Button } from "@/components/ui/button"
import { requireOrganization } from "@/lib/auth"
import {
  numberingScopeOrder,
  type NumberingPreviews,
  type NumberingRule,
} from "@/lib/numbering"
import { getNumberingPreviews } from "@/lib/numbering-server"
import { NumberingForm } from "./numbering-form"

export const metadata: Metadata = { title: "Document numbering" }

const SELECT_COLUMNS = "id, scope, label, prefix, padding, next_value"

export default async function DocumentNumberingPage() {
  const session = await requireOrganization()
  if (!session.can("administration", "view")) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <Panel title="No access">
          <p className="px-4 py-6 text-xs text-muted-foreground">
            Your role can&apos;t view document numbering settings.
          </p>
        </Panel>
      </div>
    )
  }

  const orgId = session.profile.org_id ?? ""
  const { data, error } = await session.supabase
    .from("document_numbering")
    .select(SELECT_COLUMNS)
    .eq("org_id", orgId)
    .order("scope", { ascending: true })

  const rules = ((data ?? []) as NumberingRule[]).sort(
    (left, right) =>
      numberingScopeOrder(left.scope) - numberingScopeOrder(right.scope),
  )
  const numberingPreviews: NumberingPreviews = await getNumberingPreviews(
    session,
  )

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:py-8">
      <PageHeader
        title="Document numbering"
        description="Configure prefixes and sequence numbers for generated codes and document numbers."
        action={
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<Link href="/administration" />}
          >
            Back to Administration
          </Button>
        }
      />

      <div className="mt-6">
        <Panel
          title="Numbering rules"
          description="Numbers use PREFIX-0001 formatting with four digits per organization."
        >
          <div className="px-4 py-4">
            {error ? (
              <p className="text-xs text-destructive">
                Could not load numbering rules: {error.message}
              </p>
            ) : rules.length ? (
              <NumberingForm
                rules={rules}
                initialPreviews={numberingPreviews}
              />
            ) : (
              <p className="text-xs text-muted-foreground">
                No numbering rules are configured for this organization.
              </p>
            )}
          </div>
        </Panel>
      </div>
    </div>
  )
}
