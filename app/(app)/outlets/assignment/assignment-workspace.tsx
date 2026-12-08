"use client"

import * as React from "react"
import { toast } from "sonner"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  Building2Icon,
  LoaderCircleIcon,
  SearchIcon,
  UserRoundIcon,
} from "lucide-react"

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
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import {
  fetchAssignmentData,
  saveOutletAssignments,
  searchAssignmentEmployees,
  type AssignmentEmployee,
  type AssignmentOutlet,
} from "./actions"

function fullName(e: AssignmentEmployee) {
  return `${e.first_name} ${e.last_name}`.trim() || e.employee_no
}

function sameSet(a: Set<string>, b: Set<string>) {
  if (a.size !== b.size) return false
  for (const v of a) if (!b.has(v)) return false
  return true
}

function OutletRow({
  outlet,
  checked,
  onToggle,
}: {
  outlet: AssignmentOutlet
  checked: boolean
  onToggle: () => void
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 border-b px-3 py-2 last:border-b-0 hover:bg-muted/20">
      <input
        type="checkbox"
        checked={checked}
        onChange={onToggle}
        className="mt-0.5 size-3.5 accent-[var(--primary)]"
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-xs font-medium">{outlet.name}</span>
          <span className="shrink-0 text-[11px] text-muted-foreground">{outlet.outlet_code}</span>
        </div>
        <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
          {[outlet.address, outlet.region].filter(Boolean).join(" · ") || "No location"}
        </div>
      </div>
      <Badge variant="outline" className="shrink-0 capitalize">
        {outlet.status || "—"}
      </Badge>
    </label>
  )
}

