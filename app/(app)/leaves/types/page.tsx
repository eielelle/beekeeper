import type { Metadata } from "next"
import Link from "next/link"

import { EmptyState } from "@/components/empty-state"
import { EntityManager } from "@/components/entity-manager"
import { PageHeader } from "@/components/panel"
import { Button } from "@/components/ui/button"
import { requireOrganization } from "@/lib/auth"
import { getEntity } from "@/lib/entities/registry"
import { listEntities } from "@/lib/entities/server"

export const metadata: Metadata = { title: "Leave Types" }

export default async function LeaveTypesPage() {
  const session = await requireOrganization()
  const config = getEntity("leave_types")
  if (!config) return null
  if (!session.can(config.module, "view")) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:py-8">
        <PageHeader title="Leave Types" description="Manage leave types used in leave requests." />
        <div className="mt-6 border bg-card">
          <EmptyState title="No access" description="You don't have permission to view leave types." />
        </div>
      </div>
    )
  }

  const { rows, total, error } = await listEntities(session, "leave_types", {
    page: 1,
    search: "",
    status: "all",
  })

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:py-8">
      <PageHeader
        title="Leave Types"
        description="Manage leave types used in leave requests."
        action={
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/leaves" />}>
            Back to leaves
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
