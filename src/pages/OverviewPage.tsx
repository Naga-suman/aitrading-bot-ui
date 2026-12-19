import { useMemo, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { aiApi, type AiPosition, type DailySummary } from '../api/ai'
import { kiteApi, type PnlLine } from '../api/kite'
import { CumulativeLine, MeterList, Meter, PnlBars, type DayValue } from '../components/charts'
import { AiPositionDrawer, LedgerOrderDrawer } from '../components/details'
import { Async, Badge, Button, Card, Drawer, ErrorBox, PageHeader, PeriodFilter, Segmented, Side, Stat, StatusBadge, Table, type Col } from '../components/ui'
import { dateOnly, dateTime, isNum, istDay, money, n, pct, toneOf, tradeChangePct } from '../lib/format'
import { daysOf, inPeriod, presetPeriod, type Period } from '../lib/period'
import { useApi } from '../lib/useApi'

type Source = 'bot' | 'broker'
type Mode = 'ALL' | 'LIVE' | 'PAPER'
type Outcome = 'all' | 'win' | 'loss' | 'open'

/** One row of the trade-wise table, from either source. */
interface TradeRow {
  key: string
  id: number
  kind: 'bot' | 'broker'
  symbol: string
  side: string
  product: string
  qty: number
  entry: number | null
  exit: number | null
  change: number | null
  gross: number | null
  charges: number | null
  net: number | null
  status: string
  at: string | null
  mode?: string
  reason?: string | null
}

function fromPosition(p: AiPosition): TradeRow {
  const exit = p.exit_price ?? p.last_price
  const open = !p.closed_at
  return {
    key: `b${p.id}`,
    id: p.id,
    kind: 'bot',
    symbol: p.symbol,
    side: p.side,
    product: p.product,
    qty: p.quantity,
    entry: p.entry_price,
    exit,
    change: tradeChangePct(p.side, p.entry_price, exit),
    gross: open ? p.unrealized_pnl : p.realized_pnl,
    charges: p.charges_total,
    net: open ? null : p.net_pnl,
    status: p.status,
    at: p.closed_at ?? p.opened_at ?? p.created_at,
    mode: p.is_paper ? 'PAPER' : 'LIVE',
    reason: p.exit_reason,
  }
}

function fromLine(l: PnlLine): TradeRow {
  // A closing SELL closed a long (BUY) position and vice versa.
  const side = l.transaction_type === 'SELL' ? 'BUY' : 'SELL'
  return {
    key: `k${l.id}`,
    id: l.id,
    kind: 'broker',
    symbol: l.tradingsymbol ?? '—',
    side,
    product: l.product ?? '—',
    qty: l.closed_quantity,
    entry: l.avg_entry_price,
    exit: l.exit_price,
    change: tradeChangePct(side, l.avg_entry_price, l.exit_price),
    gross: l.gross_pnl,
    charges: l.charges,
    net: l.net_pnl,
    status: l.charges_complete ? 'CLOSED' : 'CHARGES PENDING',
    at: l.closed_at,
  }
}

export default function OverviewPage() {
  const [period, setPeriod] = useState<Period>(() => presetPeriod('30d'))
  const [source, setSource] = useState<Source>('bot')
  const [mode, setMode] = useState<Mode>('ALL')
  const [symbol, setSymbol] = useState('')
  const [outcome, setOutcome] = useState<Outcome>('all')
  const [day, setDay] = useState<string | null>(null)
  const [posId, setPosId] = useState<number | null>(null)
  const [ledgerId, setLedgerId] = useState<number | null>(null)

  // live account snapshot
  const margins = useApi(() => kiteApi.margins(), [], { interval: 60_000 })
  const kitePositions = useApi(() => kiteApi.positions(), [], { interval: 30_000 })
  // period data
  const daily = useApi(() => aiApi.daily({ from_date: period.from, to_date: period.to, mode: mode === 'ALL' ? undefined : mode }), [period, mode], { enabled: source === 'bot' })
  const botPositions = useApi(() => aiApi.positions(undefined, 500), [], { interval: 60_000 })
  const ledger = useApi(() => kiteApi.pnl({ from_date: period.from, to_date: period.to }), [period], { enabled: source === 'broker' })

  const openKite = (kitePositions.data ?? []).filter((p) => p.quantity !== 0)
  const unrealized = openKite.reduce((s, p) => s + (p.unrealised ?? p.pnl ?? 0), 0)
  const dayPnlKite = (kitePositions.data ?? []).reduce((s, p) => s + (p.pnl ?? 0), 0)
  const botActive = (botPositions.data ?? []).filter((p) => !p.closed_at && !['FAILED'].includes(p.status))
  const eq = margins.data?.equity

  // trades in the period
  const trades: TradeRow[] = useMemo(() => {
    if (source === 'broker') return (ledger.data?.lines ?? []).filter((l) => l.closed_quantity > 0).map(fromLine)
    return (botPositions.data ?? [])
      .filter((p) => p.status !== 'FAILED')
      .filter((p) => mode === 'ALL' || (mode === 'PAPER') === p.is_paper)
      .filter((p) => inPeriod(p.closed_at ?? p.opened_at ?? p.created_at, period))
      .map(fromPosition)
  }, [source, ledger.data, botPositions.data, mode, period])

  const filtered = trades.filter((t) => {
    if (symbol && !t.symbol.includes(symbol.toUpperCase())) return false
    if (outcome === 'win') return isNum(t.net) && t.net > 0
    if (outcome === 'loss') return isNum(t.net) && t.net < 0
    if (outcome === 'open') return t.net == null
    return true
  })

  // KPIs and series
  const k = useMemo(() => {
    if (source === 'broker') {
      const r = ledger.data
      if (!r) return null
      const byDay = new Map<string, number>()
      for (const l of r.lines) if (l.closed_at) byDay.set(istDay(l.closed_at), (byDay.get(istDay(l.closed_at)) ?? 0) + l.net_pnl)
      return {
        net: r.net_pnl,
        gross: r.gross_pnl,
        charges: r.all_charges_paid,
        winners: r.winners,
        losers: r.losers,
        closed: r.trades_closed,
        orders: r.lines.length,
        turnover: null as number | null,
        byDay,
        chargeParts: null as null | [string, number][],
      }
    }
    const r = daily.data
    if (!r) return null
    const t = Object.values(r.totals)
    const sum = (f: keyof DailySummary) => t.reduce((s, x) => s + ((x?.[f as keyof typeof x] as number) ?? 0), 0)
    const byDay = new Map<string, number>()
    for (const d of r.days) byDay.set(d.trade_date, (byDay.get(d.trade_date) ?? 0) + d.net_pnl)
    return {
      net: sum('net_pnl'),
      gross: sum('gross_pnl'),
      charges: sum('total_charges'),
      winners: sum('winners'),
      losers: sum('losers'),
      closed: sum('positions_closed'),
      orders: sum('orders_executed'),
      turnover: sum('turnover'),
      byDay,
      chargeParts: [
        ['Brokerage', sum('brokerage')],
        ['STT', sum('stt')],
        ['Exchange txn', sum('exchange_txn_charge')],
        ['GST', sum('gst')],
        ['Stamp duty', sum('stamp_duty')],
        ['SEBI', sum('sebi_charge')],
        ['DP', sum('dp_charge')],
      ] as [string, number][],
    }
  }, [source, ledger.data, daily.data])

  const series: DayValue[] = useMemo(() => (k ? daysOf(period).map((d) => ({ day: d, value: Math.round((k.byDay.get(d) ?? 0) * 100) / 100 })) : []), [k, period])
  const cumulative: DayValue[] = useMemo(() => {
    const out: DayValue[] = []
    for (const d of series) out.push({ day: d.day, value: Math.round(((out.at(-1)?.value ?? 0) + d.value) * 100) / 100 })
    return out
  }, [series])

  const bySymbol = useMemo(() => {
    const m = new Map<string, { n: number; w: number; l: number; net: number }>()
    for (const t of trades) {
      const e = m.get(t.symbol) ?? { n: 0, w: 0, l: 0, net: 0 }
      e.n++
      if (isNum(t.net)) {
        e.net += t.net
        if (t.net > 0) e.w++
        else if (t.net < 0) e.l++
      }
      m.set(t.symbol, e)
    }
    return [...m.entries()].map(([s, v]) => ({ symbol: s, ...v })).sort((a, b) => Math.abs(b.net) - Math.abs(a.net))
  }, [trades])

  const periodError = source === 'bot' ? daily.error : ledger.error
  const winRate = k && k.winners + k.losers > 0 ? k.winners / (k.winners + k.losers) : null

  const cols: Col<TradeRow>[] = [
    { key: 'at', header: 'Time', cell: (t) => dateTime(t.at), sort: (t) => t.at },
    { key: 'sym', header: 'Symbol', cell: (t) => <b>{t.symbol}</b>, sort: (t) => t.symbol },
    { key: 'side', header: 'Side', cell: (t) => <Side side={t.side} /> },
    { key: 'prod', header: 'Product', cell: (t) => t.product },
    ...(source === 'bot' ? [{ key: 'mode', header: 'Mode', cell: (t: TradeRow) => <Badge tone={t.mode === 'PAPER' ? 'info' : 'good'}>{t.mode}</Badge> }] : []),
    { key: 'qty', header: 'Qty', align: 'right', cell: (t) => t.qty, sort: (t) => t.qty },
    { key: 'entry', header: 'Entry', align: 'right', cell: (t) => n(t.entry) },
    { key: 'exit', header: 'Exit / LTP', align: 'right', cell: (t) => n(t.exit) },
    { key: 'chg', header: 'Change', align: 'right', cell: (t) => <span className={toneOf(t.change)}>{pct(t.change, { signed: true })}</span>, sort: (t) => t.change },
    { key: 'gross', header: 'Gross', align: 'right', cell: (t) => <span className={toneOf(t.gross)}>{money(t.gross, { signed: true })}</span>, sort: (t) => t.gross },
    { key: 'chgs', header: 'Charges', align: 'right', cell: (t) => money(t.charges), sort: (t) => t.charges },
    { key: 'net', header: 'Net', align: 'right', cell: (t) => <b className={toneOf(t.net)}>{money(t.net, { signed: true })}</b>, sort: (t) => t.net },
    { key: 'st', header: 'Status', cell: (t) => <StatusBadge status={t.status} /> },
    ...(source === 'bot' ? [{ key: 'why', header: 'Exit reason', cell: (t: TradeRow) => <span className="text-ink-2">{t.reason ?? '—'}</span> }] : []),
  ]

  return (
    <>
      <PageHeader
        title="Overview"
        subtitle="Account, profit & loss and every trade for the period you choose."
        actions={
          <Button
            size="sm"
            onClick={() => {
              margins.reload()
              kitePositions.reload()
              botPositions.reload()
              if (source === 'bot') daily.reload()
              else ledger.reload()
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </Button>
        }
      />

      {/* live account */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Funds available (equity)" value={money(eq?.available?.live_balance ?? eq?.net, { whole: true })} sub={eq ? `Net ${money(eq.net, { whole: true })} · used ${money(eq.utilised?.debits, { whole: true })}` : margins.error ? 'Kite unavailable' : '…'} />
        <Stat label="Today's P&L (Kite positions)" value={money(dayPnlKite, { signed: true })} tone={toneOf(dayPnlKite)} sub={kitePositions.data ? `${openKite.length} open · unrealised ${money(unrealized, { signed: true })}` : kitePositions.error ? 'Kite unavailable' : '…'} />
        <Stat label="Bot positions active" value={botPositions.data ? botActive.length : '—'} sub={botPositions.data ? `unrealised ${money(botActive.reduce((s, p) => s + (p.unrealized_pnl ?? 0), 0), { signed: true })}` : botPositions.error ? 'AI service unavailable' : '…'} />
        <Stat label="Win rate (period)" value={winRate == null ? '—' : pct(winRate, { ratio: true, digits: 0 })} sub={k ? `${k.winners} won · ${k.losers} lost` : '…'} />
      </div>

      {/* filters */}
      <div className="my-5 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-3">
        <PeriodFilter value={period} onChange={setPeriod} />
        <span className="hidden h-6 w-px bg-line md:block" />
        <Segmented<Source> value={source} onChange={setSource} options={[{ id: 'bot', label: 'Bot (AI service)' }, { id: 'broker', label: 'Broker (Kite ledger)' }]} />
        {source === 'bot' && <Segmented<Mode> value={mode} onChange={setMode} options={[{ id: 'ALL', label: 'Live + paper' }, { id: 'LIVE', label: 'Live' }, { id: 'PAPER', label: 'Paper' }]} />}
      </div>

      {periodError ? <div className="mb-4"><ErrorBox error={periodError} onRetry={source === 'bot' ? daily.reload : ledger.reload} /></div> : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Net P&L" value={money(k?.net, { signed: true })} tone={toneOf(k?.net)} sub="after all charges" />
        <Stat label="Gross P&L" value={money(k?.gross, { signed: true })} tone={toneOf(k?.gross)} sub="price move × quantity" />
        <Stat label="Charges paid" value={money(k?.charges)} sub={k && isNum(k.gross) && k.gross !== 0 ? `${pct((k.charges / Math.abs(k.gross)) * 100, { digits: 1 })} of gross` : ' '} />
        <Stat label="Trades closed" value={k?.closed ?? '—'} sub={k ? `${k.orders} orders executed` : ' '} />
        <Stat label="Turnover" value={k?.turnover != null ? money(k.turnover, { whole: true }) : '—'} sub={source === 'broker' ? 'not in ledger report' : ' '} />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Card title="Daily net P&L" subtitle={source === 'bot' ? 'Click a day for its orders' : 'By IST day the trade closed'}>
          {k ? <PnlBars data={series} onPick={source === 'bot' ? setDay : undefined} /> : <div className="h-[240px]" />}
        </Card>
        <Card title="Cumulative net P&L">{k ? <CumulativeLine data={cumulative} /> : <div className="h-[240px]" />}</Card>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Card title="By symbol" subtitle="Net P&L per stock · click to filter the trades below" className="xl:col-span-2">
          <MeterList
            rows={bySymbol.slice(0, 12).map((s) => ({
              key: s.symbol,
              label: s.symbol,
              value: s.net,
              color: s.net >= 0 ? 'var(--pos-fill)' : 'var(--neg-fill)',
              sub: <span className="text-ink-2">· {s.n} trades, {s.w}W/{s.l}L</span>,
            }))}
            format={(v) => money(v, { signed: true })}
            onPick={(s) => setSymbol(s === symbol ? '' : s)}
          />
        </Card>
        <Card title={source === 'bot' ? 'Where the charges went' : 'Results'}>
          {source === 'bot' && k?.chargeParts ? (
            <MeterList rows={k.chargeParts.filter(([, v]) => v > 0).map(([l, v]) => ({ key: l, label: l, value: v }))} format={(v) => money(v)} />
          ) : (
            <div className="space-y-4">
              <Meter value={winRate ?? 0} label="Winning trades" />
              <div className="text-sm text-ink-2">Charges on closed round trips: {money(ledger.data?.charges_on_closed)}</div>
            </div>
          )}
        </Card>
      </div>

      <Card
        className="mt-5"
        title="Trades"
        subtitle={source === 'bot' ? 'Positions the bot opened or closed in the period (live and paper). Click for details and charges.' : 'Orders that closed a position (FIFO matched). Click for the order\'s status changes.'}
        actions={
          <>
            <input className="input !w-40 !py-1 text-xs" placeholder="Filter symbol" value={symbol} onChange={(e) => setSymbol(e.target.value)} />
            <Segmented<Outcome> value={outcome} onChange={setOutcome} options={[{ id: 'all', label: 'All' }, { id: 'win', label: 'Profit' }, { id: 'loss', label: 'Loss' }, { id: 'open', label: 'Open' }]} />
          </>
        }
        pad={false}
      >
        <Async<unknown> state={source === 'bot' ? botPositions : ledger}>
          {() => (
            <Table
              rows={filtered}
              cols={cols}
              rowKey={(t) => t.key}
              initialSort={{ key: 'at', dir: 'desc' }}
              maxHeight={560}
              empty="No trades in this period."
              onRowClick={(t) => (t.kind === 'bot' ? setPosId(t.id) : setLedgerId(t.id))}
            />
          )}
        </Async>
        {filtered.length > 0 && (
          <div className="flex flex-wrap gap-4 border-t border-line px-4 py-2 text-xs text-ink-2">
            <span>{filtered.length} trades</span>
            <span>
              Net <b className={toneOf(filtered.reduce((s, t) => s + (t.net ?? 0), 0))}>{money(filtered.reduce((s, t) => s + (t.net ?? 0), 0), { signed: true })}</b>
            </span>
            <span>Charges {money(filtered.reduce((s, t) => s + (t.charges ?? 0), 0))}</span>
          </div>
        )}
      </Card>

      {source === 'bot' && daily.data && daily.data.days.length > 0 && (
        <Card className="mt-5" title="Daily summary" subtitle="Table view of the charts above" pad={false}>
          <Table
            rows={daily.data.days}
            rowKey={(d) => `${d.trade_date}-${d.mode}`}
            onRowClick={(d) => setDay(d.trade_date)}
            cols={[
              { key: 'd', header: 'Day', cell: (d) => dateOnly(d.trade_date), sort: (d) => d.trade_date },
              { key: 'm', header: 'Mode', cell: (d) => <Badge tone={d.mode === 'PAPER' ? 'info' : 'good'}>{d.mode}</Badge> },
              { key: 'o', header: 'Orders', align: 'right', cell: (d) => `${d.orders_executed} (${d.buy_orders}B/${d.sell_orders}S)` },
              { key: 'f', header: 'Failed', align: 'right', cell: (d) => d.orders_failed },
              { key: 'oc', header: 'Opened/closed', align: 'right', cell: (d) => `${d.positions_opened}/${d.positions_closed}` },
              { key: 'wl', header: 'W/L', align: 'right', cell: (d) => `${d.winners}/${d.losers}` },
              { key: 't', header: 'Turnover', align: 'right', cell: (d) => money(d.turnover, { whole: true }) },
              { key: 'g', header: 'Gross', align: 'right', cell: (d) => <span className={toneOf(d.gross_pnl)}>{money(d.gross_pnl, { signed: true })}</span>, sort: (d) => d.gross_pnl },
              { key: 'c', header: 'Charges', align: 'right', cell: (d) => money(d.total_charges) },
              { key: 'n', header: 'Net', align: 'right', cell: (d) => <b className={toneOf(d.net_pnl)}>{money(d.net_pnl, { signed: true })}</b>, sort: (d) => d.net_pnl },
            ]}
          />
        </Card>
      )}

      <DayDrawer day={day} mode={mode} onClose={() => setDay(null)} onPosition={setPosId} />
      <AiPositionDrawer id={posId} onClose={() => setPosId(null)} />
      <LedgerOrderDrawer id={ledgerId} onClose={() => setLedgerId(null)} />
    </>
  )
}

function DayDrawer({ day, mode, onClose, onPosition }: { day: string | null; mode: Mode; onClose: () => void; onPosition: (id: number) => void }) {
  const state = useApi(() => aiApi.dailyDetail(day!, mode === 'ALL' ? undefined : mode), [day, mode], { enabled: day != null })
  return (
    <Drawer open={day != null} onClose={onClose} title={`Orders on ${dateOnly(day)}`} wide>
      <Async state={state}>
        {(d) => (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {d.summary.map((s) => (
                <Stat key={s.mode} label={`${s.mode} net`} value={money(s.net_pnl, { signed: true })} tone={toneOf(s.net_pnl)} sub={`gross ${money(s.gross_pnl, { signed: true })} · charges ${money(s.total_charges)}`} />
              ))}
            </div>
            <Table
              rows={d.orders}
              rowKey={(o) => `${o.mode}-${o.id}`}
              onRowClick={(o) => onPosition(o.position_id)}
              cols={[
                { key: 'm', header: 'Mode', cell: (o) => <Badge tone={o.mode === 'PAPER' ? 'info' : 'good'}>{o.mode}</Badge> },
                { key: 's', header: 'Symbol', cell: (o) => <b>{o.symbol}</b> },
                { key: 'l', header: 'Leg', cell: (o) => o.leg },
                { key: 'sd', header: 'Side', cell: (o) => <Side side={o.transaction_type} /> },
                { key: 'q', header: 'Qty', align: 'right', cell: (o) => o.quantity },
                { key: 'p', header: 'Price', align: 'right', cell: (o) => n(o.price) },
                { key: 't', header: 'Turnover', align: 'right', cell: (o) => money(o.turnover) },
                { key: 'c', header: 'Charges', align: 'right', cell: (o) => money(o.total) },
                { key: 'st', header: 'Charges status', cell: (o) => <StatusBadge status={o.status} /> },
              ]}
            />
          </div>
        )}
      </Async>
    </Drawer>
  )
}
