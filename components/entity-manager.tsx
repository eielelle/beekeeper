"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import Link from "next/link"
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ArrowUpDownIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  Columns3Icon,
  CopyIcon,
  DownloadIcon,
  EyeIcon,
  FileTextIcon,
  FilterIcon,
  KanbanIcon,
  LayersIcon,
  LoaderCircleIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  Table2Icon,
  Trash2Icon,
  XIcon,
} from "lucide-react"

import { EmptyState } from "@/components/empty-state"
import { EntityForm } from "@/components/entity-form"
import {
  EntityKanban,
  resolveKanbanConfig,
  type EntityKanbanColumn,
  type EntityKanbanConfig,
} from "@/components/entity-kanban"
import { initialFormValues } from "@/lib/entities/initial-values"
import { Field } from "@/components/form-field"
import { FormError } from "@/components/form-message"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer"
import { Input } from "@/components/ui/input"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  convertLeadEntityAction,
  deleteEntityAction,
  fetchEntities,
  fetchCurrentOwnerIdAction,
  fetchMasterDataOptions,
  fetchNumberingPreviewsAction,
  fetchProductUomsAction,
  fetchRelationOptions,
  fetchUomGroupDefinitionsAction,
  fetchUomGroupUomsAction,
  saveEntityAction,
  saveUomGroupDefinitionsAction,
} from "@/app/(app)/entities/actions"
import { mapValues } from "@/lib/entities/convert-mapping"
import { getEntity } from "@/lib/entities/registry"
import { fieldDisplayLabel } from "@/lib/entities/format"
import { childEntitiesFor } from "@/lib/entities/registry"
import {
  numberingPreviewFor,
  type NumberingPreviews,
} from "@/lib/numbering"
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
  type EntityConfig,
  type EntityRow,
  type FieldDef,
} from "@/lib/entities/types"
import { cn } from "@/lib/utils"

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Attendance stores one row per clock event. The list pairs them into a
 *  single day row: time in on the left, time out on the right. */
const ATTENDANCE_COLUMNS = [
  "employee_id",
  "work_date",
  "time_in",
  "time_out",
  "status",
  "photos",
]

type AttendanceGroup = {
  in: EntityRow | null
  out: EntityRow | null
}

function attendanceKey(row: EntityRow) {
  return `${String(row.employee_id ?? "")}|${String(row.work_date ?? "").slice(0, 10)}`
}

function groupAttendanceRows(rows: EntityRow[]): EntityRow[] {
  const groups = new Map<
    string,
    { group: AttendanceGroup; order: number }
  >()

  rows.forEach((row, index) => {
    const key = attendanceKey(row)
    let entry = groups.get(key)
    if (!entry) {
      entry = { group: { in: null, out: null }, order: index }
      groups.set(key, entry)
    }
    if (row.direction === "out") entry.group.out = row
    else if (!entry.group.in) entry.group.in = row
  })

  return [...groups.entries()]
    .sort((a, b) => a[1].order - b[1].order)
    .map(([, { group }]) => {
      const primary = group.in ?? group.out!
      return {
        ...primary,
        id: primary.id ?? attendanceKey(primary),
        time_in: group.in?.occurred_at ?? null,
        time_out: group.out?.occurred_at ?? null,
        photo_in: group.in?.photo ?? null,
        photo_out: group.out?.photo ?? null,
        __attendance: group,
      }
    })
}

function displayValue(value: unknown, field?: FieldDef) {
  if (value === null || value === undefined || value === "") return "-"
  if (field?.type === "checkbox") return value ? "Yes" : "No"
  if (field?.type === "select") {
    return (
      field.options?.find((option) => option.value === String(value))?.label ??
      String(value)
    )
  }
  if (typeof value === "object") return JSON.stringify(value)
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
    return new Date(value).toLocaleString()
  }
  return String(value)
}

function statusVariant(
  value: unknown
): "secondary" | "destructive" | "outline" {
  const text = String(value).toLowerCase()
  if (
    ["active", "success", "completed", "approved", "fulfilled", "paid", "open"].includes(
      text
    )
  ) {
    return "secondary"
  }
  if (
    ["error", "failed", "rejected", "inactive", "cancelled", "terminated", "overdue"].includes(
      text
    )
  ) {
    return "destructive"
  }
  return "outline"
}

function initials(value: string) {
  return (
    value
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "-"
  )
}

/** Accept only http(s) URLs and local paths - never javascript: or data: URLs. */
function photoUrl(value: unknown): string | null {
  if (typeof value !== "string") return null
  const url = value.trim()
  return /^(https?:\/\/|\/)/i.test(url) ? url : null
}

/** The bucket is private, so the browser cannot fetch it directly. This route
 *  signs the object with the caller's session and redirects. Thumbnails ask
 *  for a 48px transform, so only a few bytes are downloaded. */
function photoHref(url: string, size: "thumb" | "full") {
  return `/api/photo?${new URLSearchParams({ path: url, size }).toString()}`
}

type PhotoView = { url: string; label: string }
type ViewedPhoto = { label: string; photos: PhotoView[] }

function singlePhotoView(photo: PhotoView): ViewedPhoto {
  return { label: photo.label, photos: [photo] }
}

function attendancePhotoView(
  inPhoto: string | null,
  outPhoto: string | null
): ViewedPhoto {
  return {
    label: "Attendance photos",
    photos: [
      inPhoto ? { url: inPhoto, label: "Time in photo" } : null,
      outPhoto ? { url: outPhoto, label: "Time out photo" } : null,
    ].filter((photo): photo is PhotoView => photo !== null),
  }
}

function PhotoThumbnail({
  url,
  label,
  onOpen,
}: {
  url: string
  label: string
  onOpen: (photo: PhotoView) => void
}) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation()
        onOpen({ url, label })
      }}
      aria-label={`View full-size ${label.toLowerCase()}`}
      className="inline-flex size-6 items-center justify-center overflow-hidden rounded border bg-muted"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={photoHref(url, "thumb")}
        alt={label}
        width={24}
        height={24}
        loading="lazy"
        decoding="async"
        onError={(event) => {
          const image = event.currentTarget
          // If the transform is unavailable, fall back to the full signed image.
          if (!image.dataset.fallback) {
            image.dataset.fallback = "true"
            image.src = photoHref(url, "full")
          }
        }}
        className="size-full object-cover"
      />
    </button>
  )
}

function columnLabel(config: EntityConfig, column: string, field?: FieldDef) {
  if (config.key === "attendances") {
    if (column === "time_in") return "Time In"
    if (column === "time_out") return "Time Out"
    if (column === "photos" || column === "photo") return "Photos"
  }
  if (column === "full_name" && config.key === "employees") return "Full Name"
  if (column === "contact_number" && config.key === "accounts") return "Contact Number"
  if (config.key === "cash_advances" && (column === "department" || column === "position")) {
    return column === "department" ? "Department" : "Position"
  }
  if (config.key === "leads") {
    if (column === "converted_opportunity") return "Opportunity"
    if (column === "converted_contact") return "Contact"
    if (column === "converted_account") return "Account"
  }
  return fieldDisplayLabel(field) || column
}

function cellValue(
  config: EntityConfig,
  row: EntityRow,
  column: string,
  field?: FieldDef
) {
  if (column === "full_name" && config.key === "employees") {
    const name = [row.first_name, row.middle_name, row.last_name, row.name_suffix]
      .map((part) => String(part ?? "").trim())
      .filter(Boolean)
      .join(" ")
    return name || "-"
  }
  if (config.key === "attendances") {
    if (column === "direction") {
      return row.direction === "out" ? "Time Out" : row.direction === "in" ? "Time In" : "-"
    }
    if (column === "time_in" || column === "time_out") {
      return displayValue(row[column], { name: column, label: column, type: "datetime" })
    }
    if (column === "photos" || column === "photo") {
      const group = row.__attendance as AttendanceGroup | undefined
      const names = [group?.in?.photo ?? row.photo_in, group?.out?.photo ?? row.photo_out]
        .filter((photo): photo is string => typeof photo === "string" && photo.length > 0)
        .map((photo) => photo.split("/").pop())
      return names.length ? names.join(", ") : "-"
    }
  }

  const raw = row[column]
  if (field?.type === "file") return raw ? String(raw).split("/").pop() || "-" : "-"
  if (field?.type === "attachments") {
    const paths = Array.isArray(raw) ? raw : []
    return paths.length ? `${paths.length} file${paths.length === 1 ? "" : "s"}` : "-"
  }
  if (field?.type === "relation") return row.__labels?.[column] ?? "-"
  if (
    column.endsWith("_id") &&
    typeof raw === "string" &&
    UUID_PATTERN.test(raw)
  ) {
    return "-"
  }
  return displayValue(raw, field)
}

