import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Play, ListChecks, Rocket } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts'
import { INTERVALS, kiteApi, type Interval, type PatternSignal, type ScanResponse } from '../api/kite'
import { Legend, TooltipBox } from '../components/charts'
import { SymbolSearch } from '../components/SymbolSearch'
import { Badge, Button, Card, ErrorBox, Field, Loading, PageHeader, Stat, Table, Tabs, cx, type Tone } from '../components/ui'
import { addDays, istDay, n, pct } from '../lib/format'
import { bollingerSeries, candleLabel, interpret, rsiSeries, type Bias, type Dir } from '../lib/signals'
import { useTheme } from '../lib/theme'
import { pool } from '../lib/useApi'

const DIR_TONE: Record<Dir, Tone> = { bullish: 'good', bearish: 'critical', neutral: 'neutral' }
const DIR_ICON: Record<Dir, string> = { bullish: '▲', bearish: '▼', neutral: '•' }

export function DirBadge({ dir }: { dir: Dir | string }) {
  const d = (['bullish', 'bearish'].includes(dir) ? dir : 'neutral') as Dir
  return (
    <Badge tone={DIR_TONE[d]}>
      {DIR_ICON[d]} {d}
    </Badge>
  )
}

export function BiasBadge({ bias }: { bias: Bias }) {
  const tone: Tone = bias.score >= 0.15 ? 'good' : bias.score <= -0.15 ? 'critical' : 'neutral'
  return (
    <Badge tone={tone} className="!text-xs">
      {bias.score >= 0.15 ? '▲' : bias.score <= -0.15 ? '▼' : '•'} {bias.label} ({bias.bull}↑ {bias.bear}↓)
    </Badge>
  )
}

function defaultFrom(interval: Interval) {
  const days = interval === 'day' ? 365 : interval === '60minute' ? 60 : interval === 'minute' ? 3 : 10
  return addDays(istDay(), -days)
}

export default function IndicatorsPage() {
  const [tab, setTab] = useState<'single' | 'watchlist'>('single')
  return (
    <>
      <PageHeader title="Indicator analysis" subtitle="Run the technical scan of kite-connect-analysis: indicators, candlestick, chart and harmonic patterns." />
      <Tabs tabs={[{ id: 'single', label: 'Single stock' }, { id: 'watchlist', label: 'Watchlist scan' }]} value={tab} onChange={setTab} />
      {tab === 'single' ? <SingleScan /> : <WatchlistScan />}
    </>
  )
}

