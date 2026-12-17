# Mobile API v1

Base path: `/api/v1`

All routes are handled by `app/api/v1/[...path]/route.ts` and dispatched through
`lib/api/v1/router.ts`. This document describes the HTTP contract used by the
mobile client.

---

## 1. Authentication

Every request requires a Supabase access token:

```http
Authorization: Bearer <supabase_access_token>
Content-Type: application/json
```

Optional device headers (recorded on the request context):

```http
X-Device-Id: <stable device id>
X-App-Version: <app version>
X-Platform: ios | android | web
```

The server verifies the token with Supabase Auth, resolves the user's
`public.users` profile, employee record, organization and permissions, and
scopes every query to that organization. **`org_id` is never accepted from the
client** — it is derived from the token.

`OPTIONS` requests are allowed for CORS and need no token.

---

## 2. Conventions

### Request body

- `POST` and `PATCH` accept a single JSON object. Arrays or malformed JSON
  return `422 validation_failed`.
- These keys are ignored if sent by the client:
  `org_id`, `created_at`, `updated_at`, `deleted_at`, `server_time`, `next_cursor`.
- UUID `id` sent on `POST` is used as an idempotency key for
  `visits`, `attendances`, `expenses` and `orders` (`client_uuid`).
- Timestamps are ISO-8601 strings. Dates are `YYYY-MM-DD`.
- Booleans accept `true`/`false` or `"true"`/`"false"`.

### Responses

- Single record: the serialized object.
- List: `{ "items": [...], "next_cursor": "...", "server_time": "..." }`
- Action: action-specific object or `{ "ok": true }`.
- Errors:

```json
{
  "error": {
    "code": "validation_failed",
    "message": "field is required",
    "request_id": "req_abc123",
    "details": { "field": ["required"] }
  }
}
```

Every response includes `X-Request-Id`.

Common codes: `401 unauthorized`, `403 forbidden`, `404 not_found`,
`405 method_not_allowed`, `409 conflict`, `422 validation_failed`,
`500 internal_error`.

### Delta sync

Lists accept `?limit=1..1000` (default `200`) and `?updated_since=<ISO timestamp>`.
Use `next_cursor` from the previous response as `updated_since` on the next call.
Delta pulls include soft-deleted rows (`deleted_at` set); the client hides them.
Deletes are always soft deletes.

---

