import { useEffect, useMemo, useRef, useState } from 'react'
import { ExternalLink, RefreshCw, Rss, Search } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts'
import { fetchArticles, newsApi, type Article, type IngestionRunInfo, type NewsJob } from '../api/news'
import { MeterList, TooltipBox } from '../components/charts'
import { Async, Badge, Button, Card, ErrorBox, Field, PageHeader, PeriodFilter, Stat, StatusBadge, Table, Tabs, useToast } from '../components/ui'
import { ago, dateOnly, dateTime, isNum, istDay, n } from '../lib/format'
import { errorText } from '../lib/http'
import { daysOf, presetPeriod, type Period } from '../lib/period'
import { useTheme } from '../lib/theme'
import { useApi } from '../lib/useApi'

export function SentimentBadge({ v }: { v: number | null | undefined }) {
  if (!isNum(v)) return <Badge>—</Badge>
  const tone = v >= 0.2 ? 'good' : v <= -0.2 ? 'critical' : 'neutral'
  return (
    <Badge tone={tone}>
      {v >= 0.2 ? '▲' : v <= -0.2 ? '▼' : '•'} {v > 0 ? '+' : ''}
      {v.toFixed(2)}
    </Badge>
  )
}

export default function NewsPage() {
  const [tab, setTab] = useState<'dash' | 'articles' | 'trending' | 'coverage'>('dash')
  return (
    <>
      <PageHeader title="News signals" subtitle="What news-signals has collected, its sentiment, and manual collection runs." />
      <CollectionPanel />
      <div className="mt-5">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'dash', label: 'Dashboard' },
            { id: 'articles', label: 'Articles' },
            { id: 'trending', label: 'Trending clusters' },
            { id: 'coverage', label: 'Per-stock coverage' },
          ]}
        />
        {tab === 'dash' && <NewsDashboard />}
        {tab === 'articles' && <ArticlesTab />}
        {tab === 'trending' && <TrendingTab />}
        {tab === 'coverage' && <CoverageTab />}
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ collection runs */

function RunInfo({ title, run }: { title: string; run: IngestionRunInfo | null | undefined }) {
  const stats = run?.stats ?? {}
  const keys = ['feeds', 'items_seen', 'new_articles', 'articles_inserted', 'inserted', 'updated', 'alerts_published', 'symbols', 'duration_seconds']
  const shown = keys.filter((k) => k in stats)
  return (
    <div className="rounded-lg border border-line p-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">{title}</span>
        {run ? <StatusBadge status={run.status} /> : <Badge>never ran</Badge>}
      </div>
      {run && (
        <>
          <div className="mt-1 text-xs text-ink-2">
            started {dateTime(run.started_at)} ({ago(run.started_at)}){run.finished_at ? ` · finished ${ago(run.finished_at)}` : ''}
          </div>
          {shown.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {shown.map((k) => (
                <span key={k} className="text-ink-2">
                  {k.replace(/_/g, ' ')}: <b className="text-ink">{String(stats[k])}</b>
                </span>
              ))}
            </div>
          )}
          {run.error && <div className="mt-1 text-xs text-critical">{run.error}</div>}
        </>
      )}
    </div>
  )
}

function CollectionPanel() {
  const toast = useToast()
  const [watching, setWatching] = useState(false)
  const health = useApi(() => newsApi.health(), [], { interval: watching ? 4000 : 30_000 })
  const [busy, setBusy] = useState<NewsJob | null>(null)
  const startedAt = useRef<Record<string, string | undefined>>({})

  // Stop fast polling once the triggered run has finished.
  const live = health.data?.checks.last_run
  const stock = health.data?.checks.last_stock_news_run
  useEffect(() => {
    if (!watching) return
    const running = [live, stock].some((r) => r?.status === 'running')
    const changed = (live && live.started_at !== startedAt.current.live) || (stock && stock.started_at !== startedAt.current.stock_news)
    if (changed && !running) {
      setWatching(false)
      toast('good', 'News collection finished.')
    }
  }, [live, stock, watching, toast])

  const trigger = async (job: NewsJob) => {
    setBusy(job)
    startedAt.current = { live: live?.started_at, stock_news: stock?.started_at }
    try {
      const r = await newsApi.trigger(job)
      toast(r.status === 'started' ? 'info' : 'warning', r.status === 'started' ? `Collection (${job}) started.` : `A ${job} run is already in progress.`)
      setWatching(true)
      health.reload()
    } catch (e) {
      toast('critical', `Could not start: ${errorText(e)}`)
    } finally {
      setBusy(null)
    }
  }

  const c = health.data?.checks
  return (
    <Card
      title="Collection"
      subtitle={c ? <>Scheduler {c.scheduler_running ? 'running' : 'stopped'} · postgres {c.postgres} · pgvector {c.pgvector} · redis {c.redis}</> : 'news-signals service status'}
      actions={
        <>
          {health.data && <StatusBadge status={health.data.status} />}
          <Button size="sm" variant="primary" loading={busy === 'live'} onClick={() => trigger('live')}>
            <Rss className="h-3.5 w-3.5" /> Collect feeds now
          </Button>
          <Button size="sm" loading={busy === 'stock_news'} onClick={() => trigger('stock_news')}>
            <Search className="h-3.5 w-3.5" /> Per-stock search now
          </Button>
        </>
      }
    >
      {health.error && !health.data ? (
        <ErrorBox error={health.error} onRetry={health.reload} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          <RunInfo title="Live feeds (RSS)" run={c?.last_run} />
          <RunInfo title="Per-stock news search" run={c?.last_stock_news_run} />
        </div>
      )}
    </Card>
  )
}

