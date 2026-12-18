"use client"

import * as React from "react"

type Props = {
  locationValue: string
  radiusValue?: string
  onLocationChange: (value: string) => void
  onRadiusChange?: (value: string) => void
  showRadius?: boolean
  label?: string
}

type LatLng = { lat: number; lng: number }
type SearchSuggestion = { id: string; label: string; lat: number; lng: number }

function parseHexEWKBPoint(hex: string): LatLng | null {
  // Minimal parser for EWKB/WKB Point (with or without SRID). Little-endian typical from PostGIS.
  const clean = hex.trim()
  if (!/^[0-9a-fA-F]+$/.test(clean) || clean.length < 42) return null
  try {
    const bytes = new Uint8Array(clean.match(/.{1,2}/g)!.map((b) => parseInt(b, 16)))
    const view = new DataView(bytes.buffer)
    const le = bytes[0] === 1
    const type = view.getUint32(1, le)
    const hasSRID = (type & 0x20000000) !== 0
    const geomType = type & 0xff // 1 = point
    if (geomType !== 1) return null
    let offset = 5
    if (hasSRID) offset += 4
    if (bytes.length < offset + 16) return null
    const lng = view.getFloat64(offset, le)
    const lat = view.getFloat64(offset + 8, le)
    if (isFinite(lat) && isFinite(lng)) return { lat, lng }
  } catch {}
  return null
}

function parseLocation(value: string): LatLng | null {
  if (!value) return null
  const raw = value.trim()
  // POINT(lng lat) or SRID=4326;POINT(lng lat)
  const m = raw.match(/POINT\s*\(\s*([-\d.]+)\s+([-\d.]+)\s*\)/i)
  if (m) {
    const lng = Number(m[1]); const lat = Number(m[2])
    if (isFinite(lat) && isFinite(lng)) return { lat, lng }
  }
  // GeoJSON
  try {
    const obj = JSON.parse(raw)
    if (obj?.type === "Point" && Array.isArray(obj.coordinates)) {
      const [lng, lat] = obj.coordinates
      if (isFinite(Number(lat)) && isFinite(Number(lng))) return { lat: Number(lat), lng: Number(lng) }
    }
    if (isFinite(Number(obj?.lat)) && isFinite(Number(obj?.lng))) return { lat: Number(obj.lat), lng: Number(obj.lng) }
  } catch {}
  // EWKB hex (common Supabase/PostGIS response)
  const ewkb = parseHexEWKBPoint(raw)
  if (ewkb) return ewkb
  return null
}

function toPointValue(lat: number, lng: number) {
  return `POINT(${lng} ${lat})`
}

function clamp(n: number, min: number, max: number) { return Math.min(max, Math.max(min, n)) }

