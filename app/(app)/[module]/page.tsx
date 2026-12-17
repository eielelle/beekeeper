import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { LockIcon } from "lucide-react"

import { EmptyState } from "@/components/empty-state"
import { EntityManager } from "@/components/entity-manager"
import { FieldPanel } from "@/components/field-panel"
import { PageHeader } from "@/components/panel"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { requireOrganization } from "@/lib/auth"
import { entitiesForModule } from "@/lib/entities/registry"
import { listEntities } from "@/lib/entities/server"
import { getModule } from "@/lib/modules"

export async function generateMetadata({
  params,
}: {
  params: Promise<{ module: string }>
}): Promise<Metadata> {
  const { module: slug } = await params
  const definition = getModule(slug)
  return { title: definition?.name ?? "Module" }
}

export default async function ModulePage({
  params,
  searchParams,
}: {
  params: Promise<{ module: string }>
  searchParams: Promise<{ entity?: string }>
}) {
  const session = await requireOrganization()
  const { module: slug } = await params
  const definition = getModule(slug)

  if (!definition) notFound()

  if (!session.can(definition.permission, "view")) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:py-8">
        <PageHeader title={definition.name} description={definition.description} />
        <div className="mt-6 border bg-card">
          <EmptyState
            icon={LockIcon}
            title="This module isn't in your role"
            description={`Your role doesn't include view access to ${definition.name.toLowerCase()}. An Administrator can grant it from Administration → Roles.`}
          />
        </div>
      </div>
    )
  }

  const configs = entitiesForModule(definition.permission).filter((item) => {
    if (slug === "products") return item.key === "products"
    if (slug === "attendance") return item.key === "attendances"
    if (slug === "leaves") return item.key === "leaves"
    if (slug === "outlets") return item.key === "outlets"
    return true
  })
  const { entity } = await searchParams
  const config = configs.find((item) => item.key === entity) ?? configs[0]

  if (!config) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:py-8">
        <PageHeader title={definition.name} description={definition.description} />
        <div className="mt-6 border bg-card">
          <EmptyState
            title="No data views yet"
            description="This module has permissions and schema in place, but no data views have been configured."
          />
        </div>
      </div>
    )
  }

  const { rows, total, error } = await listEntities(session, config.key, {
    page: 1,
    search: "",
    status: "all",
  })

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = session.supabase as any
  const orgId = session.profile.org_id
  let statCards: Array<{ label: string; value: number | null }> = []
  if (slug === "employees") {
    const [totalEmp, activeEmp, inactiveEmp, onLeave] = await Promise.all([
      db.from("employees").select("id", { count: "exact", head: true }).eq("org_id", orgId),
      db.from("employees").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("status", "active"),
      db.from("employees").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("status", "inactive"),
      db.from("leaves").select("employee_id").eq("org_id", orgId).eq("status", "approved").lte("start_date", new Date().toISOString().slice(0,10)).gte("end_date", new Date().toISOString().slice(0,10)),
    ])
    const onLeaveCount = new Set(((onLeave.data ?? []) as any[]).map((r) => String(r.employee_id))).size
    statCards = [
      { label: "Total Employees", value: totalEmp.count ?? 0 },
      { label: "Active", value: activeEmp.count ?? 0 },
      { label: "Inactive", value: inactiveEmp.count ?? 0 },
      { label: "On Leave", value: onLeaveCount },
    ]
  } else if (slug === "attendance") {
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0,10)
    const monthEnd = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).toISOString().slice(0,10)
    const { data: att } = await db.from("attendances").select("status").eq("org_id", orgId).gte("work_date", monthStart).lte("work_date", monthEnd).limit(5000)
    const rowsAtt = (att ?? []) as any[]
    const c = (s: string) => rowsAtt.filter((r) => String(r.status) === s).length
    statCards = [
      { label: "Present (Month)", value: c("present") + c("half_day") },
      { label: "Late", value: c("late") },
      { label: "Absent", value: c("absent") },
      { label: "On Leave", value: c("on_leave") },
    ]
  } else if (slug === "leaves") {
    const [pending, approved, rejected] = await Promise.all([
      db.from("leaves").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("status", "pending"),
      db.from("leaves").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("status", "approved"),
      db.from("leaves").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("status", "rejected"),
    ])
    statCards = [
      { label: "Pending Requests", value: pending.count ?? 0 },
      { label: "Approved", value: approved.count ?? 0 },
      { label: "Rejected", value: rejected.count ?? 0 },
      { label: "Total Records", value: total },
    ]
  }

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:py-8">
      <PageHeader
        title={definition.name}
        description={definition.description}
        action={
          <div className="flex flex-wrap justify-end gap-2">
            {slug === "administration" ? (
              <>
                <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/administration/roles" />}>
                  Role permissions
                </Button>
                <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/administration/invite" />}>
                  Invite user
                </Button>
                <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/administration/settings" />}>
                  Settings
                </Button>
                <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/administration/numbering" />}>
                  Numbering
                </Button>
              </>
            ) : null}
            {slug === "employees" ? (
              <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/employees/chart" />}>
                Org chart
              </Button>
            ) : null}
            {slug === "forms" && session.can("forms", "create") ? (
              <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/forms/builder" />}>
                New form
              </Button>
            ) : null}
            {slug === "attendance" ? (
              <>
                <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/attendance/schedules" />}>
                  Work Schedules
                </Button>
                <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/attendance/holidays" />}>
                  Holidays
                </Button>
                <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/attendance/timesheet" />}>
                  Timesheet
                </Button>
              </>
            ) : null}
            <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/dashboard" />}>
              Dashboard
            </Button>
          </div>
        }
      />

      {statCards.length > 0 ? (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {statCards.map((card) => (
            <div key={card.label} className="rounded-xl border bg-card p-5 shadow-sm">
              <p className="text-sm font-medium text-muted-foreground">{card.label}</p>
              <p className="mt-3 text-3xl font-semibold tracking-tight tabular-nums">{card.value ?? "-"}</p>
            </div>
          ))}
        </div>
      ) : null}

      {configs.length > 1 && slug !== "accounts" ? (
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-b">
          {configs.map((item) => {
            const active = item.key === config.key
            return (
              <Link
                key={item.key}
                href={`/${slug}?entity=${item.key}`}
                className={
                  active
                    ? "-mb-px border-b-2 border-primary pb-2 text-xs font-medium text-foreground"
                    : "pb-2 text-xs text-muted-foreground hover:text-foreground"
                }
              >
                {item.title}
              </Link>
            )
          })}
        </div>
      ) : null}

      {["visits", "attendance", "orders", "billing"].includes(slug) ? (
        <div className="mt-5">
          <FieldPanel session={session} slug={slug} />
        </div>
      ) : null}

      <div className="mt-6 rounded-xl border bg-card shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-foreground">{config.title}</h2>
            <p className="mt-1 text-xs text-muted-foreground">Manage and review {config.title.toLowerCase()} records.</p>
          </div>
          {config.readOnly ? <Badge variant="outline">Read only</Badge> : null}
        </div>
        <div className="p-4">
          {error ? (
            <EmptyState
              title="This view couldn't load"
              description={error}
            />
          ) : (
            <EntityManager
              key={config.key}
              config={config}
              initialRows={rows}
              initialTotal={total}
              canCreate={
                !config.readOnly &&
                session.can(config.module, "create") &&
                slug !== "attendance"
              }
              canUpdate={!config.readOnly && session.can(config.module, "update")}
              canDelete={!config.readOnly && session.can(config.module, "delete")}
            />
          )}
        </div>
      </div>
    </div>
  )
}
