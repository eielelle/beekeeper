"use server"

import { revalidatePath } from "next/cache"
import { requireSession } from "@/lib/auth"

export type FeedPost = {
  id: string
  kind: "announcement" | "activity"
  authorId: string | null
  authorName: string
  authorTitle: string
  body: string
  title: string | null
  createdAt: string
  entityType: string
  entityId: string
  isPinned: boolean
  attachments: string[]
  reactionCount: number
  myReaction: string | null
  reactionBreakdown: Record<string, number>
  canDelete: boolean
}

export type FeedComment = {
  id: string
  entityType: string
  entityId: string
  authorId: string
  authorName: string
  body: string
  createdAt: string
  canDelete: boolean
}

function nameFromUser(u: any) {
  return String(u?.full_name ?? u?.email ?? "User")
}

export async function loadActivityFeed(filter: "all" | "mine" | "comments" | "mentions") {
  const session = await requireSession()
  if (!session.can("activity", "view") && !session.can("announcements", "view")) {
    return { error: "No access." as const }
  }
  const db = session.supabase as any
  const orgId = session.profile.org_id
  const userId = session.user.id

  // Load announcements (user posts)
  let annQ = db.from("announcements")
    .select("id,title,body,created_by,created_at,is_pinned,publish_at,attachments")
    .eq("org_id", orgId)
    .order("is_pinned", { ascending: false })
    .order("publish_at", { ascending: false })
    .limit(30)
  if (filter === "mine") annQ = annQ.eq("created_by", userId)
  const { data: anns, error: annErr } = await annQ
  if (annErr) return { error: annErr.message as string }

  // Load activity feed events
  let actQ = db.from("activity_feed")
    .select("id,actor_id,verb,entity_type,entity_id,summary,created_at")
    .eq("org_id", orgId)
    .order("created_at", { ascending: false })
    .limit(filter === "all" ? 20 : 30)
  if (filter === "mine") actQ = actQ.eq("actor_id", userId)
  const { data: acts, error: actErr } = filter === "comments" || filter === "mentions"
    ? { data: [], error: null }
    : await actQ
  if (actErr) return { error: actErr.message as string }

  const annRows = (anns ?? []) as any[]
  const actRows = (acts ?? []) as any[]

  // Resolve author names
  const userIds = Array.from(new Set([
    ...annRows.map((a) => a.created_by).filter(Boolean),
    ...actRows.map((a) => a.actor_id).filter(Boolean),
  ]))
  let usersMap = new Map<string, any>()
  if (userIds.length) {
    const { data: users } = await db.from("users").select("id,full_name,email,avatar_url").in("id", userIds)
    usersMap = new Map(((users ?? []) as any[]).map((u) => [String(u.id), u]))
  }

  // Resolve employee titles/departments
  let empMap = new Map<string, any>()
  if (userIds.length) {
    const { data: emps } = await db.from("employees").select("user_id,position_id,department_id").in("user_id", userIds)
    const empRows = (emps ?? []) as any[]
    const posIds = Array.from(new Set(empRows.map((e) => e.position_id).filter(Boolean)))
    const deptIds = Array.from(new Set(empRows.map((e) => e.department_id).filter(Boolean)))
    const [posRes, deptRes] = await Promise.all([
      posIds.length ? db.from("positions").select("id,title").in("id", posIds) : Promise.resolve({ data: [] }),
      deptIds.length ? db.from("departments").select("id,name").in("id", deptIds) : Promise.resolve({ data: [] }),
    ])
    const posMap = new Map(((posRes.data ?? []) as any[]).map((p) => [String(p.id), String(p.title ?? "")]))
    const deptMap = new Map(((deptRes.data ?? []) as any[]).map((d) => [String(d.id), String(d.name ?? "")]))
    empMap = new Map(empRows.map((e) => [String(e.user_id), {
      title: e.position_id ? posMap.get(String(e.position_id)) ?? "" : "",
      department: e.department_id ? deptMap.get(String(e.department_id)) ?? "" : "",
    }]))
  }

  const posts: FeedPost[] = [
    ...annRows.map((a) => {
      const u = a.created_by ? usersMap.get(String(a.created_by)) : null
      const emp = a.created_by ? empMap.get(String(a.created_by)) : null
      const subtitle = [emp?.title, emp?.department].filter(Boolean).join(" · ")
      const atts = Array.isArray(a.attachments) ? a.attachments.map((x: any) => String(x)) : []
      return {
        id: String(a.id),
        kind: "announcement" as const,
        authorId: a.created_by ? String(a.created_by) : null,
        authorName: nameFromUser(u),
        authorTitle: subtitle,
        body: String(a.body ?? ""),
        title: a.title ? String(a.title) : null,
        createdAt: String(a.publish_at ?? a.created_at ?? ""),
        entityType: "announcements",
        entityId: String(a.id),
        isPinned: Boolean(a.is_pinned),
        attachments: atts,
        reactionCount: 0,
        myReaction: null,
        reactionBreakdown: {},
        canDelete: Boolean(a.created_by && String(a.created_by) === userId) || session.can("announcements", "delete"),
      }
    }),
    ...actRows.map((a) => {
      const u = a.actor_id ? usersMap.get(String(a.actor_id)) : null
      const emp = a.actor_id ? empMap.get(String(a.actor_id)) : null
      const subtitle = [emp?.title, emp?.department].filter(Boolean).join(" · ")
      return {
        id: String(a.id),
        kind: "activity" as const,
        authorId: a.actor_id ? String(a.actor_id) : null,
        authorName: nameFromUser(u) || "System",
        authorTitle: subtitle || "System activity",
        body: String(a.summary ?? ""),
        title: null,
        createdAt: String(a.created_at ?? ""),
        entityType: "activity_feed",
        entityId: String(a.id),
        isPinned: false,
        attachments: [],
        reactionCount: 0,
        myReaction: null,
        reactionBreakdown: {},
        canDelete: false,
      }
    }),
  ].sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1
    return (b.createdAt || "").localeCompare(a.createdAt || "")
  })

  // Load comments for visible posts
  const entityIds = posts.map((p) => p.entityId)
  let comments: FeedComment[] = []
  if (entityIds.length && filter !== "mentions") {
    const { data: cRows } = await db.from("comments")
      .select("id,entity_type,entity_id,author_id,body,created_at,mentions")
      .eq("org_id", orgId)
      .in("entity_id", entityIds)
      .order("created_at", { ascending: true })
      .limit(500)
    const cList = (cRows ?? []) as any[]
    const commentAuthorIds = Array.from(new Set(cList.map((c) => c.author_id).filter(Boolean)))
    const missing = commentAuthorIds.filter((id) => !usersMap.has(String(id)))
    if (missing.length) {
      const { data: moreUsers } = await db.from("users").select("id,full_name,email").in("id", missing)
      for (const u of (moreUsers ?? []) as any[]) usersMap.set(String(u.id), u)
    }
    comments = cList.map((c) => ({
      id: String(c.id),
      entityType: String(c.entity_type),
      entityId: String(c.entity_id),
      authorId: String(c.author_id),
      authorName: nameFromUser(usersMap.get(String(c.author_id))),
      body: String(c.body ?? ""),
      createdAt: String(c.created_at ?? ""),
      canDelete: String(c.author_id) === userId || session.can("activity", "delete"),
    }))
  }

  // Mentions tab: comments where current user is mentioned
  let mentionComments: FeedComment[] = []
  if (filter === "mentions") {
    const { data: mRows } = await db.from("comments")
      .select("id,entity_type,entity_id,author_id,body,created_at,mentions")
      .eq("org_id", orgId)
      .contains("mentions", [userId])
      .order("created_at", { ascending: false })
      .limit(100)
    const mList = (mRows ?? []) as any[]
    const ids = Array.from(new Set(mList.map((c) => c.author_id).filter(Boolean)))
    const missing = ids.filter((id) => !usersMap.has(String(id)))
    if (missing.length) {
      const { data: moreUsers } = await db.from("users").select("id,full_name,email").in("id", missing)
      for (const u of (moreUsers ?? []) as any[]) usersMap.set(String(u.id), u)
    }
    mentionComments = mList.map((c) => ({
      id: String(c.id),
      entityType: String(c.entity_type),
      entityId: String(c.entity_id),
      authorId: String(c.author_id),
      authorName: nameFromUser(usersMap.get(String(c.author_id))),
      body: String(c.body ?? ""),
      createdAt: String(c.created_at ?? ""),
      canDelete: String(c.author_id) === userId,
    }))
  }

  // Reactions for visible posts
  const reactionCounts = new Map<string, number>()
  const myReaction = new Map<string, string>()
  const breakdown = new Map<string, Record<string, number>>()
  if (entityIds.length && filter !== "comments" && filter !== "mentions") {
    const { data: rRows } = await db.from("reactions")
      .select("entity_type,entity_id,user_id,reaction")
      .eq("org_id", orgId)
      .in("entity_id", entityIds)
    for (const r of (rRows ?? []) as any[]) {
      const key = `${String(r.entity_type)}:${String(r.entity_id)}`
      const reaction = String(r.reaction ?? "like")
      reactionCounts.set(key, (reactionCounts.get(key) ?? 0) + 1)
      const b = breakdown.get(key) ?? {}
      b[reaction] = (b[reaction] ?? 0) + 1
      breakdown.set(key, b)
      if (String(r.user_id) === userId) myReaction.set(key, reaction)
    }
  }

  const postsWithReactions = posts.map((p) => {
    const key = `${p.entityType}:${p.entityId}`
    return { ...p, reactionCount: reactionCounts.get(key) ?? 0, myReaction: myReaction.get(key) ?? null, reactionBreakdown: breakdown.get(key) ?? {} }
  })

  // Comments-only tab: show recent comments across feed
  let recentComments: FeedComment[] = []
  if (filter === "comments") {
    const { data: cRows } = await db.from("comments")
      .select("id,entity_type,entity_id,author_id,body,created_at")
      .eq("org_id", orgId)
      .order("created_at", { ascending: false })
      .limit(100)
    const cList = (cRows ?? []) as any[]
    const ids = Array.from(new Set(cList.map((c) => c.author_id).filter(Boolean)))
    const missing = ids.filter((id) => !usersMap.has(String(id)))
    if (missing.length) {
      const { data: moreUsers } = await db.from("users").select("id,full_name,email").in("id", missing)
      for (const u of (moreUsers ?? []) as any[]) usersMap.set(String(u.id), u)
    }
    recentComments = cList.map((c) => ({
      id: String(c.id),
      entityType: String(c.entity_type),
      entityId: String(c.entity_id),
      authorId: String(c.author_id),
      authorName: nameFromUser(usersMap.get(String(c.author_id))),
      body: String(c.body ?? ""),
      createdAt: String(c.created_at ?? ""),
      canDelete: String(c.author_id) === userId || session.can("activity", "delete"),
    }))
  }

  return {
    posts: postsWithReactions,
    comments: filter === "mentions" ? mentionComments : filter === "comments" ? recentComments : comments,
    currentUserId: userId,
    currentUserName: session.profile.full_name || session.user.email || "You",
  }
}

