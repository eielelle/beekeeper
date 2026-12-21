"use client"

import * as React from "react"

import { Badge } from "@/components/ui/badge"
import type { EntityConfig, EntityRow, FieldDef } from "@/lib/entities/types"

export type EntityKanbanColumn = {
  value: string
  label: string
}

/**
 * Configuration passed to `<EntityManager kanban={...} />`.
 * Omit the `kanban` prop to keep a table in standard table-only mode.
 */
export type EntityKanbanConfig = {
  /** Field name used to group rows into columns (defaults to `"status"`). */
  groupBy?: string
  /** Field name used as the card heading (defaults to the first visible non-group column). */
  titleField?: string
  /** Extra fields rendered inside each card (defaults to up to 3 remaining visible columns). */
  cardFields?: string[]
  /** Explicit column order and labels; auto-derived from field options when omitted. */
  columns?: EntityKanbanColumn[]
  /** Initial view mode when the page loads (defaults to `"table"`). */
  defaultView?: "table" | "kanban"
}

const UNASSIGNED_VALUE = "__unassigned__"

export function resolveKanbanConfig(
  kanban?: boolean | EntityKanbanConfig,
): EntityKanbanConfig | null {
  if (!kanban) return null
  return kanban === true ? {} : kanban
}

function isEmptyDisplay(text: string): boolean {
  const trimmed = text.trim()
  return trimmed === "" || trimmed === "-" || trimmed === "—"
}

/**
 * Read-only Kanban board view for `EntityManager`.
 * Groups the current rows into vertical columns based on `kanbanConfig.groupBy`.
 */
