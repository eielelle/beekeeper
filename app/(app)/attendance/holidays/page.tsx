import type { Metadata } from "next"
import Link from "next/link"

import { EmptyState } from "@/components/empty-state"
import { EntityManager } from "@/components/entity-manager"
import { PageHeader } from "@/components/panel"
import { Button } from "@/components/ui/button"
import { requireOrganization } from "@/lib/auth"
import { getEntity } from "@/lib/entities/registry"
import { listEntities } from "@/lib/entities/server"

export const metadata: Metadata = { title: "Holidays" }

export default async function HolidaysPage() {
  const session = await requireOrganization()
  const config = getEntity("holidays")
  if (!config) return null
  if (!session.can(config.module, "view")) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:py-8">
        <PageHeader title="Holidays" description="Manage holidays and non-working days used by attendance calculations." />
        <div className="mt-6 border bg-card">
          <EmptyState title="No access" description="You don't have permission to view holidays." />
        </div>
      </div>
    )
  }

  const { rows, total, error } = await listEntities(session, "holidays", {
    page: 1,
    search: "",
    status: "all",
  })

  const today = new Date().toISOString().slice(0, 10)
  const upcoming = rows.filter((r: any) => String(r.holiday_date ?? "") >= today).length
  const past = rows.filter((r: any) => String(r.holiday_date ?? "") < today).length

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:py-8">
      <PageHeader
        title="Holidays"
        description="Manage company holidays and non-working days used by attendance calculations."
        action={
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/attendance" />}>
            Back to attendance
          </Button>
        }
      />

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        {[
          { label: "Total Holidays", value: total },
          { label: "Upcoming", value: upcoming },
          { label: "Past", value: past },
        ].map((card) => (
          <div key={card.label} className="rounded-xl border bg-card p-5 shadow-sm">
            <p className="text-sm font-medium text-muted-foreground">{card.label}</p>
            <p className="mt-3 text-3xl font-semibold tracking-tight tabular-nums">{card.value}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 rounded-xl border bg-card shadow-sm">
        <div className="border-b px-5 py-4">
          <h2 className="text-sm font-semibold text-foreground">Holiday Calendar</h2>
          <p className="mt-1 text-xs text-muted-foreground">Holiday dates and descriptions used across attendance and scheduling.</p>
        </div>
        <div className="p-4">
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
    </div>
  )
}
