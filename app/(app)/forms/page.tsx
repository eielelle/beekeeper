import type { Metadata } from "next"
import Link from "next/link"

import { EmptyState } from "@/components/empty-state"
import { PageHeader } from "@/components/panel"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { requireOrganization } from "@/lib/auth"
import { FormRowActions } from "./form-row-actions"

export const metadata: Metadata = { title: "Digital Forms" }

type FormRow = {
  id: string
  name: string
  description: string | null
  category: string | null
  form_type: string | null
  version: number
  status: string
  created_by: string | null
  created_at: string
  updated_at: string
}

function formatDate(value: string | null | undefined) {
  if (!value) return "—"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "—"
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  })
}

function statusVariant(status: string): "default" | "secondary" | "outline" {
  if (status === "published") return "default"
  if (status === "draft") return "secondary"
  return "outline"
}

function statusLabel(status: string) {
  if (!status) return "Unknown"
  return status.charAt(0).toUpperCase() + status.slice(1)
}

export default async function FormsDashboardPage() {
  const session = await requireOrganization()
  if (!session.can("forms", "view")) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <EmptyState
          title="No access"
          description="Your role can't view digital forms."
        />
      </div>
    )
  }

  const orgId = session.profile.org_id ?? ""

  const fullSelect = "id, name, description, category, form_type, version, status, created_by, created_at, updated_at"
  const legacySelect = "id, name, form_type, version, status, created_at, updated_at"

  let formsError: { message: string } | null = null
  let formsData: unknown[] | null = null

  const primary = await session.supabase
    .from("forms")
    .select(fullSelect)
    .eq("org_id", orgId)
    .order("updated_at", { ascending: false })

  if (primary.error) {
    const fallback = await session.supabase
      .from("forms")
      .select(legacySelect)
      .eq("org_id", orgId)
      .order("updated_at", { ascending: false })
    formsData = (fallback.data ?? []) as unknown[]
    formsError = fallback.error ? { message: fallback.error.message } : null
  } else {
    formsData = (primary.data ?? []) as unknown[]
  }

  const forms = ((formsData ?? []) as Array<Partial<FormRow>>).map((row) => ({
    id: String(row.id ?? ""),
    name: String(row.name ?? ""),
    description: (row.description as string | null | undefined) ?? null,
    category: (row.category as string | null | undefined) ?? null,
    form_type: (row.form_type as string | null | undefined) ?? null,
    version: Number(row.version ?? 1),
    status: String(row.status ?? "draft"),
    created_by: (row.created_by as string | null | undefined) ?? null,
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  }))

  const creatorIds = Array.from(new Set(forms.map((form) => form.created_by).filter((value): value is string => Boolean(value))))
  const creatorNames = new Map<string, string>()
  if (creatorIds.length > 0) {
    const { data: creators } = await session.supabase
      .from("users")
      .select("id, full_name, email")
      .in("id", creatorIds)

    for (const creator of (creators ?? []) as Array<{ id: string; full_name: string | null; email: string | null }>) {
      const name = creator.full_name?.trim() || creator.email || "Unknown user"
      creatorNames.set(creator.id, name)
    }
  }

  const formIds = forms.map((form) => form.id)
  const submissionCounts = new Map<string, number>()

  if (formIds.length > 0) {
    const { data: submissionsData } = await session.supabase
      .from("form_submissions")
      .select("form_id")
      .eq("org_id", orgId)
      .in("form_id", formIds)

    for (const row of (submissionsData ?? []) as Array<{ form_id: string | null }>) {
      if (!row.form_id) continue
      submissionCounts.set(row.form_id, (submissionCounts.get(row.form_id) ?? 0) + 1)
    }
  }

  const now = Date.now()
  const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000

  const totalForms = forms.length
  const publishedForms = forms.filter((form) => form.status === "published").length
  const draftForms = forms.filter((form) => form.status === "draft").length
  const archivedForms = forms.filter((form) => form.status === "archived").length
  const totalSubmissions = Array.from(submissionCounts.values()).reduce((sum, value) => sum + value, 0)
  const recentlyCreated = forms.filter((form) => new Date(form.created_at).getTime() >= sevenDaysAgo).length
  const recentlyUpdated = forms.filter((form) => new Date(form.updated_at).getTime() >= sevenDaysAgo).length

  const stats = [
    { label: "Total Forms", value: totalForms },
    { label: "Published Forms", value: publishedForms },
    { label: "Draft Forms", value: draftForms },
    { label: "Archived Forms", value: archivedForms },
    { label: "Total Submissions", value: totalSubmissions },
    { label: "Recently Created", value: recentlyCreated },
    { label: "Recently Updated", value: recentlyUpdated },
  ]

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:py-8">
      <PageHeader
        title="Digital Forms"
        description="Create, manage, and collect responses through digital forms."
        action={
          session.can("forms", "create") ? (
            <Button size="sm" nativeButton={false} render={<Link href="/forms/builder" />}>
              New form
            </Button>
          ) : null
        }
      />

      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-xl border bg-card p-5 shadow-sm">
            <p className="text-sm font-medium text-muted-foreground">{stat.label}</p>
            <p className="mt-3 text-3xl font-semibold tracking-tight tabular-nums">{stat.value}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 rounded-xl border bg-card shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Forms</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Manage your digital forms, status, and submission activity.
            </p>
          </div>
          <Badge variant="outline">{totalForms} total</Badge>
        </div>

        {formsError ? (
          <div className="p-4">
            <EmptyState title="This view couldn't load" description={formsError.message} />
          </div>
        ) : forms.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title="No forms yet"
              description="Create your first digital form to start collecting responses."
              action={
                session.can("forms", "create") ? (
                  <Button size="sm" nativeButton={false} render={<Link href="/forms/builder" />}>
                    Create form
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="border-b bg-muted/30">
                <tr>
                  <th className="px-4 py-3 font-medium text-muted-foreground">Form Name</th>
                  <th className="px-4 py-3 font-medium text-muted-foreground">Description</th>
                  <th className="px-4 py-3 font-medium text-muted-foreground">Category</th>
                  <th className="px-4 py-3 font-medium text-muted-foreground">Created By</th>
                  <th className="px-4 py-3 font-medium text-muted-foreground">Date Created</th>
                  <th className="px-4 py-3 font-medium text-muted-foreground">Last Modified</th>
                  <th className="px-4 py-3 font-medium text-muted-foreground">Status</th>
                  <th className="px-4 py-3 font-medium text-muted-foreground">Submissions</th>
                  <th className="px-4 py-3 font-medium text-muted-foreground">Actions</th>
                </tr>
              </thead>
              <tbody>
                {forms.map((form) => {
                  const submissions = submissionCounts.get(form.id) ?? 0
                  const category = form.category || form.form_type || "—"
                  const createdBy = form.created_by ? (creatorNames.get(form.created_by) ?? "Unknown user") : "—"
                  return (
                    <tr key={form.id} className="border-b last:border-b-0 hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">{form.name}</div>
                        <div className="mt-0.5 text-xs text-muted-foreground">Version {form.version}</div>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        <div className="max-w-[280px] truncate" title={form.description || undefined}>
                          {form.description || "—"}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{category}</td>
                      <td className="px-4 py-3 text-muted-foreground">{createdBy}</td>
                      <td className="px-4 py-3 text-muted-foreground">{formatDate(form.created_at)}</td>
                      <td className="px-4 py-3 text-muted-foreground">{formatDate(form.updated_at)}</td>
                      <td className="px-4 py-3">
                        <Badge variant={statusVariant(form.status)}>{statusLabel(form.status)}</Badge>
                      </td>
                      <td className="px-4 py-3 tabular-nums text-muted-foreground">{submissions}</td>
                      <td className="px-4 py-3">
                        <FormRowActions
                          formId={form.id}
                          formName={form.name}
                          status={form.status}
                          canUpdate={session.can("forms", "update")}
                          canDelete={session.can("forms", "delete")}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="mt-4 text-xs text-muted-foreground">
        Note: Duplicate action will be proposed as a separate approved change. Existing forms created before this
        update may show “—” for Description or Created By until they are recreated/updated.
      </p>
    </div>
  )
}
