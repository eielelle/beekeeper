import type { Row } from "@/lib/api/v1/types"
import { ApiError } from "@/lib/api/v1/types"

export function ok(body: unknown, status = 200) {
  return { status, body }
}

export function fail(error: unknown, requestId: string) {
  if (error instanceof ApiError) {
    return {
      status: error.status,
      body: {
        error: {
          code: error.code,
          message: error.message,
          request_id: requestId,
          ...(error.details ? { details: error.details } : {}),
        },
      },
    }
  }

  // Database errors carry a code/message; surface them without leaking SQL.
  const dbError = error as { code?: string; message?: string } | null
  const code = dbError?.code
  const message = dbError?.message ?? "Unexpected server error"
  const knownConstraint = code && /^(23|42)/.test(code)

  return {
    status: knownConstraint ? 422 : 500,
    body: {
      error: {
        code: knownConstraint ? "validation_failed" : "internal_error",
        message: knownConstraint ? message : "Unexpected server error",
        request_id: requestId,
      },
    },
  }
}

export function listEnvelope(items: unknown[], nextCursor: string | null, serverTime: string) {
  return { items, next_cursor: nextCursor, server_time: serverTime }
}

export function newRequestId() {
  return `req_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`
}

/** Conventional error constructors used throughout the API. */
export const errors = {
  unauthorized: (message = "Missing or invalid bearer token") =>
    new ApiError(401, "unauthorized", message),
  forbidden: (message = "Forbidden") => new ApiError(403, "forbidden", message),
  notFound: (message = "Not found") => new ApiError(404, "not_found", message),
  methodNotAllowed: (message = "Method not allowed") =>
    new ApiError(405, "method_not_allowed", message),
  conflict: (message = "Conflict") => new ApiError(409, "conflict", message),
  validation: (message: string, details?: Row) =>
    new ApiError(422, "validation_failed", message, details),
}
