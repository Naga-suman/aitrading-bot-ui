import { useState } from 'react'
import { Link } from 'react-router-dom'
import { LogOut, PlugZap, RefreshCw, Rocket } from 'lucide-react'
import { kiteApi, type KiteOrder, type SegmentMargin } from '../api/kite'
import { LedgerOrderDrawer } from '../components/details'
import { Async, Badge, Button, Card, Confirm, Field, KV, PageHeader, Side, Stat, StatusBadge, Table, Tabs, useToast } from '../components/ui'
import { dateTime, money, n, pct, toneOf } from '../lib/format'
import { errorText } from '../lib/http'
import { useKiteSession } from '../lib/kiteSession'
import { useApi } from '../lib/useApi'

type Tab = 'account' | 'positions' | 'holdings' | 'orders' | 'ledger'

export default function KitePage() {
  const [tab, setTab] = useState<Tab>('account')
  return (
    <>
      <PageHeader
        title="Kite account"
        subtitle="Your Zerodha account through kite-connect-analysis."
        actions={
          <Link to="/trade">
            <Button variant="primary">
              <Rocket className="h-4 w-4" /> Place a trade
            </Button>
          </Link>
        }
      />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'account', label: 'Session & funds' },
          { id: 'positions', label: 'Positions' },
          { id: 'holdings', label: 'Holdings' },
          { id: 'orders', label: "Today's orders" },
          { id: 'ledger', label: 'Order ledger' },
        ]}
      />
      {tab === 'account' && <AccountTab />}
      {tab === 'positions' && <PositionsTab />}
      {tab === 'holdings' && <HoldingsTab />}
      {tab === 'orders' && <OrdersTab />}
      {tab === 'ledger' && <LedgerTab />}
    </>
  )
}

function SegmentCard({ title, seg }: { title: string; seg?: SegmentMargin }) {
  if (!seg) return null
  return (
    <Card title={title} actions={<Badge tone={seg.enabled === false ? 'neutral' : 'good'}>{seg.enabled === false ? 'disabled' : 'enabled'}</Badge>}>
      <KV
        items={[
          ['Net', <b>{money(seg.net)}</b>],
          ['Live balance', money(seg.available?.live_balance)],
          ['Cash', money(seg.available?.cash)],
          ['Opening balance', money(seg.available?.opening_balance)],
          ['Collateral', money(seg.available?.collateral)],
          ['Intraday pay-in', money(seg.available?.intraday_payin)],
          ...Object.entries(seg.utilised ?? {})
            .filter(([, v]) => v)
            .map(([k, v]) => [`Used: ${k.replace(/_/g, ' ')}`, money(v)] as [string, string]),
        ]}
      />
    </Card>
  )
}

function AccountTab() {
  const toast = useToast()
  const { status, profile, connect, disconnect, refresh } = useKiteSession()
  const margins = useApi(() => kiteApi.margins(), [status], { enabled: status === 'connected' })
  const [busy, setBusy] = useState(false)
  const [confirmOut, setConfirmOut] = useState(false)

  return (
    <div className="space-y-5">
      <Card
        title="Kite Connect session"
        subtitle="Held by kite-connect-analysis. Kite ends it every day early morning, and a restart of that service clears it: connect again when asked."
        actions={<StatusBadge status={status.toUpperCase()} />}
      >
        {status === 'connected' && profile ? (
          <div className="flex flex-wrap items-start justify-between gap-4">
            <KV
              items={[
                ['User', `${profile.user_name ?? ''} (${profile.user_id})`],
                ['Email', profile.email ?? '—'],
                ['Broker', profile.broker ?? '—'],
                ['Exchanges', (profile.exchanges ?? []).join(', ') || '—'],
                ['Products', (profile.products ?? []).join(', ') || '—'],
              ]}
            />
            <div className="flex gap-2">
              <Button onClick={() => refresh()}>
                <RefreshCw className="h-4 w-4" /> Re-check
              </Button>
              <Button variant="danger" onClick={() => setConfirmOut(true)}>
                <LogOut className="h-4 w-4" /> Disconnect Kite
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <p className="flex-1 text-sm text-ink-2">
              {status === 'unreachable'
                ? 'kite-connect-analysis is not reachable. Start it, then re-check.'
                : 'Not connected. You will log in on Zerodha and come back here; the request token is exchanged for an access token by the service.'}
            </p>
            <Button onClick={() => refresh()}>Re-check</Button>
            {status !== 'unreachable' && (
              <Button
                variant="primary"
                loading={busy}
                onClick={async () => {
                  setBusy(true)
                  try {
                    await connect('/kite')
                  } catch (e) {
                    toast('critical', errorText(e))
                    setBusy(false)
                  }
                }}
              >
                <PlugZap className="h-4 w-4" /> Connect Kite
              </Button>
            )}
          </div>
        )}
        <p className="mt-4 text-xs text-ink-2">
          One-time setup: in the Kite developer console set this app's Redirect URL to <code className="rounded bg-surface-2 px-1">{window.location.origin}/kite/callback</code>.
        </p>
      </Card>
      {status === 'connected' && (
        <Async state={margins}>
          {(m) => (
            <div className="grid gap-5 lg:grid-cols-2">
              <SegmentCard title="Equity funds" seg={m.equity} />
              <SegmentCard title="Commodity funds" seg={m.commodity} />
            </div>
          )}
        </Async>
      )}
      <Confirm
        open={confirmOut}
        onClose={() => setConfirmOut(false)}
        danger
        title="Disconnect Kite?"
        confirmLabel="Disconnect"
        run={async () => {
          await disconnect()
          toast('info', 'Kite session ended.')
        }}
      >
        This invalidates the access token on Kite. The AI service can no longer trade or read prices until you connect again.
      </Confirm>
    </div>
  )
}

