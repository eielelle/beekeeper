"use client"

import * as React from "react"
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon, ClockIcon, XIcon } from "lucide-react"

import { Field } from "@/components/form-field"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const

const pad2 = (n: number) => String(n).padStart(2, "0")

function parseToLocalDate(raw: string): Date | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const localMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/)
  if (localMatch) {
    const [, y, m, d, hh, mm, ss] = localMatch
    const parsed = new Date(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss ?? 0))
    return Number.isNaN(parsed.getTime()) ? null : parsed
  }
  const parsed = new Date(trimmed)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function formatWithLocalOffset(date: Date): string {
  const offsetMin = -date.getTimezoneOffset()
  const sign = offsetMin >= 0 ? "+" : "-"
  const absMin = Math.abs(offsetMin)
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}:00${sign}${pad2(Math.floor(absMin / 60))}:${pad2(absMin % 60)}`
}

function formatDisplay(date: Date): string {
  const hours24 = date.getHours()
  const period = hours24 >= 12 ? "PM" : "AM"
  return `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()} ${pad2(hours24 % 12 || 12)}:${pad2(date.getMinutes())} ${period}`
}

function buildCalendarDays(year: number, month: number): (number | null)[] {
  const firstWeekday = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const cells: (number | null)[] = Array.from({ length: firstWeekday }, () => null)
  for (let day = 1; day <= daysInMonth; day++) cells.push(day)
  return cells
}

export function OperationsDateTimePicker({
  id,
  label,
  hint,
  value,
  onChange,
  disabled,
  required,
  className,
}: {
  id: string
  label: string
  hint?: string
  value: string
  onChange: (next: string) => void
  disabled?: boolean
  required?: boolean
  className?: string
}) {
  const committed = React.useMemo(() => parseToLocalDate(value), [value])
  const [open, setOpen] = React.useState(false)

  const initial = committed ?? new Date()
  const [viewYear, setViewYear] = React.useState(initial.getFullYear())
  const [viewMonth, setViewMonth] = React.useState(initial.getMonth())
  const [selectedYear, setSelectedYear] = React.useState(initial.getFullYear())
  const [selectedMonth, setSelectedMonth] = React.useState(initial.getMonth())
  const [selectedDay, setSelectedDay] = React.useState(initial.getDate())
  const [hour12, setHour12] = React.useState(initial.getHours() % 12 || 12)
  const [minute, setMinute] = React.useState(initial.getMinutes())
  const [period, setPeriod] = React.useState<"AM" | "PM">(initial.getHours() >= 12 ? "PM" : "AM")

  function syncDraftFrom(target: Date) {
    setViewYear(target.getFullYear())
    setViewMonth(target.getMonth())
    setSelectedYear(target.getFullYear())
    setSelectedMonth(target.getMonth())
    setSelectedDay(target.getDate())
    setHour12(target.getHours() % 12 || 12)
    setMinute(target.getMinutes())
    setPeriod(target.getHours() >= 12 ? "PM" : "AM")
  }

  function handleOpen() {
    if (disabled) return
    syncDraftFrom(committed ?? new Date())
    setOpen(true)
  }

  function shiftMonth(delta: -1 | 1) {
    const next = new Date(viewYear, viewMonth + delta, 1)
    setViewYear(next.getFullYear())
    setViewMonth(next.getMonth())
  }

  function handleConfirm() {
    let hours24 = hour12 % 12
    if (period === "PM") hours24 += 12
    onChange(formatWithLocalOffset(new Date(selectedYear, selectedMonth, selectedDay, hours24, minute, 0, 0)))
    setOpen(false)
  }

  const today = new Date()
  const cells = buildCalendarDays(viewYear, viewMonth)

  return (
    <Field id={id} label={label} hint={hint} required={required} className={className}>
      <div className="relative flex items-center">
        <button
          id={id}
          type="button"
          disabled={disabled}
          onClick={handleOpen}
          className={cn(
            "flex h-8 w-full min-w-0 items-center justify-between gap-2 rounded-none border border-input bg-transparent px-2.5 text-left text-xs outline-none transition-colors hover:bg-muted/40 focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30",
            !committed && "text-muted-foreground",
          )}
        >
          <span className="truncate tabular-nums">
            {committed ? formatDisplay(committed) : "Select date & time"}
          </span>
          <CalendarIcon className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
        {committed && !disabled ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              onChange("")
            }}
            aria-label={`Clear ${label}`}
            className="absolute right-7 inline-flex size-5 items-center justify-center text-muted-foreground hover:text-foreground"
          >
            <XIcon className="size-3" />
          </button>
        ) : null}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xs">
          <DialogHeader>
            <DialogTitle>{label}</DialogTitle>
          </DialogHeader>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <Button type="button" variant="outline" size="icon-xs" onClick={() => shiftMonth(-1)} aria-label="Previous month">
                <ChevronLeftIcon className="size-3.5" />
              </Button>
              <span className="text-xs font-medium">{MONTHS[viewMonth]} {viewYear}</span>
              <Button type="button" variant="outline" size="icon-xs" onClick={() => shiftMonth(1)} aria-label="Next month">
                <ChevronRightIcon className="size-3.5" />
              </Button>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-medium text-muted-foreground">
              {WEEKDAYS.map((day) => <div key={day} className="py-1">{day}</div>)}
            </div>

            <div className="grid grid-cols-7 gap-1 text-center">
              {cells.map((day, idx) => {
                if (day === null) return <div key={`empty-${idx}`} />
                const isSelected = selectedYear === viewYear && selectedMonth === viewMonth && selectedDay === day
                const isToday = today.getFullYear() === viewYear && today.getMonth() === viewMonth && today.getDate() === day
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => {
                      setSelectedYear(viewYear)
                      setSelectedMonth(viewMonth)
                      setSelectedDay(day)
                    }}
                    className={cn(
                      "flex h-7 items-center justify-center text-xs tabular-nums transition-colors",
                      isSelected
                        ? "bg-primary font-medium text-primary-foreground"
                        : isToday
                          ? "border border-primary/60 text-foreground hover:bg-muted"
                          : "text-foreground hover:bg-muted",
                    )}
                  >
                    {day}
                  </button>
                )
              })}
            </div>

            <div className="border-t pt-3">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                  <ClockIcon className="size-3" />
                  Time
                </span>
                <button type="button" onClick={() => syncDraftFrom(new Date())} className="text-[11px] text-primary hover:underline">
                  Set to now
                </button>
              </div>
              <div className="grid grid-cols-[1fr_auto_1fr_auto] items-center gap-1.5">
                <select
                  aria-label="Hour"
                  value={hour12}
                  onChange={(e) => setHour12(Number(e.target.value))}
                  className="h-8 border border-input bg-background px-2 text-xs text-foreground [color-scheme:light] dark:bg-card dark:[color-scheme:dark]"
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
                    <option key={h} value={h} className="bg-background text-foreground dark:bg-card">{pad2(h)}</option>
                  ))}
                </select>
                <span className="text-xs text-muted-foreground">:</span>
                <select
                  aria-label="Minute"
                  value={minute}
                  onChange={(e) => setMinute(Number(e.target.value))}
                  className="h-8 border border-input bg-background px-2 text-xs text-foreground [color-scheme:light] dark:bg-card dark:[color-scheme:dark]"
                >
                  {Array.from({ length: 60 }, (_, i) => i).map((m) => (
                    <option key={m} value={m} className="bg-background text-foreground dark:bg-card">{pad2(m)}</option>
                  ))}
                </select>
                <div className="flex border border-input">
                  {(["AM", "PM"] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPeriod(p)}
                      className={cn(
                        "h-8 px-2 text-[11px] font-medium transition-colors",
                        period === p ? "bg-primary text-primary-foreground" : "bg-transparent text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="flex-row items-center justify-between gap-2 sm:justify-between">
            <Button type="button" variant="ghost" size="sm" onClick={() => { onChange(""); setOpen(false) }}>
              Clear
            </Button>
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="button" size="sm" onClick={handleConfirm}>
                Confirm
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Field>
  )
}