function SingleScan() {
  const [symbol, setSymbol] = useState('RELIANCE')
  const [exchange, setExchange] = useState('NSE')
  const [interval, setInterval] = useState<Interval>('day')
  const [from, setFrom] = useState(defaultFrom('day'))
  const [to, setTo] = useState(istDay())
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<unknown>(null)
  const [scan, setScan] = useState<ScanResponse | null>(null)

  const run = async (sym = symbol, ex = exchange) => {
    setBusy(true)
    setErr(null)
    try {
      setScan(await kiteApi.scan({ symbol: sym.trim().toUpperCase(), exchange: ex, interval, from_date: from, to_date: to, include_candles: true }))
    } catch (e) {
      setErr(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <Card>
        <form
          className="grid grid-cols-2 items-end gap-3 md:grid-cols-6"
          onSubmit={(e) => {
            e.preventDefault()
            void run()
          }}
        >
          <Field label="Symbol" className="col-span-2 md:col-span-1">
            <SymbolSearch
              value={symbol}
              onChange={setSymbol}
              exchange={exchange}
              onPick={(inst) => {
                // Picking a suggestion runs the analysis straight away.
                setSymbol(inst.tradingsymbol)
                setExchange(inst.exchange)
                void run(inst.tradingsymbol, inst.exchange)
              }}
            />
          </Field>
          <Field label="Exchange">
            <select className="input" value={exchange} onChange={(e) => setExchange(e.target.value)}>
              <option>NSE</option>
              <option>BSE</option>
            </select>
          </Field>
          <Field label="Interval">
            <select
              className="input"
              value={interval}
              onChange={(e) => {
                const v = e.target.value as Interval
                setInterval(v)
                setFrom(defaultFrom(v))
              }}
            >
              {INTERVALS.map((i) => (
                <option key={i}>{i}</option>
              ))}
            </select>
          </Field>
          <Field label="From">
            <input type="date" className="input" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="To">
            <input type="date" className="input" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
          </Field>
          <Button type="submit" variant="primary" loading={busy}>
            <Play className="h-4 w-4" /> Run analysis
          </Button>
        </form>
      </Card>
      {err ? <ErrorBox error={err} /> : null}
      {busy && !scan && <Loading label="Fetching candles and running analyzers…" />}
      {scan && <ScanResult scan={scan} />}
    </div>
  )
}

export function ScanResult({ scan }: { scan: ScanResponse }) {
  const bias = useMemo(() => interpret(scan), [scan])
  const first = scan.candles[0]?.close
  const last = scan.candles.at(-1)?.close
  const change = first && last ? ((last - first) / first) * 100 : null
  const allPatterns = [...scan.candlestick_patterns, ...scan.chart_patterns, ...scan.harmonic_patterns].sort((a, b) => (b.index ?? -1) - (a.index ?? -1))

  const tradeLink = scan.tradingsymbol
    ? `/trade?${new URLSearchParams({ symbol: scan.tradingsymbol, exchange: scan.exchange ?? 'NSE', side: bias.score <= -0.15 ? 'SELL' : 'BUY' })}`
    : null

  return (
    <div className="space-y-5">
      {tradeLink && (
        <div className="flex justify-end">
          <Link to={tradeLink} title="Open the trade desk with this stock filled in">
            <Button variant="primary" size="sm">
              <Rocket className="h-3.5 w-3.5" /> Trade {scan.tradingsymbol}
            </Button>
          </Link>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={`${scan.exchange ?? ''}:${scan.tradingsymbol ?? scan.instrument_token} · ${scan.interval}`} value={n(last ?? null)} sub={<>Over range <span className={change == null ? '' : change >= 0 ? 'text-up' : 'text-down'}>{pct(change, { signed: true })}</span> · {scan.candle_count} candles</>} />
        <Stat label="Overall bias" value={<BiasBadge bias={bias} />} sub="Indicators + patterns in the last 5 candles" />
        <Stat label="RSI (14)" value={n(scan.indicators.rsi ?? null, 1)} sub={bias.readings.find((r) => r.name === 'RSI')?.note ?? '—'} />
        <Stat label="ATR" value={n(scan.indicators.atr ?? null)} sub={last && scan.indicators.atr ? `${pct(((scan.indicators.atr as number) / last) * 100, { digits: 2 })} of price per candle` : ' '} />
      </div>

      <Card title="Price" subtitle="Close with Bollinger bands (20, 2). Pattern markers sit on the candle they were found on.">
        <PriceChart scan={scan} />
      </Card>
      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="RSI (14)">
          <RsiChart scan={scan} />
        </Card>
        <Card title="Volume">
          <VolumeChart scan={scan} />
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="Indicator readings" subtitle="Latest values from the service, read as bullish / bearish" pad={false}>
          <Table
            rows={bias.readings.filter((r) => !bias.recentPatterns.some((p) => p.name === r.name))}
            rowKey={(r) => r.name}
            cols={[
              { key: 'n', header: 'Indicator', cell: (r) => <b>{r.name}</b> },
              { key: 'v', header: 'Value', align: 'right', cell: (r) => r.value },
              { key: 'd', header: 'Signal', cell: (r) => <DirBadge dir={r.dir} /> },
              { key: 'x', header: 'Why', cell: (r) => <span className="text-ink-2">{r.note}</span> },
            ]}
          />
        </Card>
        <Card title={`Patterns (${allPatterns.length})`} subtitle="Candlestick, chart and harmonic, newest first" pad={false}>
          <PatternTable patterns={allPatterns} scan={scan} />
        </Card>
      </div>
    </div>
  )
}

function PatternTable({ patterns, scan }: { patterns: PatternSignal[]; scan: ScanResponse }) {
  return (
    <Table
      rows={patterns}
      rowKey={(p) => `${p.category}-${p.name}-${p.index}`}
      maxHeight={420}
      empty="No patterns detected."
      cols={[
        { key: 'n', header: 'Pattern', cell: (p) => <b>{p.name}</b> },
        { key: 'c', header: 'Type', cell: (p) => <span className="text-ink-2">{p.category}</span> },
        { key: 'd', header: 'Direction', cell: (p) => <DirBadge dir={p.direction} /> },
        { key: 'f', header: 'Confidence', align: 'right', cell: (p) => `${Math.round(p.confidence * 100)}%`, sort: (p) => p.confidence },
        { key: 'w', header: 'Candle', cell: (p) => (p.index != null && scan.candles[p.index] ? candleLabel(scan.candles[p.index], scan.interval) : '—'), sort: (p) => p.index },
      ]}
    />
  )
}

function useRows(scan: ScanResponse) {
  return useMemo(() => {
    const closes = scan.candles.map((c) => c.close)
    const bb = bollingerSeries(closes)
    const rsi = rsiSeries(closes)
    const pats = new Map<number, PatternSignal[]>()
    for (const p of [...scan.candlestick_patterns, ...scan.chart_patterns, ...scan.harmonic_patterns]) {
      if (p.index == null) continue
      pats.set(p.index, [...(pats.get(p.index) ?? []), p])
    }
    return scan.candles.map((c, i) => ({ i, label: candleLabel(c, scan.interval), ...c, upper: bb[i].upper, lower: bb[i].lower, rsi: rsi[i], patterns: pats.get(i) ?? [] }))
  }, [scan])
}

function PriceChart({ scan }: { scan: ScanResponse }) {
  const { colors } = useTheme()
  const rows = useRows(scan)
  const marked = rows.filter((r) => r.patterns.some((p) => p.direction !== 'neutral'))
  return (
    <>
      <div className="mb-2">
        <Legend items={[{ label: 'Close', color: colors.accent }, { label: 'Bollinger bands', color: colors.ink2 }, { label: 'Bullish pattern ▲', color: colors.status.good }, { label: 'Bearish pattern ▼', color: colors.status.critical }]} />
      </div>
      <ResponsiveContainer width="100%" height={340}>
        <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 8 }}>
          <CartesianGrid vertical={false} stroke={colors.grid} />
          <XAxis dataKey="label" stroke={colors.axis} tickLine={false} minTickGap={32} />
          <YAxis domain={['auto', 'auto']} stroke="transparent" tickLine={false} width={64} tickFormatter={(v: number) => n(v, 0)} />
          <Tooltip
            cursor={{ stroke: colors.axis, strokeDasharray: '3 3' }}
            content={({ active, payload }: TooltipContentProps<number, string>) => {
              if (!active || !payload?.length) return null
              const r = payload[0].payload as (typeof rows)[number]
              return (
                <TooltipBox
                  title={r.label}
                  rows={[
                    { label: 'Open / High', value: `${n(r.open)} / ${n(r.high)}` },
                    { label: 'Low / Close', value: `${n(r.low)} / ${n(r.close)}`, color: colors.accent },
                    { label: 'Bands', value: r.upper == null ? '—' : `${n(r.lower)} – ${n(r.upper)}`, color: colors.ink2 },
                    { label: 'Volume', value: n(r.volume, 0) },
                    ...r.patterns.map((p) => ({ label: p.name, value: `${p.direction} ${Math.round(p.confidence * 100)}%`, color: p.direction === 'bullish' ? colors.status.good : p.direction === 'bearish' ? colors.status.critical : colors.ink2 })),
                  ]}
                />
              )
            }}
          />
          <Line dataKey="upper" stroke={colors.ink2} strokeWidth={1} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
          <Line dataKey="lower" stroke={colors.ink2} strokeWidth={1} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
          <Line dataKey="close" stroke={colors.accent} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: colors.surface, strokeWidth: 2 }} isAnimationActive={false} />
          {marked.map((r) => {
            const bull = r.patterns.some((p) => p.direction === 'bullish')
            return <ReferenceDot key={r.i} x={r.label} y={bull ? r.low : r.high} r={4} fill={bull ? colors.status.good : colors.status.critical} stroke={colors.surface} strokeWidth={2} />
          })}
        </LineChart>
      </ResponsiveContainer>
    </>
  )
}