function PositionsTab() {
  const state = useApi(() => kiteApi.positions(), [], { interval: 15_000 })
  return (
    <Async state={state}>
      {(rows) => {
        const pnl = rows.reduce((s, p) => s + (p.pnl ?? 0), 0)
        const open = rows.filter((p) => p.quantity !== 0)
        return (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Day P&L" value={money(pnl, { signed: true })} tone={toneOf(pnl)} />
              <Stat label="Open positions" value={open.length} />
              <Stat label="Realised" value={money(rows.reduce((s, p) => s + (p.realised ?? 0), 0), { signed: true })} />
              <Stat label="Unrealised" value={money(rows.reduce((s, p) => s + (p.unrealised ?? 0), 0), { signed: true })} />
            </div>
            <Card title="Net positions" subtitle="Refreshes every 15 seconds" pad={false}>
              <Table
                rows={rows}
                rowKey={(p) => `${p.exchange}:${p.tradingsymbol}:${p.product}`}
                empty="No positions today."
                cols={[
                  { key: 's', header: 'Symbol', cell: (p) => <b>{p.tradingsymbol}</b>, sort: (p) => p.tradingsymbol },
                  { key: 'pr', header: 'Product', cell: (p) => p.product },
                  { key: 'q', header: 'Qty', align: 'right', cell: (p) => <span className={toneOf(p.quantity)}>{p.quantity}</span> },
                  { key: 'a', header: 'Avg', align: 'right', cell: (p) => n(p.average_price) },
                  { key: 'l', header: 'LTP', align: 'right', cell: (p) => n(p.last_price) },
                  {
                    key: 'c',
                    header: 'Change',
                    align: 'right',
                    cell: (p) => {
                      const c = p.average_price ? ((p.last_price - p.average_price) / p.average_price) * 100 * Math.sign(p.quantity || 1) : null
                      return <span className={toneOf(c)}>{pct(c, { signed: true })}</span>
                    },
                  },
                  { key: 'p', header: 'P&L', align: 'right', cell: (p) => <b className={toneOf(p.pnl)}>{money(p.pnl, { signed: true })}</b>, sort: (p) => p.pnl },
                ]}
              />
            </Card>
          </div>
        )
      }}
    </Async>
  )
}

