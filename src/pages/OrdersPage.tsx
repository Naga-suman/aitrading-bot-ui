import { useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { kiteApi, type BookOrder } from '../api/kite'
import { LedgerOrderDrawer } from '../components/details'
import { Async, Badge, Button, Card, Field, PageHeader, PeriodFilter, Side, Stat, StatusBadge, Table, useToast } from '../components/ui'
import { ago, dateTime, money, n, toneOf } from '../lib/format'
import { errorText } from '../lib/http'
import { presetPeriod } from '../lib/period'
import { useApi } from '../lib/useApi'

const STATUSES = ['', 'COMPLETE', 'OPEN', 'TRIGGER PENDING', 'PLACED', 'CANCELLED', 'REJECTED', 'FAILED', 'UNKNOWN']

/** Who sent the order. The bot tags its entries aitd<decision>, exits aitx<position> and stop-loss orders aits<position>. */
function placedBy(o: BookOrder): { id: 'bot' | 'console' | 'kite'; label: string } {
  const bot = /^ait([dxs])\d+$/.exec(o.client_tag ?? '')
  if (bot) return { id: 'bot', label: `AI bot · ${{ d: 'entry', x: 'exit', s: 'stop loss' }[bot[1] as 'd' | 'x' | 's']}` }
  if (o.source === 'api') return { id: 'console', label: 'This console' }
  return { id: 'kite', label: 'Kite app / broker' }
}

/** One number per order: realised when it closed a position, live while its shares are held. */
function pnlOf(o: BookOrder): number | null {
  const realised = o.pnl?.closed_quantity ? o.pnl.net_pnl : null
  if (realised == null && o.unrealised_pnl == null) return null
  return (realised ?? 0) + (o.unrealised_pnl ?? 0)
}

function PnlCell({ o }: { o: BookOrder }) {
  const v = pnlOf(o)
  const closed = !!o.pnl?.closed_quantity
  let note: string
  if (o.exit_missing) note = 'exit not recorded'
  else if (closed && o.open_quantity) note = 'part closed, part open'
  else if (closed) note = o.pnl!.charges_complete ? 'net of charges' : 'charges pending'
  else if (o.open_quantity) note = v == null ? 'open, no live price' : `live, ${o.open_quantity} open`
  else if (o.pnl?.unmatched_quantity) note = 'buy not recorded'
  else if (o.pnl?.opened_quantity) note = 'counted on the exit order'
  else return <span className="text-ink-2">—</span>
  return (
    <div>
      {v != null && <b className={toneOf(v)}>{money(v, { signed: true })}</b>}
      <div className="text-[11px] text-ink-2">{note}</div>
    </div>
  )
}

export default function OrdersPage() {
  const toast = useToast()
  const [period, setPeriod] = useState(() => presetPeriod('today'))
  const [symbol, setSymbol] = useState('')
  const [status, setStatus] = useState('')
  const [by, setBy] = useState('')
  const [open, setOpen] = useState<number | null>(null)
  const [syncing, setSyncing] = useState(false)
  const query = { from_date: period.from, to_date: period.to, symbol: symbol.trim().toUpperCase(), status }
  const state = useApi(() => kiteApi.orderBook(query), [query], { interval: 15_000 })
  const tracking = state.data?.tracking

  async function sync() {
    setSyncing(true)
    try {
      const s = await kiteApi.ledgerSync()
      toast('good', `Synced: ${s.orders_seen} orders seen, ${s.orders_created} new, ${s.orders_updated} updated.`)
      s.warnings.forEach((w) => toast('warning', w))
      state.reload()
    } catch (e) {
      toast('critical', errorText(e))
    } finally {
      setSyncing(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Orders"
        subtitle="Every order on your Zerodha account, from the AI bot, this console or the Kite app, with its profit and loss."
        actions={
          <>
            {tracking && (
              <Badge tone={tracking.error ? 'critical' : tracking.enabled ? 'good' : 'neutral'}>
                {tracking.error ? 'Tracking stopped' : !tracking.enabled ? 'Auto-tracking off' : tracking.last_sync_at ? `Tracking · checked ${ago(tracking.last_sync_at)}` : 'Tracking · starting'}
              </Badge>
            )}
            <Button size="sm" loading={syncing} onClick={sync}>
              <RefreshCw className="h-3.5 w-3.5" /> Sync now
            </Button>
          </>
        }
      />
      {tracking?.error && (
        <div className="mb-4 rounded-lg border border-warning/30 bg-warning/10 px-4 py-2 text-sm">
          {tracking.error} <span className="text-ink-2">Zerodha clears its order list overnight, so reconnect today to keep today's orders.</span>
        </div>
      )}
      <div className="mb-4">
        <PeriodFilter value={period} onChange={setPeriod} />
      </div>
      <Async state={state}>
        {({ summary: s, orders, truncated, price_error }) => {
          const rows = by ? orders.filter((o) => placedBy(o).id === by) : orders
          return (
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                <Stat label="Net P&L (closed)" value={money(s.net_pnl, { signed: true })} tone={toneOf(s.net_pnl)} sub={`${s.winners} won · ${s.losers} lost`} />
                <Stat label="Gross P&L (closed)" value={money(s.gross_pnl, { signed: true })} tone={toneOf(s.gross_pnl)} sub="before charges" />
                <Stat label="Live P&L (open)" value={money(s.unrealised_pnl, { signed: true })} tone={toneOf(s.unrealised_pnl)} sub={price_error ? 'live prices unavailable' : 'before charges'} />
                <Stat label="Charges paid" value={money(s.charges_paid)} sub="all orders listed" />
                <Stat label="Orders" value={s.orders} sub={`${s.completed} complete · ${s.failed} rejected`} />
              </div>
              <Card title="All orders" subtitle="Refreshes every 15 seconds. Click an order for its fills, charges and status changes." pad={false}>
                <div className="grid grid-cols-1 gap-3 border-b border-line p-4 sm:grid-cols-3">
                  <Field label="Symbol">
                    <input className="input uppercase" value={symbol} placeholder="Exact symbol, e.g. SBIN" onChange={(e) => setSymbol(e.target.value)} />
                  </Field>
                  <Field label="Status">
                    <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
                      {STATUSES.map((x) => (
                        <option key={x} value={x}>
                          {x || 'Any'}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Placed by (table only)">
                    <select className="input" value={by} onChange={(e) => setBy(e.target.value)}>
                      <option value="">Anyone</option>
                      <option value="bot">AI bot</option>
                      <option value="console">This console</option>
                      <option value="kite">Kite app / broker</option>
                    </select>
                  </Field>
                </div>
                {truncated && <p className="border-b border-line px-4 py-2 text-xs text-warning">Only the newest {orders.length} orders are shown and totalled. Pick a shorter period.</p>}
                <Table
                  rows={rows}
                  rowKey={(o) => o.id}
                  onRowClick={(o) => setOpen(o.id)}
                  empty="No orders in this period."
                  initialSort={{ key: 't', dir: 'desc' }}
                  cols={[
                    { key: 't', header: 'Time', cell: (o) => dateTime(o.order_timestamp ?? o.created_at), sort: (o) => Date.parse(o.order_timestamp ?? o.created_at) },
                    { key: 's', header: 'Symbol', cell: (o) => <b>{o.tradingsymbol}</b>, sort: (o) => o.tradingsymbol },
                    { key: 'sd', header: 'Side', cell: (o) => <Side side={o.transaction_type} /> },
                    { key: 'ty', header: 'Type', cell: (o) => `${o.product === 'MIS' ? 'Intraday' : o.product === 'CNC' ? 'Delivery' : (o.product ?? '')} · ${o.order_type ?? ''}` },
                    { key: 'q', header: 'Filled', align: 'right', cell: (o) => `${o.filled_quantity}/${o.quantity ?? '—'}` },
                    { key: 'p', header: 'Avg price', align: 'right', cell: (o) => n(o.average_price) },
                    { key: 'v', header: 'Value', align: 'right', cell: (o) => (o.average_price ? money(o.average_price * o.filled_quantity) : '—'), sort: (o) => (o.average_price ?? 0) * o.filled_quantity },
                    { key: 'c', header: 'Charges', align: 'right', cell: (o) => money(o.charges?.total), sort: (o) => o.charges?.total },
                    { key: 'pl', header: 'P&L', align: 'right', cell: (o) => <PnlCell o={o} />, sort: pnlOf },
                    {
                      key: 'st',
                      header: 'Status',
                      cell: (o) => {
                        const why = o.error ?? o.status_message
                        return (
                          <div title={why ?? ''}>
                            <StatusBadge status={o.status} />
                            {why && <div className="mt-0.5 max-w-56 truncate text-[11px] text-ink-2">{why}</div>}
                          </div>
                        )
                      },
                    },
                    { key: 'by', header: 'Placed by', cell: (o) => <span className="text-ink-2">{placedBy(o).label}</span> },
                    { key: 'id', header: 'Kite order id', cell: (o) => <span className="text-ink-2">{o.order_id ?? '—'}</span> },
                  ]}
                />
              </Card>
            </div>
          )
        }}
      </Async>
      <LedgerOrderDrawer id={open} onClose={() => setOpen(null)} />
    </>
  )
}
