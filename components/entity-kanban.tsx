"use client"

import * as React from "react"
import Link from "next/link"
import { GripVerticalIcon, LayersIcon, PencilIcon, Trash2Icon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { fieldDisplayLabel } from "@/lib/entities/format"
import type { EntityConfig, EntityRow, FieldDef } from "@/lib/entities/types"
import { cn } from "@/lib/utils"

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

export function EntityKanban({
  config,
  rows,
  visibleColumns,
  kanbanConfig,
  columnOptions,
  loadingColumns,
  canUpdate,
  canDelete,
  childCount,
  pending,
  getCellValue,
  getColumnLabel,
  getStatusVariant,
  onEdit,
  onDelete,
  onMove,
}: {
  config: EntityConfig
  rows: EntityRow[]
  visibleColumns: string[]
  kanbanConfig: EntityKanbanConfig
  columnOptions: EntityKanbanColumn[]
  loadingColumns: boolean
  canUpdate: boolean
  canDelete: boolean
  childCount: number
  pending: boolean
  getCellValue: (row: EntityRow, column: string, field?: FieldDef) => string
  getColumnLabel: (column: string, field?: FieldDef) => string
  getStatusVariant: (value: unknown) => "secondary" | "destructive" | "outline"
  onEdit: (row: EntityRow) => void
  onDelete: (row: EntityRow) => void
  onMove: (row: EntityRow, nextValue: string) => void
}) {
  const [draggingId, setDraggingId] = React.useState<string | null>(null)
  const [dragOverCol, setDragOverCol] = React.useState<string | null>(null)

  const groupBy = kanbanConfig.groupBy ?? "status"
  const groupField = config.fields.find((item) => item.name === groupBy)
  const canMove = Boolean(canUpdate && !config.readOnly && groupField && !groupField.readOnly)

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

  const movableColumns = React.useMemo(
    () => columns.filter((col) => col.value !== UNASSIGNED_VALUE),
    [columns],
  )

  function handleDrop(targetValue: string) {
    setDragOverCol(null)
    if (!draggingId || !canMove || targetValue === UNASSIGNED_VALUE) {
      setDraggingId(null)
      return
    }
    const row = rows.find((item) => String(item.id ?? "") === draggingId)
    setDraggingId(null)
    if (!row?.id) return
    const currentValue = row[groupBy] === null || row[groupBy] === undefined ? "" : String(row[groupBy])
    if (currentValue === targetValue) return
    onMove(row, targetValue)
  }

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
          const isDropTarget = dragOverCol === column.value && column.value !== UNASSIGNED_VALUE

          return (
            <section
              key={column.value}
              onDragOver={(event) => {
                if (!canMove || column.value === UNASSIGNED_VALUE) return
                event.preventDefault()
                event.dataTransfer.dropEffect = "move"
                if (dragOverCol !== column.value) setDragOverCol(column.value)
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  setDragOverCol((current) => (current === column.value ? null : current))
                }
              }}
              onDrop={(event) => {
                event.preventDefault()
                handleDrop(column.value)
              }}
              className={cn(
                "flex w-72 shrink-0 flex-col rounded-md border bg-muted/30 transition-colors",
                isDropTarget && "border-primary bg-primary/5",
              )}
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
                    const titleFieldDef = config.fields.find((f) => f.name === titleField)
                    const titleText = getCellValue(row, titleField, titleFieldDef)
                    const currentValue =
                      row[groupBy] === null || row[groupBy] === undefined ? "" : String(row[groupBy])
                    const isDragging = draggingId === rowId

                    return (
                      <article
                        key={rowId}
                        draggable={Boolean(canMove && row.id)}
                        onDragStart={(event) => {
                          if (!canMove || !row.id) return
                          setDraggingId(String(row.id))
                          event.dataTransfer.effectAllowed = "move"
                          event.dataTransfer.setData("text/plain", String(row.id))
                        }}
                        onDragEnd={() => {
                          setDraggingId(null)
                          setDragOverCol(null)
                        }}
                        className={cn(
                          "rounded-md border bg-card p-3 shadow-xs transition-opacity",
                          canMove && row.id && "cursor-grab active:cursor-grabbing",
                          isDragging && "opacity-50",
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-start gap-1.5">
                            {canMove && row.id ? (
                              <GripVerticalIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/60" />
                            ) : null}
                            <p className="truncate text-xs font-medium text-foreground" title={titleText}>
                              {titleText}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-0.5">
                            {childCount > 0 && row.id ? (
                              <Link
                                href={`/${config.module}/${config.key}/${row.id}`}
                                aria-label="Manage related records"
                                className="inline-flex size-6 items-center justify-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                              >
                                <LayersIcon className="size-3.5" />
                              </Link>
                            ) : null}
                            {canUpdate ? (
                              <Button
                                variant="ghost"
                                size="icon-xs"
                                onClick={() => onEdit(row)}
                                aria-label={`Edit ${config.singular}`}
                              >
                                <PencilIcon />
                              </Button>
                            ) : null}
                            {canDelete ? (
                              <Button
                                variant="ghost"
                                size="icon-xs"
                                onClick={() => onDelete(row)}
                                aria-label={`Delete ${config.singular}`}
                              >
                                <Trash2Icon />
                              </Button>
                            ) : null}
                          </div>
                        </div>

                        {detailFields.length > 0 ? (
                          <dl className="mt-2 space-y-1">
                            {detailFields.map((col) => {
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

                        {canMove && row.id && movableColumns.length > 1 ? (
                          <div className="mt-2.5 border-t pt-2">
                            <select
                              aria-label={`Move ${titleText} ${fieldDisplayLabel(groupField) || groupBy}`}
                              value={currentValue}
                              disabled={pending}
                              onChange={(event) => {
                                const next = event.target.value
                                if (next && next !== currentValue) onMove(row, next)
                              }}
                              className="h-7 w-full border border-input bg-background px-2 text-[11px] text-foreground outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 [color-scheme:light] dark:bg-card dark:[color-scheme:dark]"
                            >
                              {!currentValue ? <option value="">— Select —</option> : null}
                              {movableColumns.map((opt) => (
                                <option
                                  key={opt.value}
                                  value={opt.value}
                                  className="bg-background text-foreground dark:bg-card"
                                >
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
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
