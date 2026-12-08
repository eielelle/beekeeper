import type { Metadata } from "next"

import { requireOrganization } from "@/lib/auth"
import { EmptyState } from "@/components/empty-state"

import { loadActivityFeed } from "./actions"
import { ActivityTimeline } from "./timeline"

export const metadata: Metadata = { title: "Activity Feed" }

export default async function ActivityFeedPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>
}) {
  const session = await requireOrganization()
  if (!session.can("activity", "view") && !session.can("announcements", "view")) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 lg:py-8">
        <EmptyState title="No access" description="You don't have permission to view the activity feed." />
      </div>
    )
  }

  const params = await searchParams
  const tab = (["all", "mine", "comments", "mentions"].includes(params.tab ?? "") ? params.tab : "all") as
    "all" | "mine" | "comments" | "mentions"

  const data = await loadActivityFeed(tab)
  const error = "error" in data ? data.error : undefined
  const posts = "posts" in data ? (data.posts ?? []) : []
  const comments = "comments" in data ? (data.comments ?? []) : []
  const currentUserId = "currentUserId" in data ? (data.currentUserId ?? session.user.id) : session.user.id
  const currentUserName = "currentUserName" in data ? (data.currentUserName ?? (session.profile.full_name || "You")) : (session.profile.full_name || "You")

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="mb-5">
        <h1 className="text-2xl font-semibold tracking-tight">Activity Feed</h1>
        <p className="mt-1 text-sm text-muted-foreground">Updates and activity across your organization.</p>
      </div>

      {error ? (
        <EmptyState title="Couldn't load activity" description={error} />
      ) : (
        <ActivityTimeline
          tab={tab}
          posts={posts}
          comments={comments}
          currentUserId={currentUserId}
          currentUserName={currentUserName}
          canPost={session.can("announcements", "create") || session.can("activity", "create")}
          canComment={session.can("activity", "create") || session.can("activity", "update") || session.can("announcements", "create")}
        />
      )}
    </div>
  )
}
