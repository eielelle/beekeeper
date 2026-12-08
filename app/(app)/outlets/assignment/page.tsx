import type { Metadata } from "next"

import { PageHeader } from "@/components/panel"
import { requireOrganization } from "@/lib/auth"

import { AssignmentWorkspace } from "./assignment-workspace"

export const metadata: Metadata = { title: "Outlets Assignment" }

export default async function OutletsAssignmentPage() {
  const session = await requireOrganization()
  if (!session.can("outlets", "view")) return null

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:py-8">
      <PageHeader
        title="Outlets Assignment"
        description="Assign outlets to employees and manage their coverage."
      />
      <div className="mt-6">
        <AssignmentWorkspace />
      </div>
    </div>
  )
}
