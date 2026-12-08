/* eslint-disable @typescript-eslint/no-explicit-any -- rows projected from
 * PostgREST are schemaless at this layer. */
import type { SupabaseClient } from "@supabase/supabase-js"

/** PostgREST rows are loosely typed here on purpose: the mobile API projects
 *  many tables into a smaller client contract and adds computed fields. */
export type Row = Record<string, any>

export type Lookups = {
  employees: Map<string, Row>
  accounts: Map<string, Row>
  outlets: Map<string, Row>
  products: Map<string, Row>
  uoms: Map<string, Row>
  taxRates: Map<string, Row>
  categories: Map<string, Row>
  accountTypes: Map<string, Row>
  outletTypes: Map<string, Row>
  leadStages: Map<string, Row>
  leadSources: Map<string, Row>
  opportunityStages: Map<string, Row>
  expenseCategories: Map<string, Row>
  territories: Map<string, Row>
  routes: Map<string, Row>
  routeByOutlet: Map<string, string>
  expenseReports: Map<string, Row>
  orders: Map<string, Row>
  accountBalances: Map<string, number>
  defaultPriceListId: string | null
  priceByProduct: Map<string, number>
  stockByProduct: Map<string, { available: number; onHand: number }>
}

export type ApiContext = {
  db: SupabaseClient
  user: { id: string; email: string | null; user_metadata?: Row }
  profile: Row
  employee: Row | null
  org: Row | null
  orgId: string
  roles: string[]
  permissions: Array<{ module: string; action: string; data_scope: string }>
  requestId: string
  device: { id: string | null; version: string | null; platform: string | null }
  lookups?: Lookups
}

export type ApiResult = {
  status: number
  body: unknown
  headers?: Record<string, string>
}

export type Permission = { module: string; action: string; data_scope: string }

export class ApiError extends Error {
  status: number
  code: string
  details?: Row

  constructor(status: number, code: string, message: string, details?: Row) {
    super(message)
    this.name = "ApiError"
    this.status = status
    this.code = code
    this.details = details
  }
}