export function OutletLocationPicker({ locationValue, radiusValue = "", onLocationChange, onRadiusChange, showRadius = true, label = "Pin Location" }: Props) {
  const parsed = React.useMemo(() => parseLocation(locationValue), [locationValue])
  const [latInput, setLatInput] = React.useState(parsed?.lat?.toString() ?? "")
  const [lngInput, setLngInput] = React.useState(parsed?.lng?.toString() ?? "")
  const [search, setSearch] = React.useState("")
  const [searching, setSearching] = React.useState(false)
  const [suggestions, setSuggestions] = React.useState<SearchSuggestion[]>([])
  const [showSuggestions, setShowSuggestions] = React.useState(false)
  const [mapReady, setMapReady] = React.useState(false)
  const searchTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const mapRef = React.useRef<HTMLDivElement | null>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const leafletMap = React.useRef<any>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const markerRef = React.useRef<any>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const circleRef = React.useRef<any>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const leafletRef = React.useRef<any>(null)

  const radiusM = Math.max(1, Number(radiusValue) || 100)

  React.useEffect(() => () => { if (searchTimer.current) clearTimeout(searchTimer.current) }, [])

  // Ensure radius is present in form state (DB default exists, but keep form explicit).
  React.useEffect(() => {
    if (!radiusValue || !isFinite(Number(radiusValue)) || Number(radiusValue) <= 0) {
      onRadiusChange?.("100")
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Sync inputs when external value changes (e.g. edit load)
  React.useEffect(() => {
    const p = parseLocation(locationValue)
    setLatInput(p ? String(p.lat) : "")
    setLngInput(p ? String(p.lng) : "")
  }, [locationValue])

  React.useEffect(() => {
    let cancelled = false
    async function init() {
      if (!mapRef.current || leafletMap.current) return
      const L = (await import("leaflet")).default
      await import("leaflet/dist/leaflet.css")
      if (cancelled || !mapRef.current || leafletMap.current) return
      leafletRef.current = L

      // Fix default marker icons in bundlers
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      delete (L.Icon.Default.prototype as any)._getIconUrl
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
        iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
        shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
      })

      const start = parsed ?? { lat: 14.5995, lng: 120.9842 } // Manila default
      const map = L.map(mapRef.current, { center: [start.lat, start.lng], zoom: parsed ? 16 : 12 })
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 19,
      }).addTo(map)

      leafletMap.current = map

      if (parsed) {
        placeMarker(parsed.lat, parsed.lng, false)
      }

      map.on("click", (e: any) => {
        placeMarker(e.latlng.lat, e.latlng.lng, true)
      })

      setMapReady(true)
      setTimeout(() => map.invalidateSize(), 0)
    }
    void init()
    return () => {
      cancelled = true
      if (leafletMap.current) {
        leafletMap.current.remove()
        leafletMap.current = null
        markerRef.current = null
        circleRef.current = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Place marker when value becomes available (e.g. edit form load)
  React.useEffect(() => {
    if (!mapReady) return
    const p = parseLocation(locationValue)
    if (p && !markerRef.current) {
      placeMarker(p.lat, p.lng, false)
      leafletMap.current?.setView([p.lat, p.lng], 16)
    }
  }, [mapReady, locationValue])

  // Update circle when radius changes
  React.useEffect(() => {
    const L = leafletRef.current
    const map = leafletMap.current
    if (!L || !map) return
    const pos = markerRef.current?.getLatLng?.()
    if (!pos) return
    if (circleRef.current) {
      circleRef.current.setRadius(radiusM)
    } else {
      circleRef.current = L.circle([pos.lat, pos.lng], { radius: radiusM, color: "#2563eb", fillColor: "#3b82f6", fillOpacity: 0.12, weight: 2 }).addTo(map)
    }
  }, [radiusM, mapReady])

  function placeMarker(lat: number, lng: number, emit: boolean) {
    const L = leafletRef.current
    const map = leafletMap.current
    if (!L || !map) return
    const latlng: [number, number] = [lat, lng]
    if (!markerRef.current) {
      markerRef.current = L.marker(latlng, { draggable: true }).addTo(map)
      markerRef.current.on("dragend", () => {
        const p = markerRef.current.getLatLng()
        commitLocation(p.lat, p.lng)
      })
    } else {
      markerRef.current.setLatLng(latlng)
    }
    if (!circleRef.current) {
      circleRef.current = L.circle(latlng, { radius: radiusM, color: "#2563eb", fillColor: "#3b82f6", fillOpacity: 0.12, weight: 2 }).addTo(map)
    } else {
      circleRef.current.setLatLng(latlng)
      circleRef.current.setRadius(radiusM)
    }
    if (emit) commitLocation(lat, lng)
  }

  function commitLocation(lat: number, lng: number) {
    const rlat = Number(lat.toFixed(7))
    const rlng = Number(lng.toFixed(7))
    setLatInput(String(rlat))
    setLngInput(String(rlng))
    onLocationChange(toPointValue(rlat, rlng))
  }

  function applyManualCoords(nextLatRaw: string, nextLngRaw: string) {
    setLatInput(nextLatRaw)
    setLngInput(nextLngRaw)
    if (nextLatRaw.trim() === "" || nextLngRaw.trim() === "") return
    const lat = Number(nextLatRaw)
    const lng = Number(nextLngRaw)
    if (!isFinite(lat) || !isFinite(lng)) return
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return
    placeMarker(lat, lng, false)
    onLocationChange(toPointValue(Number(lat.toFixed(7)), Number(lng.toFixed(7))))
    leafletMap.current?.panTo([lat, lng])
  }

  async function fetchSuggestions(q: string): Promise<SearchSuggestion[]> {
    const query = q.trim()
    if (query.length < 3) {
      setSuggestions([])
      return []
    }
    setSearching(true)
    try {
      // Photon is OSM-based and suited for autocomplete.
      const res = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=5`, {
        headers: { Accept: "application/json" },
      })
      const data = (await res.json()) as { features?: Array<{ geometry?: { coordinates?: [number, number] }; properties?: Record<string, string | number | undefined> }> }
      const next: SearchSuggestion[] = (data.features ?? []).map((f, i) => {
        const [lng, lat] = f.geometry?.coordinates ?? [NaN, NaN]
        const p = f.properties ?? {}
        const label = [p.name, p.street, p.housenumber, p.city, p.state, p.country].filter(Boolean).join(", ")
        return { id: String(p.osm_id ?? i), label: label || `${lat}, ${lng}`, lat: Number(lat), lng: Number(lng) }
      }).filter((s) => isFinite(s.lat) && isFinite(s.lng) && s.label)
      setSuggestions(next)
      setShowSuggestions(next.length > 0)
      return next
    } catch {
      setSuggestions([])
      return []
    } finally {
      setSearching(false)
    }
  }

  function onSearchChange(value: string) {
    setSearch(value)
    if (searchTimer.current) clearTimeout(searchTimer.current)
    if (value.trim().length < 3) {
      setSuggestions([])
      setShowSuggestions(false)
      return
    }
    searchTimer.current = setTimeout(() => { void fetchSuggestions(value) }, 350)
  }

  function selectSuggestion(s: SearchSuggestion) {
    setSearch(s.label)
    setSuggestions([])
    setShowSuggestions(false)
    placeMarker(s.lat, s.lng, true)
    leafletMap.current?.setView([s.lat, s.lng], 16)
  }

  async function doSearch(e: React.FormEvent) {
    e.preventDefault()
    const q = search.trim()
    if (!q) return
    if (suggestions.length > 0) {
      selectSuggestion(suggestions[0])
      return
    }
    const next = await fetchSuggestions(q)
    if (next[0]) selectSuggestion(next[0])
  }

  const latNum = Number(latInput)
  const lngNum = Number(lngInput)
  const latError = latInput !== "" && (!isFinite(latNum) || latNum < -90 || latNum > 90) ? "Latitude must be between -90 and 90." : ""
  const lngError = lngInput !== "" && (!isFinite(lngNum) || lngNum < -180 || lngNum > 180) ? "Longitude must be between -180 and 180." : ""
  const radiusError = radiusValue !== "" && (!isFinite(Number(radiusValue)) || Number(radiusValue) <= 0) ? "Radius must be greater than 0." : ""

  return (
    <div className="space-y-3 rounded-md border bg-muted/10 p-3 sm:col-span-2">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-medium">Outlet Location</p>
          <p className="text-[11px] text-muted-foreground">Click the map or drag the marker to set the location.</p>
        </div>
      </div>

      <div>
        <form onSubmit={doSearch} className="flex gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            onFocus={() => { if (suggestions.length > 0) setShowSuggestions(true) }}
            onBlur={() => { setTimeout(() => setShowSuggestions(false), 150) }}
            placeholder="Search address (optional)"
            className="h-8 min-w-0 flex-1 rounded-none border border-input bg-transparent px-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50"
            autoComplete="off"
          />
          <button type="submit" disabled={searching} className="h-8 rounded-none border border-input px-3 text-xs hover:bg-muted disabled:opacity-50">
            {searching ? "Searching..." : "Search"}
          </button>
        </form>
        {showSuggestions && suggestions.length > 0 ? (
          <div className="mt-1 max-h-48 w-full overflow-y-auto rounded-md border bg-popover shadow-sm">
            {suggestions.map((s, idx) => (
              <button
                key={`${s.id}-${idx}`}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => selectSuggestion(s)}
                className="block w-full border-b px-3 py-2 text-left text-xs last:border-b-0 hover:bg-muted"
              >
                {s.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div ref={mapRef} className="h-[240px] w-full rounded-md border bg-muted" />

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-muted-foreground">X (Longitude)</span>
          <input
            type="number"
            step="any"
            min={-180}
            max={180}
            value={lngInput}
            onChange={(e) => applyManualCoords(latInput, e.target.value)}
            placeholder="e.g. 120.9842"
            className="h-8 w-full rounded-none border border-input bg-transparent px-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50"
          />
          {lngError ? <span className="mt-1 block text-[11px] text-destructive">{lngError}</span> : null}
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-muted-foreground">Y (Latitude)</span>
          <input
            type="number"
            step="any"
            min={-90}
            max={90}
            value={latInput}
            onChange={(e) => applyManualCoords(e.target.value, lngInput)}
            placeholder="e.g. 14.5995"
            className="h-8 w-full rounded-none border border-input bg-transparent px-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50"
          />
          {latError ? <span className="mt-1 block text-[11px] text-destructive">{latError}</span> : null}
        </label>
      </div>

      {showRadius ? (
        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-muted-foreground">Geofence Radius (m)</span>
            <span className="text-[11px] text-muted-foreground">{radiusM} m</span>
          </div>
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={10}
              max={1000}
              step={10}
              value={clamp(radiusM, 10, 1000)}
              onChange={(e) => onRadiusChange?.(e.target.value)}
              className="h-2 min-w-0 flex-1 accent-[var(--primary)]"
            />
            <input
              type="number"
              min={1}
              step={1}
              value={radiusValue}
              onChange={(e) => onRadiusChange?.(e.target.value)}
              className="h-8 w-24 rounded-none border border-input bg-transparent px-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50"
            />
          </div>
          {radiusError ? <span className="mt-1 block text-[11px] text-destructive">{radiusError}</span> : null}
        </div>
      ) : null}
    </div>
  )
}
