import { NextResponse, type NextRequest } from "next/server"

import { getSession } from "@/lib/auth"

export const dynamic = "force-dynamic"

const BUCKET = "attachments"

/** Stored attendance photos are legacy public-object URLs, but the bucket is
 *  private. Turn either form back into the bucket + object path so we can sign
 *  it with the caller's session. */
function parseStoredPhoto(value: string): { bucket: string; path: string } | null {
  const raw = value.trim()
  if (!raw) return null

  let pathname = raw
  if (/^https?:\/\//i.test(raw)) {
    try {
      pathname = new URL(raw).pathname
    } catch {
      return null
    }
  }

  try {
    const match = pathname.match(
      /\/storage\/v1\/(?:object|render\/image)\/(?:public|authenticated|sign)\/([^/]+)\/(.+)$/,
    )
    if (match) {
      return {
        bucket: decodeURIComponent(match[1]!),
        path: decodeURIComponent(match[2]!),
      }
    }
    const plain = pathname.replace(/^\/+/, "")
    const split = plain.indexOf("/")
    if (split > 0) {
      return {
        bucket: decodeURIComponent(plain.slice(0, split)),
        path: decodeURIComponent(plain.slice(split + 1)),
      }
    }
  } catch {
    return null
  }
  return null
}

export async function GET(request: NextRequest) {
  const session = await getSession()
  if (!session?.profile.org_id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const stored = request.nextUrl.searchParams.get("path") ?? ""
  const size = request.nextUrl.searchParams.get("size") === "full" ? "full" : "thumb"
  const photo = parseStoredPhoto(stored)
  if (!photo || photo.bucket !== BUCKET) {
    return NextResponse.json({ error: "Invalid photo path" }, { status: 400 })
  }

  const orgId = session.profile.org_id
  if (photo.path !== orgId && !photo.path.startsWith(`${orgId}/`)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { data, error } = await session.supabase.storage
    .from(BUCKET)
    .createSignedUrl(
      photo.path,
      3600,
      size === "thumb" ? { transform: { width: 48, quality: 60 } } : undefined,
    )

  if (error || !data?.signedUrl) {
    return NextResponse.json(
      { error: error?.message ?? "Could not sign the photo" },
      { status: 502 },
    )
  }

  return NextResponse.redirect(data.signedUrl, 302)
}
