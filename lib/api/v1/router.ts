import { runAction } from "@/lib/api/v1/actions"
import { isUuid } from "@/lib/api/v1/format"
import { errors, listEnvelope, ok } from "@/lib/api/v1/response"
import { configFor, createResource, deleteResource, getResource, listResource, updateResource } from "@/lib/api/v1/resources"
import { bootstrapPayload, dashboardPayload, mePayload, pushPayload, syncResourcesPayload } from "@/lib/api/v1/sync"
import type { ApiContext, ApiResult, Row } from "@/lib/api/v1/types"

/** Internal dispatcher. Both the HTTP route handler and /sync/push use it so
 *  bulk mutations take exactly the same path as individual REST calls. */
export async function dispatch(
  ctx: ApiContext,
  method: string,
  segments: string[],
  url: URL,
  body: Row,
): Promise<ApiResult> {
  const head = segments[0] ?? ""

  if (head === "me") {
    if (method !== "GET") throw errors.methodNotAllowed()
    return ok(mePayload(ctx))
  }

  if (head === "sync") {
    if (segments[1] === "bootstrap") {
      if (method !== "GET") throw errors.methodNotAllowed()
      return ok(await bootstrapPayload(ctx))
    }
    if (segments[1] === "push") {
      if (method !== "POST") throw errors.methodNotAllowed()
      return ok(await pushPayload(ctx, body))
    }
    if (segments[1] === "pull") {
      if (method !== "GET") throw errors.methodNotAllowed()
      return ok(await syncResourcesPayload(ctx, url))
    }
    throw errors.notFound("Unknown sync endpoint")
  }

  if (head === "dashboard") {
    if (method !== "GET") throw errors.methodNotAllowed()
    return ok(await dashboardPayload(ctx))
  }

  if (head === "uploads") {
    if (method !== "POST") throw errors.methodNotAllowed()
    return ok(await runAction(ctx, "uploads", segments.slice(1), body))
  }

  if (!configFor(head)) throw errors.notFound(`Unknown resource: ${head || "(root)"}`)

  if (segments.length === 1) {
    if (method === "GET") {
      const { items, nextCursor } = await listResource(ctx, head, url)
      return ok(listEnvelope(items, nextCursor, new Date().toISOString()))
    }
    if (method === "POST") return ok(await createResource(ctx, head, body), 201)
    throw errors.methodNotAllowed()
  }

  const [id, tail] = [segments[1]!, segments[2]]

  if (segments.length === 2 && method === "POST") {
    // Action without an entity id: /attendances/clock-in, /orders/quote, ...
    return ok(await runAction(ctx, head, [id], body))
  }

  if (segments.length === 3 && method === "POST") {
    return ok(await runAction(ctx, head, [id, tail!], body))
  }

  if (!isUuid(id) && (method === "GET" || method === "PATCH" || method === "DELETE")) {
    // Non-UUID single-segment POSTs are actions; other verbs need a UUID.
    throw errors.notFound(`Invalid id: ${id}`)
  }

  if (method === "GET") return ok(await getResource(ctx, head, id))
  if (method === "PATCH") return ok(await updateResource(ctx, head, id, body))
  if (method === "DELETE") return ok(await deleteResource(ctx, head, id))
  throw errors.methodNotAllowed()
}