export type { EntityKanbanConfig }

export function EntityManager({
  config,
  initialRows,
  initialTotal,
  canCreate,
  canUpdate,
  canDelete,
  currentOwnerId,
  kanban,
}: {
  config: EntityConfig
  initialRows: EntityRow[]
  initialTotal: number
  canCreate: boolean
  canUpdate: boolean
  canDelete: boolean
  currentOwnerId?: string | null
  /**
   * Enables the Table / Kanban view toggle in the toolbar.
   * Pass `true` to group by `status`, or an `EntityKanbanConfig` object
   * to customize `groupBy`, `titleField`, `cardFields`, `columns`, or `defaultView`.
   */
  kanban?: boolean | EntityKanbanConfig
}) {
  const kanbanConfig = React.useMemo(() => resolveKanbanConfig(kanban), [kanban])
  const [viewMode, setViewMode] = React.useState<"table" | "kanban">(() =>
    kanbanConfig?.defaultView === "kanban" ? "kanban" : "table"
  )
  const [kanbanColumnOptions, setKanbanColumnOptions] = React.useState<EntityKanbanColumn[]>([])
  const [loadedKanbanKey, setLoadedKanbanKey] = React.useState<string | null>(null)
  const [rows, setRows] = React.useState(initialRows)
  const [total, setTotal] = React.useState(initialTotal)
  const [page, setPage] = React.useState(1)
  const [search, setSearch] = React.useState("")
  const [limit, setLimit] = React.useState<number>(DEFAULT_PAGE_SIZE)
  const [sort, setSort] = React.useState<{
    field: string
    direction: "asc" | "desc"
  } | null>(null)
  const [visibleColumns, setVisibleColumns] = React.useState<string[]>(() =>
    config.key === "attendances" ? [...ATTENDANCE_COLUMNS] : config.columns
  )
  const [showTotals, setShowTotals] = React.useState(false)
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  const [filters, setFilters] = React.useState<Record<string, string>>({})
  const [filterDraft, setFilterDraft] = React.useState<Record<string, string>>(
    {}
  )
  const [filterOpen, setFilterOpen] = React.useState(false)
  const [filterOptions, setFilterOptions] = React.useState<
    Record<string, { value: string; label: string }[]>
  >({})
  const [error, setError] = React.useState<string | null>(null)
  const [viewingPhoto, setViewingPhoto] = React.useState<ViewedPhoto | null>(null)
  const [editing, setEditing] = React.useState<EntityRow | null>(null)
  const [formOpen, setFormOpen] = React.useState(false)
  const [values, setValues] = React.useState<Record<string, unknown>>({})
  const [formRelationLabels, setFormRelationLabels] = React.useState<
    Record<string, string> | undefined
  >(undefined)
  const [numberingPreviews, setNumberingPreviews] =
    React.useState<NumberingPreviews>({})
  const [resolvedOwnerId, setResolvedOwnerId] = React.useState<string | null>(currentOwnerId ?? null)
  const [resolvedOwnerLabel, setResolvedOwnerLabel] = React.useState<string | null>(null)
  const [relationOptions, setRelationOptions] = React.useState<
    Record<string, { value: string; label: string }[]>
  >({})
  const [deleting, setDeleting] = React.useState<EntityRow | null>(null)
  const [convertTarget, setConvertTarget] = React.useState<"account" | "contact" | "opportunity" | null>(null)
  const [convertRow, setConvertRow] = React.useState<EntityRow | null>(null)
  const [convertValues, setConvertValues] = React.useState<Record<string, unknown>>({})
  const [convertRelationOptions, setConvertRelationOptions] = React.useState<Record<string, { value: string; label: string }[]>>({})
  const [convertRelationLabels, setConvertRelationLabels] = React.useState<Record<string, string>>({})
  const [definitionsGroup, setDefinitionsGroup] = React.useState<EntityRow | null>(null)
  const [definitionRows, setDefinitionRows] = React.useState<Array<{ id?: string; alt_qty: string; alt_uom_id: string; base_qty: string; base_uom_id: string }>>([])
  const [uomOptions, setUomOptions] = React.useState<Array<{ value: string; label: string }>>([])
  const [pending, startTransition] = React.useTransition()
  const router = useRouter()
  const formRequestRef = React.useRef(0)

  const kanbanGroupBy = kanbanConfig?.groupBy ?? "status"
  const kanbanGroupField = kanbanConfig
    ? config.fields.find((field) => field.name === kanbanGroupBy)
    : undefined
  const kanbanLoadKey =
    kanbanConfig &&
      viewMode === "kanban" &&
      !kanbanConfig.columns?.length &&
      kanbanGroupField &&
      (kanbanGroupField.type === "relation" || Boolean(kanbanGroupField.masterDataType))
      ? `${config.key}:${kanbanGroupField.name}`
      : null
  const loadingKanbanColumns = Boolean(kanbanLoadKey && loadedKanbanKey !== kanbanLoadKey)

  // Load Kanban column options lazily when grouping by a relation or master-data field.
  React.useEffect(() => {
    if (!kanbanLoadKey || !kanbanGroupField) return

    let cancelled = false
    const loader = kanbanGroupField.masterDataType
      ? fetchMasterDataOptions(kanbanGroupField.masterDataType)
      : fetchRelationOptions(config.key, kanbanGroupField.name)

    void loader
      .then((res) => {
        if (!cancelled) {
          setKanbanColumnOptions(res.options ?? [])
          setLoadedKanbanKey(kanbanLoadKey)
        }
      })
      .catch(() => {
        if (!cancelled) setLoadedKanbanKey(kanbanLoadKey)
      })

    return () => {
      cancelled = true
    }
  }, [kanbanLoadKey, kanbanGroupField, config.key])

  // Product-aware UOM filtering for price list items (v2: from UOM group definitions).
  React.useEffect(() => {
    if (config.key !== "price_list_items") return
    const productId = String(values.product_id ?? "")
    if (!productId) return
    let cancelled = false
    void fetchProductUomsAction(productId, "all").then((res) => {
      if (cancelled) return
      setRelationOptions((current) => ({ ...current, uom_id: res.options ?? [] }))
    })
    return () => { cancelled = true }
  }, [config.key, values.product_id])

  // Product form: Default UOM must come from selected UOM Group definitions.
  React.useEffect(() => {
    if (config.key !== "products") return
    const groupId = String(values.uom_group_id ?? "")
    if (!groupId) {
      setRelationOptions((current) => ({ ...current, default_uom_id: [] }))
      return
    }
    let cancelled = false
    void fetchUomGroupUomsAction(groupId).then((res) => {
      if (cancelled) return
      const options = res.options ?? []
      setRelationOptions((current) => ({ ...current, default_uom_id: options }))
      setValues((current) => {
        const currentUom = String(current.default_uom_id ?? "")
        if (currentUom && options.some((o) => o.value === currentUom)) return current
        return { ...current, default_uom_id: options[0]?.value ?? "" }
      })
    })
    return () => { cancelled = true }
  }, [config.key, values.uom_group_id])

  const childCount = childEntitiesFor(config.key).length
  const pageCount = Math.max(1, Math.ceil(total / limit))
  const activeFilterCount = Object.values(filters).filter(Boolean).length
  const hasCriteria = search.trim() !== "" || activeFilterCount > 0
  const filterableFields = config.fields.filter(
    (field) => field.type !== "json"
  )
  const showActions =
    canUpdate ||
    canDelete ||
    config.key === "employees" ||
    config.key === "attendances" ||
    childCount > 0
  const allColumns = React.useMemo(
    () => [
      ...new Set([
        ...config.columns,
        ...config.fields.map((field) => field.name),
        ...(config.key === "attendances" ? ATTENDANCE_COLUMNS : []),
      ]),
    ],
    [config]
  )
  const displayRows = React.useMemo(
    () => (config.key === "attendances" ? groupAttendanceRows(rows) : rows),
    [config.key, rows]
  )
  const numericColumns = visibleColumns.filter(
    (column) => config.fields.find((field) => field.name === column)?.type === "number"
  )
  const firstResult = total === 0 ? 0 : (page - 1) * limit + 1
  const lastResult = Math.min(page * limit, total)
  const pageNumbers = React.useMemo(() => {
    const start = Math.max(1, Math.min(page - 2, Math.max(1, pageCount - 4)))
    return Array.from({ length: Math.min(5, pageCount) }, (_, index) => start + index)
  }, [page, pageCount])

  function refresh(
    nextPage = page,
    nextSearch = search,
    nextLimit = limit,
    nextFilters = filters,
    nextSort = sort
  ) {
    startTransition(async () => {
      toast.loading("Loading records...", { id: "entity-rows" })
      const result = await fetchEntities(
        config.key,
        nextPage,
        nextSearch,
        "all",
        nextLimit,
        nextFilters,
        nextSort ?? undefined
      )
      toast.dismiss("entity-rows")
      if (result.error) {
        toast.error(result.error)
        setError(result.error)
        return
      }
      setError(null)
      setRows(result.rows)
      setTotal(result.total)
      setPage(nextPage)
    })
  }

  React.useEffect(() => {
    let active = true
    if (config.fields.some((field) => field.autoGenerated)) {
      fetchNumberingPreviewsAction().then((result) => {
        if (active) setNumberingPreviews(result.previews)
      })
    }
    if (!currentOwnerId) {
      fetchCurrentOwnerIdAction()
        .then((result) => {
          console.log("[owner] client received", result)
          if (!active) return
          setResolvedOwnerId(result.ownerId)
          setResolvedOwnerLabel(result.ownerLabel ?? null)
          if (result.ownerId) {
            setValues((current) =>
              current && !current.owner_id ? { ...current, owner_id: result.ownerId as string } : current,
            )
            setConvertValues((current) =>
              current && !current.owner_id ? { ...current, owner_id: result.ownerId as string } : current,
            )
          }
          if (result.ownerLabel) {
            setFormRelationLabels((current) => ({ ...(current ?? {}), owner_id: result.ownerLabel as string }))
            setConvertRelationLabels((current) => ({ ...(current ?? {}), owner_id: result.ownerLabel as string }))
          }
        })
        .catch((err) => console.error("[owner] client fetch failed", err))
    }
    return () => {
      active = false
    }
  }, [config, currentOwnerId])

  function openForm(row: EntityRow | null) {
    const requestId = ++formRequestRef.current
    setEditing(row)
    setFormRelationLabels(row?.__labels)
    const initial = initialFormValues(config, row, numberingPreviews)
    if (!row && resolvedOwnerId && config.fields.some((field) => field.name === "owner_id")) {
      initial.owner_id = resolvedOwnerId
      if (resolvedOwnerLabel) {
        setFormRelationLabels((current) => ({ ...(current ?? {}), owner_id: resolvedOwnerLabel }))
      }
    }
    setValues(initial)
    setError(null)

    const relationFields = config.fields.filter(
      (field) => field.type === "relation" && !field.searchable
    )
    const autoFields = config.fields.filter((field) => field.autoGenerated)
    const needsPreview = Boolean(!row && autoFields.length)

    if (relationFields.length || needsPreview) {
      startTransition(async () => {
        if (relationFields.length) {
          toast.loading("Loading form options...", { id: "form-options" })
        }
        const [results, previewResult] = await Promise.all([
          relationFields.length
            ? Promise.all(
              relationFields.map((field) =>
                fetchRelationOptions(config.key, field.name)
              )
            )
            : Promise.resolve([]),
          needsPreview
            ? fetchNumberingPreviewsAction()
            : Promise.resolve(null),
        ])
        if (relationFields.length) {
          toast.dismiss("form-options")
          const nextOptions = Object.fromEntries(
            relationFields.map((field, index) => [
              field.name,
              results[index]?.options ?? [],
            ])
          )
          // For products, Default UOM options come only from selected UOM Group definitions.
          if (config.key === "products") {
            nextOptions.default_uom_id = []
          }
          setRelationOptions(nextOptions)
        }
        if (previewResult && formRequestRef.current === requestId) {
          setNumberingPreviews(previewResult.previews)
          if (!row) {
            setValues((current) => {
              const next = { ...current }
              for (const field of autoFields) {
                const preview = numberingPreviewFor(
                  previewResult.previews,
                  config.table,
                  field.name
                )
                if (preview) next[field.name] = preview
              }
              return next
            })
          }
        }
      })
    }

    setFormOpen(true)
  }

  function openDuplicate(row: EntityRow) {
    const requestId = ++formRequestRef.current
    setEditing(null)
    setFormRelationLabels(row.__labels)
    const next = initialFormValues(config, row, numberingPreviews)
    if (resolvedOwnerId && config.fields.some((field) => field.name === "owner_id")) {
      next.owner_id = resolvedOwnerId
      if (resolvedOwnerLabel) {
        setFormRelationLabels((current) => ({ ...(current ?? {}), owner_id: resolvedOwnerLabel }))
      }
    }
    for (const field of config.fields) {
      if (!field.autoGenerated) continue
      const preview = numberingPreviewFor(numberingPreviews, config.table, field.name)
      if (preview) next[field.name] = preview
      else delete next[field.name]
    }
    setValues(next)
    setError(null)

    const relationFields = config.fields.filter(
      (field) => field.type === "relation" && !field.searchable
    )
    const autoFields = config.fields.filter((field) => field.autoGenerated)
    const needsPreview = autoFields.length > 0

    if (relationFields.length || needsPreview) {
      startTransition(async () => {
        if (relationFields.length) {
          toast.loading("Loading form options...", { id: "form-options" })
        }
        const [results, previewResult] = await Promise.all([
          relationFields.length
            ? Promise.all(
              relationFields.map((field) =>
                fetchRelationOptions(config.key, field.name)
              )
            )
            : Promise.resolve([]),
          needsPreview
            ? fetchNumberingPreviewsAction()
            : Promise.resolve(null),
        ])
        if (relationFields.length) {
          toast.dismiss("form-options")
          const nextOptions = Object.fromEntries(
            relationFields.map((field, index) => [
              field.name,
              results[index]?.options ?? [],
            ])
          )
          // For products, Default UOM options come only from selected UOM Group definitions.
          if (config.key === "products") {
            nextOptions.default_uom_id = []
          }
          setRelationOptions(nextOptions)
        }
        if (previewResult && formRequestRef.current === requestId) {
          setNumberingPreviews(previewResult.previews)
          setValues((current) => {
            const updated = { ...current }
            for (const field of autoFields) {
              const preview = numberingPreviewFor(
                previewResult.previews,
                config.table,
                field.name
              )
              if (preview) updated[field.name] = preview
            }
            return updated
          })
        }
      })
    }

    setFormOpen(true)
  }

  async function openUomGroupDefinitions(row: EntityRow) {
    if (!row.id) return
    setError(null)
    toast.loading("Loading UOM definitions...", { id: "uom-defs" })
    const [defsRes, optsRes] = await Promise.all([
      fetchUomGroupDefinitionsAction(String(row.id)),
      fetchRelationOptions("uom_group_definitions", "alt_uom_id"),
    ])
    toast.dismiss("uom-defs")
    setUomOptions(optsRes.options ?? [])
    const rows = ((defsRes.rows ?? []) as Array<any>).map((r) => ({
      id: String(r.id),
      alt_qty: String(r.alt_qty ?? ""),
      alt_uom_id: String(r.alt_uom_id ?? ""),
      base_qty: String(r.base_qty ?? ""),
      base_uom_id: String(r.base_uom_id ?? ""),
    }))
    setDefinitionRows(rows.length ? rows : [{ alt_qty: "1", alt_uom_id: "", base_qty: "1", base_uom_id: "" }])
    setDefinitionsGroup(row)
  }

  function updateDefinitionRow(index: number, key: "alt_qty" | "alt_uom_id" | "base_qty" | "base_uom_id", value: string) {
    setDefinitionRows((current) => current.map((r, i) => (i === index ? { ...r, [key]: value } : r)))
  }

  function addDefinitionRow() {
    setDefinitionRows((current) => [...current, { alt_qty: "1", alt_uom_id: "", base_qty: "1", base_uom_id: "" }])
  }

  function removeDefinitionRow(index: number) {
    setDefinitionRows((current) => (current.length === 1 ? [] : current.filter((_, i) => i !== index)))
  }

  async function saveDefinitions() {
    if (!definitionsGroup?.id) return
    setError(null)
    startTransition(async () => {
      const payload = definitionRows
        .filter((r) => r.alt_uom_id || r.base_uom_id || r.alt_qty || r.base_qty)
        .map((r) => ({
          id: r.id,
          alt_qty: Number(r.alt_qty),
          alt_uom_id: r.alt_uom_id,
          base_qty: Number(r.base_qty),
          base_uom_id: r.base_uom_id,
        }))
      const res = await saveUomGroupDefinitionsAction(String(definitionsGroup.id), payload)
      if (!res.ok) {
        setError(res.error ?? "Could not save UOM group definitions.")
        return
      }
      toast.success("UOM group definitions saved.")
      setDefinitionsGroup(null)
      setDefinitionRows([])
    })
  }

  function openConvertDialog(
    row: EntityRow,
    target: "account" | "contact" | "opportunity",
  ) {
    const leadConfig = getEntity("leads")
    const targetKey = target === "account" ? "accounts" : target === "contact" ? "contacts" : "opportunities"
    const targetConfig = getEntity(targetKey)
    if (!leadConfig || !targetConfig) return

    const mapped = mapValues(row as Record<string, unknown>, leadConfig, targetConfig)
    const initial = initialFormValues(targetConfig, null, numberingPreviews)
    const nextValues: Record<string, unknown> = { ...initial }

    for (const field of targetConfig.fields) {
      if (field.readOnly || field.autoGenerated) continue
      const mappedValue = mapped[field.name]
      if (mappedValue !== undefined && mappedValue !== null && mappedValue !== "") {
        nextValues[field.name] = String(mappedValue)
      }
    }

    if (target === "account") {
      const company = String(row.company || [row.first_name, row.last_name].filter(Boolean).join(" ") || "")
      if (!nextValues.name) nextValues.name = company
      if (!nextValues.legal_name) nextValues.legal_name = String(nextValues.name || company)
      if (currentOwnerId && targetConfig.fields.some((field) => field.name === "owner_id")) nextValues.owner_id = resolvedOwnerId
      else if (!nextValues.owner_id && row.owner_id) nextValues.owner_id = String(row.owner_id)
    }
    if (target === "contact") {
      if (!nextValues.first_name && row.first_name) nextValues.first_name = String(row.first_name)
      if (!nextValues.last_name && row.last_name) nextValues.last_name = String(row.last_name)
      if (!nextValues.email && row.email) nextValues.email = String(row.email)
      if (!nextValues.phone && row.phone) nextValues.phone = String(row.phone)
      if (row.converted_account_id && !nextValues.account_id) nextValues.account_id = String(row.converted_account_id)
    }
    if (target === "opportunity") {
      const company = String(row.company || [row.first_name, row.last_name].filter(Boolean).join(" ") || "Lead")
      if (!nextValues.opportunity_name) nextValues.opportunity_name = company + " Opportunity"
      if (!nextValues.account_id && row.converted_account_id) nextValues.account_id = String(row.converted_account_id)
      if (currentOwnerId && targetConfig.fields.some((field) => field.name === "owner_id")) nextValues.owner_id = resolvedOwnerId
      else if (!nextValues.owner_id && row.owner_id) nextValues.owner_id = String(row.owner_id)
      if (!nextValues.source_id && row.source_id) nextValues.source_id = String(row.source_id)
    }

    if (currentOwnerId && targetConfig.fields.some((field) => field.name === "owner_id")) {
      nextValues.owner_id = resolvedOwnerId
    }

    setConvertTarget(target)
    setConvertRow(row)
    setConvertValues(nextValues)
    setConvertRelationOptions({})
    setConvertRelationLabels((row.__labels as Record<string, string>) ?? {})
    setError(null)

    const relationFields = targetConfig.fields.filter((field) => field.type === "relation" && !field.searchable)
    if (relationFields.length) {
      startTransition(async () => {
        toast.loading("Loading form options...", { id: "convert-options" })
        const results = await Promise.all(relationFields.map((field) => fetchRelationOptions(targetKey, field.name)))
        toast.dismiss("convert-options")
        setConvertRelationOptions(Object.fromEntries(relationFields.map((field, index) => [field.name, results[index]?.options ?? []])))
      })
    }
  }

  function submitConvert() {
    if (!convertRow?.id || !convertTarget) return
    const label = convertTarget === "account" ? "Account" : convertTarget === "contact" ? "Contact" : "Opportunity"
    startTransition(async () => {
      toast.loading("Converting lead...", { id: "lead-convert" })
      const result = await convertLeadEntityAction({
        leadId: String(convertRow.id),
        target: convertTarget,
        values: convertValues,
      })
      toast.dismiss("lead-convert")
      if (!result.ok) {
        toast.error(result.error ?? "Could not convert lead.")
        return
      }
      toast.success(label + " created from lead.")
      setConvertTarget(null)
      setConvertRow(null)
      setConvertValues({})
      refresh(page)
    })
  }

  function save() {
    startTransition(async () => {
      toast.loading("Saving record...", { id: "entity-save" })
      try {
        const result = await saveEntityAction(
          config.key,
          editing?.id ?? null,
          values
        )
        toast.dismiss("entity-save")
        if (!result.ok) {
          toast.error(result.error ?? "Could not save this record.")
          setError(result.error ?? "Could not save this record.")
          return
        }
        toast.success(`${config.singular} saved.`)
        setFormOpen(false)
        refresh(page)
      } catch (caught) {
        toast.dismiss("entity-save")
        const message =
          caught instanceof Error ? caught.message : "Could not save this record."
        toast.error(message)
        setError(message)
      }
    })
  }

  function moveKanbanCard(row: EntityRow, nextValue: string) {
    if (!kanbanConfig || !row.id) return
    const groupBy = kanbanConfig.groupBy ?? "status"
    const groupField = config.fields.find((field) => field.name === groupBy)
    const targetLabel =
      groupField?.type === "relation"
        ? (kanbanColumnOptions.find((opt) => opt.value === nextValue)?.label ??
          kanbanConfig.columns?.find((opt) => opt.value === nextValue)?.label)
        : undefined

    const previousRows = rows
    setError(null)
    setRows((current) =>
      current.map((item) => {
        if (item.id !== row.id) return item
        const nextLabels =
          targetLabel !== undefined
            ? { ...(item.__labels ?? {}), [groupBy]: targetLabel }
            : item.__labels
        return {
          ...item,
          [groupBy]: nextValue,
          ...(nextLabels ? { __labels: nextLabels } : {}),
        }
      })
    )

    startTransition(async () => {
      toast.loading(`Updating ${config.singular.toLowerCase()}...`, { id: "kanban-move" })
      try {
        const result = await saveEntityAction(config.key, String(row.id), {
          [groupBy]: nextValue,
        })
        toast.dismiss("kanban-move")
        if (!result.ok) {
          setRows(previousRows)
          toast.error(result.error ?? `Could not move this ${config.singular.toLowerCase()}.`)
          setError(result.error ?? `Could not move this ${config.singular.toLowerCase()}.`)
          return
        }
        toast.success(`${config.singular} updated.`)
      } catch (caught) {
        toast.dismiss("kanban-move")
        setRows(previousRows)
        const message =
          caught instanceof Error
            ? caught.message
            : `Could not move this ${config.singular.toLowerCase()}.`
        toast.error(message)
        setError(message)
      }
    })
  }

  function remove() {
    if (!deleting?.id) return
    startTransition(async () => {
      toast.loading("Deleting record...", { id: "entity-delete" })
      const result = await deleteEntityAction(config.key, String(deleting.id))
      toast.dismiss("entity-delete")
      if (!result.ok) {
        toast.error(result.error ?? "Could not delete this record.")
        setError(result.error ?? "Could not delete this record.")
        return
      }
      toast.success(`${config.singular} deleted.`)
      setDeleting(null)
      refresh(page)
    })
  }

  const filterSelectClass =
    "h-8 w-full min-w-0 rounded-none border border-input bg-transparent px-2 text-xs outline-none focus-visible:ring-1 focus-visible:ring-ring dark:bg-input/30"

  function openFilters() {
    setFilterDraft({ ...filters })
    setFilterOpen(true)

    const optionFields = filterableFields.filter(
      (field) => field.type === "relation" || field.masterDataType
    )
    if (optionFields.length) {
      startTransition(async () => {
        toast.loading("Loading filter options...", { id: "filter-options" })
        const results = await Promise.all(
          optionFields.map((field) =>
            field.masterDataType
              ? fetchMasterDataOptions(field.masterDataType)
              : fetchRelationOptions(config.key, field.name)
          )
        )
        toast.dismiss("filter-options")
        setFilterOptions(
          Object.fromEntries(
            optionFields.map((field, index) => [
              field.name,
              results[index].options ?? [],
            ])
          )
        )
      })
    }
  }

  function applyFilters() {
    const next = Object.fromEntries(
      Object.entries(filterDraft).filter(([, value]) => value !== "")
    )
    setFilters(next)
    setFilterOpen(false)
    refresh(1, search, limit, next)
  }

  function clearFilters() {
    setFilterDraft({})
    setFilters({})
    setFilterOpen(false)
    refresh(1, search, limit, {})
  }

  function clearSearchAndFilters() {
    setSearch("")
    setFilterDraft({})
    setFilters({})
    refresh(1, "", limit, {})
  }

  function renderFilterControl(field: FieldDef) {
    const value = filterDraft[field.name] ?? ""
    const change = (next: string) =>
      setFilterDraft((current) => ({ ...current, [field.name]: next }))
    const id = `filter-${field.name}`
    const label = fieldDisplayLabel(field)

    if (
      field.type === "select" ||
      field.type === "relation" ||
      field.type === "checkbox" ||
      field.masterDataType
    ) {
      const options =
        field.type === "checkbox"
          ? [
            { value: "true", label: "Yes" },
            { value: "false", label: "No" },
          ]
          : field.masterDataType || field.type === "relation"
            ? (filterOptions[field.name] ?? [])
            : (field.options ?? [])
      const missing =
        Boolean(value) && !options.some((option) => option.value === value)

      return (
        <select
          id={id}
          value={value}
          onChange={(event) => change(event.target.value)}
          className={filterSelectClass}
          aria-label={`Filter by ${label}`}
        >
          <option value="">Any</option>
          {missing ? <option value={value}>Selected</option> : null}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )
    }

    const inputType =
      field.type === "number"
        ? "number"
        : field.type === "date" || field.type === "datetime"
          ? "date"
          : "text"

    return (
      <Input
        id={id}
        type={inputType}
        value={value}
        onChange={(event) => change(event.target.value)}
        placeholder="Any"
      />
    )
  }

  function changeSort(
    field: string,
    direction: "asc" | "desc" | "clear"
  ) {
    const next = direction === "clear" ? null : { field, direction }
    setSort(next)
    // "Time In" is stored on the event row as occurred_at; the paired view
    // column itself has no database equivalent.
    const serverSort =
      config.key === "attendances" && next && field === "time_in"
        ? { ...next, field: "occurred_at" }
        : next
    refresh(1, search, limit, filters, serverSort)
  }

  function toggleColumn(column: string) {
    setVisibleColumns((current) => {
      if (current.includes(column)) {
        return current.length > 1 ? current.filter((item) => item !== column) : current
      }
      return allColumns.filter(
        (item) => current.includes(item) || item === column
      )
    })
  }

  function exportCsv() {
    const escape = (value: unknown) => {
      const text = value === null || value === undefined ? "" : String(value)
      return `"${text.replace(/"/g, '""')}"`
    }
    const header = visibleColumns.map((column) =>
      escape(
        columnLabel(
          config,
          column,
          config.fields.find((field) => field.name === column)
        )
      )
    )
    const lines = [
      header.join(","),
      ...displayRows.map((row) =>
        visibleColumns
          .map((column) => {
            const value = cellValue(
              config,
              row,
              column,
              config.fields.find((item) => item.name === column)
            )
            return escape(value === "-" ? "" : value)
          })
          .join(",")
      ),
    ]
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
      type: "text/csv;charset=utf-8",
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `${config.key}-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="flex min-h-[calc(100svh-12rem)] flex-col rounded-lg border bg-card shadow-sm">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b bg-card p-3">
        <form
          onSubmit={(event) => {
            event.preventDefault()
            refresh(1, search)
          }}
          className="min-w-48 flex-1"
        >
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => {
                const next = event.target.value
                setSearch(next)
                if (next === "" && search !== "") refresh(1, "")
              }}
              placeholder={`Search ${config.title.toLowerCase()}...`}
              className="h-7 pl-8 text-xs"
              aria-label={`Search ${config.title}`}
            />
          </div>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          {kanbanConfig ? (
            <div
              role="group"
              aria-label="View mode"
              className="inline-flex items-center rounded-md border border-input bg-muted/30 p-0.5"
            >
              <Button
                type="button"
                variant={viewMode === "table" ? "secondary" : "ghost"}
                size="xs"
                onClick={() => setViewMode("table")}
                aria-pressed={viewMode === "table"}
                className="h-6 gap-1 px-2 text-xs"
              >
                <Table2Icon className="size-3.5" />
                Table
              </Button>
              <Button
                type="button"
                variant={viewMode === "kanban" ? "secondary" : "ghost"}
                size="xs"
                onClick={() => setViewMode("kanban")}
                aria-pressed={viewMode === "kanban"}
                className="h-6 gap-1 px-2 text-xs"
              >
                <KanbanIcon className="size-3.5" />
                Kanban
              </Button>
            </div>
          ) : null}

          <Button
            variant="outline"
            size="sm"
            onClick={openFilters}
            disabled={pending}
          >
            <FilterIcon />
            Filter{activeFilterCount ? ` (${activeFilterCount})` : ""}
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="outline" size="sm" />}
            >
              <Columns3Icon />
              Columns
              <ChevronDownIcon className="size-3" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuLabel>Visible columns</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {allColumns.map((column) => (
                <DropdownMenuCheckboxItem
                  key={column}
                  checked={visibleColumns.includes(column)}
                  onCheckedChange={() => toggleColumn(column)}
                >
                  {columnLabel(
                    config,
                    column,
                    config.fields.find((field) => field.name === column)
                  )}
                </DropdownMenuCheckboxItem>
              ))}
              {numericColumns.length ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuCheckboxItem
                    checked={showTotals}
                    onCheckedChange={(checked) => setShowTotals(checked)}
                  >
                    Show totals
                  </DropdownMenuCheckboxItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            variant="outline"
            size="sm"
            onClick={exportCsv}
            disabled={rows.length === 0}
          >
            <DownloadIcon />
            Export
          </Button>

          {canCreate ? (
            <Button
              size="sm"
              onClick={() =>
                config.key === "employees"
                  ? router.push("/employees/new")
                  : config.key === "accounts"
                    ? router.push("/accounts/new")
                    : config.key === "orders"
                      ? router.push("/orders/new")
                      : openForm(null)
              }
            >
              <PlusIcon />
              Create New
            </Button>
          ) : null}
        </div>
      </div>

      {error ? <FormError message={error} className="m-3" /> : null}

      {rows.length === 0 ? (
        <div className="flex min-h-0 flex-1 items-center justify-center">
          {hasCriteria ? (
            <EmptyState
              icon={SearchIcon}
              title={`No matching ${config.title.toLowerCase()}`}
              description="Nothing matched your search or filters. Try different criteria, or clear them to see all records."
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={clearSearchAndFilters}
                  disabled={pending}
                >
                  Clear search and filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              title={`No ${config.title.toLowerCase()} yet`}
              description={
                canCreate
                  ? `Create the first ${config.singular.toLowerCase()} to start using this module.`
                  : config.key === "location_pings"
                    ? "No location pings have been recorded yet."
                    : `Nothing is visible to your role in ${config.title} yet.`
              }
            />
          )}
        </div>
      ) : kanbanConfig && viewMode === "kanban" ? (
        <EntityKanban
          config={config}
          rows={displayRows}
          visibleColumns={visibleColumns}
          kanbanConfig={kanbanConfig}
          columnOptions={kanbanColumnOptions}
          loadingColumns={loadingKanbanColumns}
          canUpdate={canUpdate}
          canDelete={canDelete}
          childCount={childCount}
          pending={pending}
          getCellValue={(row, column, field) => cellValue(config, row, column, field)}
          getColumnLabel={(column, field) => columnLabel(config, column, field)}
          getStatusVariant={statusVariant}
          onEdit={(row) =>
            config.key === "employees" && row.id
              ? router.push(`/employees/${row.id}/edit`)
              : openForm(row)
          }
          onDelete={(row) => setDeleting(row)}
          onMove={moveKanbanCard}
        />
      ) : (
        <div className="min-h-0 flex-1 overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b bg-muted/40 text-left">
                {visibleColumns.map((column, columnIndex) => {
                  const field = config.fields.find(
                    (item) => item.name === column
                  )
                  const active = sort?.field === column
                  return (
                    <th
                      key={column}
                      className={cn(
                        "px-3 py-2 text-[10px] font-medium tracking-wide whitespace-nowrap text-muted-foreground uppercase",
                        columnIndex === 0 && "sticky left-0 z-20 bg-muted/40"
                      )}
                    >
                      <DropdownMenu>
                        <DropdownMenuTrigger className="flex items-center gap-1 outline-none hover:text-foreground data-popup-open:text-foreground">
                          {columnLabel(config, column, field)}
                          {active ? (
                            sort.direction === "asc" ? (
                              <ArrowUpIcon className="size-3" />
                            ) : (
                              <ArrowDownIcon className="size-3" />
                            )
                          ) : (
                            <ArrowUpDownIcon className="size-3 opacity-50" />
                          )}
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-40">
                          <DropdownMenuItem onClick={() => changeSort(column, "asc")}>
                            <ArrowUpIcon />
                            Ascending
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => changeSort(column, "desc")}>
                            <ArrowDownIcon />
                            Descending
                          </DropdownMenuItem>
                          {active ? (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => changeSort(column, "clear")}
                              >
                                Clear sort
                              </DropdownMenuItem>
                            </>
                          ) : null}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </th>
                  )
                })}
                {showActions ? (
                  <th className="px-3 py-2 text-right text-[10px] font-medium tracking-wide whitespace-nowrap text-muted-foreground uppercase">
                    Actions
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {displayRows.map((row, index) => {
                const rowId = String(row.id ?? index)
                const selected = selectedId === rowId
                const attendance =
                  config.key === "attendances"
                    ? (row.__attendance as AttendanceGroup | undefined)
                    : undefined
                const rowPhoto = photoUrl(row.photo)
                const inPhoto = photoUrl(attendance?.in?.photo ?? row.photo_in)
                const outPhoto = photoUrl(attendance?.out?.photo ?? row.photo_out)
                const rowViewPhoto = inPhoto
                  ? { url: inPhoto, label: "Time in photo" }
                  : outPhoto
                    ? { url: outPhoto, label: "Time out photo" }
                    : null
                return (
                  <tr
                    key={rowId}
                    onClick={() => setSelectedId(selected ? null : rowId)}
                    className={cn(
                      "group border-b transition-colors last:border-b-0",
                      selected ? "bg-primary/5" : "hover:bg-muted/30"
                    )}
                  >
                    {visibleColumns.map((column, columnIndex) => {
                      const field = config.fields.find(
                        (item) => item.name === column
                      )
                      const value = cellValue(config, row, column, field)
                      const text = String(value)
                      const withAvatar =
                        column === "full_name" || column === "manager_id"
                      const isConversionColumn =
                        config.key === "leads" &&
                        (column === "converted_opportunity" ||
                          column === "converted_contact" ||
                          column === "converted_account")

                      return (
                        <td
                          key={column}
                          className={cn(
                            "px-3 py-2 align-top tabular-nums",
                            columnIndex === 0 && "sticky left-0 z-10",
                            columnIndex === 0 &&
                            (selected
                              ? "bg-primary/5"
                              : "bg-card group-hover:bg-muted/30")
                          )}
                        >
                          {isConversionColumn ? (
                            row[column] ? (
                              <span className="inline-flex items-center gap-1 text-emerald-600" title="Converted">
                                <CheckIcon className="size-4" />
                                <span className="sr-only">Converted</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-muted-foreground" title="Not converted">
                                <XIcon className="size-4" />
                                <span className="sr-only">Not converted</span>
                              </span>
                            )
                          ) : field?.name === "status" && value !== "-" ? (
                            <Badge
                              variant={statusVariant(value)}
                              className="rounded-full"
                            >
                              {text}
                            </Badge>
                          ) : config.key === "attendances" &&
                            (column === "photos" || column === "photo") ? (
                            <div className="flex items-center gap-2">
                              {(
                                [
                                  ["Time in", inPhoto],
                                  ["Time out", outPhoto],
                                ] as const
                              ).map(([label, url]) =>
                                url ? (
                                  <PhotoThumbnail
                                    key={label}
                                    url={url}
                                    label={`${label} photo`}
                                    onOpen={() =>
                                      setViewingPhoto(
                                        attendancePhotoView(inPhoto, outPhoto)
                                      )
                                    }
                                  />
                                ) : (
                                  <span
                                    key={label}
                                    title={`No ${label.toLowerCase()} photo`}
                                    className="inline-flex size-6 items-center justify-center rounded border border-dashed text-[10px] text-muted-foreground"
                                  >
                                    -
                                  </span>
                                )
                              )}
                            </div>
                          ) : column === "photo" ? (
                            <div className="flex items-center gap-1">
                              {rowPhoto ? (
                                <PhotoThumbnail
                                  url={rowPhoto}
                                  label="Attendance photo"
                                  onOpen={(photo) =>
                                    setViewingPhoto(singlePhotoView(photo))
                                  }
                                />
                              ) : (
                                <span
                                  title="No attendance photo"
                                  className="inline-flex size-6 items-center justify-center rounded border border-dashed text-[10px] text-muted-foreground"
                                >
                                  -
                                </span>
                              )}
                            </div>
                          ) : withAvatar && value !== "-" ? (
                            <span className="inline-flex max-w-56 items-center gap-2">
                              <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[9px] font-medium text-muted-foreground">
                                {initials(text)}
                              </span>
                              <span className="truncate" title={text}>
                                {text}
                              </span>
                            </span>
                          ) : (
                            <span className="block max-w-64 truncate" title={text}>
                              {value}
                            </span>
                          )}
                        </td>
                      )
                    })}
                    {showActions ? (
                      <td
                        className="px-3 py-2 text-right whitespace-nowrap"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <TooltipProvider>
                          {rowViewPhoto ? (
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              onClick={() =>
                                setViewingPhoto(
                                  config.key === "attendances"
                                    ? attendancePhotoView(inPhoto, outPhoto)
                                    : singlePhotoView(rowViewPhoto)
                                )
                              }
                              aria-label="View attendance photo"
                            >
                              <EyeIcon />
                            </Button>
                          ) : null}
                          {config.key === "employees" && row.id ? (
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <Link
                                    href={`/employees/201/${row.id}`}
                                    aria-label="View 201 file"
                                    className="inline-flex size-7 items-center justify-center border border-transparent text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                  />
                                }
                              >
                                <FileTextIcon className="size-3.5" />
                              </TooltipTrigger>
                              <TooltipContent>View 201 file</TooltipContent>
                            </Tooltip>
                          ) : null}
                          {childCount > 0 && row.id ? (
                            config.key === "employees" ? (
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <Link
                                      href={`/${config.module}/${config.key}/${row.id}`}
                                      aria-label="Manage employee details"
                                      className="inline-flex size-7 items-center justify-center border border-transparent text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                    />
                                  }
                                >
                                  <LayersIcon className="size-3.5" />
                                </TooltipTrigger>
                                <TooltipContent>Manage employee details</TooltipContent>
                              </Tooltip>
                            ) : (
                              <Link
                                href={`/${config.module}/${config.key}/${row.id}`}
                                aria-label="Manage related records"
                                className="inline-flex size-7 items-center justify-center border border-transparent text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                              >
                                <LayersIcon className="size-3.5" />
                              </Link>
                            )
                          ) : null}
                          {config.key === "uom_groups" ? (
                            <DropdownMenu>
                              <DropdownMenuTrigger
                                render={
                                  <Button
                                    variant="ghost"
                                    size="icon-xs"
                                    aria-label={`UOM group actions for ${String(row.name ?? row.code ?? row.id ?? "row")}`}
                                  />
                                }
                              >
                                <MoreHorizontalIcon />
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-56">
                                <DropdownMenuItem onClick={() => void openUomGroupDefinitions(row)}>
                                  UOM Group Definitions
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          ) : null}
                          {config.key === "leads" ? (
                            <DropdownMenu>
                              <DropdownMenuTrigger
                                render={
                                  <Button
                                    variant="ghost"
                                    size="icon-xs"
                                    aria-label={`Lead actions for ${String(
                                      row.first_name ?? row.company ?? row.id ?? "row",
                                    )}`}
                                  />
                                }
                              >
                                <MoreHorizontalIcon />
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-56">
                                {canUpdate && (!row.converted_account || !row.converted_contact || !row.converted_opportunity) ? (
                                  <>
                                    <DropdownMenuSub>
                                      <DropdownMenuSubTrigger>
                                        Convert to
                                      </DropdownMenuSubTrigger>
                                      <DropdownMenuSubContent>
                                        {!row.converted_opportunity ? (
                                          <DropdownMenuItem onClick={() => openConvertDialog(row, "opportunity")}>
                                            Opportunity
                                          </DropdownMenuItem>
                                        ) : null}
                                        {!row.converted_contact ? (
                                          <DropdownMenuItem onClick={() => openConvertDialog(row, "contact")}>
                                            Contact
                                          </DropdownMenuItem>
                                        ) : null}
                                        {!row.converted_account ? (
                                          <DropdownMenuItem onClick={() => openConvertDialog(row, "account")}>
                                            Account
                                          </DropdownMenuItem>
                                        ) : null}
                                      </DropdownMenuSubContent>
                                    </DropdownMenuSub>
                                    <DropdownMenuItem onClick={() => row.id && router.push(`/leads/${row.id}/convert`)}>
                                      Multi-conversion setup
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                  </>
                                ) : null}
                                {canCreate ? (
                                  <DropdownMenuItem onClick={() => openDuplicate(row)}>
                                    <CopyIcon />
                                    Duplicate
                                  </DropdownMenuItem>
                                ) : null}
                                {!canCreate && !((canUpdate && (!row.converted_account || !row.converted_contact || !row.converted_opportunity))) ? (
                                  <DropdownMenuItem disabled>No actions available</DropdownMenuItem>
                                ) : null}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          ) : null}
                          {canUpdate ? (
                            config.key === "employees" ? (
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <Button
                                      variant="ghost"
                                      size="icon-xs"
                                      onClick={() =>
                                        config.key === "employees" && row.id
                                          ? router.push(`/employees/${row.id}/edit`)
                                          : openForm(row)
                                      }
                                      aria-label="Edit employee"
                                    />
                                  }
                                >
                                  <PencilIcon />
                                </TooltipTrigger>
                                <TooltipContent>Edit employee</TooltipContent>
                              </Tooltip>
                            ) : (
                              <Button
                                variant="ghost"
                                size="icon-xs"
                                onClick={() => openForm(row)}
                                aria-label={`Edit ${config.singular}`}
                              >
                                <PencilIcon />
                              </Button>
                            )
                          ) : null}
                          {canDelete ? (
                            config.key === "employees" ? (
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <Button
                                      variant="ghost"
                                      size="icon-xs"
                                      onClick={() => setDeleting(row)}
                                      aria-label="Delete employee"
                                    />
                                  }
                                >
                                  <Trash2Icon />
                                </TooltipTrigger>
                                <TooltipContent>Delete employee</TooltipContent>
                              </Tooltip>
                            ) : (
                              <Button
                                variant="ghost"
                                size="icon-xs"
                                onClick={() => setDeleting(row)}
                                aria-label={`Delete ${config.singular}`}
                              >
                                <Trash2Icon />
                              </Button>
                            )
                          ) : null}
                        </TooltipProvider>
                      </td>
                    ) : null}
                  </tr>
                )
              })}
            </tbody>
            {numericColumns.length && showTotals ? (
              <tfoot className="border-t bg-muted/30">
                <tr>
                  {visibleColumns.map((column, columnIndex) => {
                    const isNumeric = numericColumns.includes(column)
                    const value = isNumeric
                      ? rows.reduce((sum, row) => {
                        const raw = Number(row[column])
                        return Number.isFinite(raw) ? sum + raw : sum
                      }, 0)
                      : null
                    return (
                      <td
                        key={column}
                        className={cn(
                          "px-3 py-2 font-medium",
                          columnIndex === 0 &&
                          "sticky left-0 z-10 bg-muted/30"
                        )}
                      >
                        {columnIndex === 0 ? "Totals" : isNumeric ? value : ""}
                      </td>
                    )
                  })}
                  {showActions ? <td /> : null}
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      )}

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t px-3 py-2 text-[11px] text-muted-foreground">
        <span className="tabular-nums">
          Showing {firstResult}-{lastResult} of {total} results
        </span>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon-xs"
              disabled={page <= 1 || pending}
              onClick={() => refresh(page - 1)}
              aria-label="Previous page"
            >
              <ChevronLeftIcon />
            </Button>
            {pageNumbers.map((number) => (
              <Button
                key={number}
                variant={number === page ? "default" : "outline"}
                size="xs"
                className="min-w-6"
                disabled={pending}
                onClick={() => refresh(number)}
                aria-label={`Page ${number}`}
              >
                {number}
              </Button>
            ))}
            <Button
              variant="ghost"
              size="icon-xs"
              disabled={page >= pageCount || pending}
              onClick={() => refresh(page + 1)}
              aria-label="Next page"
            >
              <ChevronRightIcon />
            </Button>
          </div>

          <label className="flex items-center gap-1.5">
            Rows per page
            <select
              value={limit}
              onChange={(event) => {
                const nextLimit = Number(event.target.value)
                setLimit(nextLimit)
                refresh(1, search, nextLimit)
              }}
              disabled={pending}
              className="h-7 rounded-none border border-input bg-transparent px-2 text-xs outline-none focus-visible:ring-1 focus-visible:ring-ring dark:bg-input/30"
              aria-label="Rows per page"
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <Drawer open={formOpen} onOpenChange={setFormOpen}>
        <DrawerContent className="gap-5 p-4 sm:max-w-xl">
          <DrawerHeader className="p-0 pr-8">
            <DrawerTitle>
              {editing ? `Edit ${config.singular}` : `New ${config.singular}`}
            </DrawerTitle>
            <DrawerDescription>
              Changes are scoped to your organization and written to the audit
              log.
            </DrawerDescription>
          </DrawerHeader>

          {error ? <FormError message={error} /> : null}

          <EntityForm
            config={config}
            values={values}
            relationOptions={relationOptions}
            relationLabels={editing?.__labels ?? formRelationLabels}
            isEditing={Boolean(editing)}
            onChange={(name, value) => {
              setValues((current) => ({ ...current, [name]: value }))
              if (config.key === "price_list_items" && name === "product_id") {
                if (!value) {
                  setRelationOptions((current) => ({ ...current, uom_id: [] }))
                  setValues((current) => ({ ...current, uom_id: "" }))
                  return
                }
                void fetchProductUomsAction(value, "all").then((res) => {
                  setRelationOptions((current) => ({ ...current, uom_id: res.options ?? [] }))
                  setValues((current) => {
                    const currentUom = String(current.uom_id ?? "")
                    const allowed = new Set((res.options ?? []).map((o) => o.value))
                    if (currentUom && allowed.has(currentUom)) return current
                    return { ...current, uom_id: res.defaultUomId ?? "" }
                  })
                })
              }
              if (config.key === "products" && name === "uom_group_id") {
                setValues((current) => ({ ...current, default_uom_id: "" }))
                if (!value) {
                  setRelationOptions((current) => ({ ...current, default_uom_id: [] }))
                  return
                }
                void fetchUomGroupUomsAction(value).then((res) => {
                  const options = res.options ?? []
                  setRelationOptions((current) => ({ ...current, default_uom_id: options }))
                  setValues((current) => {
                    const currentUom = String(current.default_uom_id ?? "")
                    if (currentUom && options.some((o) => o.value === currentUom)) return current
                    return { ...current, default_uom_id: options[0]?.value ?? "" }
                  })
                })
              }
            }}
          />

          <DrawerFooter className="p-0 pt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setFormOpen(false)}
            >
              Cancel
            </Button>
            <Button size="sm" onClick={save} disabled={pending}>
              {pending ? <LoaderCircleIcon className="animate-spin" /> : null}
              Save
            </Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>

      <Dialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              Delete this {config.singular.toLowerCase()}?
            </DialogTitle>
            <DialogDescription>
              This removes the record from your organization. The action is
              recorded in the audit log.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleting(null)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={remove}
              disabled={pending}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(definitionsGroup)} onOpenChange={(open) => { if (!open) { setDefinitionsGroup(null); setDefinitionRows([]) } }}>
        <DialogContent className="sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>UOM Group Definitions</DialogTitle>
            <DialogDescription>
              {definitionsGroup ? `Group: ${String(definitionsGroup.name ?? definitionsGroup.code ?? "")}` : "Define conversions for this UOM group."}
            </DialogDescription>
          </DialogHeader>

          <div className="overflow-x-auto border">
            <table className="w-full text-xs">
              <thead className="bg-muted/40">
                <tr className="border-b">
                  <th className="px-2 py-2 text-left font-medium">Alt Qty</th>
                  <th className="px-2 py-2 text-left font-medium">Alt UOM</th>
                  <th className="px-2 py-2 text-center font-medium">=</th>
                  <th className="px-2 py-2 text-left font-medium">Base Qty</th>
                  <th className="px-2 py-2 text-left font-medium">Base UOM</th>
                  <th className="px-2 py-2 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody>
                {definitionRows.map((row, index) => (
                  <tr key={row.id ?? `new-${index}`} className="border-b last:border-b-0">
                    <td className="px-2 py-1.5">
                      <Input type="number" min="0" step="any" value={row.alt_qty} onChange={(e) => updateDefinitionRow(index, "alt_qty", e.target.value)} className="h-8" />
                    </td>
                    <td className="px-2 py-1.5">
                      <select value={row.alt_uom_id} onChange={(e) => updateDefinitionRow(index, "alt_uom_id", e.target.value)} className="theme-select h-8 w-full min-w-0 rounded-none border border-input px-2 text-xs outline-none">
                        <option value="">Select UOM</option>
                        {uomOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                    </td>
                    <td className="px-2 py-1.5 text-center text-muted-foreground">=</td>
                    <td className="px-2 py-1.5">
                      <Input type="number" min="0" step="any" value={row.base_qty} onChange={(e) => updateDefinitionRow(index, "base_qty", e.target.value)} className="h-8" />
                    </td>
                    <td className="px-2 py-1.5">
                      <select value={row.base_uom_id} onChange={(e) => updateDefinitionRow(index, "base_uom_id", e.target.value)} className="theme-select h-8 w-full min-w-0 rounded-none border border-input px-2 text-xs outline-none">
                        <option value="">Select UOM</option>
                        {uomOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      <Button type="button" variant="ghost" size="icon-xs" onClick={() => removeDefinitionRow(index)} aria-label="Remove row">
                        <Trash2Icon />
                      </Button>
                    </td>
                  </tr>
                ))}
                {definitionRows.length === 0 ? (
                  <tr><td colSpan={6} className="px-2 py-6 text-center text-muted-foreground">No definitions. Add a row.</td></tr>
                ) : null}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between gap-2">
            <Button type="button" variant="outline" size="sm" onClick={addDefinitionRow}>
              <PlusIcon data-icon="inline-start" />
              Add row
            </Button>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={() => { setDefinitionsGroup(null); setDefinitionRows([]) }}>Cancel</Button>
              <Button type="button" onClick={() => void saveDefinitions()} disabled={pending}>
                {pending ? <LoaderCircleIcon data-icon="inline-start" className="animate-spin" /> : null}
                Save
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(convertTarget && convertRow)} onOpenChange={(open) => { if (!open) { setConvertTarget(null); setConvertRow(null); setConvertValues({}) } }}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {convertTarget === "account" ? "Convert Lead to Account" : convertTarget === "contact" ? "Convert Lead to Contact" : "Convert Lead to Opportunity"}
            </DialogTitle>
            <DialogDescription>
              Prefilled from the lead. Review the fields, then create the {convertTarget ?? "record"}.
            </DialogDescription>
          </DialogHeader>
          {convertTarget && convertRow ? (() => {
            const targetKey = convertTarget === "account" ? "accounts" : convertTarget === "contact" ? "contacts" : "opportunities"
            const targetConfig = getEntity(targetKey)
            if (!targetConfig) return null
            return (
              <EntityForm
                config={targetConfig}
                values={convertValues}
                relationOptions={convertRelationOptions}
                relationLabels={convertRelationLabels}
                onChange={(name, value) => setConvertValues((current) => ({ ...current, [name]: value }))}
              />
            )
          })() : null}
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => { setConvertTarget(null); setConvertRow(null); setConvertValues({}) }}>Cancel</Button>
            <Button size="sm" onClick={submitConvert} disabled={pending}>
              {pending ? <LoaderCircleIcon className="animate-spin" /> : null}
              Create {convertTarget === "account" ? "Account" : convertTarget === "contact" ? "Contact" : "Opportunity"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Drawer open={filterOpen} onOpenChange={setFilterOpen}>
        <DrawerContent className="p-0 sm:max-w-md">
          <DrawerHeader className="pr-12">
            <DrawerTitle>Filter {config.title.toLowerCase()}</DrawerTitle>
            <DrawerDescription>
              Text fields match partial values. Leave a field empty to ignore
              it.
            </DrawerDescription>
          </DrawerHeader>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4">
            {filterableFields.map((field) => (
              <Field
                key={field.name}
                id={`filter-${field.name}`}
                label={fieldDisplayLabel(field)}
              >
                {renderFilterControl(field)}
              </Field>
            ))}
          </div>

          <DrawerFooter className="border-t">
            <Button
              variant="outline"
              size="sm"
              onClick={clearFilters}
              disabled={pending}
            >
              Clear all
            </Button>
            <Button
              size="sm"
              onClick={applyFilters}
              disabled={pending}
            >
              Apply filters
            </Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>

      <Dialog
        open={Boolean(viewingPhoto)}
        onOpenChange={(open) => {
          if (!open) setViewingPhoto(null)
        }}
      >
        <DialogContent className="max-w-6xl">
          <DialogHeader>
            <DialogTitle>{viewingPhoto?.label ?? "Photo"}</DialogTitle>
            <DialogDescription>
              {viewingPhoto && viewingPhoto.photos.length > 1
                ? "Time in and time out, side by side."
                : "Full-size photo."}
            </DialogDescription>
          </DialogHeader>
          {viewingPhoto ? (
            <div
              className={cn(
                "grid gap-4",
                viewingPhoto.photos.length > 1 && "grid-cols-1 sm:grid-cols-2"
              )}
            >
              {viewingPhoto.photos.map((photo) => (
                <figure key={photo.label} className="space-y-2">
                  <figcaption className="text-xs font-medium text-muted-foreground">
                    {photo.label}
                  </figcaption>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photoHref(photo.url, "full")}
                    alt={photo.label}
                    className="mx-auto max-h-[85vh] w-full rounded border object-contain"
                  />
                </figure>
              ))}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}








