"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import { deleteFormAction, setFormStatusAction } from "./actions"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

type Props = {
  formId: string
  formName: string
  status: string
  canUpdate: boolean
  canDelete: boolean
}

type PendingAction = "publish" | "unpublish" | "archive" | "delete" | null

export function FormRowActions({ formId, formName, status, canUpdate, canDelete }: Props) {
  const router = useRouter()
  const [pendingAction, setPendingAction] = React.useState<PendingAction>(null)
  const [isPending, startTransition] = React.useTransition()

  function closeDialog() {
    if (!isPending) setPendingAction(null)
  }

  function runAction() {
    if (!pendingAction) return
    startTransition(async () => {
      const result =
        pendingAction === "delete"
          ? await deleteFormAction(formId)
          : await setFormStatusAction(
              formId,
              pendingAction === "publish" ? "published" : pendingAction === "archive" ? "archived" : "draft",
            )

      if (result.ok) {
        toast.success(result.message)
        setPendingAction(null)
        router.refresh()
      } else {
        toast.error(result.message)
      }
    })
  }

  const actionMeta: Record<
    Exclude<PendingAction, null>,
    { title: string; description: string; confirmLabel: string; variant?: "default" | "destructive" }
  > = {
    publish: {
      title: "Publish form",
      description: `Publish "${formName}"? It will be marked as published.`,
      confirmLabel: "Publish",
    },
    unpublish: {
      title: "Unpublish form",
      description: `Unpublish "${formName}"? It will be moved back to draft.`,
      confirmLabel: "Unpublish",
    },
    archive: {
      title: "Archive form",
      description: `Archive "${formName}"? You can publish or unpublish it later.`,
      confirmLabel: "Archive",
    },
    delete: {
      title: "Delete form",
      description: `Delete "${formName}"? This will permanently remove the form and its related records. This action cannot be undone.`,
      confirmLabel: "Delete",
      variant: "destructive",
    },
  }

  const activeMeta = pendingAction ? actionMeta[pendingAction] : null

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="xs"
          nativeButton={false}
          render={<Link href={`/forms/builder?formId=${encodeURIComponent(formId)}`} />}
        >
          View
        </Button>
        {canUpdate ? (
          <Button
            variant="outline"
            size="xs"
            nativeButton={false}
            render={<Link href={`/forms/builder?formId=${encodeURIComponent(formId)}`} />}
          >
            Edit
          </Button>
        ) : null}
        <Button
          variant="ghost"
          size="xs"
          nativeButton={false}
          render={<Link href={`/forms/builder?formId=${encodeURIComponent(formId)}&preview=1`} />}
        >
          Preview
        </Button>

        {canUpdate && status !== "published" ? (
          <Button variant="outline" size="xs" onClick={() => setPendingAction("publish")}>
            Publish
          </Button>
        ) : null}
        {canUpdate && status === "published" ? (
          <Button variant="outline" size="xs" onClick={() => setPendingAction("unpublish")}>
            Unpublish
          </Button>
        ) : null}
        {canUpdate && status !== "archived" ? (
          <Button variant="outline" size="xs" onClick={() => setPendingAction("archive")}>
            Archive
          </Button>
        ) : null}
        {canDelete ? (
          <Button variant="destructive" size="xs" onClick={() => setPendingAction("delete")}>
            Delete
          </Button>
        ) : null}
      </div>

      <Dialog open={pendingAction !== null} onOpenChange={(open) => { if (!open) closeDialog() }}>
        <DialogContent showCloseButton={!isPending}>
          <DialogHeader>
            <DialogTitle>{activeMeta?.title}</DialogTitle>
            <DialogDescription>{activeMeta?.description}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={closeDialog} disabled={isPending}>
              Cancel
            </Button>
            <Button
              variant={activeMeta?.variant === "destructive" ? "destructive" : "default"}
              size="sm"
              onClick={runAction}
              disabled={isPending}
            >
              {isPending ? "Please wait..." : activeMeta?.confirmLabel}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