/* ------------------------------------------------------------------ dashboard */

function NewsDashboard() {
  const { colors } = useTheme()
  const [period, setPeriod] = useState<Period>(() => presetPeriod('7d'))
  const state = useApi(() => fetchArticles({ since: `${period.from}T00:00:00+05:30` }, 3000), [period.from])
  const items = useMemo(() => (state.data ?? []).filter((a) => istDay(a.published_at) <= period.to), [state.data, period.to])

  const stats = useMemo(() => {
    const scored = items.filter((a) => isNum(a.sentiment_score))
    const avg = scored.length ? scored.reduce((s, a) => s + (a.sentiment_score as number), 0) / scored.length : null
    const pos = scored.filter((a) => (a.sentiment_score as number) >= 0.2).length
    const neg = scored.filter((a) => (a.sentiment_score as number) <= -0.2).length
    const first = items.filter((a) => a.trading_metadata?.is_first_report).length
    const breaking = items.filter((a) => a.trading_metadata?.is_breaking).length

    const tick = new Map<string, { n: number; s: number; c: number }>()
    const src = new Map<string, number>()
    const topics = new Map<string, number>()
    const perDay = new Map<string, { pos: number; neu: number; neg: number }>()
    for (const a of items) {
      for (const t of a.tickers) {
        const e = tick.get(t) ?? { n: 0, s: 0, c: 0 }
        e.n++
        if (isNum(a.sentiment_score)) {
          e.s += a.sentiment_score
          e.c++
        }
        tick.set(t, e)
      }
      src.set(a.source_name, (src.get(a.source_name) ?? 0) + 1)
      for (const t of a.topics) topics.set(t, (topics.get(t) ?? 0) + 1)
      const d = istDay(a.published_at)
      const e = perDay.get(d) ?? { pos: 0, neu: 0, neg: 0 }
      const s = a.sentiment_score
      if (isNum(s) && s >= 0.2) e.pos++
      else if (isNum(s) && s <= -0.2) e.neg++
      else e.neu++
      perDay.set(d, e)
    }
    const top = (m: Map<string, number>, k = 10) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, k)
    return {
      avg,
      pos,
      neg,
      first,
      breaking,
      tickers: [...tick.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 12),
      sources: top(src),
      topics: top(topics),
      days: daysOf(period).map((d) => ({ day: d, ...(perDay.get(d) ?? { pos: 0, neu: 0, neg: 0 }) })),
    }
  }, [items, period])

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-3">
        <PeriodFilter value={period} onChange={setPeriod} />
        <Button size="sm" variant="ghost" onClick={state.reload}>
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </Button>
        {state.data && state.data.length >= 3000 && <span className="text-xs text-warning">Showing the newest 3,000 articles of the period.</span>}
      </div>
      <Async state={state}>
        {() => (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <Stat label="Articles" value={n(items.length, 0)} sub={`${stats.first} first reports · ${stats.breaking} breaking`} />
              <Stat label="Average sentiment" value={<SentimentBadge v={stats.avg} />} sub="−1 negative … +1 positive" />
              <Stat label="Positive (≥ +0.2)" value={n(stats.pos, 0)} sub={items.length ? `${Math.round((stats.pos / items.length) * 100)}% of articles` : ' '} />
              <Stat label="Negative (≤ −0.2)" value={n(stats.neg, 0)} sub={items.length ? `${Math.round((stats.neg / items.length) * 100)}% of articles` : ' '} />
              <Stat label="Stocks mentioned" value={n(new Set(items.flatMap((a) => a.tickers)).size, 0)} sub="distinct NSE symbols" />
            </div>

            <Card title="Articles per day by sentiment">
              <div className="mb-2 flex flex-wrap gap-3 text-xs text-ink-2">
                {[
                  ['Positive', colors.pos],
                  ['Neutral', colors.axis],
                  ['Negative', colors.neg],
                ].map(([l, c]) => (
                  <span key={l} className="flex items-center gap-1.5">
                    <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: c }} />
                    {l}
                  </span>
                ))}
              </div>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={stats.days} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="20%">
                  <CartesianGrid vertical={false} stroke={colors.grid} />
                  <XAxis dataKey="day" tickFormatter={(d: string) => dateOnly(d).slice(0, 6)} stroke={colors.axis} tickLine={false} minTickGap={16} />
                  <YAxis stroke="transparent" tickLine={false} width={40} allowDecimals={false} />
                  <Tooltip
                    cursor={{ fill: colors.grid, opacity: 0.4 }}
                    content={({ active, payload }: TooltipContentProps<number, string>) => {
                      if (!active || !payload?.length) return null
                      const d = payload[0].payload as { day: string; pos: number; neu: number; neg: number }
                      return (
                        <TooltipBox
                          title={dateOnly(d.day)}
                          rows={[
                            { label: 'Positive', value: d.pos, color: colors.pos },
                            { label: 'Neutral', value: d.neu, color: colors.axis },
                            { label: 'Negative', value: d.neg, color: colors.neg },
                          ]}
                        />
                      )
                    }}
                  />
                  {/* stacked segments separated by a 2px surface gap */}
                  <Bar dataKey="neg" stackId="a" fill={colors.neg} stroke={colors.surface} strokeWidth={2} isAnimationActive={false} />
                  <Bar dataKey="neu" stackId="a" fill={colors.axis} stroke={colors.surface} strokeWidth={2} isAnimationActive={false} />
                  <Bar dataKey="pos" stackId="a" fill={colors.pos} stroke={colors.surface} strokeWidth={2} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </Card>

            <div className="grid gap-5 xl:grid-cols-3">
              <Card title="Most mentioned stocks" subtitle="Articles · average sentiment" pad={false}>
                <Table
                  rows={stats.tickers}
                  rowKey={([t]) => t}
                  cols={[
                    { key: 't', header: 'Symbol', cell: ([t]) => <b>{t}</b> },
                    { key: 'n', header: 'Articles', align: 'right', cell: ([, v]) => v.n },
                    { key: 's', header: 'Sentiment', align: 'right', cell: ([, v]) => <SentimentBadge v={v.c ? v.s / v.c : null} /> },
                  ]}
                />
              </Card>
              <Card title="Sources">
                <MeterList rows={stats.sources.map(([k, v]) => ({ key: k, label: k, value: v }))} format={(v) => n(v, 0)} />
              </Card>
              <Card title="Topics">
                <MeterList rows={stats.topics.map(([k, v]) => ({ key: k, label: k, value: v }))} format={(v) => n(v, 0)} />
              </Card>
            </div>
          </>
        )}
      </Async>
    </div>
  )
}

