"use client"

import * as React from "react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { createMyLeave } from "./actions"

type LeaveType = { id: string; name: string }
type LeaveRow = {
  id: string
  leave_type_id: string
  start_date: string
  end_date: string
  days: number | string | null
  reason: string | null
  status: string | null
  created_at?: string | null
}

function fmtDate(v: string | null | undefined) {
  if (!v) return "—"
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return String(v)
  return d.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })
}

export function MyLeavesClient({ leaveTypes, leaves, typeName }: { leaveTypes: LeaveType[]; leaves: LeaveRow[]; typeName: Record<string, string> }) {
  const [open, setOpen] = React.useState(false)
  const [pending, start] = React.useTransition()
  const [form, setForm] = React.useState({ leave_type_id: "", start_date: "", end_date: "", reason: "" })

  function submit() {
    start(async () => {
      const res = await createMyLeave(form)
      if (!res.ok) { toast.error(res.error ?? "Could not submit leave."); return }
      toast.success("Leave request submitted.")
      setForm({ leave_type_id: "", start_date: "", end_date: "", reason: "" })
      setOpen(false)
    })
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border bg-card shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Apply for Leave</h2>
            <p className="mt-1 text-xs text-muted-foreground">This request will be applied to your employee record automatically.</p>
          </div>
          <Button size="sm" onClick={() => setOpen((v) => !v)}>{open ? "Close" : "New Leave Request"}</Button>
        </div>
        {open ? (
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-muted-foreground">Leave Type</span>
              <select value={form.leave_type_id} onChange={(e) => setForm((c) => ({ ...c, leave_type_id: e.target.value }))} className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-xs">
                <option value="">Select leave type...</option>
                {leaveTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-muted-foreground">Reason</span>
              <input value={form.reason} onChange={(e) => setForm((c) => ({ ...c, reason: e.target.value }))} className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-xs" placeholder="Optional reason" />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-muted-foreground">Start Date</span>
              <input type="date" value={form.start_date} onChange={(e) => setForm((c) => ({ ...c, start_date: e.target.value }))} className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-xs" />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-muted-foreground">End Date</span>
              <input type="date" value={form.end_date} onChange={(e) => setForm((c) => ({ ...c, end_date: e.target.value }))} className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-xs" />
            </label>
            <div className="sm:col-span-2 flex justify-end">
              <Button size="sm" onClick={submit} disabled={pending}>{pending ? "Submitting..." : "Submit Leave Request"}</Button>
            </div>
          </div>
        ) : null}
      </div>

      <div className="rounded-xl border bg-card shadow-sm">
        <div className="border-b px-5 py-4">
          <h2 className="text-sm font-semibold text-foreground">My Leave Requests</h2>
          <p className="mt-1 text-xs text-muted-foreground">Only your own leave records are shown here.</p>
        </div>
        <div className="overflow-x-auto p-4">
          {leaves.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No leave requests yet.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="pb-3 pr-4 font-medium">Leave Type</th>
                  <th className="pb-3 pr-4 font-medium">Start</th>
                  <th className="pb-3 pr-4 font-medium">End</th>
                  <th className="pb-3 pr-4 font-medium">Days</th>
                  <th className="pb-3 pr-4 font-medium">Status</th>
                  <th className="pb-3 font-medium">Reason</th>
                </tr>
              </thead>
              <tbody>
                {leaves.map((l) => (
                  <tr key={l.id} className="border-b last:border-0">
                    <td className="py-3 pr-4 font-medium">{typeName[l.leave_type_id] ?? "Leave"}</td>
                    <td className="py-3 pr-4 text-muted-foreground">{fmtDate(l.start_date)}</td>
                    <td className="py-3 pr-4 text-muted-foreground">{fmtDate(l.end_date)}</td>
                    <td className="py-3 pr-4 tabular-nums">{l.days ?? "—"}</td>
                    <td className="py-3 pr-4"><Badge variant="outline" className="capitalize">{String(l.status ?? "pending")}</Badge></td>
                    <td className="py-3 text-muted-foreground">{l.reason || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
