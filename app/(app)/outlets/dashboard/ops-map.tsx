"use client"

import * as React from "react"
import { useTheme } from "next-themes"

export type MapEmployee = { id: string; name: string; employeeNo: string; lat: number; lng: number; recordedAt: string; accuracy: number | null; isMock: boolean }
export type MapOutlet = { id: string; name: string; code: string; lat: number; lng: number; status: string }

const LIGHT_TILES = {
  url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
  attribution: "&copy; OpenStreetMap contributors",
}

const DARK_TILES = {
  url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
  attribution: "&copy; OpenStreetMap contributors &copy; CARTO",
}

function parsePoint(value: unknown): { lat: number; lng: number } | null {
  if (!value) return null
  if (typeof value === "object" && value !== null) {
    const v: any = value
    if (v.type === "Point" && Array.isArray(v.coordinates)) return { lng: Number(v.coordinates[0]), lat: Number(v.coordinates[1]) }
    if (isFinite(Number(v.lat)) && isFinite(Number(v.lng))) return { lat: Number(v.lat), lng: Number(v.lng) }
  }
  const raw = String(value).trim()
  const m = raw.match(/POINT\s*\(\s*([-\d.]+)\s+([-\d.]+)\s*\)/i)
  if (m) return { lng: Number(m[1]), lat: Number(m[2]) }
  if (/^[0-9a-fA-F]+$/.test(raw) && raw.length >= 42) {
    try {
      const bytes = new Uint8Array(raw.match(/.{1,2}/g)!.map((b) => parseInt(b, 16)))
      const view = new DataView(bytes.buffer)
      const le = bytes[0] === 1
      const type = view.getUint32(1, le)
      const hasSRID = (type & 0x20000000) !== 0
      const geomType = type & 0xff
      if (geomType !== 1) return null
      let offset = 5
      if (hasSRID) offset += 4
      const lng = view.getFloat64(offset, le)
      const lat = view.getFloat64(offset + 8, le)
      if (isFinite(lat) && isFinite(lng)) return { lat, lng }
    } catch {}
  }
  return null
}

export function parseLocationValue(value: unknown) { return parsePoint(value) }

export function OpsMap({ employees, outlets }: { employees: MapEmployee[]; outlets: MapOutlet[] }) {
  const { resolvedTheme } = useTheme()
  const isDark = resolvedTheme === "dark"
  const mapRef = React.useRef<HTMLDivElement | null>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const leafletMap = React.useRef<any>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const leafletLib = React.useRef<any>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tileLayerRef = React.useRef<any>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const layerRef = React.useRef<any>(null)
  const [ready, setReady] = React.useState(false)

  React.useEffect(() => {
    let cancelled = false
    async function init() {
      if (!mapRef.current || leafletMap.current) return
      const L = (await import("leaflet")).default
      await import("leaflet/dist/leaflet.css")
      if (cancelled || !mapRef.current || leafletMap.current) return
      leafletLib.current = L
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      delete (L.Icon.Default.prototype as any)._getIconUrl
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
        iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
        shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
      })
      const map = L.map(mapRef.current, { center: [14.5995, 120.9842], zoom: 11 })
      const tiles = isDark ? DARK_TILES : LIGHT_TILES
      tileLayerRef.current = L.tileLayer(tiles.url, { attribution: tiles.attribution, maxZoom: 19 }).addTo(map)
      leafletMap.current = map
      layerRef.current = L.layerGroup().addTo(map)
      setReady(true)
      setTimeout(() => map.invalidateSize(), 0)
    }
    void init()
    return () => {
      cancelled = true
      if (leafletMap.current) {
        leafletMap.current.remove()
        leafletMap.current = null
        tileLayerRef.current = null
        layerRef.current = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  React.useEffect(() => {
    const map = leafletMap.current
    const L = leafletLib.current
    if (!ready || !map || !L) return
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current)
    }
    const tiles = isDark ? DARK_TILES : LIGHT_TILES
    tileLayerRef.current = L.tileLayer(tiles.url, { attribution: tiles.attribution, maxZoom: 19 }).addTo(map)
    tileLayerRef.current.bringToBack()
  }, [isDark, ready])

  React.useEffect(() => {
    const map = leafletMap.current
    const layer = layerRef.current
    const Leaflet = leafletLib.current
    if (!ready || !map || !layer || !Leaflet) return
    layer.clearLayers()
    const bounds: [number, number][] = []
    for (const o of outlets) {
      const m = Leaflet.circleMarker([o.lat, o.lng], { radius: 7, color: "#2563eb", fillColor: "#3b82f6", fillOpacity: 0.7, weight: 2 }).addTo(layer)
      m.bindPopup(`<div style="font-size:12px"><strong>${escapeHtml(o.name)}</strong><br/>${escapeHtml(o.code)}<br/>Status: ${escapeHtml(o.status)}</div>`)
      bounds.push([o.lat, o.lng])
    }
    for (const e of employees) {
      const ageMin = (Date.now() - new Date(e.recordedAt).getTime()) / 60000
      const fresh = Number.isFinite(ageMin) && ageMin >= 0 && ageMin <= 30
      const color = fresh ? "#16a34a" : "#f59e0b"
      const m = Leaflet.circleMarker([e.lat, e.lng], { radius: 8, color, fillColor: color, fillOpacity: 0.85, weight: 2 }).addTo(layer)
      const when = new Date(e.recordedAt).toLocaleString()
      m.bindPopup(`<div style="font-size:12px"><strong>${escapeHtml(e.name)}</strong><br/>${escapeHtml(e.employeeNo)}<br/>Last update: ${escapeHtml(when)}<br/>Accuracy: ${e.accuracy ?? "-"}${e.isMock ? "<br/><span style='color:#dc2626'>Mock location</span>" : ""}<br/>${fresh ? "Recent location" : "Stale location"}</div>`)
      bounds.push([e.lat, e.lng])
    }
    if (bounds.length > 0) {
      try { map.fitBounds(bounds, { padding: [30, 30], maxZoom: 15 }) } catch {}
    }
  }, [employees, outlets, ready])

  return (
    <div className="space-y-2">
      <div
        ref={mapRef}
        className="h-[420px] w-full rounded-lg border bg-muted dark:[&_.leaflet-bar_a]:border-border dark:[&_.leaflet-bar_a]:bg-card dark:[&_.leaflet-bar_a]:text-foreground dark:[&_.leaflet-bar_a:hover]:bg-muted dark:[&_.leaflet-control-attribution]:bg-card/85 dark:[&_.leaflet-control-attribution]:text-muted-foreground dark:[&_.leaflet-control-attribution_a]:text-foreground dark:[&_.leaflet-popup-content-wrapper]:bg-popover dark:[&_.leaflet-popup-content-wrapper]:text-popover-foreground dark:[&_.leaflet-popup-tip]:bg-popover"
      />
      <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-full bg-green-600" />Recent employee location (&le;30 min)</span>
        <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-full bg-amber-500" />Stale employee location</span>
        <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-full bg-blue-500" />Outlet</span>
        <span>Showing latest recorded location per employee (not guaranteed live).</span>
      </div>
    </div>
  )
}

function escapeHtml(s: string) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
}