export async function createActivityPost(body: string, attachments: string[] = []) {
  const session = await requireSession()
  if (!session.can("announcements", "create") && !session.can("activity", "create")) {
    return { ok: false, error: "You don't have permission to post." }
  }
  const text = body.trim()
  const cleanAttachments = (attachments ?? []).filter((a) => typeof a === "string" && a.trim())
  if (!text && cleanAttachments.length === 0) return { ok: false, error: "Post content or an attachment is required." }

  const db = session.supabase as any
  const { error } = await db.from("announcements").insert({
    org_id: session.profile.org_id,
    title: (text || "Attachment").slice(0, 80) + (text.length > 80 ? "â¦" : ""),
    body: text || "Shared an attachment.",
    created_by: session.user.id,
    publish_at: new Date().toISOString(),
    is_pinned: false,
    requires_ack: false,
    attachments: cleanAttachments,
    audience: {},
  })
  if (error) return { ok: false, error: error.message }
  revalidatePath("/activity")
  return { ok: true }
}

export async function searchMentionUsers(query: string) {
  const session = await requireSession()
  if (!session.can("activity", "view") && !session.can("announcements", "view")) return { users: [] as Array<{ id: string; name: string }> }
  const db = session.supabase as any
  const q = query.trim()
  let req = db.from("users").select("id,full_name,email").eq("org_id", session.profile.org_id).limit(8)
  if (q) req = req.or(`full_name.ilike.%${q}%,email.ilike.%${q}%`)
  const { data } = await req
  return {
    users: ((data ?? []) as any[]).map((u) => ({ id: String(u.id), name: String(u.full_name ?? u.email ?? "User") })),
  }
}

