import type { Metadata } from "next"
import Link from "next/link"

import { EmptyState } from "@/components/empty-state"
import { PageHeader } from "@/components/panel"
import { Button } from "@/components/ui/button"
import { requireOrganization } from "@/lib/auth"

import { MyLeavesClient } from "./my-leaves"

export const metadata: Metadata = { title: "My Leaves" }

export default async function MyLeavesPage() {
  const session = await requireOrganization()
  if (!session.can("leaves", "view")) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:py-8">
        <PageHeader title="My Leaves" description="View and request your own leaves." />
        <div className="mt-6 border bg-card"><EmptyState title="No access" description="You don't have permission to view leaves." /></div>
      </div>
    )
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = session.supabase as any
  const orgId = session.profile.org_id
  const userId = session.user.id

  const { data: employee } = await db
    .from("employees")
    .select("id,first_name,last_name,employee_no")
    .eq("org_id", orgId)
    .eq("user_id", userId)
    .maybeSingle()

  const [{ data: leaveTypes }] = await Promise.all([
    db.from("leave_types").select("id,name").eq("org_id", orgId).order("name"),
  ])

  let leaves: any[] = []
  if (employee?.id) {
    const { data } = await db
      .from("leaves")
      .select("id,leave_type_id,start_date,end_date,days,reason,status,created_at")
      .eq("org_id", orgId)
      .eq("employee_id", employee.id)
      .order("created_at", { ascending: false })
      .limit(200)
    leaves = (data ?? []) as any[]
  }

  const typeName = Object.fromEntries(((leaveTypes ?? []) as any[]).map((t) => [String(t.id), String(t.name ?? "Leave")]))

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:py-8">
      <PageHeader
        title="My Leaves"
        description={employee ? `Leave requests for ${`${employee.first_name ?? ""} ${employee.last_name ?? ""}`.trim() || employee.employee_no || "your account"}.` : "Your employee record is not linked yet."}
        action={<Button variant="outline" size="sm" nativeButton={false} render={<Link href="/leaves" />}>All Leaves</Button>}
      />

      {!employee ? (
        <div className="mt-6 rounded-xl border bg-card p-6 shadow-sm">
          <EmptyState title="No employee record found" description="Your user account is not linked to an employee record. Ask an administrator to link your account." />
        </div>
      ) : (
        <div className="mt-6">
          <MyLeavesClient
            leaveTypes={((leaveTypes ?? []) as any[]).map((t) => ({ id: String(t.id), name: String(t.name ?? "Leave") }))}
            leaves={leaves.map((l: any) => ({
              id: String(l.id),
              leave_type_id: String(l.leave_type_id ?? ""),
              start_date: String(l.start_date ?? ""),
              end_date: String(l.end_date ?? ""),
              days: l.days ?? null,
              reason: l.reason ?? null,
              status: l.status ?? null,
              created_at: l.created_at ?? null,
            }))}
            typeName={typeName}
          />
        </div>
      )}
    </div>
  )
}