/* ------------------------------------------------------------------ articles */

export function ArticleList({ items }: { items: Article[] }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((a) => (
        <li key={a.id} className="py-3">
          <div className="flex items-start gap-3">
            <SentimentBadge v={a.sentiment_score} />
            <div className="min-w-0 flex-1">
              <a href={a.canonical_url} target="_blank" rel="noreferrer" className="font-medium hover:text-accent">
                {a.title} <ExternalLink className="inline h-3 w-3 text-ink-2" />
              </a>
              {a.summary && <p className="mt-0.5 line-clamp-2 text-sm text-ink-2">{a.summary}</p>}
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-ink-2">
                <span>{a.source_name}</span>·<span title={dateTime(a.published_at)}>{ago(a.published_at)}</span>
                {a.trading_metadata?.is_first_report && <Badge tone="info">first report</Badge>}
                {a.trading_metadata?.is_breaking && <Badge tone="warning">breaking</Badge>}
                {a.trading_metadata?.event_type && <Badge>{String(a.trading_metadata.event_type)}</Badge>}
                {isNum(a.trading_metadata?.urgency_score) && <span>urgency {a.trading_metadata.urgency_score.toFixed(2)}</span>}
                {a.tickers.map((t) => (
                  <Badge key={t} tone="neutral">
                    {t}
                  </Badge>
                ))}
              </div>
            </div>
          </div>
        </li>
      ))}
    </ul>
  )
}