export async function addActivityComment(entityType: string, entityId: string, body: string, mentions: string[] = []) {
  const session = await requireSession()
  if (!session.can("activity", "create") && !session.can("activity", "update") && !session.can("announcements", "create")) {
    return { ok: false, error: "You don't have permission to comment." }
  }
  const text = body.trim()
  if (!text) return { ok: false, error: "Comment is required." }
  const db = session.supabase as any
  const mentionIds = Array.from(new Set((mentions ?? []).filter((m) => typeof m === "string" && m)))
  const { error } = await db.from("comments").insert({
    org_id: session.profile.org_id,
    entity_type: entityType,
    entity_id: entityId,
    author_id: session.user.id,
    body: text,
    mentions: mentionIds,
  })
  if (error) return { ok: false, error: error.message }
  revalidatePath("/activity")
  return { ok: true }
}

export async function deleteActivityComment(commentId: string) {
  const session = await requireSession()
  const db = session.supabase as any
  // Only author or admin-ish activity delete; RLS should also enforce.
  const { data: row } = await db.from("comments").select("id,author_id").eq("id", commentId).maybeSingle()
  if (!row) return { ok: false, error: "Comment not found." }
  const isOwner = String(row.author_id) === session.user.id
  if (!isOwner && !session.can("activity", "delete")) return { ok: false, error: "No permission." }
  const { error } = await db.from("comments").delete().eq("id", commentId)
  if (error) return { ok: false, error: error.message }
  revalidatePath("/activity")
  return { ok: true }
}

