import "server-only"

import type { Session } from "@/lib/auth"
import type { NumberingPreviews } from "@/lib/numbering"

/** Load the current organization's next-number previews for form fields. */
export async function getNumberingPreviews(
  session: Session,
): Promise<NumberingPreviews> {
  if (!session.profile.org_id) return {}

  const { data, error } = await session.supabase.rpc(
    "get_document_numbering_previews",
  )
  if (error || !data) return {}

  const previews: NumberingPreviews = {}
  for (const row of data) {
    if (row.scope && row.preview) previews[row.scope] = row.preview
  }
  return previews
}
