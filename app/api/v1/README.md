# Mobile API v1

All routes are served by the catch-all handler in `[...path]/route.ts`, which
dispatches through `lib/api/v1/router.ts`. Every request requires
`Authorization: Bearer <supabase_access_token>`; the server resolves the
`auth.users` identity to `public.users` and scopes every query to that user's
`org_id` using the service role key (never sent to clients).

Implemented routes:

- `GET /me`, `GET /sync/bootstrap`, `POST /sync/push`, `GET /dashboard`
- `GET|POST /{resource}`, `GET|PATCH|DELETE /{resource}/{id}` for every
  resource in the API contract (see `lib/api/v1/resources.ts`)
- Action endpoints for attendance, visits, leads, opportunities, orders,
  expense reports, approvals, notifications and `POST /uploads/presign`

Notes:

- `/sync/push` reuses the internal dispatcher, so bulk mutations behave
  identically to individual REST calls.
- Soft deletes use `deleted_at`; `updated_since` paging uses `updated_at`.
  The required columns are added by
  `supabase/migrations/20261130000000_mobile_api_sync.sql` — apply the
  migrations with `npm run db:push` before using the API.
- `/api/v1` is excluded from the browser-session proxy in `proxy.ts` because
  mobile clients authenticate with bearer tokens, not cookies.