export async function deleteActivityPost(postId: string) {
  const session = await requireSession()
  const db = session.supabase as any
  const { data: row } = await db.from("announcements").select("id,created_by").eq("id", postId).maybeSingle()
  if (!row) return { ok: false, error: "Post not found." }
  const isOwner = String(row.created_by) === session.user.id
  if (!isOwner && !session.can("announcements", "delete")) return { ok: false, error: "No permission." }
  const { error } = await db.from("announcements").delete().eq("id", postId)
  if (error) return { ok: false, error: error.message }
  revalidatePath("/activity")
  return { ok: true }
}

export async function toggleActivityReaction(entityType: string, entityId: string, reaction: string = "like") {
  const session = await requireSession()
  if (!session.can("activity", "view") && !session.can("announcements", "view")) {
    return { ok: false, error: "No access." }
  }
  const allowed = ["like", "love", "haha", "wow", "sad", "angry"]
  const nextReaction = allowed.includes(reaction) ? reaction : "like"

  const db = session.supabase as any
  const orgId = session.profile.org_id
  const userId = session.user.id

  const { data: existing } = await db.from("reactions")
    .select("id,reaction")
    .eq("org_id", orgId)
    .eq("entity_type", entityType)
    .eq("entity_id", String(entityId))
    .eq("user_id", userId)
    .maybeSingle()

  if (existing?.id) {
    if (String(existing.reaction) === nextReaction) {
      const { error } = await db.from("reactions").delete().eq("id", existing.id)
      if (error) return { ok: false, error: error.message }
    } else {
      const { error } = await db.from("reactions").update({ reaction: nextReaction }).eq("id", existing.id)
      if (error) return { ok: false, error: error.message }
    }
  } else {
    const { error } = await db.from("reactions").insert({
      org_id: orgId,
      entity_type: entityType,
      entity_id: String(entityId),
      user_id: userId,
      reaction: nextReaction,
    })
    if (error) return { ok: false, error: error.message }
  }

  revalidatePath("/activity")
  return { ok: true }
}

