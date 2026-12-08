"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { MessageCircleIcon, SendIcon, Trash2Icon, PinIcon, ClockIcon, ThumbsUpIcon } from "lucide-react"
import { toast } from "sonner"

import { EmptyState } from "@/components/empty-state"
import { MultiFileField } from "@/components/multi-file-field"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { createClient } from "@/lib/supabase/client"

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { addActivityComment, createActivityPost, deleteActivityComment, deleteActivityPost, loadPostReactions, searchMentionUsers, toggleActivityReaction, type FeedComment, type FeedPost, type PostReactor } from "./actions"

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? "U") + (parts[1]?.[0] ?? "")).toUpperCase()
}

function timeAgo(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  const diff = Date.now() - d.getTime()
  const min = Math.floor(diff / 60000)
  if (min < 1) return "Just now"
  if (min < 60) return `${min}m ago`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}h ago`
  const day = Math.floor(hr / 24)
  if (day < 7) return `${day}d ago`
  return d.toLocaleDateString([], { month: "short", day: "numeric", year: d.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined })
}

function Avatar({ name }: { name: string }) {
  return (
    <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary">
      {initials(name)}
    </div>
  )
}

const REACTIONS = [
  { id: "like", label: "Like", emoji: "👍" },
  { id: "love", label: "Love", emoji: "❤️" },
  { id: "haha", label: "Haha", emoji: "😂" },
  { id: "wow", label: "Wow", emoji: "😮" },
  { id: "sad", label: "Sad", emoji: "😢" },
  { id: "angry", label: "Angry", emoji: "😡" },
] as const

function reactionEmoji(id: string | null | undefined) {
  return REACTIONS.find((r) => r.id === id)?.emoji ?? "👍"
}

function PostAttachments({ paths }: { paths: string[] }) {
  const [urls, setUrls] = React.useState<Record<string, string>>({})
  React.useEffect(() => {
    let cancelled = false
    async function load() {
      const supabase = createClient()
      const next: Record<string, string> = {}
      for (const p of paths) {
        if (!p) continue
        if (/^https?:\/\//i.test(p)) { next[p] = p; continue }
        const { data } = await supabase.storage.from("attachments").createSignedUrl(p, 3600)
        if (data?.signedUrl) next[p] = data.signedUrl
      }
      if (!cancelled) setUrls(next)
    }
    void load()
    return () => { cancelled = true }
  }, [paths])

  if (!paths.length) return null
  return (
    <div className="mt-3 grid gap-2 sm:grid-cols-2">
      {paths.map((p) => {
        const name = p.split("/").pop() ?? p
        const url = urls[p]
        const isImage = /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(name)
        return (
          <a key={p} href={url || "#"} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border bg-muted/20">
            {isImage && url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={url} alt={name} className="max-h-72 w-full object-cover" />
            ) : (
              <div className="px-3 py-2 text-xs text-muted-foreground truncate">{name}</div>
            )}
          </a>
        )
      })}
    </div>
  )
}

export function ActivityTimeline({
  tab,
  posts,
  comments,
  currentUserId,
  currentUserName,
  canPost,
  canComment,
}: {
  tab: "all" | "mine" | "comments" | "mentions"
  posts: FeedPost[]
  comments: FeedComment[]
  currentUserId: string
  currentUserName: string
  canPost: boolean
  canComment: boolean
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [draft, setDraft] = React.useState("")
  const [attachments, setAttachments] = React.useState("[]")
  const [composerOpen, setComposerOpen] = React.useState(false)
  const [posting, startPosting] = React.useTransition()
  const [commentDrafts, setCommentDrafts] = React.useState<Record<string, string>>({})
  const [commentMentions, setCommentMentions] = React.useState<Record<string, Array<{ id: string; name: string }>>>({})
  const [mentionQuery, setMentionQuery] = React.useState("")
  const [mentionSuggestions, setMentionSuggestions] = React.useState<Array<{ id: string; name: string }>>([])
  const [mentionForKey, setMentionForKey] = React.useState<string | null>(null)
  const [commentingKey, setCommentingKey] = React.useState<string | null>(null)
  const [openComments, setOpenComments] = React.useState<Record<string, boolean>>({})
  const [reactionPickerFor, setReactionPickerFor] = React.useState<string | null>(null)
  const [reactorsOpen, setReactorsOpen] = React.useState<{ entityType: string; entityId: string; title: string } | null>(null)
  const [reactors, setReactors] = React.useState<PostReactor[]>([])
  const [reactorsLoading, setReactorsLoading] = React.useState(false)
  const [reactorFilter, setReactorFilter] = React.useState<string>("all")

  function setTab(next: string) {
    const params = new URLSearchParams(searchParams.toString())
    params.set("tab", next)
    router.push(`${pathname}?${params.toString()}`)
  }

  const commentsByPost = React.useMemo(() => {
    const map = new Map<string, FeedComment[]>()
    for (const c of comments) {
      const key = `${c.entityType}:${c.entityId}`
      const arr = map.get(key) ?? []
      arr.push(c)
      map.set(key, arr)
    }
    return map
  }, [comments])

  function submitPost() {
    const text = draft.trim()
    let atts: string[] = []
    try { const p = JSON.parse(attachments || "[]"); if (Array.isArray(p)) atts = p.filter((x) => typeof x === "string") } catch {}
    if (!text && atts.length === 0) return
    startPosting(async () => {
      const res = await createActivityPost(text, atts)
      if (!res.ok) { toast.error(res.error ?? "Could not post."); return }
      setDraft("")
      setAttachments("[]")
      setComposerOpen(false)
      toast.success("Posted.")
      router.refresh()
    })
  }

  async function submitComment(entityType: string, entityId: string) {
    const key = `${entityType}:${entityId}`
    const text = (commentDrafts[key] ?? "").trim()
    if (!text) return
    const selected = commentMentions[key] ?? []
    const mentionIds = selected.filter((m) => text.includes(`@${m.name}`)).map((m) => m.id)
    setCommentingKey(key)
    const res = await addActivityComment(entityType, entityId, text, mentionIds)
    setCommentingKey(null)
    if (!res.ok) { toast.error(res.error ?? "Could not comment."); return }
    setCommentDrafts((c) => ({ ...c, [key]: "" }))
    setCommentMentions((c) => ({ ...c, [key]: [] }))
    setMentionForKey(null)
    router.refresh()
  }

  async function handleCommentChange(key: string, value: string) {
    setCommentDrafts((cur) => ({ ...cur, [key]: value }))
    const match = value.match(/(?:^|\s)@([^\s@]*)$/)
    if (match) {
      const q = match[1] ?? ""
      setMentionForKey(key)
      setMentionQuery(q)
      const res = await searchMentionUsers(q)
      setMentionSuggestions(res.users ?? [])
    } else {
      if (mentionForKey === key) {
        setMentionForKey(null)
        setMentionSuggestions([])
      }
    }
  }

  function pickMention(key: string, user: { id: string; name: string }) {
    const current = commentDrafts[key] ?? ""
    const next = current.replace(/(?:^|\s)@([^\s@]*)$/, (m) => m.replace(/@([^\s@]*)$/, `@${user.name} `))
    setCommentDrafts((cur) => ({ ...cur, [key]: next }))
    setCommentMentions((cur) => {
      const existing = cur[key] ?? []
      if (existing.some((m) => m.id === user.id)) return cur
      return { ...cur, [key]: [...existing, user] }
    })
    setMentionForKey(null)
    setMentionSuggestions([])
  }

  async function onDeleteComment(id: string) {
    const res = await deleteActivityComment(id)
    if (!res.ok) { toast.error(res.error ?? "Could not delete comment."); return }
    router.refresh()
  }

  async function onDeletePost(id: string) {
    const res = await deleteActivityPost(id)
    if (!res.ok) { toast.error(res.error ?? "Could not delete post."); return }
    router.refresh()
  }

  async function onToggleReaction(entityType: string, entityId: string, reaction: string = "like") {
    const key = `${entityType}:${entityId}`
    const res = await toggleActivityReaction(entityType, entityId, reaction)
    if (!res.ok) { toast.error(res.error ?? "Could not react."); return }
    setReactionPickerFor((cur) => (cur === key ? null : cur))
    router.refresh()
  }

  async function openReactors(entityType: string, entityId: string) {
    setReactorsOpen({ entityType, entityId, title: "Reactions" })
    setReactorFilter("all")
    setReactors([])
    setReactorsLoading(true)
    const res = await loadPostReactions(entityType, entityId)
    setReactorsLoading(false)
    if ("error" in res && res.error) { toast.error(res.error); return }
    setReactors(res.reactors ?? [])
  }

  const tabs = [
    { id: "all", label: "All Activity" },
    { id: "mine", label: "My Posts" },
    { id: "comments", label: "Comments" },
    { id: "mentions", label: "Mentions" },
  ] as const

  return (
    <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
      <aside className="space-y-3">
        <div className="rounded-xl border bg-card p-3">
          <p className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Feed</p>
          <nav className="space-y-1">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  "flex w-full items-center rounded-lg px-3 py-2 text-sm transition-colors",
                  tab === t.id ? "bg-primary/10 font-medium text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {t.label}
              </button>
            ))}
          </nav>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-sm font-medium">Organization feed</p>
          <p className="mt-1 text-xs text-muted-foreground">Share updates and follow activity across your team.</p>
        </div>
      </aside>

      <div className="min-w-0 space-y-4">
        {(tab === "all" || tab === "mine") && canPost ? (
          <div className="rounded-xl border bg-card shadow-sm">
            <div className="p-4">
              <div className="flex gap-3">
                <Avatar name={currentUserName} />
                <div className="min-w-0 flex-1">
                  {!composerOpen ? (
                    <button
                      type="button"
                      onClick={() => setComposerOpen(true)}
                      className="flex h-10 w-full items-center rounded-full border bg-muted/30 px-4 text-left text-sm text-muted-foreground hover:bg-muted/60"
                    >
                      What&apos;s happening in the organization?
                    </button>
                  ) : (
                    <div className="space-y-3">
                      <textarea
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        placeholder="What's happening in the organization?"
                        rows={4}
                        className="w-full resize-y rounded-lg border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50"
                        autoFocus
                      />
                      <MultiFileField
                        id="activity-post-attachments"
                        label="Attachments"
                        hint="Optional photos or files."
                        value={attachments}
                        bucket="attachments"
                        entityKey="announcements"
                        onChange={setAttachments}
                      />
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] text-muted-foreground">Post as {currentUserName}</p>
                        <div className="flex gap-2">
                          <Button type="button" variant="ghost" size="sm" onClick={() => { setComposerOpen(false); setDraft(""); setAttachments("[]") }}>Cancel</Button>
                          <Button type="button" size="sm" onClick={submitPost} disabled={posting || (!draft.trim() && attachments === "[]")}>
                            {posting ? "Posting..." : "Post"}
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {tab === "comments" ? (
          <div className="space-y-3">
            {comments.length === 0 ? (
              <div className="rounded-xl border bg-card p-8">
                <EmptyState title="No comments yet" description="Comments on posts and activities will appear here." />
              </div>
            ) : comments.map((c) => (
              <div key={c.id} className="rounded-xl border bg-card p-4 shadow-sm">
                <div className="flex items-start gap-3">
                  <Avatar name={c.authorName} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-sm font-medium">{c.authorName}</span>
                      <span className="text-xs text-muted-foreground">{timeAgo(c.createdAt)}</span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-foreground/90">{c.body.split(/(@[^\s@]+)/g).map((part, i) => part.startsWith("@") ? <span key={i} className="font-medium text-primary">{part}</span> : <span key={i}>{part}</span>)}</p>
                    <div className="mt-2 flex items-center gap-3 text-xs text-muted-foreground">
                      <span>On {c.entityType.replace(/_/g, " ")}</span>
                      {c.canDelete ? (
                        <button type="button" className="hover:text-destructive" onClick={() => void onDeleteComment(c.id)}>Delete</button>
                      ) : null}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : tab === "mentions" ? (
          <div className="space-y-3">
            {comments.length === 0 ? (
              <div className="rounded-xl border bg-card p-8">
                <EmptyState title="No mentions yet" description="Comments that mention you will appear here." />
              </div>
            ) : comments.map((c) => (
              <div key={c.id} className="rounded-xl border bg-card p-4 shadow-sm">
                <div className="flex items-start gap-3">
                  <Avatar name={c.authorName} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-sm font-medium">{c.authorName}</span>
                      <span className="text-xs text-muted-foreground">mentioned you · {timeAgo(c.createdAt)}</span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-foreground/90">{c.body.split(/(@[^\s@]+)/g).map((part, i) => part.startsWith("@") ? <span key={i} className="font-medium text-primary">{part}</span> : <span key={i}>{part}</span>)}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            {posts.length === 0 ? (
              <div className="rounded-xl border bg-card p-8">
                <EmptyState title={tab === "mine" ? "No posts yet" : "No activity yet"} description={tab === "mine" ? "Posts you create will appear here." : "Organization updates and activity will appear here."} />
              </div>
            ) : posts.map((post) => {
              const key = `${post.entityType}:${post.entityId}`
              const postComments = commentsByPost.get(key) ?? []
              const draftValue = commentDrafts[key] ?? ""
              return (
                <article key={`${post.kind}-${post.id}`} className="rounded-xl border bg-card shadow-sm">
                  <div className="p-4">
                    <div className="flex items-start gap-3">
                      <Avatar name={post.authorName} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="text-sm font-semibold text-foreground">{post.authorName}</span>
                              {post.kind === "activity" ? (
                                <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">System</span>
                              ) : null}
                              {post.isPinned ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700"><PinIcon className="size-3" />Pinned</span>
                              ) : null}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                              {post.authorTitle ? <span>{post.authorTitle}</span> : null}
                              {post.authorTitle ? <span>·</span> : null}
                              <span className="inline-flex items-center gap-1"><ClockIcon className="size-3" />{timeAgo(post.createdAt)}</span>
                            </div>
                          </div>
                          {post.canDelete && post.kind === "announcement" ? (
                            <button type="button" className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive" onClick={() => void onDeletePost(post.id)} title="Delete post">
                              <Trash2Icon className="size-4" />
                            </button>
                          ) : null}
                        </div>

                        {post.title && post.kind === "announcement" ? (
                          <h3 className="mt-3 text-sm font-semibold text-foreground">{post.title}</h3>
                        ) : null}
                        <p className={cn("whitespace-pre-wrap text-sm leading-6 text-foreground/90", post.title && post.kind === "announcement" ? "mt-1" : "mt-3")}>
                          {post.body.split(/(@[A-Za-z0-9._-]+)/g).map((part, i) => part.startsWith("@") ? <span key={i} className="font-medium text-primary">{part}</span> : <span key={i}>{part}</span>)}
                        </p>
                        {post.attachments?.length ? <PostAttachments paths={post.attachments} /> : null}
                      </div>
                    </div>
                  </div>

                  <div className="border-t px-4 py-2">
                    <div className="flex items-center justify-between gap-4 text-xs text-muted-foreground">
                      {post.reactionCount > 0 ? (
                        <button type="button" className="inline-flex items-center gap-2 hover:underline" onClick={() => void openReactors(post.entityType, post.entityId)}>
                          <span className="inline-flex items-center gap-0.5">
                            {REACTIONS.filter((r) => (post.reactionBreakdown?.[r.id] ?? 0) > 0).map((r) => (
                              <span key={r.id} className="text-sm leading-none">{r.emoji}</span>
                            ))}
                          </span>
                          <span>{post.reactionCount}</span>
                        </button>
                      ) : <span />}
                      <button type="button" className="hover:underline" onClick={() => setOpenComments((c) => ({ ...c, [key]: !c[key] }))}>
                        {postComments.length} {postComments.length === 1 ? "comment" : "comments"}
                      </button>
                    </div>
                    <div className="relative mt-2 flex items-center gap-1 border-t pt-2">
                      <div className="relative" onMouseEnter={() => setReactionPickerFor(key)} onMouseLeave={() => setReactionPickerFor((cur) => (cur === key ? null : cur))}>
                        <button
                          type="button"
                          onClick={() => void onToggleReaction(post.entityType, post.entityId, post.myReaction ?? "like")}
                          className={cn(
                            "inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-muted",
                            post.myReaction ? "text-primary" : "text-muted-foreground",
                          )}
                        >
                          <span>{post.myReaction === "love" ? "❤️" : post.myReaction === "haha" ? "😆" : post.myReaction === "wow" ? "😮" : post.myReaction === "sad" ? "😢" : post.myReaction === "angry" ? "😡" : <ThumbsUpIcon className={cn("size-4", post.myReaction && "fill-current")} />}</span>
                          <span className="capitalize">{post.myReaction ?? "Like"}</span>
                        </button>
                        {reactionPickerFor === key ? (
                          <div className="absolute bottom-full left-0 z-10 pb-2">
                            <div className="flex gap-1 rounded-full border bg-popover px-2 py-1 shadow-md">
                              {[
                                { id: "like", label: "👍" },
                                { id: "love", label: "❤️" },
                                { id: "haha", label: "😆" },
                                { id: "wow", label: "😮" },
                                { id: "sad", label: "😢" },
                                { id: "angry", label: "😡" },
                              ].map((r) => (
                                <button
                                  key={r.id}
                                  type="button"
                                  className="rounded-full px-1.5 py-1 text-lg hover:bg-muted"
                                  title={r.id}
                                  onClick={() => void onToggleReaction(post.entityType, post.entityId, r.id)}
                                >
                                  {r.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => setOpenComments((c) => ({ ...c, [key]: !c[key] }))}
                        className="inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted"
                      >
                        <MessageCircleIcon className="size-4" />
                        Comment
                      </button>
                    </div>
                  </div>

                  {openComments[key] ? (
                    <div className="border-t bg-muted/10 px-4 py-3">
                      {postComments.length > 0 ? (
                        <div className="space-y-3">
                          {postComments.map((c) => (
                            <div key={c.id} className="flex items-start gap-2.5">
                              <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-foreground/70">
                                {initials(c.authorName)}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="rounded-2xl bg-muted/60 px-3 py-2">
                                  <div className="flex flex-wrap items-center gap-x-2">
                                    <span className="text-xs font-medium">{c.authorName}</span>
                                    <span className="text-[11px] text-muted-foreground">{timeAgo(c.createdAt)}</span>
                                  </div>
                                  <p className="mt-0.5 whitespace-pre-wrap text-xs text-foreground/90">{c.body.split(/(@[^\s@]+)/g).map((part, i) => part.startsWith("@") ? <span key={i} className="font-medium text-primary">{part}</span> : <span key={i}>{part}</span>)}</p>
                                </div>
                                {c.canDelete ? (
                                  <button type="button" className="mt-1 px-2 text-[11px] text-muted-foreground hover:text-destructive" onClick={() => void onDeleteComment(c.id)}>
                                    Delete
                                  </button>
                                ) : null}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : null}

                      {canComment ? (
                        <div className={cn("flex items-start gap-2", postComments.length > 0 ? "mt-3" : "")}>
                          <div className="mt-1 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-semibold text-primary">
                            {initials(currentUserName)}
                          </div>
                          <div className="relative min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <div className="relative min-w-0 flex-1 rounded-full bg-background">
                                <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-pre rounded-full border border-transparent px-3 text-xs">
                                  <span className="min-w-0 truncate">
                                    {(draftValue || "").split(/(@[^\s@]+)/g).map((part, i) =>
                                      part.startsWith("@") ? <span key={i} className="font-medium text-primary">{part}</span> : <span key={i} className="text-foreground">{part}</span>
                                    )}
                                  </span>
                                </div>
                                <input
                                  type="text"
                                  value={draftValue}
                                  onChange={(e) => void handleCommentChange(key, e.target.value)}
                                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void submitComment(post.entityType, post.entityId) } }}
                                  placeholder="Write a comment... Use @ to mention"
                                  className="relative h-9 w-full min-w-0 rounded-full border border-input bg-transparent px-3 text-xs text-transparent caret-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50"
                                />
                              </div>
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="ghost"
                                disabled={commentingKey === key || !draftValue.trim()}
                                onClick={() => void submitComment(post.entityType, post.entityId)}
                                aria-label="Send comment"
                              >
                                <SendIcon className="size-4" />
                              </Button>
                            </div>
                            {mentionForKey === key && mentionSuggestions.length > 0 ? (
                              <div className="absolute bottom-full left-0 z-20 mb-1 w-full max-w-sm rounded-md border bg-popover p-1 shadow-md">
                                {mentionSuggestions.map((u) => (
                                  <button
                                    key={u.id}
                                    type="button"
                                    className="block w-full rounded-sm px-2 py-1.5 text-left text-xs hover:bg-muted"
                                    onMouseDown={(e) => { e.preventDefault(); pickMention(key, u) }}
                                  >
                                    {u.name}
                                  </button>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </article>
              )
            })}
          </div>
        )}
      </div>

      <Dialog open={!!reactorsOpen} onOpenChange={(open) => { if (!open) setReactorsOpen(null) }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reactions</DialogTitle>
          </DialogHeader>

          {(() => {
            const counts: Record<string, number> = {}
            for (const r of reactors) counts[r.reaction] = (counts[r.reaction] ?? 0) + 1
            const filtered = reactorFilter === "all" ? reactors : reactors.filter((r) => r.reaction === reactorFilter)
            return (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1 border-b pb-2">
                  <button type="button" onClick={() => setReactorFilter("all")} className={cn("rounded-md px-2.5 py-1.5 text-xs font-medium", reactorFilter === "all" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted")}>
                    All {reactors.length > 0 ? reactors.length : ""}
                  </button>
                  {REACTIONS.map((r) => {
                    const c = counts[r.id] ?? 0
                    if (c === 0 && reactorFilter !== r.id) return null
                    return (
                      <button key={r.id} type="button" onClick={() => setReactorFilter(r.id)} className={cn("rounded-md px-2.5 py-1.5 text-xs font-medium", reactorFilter === r.id ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted")}>
                        <span className="mr-1">{r.emoji}</span>{c}
                      </button>
                    )
                  })}
                </div>

                <div className="max-h-[50vh] space-y-2 overflow-y-auto pr-1">
                  {reactorsLoading ? (
                    <p className="py-6 text-center text-sm text-muted-foreground">Loading reactions...</p>
                  ) : filtered.length === 0 ? (
                    <p className="py-6 text-center text-sm text-muted-foreground">No reactions yet.</p>
                  ) : filtered.map((r) => (
                    <div key={`${r.userId}-${r.reaction}`} className="flex items-center gap-3 rounded-md px-1 py-1.5">
                      <div className="relative">
                        {r.avatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={r.avatarUrl} alt={r.name} className="size-9 rounded-full object-cover" />
                        ) : (
                          <div className="flex size-9 items-center justify-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary">{initials(r.name)}</div>
                        )}
                        <span className="absolute -right-1 -bottom-1 text-sm leading-none">{reactionEmoji(r.reaction)}</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{r.name}</p>
                        {r.subtitle ? <p className="truncate text-xs text-muted-foreground">{r.subtitle}</p> : null}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )
          })()}
        </DialogContent>
      </Dialog>
    </div>
  )
}
