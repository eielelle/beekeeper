import { notFound, redirect } from "next/navigation"

import { OrderFormPage } from "@/components/order-form-page"
import { requireOrganization } from "@/lib/auth"
import { getEntity } from "@/lib/entities/registry"

export default async function NewOrderPage() {
  const session = await requireOrganization()
  if (!session.can("orders", "create")) redirect("/")

  const config = getEntity("orders")
  if (!config) notFound()

  return <OrderFormPage config={config} />
}
