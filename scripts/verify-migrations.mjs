/**
 * Offline migration smoke test. Applies every migration to an in-memory PGlite
 * database with minimal Supabase shims, then exercises onboarding and the
 * cross-cutting helpers. Run with: node scripts/verify-migrations.mjs
 */
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { PGlite } from "@electric-sql/pglite"

const db = new PGlite()

const shims = `
create schema if not exists extensions;
create schema if not exists auth;
create schema if not exists storage;

create or replace function gen_random_uuid() returns uuid
language sql volatile as $$
  select (md5(random()::text || clock_timestamp()::text))::uuid
$$;

create table if not exists storage.buckets (
  id text primary key,
  name text,
  public boolean default false
);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text,
  name text
);
create or replace function storage.foldername(text) returns text[]
language sql immutable as $$ select string_to_array($1, '/') $$;
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon;
  end if;
end;
$$;
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_app_meta_data jsonb not null default '{}'::jsonb,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  email_confirmed_at timestamptz
);

create or replace function auth.uid() returns uuid
language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create or replace function auth.role() returns text
language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'anon')
$$;

create or replace function extensions.st_makepoint(double precision, double precision)
returns text language sql immutable as $$ select 'POINT'::text $$;
create or replace function extensions.st_setsrid(text, integer)
returns text language sql immutable as $$ select $1 $$;
create or replace function extensions.st_distance(text, text)
returns double precision language sql immutable as $$ select 0::double precision $$;
`

await db.exec(shims)

const dir = join(process.cwd(), "supabase", "migrations")
const files = readdirSync(dir).filter((file) => file.endsWith(".sql")).sort()

for (const file of files) {
  if (file === "20261203010000_drop_attendance_day_unique.sql" && process.env.TEST_ATTENDANCE_UQ_NAME) {
    const name = process.env.TEST_ATTENDANCE_UQ_NAME
    if (!/^[A-Za-z0-9_]+$/.test(name)) throw new Error("TEST_ATTENDANCE_UQ_NAME must be a plain identifier")
    // Simulate a database where the legacy constraint survived the earlier
    // migration under a generated name (the reported uq_... name).
    await db.exec(
      `alter table public.attendances add constraint "${name}" unique (employee_id, work_date)`,
    )
    console.log(`added legacy attendance constraint ${name}`)
  }
  const sql = readFileSync(join(dir, file), "utf8")
    .replace(/create\s+extension[^;]+;/gi, "")
    .replace(/comment\s+on\s+extension[^;]+;/gi, "")
    .replace(/create\s+index[^;]*using\s+gist[^;]+;/gi, "")
    .replace(/extensions\.geography\([^)]*\)/gi, "text")
    .replace(/::extensions\.geography/g, "::text")
  try {
    await db.exec(sql)
  } catch (error) {
    console.error(`FAILED: ${file}`)
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  }
  console.log(`applied ${file}`)
}

const userId = "11111111-1111-1111-1111-111111111111"
await db.query(
  `insert into auth.users (id, email, email_confirmed_at)
   values ($1, 'owner@example.com', now()) on conflict do nothing`,
  [userId],
)
await db.query(`set request.jwt.claim.sub = '${userId}'`)
await db.query(`set request.jwt.claim.role = 'authenticated'`)

const bootstrap = await db.query(
  `select public.bootstrap_organization('Acme Distribution', 'ACME', 'UTC', 'USD') as id`,
)
const orgId = bootstrap.rows[0].id
console.log(`bootstrap organization: ${orgId}`)

await db.query(`select public.seed_standard_roles('${orgId}')`)

const checks = [
  ["permissions seeded", `select count(*)::int as n from public.permissions`, 180],
  ["roles seeded", `select count(*)::int as n from public.roles where org_id = '${orgId}'`, 6],
  ["effective permissions", `select count(*)::int as n from public.current_permissions()`, 180],
  ["tenant helper", `select public.parent_belongs_to_org('users','id','${userId}','${orgId}') as ok`, true],
  ["outlet distance", `select public.distance_to_outlet('00000000-0000-0000-0000-000000000000', 0, 0) as d`, null],
]

for (const [label, query, expected] of checks) {
  const { rows } = await db.query(query)
  const value = Object.values(rows[0])[0]
  const pass = expected === null ? value === null || value === 0 : value === expected
  console.log(`${pass ? "PASS" : "FAIL"} ${label}: ${value}`)
  if (!pass) process.exitCode = 1
}