function HoldingsTab() {
  const state = useApi(() => kiteApi.holdings(), [])
  return (
    <Async state={state}>
      {(rows) => {
        const invested = rows.reduce((s, h) => s + h.average_price * h.quantity, 0)
        const value = rows.reduce((s, h) => s + h.last_price * h.quantity, 0)
        const day = rows.reduce((s, h) => s + (h.day_change ?? 0) * h.quantity, 0)
        return (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Invested" value={money(invested, { whole: true })} />
              <Stat label="Current value" value={money(value, { whole: true })} />
              <Stat label="Total P&L" value={money(value - invested, { signed: true, whole: true })} tone={toneOf(value - invested)} sub={invested ? pct(((value - invested) / invested) * 100, { signed: true }) : ' '} />
              <Stat label="Day change" value={money(day, { signed: true, whole: true })} tone={toneOf(day)} />
            </div>
            <Card pad={false}>
              <Table
                rows={rows}
                rowKey={(h) => `${h.exchange}:${h.tradingsymbol}`}
                empty="No holdings."
                initialSort={{ key: 'p', dir: 'desc' }}
                cols={[
                  { key: 's', header: 'Symbol', cell: (h) => <b>{h.tradingsymbol}</b>, sort: (h) => h.tradingsymbol },
                  { key: 'q', header: 'Qty', align: 'right', cell: (h) => h.quantity },
                  { key: 'a', header: 'Avg cost', align: 'right', cell: (h) => n(h.average_price) },
                  { key: 'l', header: 'LTP', align: 'right', cell: (h) => n(h.last_price) },
                  { key: 'v', header: 'Value', align: 'right', cell: (h) => money(h.last_price * h.quantity), sort: (h) => h.last_price * h.quantity },
                  { key: 'd', header: 'Day', align: 'right', cell: (h) => <span className={toneOf(h.day_change_percentage)}>{pct(h.day_change_percentage, { signed: true })}</span>, sort: (h) => h.day_change_percentage },
                  { key: 'c', header: 'Total', align: 'right', cell: (h) => { const c = h.average_price ? ((h.last_price - h.average_price) / h.average_price) * 100 : null; return <span className={toneOf(c)}>{pct(c, { signed: true })}</span> } },
                  { key: 'p', header: 'P&L', align: 'right', cell: (h) => <b className={toneOf(h.pnl)}>{money(h.pnl, { signed: true })}</b>, sort: (h) => h.pnl },
                ]}
              />
            </Card>
          </div>
        )
      }}
    </Async>
  )
}

const CANCELLABLE = /^(OPEN|TRIGGER PENDING|AMO REQ RECEIVED|VALIDATION PENDING|OPEN PENDING|MODIFY PENDING)$/

function OrdersTab() {
  const toast = useToast()
  const state = useApi(() => kiteApi.orders(), [], { interval: 15_000 })
  const [cancel, setCancel] = useState<KiteOrder | null>(null)
  return (
    <Card title="Order book (today)" subtitle="Straight from Kite; refreshes every 15 seconds" pad={false}>
      <Async state={state}>
        {(rows) => (
          <Table
            rows={rows}
            rowKey={(o) => o.order_id}
            empty="No orders today."
            initialSort={{ key: 't', dir: 'desc' }}
            cols={[
              { key: 't', header: 'Time', cell: (o) => dateTime(o.order_timestamp), sort: (o) => o.order_timestamp },
              { key: 's', header: 'Symbol', cell: (o) => <b>{o.tradingsymbol}</b> },
              { key: 'sd', header: 'Side', cell: (o) => <Side side={o.transaction_type} /> },
              { key: 'ty', header: 'Type', cell: (o) => `${o.order_type} · ${o.product}` },
              { key: 'q', header: 'Filled', align: 'right', cell: (o) => `${o.filled_quantity}/${o.quantity}` },
              { key: 'p', header: 'Price', align: 'right', cell: (o) => (o.average_price ? n(o.average_price) : o.price ? n(o.price) : 'MKT') },
              { key: 'st', header: 'Status', cell: (o) => <span title={o.status_message ?? ''}><StatusBadge status={o.status} /></span> },
              { key: 'tag', header: 'Tag', cell: (o) => <span className="text-ink-2">{o.tag ?? ''}</span> },
              {
                key: 'x',
                header: '',
                cell: (o) =>
                  CANCELLABLE.test(o.status) ? (
                    <Button size="sm" variant="danger" onClick={() => setCancel(o)}>
                      Cancel
                    </Button>
                  ) : null,
              },
            ]}
          />
        )}
      </Async>
      <Confirm
        open={!!cancel}
        onClose={() => setCancel(null)}
        danger
        title={`Cancel ${cancel?.transaction_type} ${cancel?.tradingsymbol}?`}
        confirmLabel="Cancel order"
        run={async () => {
          await kiteApi.cancelOrder(cancel!.variety, cancel!.order_id)
          toast('good', `Cancel sent for ${cancel!.order_id}`)
          state.reload()
        }}
      >
        Order {cancel?.order_id}: {cancel?.pending_quantity} pending of {cancel?.quantity}.
      </Confirm>
    </Card>
  )
}

