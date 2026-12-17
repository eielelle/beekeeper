"use client"

import * as React from "react"

import { FormError, FormSuccess } from "@/components/form-message"
import { SubmitButton } from "@/components/submit-button"
import { Input } from "@/components/ui/input"
import {
  DEFAULT_NUMBERING_PADDING,
  formatNumberingPreview,
  normalizeNumberingPrefix,
  numberingPrefixError,
  type NumberingPreviews,
  type NumberingRule,
} from "@/lib/numbering"
import {
  previewDocumentNumberingRule,
  updateDocumentNumbering,
  type NumberingActionState,
} from "./actions"

const initialState: NumberingActionState = { status: "idle" }

type DraftRule = {
  id: string
  scope: string
  label: string
  padding: number
  prefix: string
  nextValue: string
}

function toDraftRules(rules: NumberingRule[]): DraftRule[] {
  return rules.map((rule) => ({
    id: rule.id,
    scope: rule.scope,
    label: rule.label,
    padding: rule.padding || DEFAULT_NUMBERING_PADDING,
    prefix: rule.prefix,
    nextValue: String(rule.next_value),
  }))
}

export function NumberingForm({
  rules,
  initialPreviews,
}: {
  rules: NumberingRule[]
  initialPreviews?: NumberingPreviews
}) {
  const [draft, setDraft] = React.useState<DraftRule[]>(() =>
    toDraftRules(rules),
  )
  const [previews, setPreviews] = React.useState<Record<string, string>>(
    () => {
      const initial: Record<string, string> = {}
      for (const rule of rules) {
        const preview = initialPreviews?.[rule.scope]
        if (preview) initial[rule.id] = preview
      }
      return initial
    },
  )
  const [state, formAction] = React.useActionState(
    updateDocumentNumbering,
    initialState,
  )
  const previewTimers = React.useRef<
    Record<string, ReturnType<typeof setTimeout>>
  >({})
  const previewVersions = React.useRef<Record<string, number>>({})

  React.useEffect(() => {
    const timers = previewTimers.current
    const versions = previewVersions.current
    return () => {
      for (const timer of Object.values(timers)) clearTimeout(timer)
      for (const id of Object.keys(versions)) versions[id] += 1
    }
  }, [])

  function schedulePreview(rule: DraftRule) {
    const existingTimer = previewTimers.current[rule.id]
    if (existingTimer) clearTimeout(existingTimer)

    const version = (previewVersions.current[rule.id] ?? 0) + 1
    previewVersions.current[rule.id] = version

    const prefix = normalizeNumberingPrefix(rule.prefix)
    const nextValue = Number(rule.nextValue)
    const valid =
      numberingPrefixError(prefix) === null &&
      Number.isInteger(nextValue) &&
      nextValue >= 1

    if (!valid) {
      setPreviews((current) => {
        if (!(rule.id in current)) return current
        const next = { ...current }
        delete next[rule.id]
        return next
      })
      return
    }

    previewTimers.current[rule.id] = setTimeout(() => {
      previewDocumentNumberingRule({
        scope: rule.scope,
        prefix,
        nextValue,
        padding: rule.padding,
      })
        .then((result) => {
          if (previewVersions.current[rule.id] !== version) return
          setPreviews((current) => {
            const next = { ...current }
            if (result.preview) next[rule.id] = result.preview
            else delete next[rule.id]
            return next
          })
        })
        .catch(() => {
          // Keep the locally formatted preview if the check fails.
        })
    }, 200)
  }

  function updateRule(
    id: string,
    field: "prefix" | "nextValue",
    value: string,
  ) {
    const currentRule = draft.find((rule) => rule.id === id)
    if (!currentRule) return
    const nextRule: DraftRule = {
      ...currentRule,
      [field]: field === "prefix" ? value.toUpperCase() : value,
    }
    setDraft((current) =>
      current.map((rule) => (rule.id === id ? nextRule : rule)),
    )
    schedulePreview(nextRule)
  }

  const payload = React.useMemo(
    () =>
      JSON.stringify(
        draft.map((rule) => ({
          id: rule.id,
          prefix: rule.prefix,
          next_value: Number(rule.nextValue),
        })),
      ),
    [draft],
  )

  return (
    <form action={formAction} noValidate className="space-y-4">
      <input type="hidden" name="rules" value={payload} />

      {state.status === "error" && state.message ? (
        <FormError message={state.message} />
      ) : null}
      {state.status === "success" && state.message ? (
        <FormSuccess message={state.message} />
      ) : null}

      <div className="overflow-hidden border">
        <div className="hidden gap-3 border-b bg-muted/30 px-4 py-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground sm:grid sm:grid-cols-[minmax(0,1fr)_130px_150px_190px]">
          <span>Field</span>
          <span>Prefix</span>
          <span>Next number</span>
          <span>Preview</span>
        </div>
        <div className="divide-y">
          {draft.map((rule) => {
            const parsedNext = Number(rule.nextValue)
            const preview =
              previews[rule.id] ??
              formatNumberingPreview(
                rule.prefix,
                Number.isFinite(parsedNext) && parsedNext >= 1
                  ? parsedNext
                  : 1,
                rule.padding,
              )
            const inputId = `numbering-${rule.id}`
            return (
              <div
                key={rule.id}
                className="grid gap-3 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_130px_150px_190px] sm:items-center"
              >
                <label htmlFor={inputId} className="min-w-0">
                  <span className="block truncate text-xs font-medium">
                    {rule.label}
                  </span>
                  <span className="block truncate font-mono text-[10px] text-muted-foreground">
                    {rule.scope}
                  </span>
                </label>

                <div className="grid grid-cols-2 gap-3 sm:contents">
                  <div>
                    <label
                      htmlFor={`${inputId}-prefix`}
                      className="mb-1 block text-[11px] text-muted-foreground sm:hidden"
                    >
                      Prefix
                    </label>
                    <Input
                      id={`${inputId}-prefix`}
                      value={rule.prefix}
                      onChange={(event) =>
                        updateRule(rule.id, "prefix", event.target.value)
                      }
                      maxLength={12}
                      autoComplete="off"
                      spellCheck={false}
                      className="font-mono uppercase"
                      aria-label={`${rule.label} prefix`}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={inputId}
                      className="mb-1 block text-[11px] text-muted-foreground sm:hidden"
                    >
                      Next number
                    </label>
                    <Input
                      id={inputId}
                      type="number"
                      min={1}
                      max={999999999}
                      step={1}
                      value={rule.nextValue}
                      onChange={(event) =>
                        updateRule(rule.id, "nextValue", event.target.value)
                      }
                      className="font-mono tabular-nums"
                      aria-label={`${rule.label} next number`}
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-muted-foreground sm:hidden">
                    Preview
                  </span>
                  <span className="truncate rounded border bg-muted/40 px-2 py-1 font-mono text-xs">
                    {preview}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] text-muted-foreground">
          Changes apply to numbers generated after saving. Existing numbers
          aren&apos;t modified.
        </p>
        <SubmitButton className="w-fit" pendingLabel="Saving numbering">
          Save numbering
        </SubmitButton>
      </div>
    </form>
  )
}