// A day must hold both clock events. A leftover one-row-per-day uniqueness
// (under any generated name) makes the clock-out insert fail with 23505.
const employeeId = "33333333-3333-3333-3333-333333333333"
await db.query(
  `insert into public.employees (id, org_id, employee_no, first_name, last_name)
   values ($1, $2, 'EMP-ATTENDANCE-TEST', 'Test', 'Employee')
   on conflict (org_id, employee_no) do nothing`,
  [employeeId, orgId],
)
let eventPass = false
try {
  await db.query(
    `insert into public.attendances (org_id, employee_id, work_date, direction, occurred_at)
     values ($1, $2, '2026-12-03', 'in', now()),
            ($1, $2, '2026-12-03', 'out', now())`,
    [orgId, employeeId],
  )
  const eventRows = await db.query(
    `select count(*)::int as n from public.attendances
     where employee_id = $1 and work_date = '2026-12-03'`,
    [employeeId],
  )
  eventPass = eventRows.rows[0].n === 2
  console.log(`${eventPass ? "PASS" : "FAIL"} attendance in/out rows coexist: ${eventRows.rows[0].n}`)
} catch (error) {
  console.log(`FAIL attendance in/out rows coexist: ${error instanceof Error ? error.message : String(error)}`)
}
if (!eventPass) process.exitCode = 1

// RLS isolation: a second tenant must be invisible to the first user.
const otherId = "22222222-2222-2222-2222-222222222222"
await db.query(
  `insert into auth.users (id, email, email_confirmed_at)
   values ($1, 'other@example.com', now()) on conflict do nothing`,
  [otherId],
)
await db.query(`set request.jwt.claim.sub = '${otherId}'`)
await db.query(`select public.bootstrap_organization('Other Co', 'OTHER', 'UTC', 'USD')`)

await db.query(`set request.jwt.claim.sub = '${userId}'`)
await db.query(`set role authenticated`)
const visible = await db.query(`select count(*)::int as n from public.organizations`)
await db.query(`reset role`)
const isolationPass = visible.rows[0].n === 1
console.log(`${isolationPass ? "PASS" : "FAIL"} tenant isolation: ${visible.rows[0].n} organizations visible`)
if (!isolationPass) process.exitCode = 1

// ---------------------------------------------------------------------------
// Document numbering: defaults, generation, explicit values, read-only
// updates, collision skipping, tenant isolation and batch numbering.
// ---------------------------------------------------------------------------
async function expectValue(label, query, params, expected) {
  const { rows } = await db.query(query, params)
  const value = rows.length ? Object.values(rows[0])[0] : undefined
  const pass = value === expected
  console.log(`${pass ? "PASS" : "FAIL"} ${label}: ${value}`)
  if (!pass) process.exitCode = 1
  return rows[0]
}

const otherOrg = await db.query(
  `select id from public.organizations where code = 'OTHER'`,
)
const otherOrgId = otherOrg.rows[0].id

await expectValue(
  "numbering rules seeded for first org",
  `select count(*)::int as n from public.document_numbering where org_id = $1`,
  [orgId],
  29,
)
await expectValue(
  "numbering rules seeded for new org",
  `select count(*)::int as n from public.document_numbering where org_id = $1`,
  [otherOrgId],
  29,
)
await expectValue(
  "numbering triggers attached",
  `select count(*)::int as n from pg_trigger
   where tgname = 'apply_document_numbering' and not tgisinternal`,
  [],
  29,
)
await expectValue(
  "explicit seeded code preserved",
  `select code from public.uoms where org_id = $1 and name = 'Pieces'`,
  [orgId],
  "PCS",
)
await expectValue(
  "explicit seeded warehouse code preserved",
  `select code from public.warehouses where org_id = $1 and name = 'Main Warehouse'`,
  [orgId],
  "MAIN",
)

const blankSource = await expectValue(
  "blank code auto-generates",
  `insert into public.account_sources (org_id, code, name)
   values ($1, '   ', 'Blank code') returning code, id`,
  [orgId],
  "ACS-0001",
)
await expectValue(
  "generated code is read-only on update",
  `update public.account_sources set code = 'HACKED', name = 'Renamed'
   where id = $1 returning code`,
  [blankSource.id],
  "ACS-0001",
)
await expectValue(
  "explicit code preserved on insert",
  `insert into public.account_sources (org_id, code, name)
   values ($1, 'ACS-0002', 'Explicit') returning code`,
  [orgId],
  "ACS-0002",
)
await expectValue(
  "generated code skips existing value",
  `insert into public.account_sources (org_id, name)
   values ($1, 'Auto after explicit') returning code`,
  [orgId],
  "ACS-0003",
)
await expectValue(
  "sequence advances past collisions",
  `select next_value::int as n from public.document_numbering
   where org_id = $1 and scope = 'account_sources.code'`,
  [orgId],
  4,
)

await db.query(
  `update public.document_numbering
      set prefix = 'SRC', next_value = 42
    where org_id = $1 and scope = 'account_sources.code'`,
  [orgId],
)
await expectValue(
  "custom prefix and next number apply",
  `insert into public.account_sources (org_id, name)
   values ($1, 'Custom rule') returning code`,
  [orgId],
  "SRC-0042",
)
await expectValue(
  "sequence increments after generation",
  `select next_value::int as n from public.document_numbering
   where org_id = $1 and scope = 'account_sources.code'`,
  [orgId],
  43,
)
await db.query(`set role authenticated`)
await expectValue(
  "numbering preview available to authenticated user",
  `select preview from public.get_document_numbering_previews()
   where scope = 'account_sources.code'`,
  [],
  "SRC-0043",
)
await db.query(`reset role`)
await expectValue(
  "numbering preview does not consume sequence",
  `select next_value::int as n from public.document_numbering
   where org_id = $1 and scope = 'account_sources.code'`,
  [orgId],
  43,
)

