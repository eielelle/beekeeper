import { NextResponse, type NextRequest } from "next/server"

import { authenticate } from "@/lib/api/v1/auth"
import { fail, newRequestId } from "@/lib/api/v1/response"
import { dispatch } from "@/lib/api/v1/router"
import type { Row } from "@/lib/api/v1/types"
import { ApiError } from "@/lib/api/v1/types"

export const dynamic = "force-dynamic"

type Context = { params: Promise<{ path: string[] }> }

async function parseBody(request: NextRequest): Promise<Row> {
  if (!["POST", "PATCH", "PUT"].includes(request.method)) return {}
  const text = await request.text()
  if (!text.trim()) return {}
  try {
    const parsed = JSON.parse(text)
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new ApiError(422, "validation_failed", "Request body must be a JSON object")
    }
    return parsed as Row
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(422, "validation_failed", "Malformed JSON body")
  }
}

async function handle(request: NextRequest, context: Context) {
  const requestId = newRequestId()

  if (request.method === "OPTIONS") {
    return new NextResponse(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Device-Id, X-App-Version, X-Platform",
        "Access-Control-Max-Age": "86400",
        "X-Request-Id": requestId,
      },
    })
  }

  try {
    const { path } = await context.params
    const ctx = await authenticate(request)
    const body = await parseBody(request)
    const result = await dispatch(ctx, request.method, path, new URL(request.url), body)

    return NextResponse.json(result.body, {
      status: result.status,
      headers: { "Content-Type": "application/json; charset=utf-8", "X-Request-Id": ctx.requestId },
    })
  } catch (error) {
    const result = fail(error, requestId)
    // The response deliberately hides the underlying message, so surface the
    // full error (code, hint, details, stack) in the server console instead.
    console.error(
      `[api/v1] ${request.method} ${request.url} -> ${result.status} (${requestId})`,
      error,
    )
    return NextResponse.json(result.body, {
      status: result.status,
      headers: { "Content-Type": "application/json; charset=utf-8", "X-Request-Id": requestId },
    })
  }
}

export const GET = handle
export const POST = handle
export const PATCH = handle
export const DELETE = handle
export const PUT = handle