export function EntityKanban({
  config,
  rows,
  visibleColumns,
  kanbanConfig,
  columnOptions,
  loadingColumns,
  getCellValue,
  getColumnLabel,
  getStatusVariant,
}: {
  config: EntityConfig
  rows: EntityRow[]
  visibleColumns: string[]
  kanbanConfig: EntityKanbanConfig
  columnOptions: EntityKanbanColumn[]
  loadingColumns: boolean
  getCellValue: (row: EntityRow, column: string, field?: FieldDef) => string
  getColumnLabel: (column: string, field?: FieldDef) => string
  getStatusVariant: (value: unknown) => "secondary" | "destructive" | "outline"
}) {
  const groupBy = kanbanConfig.groupBy ?? "status"
  const groupField = config.fields.find((item) => item.name === groupBy)

  const columns = React.useMemo<EntityKanbanColumn[]>(() => {
    const base: EntityKanbanColumn[] =
      kanbanConfig.columns && kanbanConfig.columns.length > 0
        ? kanbanConfig.columns
        : groupField?.type === "select" && groupField.options?.length
          ? groupField.options
          : columnOptions.length > 0
            ? columnOptions
            : []

    const byValue = new Map<string, EntityKanbanColumn>()
    for (const col of base) {
      byValue.set(col.value, col)
    }

    let hasUnassigned = false
    for (const row of rows) {
      const raw = row[groupBy]
      if (raw === null || raw === undefined || raw === "") {
        hasUnassigned = true
        continue
      }
      const key = String(raw)
      if (!byValue.has(key)) {
        const label =
          groupField?.type === "relation"
            ? (row.__labels?.[groupBy] ?? key)
            : (groupField?.options?.find((opt) => opt.value === key)?.label ?? key)
        byValue.set(key, { value: key, label })
      }
    }

    const result = [...byValue.values()]
    if (hasUnassigned) {
      result.push({ value: UNASSIGNED_VALUE, label: "Unassigned" })
    }
    return result
  }, [kanbanConfig.columns, groupField, columnOptions, rows, groupBy])

  const nonGroupColumns = React.useMemo(
    () => visibleColumns.filter((col) => col !== groupBy),
    [visibleColumns, groupBy],
  )

  const titleField = kanbanConfig.titleField ?? nonGroupColumns[0] ?? config.columns[0] ?? "id"
  const detailFields = React.useMemo(() => {
    if (kanbanConfig.cardFields?.length) {
      return kanbanConfig.cardFields.filter((col) => col !== titleField && col !== groupBy)
    }
    return nonGroupColumns.filter((col) => col !== titleField).slice(0, 3)
  }, [kanbanConfig.cardFields, nonGroupColumns, titleField, groupBy])

  const groupedRows = React.useMemo(() => {
    const map = new Map<string, EntityRow[]>()
    for (const col of columns) map.set(col.value, [])
    for (const row of rows) {
      const raw = row[groupBy]
      const key = raw === null || raw === undefined || raw === "" ? UNASSIGNED_VALUE : String(raw)
      const list = map.get(key)
      if (list) list.push(row)
      else map.set(key, [row])
    }
    return map
  }, [columns, rows, groupBy])

  if (loadingColumns && columns.length === 0) {
    return (
      <div className="flex min-h-48 flex-1 items-center justify-center p-6 text-xs text-muted-foreground">
        Loading board columns...
      </div>
    )
  }

  return (
    <div className="min-h-0 flex-1 overflow-x-auto p-3">
      <div className="flex min-h-full items-start gap-3 pb-2">
        {columns.map((column) => {
          const items = groupedRows.get(column.value) ?? []

          return (
            <section
              key={column.value}
              className="flex w-72 shrink-0 flex-col rounded-md border bg-muted/30"
            >
              <header className="flex items-center justify-between gap-2 border-b bg-muted/40 px-3 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  {groupBy === "status" && column.value !== UNASSIGNED_VALUE ? (
                    <Badge variant={getStatusVariant(column.value)} className="rounded-full">
                      {column.label}
                    </Badge>
                  ) : (
                    <h3 className="truncate text-xs font-semibold text-foreground">
                      {column.label}
                    </h3>
                  )}
                </div>
                <span className="shrink-0 rounded bg-background px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-muted-foreground">
                  {items.length}
                </span>
              </header>

              <div className="flex min-h-24 flex-col gap-2 p-2">
                {items.length === 0 ? (
                  <p className="px-2 py-4 text-center text-[11px] text-muted-foreground">
                    No {config.title.toLowerCase()}
                  </p>
                ) : (
                  items.map((row, index) => {
                    const rowId = String(row.id ?? `${column.value}-${index}`)
                    const primaryFieldDef = config.fields.find((f) => f.name === titleField)
                    let resolvedTitleField = titleField
                    let titleText = getCellValue(row, titleField, primaryFieldDef)

                    if (isEmptyDisplay(titleText)) {
                      for (const candidate of detailFields) {
                        const def = config.fields.find((f) => f.name === candidate)
                        const candidateVal = getCellValue(row, candidate, def)
                        if (!isEmptyDisplay(candidateVal)) {
                          resolvedTitleField = candidate
                          titleText = candidateVal
                          break
                        }
                      }
                    }

                    const cardDetails = detailFields.filter((col) => col !== resolvedTitleField)

                    return (
                      <article
                        key={rowId}
                        className="rounded-md border bg-card p-3 shadow-xs"
                      >
                        <p className="truncate text-xs font-medium text-foreground" title={titleText}>
                          {titleText}
                        </p>

                        {cardDetails.length > 0 ? (
                          <dl className="mt-2 space-y-1">
                            {cardDetails.map((col) => {
                              const field = config.fields.find((f) => f.name === col)
                              const val = getCellValue(row, col, field)
                              return (
                                <div key={col} className="flex items-baseline justify-between gap-2 text-[11px]">
                                  <dt className="shrink-0 text-muted-foreground">
                                    {getColumnLabel(col, field)}
                                  </dt>
                                  <dd className="truncate text-right font-medium tabular-nums text-foreground" title={val}>
                                    {val}
                                  </dd>
                                </div>
                              )
                            })}
                          </dl>
                        ) : null}
                      </article>
                    )
                  })
                )}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
