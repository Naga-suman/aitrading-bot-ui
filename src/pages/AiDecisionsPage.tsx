import { useState } from 'react'
import { Bell, OctagonX, Play, RefreshCw, RotateCcw, ShieldCheck } from 'lucide-react'
import { AI_JOBS, aiApi, type AiJob, type Alert, type TradingFlags } from '../api/ai'
import { AiPositionDrawer, DecisionView } from '../components/details'
import { Async, Badge, Button, Card, Confirm, Drawer, ErrorBox, Field, KV, PageHeader, Segmented, Side, StatusBadge, Table, Tabs, Toggle, useToast } from '../components/ui'
import { ago, dateTime, money, n, pct, toneOf, tradeChangePct } from '../lib/format'
import { errorText } from '../lib/http'
import { useApi } from '../lib/useApi'

type Tab = 'control' | 'alerts' | 'positions' | 'notifications'

export default function AiDecisionsPage() {
  const [tab, setTab] = useState<Tab>('control')
  const unread = useApi(() => aiApi.notifications(true), [], { interval: 60_000 })
  return (
    <>
      <PageHeader title="AI trade decisions" subtitle="The ai-trade-decision-service: what it received, how the model panel voted, what it traded." />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'control', label: 'Control' },
          { id: 'alerts', label: 'Alerts & votes' },
          { id: 'positions', label: 'Bot positions' },
          {
            id: 'notifications',
            label: (
              <span className="flex items-center gap-1.5">
                Notifications {unread.data && unread.data.length > 0 && <Badge tone="warning">{unread.data.length}</Badge>}
              </span>
            ),
          },
        ]}
      />
      {tab === 'control' && <ControlTab />}
      {tab === 'alerts' && <AlertsTab />}
      {tab === 'positions' && <PositionsTab />}
      {tab === 'notifications' && <NotificationsTab onChange={unread.reload} />}
    </>
  )
}

/* ------------------------------------------------------------------ control */

