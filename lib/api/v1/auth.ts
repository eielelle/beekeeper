import { createClient } from "@supabase/supabase-js"

import { newRequestId } from "@/lib/api/v1/response"
import type { ApiContext, Permission, Row } from "@/lib/api/v1/types"
import { ApiError } from "@/lib/api/v1/types"

function env(name: string) {
  const value = process.env[name]
  if (!value) throw new ApiError(500, "server_misconfigured", `${name} is not configured`)
  return value
}

function logQueryError(label: string, error: unknown) {
  if (error) console.error(`[api/v1/auth] ${label}`, error)
}

export function serviceClient() {
  return createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

/** Verify the bearer token with Supabase Auth, then resolve the application
 *  profile, tenant and permissions with the service role. org_id is never
 *  accepted from the client. */
export async function authenticate(request: Request): Promise<ApiContext> {
  const header = request.headers.get("authorization") ?? ""
  const match = header.match(/^Bearer\s+(.+)$/i)
  if (!match) throw new ApiError(401, "unauthorized", "Authorization: Bearer <token> is required")

  const url = env("NEXT_PUBLIC_SUPABASE_URL")
  const anonKey = env("NEXT_PUBLIC_SUPABASE_ANON_KEY")
  const authClient = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data, error } = await authClient.auth.getUser(match[1]!.trim())
  if (error || !data.user) {
    throw new ApiError(401, "unauthorized", "Invalid or expired access token")
  }

  const db = serviceClient()
  const userId = data.user.id

  const [profileResult, employeeResult] = await Promise.all([
    db.from("users").select("*").eq("id", userId).maybeSingle(),
    db.from("employees").select("*").eq("user_id", userId).maybeSingle(),
  ])

  logQueryError("employee profile", employeeResult.error)

  const profile = profileResult.data as Row | null
  if (profileResult.error) throw new ApiError(500, "database_error", profileResult.error.message)
  if (!profile) {
    throw new ApiError(403, "forbidden", "No application profile exists for this user")
  }

  const orgId = profile.org_id as string | null
  if (!orgId) {
    throw new ApiError(403, "forbidden", "User is not assigned to an organization")
  }

  const orgResult = await db.from("organizations").select("*").eq("id", orgId).maybeSingle()
  logQueryError("organization", orgResult.error)

  const { roles, permissions } = await resolvePermissions(db, userId)

  return {
    db,
    user: {
      id: userId,
      email: data.user.email ?? profile.email ?? null,
      user_metadata: (data.user.user_metadata ?? {}) as Row,
    },
    profile,
    employee: (employeeResult.data as Row | null) ?? null,
    org: (orgResult.data as Row | null) ?? null,
    orgId,
    roles,
    permissions,
    requestId: newRequestId(),
    device: {
      id: request.headers.get("x-device-id"),
      version: request.headers.get("x-app-version"),
      platform: request.headers.get("x-platform"),
    },
  }
}

async function resolvePermissions(db: ReturnType<typeof serviceClient>, userId: string) {
  const roleRowsResult = await db
    .from("user_roles")
    .select("role_id")
    .eq("user_id", userId)

  logQueryError("user_roles", roleRowsResult.error)
  const roleIds = (roleRowsResult.data ?? []).map((row: Row) => row.role_id as string)
  if (roleIds.length === 0) return { roles: [] as string[], permissions: [] as Permission[] }

  const [rolesResult, linksResult, permissionsResult] = await Promise.all([
    db.from("roles").select("id,name").in("id", roleIds),
    db.from("role_permissions").select("role_id,permission_id,data_scope").in("role_id", roleIds),
    db.from("permissions").select("id,module,action"),
  ])
  logQueryError("roles", rolesResult.error)
  logQueryError("role_permissions", linksResult.error)
  logQueryError("permissions", permissionsResult.error)

  const roleNames = new Map((rolesResult.data ?? []).map((row: Row) => [row.id as string, row.name as string]))
  const permissionDefs = new Map(
    (permissionsResult.data ?? []).map((row: Row) => [
      row.id as string,
      { module: row.module as string, action: row.action as string },
    ]),
  )

  const permissions: Permission[] = []
  for (const link of (linksResult.data ?? []) as Row[]) {
    const def = permissionDefs.get(link.permission_id)
    if (def) permissions.push({ ...def, data_scope: link.data_scope ?? "own" })
  }

  // Super admins implicitly hold every permission with org scope.
  const profileResult = await db.from("users").select("is_super_admin").eq("id", userId).maybeSingle()
  logQueryError("super admin flag", profileResult.error)
  if ((profileResult.data as Row | null)?.is_super_admin) {
    for (const def of permissionDefs.values()) {
      if (!permissions.some((permission) => permission.module === def.module && permission.action === def.action)) {
        permissions.push({ ...def, data_scope: "org" })
      }
    }
  }

  return {
    roles: roleIds.map((id) => roleNames.get(id)).filter((name): name is string => Boolean(name)),
    permissions,
  }
}
