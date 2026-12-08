import type { Metadata } from "next"
import Link from "next/link"

import { EmptyState } from "@/components/empty-state"
import { EntityManager } from "@/components/entity-manager"
import { PageHeader } from "@/components/panel"
import { Button } from "@/components/ui/button"
import { requireOrganization } from "@/lib/auth"
import { getEntity } from "@/lib/entities/registry"
import { listEntities } from "@/lib/entities/server"

export const metadata: Metadata = { title: "Shifts" }

export default async function ShiftsPage() {
  const session = await requireOrganization()
  if (!session.can("attendance", "view")) return null

  const config = getEntity("shifts")
  if (!config) return null

  const { rows, total, error } = await listEntities(session, "shifts", {
    page: 1,
    search: "",
    status: "all",
  })

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:py-8">
      <PageHeader
        title="Shifts"
        description="Manage employee shifts."
        action={
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/employees" />}>
            Back to employees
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
            canCreate={session.can(config.module, "create")}
            canUpdate={session.can(config.module, "update")}
            canDelete={session.can(config.module, "delete")}
          />
        )}
      </div>
    </div>
  )
}