function RsiChart({ scan }: { scan: ScanResponse }) {
  const { colors } = useTheme()
  const rows = useRows(scan)
  return (
    <ResponsiveContainer width="100%" height={200}>
      <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 8 }}>
        <CartesianGrid vertical={false} stroke={colors.grid} />
        <XAxis dataKey="label" stroke={colors.axis} tickLine={false} minTickGap={32} />
        <YAxis domain={[0, 100]} ticks={[30, 50, 70]} stroke="transparent" tickLine={false} width={32} />
        <ReferenceLine y={70} stroke={colors.axis} strokeDasharray="4 3" label={{ value: 'overbought', fill: colors.ink2, fontSize: 10, position: 'insideTopRight' }} />
        <ReferenceLine y={30} stroke={colors.axis} strokeDasharray="4 3" label={{ value: 'oversold', fill: colors.ink2, fontSize: 10, position: 'insideBottomRight' }} />
        <Tooltip
          cursor={{ stroke: colors.axis, strokeDasharray: '3 3' }}
          content={({ active, payload }: TooltipContentProps<number, string>) =>
            active && payload?.length ? <TooltipBox title={(payload[0].payload as { label: string }).label} rows={[{ label: 'RSI', value: n(payload[0].value as number, 1), color: colors.accent }]} /> : null
          }
        />
        <Line dataKey="rsi" stroke={colors.accent} strokeWidth={2} dot={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  )
}

