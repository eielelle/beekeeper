import type { Metadata } from "next"
import Link from "next/link"
import type * as React from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { requireOrganization } from "@/lib/auth"
import { dateInTimeZone } from "@/lib/dashboard"

import { OpsMap, type MapEmployee, type MapOutlet } from "./ops-map"

function parseLocationValue(value: unknown): { lat: number; lng: number } | null {
  if (!value) return null
  if (typeof value === "object" && value !== null) {
    const v: any = value
    if (v.type === "Point" && Array.isArray(v.coordinates)) return { lng: Number(v.coordinates[0]), lat: Number(v.coordinates[1]) }
    if (isFinite(Number(v.lat)) && isFinite(Number(v.lng))) return { lat: Number(v.lat), lng: Number(v.lng) }
  }
  const raw = String(value).trim()
  const m = raw.match(/POINT\s*\(\s*([-\d.]+)\s+([-\d.]+)\s*\)/i)
  if (m) return { lng: Number(m[1]), lat: Number(m[2]) }
  if (/^[0-9a-fA-F]+$/.test(raw) && raw.length >= 42) {
    try {
      const bytes = new Uint8Array(raw.match(/.{1,2}/g)!.map((b) => parseInt(b, 16)))
      const view = new DataView(bytes.buffer)
      const le = bytes[0] === 1
      const type = view.getUint32(1, le)
      const hasSRID = (type & 0x20000000) !== 0
      const geomType = type & 0xff
      if (geomType !== 1) return null
      let offset = 5
      if (hasSRID) offset += 4
      const lng = view.getFloat64(offset, le)
      const lat = view.getFloat64(offset + 8, le)
      if (isFinite(lat) && isFinite(lng)) return { lat, lng }
    } catch { }
  }
  return null
}

export const metadata: Metadata = { title: "Dashboard" }

type SP = { date?: string; territory?: string; employee?: string; status?: string }

async function countTable(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  table: string,
  orgId: string,
  filters: Record<string, unknown> = {},
) {
  let query = supabase.from(table).select("id", { count: "exact", head: true }).eq("org_id", orgId)
  for (const [key, value] of Object.entries(filters)) query = query.eq(key, value)
  const { count } = await query
  return count ?? 0
}

function fmtDate(v: string | null | undefined) {
  if (!v) return "—"
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return String(v)
  return d.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })
}
function fmtDateTime(v: string | null | undefined) {
  if (!v) return "—"
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return String(v)
  return d.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
}
function duration(start?: string | null, end?: string | null) {
  if (!start || !end) return "—"
  const ms = new Date(end).getTime() - new Date(start).getTime()
  if (!isFinite(ms) || ms < 0) return "—"
  const mins = Math.round(ms / 60000)
  if (mins < 60) return `${mins}m`
  return `${Math.floor(mins / 60)}h ${mins % 60}m`
}

function StatCard({ label, value, note }: { label: string; value: number | string; note: string }) {
  return (
    <div className="rounded-xl border bg-card p-5 shadow-sm">
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
      <p className="mt-3 text-3xl font-semibold tracking-tight tabular-nums">{value}</p>
      <p className="mt-2 text-xs text-muted-foreground">{note}</p>
    </div>
  )
}

function Card({ title, description, action, children }: { title: string; description?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border bg-card shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4">
        <div>
          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
          {description ? <p className="mt-1 text-xs text-muted-foreground">{description}</p> : null}
        </div>
        {action}
      </div>
      <div className="p-5">{children}</div>
    </div>
  )
}

