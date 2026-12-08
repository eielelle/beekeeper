import type { Metadata } from "next"
import Link from "next/link"

import { PageHeader } from "@/components/panel"
import { Button } from "@/components/ui/button"
import { requireOrganization } from "@/lib/auth"

export const metadata: Metadata = { title: "Inventory Dashboard" }

async function countTable(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  table: string,
  orgId: string,
  tenantScoped = true,
) {
  let query = supabase.from(table).select("id", { count: "exact", head: true })
  if (tenantScoped) query = query.eq("org_id", orgId)
  const { count, error } = await query
  if (error) return null
  return count ?? 0
}

export default async function InventoryDashboardPage() {
  const session = await requireOrganization()
  if (!session.can("inventory", "view")) {
    return null
  }

  const orgId = session.profile.org_id ?? ""
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = session.supabase as any

  const [warehouses, stockLevels, stockMovements, stockCounts] = await Promise.all([
    countTable(supabase, "warehouses", orgId),
    countTable(supabase, "stock_levels", orgId, false),
    countTable(supabase, "stock_movements", orgId),
    countTable(supabase, "stock_counts", orgId),
  ])

  const metrics = [
    { label: "Warehouses", value: warehouses, href: "/inventory/warehouses" },
    { label: "Stock levels", value: stockLevels, href: "/inventory/stock-levels" },
    { label: "Stock movements", value: stockMovements, href: "/inventory/stock-movements" },
    { label: "Stock counts", value: stockCounts, href: "/inventory/stock-counts" },
  ]

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:py-8">
      <PageHeader
        title="Inventory Dashboard"
        description="Warehouses, stock levels, movements and physical counts."
      />

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map((metric) => (
          <Link
            key={metric.label}
            href={metric.href}
            className="border bg-card p-4 transition-colors hover:bg-muted/40"
          >
            <p className="text-[11px] font-medium text-muted-foreground">{metric.label}</p>
            <p className="mt-3 text-2xl font-medium tracking-tight tabular-nums">
              {metric.value ?? "—"}
            </p>
          </Link>
        ))}
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/inventory/warehouses" />}>
          Warehouses
        </Button>
        <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/inventory/stock-levels" />}>
          Stock levels
        </Button>
        <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/inventory/stock-movements" />}>
          Stock movements
        </Button>
        <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/inventory/stock-counts" />}>
          Stock counts
        </Button>
        <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/inventory/stock-count-lines" />}>
          Stock count lines
        </Button>
      </div>
    </div>
  )
}