function VolumeChart({ scan }: { scan: ScanResponse }) {
  const { colors } = useTheme()
  const rows = useRows(scan)
  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 8 }}>
        <CartesianGrid vertical={false} stroke={colors.grid} />
        <XAxis dataKey="label" stroke={colors.axis} tickLine={false} minTickGap={32} />
        <YAxis stroke="transparent" tickLine={false} width={56} tickFormatter={(v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(0)}k` : String(v))} />
        <Tooltip
          cursor={{ fill: colors.grid, opacity: 0.4 }}
          content={({ active, payload }: TooltipContentProps<number, string>) =>
            active && payload?.length ? <TooltipBox title={(payload[0].payload as { label: string }).label} rows={[{ label: 'Volume', value: n(payload[0].value as number, 0), color: colors.accent }]} /> : null
          }
        />
        <Bar dataKey="volume" fill={colors.accent} radius={[2, 2, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  )
}

/* ------------------------------------------------------------------ watchlist */

interface WatchRow { symbol: string; scan?: ScanResponse; bias?: Bias; error?: string }

function WatchlistScan() {
  const [text, setText] = useState(() => localStorage.getItem('ui.watchlist') ?? 'RELIANCE, INFY, TCS, HDFCBANK, ICICIBANK, SBIN')
  const [interval, setInterval] = useState<Interval>('day')
  const [rows, setRows] = useState<WatchRow[]>([])
  const [busy, setBusy] = useState(false)
  const [picked, setPicked] = useState<ScanResponse | null>(null)

  const run = async () => {
    const symbols = [...new Set(text.split(/[\s,]+/).map((s) => s.trim().toUpperCase()).filter(Boolean))].slice(0, 40)
    localStorage.setItem('ui.watchlist', symbols.join(', '))
    setBusy(true)
    setPicked(null)
    setRows(symbols.map((s) => ({ symbol: s })))
    await pool(symbols, 3, async (symbol) => {
      let row: WatchRow
      try {
        const scan = await kiteApi.scan({ symbol, interval, from_date: defaultFrom(interval), to_date: istDay(), include_candles: true })
        row = { symbol, scan, bias: interpret(scan) }
      } catch (e) {
        row = { symbol, error: (e as Error).message }
      }
      setRows((rs) => rs.map((r) => (r.symbol === symbol ? row : r)))
    })
    setBusy(false)
  }

  return (
    <div className="space-y-5">
      <Card>
        <div className="grid gap-3 md:grid-cols-[1fr_160px_auto] md:items-end">
          <Field label="Symbols (comma or space separated, up to 40)">
            <input className="input uppercase" value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
          <Field label="Interval">
            <select className="input" value={interval} onChange={(e) => setInterval(e.target.value as Interval)}>
              {INTERVALS.map((i) => (
                <option key={i}>{i}</option>
              ))}
            </select>
          </Field>
          <Button variant="primary" loading={busy} onClick={run}>
            <ListChecks className="h-4 w-4" /> Scan all
          </Button>
        </div>
      </Card>
      {rows.length > 0 && (
        <Card title="Results" subtitle="Click a row for its full analysis" pad={false}>
          <Table
            rows={rows}
            rowKey={(r) => r.symbol}
            initialSort={{ key: 'score', dir: 'desc' }}
            onRowClick={(r) => r.scan && setPicked(r.scan)}
            cols={[
              { key: 's', header: 'Symbol', cell: (r) => <b>{r.symbol}</b>, sort: (r) => r.symbol },
              { key: 'c', header: 'Close', align: 'right', cell: (r) => (r.bias ? n(r.bias.lastClose) : r.error ? '' : '…') },
              { key: 'rsi', header: 'RSI', align: 'right', cell: (r) => n(r.scan?.indicators.rsi ?? null, 1), sort: (r) => r.scan?.indicators.rsi as number },
              { key: 'macd', header: 'MACD hist', align: 'right', cell: (r) => n(r.scan?.indicators.macd?.histogram ?? null), sort: (r) => r.scan?.indicators.macd?.histogram },
              { key: 'st', header: 'Stoch %K', align: 'right', cell: (r) => n(r.scan?.indicators.stochastic?.k ?? null, 1) },
              { key: 'pat', header: 'Recent patterns', cell: (r) => (r.bias ? r.bias.recentPatterns.map((p) => p.name).join(', ') || '—' : '') },
              {
                key: 'score',
                header: 'Bias',
                sort: (r) => r.bias?.score,
                cell: (r) => (r.error ? <span className={cx('text-critical')} title={r.error}>failed</span> : r.bias ? <BiasBadge bias={r.bias} /> : <span className="text-ink-2">scanning…</span>),
              },
            ]}
          />
        </Card>
      )}
      {picked && <ScanResult scan={picked} />}
    </div>
  )
}
