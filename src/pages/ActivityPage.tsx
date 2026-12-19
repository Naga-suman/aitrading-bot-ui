import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react'
import { logsApi, type DaySummary, type LogEvent, type NewsRun, type StockDay } from '../api/logs'
import { AiPositionDrawer, DecisionDrawer } from '../components/details'
import { Async, Badge, Button, Card, Drawer, ErrorBox, Field, PageHeader, Side, Stat, StatusBadge, Table, Tabs } from '../components/ui'
import { addDays, dateOnly, dateTime, istDay, money, n, pct, toneOf } from '../lib/format'
import { useApi } from '../lib/useApi'

type Tab = 'stocks' | 'runs' | 'redis' | 'events'
const PAGE = 100

const TYPE_LABEL: Record<string, string> = {
  'news.run_started': 'News run started',
  'news.run_finished': 'News run finished',
  'news.article': 'Article saved',
  'redis.published': 'Sent to Redis',
  'alert.received': 'Alert received',
  'stock.status': 'Stock status',
  'analysis.call': 'Analysis call',
  'analysis.completed': 'Analysis finished',
  'decision.saved': 'AI decision',
  'decision.updated': 'Risk check',
  'trade.status': 'Trade',
  'trade.stop_moved': 'Stop loss moved',
  notification: 'Notification',
  'job.run': 'Background job',
  'log.dropped': 'Log entries lost',
  'log.invalid': 'Unreadable log entry',
}
const label = (type: string) => TYPE_LABEL[type] ?? type
const time = (v: string | null) => (v ? new Date(v).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false }) : '—')
const seconds = (ms: number | null) => (ms == null ? '—' : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`)
const counts = (c: Record<string, number> | null | undefined) => Object.entries(c ?? {}).map(([k, v]) => `${k} ${v}`).join(' · ') || '—'

export default function ActivityPage() {
  const [params, setParams] = useSearchParams()
  const today = istDay()
  const asked = params.get('day') ?? ''
  const day = /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : today
  const tab = (params.get('tab') as Tab) || 'stocks'
  const [symbol, setSymbol] = useState<string | null>(null)
  const go = (next: { day?: string; tab?: Tab }) => setParams({ day, tab, ...next })
  // Only today still changes.
  const interval = day === today ? 15_000 : undefined
  const summary = useApi(() => logsApi.summary(day), [day], { interval })
  const days = useApi(() => logsApi.days(), [])

  return (
    <>
      <PageHeader
        title="Activity"
        subtitle={`What every service did on ${dateOnly(day)}: from collecting news to the trade.`}
        actions={
          <>
            <Button size="sm" onClick={() => go({ day: addDays(day, -1) })} aria-label="Previous day">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <input type="date" aria-label="Day" className="input !w-auto !py-1 text-sm" value={day} max={today} onChange={(e) => e.target.value && go({ day: e.target.value })} />
            <Button size="sm" disabled={day >= today} onClick={() => go({ day: addDays(day, 1) })} aria-label="Next day">
              <ChevronRight className="h-4 w-4" />
            </Button>
            <Button size="sm" disabled={day === today} onClick={() => go({ day: today })}>
              Today
            </Button>
            <Button size="sm" variant="ghost" onClick={summary.reload}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
          </>
        }
      />
      {days.data && days.data.length > 0 && (
        <div className="mb-4 flex gap-1 overflow-x-auto pb-1">
          {days.data.slice(0, 14).map((d) => (
            <Button key={d.day} size="sm" variant={d.day === day ? 'primary' : 'ghost'} onClick={() => go({ day: d.day })} title={`${d.events} events`}>
              {dateOnly(d.day).slice(0, 6)}
            </Button>
          ))}
        </div>
      )}
      <Async state={summary}>{(s) => <Totals s={s} />}</Async>
      <Tabs
        value={tab}
        onChange={(t) => go({ tab: t })}
        tabs={[
          { id: 'stocks', label: 'Stocks' },
          { id: 'runs', label: 'News runs' },
          { id: 'redis', label: 'Redis events' },
          { id: 'events', label: 'Everything' },
        ]}
      />
      {tab === 'stocks' && <StocksTab day={day} interval={interval} onOpen={setSymbol} />}
      {tab === 'runs' && <RunsTab day={day} interval={interval} />}
      {tab === 'redis' && <EventsTab key={`redis-${day}`} day={day} interval={interval} type="redis.published" />}
      {tab === 'events' && <EventsTab key={`all-${day}`} day={day} interval={interval} />}
      <TimelineDrawer symbol={symbol} day={day} onClose={() => setSymbol(null)} />
    </>
  )
}

/** The day as a chain: each tile is what was left over from the one before it. */
function Totals({ s }: { s: DaySummary }) {
  const analysisFailed = s.analysis.FAILED ?? 0
  const analysed = Object.values(s.analysis).reduce((a, b) => a + b, 0)
  const problems = [
    s.news.runs_failed > 0 && `${s.news.runs_failed} news run(s) failed`,
    s.redis.failed > 0 && `${s.redis.failed} alert(s) could not be sent to Redis`,
    analysisFailed > 0 && `analysis failed ${analysisFailed} time(s)`,
    s.jobs.failed > 0 && `${s.jobs.failed} background job(s) failed`,
    s.log_problems > 0 && `${s.log_problems} problem(s) in the log itself`,
  ].filter(Boolean)
  return (
    <div className="mb-5 space-y-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="News collected" value={n(s.news.collected, 0)} sub={`${s.news.runs} runs${s.news.runs_running ? `, ${s.news.runs_running} running` : ''}`} />
        <Stat label="New articles" value={n(s.news.new, 0)} sub={`${s.news.updated} updated · ${s.news.unchanged} unchanged · ${s.news.history} old`} />
        <Stat label="Redis events sent" value={n(s.redis.emitted, 0)} sub={`${s.redis.failed} failed · ${s.redis.received} received by AI`} />
        <Stat label="Stocks" value={n(s.stocks.total, 0)} sub={`${s.stocks.waiting} waiting · ${s.stocks.not_traded} not traded`} />
        <Stat label="Analysis runs" value={n(analysed, 0)} sub={counts(s.analysis)} />
        <Stat label="Trades opened" value={n(s.trades.OPEN ?? 0, 0)} sub={`${s.trades.CLOSED ?? 0} closed · ${s.trades.FAILED ?? 0} failed`} />
      </div>
      {problems.length > 0 && <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning">Needs a look: {problems.join('; ')}.</p>}
      {s.events === 0 && <p className="text-sm text-ink-2">Nothing was logged on this day.</p>}
    </div>
  )
}

function StocksTab({ day, interval, onOpen }: { day: string; interval?: number; onOpen: (symbol: string) => void }) {
  const state = useApi(() => logsApi.stocks(day), [day], { interval })
  const [find, setFind] = useState('')
  return (
    <Card
      title="Stocks"
      subtitle="Last status of each stock. Click one to see everything that happened to it and why."
      actions={<input className="input !w-40 !py-1 uppercase" aria-label="Find a stock" placeholder="Find" value={find} onChange={(e) => setFind(e.target.value)} />}
      pad={false}
    >
      <Async state={state}>
        {(rows) => (
          <Table<StockDay>
            rows={rows.filter((r) => r.symbol.includes(find.trim().toUpperCase()))}
            rowKey={(r) => r.symbol}
            onRowClick={(r) => onOpen(r.symbol)}
            empty="No stock was handled on this day."
            cols={[
              { key: 's', header: 'Stock', cell: (r) => <b>{r.symbol}</b>, sort: (r) => r.symbol },
              { key: 'st', header: 'Status', cell: (r) => <StatusBadge status={r.status} />, sort: (r) => r.status },
              { key: 'r', header: 'Reason', className: '!whitespace-normal min-w-[180px] text-ink-2', cell: (r) => r.reason ?? '—' },
              { key: 'a', header: 'Analysis up', align: 'right', cell: (r) => pct(r.analysis_up_share, { ratio: true, digits: 0 }), sort: (r) => r.analysis_up_share },
              { key: 'v', header: 'AI votes', cell: (r) => counts(r.votes) },
              { key: 'd', header: 'Decision', cell: (r) => r.decision ?? '—' },
              {
                key: 't',
                header: 'Trade',
                cell: (r) =>
                  r.trade ? (
                    <span className="flex items-center gap-1.5">
                      <Side side={r.trade.side} /> {r.trade.quantity} · {r.trade.status}
                      {r.trade.realized_pnl != null && <span className={toneOf(r.trade.realized_pnl)}>{money(r.trade.realized_pnl, { signed: true })}</span>}
                    </span>
                  ) : (
                    '—'
                  ),
              },
              { key: 'n', header: 'News', align: 'right', cell: (r) => r.articles, sort: (r) => r.articles },
              { key: 'u', header: 'Last change', cell: (r) => time(r.updated_at), sort: (r) => r.updated_at },
            ]}
          />
        )}
      </Async>
    </Card>
  )
}

function RunsTab({ day, interval }: { day: string; interval?: number }) {
  const state = useApi(() => logsApi.runs(day), [day], { interval })
  const [open, setOpen] = useState<NewsRun | null>(null)
  return (
    <Card title="News collection runs" subtitle="live = RSS feeds, stock_news = search per stock. Click a run for all its numbers." pad={false}>
      <Async state={state}>
        {(rows) => (
          <Table<NewsRun>
            rows={rows}
            rowKey={(r) => r.run_id}
            onRowClick={setOpen}
            empty="No news run on this day."
            cols={[
              { key: 't', header: 'Started', cell: (r) => time(r.started_at) },
              { key: 'j', header: 'Job', cell: (r) => r.job ?? '—' },
              { key: 's', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
              { key: 'd', header: 'Took', align: 'right', cell: (r) => seconds(r.duration_ms), sort: (r) => r.duration_ms },
              { key: 'c', header: 'Collected', align: 'right', cell: (r) => r.counts.collected, sort: (r) => r.counts.collected },
              { key: 'n', header: 'New', align: 'right', cell: (r) => r.counts.new, sort: (r) => r.counts.new },
              { key: 'u', header: 'Updated', align: 'right', cell: (r) => r.counts.updated },
              { key: 'x', header: 'Unchanged', align: 'right', cell: (r) => r.counts.unchanged },
              { key: 'h', header: 'Old articles', align: 'right', cell: (r) => r.counts.history },
              { key: 'f', header: 'Text not readable', align: 'right', cell: (r) => r.counts.unreadable },
              { key: 'a', header: 'Alerts sent', align: 'right', cell: (r) => r.counts.alerts, sort: (r) => r.counts.alerts },
              { key: 'e', header: 'Error', className: '!whitespace-normal text-critical', cell: (r) => r.error ?? '' },
            ]}
          />
        )}
      </Async>
      <Drawer open={open != null} onClose={() => setOpen(null)} title={`News run #${open?.run_id ?? ''}`}>
        {open && (
          <div className="space-y-4 text-sm">
            <p className="text-ink-2">
              {open.job} · {dateTime(open.started_at)} to {time(open.finished_at)} · {seconds(open.duration_ms)}
            </p>
            <Table
              rows={Object.entries(open.stats)}
              rowKey={([k]) => k}
              cols={[
                { key: 'k', header: 'Count', cell: ([k]) => k.replaceAll('_', ' ') },
                { key: 'v', header: 'Value', align: 'right', className: '!whitespace-normal', cell: ([, v]) => (Array.isArray(v) ? v.join(', ') : String(v)) },
              ]}
            />
          </div>
        )}
      </Drawer>
    </Card>
  )
}