export function AssignmentWorkspace() {
  const [employeeQuery, setEmployeeQuery] = React.useState("")
  const [employeeResults, setEmployeeResults] = React.useState<AssignmentEmployee[]>([])
  const [searchingEmployees, setSearchingEmployees] = React.useState(false)
  const [employeeSearchOpen, setEmployeeSearchOpen] = React.useState(false)
  const employeeSearchRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (!employeeSearchRef.current?.contains(event.target as Node)) setEmployeeSearchOpen(false)
    }
    document.addEventListener("mousedown", onPointerDown)
    return () => document.removeEventListener("mousedown", onPointerDown)
  }, [])

  const [selectedEmployee, setSelectedEmployee] = React.useState<AssignmentEmployee | null>(null)
  const [outlets, setOutlets] = React.useState<AssignmentOutlet[]>([])
  const [originalAssigned, setOriginalAssigned] = React.useState<Set<string>>(new Set())
  const [draftAssigned, setDraftAssigned] = React.useState<Set<string>>(new Set())
  const [loadingData, setLoadingData] = React.useState(false)

  const [leftSearch, setLeftSearch] = React.useState("")
  const [rightSearch, setRightSearch] = React.useState("")
  const [regionFilter, setRegionFilter] = React.useState("")
  const [cityFilter, setCityFilter] = React.useState("")
  const [statusFilter, setStatusFilter] = React.useState("")
  const [leftSelected, setLeftSelected] = React.useState<Set<string>>(new Set())
  const [rightSelected, setRightSelected] = React.useState<Set<string>>(new Set())

  const [confirmSaveOpen, setConfirmSaveOpen] = React.useState(false)
  const [switchDialogOpen, setSwitchDialogOpen] = React.useState(false)
  const [pendingEmployee, setPendingEmployee] = React.useState<AssignmentEmployee | null>(null)
  const [saving, startSaveTransition] = React.useTransition()

  const hasUnsavedChanges = !sameSet(originalAssigned, draftAssigned)

  React.useEffect(() => {
    const term = employeeQuery.trim()
    if (!employeeSearchOpen) return
    const handle = setTimeout(async () => {
      setSearchingEmployees(true)
      const result = await searchAssignmentEmployees(term)
      if (result.error) toast.error(result.error)
      setEmployeeResults(result.employees ?? [])
      setSearchingEmployees(false)
    }, 250)
    return () => clearTimeout(handle)
  }, [employeeQuery, employeeSearchOpen])

  async function loadEmployee(employee: AssignmentEmployee) {
    setLoadingData(true)
    setEmployeeSearchOpen(false)
    setEmployeeQuery("")
    setEmployeeResults([])
    setLeftSelected(new Set())
    setRightSelected(new Set())
    setLeftSearch("")
    setRightSearch("")
    setRegionFilter("")
    setCityFilter("")
    setStatusFilter("")

    const result = await fetchAssignmentData(employee.id)
    setLoadingData(false)
    if (result.error || !result.employee) {
      toast.error(result.error ?? "Could not load employee assignments.")
      return
    }
    setSelectedEmployee(result.employee)
    setOutlets(result.outlets ?? [])
    const assigned = new Set(result.assignedOutletIds ?? [])
    setOriginalAssigned(assigned)
    setDraftAssigned(new Set(assigned))
  }

  function requestSelectEmployee(employee: AssignmentEmployee) {
    if (selectedEmployee?.id === employee.id) {
      setEmployeeSearchOpen(false)
      return
    }
    if (hasUnsavedChanges) {
      setPendingEmployee(employee)
      setSwitchDialogOpen(true)
      return
    }
    void loadEmployee(employee)
  }

  function confirmSwitchEmployee() {
    const next = pendingEmployee
    setPendingEmployee(null)
    setSwitchDialogOpen(false)
    if (next) void loadEmployee(next)
  }

  const outletById = React.useMemo(() => new Map(outlets.map((o) => [o.id, o])), [outlets])
  const availableOutlets = React.useMemo(
    () => outlets.filter((o) => !draftAssigned.has(o.id)),
    [outlets, draftAssigned],
  )
  const assignedOutlets = React.useMemo(
    () => outlets.filter((o) => draftAssigned.has(o.id)),
    [outlets, draftAssigned],
  )

  const regions = React.useMemo(
    () => Array.from(new Set(outlets.map((o) => o.region).filter(Boolean) as string[])).sort(),
    [outlets],
  )
  const cities = React.useMemo(
    () => Array.from(new Set(outlets.map((o) => o.city).filter(Boolean) as string[])).sort(),
    [outlets],
  )
  const statuses = React.useMemo(
    () => Array.from(new Set(outlets.map((o) => o.status).filter(Boolean))).sort(),
    [outlets],
  )

  const filteredAvailable = React.useMemo(() => {
    const q = leftSearch.trim().toLowerCase()
    return availableOutlets.filter((o) => {
      if (q && !`${o.name} ${o.outlet_code} ${o.address ?? ""}`.toLowerCase().includes(q)) return false
      if (regionFilter && o.region !== regionFilter) return false
      if (cityFilter && o.city !== cityFilter) return false
      if (statusFilter && o.status !== statusFilter) return false
      return true
    })
  }, [availableOutlets, leftSearch, regionFilter, cityFilter, statusFilter])

  const filteredAssigned = React.useMemo(() => {
    const q = rightSearch.trim().toLowerCase()
    return assignedOutlets.filter((o) => {
      if (q && !`${o.name} ${o.outlet_code} ${o.address ?? ""}`.toLowerCase().includes(q)) return false
      return true
    })
  }, [assignedOutlets, rightSearch])

  function toggleSet(setter: React.Dispatch<React.SetStateAction<Set<string>>>, id: string) {
    setter((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleAll(setter: React.Dispatch<React.SetStateAction<Set<string>>>, ids: string[], selected: Set<string>) {
    const allSelected = ids.length > 0 && ids.every((id) => selected.has(id))
    setter((current) => {
      const next = new Set(current)
      for (const id of ids) {
        if (allSelected) next.delete(id)
        else next.add(id)
      }
      return next
    })
  }

  function assignSelected() {
    if (leftSelected.size === 0) return
    setDraftAssigned((current) => {
      const next = new Set(current)
      for (const id of leftSelected) next.add(id)
      return next
    })
    setLeftSelected(new Set())
  }

  function removeSelected() {
    if (rightSelected.size === 0) return
    setDraftAssigned((current) => {
      const next = new Set(current)
      for (const id of rightSelected) next.delete(id)
      return next
    })
    setRightSelected(new Set())
  }

  const addedIds = React.useMemo(
    () => Array.from(draftAssigned).filter((id) => !originalAssigned.has(id)),
    [draftAssigned, originalAssigned],
  )
  const removedIds = React.useMemo(
    () => Array.from(originalAssigned).filter((id) => !draftAssigned.has(id)),
    [draftAssigned, originalAssigned],
  )

  function cancelChanges() {
    setDraftAssigned(new Set(originalAssigned))
    setLeftSelected(new Set())
    setRightSelected(new Set())
  }

  function saveChanges() {
    if (!selectedEmployee) return
    startSaveTransition(async () => {
      const result = await saveOutletAssignments(selectedEmployee.id, Array.from(draftAssigned))
      if (!result.ok) {
        toast.error(result.error ?? "Could not save outlet assignments.")
        return
      }
      setOriginalAssigned(new Set(draftAssigned))
      setLeftSelected(new Set())
      setRightSelected(new Set())
      setConfirmSaveOpen(false)
      toast.success(`Assignments saved: ${result.added ?? 0} added, ${result.removed ?? 0} removed.`)
    })
  }

  return (
    <div className="space-y-4">
      <section className="rounded-lg border bg-card">
        <div className="border-b px-5 py-4">
          <h2 className="text-sm font-medium">Employee Selection</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">Select an employee to manage their outlet assignments.</p>
        </div>
        <div className="p-5">
          <div ref={employeeSearchRef} className="relative max-w-xl">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={employeeQuery}
              onChange={(e) => {
                setEmployeeQuery(e.target.value)
                setEmployeeSearchOpen(true)
              }}
              onFocus={() => setEmployeeSearchOpen(true)}
              placeholder="Search by employee name or ID..."
              className="pl-8"
              aria-label="Search employees"
            />
            {employeeSearchOpen ? (
              <div className="absolute z-20 mt-1 w-full rounded-md border bg-popover shadow-md">
                <div className="max-h-72 overflow-y-auto p-1">
                  {searchingEmployees ? (
                    <div className="px-3 py-6 text-center text-xs text-muted-foreground">Searching...</div>
                  ) : employeeResults.length === 0 ? (
                    <div className="px-3 py-6 text-center text-xs text-muted-foreground">
                      {employeeQuery.trim() ? "No employees found." : "Type to search employees."}
                    </div>
                  ) : (
                    employeeResults.map((employee) => (
                      <button
                        key={employee.id}
                        type="button"
                        onClick={() => requestSelectEmployee(employee)}
                        className="flex w-full items-start gap-3 rounded-sm px-3 py-2 text-left hover:bg-muted/60"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-xs font-medium">{fullName(employee)}</span>
                            <span className="text-[11px] text-muted-foreground">{employee.employee_no}</span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-muted-foreground">
                            {[employee.position_title, employee.department_name].filter(Boolean).join(" · ") || "No position/department"}
                          </div>
                        </div>
                        <Badge variant="outline" className="shrink-0 capitalize">{employee.status}</Badge>
                      </button>
                    ))
                  )}
                </div>
              </div>
            ) : null}
          </div>

          {selectedEmployee ? (
            <div className="mt-4 flex flex-wrap items-start justify-between gap-4 rounded-md border bg-muted/10 p-4">
              <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <div className="text-[11px] text-muted-foreground">Employee Name</div>
                  <div className="text-xs font-medium">{fullName(selectedEmployee)}</div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">Employee ID</div>
                  <div className="text-xs font-medium">{selectedEmployee.employee_no}</div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">Position / Designation</div>
                  <div className="text-xs font-medium">{selectedEmployee.position_title || "—"}</div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">Department</div>
                  <div className="text-xs font-medium">{selectedEmployee.department_name || "—"}</div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">Employment Status</div>
                  <div className="text-xs font-medium capitalize">{selectedEmployee.status || "—"}</div>
                </div>
              </div>
              <Button variant="outline" size="sm" onClick={() => { setEmployeeSearchOpen(true); setEmployeeQuery("") }}>
                Change Employee
              </Button>
            </div>
          ) : null}
        </div>
      </section>

      {!selectedEmployee ? (
        <section className="rounded-lg border bg-card">
          <div className="flex min-h-[360px] flex-col items-center justify-center px-6 py-16 text-center">
            <div className="flex size-14 items-center justify-center rounded-full bg-muted">
              <UserRoundIcon className="size-7 text-muted-foreground" />
            </div>
            <h3 className="mt-4 text-sm font-medium">Select an Employee</h3>
            <p className="mt-1 max-w-sm text-xs text-muted-foreground">
              Choose an employee to view and manage their outlet assignments.
            </p>
          </div>
        </section>
      ) : loadingData ? (
        <section className="rounded-lg border bg-card">
          <div className="flex min-h-[360px] items-center justify-center gap-2 text-sm text-muted-foreground">
            <LoaderCircleIcon className="size-4 animate-spin" />
            Loading assignments...
          </div>
        </section>
      ) : (
        <>
          <section className="grid gap-4 xl:grid-cols-[1fr_auto_1fr]">
            <div className="rounded-lg border bg-card">
              <div className="border-b px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-medium">Available Outlets</h3>
                    <p className="text-[11px] text-muted-foreground">{filteredAvailable.length} shown</p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => toggleAll(setLeftSelected, filteredAvailable.map((o) => o.id), leftSelected)}
                    disabled={filteredAvailable.length === 0}
                  >
                    Select All
                  </Button>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <div className="relative sm:col-span-2">
                    <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input value={leftSearch} onChange={(e) => setLeftSearch(e.target.value)} placeholder="Search outlets..." className="pl-8" />
                  </div>
                  <select value={regionFilter} onChange={(e) => setRegionFilter(e.target.value)} className="h-8 border border-input bg-transparent px-2 text-xs">
                    <option value="">All regions</option>
                    {regions.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                  <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-8 border border-input bg-transparent px-2 text-xs">
                    <option value="">All statuses</option>
                    {statuses.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <select value={cityFilter} onChange={(e) => setCityFilter(e.target.value)} className="h-8 border border-input bg-transparent px-2 text-xs sm:col-span-2">
                    <option value="">All cities</option>
                    {cities.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              </div>
              <div className="max-h-[480px] overflow-y-auto">
                {filteredAvailable.length === 0 ? (
                  <div className="px-4 py-10 text-center text-xs text-muted-foreground">No available outlets match the current filters.</div>
                ) : filteredAvailable.map((outlet) => (
                  <OutletRow key={outlet.id} outlet={outlet} checked={leftSelected.has(outlet.id)} onToggle={() => toggleSet(setLeftSelected, outlet.id)} />
                ))}
              </div>
            </div>

            <div className="flex flex-row items-center justify-center gap-2 xl:flex-col">
              <Button variant="outline" size="sm" onClick={assignSelected} disabled={leftSelected.size === 0} aria-label="Assign selected">
                <span className="xl:hidden">Assign</span>
                <ArrowRightIcon className="size-4" />
              </Button>
              <Button variant="outline" size="sm" onClick={removeSelected} disabled={rightSelected.size === 0} aria-label="Remove selected">
                <ArrowLeftIcon className="size-4" />
                <span className="xl:hidden">Remove</span>
              </Button>
            </div>

            <div className="rounded-lg border bg-card">
              <div className="border-b px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-medium">Assigned Outlets</h3>
                    <p className="text-[11px] text-muted-foreground">{draftAssigned.size} total assigned · {filteredAssigned.length} shown</p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => toggleAll(setRightSelected, filteredAssigned.map((o) => o.id), rightSelected)}
                    disabled={filteredAssigned.length === 0}
                  >
                    Select All
                  </Button>
                </div>
                <div className="mt-3 relative">
                  <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input value={rightSearch} onChange={(e) => setRightSearch(e.target.value)} placeholder="Search assigned outlets..." className="pl-8" />
                </div>
              </div>
              <div className="max-h-[480px] overflow-y-auto">
                {filteredAssigned.length === 0 ? (
                  <div className="px-4 py-10 text-center text-xs text-muted-foreground">
                    {assignedOutlets.length === 0 ? "No outlets assigned to this employee yet." : "No assigned outlets match the search."}
                  </div>
                ) : filteredAssigned.map((outlet) => (
                  <OutletRow key={outlet.id} outlet={outlet} checked={rightSelected.has(outlet.id)} onToggle={() => toggleSet(setRightSelected, outlet.id)} />
                ))}
              </div>
            </div>
          </section>

          <div className="sticky bottom-0 z-10 rounded-lg border bg-card p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 text-xs">
                <Building2Icon className="size-4 text-muted-foreground" />
                <span><span className="font-medium">{draftAssigned.size}</span> assigned outlets</span>
                {hasUnsavedChanges ? (
                  <Badge variant="secondary">{addedIds.length} to add · {removedIds.length} to remove</Badge>
                ) : (
                  <span className="text-muted-foreground">No unsaved changes</span>
                )}
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={cancelChanges} disabled={!hasUnsavedChanges || saving}>Cancel</Button>
                <Button size="sm" onClick={() => setConfirmSaveOpen(true)} disabled={!hasUnsavedChanges || saving}>Save Changes</Button>
              </div>
            </div>
          </div>
        </>
      )}

      <Dialog open={switchDialogOpen} onOpenChange={(open) => { if (!open) { setSwitchDialogOpen(false); setPendingEmployee(null) } }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Discard unsaved changes?</DialogTitle>
            <DialogDescription>
              You have unsaved outlet assignment changes for {selectedEmployee ? fullName(selectedEmployee) : "this employee"}. Switching employees will discard them.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => { setSwitchDialogOpen(false); setPendingEmployee(null) }}>Stay</Button>
            <Button variant="destructive" size="sm" onClick={confirmSwitchEmployee}>Discard &amp; Switch</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmSaveOpen} onOpenChange={setConfirmSaveOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Confirm assignment changes</DialogTitle>
            <DialogDescription>Review the changes before saving.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between"><span className="text-muted-foreground">Employee</span><span className="font-medium">{selectedEmployee ? fullName(selectedEmployee) : "—"}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Outlets to add</span><span className="font-medium">{addedIds.length}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Outlets to remove</span><span className="font-medium">{removedIds.length}</span></div>
            <div className="flex justify-between border-t pt-2"><span className="text-muted-foreground">Final assigned outlets</span><span className="font-medium">{draftAssigned.size}</span></div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setConfirmSaveOpen(false)} disabled={saving}>Cancel</Button>
            <Button size="sm" onClick={saveChanges} disabled={saving}>
              {saving ? <LoaderCircleIcon className="animate-spin" /> : null}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