function ControlTab() {
  const toast = useToast()
  const health = useApi(() => aiApi.health(), [], { interval: 30_000 })
  const flags = useApi(() => aiApi.flags(), [])
  const voters = useApi(() => aiApi.voters(), [])
  const [kill, setKill] = useState<null | boolean>(null)
  const [jobBusy, setJobBusy] = useState<AiJob | null>(null)
  const [jobResult, setJobResult] = useState<{ job: string; result: unknown } | null>(null)

  const setFlag = async (k: keyof Pick<TradingFlags, 'intraday_enabled' | 'delivery_enabled'>, v: boolean) => {
    try {
      flags.setData(await aiApi.setFlags({ [k]: v }))
      toast('good', `${k.replace('_', ' ')} ${v ? 'on' : 'off'}`)
    } catch (e) {
      toast('critical', errorText(e))
    }
  }

  const c = health.data?.checks
  const f = flags.data
  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Service health" actions={health.data && <StatusBadge status={health.data.status} />}>
          {health.error && !health.data ? (
            <ErrorBox error={health.error} onRetry={health.reload} />
          ) : (
            <>
              <KV
                items={[
                  ['Database', <StatusBadge status={c?.database === 'ok' ? 'OK' : c?.database} />],
                  ['Redis', <StatusBadge status={c?.redis === 'ok' ? 'OK' : c?.redis} />],
                  ['Kite service', <StatusBadge status={c?.kite_connect_analysis === 'ok' ? 'OK' : c?.kite_connect_analysis} />],
                  ['Alert stream backlog', c?.stream_pending ?? '—'],
                  ['AI voters', c?.ai_voters ?? '—'],
                  ['Order mode', c?.dry_run ? <Badge tone="info">DRY RUN (paper)</Badge> : <Badge tone="good">LIVE</Badge>],
                ]}
              />
              {c?.warnings?.map((w) => (
                <div key={w} className="mt-3 rounded-lg bg-warning/10 p-2 text-sm text-warning">
                  {w}
                </div>
              ))}
            </>
          )}
        </Card>

        <Card title="Trading switches" subtitle="Applied immediately; exits always keep running.">
          {flags.error && !f ? (
            <ErrorBox error={flags.error} onRetry={flags.reload} />
          ) : (
            <div className="space-y-4">
              <div className={`flex items-center justify-between rounded-lg border p-3 ${f?.trading_enabled ? 'border-line' : 'border-critical/40 bg-critical/10'}`}>
                <div>
                  <div className="flex items-center gap-2 font-medium">
                    {f?.trading_enabled ? <ShieldCheck className="h-4 w-4 text-good" /> : <OctagonX className="h-4 w-4 text-critical" />}
                    New entries {f?.trading_enabled ? 'allowed' : 'stopped (kill switch on)'}
                  </div>
                  <div className="text-xs text-ink-2">The kill switch stops new positions. Open positions are still managed and exited.</div>
                </div>
                {f && (
                  <Button variant={f.trading_enabled ? 'danger' : 'primary'} onClick={() => setKill(f.trading_enabled)}>
                    {f.trading_enabled ? 'Kill switch' : 'Resume'}
                  </Button>
                )}
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-medium">Intraday (MIS)</div>
                  <div className="text-xs text-ink-2">Squared off before close</div>
                </div>
                <Toggle label="Intraday" checked={!!f?.intraday_enabled} disabled={!f} onChange={(v) => setFlag('intraday_enabled', v)} />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-medium">Delivery (CNC)</div>
                  <div className="text-xs text-ink-2">With both on, the AI picks per trade (SELL is always intraday)</div>
                </div>
                <Toggle label="Delivery" checked={!!f?.delivery_enabled} disabled={!f} onChange={(v) => setFlag('delivery_enabled', v)} />
              </div>
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Background jobs" subtitle="Run a scheduled job now">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {AI_JOBS.map((j) => (
              <Button
                key={j}
                loading={jobBusy === j}
                disabled={!!jobBusy}
                onClick={async () => {
                  setJobBusy(j)
                  try {
                    setJobResult(await aiApi.runJob(j))
                    toast('good', `Job ${j} finished`)
                  } catch (e) {
                    toast('critical', `Job ${j}: ${errorText(e)}`)
                  } finally {
                    setJobBusy(null)
                  }
                }}
              >
                <Play className="h-3.5 w-3.5" /> {j}
              </Button>
            ))}
          </div>
          <p className="mt-3 text-xs text-ink-2">
            dispatch = evaluate queued alerts · exits = check open positions · pre_open = re-check overnight alerts · backfill = pull missed alerts from news-signals · charges = fetch charges and rebuild
            reports · archive = move old rows
          </p>
          {jobResult && <pre className="mt-3 max-h-56 overflow-auto rounded-lg bg-surface-2 p-3 text-xs">{JSON.stringify(jobResult, null, 2)}</pre>}
        </Card>

        <Card
          title="AI voters"
          subtitle="Each model is one vote. Cooling-down models are skipped until the timer ends."
          actions={
            <Button size="sm" onClick={async () => voters.setData(await aiApi.voters(true))}>
              <RefreshCw className="h-3.5 w-3.5" /> Refresh models
            </Button>
          }
          pad={false}
        >
          <Async state={voters} empty="No AI provider has an API key.">
            {(v) => (
              <Table
                rows={v}
                rowKey={(r) => r.voter}
                maxHeight={320}
                cols={[
                  { key: 'v', header: 'Model', cell: (r) => r.voter },
                  { key: 's', header: 'State', cell: (r) => (r.cooling_down_seconds > 0 ? <Badge tone="warning">cooling {r.cooling_down_seconds}s</Badge> : <Badge tone="good">ready</Badge>) },
                  { key: 'p', header: 'Last problem', className: '!whitespace-normal text-ink-2', cell: (r) => r.last_problem ?? '—' },
                ]}
              />
            )}
          </Async>
        </Card>
      </div>

      <Confirm
        open={kill !== null}
        onClose={() => setKill(null)}
        danger={!!kill}
        title={kill ? 'Stop all new entries?' : 'Resume new entries?'}
        confirmLabel={kill ? 'Stop new entries' : 'Resume trading'}
        run={async () => {
          const r = await aiApi.killSwitch(!!kill)
          flags.setData({ ...r, dry_run: flags.data?.dry_run })
          toast(kill ? 'warning' : 'good', kill ? 'Kill switch on: no new entries.' : 'New entries allowed again.')
        }}
      >
        {kill ? 'The bot will open no new positions until you resume. Open positions keep their stop-loss, target and exit checks.' : 'The bot will start taking new positions from incoming alerts again.'}
      </Confirm>
    </div>
  )
}