function EventsTab({ day, interval, type }: { day: string; interval?: number; type?: string }) {
  const [f, setF] = useState({ type: type ?? '', service: '', status: '', symbol: '' })
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<LogEvent | null>(null)
  const symbol = f.symbol.trim().toUpperCase()
  const state = useApi(() => logsApi.events({ day, ...f, symbol, limit: PAGE, offset: page * PAGE }), [day, f, page], { interval })
  const upd = (p: Partial<typeof f>) => {
    setPage(0)
    setF({ ...f, ...p })
  }
  return (
    <Card
      title={type ? 'Events sent to Redis' : 'Everything'}
      subtitle={type ? 'One row per news alert that news-signals sent to the trading side.' : 'Every event of every service, newest first.'}
      pad={false}
    >
      {!type && (
        <div className="grid grid-cols-2 gap-3 border-b border-line p-4 md:grid-cols-4">
          <Field label="What">
            <select className="input" value={f.type} onChange={(e) => upd({ type: e.target.value })}>
              <option value="">Any</option>
              {Object.entries(TYPE_LABEL).map(([id, text]) => (
                <option key={id} value={id}>
                  {text}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Service">
            <select className="input" value={f.service} onChange={(e) => upd({ service: e.target.value })}>
              <option value="">Any</option>
              <option>news-signals</option>
              <option>ai-trade-decision-service</option>
              <option>logging-service</option>
            </select>
          </Field>
          <Field label="Status">
            <input className="input" value={f.status} placeholder="any, e.g. FAILED" onChange={(e) => upd({ status: e.target.value })} />
          </Field>
          <Field label="Stock">
            <input className="input uppercase" value={f.symbol} placeholder="any" onChange={(e) => upd({ symbol: e.target.value })} />
          </Field>
        </div>
      )}
      <Async state={state}>
        {(d) => (
          <>
            <Table<LogEvent>
              rows={d.items}
              rowKey={(e) => e.event_uid}
              onRowClick={setOpen}
              empty="No events match."
              cols={[
                { key: 't', header: 'Time', cell: (e) => time(e.ts) },
                ...(type
                  ? [
                      { key: 'id', header: 'Redis id', cell: (e: LogEvent) => String(e.data.stream_id ?? '—') },
                      { key: 'tk', header: 'Stocks', className: '!whitespace-normal', cell: (e: LogEvent) => ((e.data.tickers as string[] | null) ?? []).join(', ') || '—' },
                    ]
                  : [
                      { key: 'w', header: 'What', cell: (e: LogEvent) => label(e.type) },
                      { key: 'sy', header: 'Stock', cell: (e: LogEvent) => e.symbol ?? '—' },
                    ]),
                { key: 's', header: 'Status', cell: (e) => <StatusBadge status={e.status} /> },
                { key: 'm', header: type ? 'Headline' : 'Detail', className: '!whitespace-normal min-w-[260px]', cell: (e) => e.message ?? '—' },
                { key: 'd', header: 'Took', align: 'right', cell: (e) => seconds(e.duration_ms) },
              ]}
            />
            <div className="flex items-center justify-between border-t border-line px-4 py-2 text-xs text-ink-2">
              <span>
                {d.total} events · page {page + 1} of {Math.max(1, Math.ceil(d.total / PAGE))}
              </span>
              <div className="flex gap-2">
                <Button size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>
                  Previous
                </Button>
                <Button size="sm" disabled={(page + 1) * PAGE >= d.total} onClick={() => setPage(page + 1)}>
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </Async>
      <Drawer open={open != null} onClose={() => setOpen(null)} title={open ? label(open.type) : ''} wide>
        {open && <EventDetail e={open} />}
      </Drawer>
    </Card>
  )
}

/* ------------------------------------------------------------------ one stock */

function TimelineDrawer({ symbol, day, onClose }: { symbol: string | null; day: string; onClose: () => void }) {
  const state = useApi(() => logsApi.timeline(symbol!, day), [symbol, day], { enabled: symbol != null })
  const [calls, setCalls] = useState(false)
  // The previous stock's timeline stays in state until the new one has loaded.
  const loaded = state.loading ? { ...state, data: undefined } : state
  return (
    <Drawer open={symbol != null} onClose={onClose} title={`${symbol ?? ''} on ${dateOnly(day)}`} wide>
      <label className="mb-4 flex items-center gap-2 text-sm text-ink-2">
        <input type="checkbox" checked={calls} onChange={(e) => setCalls(e.target.checked)} /> Show each analysis call
      </label>
      <Async state={loaded} empty="Nothing was logged for this stock on this day.">
        {(events) => (
          <ol className="space-y-3">
            {events
              .filter((e) => calls || e.type !== 'analysis.call')
              .map((e) => (
                <li key={e.event_uid} className="rounded-lg border border-line p-3">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="num text-xs text-ink-2">{e.day === day ? time(e.ts) : dateTime(e.ts)}</span>
                    <b>{label(e.type)}</b>
                    <StatusBadge status={e.status} />
                    {typeof e.data.kind === 'string' && e.type !== 'notification' && <Badge>{e.data.kind}</Badge>}
                    {e.duration_ms != null && <span className="text-xs text-ink-2">{seconds(e.duration_ms)}</span>}
                  </div>
                  {e.message && <p className="mt-1 text-sm text-ink-2">{e.message}</p>}
                  <EventBody e={e} />
                </li>
              ))}
          </ol>
        )}
      </Async>
    </Drawer>
  )
}

function EventDetail({ e }: { e: LogEvent }) {
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span>{dateTime(e.ts)}</span>
        <Badge>{e.service}</Badge>
        {e.symbol && <Badge tone="info">{e.symbol}</Badge>}
        <StatusBadge status={e.status} />
      </div>
      {e.message && <p>{e.message}</p>}
      <EventBody e={e} />
      <Raw title="All data" value={e.data} open />
    </div>
  )
}

interface VoteRow {
  model: string
  action?: string
  confidence?: number
  reasoning?: string
  error?: string | null
}
interface Check {
  rule: string
  passed: boolean
  value: unknown
  required: unknown
}

/** The readable part of one event: votes, risk checks, the analysis or the trade. */
function EventBody({ e }: { e: LogEvent }) {
  const [decision, setDecision] = useState<number | null>(null)
  const [position, setPosition] = useState<number | null>(null)
  const parts: ReactNode[] = []
  const d = e.data

  if (e.type === 'decision.saved') {
    const votes = (d.votes as VoteRow[] | undefined) ?? []
    parts.push(
      <Table
        key="votes"
        rows={votes}
        rowKey={(v) => v.model}
        empty="No AI model was asked."
        cols={[
          { key: 'm', header: 'AI model', cell: (v) => v.model.split('/').pop() },
          { key: 'a', header: 'Vote', cell: (v) => (v.error ? <Badge tone="critical">no answer</Badge> : <Badge tone={v.action === 'BUY' || v.action === 'SELL' ? 'info' : 'neutral'}>{v.action}</Badge>) },
          { key: 'c', header: 'Conf.', align: 'right', cell: (v) => pct(v.confidence, { ratio: true, digits: 0 }) },
          { key: 'r', header: 'Why', className: '!whitespace-normal min-w-[240px] text-ink-2', cell: (v) => v.error ?? v.reasoning ?? '—' },
        ]}
      />,
      <Raw key="considered" title="What was considered: price, indicators and analysis summary" value={d.considered} />,
      <button key="open" className="text-accent hover:underline" onClick={() => setDecision(d.decision_id as number)}>
        Open decision #{String(d.decision_id)}
      </button>,
    )
  }
  const checks = (d.risk_result as { checks?: Check[] } | null | undefined)?.checks
  if (e.type === 'decision.updated' && checks) {
    const show = (v: unknown) => (typeof v === 'object' ? JSON.stringify(v) : String(v))
    parts.push(
      <Table
        key="risk"
        rows={checks}
        rowKey={(c) => c.rule}
        cols={[
          { key: 'r', header: 'Risk rule', cell: (c) => c.rule },
          { key: 'p', header: 'Result', cell: (c) => <Badge tone={c.passed ? 'good' : 'critical'}>{c.passed ? 'passed' : 'failed'}</Badge> },
          { key: 'v', header: 'Value', className: '!whitespace-normal', cell: (c) => show(c.value) },
          { key: 'n', header: 'Needed', cell: (c) => show(c.required) },
        ]}
      />,
    )
  }
  if (e.type === 'analysis.completed') {
    const missing = Object.entries((d.unavailable as Record<string, string> | undefined) ?? {})
    if (missing.length) parts.push(<p key="missing" className="text-ink-2">Not available: {missing.map(([k, why]) => `${k} (${why})`).join('; ')}</p>)
    if (((d.calls as string[] | undefined) ?? []).length) parts.push(<AnalysisResponse key="full" id={e.event_uid} />)
  }
  if (e.type === 'trade.status' || e.type === 'trade.stop_moved') {
    const num = (k: string) => n(d[k] as number | null)
    parts.push(
      <p key="trade">
        {String(d.side)} {String(d.quantity)} · entry {num('entry_price')} · stop {num('stop_loss')} · target {num('target')}
        {d.exit_price != null && ` · exit ${num('exit_price')} · P&L ${money(d.realized_pnl as number | null, { signed: true })}`}
        {d.is_paper ? ' · paper trade' : ''}
      </p>,
      <button key="open" className="text-accent hover:underline" onClick={() => setPosition(d.position_id as number)}>
        Open position #{String(d.position_id)}
      </button>,
    )
  }
  if (!parts.length) return null
  return (
    <div className="mt-2 space-y-2 text-sm">
      {parts}
      <DecisionDrawer id={decision} onClose={() => setDecision(null)} />
      <AiPositionDrawer id={position} onClose={() => setPosition(null)} />
    </div>
  )
}

/** The full answer of analysis-service; large, so it is loaded only when opened. */
function AnalysisResponse({ id }: { id: string }) {
  const [open, setOpen] = useState(false)
  const state = useApi(() => logsApi.analysis(id), [id], { enabled: open })
  if (!open) {
    return (
      <Button size="sm" onClick={() => setOpen(true)}>
        Show the full analysis response
      </Button>
    )
  }
  if (state.error) return <ErrorBox error={state.error} onRetry={state.reload} />
  return <Async state={state}>{(full) => <>{Object.entries(full).map(([name, answer]) => <Raw key={name} title={name} value={answer} />)}</>}</Async>
}

function Raw({ title, value, open }: { title: string; value: unknown; open?: boolean }) {
  const [shown, setShown] = useState(!!open)
  if (value == null) return null
  return (
    <details className="rounded-lg border border-line p-3 text-sm" open={open} onToggle={(e) => setShown(e.currentTarget.open)}>
      <summary className="cursor-pointer text-ink-2">{title}</summary>
      {shown && <pre className="mt-2 max-h-96 overflow-auto text-xs">{JSON.stringify(value, null, 2)}</pre>}
    </details>
  )
}
