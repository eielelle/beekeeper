type DeptDatum = { name: string; count: number }
type GrowthDatum = { label: string; count: number }
type AttendanceDatum = { label: string; value: number; color: string }

export function DepartmentDistributionChart({ data }: { data: DeptDatum[] }) {
  const max = Math.max(1, ...data.map((d) => d.count))
  return (
    <div className="space-y-3">
      {data.length === 0 ? <p className="text-sm text-muted-foreground">No department data yet.</p> : data.map((d) => (
        <div key={d.name} className="space-y-1">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="truncate text-muted-foreground">{d.name}</span>
            <span className="font-medium tabular-nums text-foreground">{d.count}</span>
          </div>
          <div className="h-2 rounded-full bg-muted">
            <div className="h-2 rounded-full bg-primary/80" style={{ width: `${(d.count / max) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  )
}

export function EmployeeGrowthChart({ data }: { data: GrowthDatum[] }) {
  const max = Math.max(1, ...data.map((d) => d.count))
  const width = 560
  const height = 180
  const pad = { top: 10, right: 10, bottom: 28, left: 28 }
  const iw = width - pad.left - pad.right
  const ih = height - pad.top - pad.bottom
  const points = data.map((d, i) => {
    const x = pad.left + (data.length === 1 ? iw / 2 : (i / (data.length - 1)) * iw)
    const y = pad.top + ih - (d.count / max) * ih
    return { x, y, ...d }
  })
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ")
  const area = points.length ? `${line} L ${(points[points.length - 1].x).toFixed(1)} ${(pad.top + ih).toFixed(1)} L ${(points[0].x).toFixed(1)} ${(pad.top + ih).toFixed(1)} Z` : ""
  return (
    <div>
      {data.length === 0 ? <p className="text-sm text-muted-foreground">No growth data yet.</p> : (
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full">
          {[0, 0.5, 1].map((t) => {
            const y = pad.top + ih - t * ih
            return <line key={t} x1={pad.left} x2={width - pad.right} y1={y} y2={y} stroke="currentColor" className="text-border" strokeDasharray="4 4" />
          })}
          {area ? <path d={area} fill="currentColor" className="text-primary/10" /> : null}
          {line ? <path d={line} fill="none" stroke="currentColor" className="text-primary" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /> : null}
          {points.map((p) => (
            <g key={p.label}>
              <circle cx={p.x} cy={p.y} r="3.5" className="fill-primary" />
              <text x={p.x} y={height - 6} textAnchor="middle" fontSize="10" className="fill-muted-foreground">{p.label}</text>
            </g>
          ))}
          {[0, Math.round(max / 2), max].map((v, i) => {
            const y = pad.top + ih - (v / max) * ih
            return <text key={i} x={pad.left - 6} y={y + 3} textAnchor="end" fontSize="10" className="fill-muted-foreground">{v}</text>
          })}
        </svg>
      )}
    </div>
  )
}

export function AttendanceOverviewChart({ data }: { data: AttendanceDatum[] }) {
  const total = data.reduce((s, d) => s + d.value, 0)
  const radius = 58
  const circ = 2 * Math.PI * radius
  let offset = 0
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
      <div className="relative shrink-0">
        <svg width="150" height="150" viewBox="0 0 150 150">
          <circle cx="75" cy="75" r={radius} fill="none" stroke="currentColor" className="text-muted" strokeWidth="16" />
          {total > 0 && data.map((d) => {
            const frac = d.value / total
            const dash = frac * circ
            const seg = (
              <circle
                key={d.label}
                cx="75" cy="75" r={radius}
                fill="none"
                stroke={d.color}
                strokeWidth="16"
                strokeDasharray={`${dash} ${circ - dash}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 75 75)"
              />
            )
            offset += dash
            return seg
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold tabular-nums">{total}</span>
          <span className="text-[11px] text-muted-foreground">Records</span>
        </div>
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        {data.map((d) => (
          <div key={d.label} className="flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: d.color }} />
              <span className="truncate text-muted-foreground">{d.label}</span>
            </div>
            <span className="font-medium tabular-nums">{d.value}</span>
          </div>
        ))}
        {total === 0 ? <p className="text-sm text-muted-foreground">No attendance records yet.</p> : null}
      </div>
    </div>
  )
}