/* ------------------------------------------------------------------ alerts */

const ALERT_STATUSES = ['', 'RECEIVED', 'DEFERRED', 'PROCESSING', 'COMPLETED']

function AlertsTab() {
  const [f, setF] = useState({ status: '', symbol: '', day: '', order_placed: '' })
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<number | null>(null)
  const state = useApi(
    () =>
      aiApi.alerts({
        status: f.status || undefined,
        symbol: f.symbol || undefined,
        day: f.day || undefined,
        order_placed: f.order_placed === '' ? undefined : f.order_placed === 'yes',
        limit: 50,
        offset: page * 50,
      }),
    [f, page],
    { interval: 30_000 },
  )
  const upd = (p: Partial<typeof f>) => {
    setPage(0)
    setF({ ...f, ...p })
  }
  return (
    <Card pad={false}>
      <div className="grid grid-cols-2 gap-3 border-b border-line p-4 md:grid-cols-5">
        <Field label="Status">
          <select className="input" value={f.status} onChange={(e) => upd({ status: e.target.value })}>
            {ALERT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s || 'Any'}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Symbol">
          <input className="input uppercase" value={f.symbol} onChange={(e) => upd({ symbol: e.target.value })} placeholder="any" />
        </Field>
        <Field label="Day (IST)">
          <input type="date" className="input" value={f.day} onChange={(e) => upd({ day: e.target.value })} />
        </Field>
        <Field label="Order placed">
          <select className="input" value={f.order_placed} onChange={(e) => upd({ order_placed: e.target.value })}>
            <option value="">Any</option>
            <option value="yes">Yes</option>
            <option value="no">No</option>
          </select>
        </Field>
        <div className="flex items-end">
          <Button onClick={state.reload} variant="ghost">
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>
      <Async state={state}>
        {(d) => (
          <>
            <Table
              rows={d.items}
              rowKey={(a) => a.id}
              onRowClick={(a) => setOpen(a.id)}
              empty="No alerts match."
              cols={[
                { key: 'id', header: '#', cell: (a) => a.id },
                { key: 'r', header: 'Received', cell: (a) => dateTime(a.received_at) },
                { key: 't', header: 'Headline', className: '!whitespace-normal min-w-[260px]', cell: (a) => a.title ?? '—' },
                { key: 'tk', header: 'Stocks → outcome', className: '!whitespace-normal', cell: (a) => <TickerOutcomes a={a} /> },
                { key: 'u', header: 'Urgency', align: 'right', cell: (a) => n(a.urgency_score) },
                { key: 's', header: 'Status', cell: (a) => <StatusBadge status={a.status} /> },
                { key: 'o', header: 'Order', align: 'center', cell: (a) => (a.order_placed ? <Badge tone="good">yes</Badge> : '—') },
              ]}
            />
            <div className="flex items-center justify-between border-t border-line px-4 py-2 text-xs text-ink-2">
              <span>
                {d.total} alerts · page {page + 1} of {Math.max(1, Math.ceil(d.total / 50))}
              </span>
              <div className="flex gap-2">
                <Button size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>
                  Previous
                </Button>
                <Button size="sm" disabled={(page + 1) * 50 >= d.total} onClick={() => setPage(page + 1)}>
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </Async>
      <AlertDrawer id={open} onClose={() => setOpen(null)} onChanged={state.reload} />
    </Card>
  )
}

function TickerOutcomes({ a }: { a: Alert }) {
  return (
    <div className="flex flex-wrap gap-1">
      {(a.ticker_statuses ?? []).map((t) => (
        <span key={t.id} title={t.status_reason ?? ''}>
          <Badge tone={t.status === 'ORDER_PLACED' ? 'good' : t.status === 'DRY_RUN' ? 'info' : /FAIL|REJECT/.test(t.status) ? 'critical' : 'neutral'}>
            {t.symbol}: {t.status}
          </Badge>
        </span>
      ))}
      {!a.ticker_statuses?.length && <span className="text-ink-2">{a.outcome_summary ?? '—'}</span>}
    </div>
  )
}

function AlertDrawer({ id, onClose, onChanged }: { id: number | null; onClose: () => void; onChanged: () => void }) {
  const toast = useToast()
  const state = useApi(() => aiApi.alert(id!), [id], { enabled: id != null })
  const [confirm, setConfirm] = useState(false)
  return (
    <Drawer open={id != null} onClose={onClose} title={`Alert #${id ?? ''}`} wide>
      <Async state={state}>
        {(a) => (
          <div className="space-y-5">
            <div>
              <div className="font-medium">{a.title ?? '(no title)'}</div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-2">
                <StatusBadge status={a.status} />
                <span>source {a.source}</span>·<span>received {dateTime(a.received_at)}</span>·<span>{a.received_in_market_hours ? 'in market hours' : 'outside market hours'}</span>
                {typeof a.payload?.url === 'string' && (
                  <a className="text-accent hover:underline" href={a.payload.url} target="_blank" rel="noreferrer">
                    article
                  </a>
                )}
              </div>
              {a.outcome_summary && <p className="mt-2 text-sm text-ink-2">{a.outcome_summary}</p>}
            </div>
            <div className="flex justify-end">
              <Button onClick={() => setConfirm(true)}>
                <RotateCcw className="h-4 w-4" /> Re-evaluate
              </Button>
            </div>
            <Card title="Stocks" pad={false}>
              <Table
                rows={a.tickers}
                rowKey={(t) => t.id}
                cols={[
                  { key: 's', header: 'Symbol', cell: (t) => <b>{t.symbol}</b> },
                  { key: 'st', header: 'Status', cell: (t) => <StatusBadge status={t.status} /> },
                  { key: 'r', header: 'Reason', className: '!whitespace-normal text-ink-2', cell: (t) => t.status_reason ?? '—' },
                  { key: 'e', header: 'Eligible', cell: (t) => dateTime(t.eligible_at) },
                  { key: 'p', header: 'Position', cell: (t) => (t.position_id ? `#${t.position_id}` : '—') },
                ]}
              />
            </Card>
            {a.decisions.map((d) => (
              <Card key={d.id} title={`Decision #${d.id} · ${d.symbol}`}>
                <DecisionView d={d} />
              </Card>
            ))}
            {a.decisions.length === 0 && <p className="text-sm text-ink-2">No AI decision has been made for this alert yet.</p>}
          </div>
        )}
      </Async>
      <Confirm
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Re-evaluate this alert?"
        confirmLabel="Queue again"
        run={async () => {
          const r = await aiApi.reprocess(id!)
          toast('good', `Queued ${r.queued} stock(s) for ${dateTime(r.evaluate_at)}${r.skipped.length ? `; skipped ${r.skipped.map((s) => s.symbol).join(', ')}` : ''}`)
          state.reload()
          onChanged()
        }}
      >
        Stocks of this alert go back to the AI panel (now if entries are open, otherwise at the next deferred run). Stocks that already produced a trade are left alone.
      </Confirm>
    </Drawer>
  )
}

/* ------------------------------------------------------------------ positions */

function PositionsTab() {
  const toast = useToast()
  const [status, setStatus] = useState<'ACTIVE' | 'CLOSED' | 'ALL'>('ACTIVE')
  const state = useApi(() => aiApi.positions(status === 'ALL' ? undefined : status, 300), [status], { interval: 30_000 })
  const [open, setOpen] = useState<number | null>(null)
  const [closing, setClosing] = useState<{ id: number; symbol: string } | null>(null)
  return (
    <Card
      title="Positions opened by the bot"
      actions={<Segmented value={status} onChange={setStatus} options={[{ id: 'ACTIVE', label: 'Active' }, { id: 'CLOSED', label: 'Closed' }, { id: 'ALL', label: 'All' }]} />}
      pad={false}
    >
      <Async state={state}>
        {(rows) => (
          <Table
            rows={rows}
            rowKey={(p) => p.id}
            onRowClick={(p) => setOpen(p.id)}
            empty="No positions."
            initialSort={{ key: 'o', dir: 'desc' }}
            cols={[
              { key: 'id', header: '#', cell: (p) => p.id },
              { key: 'o', header: 'Opened', cell: (p) => dateTime(p.opened_at ?? p.created_at), sort: (p) => p.opened_at ?? p.created_at },
              { key: 's', header: 'Symbol', cell: (p) => <b>{p.symbol}</b>, sort: (p) => p.symbol },
              { key: 'sd', header: 'Side', cell: (p) => <Side side={p.side} /> },
              { key: 'pr', header: 'Product', cell: (p) => p.product },
              { key: 'm', header: 'Mode', cell: (p) => <Badge tone={p.is_paper ? 'info' : 'good'}>{p.is_paper ? 'PAPER' : 'LIVE'}</Badge> },
              { key: 'q', header: 'Qty', align: 'right', cell: (p) => p.quantity },
              { key: 'e', header: 'Entry', align: 'right', cell: (p) => n(p.entry_price) },
              { key: 'l', header: 'LTP / exit', align: 'right', cell: (p) => n(p.exit_price ?? p.last_price) },
              { key: 'sl', header: 'SL / target', align: 'right', cell: (p) => `${n(p.stop_loss)} / ${n(p.target)}` },
              {
                key: 'c',
                header: 'Change',
                align: 'right',
                cell: (p) => {
                  const c = tradeChangePct(p.side, p.entry_price, p.exit_price ?? p.last_price)
                  return <span className={toneOf(c)}>{pct(c, { signed: true })}</span>
                },
              },
              {
                key: 'pnl',
                header: 'P&L',
                align: 'right',
                cell: (p) => {
                  const v = p.closed_at ? p.net_pnl ?? p.realized_pnl : p.unrealized_pnl
                  return <b className={toneOf(v)}>{money(v, { signed: true })}</b>
                },
                sort: (p) => (p.closed_at ? p.net_pnl ?? p.realized_pnl : p.unrealized_pnl),
              },
              { key: 'st', header: 'Status', cell: (p) => <StatusBadge status={p.status} /> },
              {
                key: 'act',
                header: '',
                cell: (p) =>
                  p.status === 'OPEN' ? (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={(e) => {
                        e.stopPropagation()
                        setClosing({ id: p.id, symbol: p.symbol })
                      }}
                    >
                      Close now
                    </Button>
                  ) : null,
              },
            ]}
          />
        )}
      </Async>
      <AiPositionDrawer id={open} onClose={() => setOpen(null)} />
      <Confirm
        open={!!closing}
        onClose={() => setClosing(null)}
        danger
        title={`Close ${closing?.symbol} now?`}
        confirmLabel="Close position"
        run={async () => {
          await aiApi.closePosition(closing!.id)
          toast('good', `Exit sent for ${closing!.symbol}`)
          state.reload()
        }}
      >
        Sends a market exit order for position #{closing?.id} at once (paper positions close on paper).
      </Confirm>
    </Card>
  )
}

/* ------------------------------------------------------------------ notifications */

function NotificationsTab({ onChange }: { onChange: () => void }) {
  const [unreadOnly, setUnreadOnly] = useState(false)
  const state = useApi(() => aiApi.notifications(unreadOnly), [unreadOnly])
  return (
    <Card title="Notifications" actions={<Segmented value={unreadOnly ? 'u' : 'a'} onChange={(v) => setUnreadOnly(v === 'u')} options={[{ id: 'a', label: 'All' }, { id: 'u', label: 'Unread' }]} />}>
      <Async state={state} empty="Nothing here.">
        {(items) => (
          <ul className="divide-y divide-line">
            {items.map((x) => (
              <li key={x.id} className={`flex items-start gap-3 py-3 ${x.read ? 'opacity-60' : ''}`}>
                <Bell className={`mt-0.5 h-4 w-4 shrink-0 ${x.severity === 'CRITICAL' ? 'text-critical' : x.severity === 'WARNING' ? 'text-warning' : 'text-ink-2'}`} />
                <div className="flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{x.title}</span>
                    <StatusBadge status={x.severity} />
                    <span className="text-xs text-ink-2">{ago(x.created_at)}</span>
                  </div>
                  <p className="mt-0.5 whitespace-pre-wrap text-sm text-ink-2">{x.message}</p>
                </div>
                {!x.read && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      await aiApi.markRead(x.id)
                      state.reload()
                      onChange()
                    }}
                  >
                    Mark read
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Async>
    </Card>
  )
}
