import { notFound, redirect } from "next/navigation"

import { OrderFormPage } from "@/components/order-form-page"
import { requireOrganization } from "@/lib/auth"
import { getEntity } from "@/lib/entities/registry"
import { getNumberingPreviews } from "@/lib/numbering-server"

export default async function NewOrderPage() {
  const session = await requireOrganization()
  if (!session.can("orders", "create")) redirect("/")

  const config = getEntity("orders")
  if (!config) notFound()

  const numberingPreviews = await getNumberingPreviews(session)

  return <OrderFormPage config={config} numberingPreviews={numberingPreviews} />
}
