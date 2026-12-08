import type { Metadata } from "next"
import Link from "next/link"

import { EmptyState } from "@/components/empty-state"
import { EntityManager } from "@/components/entity-manager"
import { PageHeader } from "@/components/panel"
import { Button } from "@/components/ui/button"
import { requireOrganization } from "@/lib/auth"
import { getEntity } from "@/lib/entities/registry"
import { listEntities } from "@/lib/entities/server"

export const metadata: Metadata = { title: "Stock Count Lines" }

export default async function StockCountLinesPage() {
  const session = await requireOrganization()
  if (!session.can("inventory", "view")) {
    return null
  }

  const config = getEntity("stock_count_lines")
  if (!config) {
    return null
  }

  const { rows, total, error } = await listEntities(session, "stock_count_lines", {
    page: 1,
    search: "",
    status: "all",
  })

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:py-8">
      <PageHeader
        title="Stock Count Lines"
        description="Product-level quantities captured during each stock count."
        action={
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/inventory/dashboard" />}>
            Back to dashboard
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
          />
        )}
      </div>
    </div>
  )
}