## 3. Endpoint summary

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/me` | Current user, employee, org, roles and permissions |
| GET | `/sync/bootstrap` | Per-resource sync cursors and server time |
| GET | `/sync/pull` | Pull one or more resources |
| POST | `/sync/push` | Apply a batch of offline mutations |
| GET | `/dashboard` | Mobile dashboard payload |
| GET | `/{resource}` | List records |
| POST | `/{resource}` | Create a record |
| GET | `/{resource}/{id}` | Fetch one record |
| PATCH | `/{resource}/{id}` | Update a record |
| DELETE | `/{resource}/{id}` | Soft-delete a record |
| POST | `/{resource}/{action}` | Action without an entity id |
| POST | `/{resource}/{id}/{action}` | Action on one record |
| POST | `/uploads/presign` | Get a signed upload URL |

Action routes are all **POST**.

---

## 4. Special endpoints

### `GET /me`

No body.

Returns:

```json
{
  "user": { "id", "email", "full_name", "avatar_url", "phone" },
  "employee": { "id", "employee_no", "first_name", "last_name" } | null,
  "org": { "id", "name", "currency_code", "timezone" } | null,
  "roles": ["..."],
  "permissions": [{ "module", "action", "data_scope" }]
}
```

### `GET /sync/bootstrap`

No body.

Returns `{ "server_time": "...", "resources": [{ "resource": "leads", "cursor": "..." }] }`.
Use each cursor as `updated_since` in `/sync/pull`.

### `GET /sync/pull`

Query parameters:

- `resources` — comma-separated resource names. Defaults to all resources.
- `updated_since` — ISO timestamp cursor.
- `limit` — per-resource page size, default `200`, max `1000`.

Returns an array: `[{ "resource": "leads", "items": [...] }]`.

### `GET /dashboard`

No body. Returns KPIs, today's visits, today's attendance, notification and approval counts.

### `POST /sync/push`

Applies mutations using the same dispatcher as the REST endpoints.

```json
{
  "mutations": [
    {
      "id": "client-mutation-uuid",
      "entity_type": "leads",
      "operation": "create",
      "payload": { "first_name": "Juan", "last_name": "Cruz" }
    },
    {
      "id": "client-mutation-uuid-2",
      "entity_type": "visits",
      "operation": "action",
      "endpoint": "visits/<uuid>/check-in",
      "body": { "latitude": 14.6, "longitude": 120.98 }
    }
  ]
}
```

- `operation`: `create | update | delete | action`
- `entity_type`: resource name, optionally prefixed with `api/v1/`
- `update` / `delete` require `entity_id` or `payload.id`
- `action` requires `endpoint` (or `payload.endpoint` / `payload.action`).
  The action body is `payload.body`, `payload.data`, or the whole `payload`.
- Duplicate `id` values in the same batch are skipped.

Returns `{ "results": [{ "id", "status": "ok|error", "data" | "error" }] }`.
Individual failures do not abort the batch.

---

## 5. Generic resource endpoints

### `GET /{resource}`

Query: `limit`, `updated_since`.
Returns `{ items, next_cursor, server_time }`.

### `POST /{resource}`

Body: any of the accepted fields listed below. Returns `201` and the created record.

### `PATCH /{resource}/{id}`

Body: same accepted fields. `id`, `org_id` and `client_uuid` are ignored.

### `DELETE /{resource}/{id}`

No body. Returns `{ ok: true, id, deleted_at }`.

### Resources and accepted body fields

| Resource | Accepted fields |
| --- | --- |
| `accounts` | `account_no`, `name`, `legal_name`, `tax_id`, `owner_id`, `price_list_id`, `payment_term_days`, `credit_limit`, `status`, `account_type_id`, `source_id`, `parent_account_id`, `account_site`, `website`, `is_partner`, `rating`, `industry`, `number_of_employees`, `ownership`, `description` |
| `contacts` | `account_id`, `first_name`, `last_name`, `title`, `email`, `phone`, `is_primary`, `owner_id`, `phone2`, `date_of_birth`, `source_id`, `parent_contact_id`, `country`, `state`, `city`, `zip`, `description` |
| `leads` | `company`, `email`, `phone`, `owner_id`, `score`, `location`, `stage_id`, `first_name`, `last_name`, `title`, `industry`, `country`, `region`, `city`, `postal_code`, `remarks`, `source_id`, `annual_revenue` |
| `opportunities` | `account_id`, `opportunity_name`, `stage_id`, `amount`, `close_date`, `owner_id`, `lost_reason`, `email`, `quantity`, `source_id`, `description` |
| `opportunity-stages` | `name`, `sort_order`, `probability`, `is_won`, `is_lost` |
| `outlets` | `account_id`, `outlet_code`, `name`, `outlet_type_id`, `tier`, `address`, `territory_id`, `location`, `geofence_radius_m`, `visit_frequency`, `status`, `photos` |
| `products` | `sku`, `barcode`, `name`, `description`, `category_id`, `brand`, `product_type`, `base_uom_id`, `tax_rate_id`, `cost`, `is_batch_tracked`, `is_active`, `image_url`, `price`, `stock` |
| `uoms` | `code`, `name` |
| `tax-rates` | `name`, `rate`, `is_inclusive` |
| `price-list-items` | `price_list_id`, `product_id`, `uom_id`, `price`, `min_qty` |
| `stock-levels` | `warehouse_id`, `product_id`, `batch_id`, `on_hand`, `reserved`, `reorder_level` |
| `orders` | `order_no`, `account_id`, `outlet_id`, `opportunity_id`, `visit_id`, `salesperson_id`, `warehouse_id`, `order_date`, `delivery_date`, `status`, `subtotal`, `discount_total`, `tax_total`, `grand_total`, `currency_code`, `notes`, `lines` |
| `order-items` | `order_id`, `product_id`, `uom_id`, `quantity`, `unit_price`, `discount_amount`, `tax_amount`, `line_total`, `promo_id`, `is_free_item`, `fulfilled_qty` |
| `visits` | `employee_id`, `outlet_id`, `route_id`, `planned_date`, `status`, `check_in_at`, `check_out_at`, `check_in_loc`, `check_out_loc`, `distance_from_outlet_m`, `skip_reason`, `notes` |
| `attendances` | `employee_id`, `work_date`, `direction` (`in`/`out`), `occurred_at`, `location`, `photo`, `status`, `late_minutes`, `overtime_minutes`, `is_within_geofence`, `remarks`, `latitude`, `longitude` |
| `expenses` | `report_id`, `employee_id`, `category_id`, `date_from`, `date_to`, `amount`, `description`, `status`, `outlet_id`, `attachment_path`, `is_reimbursable`, `receipt_url`, `attachment_url` |
| `expense-reports` | `report_no`, `employee_id`, `title`, `total_expense`, `status`, `submitted_at`, `reimbursed_at`, `total_reimbursable`, `approved_amount` |
| `expense-categories` | `name`, `max_amount`, `requires_receipt` |
| `approvals` | `workflow_id`, `entity_type`, `entity_id`, `level`, `approver_id`, `status`, `remarks`, `acted_at` |
| `notifications` | `user_id`, `title`, `body`, `link`, `read_at` |

Notes:

- `price-list-items`, `stock-levels` and `order-items` are parent-scoped; they do
  not accept `org_id`. Their tenant comes from the parent record.
- `notifications` are user-scoped.
- Non-super-admin users only see approvals assigned to them or unassigned.
- `orders.lines` (also accepted as `items` or `order_items`) replaces all order
  lines on create/update.
- For `products`, `price` and `stock` are convenience fields: `price` writes the
  default price list and `stock` writes the default warehouse stock level.

### Common aliases

| Resource | Alias → canonical |
| --- | --- |
| `accounts` | `account_code → account_no`, `account_name → name`, `terms`/`payment_terms → payment_term_days` |
| `contacts` | `position → title`, `account_code → account_id` |
| `leads` | `lead_name → first_name`, `notes`/`description → remarks` |
| `opportunities` | `name → opportunity_name`, `value → amount`, `expected_close_date → close_date` |
| `outlets` | `code → outlet_code`, `territory_name → territory_id` |
| `products` | `code → sku`, `product_name → name`, `selling_price → price`, `active → is_active` |
| `orders` | `order_number → order_no`, `total → grand_total`, `discount → discount_total`, `tax → tax_total` |
| `visits` | `scheduled_at`/`visit_date → planned_date` |
| `attendances` | `date`/`attendance_date → work_date`, `selfie_url`/`photo_url → photo`, `notes → remarks` |
| `expenses` | `date`/`expense_date → date_from`, `receipt_url`/`attachment_url → attachment_path`, `total → amount` |

### Create defaults

| Resource | Defaults applied by the server |
| --- | --- |
| `accounts` | `account_no` generated, `name = "Unnamed account"` |
| `contacts` | `first_name = "Unnamed contact"` |
| `leads` | `first_name = "Unnamed lead"` |
| `opportunities` | `opportunity_name = "Untitled opportunity"`, first stage assigned |
| `outlets` | `outlet_code` generated, `name = "Unnamed outlet"` |
| `products` | `sku` generated, `name = "Unnamed product"`, first UOM assigned |
| `uoms` | `code` generated, `name = code` |
| `tax-rates` | `name = "Tax"`, `rate = 0` |
| `orders` | `order_no` generated, `order_date = today`, org currency, current salesperson; `account_id` derived from `outlet_id` if omitted |
| `visits` | `employee_id = current employee`, `status = "planned"` |
| `attendances` | `employee_id = current employee`, `work_date = today`, `direction = "in"`, `occurred_at = now`, `status = "present"` |
| `expenses` | `employee_id = current employee`, first category, `date_from = today`; `amount` required |
| `expense-reports` | `report_no` generated, `employee_id = current employee`, `title = "Expense report"` |
| `approvals` | `level = 1`, `approver_id = current user`; `entity_type` and `entity_id` required |
| `notifications` | `user_id = current user`, `title = "Notification"` |

---

## 6. POST action endpoints

### Attendance

Attendance is stored as two event rows per day: one `in` row and one `out` row.
Prefer these actions over generic `POST /attendances`.

#### `POST /attendances/clock-in`

| Body field | Required | Notes |
| --- | --- | --- |
| `employee_id` | no | Defaults to the employee linked to the current user |
| `date` / `attendance_date` / `work_date` | no | `YYYY-MM-DD` or ISO timestamp; defaults to today |
| `clock_in_at` | no | ISO timestamp; defaults to server time |
| `latitude`, `longitude` | no | Stored as `SRID=4326;POINT(lng lat)` and a location ping |
| `photo` / `selfie_url` / `photo_url` / `clock_in_photo` | no | Photo URL or storage path |
| `status` | no | `present`, `late`, `absent`, `half_day`, `on_leave`, `holiday`; default `present` |
| `id` | no | UUID idempotency key; becomes `client_uuid` |

Returns the serialized attendance event with `direction: "in"` and
`clock_in_at` set.

#### `POST /attendances/clock-out`

Same body shape; use `clock_out_at` for the event timestamp. Returns a serialized
event with `direction: "out"` and `clock_out_at` set.

#### `POST /attendances/{id}/correction`

Body: `{ "reason": "..." }`. Returns `{ "ok": true }` and writes an audit log.

---

### Visits

#### `POST /visits/{id}/check-in`

| Body field | Notes |
| --- | --- |
| `device_time` or `check_in_at` | ISO timestamp; defaults to server time |
| `latitude`, `longitude` | Optional geolocation |
| `distance_from_outlet_m` | Optional numeric distance |

Returns the serialized visit with `status = "in_progress"`.

#### `POST /visits/{id}/check-out`

| Body field | Notes |
| --- | --- |
| `device_time` or `check_out_at` | ISO timestamp; defaults to server time |
| `latitude`, `longitude` | Optional geolocation |
| `notes` | Optional visit notes |

Returns the serialized visit with `status = "completed"`.

#### `POST /visits/{id}/skip`

Body: `{ "reason": "..." }`. Sets `status = "skipped"` and copies the reason to
`notes`.

#### `POST /visits/{id}/photos`

Body: `{ "url": "...", "caption": "..." }` — `url` or `file_url` is required.
Returns `{ "ok": true }`.

---

### Leads

#### `POST /leads/{id}/activities`

Body:

- `type` — `call`, `visit`, `email` or `note` (default `note`)
- `subject` — optional
- `notes` — optional

Returns `{ "ok": true }`.

#### `POST /leads/{id}/convert`

No body. Creates an account and contact, marks the lead converted and moves it
to the `CONV` stage. Returns
`{ "account": {...}, "contact": {...}, "accounts": {...}, "contacts": {...} }`.

---

### Opportunities

#### `POST /opportunities/{id}/stage`

Body: any opportunity fields, typically `stage_id` or `stage` (stage name or id),
plus `amount`, `close_date`, etc. Runs a normal update and returns the serialized
opportunity.

---

### Orders

#### `POST /orders/quote`

Body:

```json
{
  "account_id": "<uuid>",
  "lines": [
    {
      "product_id": "<uuid>",
      "quantity": 2,
      "unit_price": 10.5,
      "discount_amount": 1,
      "tax_amount": 0.5
    }
  ]
}
```

`lines`, `items` or `order_items` are equivalent. Line aliases: `id` →
`product_id`, `qty` → `quantity`, `price` → `unit_price`, `discount` →
`discount_amount`, `tax` → `tax_amount`.

Returns `{ subtotal, discount, tax, total, warnings, credit_warnings, lines, items }`.
Amounts are decimal strings.

#### `POST /orders/{id}/submit`

Body: any order fields to update before submitting. `status` is forced to
`submitted`. Returns the serialized order.

#### `POST /orders/{id}/cancel`

No body. Sets `status = "cancelled"`. Returns the serialized order.

---

### Expense reports

#### `POST /expense-reports/{id}/submit`

No body. Sets `status = "submitted"` and `submitted_at`, and marks linked
expenses submitted. Returns the serialized expense report.

---

### Approvals

#### `POST /approvals/{id}/approve`
#### `POST /approvals/{id}/reject`

Body: `{ "remarks": "..." }` (optional).

Returns the serialized approval. The linked expense, expense report or order is
updated to `approved` / `rejected` (orders become `cancelled` on reject).

---

### Notifications

#### `POST /notifications/read-all`

No body. Marks all unread notifications for the current user as read.
Returns `{ "ok": true }`.

#### `POST /notifications/{id}/read`

No body. Returns the serialized notification with `read_at` set.

---

### Uploads

#### `POST /uploads/presign`

Body:

| Field | Required | Notes |
| --- | --- | --- |
| `filename` | no | Default `upload.bin`; sanitized and truncated |
| `entity_type` | no | `visits`, `outlets`, `expenses`, `expense-reports`, `employees`, `products`; default `attachments` |
| `entity_id` | no | Default `misc` |

Returns:

```json
{
  "upload_url": "...",
  "token": "...",
  "path": "org/type/id/timestamp-file",
  "storage_url": "...",
  "bucket": "visit-photos"
}
```

Upload the file directly to `upload_url` (signed upload URL), then send
`storage_url` or `path` back as the relevant resource field.

---

## 7. Error example

```json
{
  "error": {
    "code": "validation_failed",
    "message": "Amount is required",
    "request_id": "req_1a2b3c4d5e6f",
    "details": { "amount": ["required"] }
  }
}
```

Apply migrations before using the API: `npm run db:push`. Soft-delete and
delta-sync columns are added by
`supabase/migrations/20261130000000_mobile_api_sync.sql`.
