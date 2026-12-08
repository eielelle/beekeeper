"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { LoaderCircleIcon, PlusIcon, Trash2Icon } from "lucide-react"

import { fetchRelationOptions, saveOrderWithItems } from "@/app/(app)/entities/actions"
import { EntityForm, initialFormValues } from "@/components/entity-form"
import { FormError } from "@/components/form-message"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { EntityConfig } from "@/lib/entities/types"

type OrderItem = {
  product_id: string
  uom_id: string
  quantity: string
  unit_price: string
  discount_amount: string
  tax_amount: string
  line_total: string
  promo_id: string
  is_free_item: boolean
}

const emptyItem = (): OrderItem => ({
  product_id: "",
  uom_id: "",
  quantity: "1",
  unit_price: "0",
  discount_amount: "0",
  tax_amount: "0",
  line_total: "0",
  promo_id: "",
  is_free_item: false,
})

function toNumber(value: string) {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

function computeLineTotal(item: OrderItem) {
  const qty = toNumber(item.quantity)
  const price = toNumber(item.unit_price)
  const discount = toNumber(item.discount_amount)
  const tax = toNumber(item.tax_amount)
  return Math.max(0, qty * price - discount + tax)
}

export function OrderFormPage({ config }: { config: EntityConfig }) {
  const router = useRouter()
  const [values, setValues] = React.useState<Record<string, unknown>>(() => {
    const initial = initialFormValues(config, null)
    if (!initial.order_no) {
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "")
      initial.order_no = `ORD-${stamp}-${Math.floor(1000 + Math.random() * 9000)}`
    }
    if (!initial.order_date) initial.order_date = new Date().toISOString().slice(0, 10)
    if (!initial.status) initial.status = "draft"
    if (!initial.currency_code) initial.currency_code = "USD"
    return initial
  })
  const [relationOptions, setRelationOptions] = React.useState<
    Record<string, { value: string; label: string }[]>
  >({})
  const [itemOptions, setItemOptions] = React.useState<
    Record<string, { value: string; label: string }[]>
  >({})
  const [items, setItems] = React.useState<OrderItem[]>([emptyItem()])
  const [error, setError] = React.useState<string | null>(null)
  const [pending, startTransition] = React.useTransition()

  const formConfig = React.useMemo(
    () => ({
      ...config,
      fields: config.fields.filter(
        (field) =>
          ![
            "account_id",
            "opportunity_id",
            "visit_id",
            "status",
            "client_uuid",
            "synced_at",
          ].includes(field.name),
      ),
    }),
    [config],
  )

  React.useEffect(() => {
    const relationFields = formConfig.fields.filter(
      (field) => field.type === "relation" && !field.searchable,
    )
    startTransition(async () => {
      toast.loading("Loading form options...", { id: "order-options" })
      const [orderResults, productOpts, uomOpts, promoOpts] = await Promise.all([
        Promise.all(relationFields.map((field) => fetchRelationOptions(config.key, field.name))),
        fetchRelationOptions("order_items", "product_id"),
        fetchRelationOptions("order_items", "uom_id"),
        fetchRelationOptions("order_items", "promo_id"),
      ])
      toast.dismiss("order-options")
      setRelationOptions(
        Object.fromEntries(
          relationFields.map((field, index) => [field.name, orderResults[index].options ?? []]),
        ),
      )
      setItemOptions({
        product_id: productOpts.options ?? [],
        uom_id: uomOpts.options ?? [],
        promo_id: promoOpts.options ?? [],
      })
    })
  }, [config.key, formConfig])

  function updateItem(index: number, key: keyof OrderItem, value: string | boolean) {
    setItems((current) =>
      current.map((item, position) => {
        if (position !== index) return item
        const next = { ...item, [key]: value } as OrderItem
        if (["quantity", "unit_price", "discount_amount", "tax_amount"].includes(key)) {
          next.line_total = String(computeLineTotal(next))
        }
        return next
      }),
    )
  }

  const totals = React.useMemo(() => {
    const subtotal = items.reduce((sum, item) => sum + toNumber(item.quantity) * toNumber(item.unit_price), 0)
    const discount = items.reduce((sum, item) => sum + toNumber(item.discount_amount), 0)
    const tax = items.reduce((sum, item) => sum + toNumber(item.tax_amount), 0)
    return { subtotal, discount, tax, grand: subtotal - discount + tax }
  }, [items])

  function save() {
    setError(null)
    const prepared = items
      .filter((item) => item.product_id && item.uom_id)
      .map((item) => {
        const quantity = toNumber(item.quantity)
        const unitPrice = toNumber(item.unit_price)
        const discountAmount = toNumber(item.discount_amount)
        const taxAmount = toNumber(item.tax_amount)
        const lineTotal = computeLineTotal(item)
        return {
          product_id: item.product_id,
          uom_id: item.uom_id,
          quantity,
          unit_price: unitPrice,
          discount_amount: discountAmount,
          tax_amount: taxAmount,
          line_total: lineTotal,
          promo_id: item.promo_id || null,
          is_free_item: item.is_free_item,
        }
      })

    if (!prepared.length) {
      setError("Add at least one order item with a product and UOM.")
      return
    }
    if (prepared.some((item) => item.quantity <= 0)) {
      setError("Each order item quantity must be greater than 0.")
      return
    }

    startTransition(async () => {
      toast.loading("Saving order...", { id: "order-save" })
      try {
        const result = await saveOrderWithItems(values, prepared)
        toast.dismiss("order-save")
        if (!result.ok) {
          toast.error(result.error ?? "Could not save this order.")
          setError(result.error ?? "Could not save this order.")
          return
        }
        toast.success("Order saved.")
        router.push("/orders")
        router.refresh()
      } catch (caught) {
        toast.dismiss("order-save")
        const message = caught instanceof Error ? caught.message : "Could not save this order."
        toast.error(message)
        setError(message)
      }
    })
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">New Order</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Create an order and add multiple items in one go.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => router.back()}>
          Cancel
        </Button>
      </div>

      {error ? <FormError message={error} className="mt-4" /> : null}

      <div className="mt-6 space-y-5">
        <section className="overflow-hidden rounded-lg border bg-card">
          <header className="border-b bg-muted/20 px-5 py-3">
            <h2 className="text-xs font-medium">Order details</h2>
          </header>
          <div className="p-5">
            <EntityForm
              config={formConfig}
              values={values}
              relationOptions={relationOptions}
              fullPage
              onChange={(name, value) => setValues((current) => ({ ...current, [name]: value }))}
            />
          </div>
        </section>

        <section className="overflow-hidden rounded-lg border bg-card">
          <header className="flex items-center justify-between gap-3 border-b bg-muted/20 px-5 py-3">
            <div>
              <h2 className="text-xs font-medium">Order items</h2>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Add the products included in this order.
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => setItems((current) => [...current, emptyItem()])}>
              <PlusIcon />
              Add row
            </Button>
          </header>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-xs">
              <thead>
                <tr className="border-b bg-muted/30 text-left">
                  <th className="w-12 px-2 py-2 font-medium text-muted-foreground">#</th>
                  <th className="min-w-[220px] px-2 py-2 font-medium text-muted-foreground">Product</th>
                  <th className="min-w-[120px] px-2 py-2 font-medium text-muted-foreground">UOM</th>
                  <th className="w-24 px-2 py-2 font-medium text-muted-foreground">Qty</th>
                  <th className="w-28 px-2 py-2 font-medium text-muted-foreground">Unit price</th>
                  <th className="w-24 px-2 py-2 font-medium text-muted-foreground">Discount</th>
                  <th className="w-24 px-2 py-2 font-medium text-muted-foreground">Tax</th>
                  <th className="w-28 px-2 py-2 font-medium text-muted-foreground">Line total</th>
                  <th className="min-w-[140px] px-2 py-2 font-medium text-muted-foreground">Promo</th>
                  <th className="w-16 px-2 py-2 text-center font-medium text-muted-foreground">Free</th>
                  <th className="w-12 px-2 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, index) => (
                  <tr key={index} className="border-b last:border-b-0 hover:bg-muted/10">
                    <td className="px-2 py-1.5 text-muted-foreground tabular-nums">{index + 1}</td>
                    <td className="px-1 py-1">
                      <select
                        value={item.product_id}
                        onChange={(event) => updateItem(index, "product_id", event.target.value)}
                        aria-label={`Row ${index + 1} product`}
                        className="h-8 w-full min-w-0 border border-transparent bg-transparent px-1 text-xs outline-none hover:border-input focus:border-ring focus:ring-1 focus:ring-ring/50"
                      >
                        <option value="">Select product</option>
                        {(itemOptions.product_id ?? []).map((option) => (
                          <option key={option.value} value={option.value}>{option.label}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-1 py-1">
                      <select
                        value={item.uom_id}
                        onChange={(event) => updateItem(index, "uom_id", event.target.value)}
                        aria-label={`Row ${index + 1} UOM`}
                        className="h-8 w-full min-w-0 border border-transparent bg-transparent px-1 text-xs outline-none hover:border-input focus:border-ring focus:ring-1 focus:ring-ring/50"
                      >
                        <option value="">Select UOM</option>
                        {(itemOptions.uom_id ?? []).map((option) => (
                          <option key={option.value} value={option.value}>{option.label}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-1 py-1">
                      <Input aria-label={`Row ${index + 1} quantity`} type="number" min="0" step="any" value={item.quantity} onChange={(event) => updateItem(index, "quantity", event.target.value)} className="h-8 border-transparent bg-transparent px-1 hover:border-input focus:border-ring" />
                    </td>
                    <td className="px-1 py-1">
                      <Input aria-label={`Row ${index + 1} unit price`} type="number" min="0" step="any" value={item.unit_price} onChange={(event) => updateItem(index, "unit_price", event.target.value)} className="h-8 border-transparent bg-transparent px-1 hover:border-input focus:border-ring" />
                    </td>
                    <td className="px-1 py-1">
                      <Input aria-label={`Row ${index + 1} discount`} type="number" min="0" step="any" value={item.discount_amount} onChange={(event) => updateItem(index, "discount_amount", event.target.value)} className="h-8 border-transparent bg-transparent px-1 hover:border-input focus:border-ring" />
                    </td>
                    <td className="px-1 py-1">
                      <Input aria-label={`Row ${index + 1} tax`} type="number" min="0" step="any" value={item.tax_amount} onChange={(event) => updateItem(index, "tax_amount", event.target.value)} className="h-8 border-transparent bg-transparent px-1 hover:border-input focus:border-ring" />
                    </td>
                    <td className="px-1 py-1">
                      <Input aria-label={`Row ${index + 1} line total`} type="number" step="any" value={item.line_total} onChange={(event) => updateItem(index, "line_total", event.target.value)} className="h-8 border-transparent bg-transparent px-1 hover:border-input focus:border-ring" />
                    </td>
                    <td className="px-1 py-1">
                      <select
                        value={item.promo_id}
                        onChange={(event) => updateItem(index, "promo_id", event.target.value)}
                        aria-label={`Row ${index + 1} promo`}
                        className="h-8 w-full min-w-0 border border-transparent bg-transparent px-1 text-xs outline-none hover:border-input focus:border-ring focus:ring-1 focus:ring-ring/50"
                      >
                        <option value="">None</option>
                        {(itemOptions.promo_id ?? []).map((option) => (
                          <option key={option.value} value={option.value}>{option.label}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <input
                        type="checkbox"
                        checked={item.is_free_item}
                        onChange={(event) => updateItem(index, "is_free_item", event.target.checked)}
                        aria-label={`Row ${index + 1} free item`}
                        className="size-3.5 accent-[var(--primary)]"
                      />
                    </td>
                    <td className="px-1 py-1 text-right">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => setItems((current) => (current.length === 1 ? current : current.filter((_, position) => position !== index)))}
                        aria-label={`Remove item ${index + 1}`}
                      >
                        <Trash2Icon />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="border-t bg-muted/10 px-5 py-4">
            <div className="ml-auto grid max-w-sm gap-1 text-xs">
              <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span className="tabular-nums">{totals.subtotal.toFixed(2)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Discount</span><span className="tabular-nums">{totals.discount.toFixed(2)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Tax</span><span className="tabular-nums">{totals.tax.toFixed(2)}</span></div>
              <div className="flex justify-between border-t pt-1 font-medium"><span>Grand total</span><span className="tabular-nums">{totals.grand.toFixed(2)}</span></div>
            </div>
          </div>
        </section>
      </div>

      <div className="mt-6 flex justify-end gap-2 rounded-lg border bg-card p-4">
        <Button variant="outline" size="sm" onClick={() => router.back()}>Cancel</Button>
        <Button size="sm" onClick={save} disabled={pending}>
          {pending ? <LoaderCircleIcon className="animate-spin" /> : null}
          Save order
        </Button>
      </div>
    </div>
  )
}