function LedgerTab() {
  const toast = useToast()
  const [f, setF] = useState({ trade_date: '', symbol: '', status: '', source: '' })
  const [page, setPage] = useState(0)
  const state = useApi(() => kiteApi.ledgerOrders({ ...f, symbol: f.symbol.toUpperCase() || undefined, limit: 100, offset: page * 100 }), [f, page])
  const [open, setOpen] = useState<number | null>(null)
  const [syncing, setSyncing] = useState(false)
  const upd = (p: Partial<typeof f>) => {
    setPage(0)
    setF({ ...f, ...p })
  }
  return (
    <Card
      title="Order ledger"
      subtitle="Every order stored by kite-connect-analysis with fills, charges and P&L. Click one for its status changes."
      actions={
        <Button
          size="sm"
          variant="primary"
          loading={syncing}
          onClick={async () => {
            setSyncing(true)
            try {
              const s = await kiteApi.ledgerSync()
              toast('good', `Synced: ${s.orders_seen} seen, ${s.orders_created} new, ${s.orders_updated} updated, ${s.trades_saved} fills, ${s.charges_calculated} charges.`)
              s.warnings.forEach((w) => toast('warning', w))
              state.reload()
            } catch (e) {
              toast('critical', errorText(e))
            } finally {
              setSyncing(false)
            }
          }}
        >
          <RefreshCw className="h-3.5 w-3.5" /> Sync from Kite
        </Button>
      }
      pad={false}
    >
      <div className="grid grid-cols-2 gap-3 border-b border-line p-4 md:grid-cols-4">
        <Field label="Trading day">
          <input type="date" className="input" value={f.trade_date} onChange={(e) => upd({ trade_date: e.target.value })} />
        </Field>
        <Field label="Symbol">
          <input className="input uppercase" value={f.symbol} onChange={(e) => upd({ symbol: e.target.value })} />
        </Field>
        <Field label="Status">
          <select className="input" value={f.status} onChange={(e) => upd({ status: e.target.value })}>
            {['', 'COMPLETE', 'OPEN', 'CANCELLED', 'REJECTED', 'FAILED', 'SUBMITTING', 'UNKNOWN'].map((s) => (
              <option key={s} value={s}>
                {s || 'Any'}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Source">
          <select className="input" value={f.source} onChange={(e) => upd({ source: e.target.value })}>
            <option value="">Any</option>
            <option value="api">Placed via API</option>
            <option value="external">External (Kite app)</option>
          </select>
        </Field>
      </div>
      <Async state={state}>
        {(rows) => (
          <>
            <Table
              rows={rows}
              rowKey={(o) => o.id}
              onRowClick={(o) => setOpen(o.id)}
              empty="No orders stored. Try syncing from Kite."
              cols={[
                { key: 't', header: 'Time', cell: (o) => dateTime(o.order_timestamp ?? o.created_at) },
                { key: 's', header: 'Symbol', cell: (o) => <b>{o.tradingsymbol}</b> },
                { key: 'sd', header: 'Side', cell: (o) => <Side side={o.transaction_type} /> },
                { key: 'ty', header: 'Type', cell: (o) => `${o.order_type ?? ''} · ${o.product ?? ''}` },
                { key: 'q', header: 'Filled', align: 'right', cell: (o) => `${o.filled_quantity}/${o.quantity ?? '—'}` },
                { key: 'p', header: 'Avg', align: 'right', cell: (o) => n(o.average_price) },
                { key: 'c', header: 'Charges', align: 'right', cell: (o) => money(o.charges?.total) },
                { key: 'pl', header: 'Net P&L', align: 'right', cell: (o) => (o.pnl?.closed_quantity ? <b className={toneOf(o.pnl.net_pnl)}>{money(o.pnl.net_pnl, { signed: true })}</b> : '—') },
                { key: 'st', header: 'Status', cell: (o) => <StatusBadge status={o.status} /> },
                { key: 'src', header: 'Source', cell: (o) => <span className="text-ink-2">{o.source}</span> },
              ]}
            />
            <div className="flex justify-end gap-2 border-t border-line px-4 py-2">
              <Button size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              <Button size="sm" disabled={rows.length < 100} onClick={() => setPage(page + 1)}>
                Next
              </Button>
            </div>
          </>
        )}
      </Async>
      <LedgerOrderDrawer id={open} onClose={() => setOpen(null)} />
    </Card>
  )
}