export type PostReactor = {
  userId: string
  name: string
  subtitle: string
  avatarUrl: string | null
  reaction: string
  createdAt: string
}

export async function loadPostReactions(entityType: string, entityId: string) {
  const session = await requireSession()
  if (!session.can("activity", "view") && !session.can("announcements", "view")) {
    return { error: "No access." as const }
  }
  const db = session.supabase as any
  const orgId = session.profile.org_id

  const { data: rows, error } = await db.from("reactions")
    .select("user_id,reaction,created_at")
    .eq("org_id", orgId)
    .eq("entity_type", entityType)
    .eq("entity_id", String(entityId))
    .order("created_at", { ascending: false })
    .limit(500)
  if (error) return { error: error.message as string }

  const list = (rows ?? []) as any[]
  const userIds = Array.from(new Set(list.map((r) => r.user_id).filter(Boolean)))
  let usersMap = new Map<string, any>()
  let empMap = new Map<string, any>()
  if (userIds.length) {
    const [{ data: users }, { data: emps }] = await Promise.all([
      db.from("users").select("id,full_name,email,avatar_url").in("id", userIds),
      db.from("employees").select("user_id,position_id,department_id").in("user_id", userIds),
    ])
    usersMap = new Map(((users ?? []) as any[]).map((u) => [String(u.id), u]))
    const empRows = (emps ?? []) as any[]
    const posIds = Array.from(new Set(empRows.map((e) => e.position_id).filter(Boolean)))
    const deptIds = Array.from(new Set(empRows.map((e) => e.department_id).filter(Boolean)))
    const [posRes, deptRes] = await Promise.all([
      posIds.length ? db.from("positions").select("id,title").in("id", posIds) : Promise.resolve({ data: [] }),
      deptIds.length ? db.from("departments").select("id,name").in("id", deptIds) : Promise.resolve({ data: [] }),
    ])
    const posMap = new Map(((posRes.data ?? []) as any[]).map((p) => [String(p.id), String(p.title ?? "")]))
    const deptMap = new Map(((deptRes.data ?? []) as any[]).map((d) => [String(d.id), String(d.name ?? "")]))
    empMap = new Map(empRows.map((e) => [String(e.user_id), {
      title: e.position_id ? posMap.get(String(e.position_id)) ?? "" : "",
      department: e.department_id ? deptMap.get(String(e.department_id)) ?? "" : "",
    }]))
  }

  const reactors: PostReactor[] = list.map((r) => {
    const u = usersMap.get(String(r.user_id))
    const emp = empMap.get(String(r.user_id))
    const subtitle = [emp?.title, emp?.department].filter(Boolean).join(" \u00B7 ")
    return {
      userId: String(r.user_id),
      name: nameFromUser(u),
      subtitle,
      avatarUrl: u?.avatar_url ? String(u.avatar_url) : null,
      reaction: String(r.reaction ?? "like"),
      createdAt: String(r.created_at ?? ""),
    }
  })

  return { reactors }
}