function ArticlesTab() {
  const [f, setF] = useState({ ticker: '', topic: '', source: '', first_report_only: false })
  const [applied, setApplied] = useState(f)
  const [items, setItems] = useState<Article[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<unknown>(null)

  const load = async (more: boolean) => {
    setBusy(true)
    setErr(null)
    try {
      const page = await newsApi.articles({ ...applied, limit: 50, cursor: more ? cursor ?? undefined : undefined })
      setItems((x) => (more ? [...x, ...page.items] : page.items))
      setCursor(page.next_cursor)
    } catch (e) {
      setErr(e)
    } finally {
      setBusy(false)
    }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => void load(false), [applied])

  return (
    <Card>
      <form
        className="mb-4 grid grid-cols-2 items-end gap-3 md:grid-cols-5"
        onSubmit={(e) => {
          e.preventDefault()
          setApplied({ ...f })
        }}
      >
        <Field label="Ticker">
          <input className="input uppercase" value={f.ticker} onChange={(e) => setF({ ...f, ticker: e.target.value })} placeholder="RELIANCE" />
        </Field>
        <Field label="Topic">
          <input className="input uppercase" value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })} placeholder="BANKNIFTY" />
        </Field>
        <Field label="Source">
          <input className="input" value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} placeholder="moneycontrol" />
        </Field>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <input type="checkbox" checked={f.first_report_only} onChange={(e) => setF({ ...f, first_report_only: e.target.checked })} /> First reports only
        </label>
        <Button type="submit" variant="primary">
          <Search className="h-4 w-4" /> Search
        </Button>
      </form>
      {err ? <ErrorBox error={err} /> : null}
      <ArticleList items={items} />
      {!busy && items.length === 0 && !err && <p className="py-6 text-center text-sm text-ink-2">No articles match.</p>}
      {cursor && (
        <div className="mt-3 text-center">
          <Button loading={busy} onClick={() => load(true)}>
            Load more
          </Button>
        </div>
      )}
    </Card>
  )
}

function TrendingTab() {
  const [hours, setHours] = useState(24)
  const state = useApi(() => newsApi.trending({ window_hours: hours, min_articles: 2, limit: 30 }), [hours])
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm">
        Window
        <select className="input !w-auto" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
          {[6, 12, 24, 48, 72, 168].map((h) => (
            <option key={h} value={h}>
              {h} hours
            </option>
          ))}
        </select>
      </div>
      <Async state={state} empty="No clusters with 2+ articles in this window.">
        {(clusters) => (
          <div className="grid gap-4 lg:grid-cols-2">
            {clusters.map((c) => (
              <Card
                key={c.id}
                title={c.canonical_topic}
                subtitle={`${c.article_count} articles · ${c.source_names.length} sources · updated ${ago(c.last_updated_at)}`}
                actions={<SentimentBadge v={c.sentiment.avg} />}
              >
                <div className="mb-2 flex flex-wrap gap-1">
                  {c.tickers.map((t) => (
                    <Badge key={t} tone="info">
                      {t}
                    </Badge>
                  ))}
                  {c.sector_tags.map((t) => (
                    <Badge key={t}>{t}</Badge>
                  ))}
                </div>
                <ArticleList items={c.articles} />
              </Card>
            ))}
          </div>
        )}
      </Async>
    </div>
  )
}

function CoverageTab() {
  const state = useApi(() => newsApi.coverage(), [])
  return (
    <Async state={state}>
      {(c) => (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Symbols tracked" value={n(c.symbols_tracked, 0)} />
            <Stat label="Polled at least once" value={n(c.symbols_polled, 0)} />
            <Stat label="History backfilled" value={n(c.backfill_completed, 0)} />
            <Stat label="Backfill articles" value={n(c.backfill_articles, 0)} />
          </div>
          <Card pad={false}>
            <Table
              rows={c.symbols}
              rowKey={(s) => s.symbol}
              maxHeight={600}
              cols={[
                { key: 's', header: 'Symbol', cell: (s) => <b>{s.symbol}</b>, sort: (s) => s.symbol },
                { key: 'p', header: 'Last searched', cell: (s) => ago(s.last_polled_at), sort: (s) => s.last_polled_at },
                { key: 'h', header: 'History from', cell: (s) => dateOnly(s.history_from) },
                { key: 'd', header: 'Backfill', cell: (s) => <Badge tone={s.backfill_done ? 'good' : 'warning'}>{s.backfill_done ? 'done' : 'in progress'}</Badge> },
                { key: 'a', header: 'Articles', align: 'right', cell: (s) => s.backfill_articles, sort: (s) => s.backfill_articles },
              ]}
            />
          </Card>
        </div>
      )}
    </Async>
  )
}
