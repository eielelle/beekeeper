import type { Metadata } from "next"
import Link from "next/link"

import { EmptyState } from "@/components/empty-state"
import { EntityManager } from "@/components/entity-manager"
import { PageHeader } from "@/components/panel"
import { Button } from "@/components/ui/button"
import { requireOrganization } from "@/lib/auth"
import { getEntity } from "@/lib/entities/registry"
import { listEntities } from "@/lib/entities/server"

export const metadata: Metadata = { title: "Visit Plans" }

export default async function VisitPlansPage() {
  const session = await requireOrganization()
  if (!session.can("visits", "view")) {
    return null
  }

  const config = getEntity("visit_plans")
  if (!config) {
    return (
      <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:py-8">
        <PageHeader title="Visit Plans" description="Monthly coverage plans and their visit details." />
        <div className="mt-6 border bg-card">
          <EmptyState
            title="Visit plans aren't available yet"
            description="Apply the latest database migrations to enable visit plans."
          />
        </div>
      </div>
    )
  }

  const { rows, total, error } = await listEntities(session, "visit_plans", {
    page: 1,
    search: "",
    status: "all",
  })

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:py-8">
      <PageHeader
        title="Visit Plans"
        description="Monthly coverage plans. Open a plan to manage its visit details."
        action={
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/visits/details" />}>
            Visit details
          </Button>
        }
      />
      <div className="mt-4">
        {error ? (
          <EmptyState title="This view couldn't load" description={error} />
        ) : (
          <EntityManager
            key={config.key}
            config={config}
            initialRows={rows}
            initialTotal={total}
            canCreate={!config.readOnly && session.can(config.module, "create")}
            canUpdate={!config.readOnly && session.can(config.module, "update")}
            canDelete={!config.readOnly && session.can(config.module, "delete")}
            kanban={{ groupBy: "status" }}
          />
        )}
      </div>
    </div>
  )
}
