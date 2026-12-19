import type { ReactNode } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts'
import { useTheme } from '../lib/theme'
import { dateOnly, money, moneyShort } from '../lib/format'
import { cx } from './ui'

/* Shared chart chrome: recessive grid/axes, 2px lines, 4px rounded data ends, a tooltip on every mark. */

export function TooltipBox({ title, rows }: { title: ReactNode; rows: { label: ReactNode; value: ReactNode; color?: string }[] }) {
  return (
    <div className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-xs shadow-xl">
      <div className="mb-1 font-medium text-ink">{title}</div>
      {rows.map((r, i) => (
        <div key={i} className="flex items-center justify-between gap-4 text-ink-2">
          <span className="flex items-center gap-1.5">
            {r.color && <span className="inline-block h-2 w-2 rounded-sm" style={{ background: r.color }} />}
            {r.label}
          </span>
          <span className="num font-medium text-ink">{r.value}</span>
        </div>
      ))}
    </div>
  )
}

type BarShapeProps = { x?: number; y?: number; width?: number; height?: number; fill?: string }

/** Bar whose data end (away from zero) is rounded 4px and whose baseline end is square. */
function roundedBar(props: BarShapeProps, neg: boolean) {
  const { x = 0, y = 0, width = 0, fill } = props
  const raw = props.height ?? 0
  if (!width || !raw) return <g />
  // Normalise: recharts may hand a negative height (rect drawn upward from y).
  const height = Math.abs(raw)
  const top = raw < 0 ? y + raw : y
  const r = Math.min(4, width / 2, height)
  const path = neg
    ? `M${x},${top} h${width} v${height - r} a${r},${r} 0 0 1 ${-r},${r} h${-(width - 2 * r)} a${r},${r} 0 0 1 ${-r},${-r} Z`
    : `M${x},${top + height} v${-(height - r)} a${r},${r} 0 0 1 ${r},${-r} h${width - 2 * r} a${r},${r} 0 0 1 ${r},${r} v${height - r} Z`
  return <path d={path} fill={fill} />
}
const PosBar = (p: unknown) => roundedBar(p as BarShapeProps, false)
const NegBar = (p: unknown) => roundedBar(p as BarShapeProps, true)

export interface DayValue { day: string; value: number; extra?: { label: string; value: string }[] }

/** Daily P&L, diverging: profit bars one pole, loss bars the other, zero baseline. */
export function PnlBars({ data, height = 240, onPick }: { data: DayValue[]; height?: number; onPick?: (day: string) => void }) {
  const { colors } = useTheme()
  const rows = data.map((d) => ({ ...d, pos: d.value >= 0 ? d.value : 0, neg: d.value < 0 ? d.value : 0 }))
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 8 }} barCategoryGap="20%" stackOffset="sign">
        <CartesianGrid vertical={false} stroke={colors.grid} />
        <XAxis dataKey="day" tickFormatter={(d: string) => dateOnly(d).slice(0, 6)} stroke={colors.axis} tickLine={false} minTickGap={16} />
        <YAxis tickFormatter={moneyShort} stroke="transparent" tickLine={false} width={64} />
        <ReferenceLine y={0} stroke={colors.axis} />
        <Tooltip
          cursor={{ fill: colors.grid, opacity: 0.4 }}
          content={({ active, payload }: TooltipContentProps<number, string>) => {
            if (!active || !payload?.length) return null
            const d = payload[0].payload as DayValue
            return (
              <TooltipBox
                title={dateOnly(d.day)}
                rows={[
                  { label: d.value >= 0 ? 'Profit' : 'Loss', value: money(d.value, { signed: true }), color: d.value >= 0 ? colors.pos : colors.neg },
                  ...(d.extra ?? []),
                ]}
              />
            )
          }}
        />
        <Bar dataKey="pos" stackId="pnl" fill={colors.pos} shape={PosBar} onClick={(d) => onPick?.((d.payload as DayValue).day)} cursor={onPick ? 'pointer' : undefined} isAnimationActive={false} />
        <Bar dataKey="neg" stackId="pnl" fill={colors.neg} shape={NegBar} onClick={(d) => onPick?.((d.payload as DayValue).day)} cursor={onPick ? 'pointer' : undefined} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Running total over time (single series: no legend). */
export function CumulativeLine({ data, height = 240, label = 'Cumulative net P&L' }: { data: DayValue[]; height?: number; label?: string }) {
  const { colors } = useTheme()
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 8 }}>
        <CartesianGrid vertical={false} stroke={colors.grid} />
        <XAxis dataKey="day" tickFormatter={(d: string) => dateOnly(d).slice(0, 6)} stroke={colors.axis} tickLine={false} minTickGap={16} />
        <YAxis tickFormatter={moneyShort} stroke="transparent" tickLine={false} width={64} />
        <ReferenceLine y={0} stroke={colors.axis} />
        <Tooltip
          cursor={{ stroke: colors.axis, strokeDasharray: '3 3' }}
          content={({ active, payload }: TooltipContentProps<number, string>) => {
            if (!active || !payload?.length) return null
            const d = payload[0].payload as DayValue
            return <TooltipBox title={dateOnly(d.day)} rows={[{ label, value: money(d.value, { signed: true }), color: colors.accent }]} />
          }}
        />
        <Line type="monotone" dataKey="value" stroke={colors.accent} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: colors.surface, strokeWidth: 2 }} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  )
}

/** Meter list: a name, an aligned bar and a figure per row (part of a max). Text stays in ink tokens. */
export function MeterList({ rows, format = (v: number) => String(v), color, onPick }: {
  rows: { label: ReactNode; value: number; key: string; sub?: ReactNode; color?: string }[]
  format?: (v: number) => string
  color?: string
  onPick?: (key: string) => void
}) {
  const { colors } = useTheme()
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.value)))
  if (!rows.length) return <div className="py-6 text-center text-sm text-ink-2">No data.</div>
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.key} className={cx('grid grid-cols-[minmax(90px,140px)_1fr_auto] items-center gap-3 text-sm', onPick && 'cursor-pointer hover:opacity-80')} onClick={() => onPick?.(r.key)} title={`${typeof r.label === 'string' ? r.label : r.key}: ${format(r.value)}`}>
          <span className="truncate">{r.label}</span>
          <span className="h-2 rounded-full bg-surface-3">
            <span className="block h-2 rounded-full" style={{ width: `${(Math.abs(r.value) / max) * 100}%`, background: r.color ?? color ?? colors.accent }} />
          </span>
          <span className="num text-right text-ink-2">
            {format(r.value)}
            {r.sub ? <span className="ml-1">{r.sub}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  )
}

/** One ratio against a whole (e.g. win rate), as a same-ramp meter. */
export function Meter({ value, label }: { value: number; label: string }) {
  const { colors } = useTheme()
  const v = Math.max(0, Math.min(1, value))
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs text-ink-2">
        <span>{label}</span>
        <span className="num text-ink">{(v * 100).toFixed(0)}%</span>
      </div>
      <div className="h-2 rounded-full bg-surface-3">
        <div className="h-2 rounded-full" style={{ width: `${v * 100}%`, background: colors.accent }} />
      </div>
    </div>
  )
}

/** Legend row for multi-series charts. */
export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="flex flex-wrap gap-3 text-xs text-ink-2">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  )
}