await expectValue(
  "explicit code at preview value is preserved",
  `insert into public.account_sources (org_id, code, name)
   values ($1, 'SRC-0043', 'Taken preview code') returning code`,
  [orgId],
  "SRC-0043",
)
await db.query(`set role authenticated`)
await expectValue(
  "numbering preview skips existing code",
  `select preview from public.get_document_numbering_previews()
   where scope = 'account_sources.code'`,
  [],
  "SRC-0044",
)
await expectValue(
  "rule preview skips existing code",
  `select public.preview_document_numbering_rule(
     'account_sources.code', 'SRC', 43, 4
   ) as preview`,
  [],
  "SRC-0044",
)
await db.query(`reset role`)
await expectValue(
  "numbering preview still does not consume sequence",
  `select next_value::int as n from public.document_numbering
   where org_id = $1 and scope = 'account_sources.code'`,
  [orgId],
  43,
)
await expectValue(
  "generation skips previewed code",
  `insert into public.account_sources (org_id, name)
   values ($1, 'Skip taken preview') returning code`,
  [orgId],
  "SRC-0044",
)
await expectValue(
  "sequence advances past skipped code",
  `select next_value::int as n from public.document_numbering
   where org_id = $1 and scope = 'account_sources.code'`,
  [orgId],
  45,
)

await expectValue(
  "explicit outlet code is preserved",
  `insert into public.outlets (org_id, outlet_code, name)
   values ($1, 'OUT-0001', 'Existing outlet') returning outlet_code`,
  [orgId],
  "OUT-0001",
)
await db.query(
  `update public.document_numbering
      set prefix = 'OUT', next_value = 1
    where org_id = $1 and scope = 'outlets.outlet_code'`,
  [orgId],
)
await db.query(`set role authenticated`)
await expectValue(
  "outlet preview skips used code",
  `select preview from public.get_document_numbering_previews()
   where scope = 'outlets.outlet_code'`,
  [],
  "OUT-0002",
)
await expectValue(
  "outlet rule preview skips used code",
  `select public.preview_document_numbering_rule(
     'outlets.outlet_code', 'OUT', 1, 4
   ) as preview`,
  [],
  "OUT-0002",
)
await db.query(`reset role`)
await expectValue(
  "outlet preview does not consume sequence",
  `select next_value::int as n from public.document_numbering
   where org_id = $1 and scope = 'outlets.outlet_code'`,
  [orgId],
  1,
)
await expectValue(
  "outlet generation skips used code",
  `insert into public.outlets (org_id, name)
   values ($1, 'Auto outlet') returning outlet_code`,
  [orgId],
  "OUT-0002",
)
await expectValue(
  "outlet sequence advances past skipped code",
  `select next_value::int as n from public.document_numbering
   where org_id = $1 and scope = 'outlets.outlet_code'`,
  [orgId],
  3,
)

await expectValue(
  "other org keeps independent sequence",
  `insert into public.account_sources (org_id, name)
   values ($1, 'Other org') returning code`,
  [otherOrgId],
  "ACS-0001",
)
await db.query(
  `update public.document_numbering
      set next_value = 10000
    where org_id = $1 and scope = 'bdf_areas.code'`,
  [orgId],
)
await expectValue(
  "padding does not truncate long sequences",
  `insert into public.bdf_areas (org_id, name) values ($1, 'Large seq') returning code`,
  [orgId],
  "BDA-10000",
)

const product = await expectValue(
  "product SKU auto-generates",
  `insert into public.products (org_id, base_uom_id, name)
   select $1, id, 'Numbered product' from public.uoms
    where org_id = $1 and code = 'PCS'
   returning sku, id`,
  [orgId],
  "SKU-0001",
)
await expectValue(
  "product SKU is read-only on update",
  `update public.products set sku = 'HACKED' where id = $1 returning sku`,
  [product.id],
  "SKU-0001",
)
const batch = await expectValue(
  "batch number auto-generates",
  `insert into public.batches (product_id) values ($1) returning batch_no, id`,
  [product.id],
  "BAT-0001",
)
await expectValue(
  "batch number is read-only on update",
  `update public.batches set batch_no = 'HACKED' where id = $1 returning batch_no`,
  [batch.id],
  "BAT-0001",
)
await expectValue(
  "explicit batch number preserved",
  `insert into public.batches (product_id, batch_no)
   values ($1, 'BAT-0002') returning batch_no`,
  [product.id],
  "BAT-0002",
)
await expectValue(
  "batch number skips existing value",
  `insert into public.batches (product_id) values ($1) returning batch_no`,
  [product.id],
  "BAT-0003",
)
await expectValue(
  "lead annual revenue column exists",
  `select data_type from information_schema.columns
   where table_schema = 'public' and table_name = 'leads' and column_name = 'annual_revenue'`,
  [],
  "numeric",
)

await db.close()