export default async function OutletsDashboardPage({ searchParams }: { searchParams: Promise<SP> }) {
  const session = await requireOrganization()
  if (!session.can("outlets", "view")) return null

  const params = await searchParams
  const timezone = session.organization?.timezone ?? "UTC"
  const today = dateInTimeZone(new Date(), timezone)
  const date = params.date || today
  const territoryFilter = params.territory || ""
  const employeeFilter = params.employee || ""

  const orgId = session.profile.org_id ?? ""
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = session.supabase as any

  const [
    totalOutlets, activeOutlets, inactiveOutlets, closedOutlets, prospectOutlets,
    outletsRes, territoriesRes, employeesRes, visitsRes, recentVisitsRes, routesRes, routeStopsRes, pingsRes,
  ] = await Promise.all([
    countTable(supabase, "outlets", orgId),
    countTable(supabase, "outlets", orgId, { status: "active" }),
    countTable(supabase, "outlets", orgId, { status: "inactive" }),
    countTable(supabase, "outlets", orgId, { status: "closed" }),
    countTable(supabase, "outlets", orgId, { status: "prospect" }),
    supabase.from("outlets").select("id,outlet_code,name,status,territory_id,account_id,outlet_type_id,address,location").eq("org_id", orgId).order("name").limit(1000),
    supabase.from("territories").select("id,name").eq("org_id", orgId).order("name"),
    supabase.from("employees").select("id,employee_no,first_name,last_name,territory_id,is_field_staff,status").eq("org_id", orgId).order("first_name").limit(1000),
    supabase.from("visits").select("id,employee_id,outlet_id,route_id,planned_date,check_in_at,check_out_at,status,distance_from_outlet_m,skip_reason,notes").eq("org_id", orgId).eq("planned_date", date).limit(2000),
    supabase.from("visits").select("id,employee_id,outlet_id,route_id,planned_date,check_in_at,check_out_at,status,distance_from_outlet_m").eq("org_id", orgId).order("created_at", { ascending: false }).limit(10),
    supabase.from("routes").select("id,name,employee_id,day_of_week").eq("org_id", orgId).order("name").limit(500),
    supabase.from("route_stops").select("route_id,outlet_id,sequence").limit(5000),
    supabase.from("location_pings").select("employee_id,recorded_at,accuracy_m,is_mock,location").eq("org_id", orgId).order("recorded_at", { ascending: false }).limit(1000),
  ])

  const territories = ((territoriesRes.data ?? []) as any[])
  const employees = ((employeesRes.data ?? []) as any[])
  const outlets = ((outletsRes.data ?? []) as any[])
  const visits = ((visitsRes.data ?? []) as any[])
  const recentVisits = ((recentVisitsRes.data ?? []) as any[])
  const routes = ((routesRes.data ?? []) as any[])
  const routeStops = ((routeStopsRes.data ?? []) as any[])
  const pings = ((pingsRes.data ?? []) as any[])

  const territoryName = new Map(territories.map((t: any) => [String(t.id), String(t.name ?? "")]))
  const outletName = new Map(outlets.map((o: any) => [String(o.id), String(o.name ?? "")]))
  const empName = new Map(employees.map((e: any) => [String(e.id), `${String(e.first_name ?? "")} ${String(e.last_name ?? "")}`.trim() || String(e.employee_no ?? "Employee")]))
  const empNo = new Map(employees.map((e: any) => [String(e.id), String(e.employee_no ?? "")]))

  // Latest ping per employee
  const latestPing = new Map<string, any>()
  for (const p of pings) {
    const id = String(p.employee_id)
    if (!latestPing.has(id)) latestPing.set(id, p)
  }

  // Map data
  const mapEmployees: MapEmployee[] = []
  for (const [empId, p] of latestPing.entries()) {
    if (employeeFilter && empId !== employeeFilter) continue
    const emp = employees.find((e: any) => String(e.id) === empId)
    if (territoryFilter && String(emp?.territory_id ?? "") !== territoryFilter) continue
    const coords = parseLocationValue(p.location)
    if (!coords) continue
    mapEmployees.push({
      id: empId,
      name: empName.get(empId) ?? "Employee",
      employeeNo: empNo.get(empId) ?? "",
      lat: coords.lat,
      lng: coords.lng,
      recordedAt: String(p.recorded_at ?? ""),
      accuracy: p.accuracy_m == null ? null : Number(p.accuracy_m),
      isMock: Boolean(p.is_mock),
    })
  }

  const mapOutlets: MapOutlet[] = outlets
    .filter((o: any) => !territoryFilter || String(o.territory_id ?? "") === territoryFilter)
    .map((o: any) => {
      const coords = parseLocationValue(o.location)
      if (!coords) return null
      return { id: String(o.id), name: String(o.name ?? ""), code: String(o.outlet_code ?? ""), lat: coords.lat, lng: coords.lng, status: String(o.status ?? "") }
    })
    .filter(Boolean) as MapOutlet[]

  // Visit stats (filtered by date already)
  const visitsFiltered = visits.filter((v: any) => {
    if (employeeFilter && String(v.employee_id) !== employeeFilter) return false
    if (territoryFilter) {
      const outlet = outlets.find((o: any) => String(o.id) === String(v.outlet_id))
      if (String(outlet?.territory_id ?? "") !== territoryFilter) return false
    }
    return true
  })
  const vCount = (s: string) => visitsFiltered.filter((v: any) => String(v.status) === s).length
  const totalVisits = visitsFiltered.length
  const planned = vCount("planned")
  const completed = vCount("completed")
  const inProgress = vCount("in_progress")
  const missed = vCount("missed")
  const skipped = vCount("skipped")

  const activeFieldEmployees = employees.filter((e: any) => e.is_field_staff && String(e.status) === "active").length
  const employeesWithRecentPings = new Set(Array.from(latestPing.keys())).size

  // Route overview
  const routeOverview = routes.map((r: any) => {
    const stops = routeStops.filter((s: any) => String(s.route_id) === String(r.id))
    const outletIds = new Set(stops.map((s: any) => String(s.outlet_id)))
    const relatedVisits = visitsFiltered.filter((v: any) => String(v.route_id) === String(r.id))
    const completedStops = relatedVisits.filter((v: any) => String(v.status) === "completed").length
    return {
      id: String(r.id),
      name: String(r.name ?? ""),
      employee: empName.get(String(r.employee_id)) ?? "—",
      dayOfWeek: r.day_of_week == null ? "—" : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][Number(r.day_of_week)] ?? String(r.day_of_week),
      stops: stops.length || outletIds.size,
      completed: completedStops,
      remaining: Math.max(0, (stops.length || outletIds.size) - completedStops),
    }
  }).slice(0, 8)

  // Outlet list (filtered)
  const outletRows = outlets.filter((o: any) => !territoryFilter || String(o.territory_id ?? "") === territoryFilter).slice(0, 10)

  // Recent activity (from visits + pings)
  const recentActivity = [
    ...recentVisits.map((v: any) => ({
      at: String(v.check_out_at || v.check_in_at || v.planned_date || ""),
      text: `${empName.get(String(v.employee_id)) ?? "Employee"} ${String(v.status ?? "updated")} visit at ${outletName.get(String(v.outlet_id)) ?? "outlet"}`,
      kind: "visit",
    })),
    ...Array.from(latestPing.entries()).slice(0, 5).map(([id, p]: any) => ({
      at: String(p.recorded_at ?? ""),
      text: `${empName.get(String(id)) ?? "Employee"} latest location recorded`,
      kind: "location",
    })),
  ].filter((x) => x.at).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8)

  return (
    <div className="mx-auto w-full max-w-[1700px] px-4 py-6 sm:px-6 lg:py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">Operations</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-foreground">Dashboard</h1>
          <p className="mt-1 text-sm text-muted-foreground">Monitor outlets, field visits, employee movements, and daily field operations.</p>
        </div>
        <form className="flex flex-wrap items-end gap-2">
          <label className="block"><span className="mb-1 block text-[11px] text-muted-foreground">Date</span><input type="date" name="date" defaultValue={date} className="h-9 rounded-md border border-input bg-background px-3 text-xs text-foreground [color-scheme:light] dark:bg-card dark:[color-scheme:dark]" /></label>
          <label className="block"><span className="mb-1 block text-[11px] text-muted-foreground">Territory</span>
              <select name="territory" defaultValue={territoryFilter} className="h-9 rounded-md border border-input bg-background px-3 text-xs text-foreground [color-scheme:light] dark:bg-card dark:[color-scheme:dark]">
                <option value="" className="bg-background text-foreground dark:bg-card">All territories</option>
                {territories.map((t: any) => <option key={String(t.id)} value={String(t.id)} className="bg-background text-foreground dark:bg-card">{String(t.name ?? "")}</option>)}
              </select>
          </label>
          <label className="block"><span className="mb-1 block text-[11px] text-muted-foreground">Employee</span>
              <select name="employee" defaultValue={employeeFilter} className="h-9 rounded-md border border-input bg-background px-3 text-xs text-foreground [color-scheme:light] dark:bg-card dark:[color-scheme:dark]">
                <option value="" className="bg-background text-foreground dark:bg-card">All employees</option>
                {employees.map((e: any) => <option key={String(e.id)} value={String(e.id)} className="bg-background text-foreground dark:bg-card">{empName.get(String(e.id))}</option>)}
              </select>
          </label>
          <Button type="submit" size="sm" variant="outline">Apply</Button>
          <Button type="button" size="sm" variant="ghost" nativeButton={false} render={<Link href="/outlets/dashboard" />}>Reset</Button>
        </form>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total Outlets" value={totalOutlets} note="Registered outlets" />
        <StatCard label="Active Outlets" value={activeOutlets} note="Currently active" />
        <StatCard label="Today's Visits" value={totalVisits} note={`For ${fmtDate(date)}`} />
        <StatCard label="Completed Visits" value={completed} note={totalVisits ? `${Math.round((completed / totalVisits) * 100)}% completion` : "No visits planned"} />
        <StatCard label="Ongoing Visits" value={inProgress} note="In progress now" />
        <StatCard label="Missed Visits" value={missed} note="Marked missed" />
        <StatCard label="Active Field Employees" value={activeFieldEmployees} note={`${employeesWithRecentPings} with recorded location`} />
        <StatCard label="Skipped Visits" value={skipped} note="Skipped on selected date" />
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <Card title="Live Employee Tracking Map" description="Latest recorded employee locations and outlet locations. Timestamps show last recorded ping (not guaranteed live).">
            <OpsMap employees={mapEmployees} outlets={mapOutlets} />
          </Card>
        </div>
        <Card title="Employee Tracking Overview" description="Latest recorded location per employee">
          <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
            {mapEmployees.length === 0 && Array.from(latestPing.entries()).length === 0 ? (
              <p className="text-sm text-muted-foreground">No location records found.</p>
            ) : employees.slice(0, 12).map((e: any) => {
              const p = latestPing.get(String(e.id))
              const coords = p ? parseLocationValue(p.location) : null
              return (
                <div key={String(e.id)} className="rounded-lg border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium">{empName.get(String(e.id))}</p>
                      <p className="text-xs text-muted-foreground">{String(e.employee_no ?? "—")} · {e.territory_id ? territoryName.get(String(e.territory_id)) ?? "—" : "No territory"}</p>
                    </div>
                    <Badge variant="outline" className={coords ? "bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300" : ""}>{coords ? "Located" : "No ping"}</Badge>
                  </div>
                  <p className="mt-2 text-[11px] text-muted-foreground">Last update: {p?.recorded_at ? fmtDateTime(String(p.recorded_at)) : "—"}</p>
                  <p className="text-[11px] text-muted-foreground">Accuracy: {p?.accuracy_m ?? "—"} {p?.is_mock ? "· Mock" : ""}</p>
                </div>
              )
            })}
          </div>
        </Card>
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-2">
        <Card title="Outlet Monitoring" description="Outlet status and locations" action={<Button variant="outline" size="sm" nativeButton={false} render={<Link href="/outlets" />}>View all</Button>}>
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[["Active", activeOutlets], ["Inactive", inactiveOutlets], ["Closed", closedOutlets], ["Prospect", prospectOutlets], ["Total", totalOutlets]].map(([label, val]) => (
              <div key={String(label)} className="rounded-lg bg-muted/40 p-3"><p className="text-[11px] text-muted-foreground">{label}</p><p className="mt-1 text-lg font-semibold tabular-nums">{val as number}</p></div>
            ))}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="pb-2 pr-3 font-medium">Code</th><th className="pb-2 pr-3 font-medium">Outlet</th><th className="pb-2 pr-3 font-medium">Territory</th><th className="pb-2 pr-3 font-medium">Address</th><th className="pb-2 font-medium">Status</th></tr></thead>
              <tbody>
                {outletRows.length === 0 ? <tr><td colSpan={5} className="py-6 text-center text-muted-foreground">No outlets found.</td></tr> : outletRows.map((o: any) => (
                  <tr key={String(o.id)} className="border-b last:border-0">
                    <td className="py-2.5 pr-3 text-muted-foreground">{String(o.outlet_code ?? "—")}</td>
                    <td className="py-2.5 pr-3 font-medium">{String(o.name ?? "—")}</td>
                    <td className="py-2.5 pr-3 text-muted-foreground">{o.territory_id ? territoryName.get(String(o.territory_id)) ?? "—" : "—"}</td>
                    <td className="py-2.5 pr-3 text-muted-foreground max-w-[220px] truncate">{String(o.address ?? "—")}</td>
                    <td className="py-2.5"><Badge variant="outline" className="capitalize">{String(o.status ?? "—")}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title="Visit Monitoring" description={`Visits for ${fmtDate(date)}`} action={<Button variant="outline" size="sm" nativeButton={false} render={<Link href="/visits" />}>View all</Button>}>
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[["Planned", planned], ["In Progress", inProgress], ["Completed", completed], ["Skipped", skipped], ["Missed", missed]].map(([label, val]) => (
              <div key={String(label)} className="rounded-lg bg-muted/40 p-3"><p className="text-[11px] text-muted-foreground">{label}</p><p className="mt-1 text-lg font-semibold tabular-nums">{val as number}</p></div>
            ))}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="pb-2 pr-3 font-medium">Employee</th><th className="pb-2 pr-3 font-medium">Outlet</th><th className="pb-2 pr-3 font-medium">Check-in</th><th className="pb-2 pr-3 font-medium">Check-out</th><th className="pb-2 pr-3 font-medium">Duration</th><th className="pb-2 font-medium">Status</th></tr></thead>
              <tbody>
                {visitsFiltered.length === 0 ? <tr><td colSpan={6} className="py-6 text-center text-muted-foreground">No visits for selected filters.</td></tr> : visitsFiltered.slice(0, 10).map((v: any) => (
                  <tr key={String(v.id)} className="border-b last:border-0">
                    <td className="py-2.5 pr-3 font-medium">{empName.get(String(v.employee_id)) ?? "—"}</td>
                    <td className="py-2.5 pr-3 text-muted-foreground">{outletName.get(String(v.outlet_id)) ?? "—"}</td>
                    <td className="py-2.5 pr-3 text-muted-foreground">{fmtDateTime(v.check_in_at)}</td>
                    <td className="py-2.5 pr-3 text-muted-foreground">{fmtDateTime(v.check_out_at)}</td>
                    <td className="py-2.5 pr-3 text-muted-foreground">{duration(v.check_in_at, v.check_out_at)}</td>
                    <td className="py-2.5"><Badge variant="outline" className="capitalize">{String(v.status ?? "—").replace("_", " ")}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-2">
        <Card title="Route Monitoring" description="Routes, stops, and completion progress">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="pb-2 pr-3 font-medium">Route</th><th className="pb-2 pr-3 font-medium">Employee</th><th className="pb-2 pr-3 font-medium">Day</th><th className="pb-2 pr-3 font-medium">Stops</th><th className="pb-2 pr-3 font-medium">Completed</th><th className="pb-2 font-medium">Remaining</th></tr></thead>
              <tbody>
                {routeOverview.length === 0 ? <tr><td colSpan={6} className="py-6 text-center text-muted-foreground">No routes found.</td></tr> : routeOverview.map((r) => (
                  <tr key={r.id} className="border-b last:border-0">
                    <td className="py-2.5 pr-3 font-medium">{r.name}</td>
                    <td className="py-2.5 pr-3 text-muted-foreground">{r.employee}</td>
                    <td className="py-2.5 pr-3 text-muted-foreground">{r.dayOfWeek}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{r.stops}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{r.completed}</td>
                    <td className="py-2.5 tabular-nums">{r.remaining}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title="Recent Operations Activity" description="Latest visits and location updates">
          <div className="space-y-3">
            {recentActivity.length === 0 ? <p className="text-sm text-muted-foreground">No recent activity.</p> : recentActivity.map((a, i) => (
              <div key={i} className="flex items-start justify-between gap-3 border-b pb-3 last:border-0 last:pb-0">
                <div>
                  <p className="text-sm text-foreground">{a.text}</p>
                  <p className="mt-1 text-xs text-muted-foreground capitalize">{a.kind}</p>
                </div>
                <span className="shrink-0 text-xs text-muted-foreground">{fmtDateTime(a.at)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
