import type { Metadata } from "next"
import Link from "next/link"

import { EmptyState } from "@/components/empty-state"
import { PageHeader } from "@/components/panel"
import { Button } from "@/components/ui/button"
import { requireOrganization } from "@/lib/auth"
import { getEntity } from "@/lib/entities/registry"
import { ScheduleWorkspace } from "./schedule-workspace"

export const metadata: Metadata = { title: "Work Schedules" }

export default async function WorkSchedulesPage() {
  const session = await requireOrganization()
  const config = getEntity("employee_work_schedules")
  if (!config) return null
  if (!session.can(config.module, "view")) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:py-8">
        <PageHeader title="Employee Work Schedules" description="Define scheduled working/rest days per employee." />
        <div className="mt-6 border bg-card">
          <EmptyState title="No access" description="You don't have permission to view work schedules." />
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:py-8">
      <PageHeader
        title="Employee Work Schedules"
        description="Set weekly working/rest days per employee in one go. Used by the monthly attendance sheet."
        action={
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/attendance" />}>
            Back to attendance
          </Button>
        }
      />
      <div className="mt-4">
        <ScheduleWorkspace canManage={session.can(config.module, "create") || session.can(config.module, "update")} />
      </div>
    </div>
  )
}
