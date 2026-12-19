import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts'
import { aiApi, type AiPosition, type Alert, type Decision } from '../api/ai'
import { MeterList, TooltipBox } from '../components/charts'
import { AiPositionDrawer } from '../components/details'
import { Async, Badge, Card, ErrorBox, PageHeader, PeriodFilter, Segmented, Side, Stat, Table } from '../components/ui'
import { dateTime, isNum, money, n, pct, toneOf, tradeChangePct } from '../lib/format'
import { inPeriod, presetPeriod, type Period } from '../lib/period'
import { useTheme } from '../lib/theme'
import { pool, useApi } from '../lib/useApi'

type Mode = 'ALL' | 'LIVE' | 'PAPER'

async function alertsSince(from: string): Promise<Alert[]> {
  const out: Alert[] = []
  for (let offset = 0; offset < 3000; offset += 500) {
    const page = await aiApi.alerts({ limit: 500, offset })
    out.push(...page.items)
    const oldest = page.items.at(-1)
    if (page.items.length < 500 || (oldest && oldest.received_at.slice(0, 10) < from)) break
  }
  return out
}

interface ModelScore {
  model: string
  votes: number
  errors: number
  latency: number[]
  withFinal: number
  correct: number
  wrong: number
}

export default function AiPerformancePage() {
  const { colors } = useTheme()
  const [period, setPeriod] = useState<Period>(() => presetPeriod('30d'))
  const [mode, setMode] = useState<Mode>('ALL')
  const [open, setOpen] = useState<number | null>(null)

  const positions = useApi(() => aiApi.positions(undefined, 500), [])
  const alerts = useApi(() => alertsSince(period.from), [period.from])

  const mine = useMemo(
    () =>
      (positions.data ?? [])
        .filter((p) => p.status !== 'FAILED' && p.entry_price != null)
        .filter((p) => mode === 'ALL' || (mode === 'PAPER') === p.is_paper)
        .filter((p) => inPeriod(p.opened_at ?? p.created_at, period)),
    [positions.data, mode, period],
  )
  const closed = mine.filter((p) => p.closed_at && isNum(p.net_pnl ?? p.realized_pnl))
  const netOf = (p: AiPosition) => (p.net_pnl ?? p.realized_pnl) as number

  // Decisions behind the closed trades (one request each, capped).
  const decisionIds = useMemo(() => [...new Set(closed.map((p) => p.entry_decision_id).filter((x): x is number => x != null))].slice(0, 150), [closed])
  const decisions = useApi(
    async () => {
      const ds = await pool(decisionIds, 6, (id) => aiApi.decision(id))
      return new Map(ds.filter((d): d is Decision => !!d).map((d) => [d.id, d]))
    },
    [decisionIds],
    { enabled: decisionIds.length > 0 },
  )

  const k = useMemo(() => {
    const wins = closed.filter((p) => netOf(p) > 0)
    const losses = closed.filter((p) => netOf(p) < 0)
    const sumW = wins.reduce((s, p) => s + netOf(p), 0)
    const sumL = losses.reduce((s, p) => s + netOf(p), 0)
    const holds = closed.filter((p) => p.opened_at).map((p) => (new Date(p.closed_at!).getTime() - new Date(p.opened_at!).getTime()) / 60000)
    return {
      net: sumW + sumL,
      winRate: closed.length ? wins.length / closed.length : null,
      avgWin: wins.length ? sumW / wins.length : null,
      avgLoss: losses.length ? sumL / losses.length : null,
      profitFactor: sumL ? sumW / Math.abs(sumL) : null,
      expectancy: closed.length ? (sumW + sumL) / closed.length : null,
      avgHold: holds.length ? holds.reduce((a, b) => a + b, 0) / holds.length : null,
      wins: wins.length,
      losses: losses.length,
    }
  }, [closed])

  const exitReasons = useMemo(() => {
    const m = new Map<string, { n: number; net: number; w: number }>()
    for (const p of closed) {
      const e = m.get(p.exit_reason ?? 'UNKNOWN') ?? { n: 0, net: 0, w: 0 }
      e.n++
      e.net += netOf(p)
      if (netOf(p) > 0) e.w++
      m.set(p.exit_reason ?? 'UNKNOWN', e)
    }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n)
  }, [closed])

  const byProduct = useMemo(() => {
    const m = new Map<string, { n: number; net: number; w: number }>()
    for (const p of closed) {
      const key = `${p.product === 'MIS' ? 'Intraday' : 'Delivery'} ${p.side}`
      const e = m.get(key) ?? { n: 0, net: 0, w: 0 }
      e.n++
      e.net += netOf(p)
      if (netOf(p) > 0) e.w++
      m.set(key, e)
    }
    return [...m.entries()]
  }, [closed])

  // Confidence calibration and per-model scoreboard
  const ai = useMemo(() => {
    const dm = decisions.data
    if (!dm) return null
    const buckets = [
      { label: '< 70%', lo: 0, hi: 0.7 },
      { label: '70–80%', lo: 0.7, hi: 0.8 },
      { label: '80–90%', lo: 0.8, hi: 0.9 },
      { label: '≥ 90%', lo: 0.9, hi: 1.01 },
    ].map((b) => ({ ...b, n: 0, w: 0, net: 0 }))
    const models = new Map<string, ModelScore>()
    for (const p of closed) {
      const d = p.entry_decision_id != null ? dm.get(p.entry_decision_id) : undefined
      if (!d) continue
      const conf = d.consensus?.confidence
      if (isNum(conf)) {
        const b = buckets.find((x) => conf >= x.lo && conf < x.hi)
        if (b) {
          b.n++
          b.net += netOf(p)
          if (netOf(p) > 0) b.w++
        }
      }
      const won = netOf(p) > 0
      for (const r of d.provider_responses) {
        const key = `${r.provider}/${r.model}`
        const s = models.get(key) ?? { model: key, votes: 0, errors: 0, latency: [], withFinal: 0, correct: 0, wrong: 0 }
        s.votes++
        if (isNum(r.latency_ms)) s.latency.push(r.latency_ms)
        if (r.error || !r.parsed) {
          s.errors++
        } else {
          const backed = r.parsed.action === p.side
          if (backed) s.withFinal++
          // Right call: backed a trade that won, or stayed out of one that lost.
          if (backed === won) s.correct++
          else s.wrong++
        }
        models.set(key, s)
      }
    }
    return { buckets, models: [...models.values()].sort((a, b) => b.votes - a.votes) }
  }, [decisions.data, closed])

  // Alert funnel
  const funnel = useMemo(() => {
    const inP = (alerts.data ?? []).filter((a) => inPeriod(a.received_at, period))
    const tickers = inP.flatMap((a) => a.ticker_statuses ?? [])
    const count = (pred: (s: string) => boolean) => tickers.filter((t) => pred(t.status)).length
    const statuses = new Map<string, number>()
    const reasons = new Map<string, number>()
    for (const t of tickers) {
      statuses.set(t.status, (statuses.get(t.status) ?? 0) + 1)
      if (t.status === 'NO_TRADE' || t.status === 'REJECTED_RISK' || t.status === 'IGNORED') {
        const r = (t.status_reason ?? t.status).split(':')[0].trim()
        reasons.set(r, (reasons.get(r) ?? 0) + 1)
      }
    }
    return {
      alerts: inP.length,
      stocks: tickers.length,
      evaluated: count((s) => !['PENDING', 'DEFERRED', 'EVALUATING', 'IGNORED', 'DATA_UNAVAILABLE'].includes(s)),
      signals: count((s) => ['DRY_RUN', 'ORDER_PLACED', 'ORDER_FAILED', 'REJECTED_RISK'].includes(s)),
      traded: count((s) => ['DRY_RUN', 'ORDER_PLACED'].includes(s)),
      statuses: [...statuses.entries()].sort((a, b) => b[1] - a[1]),
      reasons: [...reasons.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10),
    }
  }, [alerts.data, period])

  return (
    <>
      <PageHeader title="AI performance" subtitle="How the model panel's trades turned out, how well its confidence predicts results, and which models call it right." />
      <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-3">
        <PeriodFilter value={period} onChange={setPeriod} />
        <Segmented<Mode> value={mode} onChange={setMode} options={[{ id: 'ALL', label: 'Live + paper' }, { id: 'LIVE', label: 'Live' }, { id: 'PAPER', label: 'Paper' }]} />
      </div>
      {positions.error ? <div className="mb-4"><ErrorBox error={positions.error} onRetry={positions.reload} /></div> : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-8">
        <Stat label="Trades taken" value={mine.length} sub={`${closed.length} closed`} />
        <Stat label="Win rate" value={k.winRate == null ? '—' : pct(k.winRate, { ratio: true, digits: 0 })} sub={`${k.wins}W / ${k.losses}L`} />
        <Stat label="Net P&L" value={money(k.net, { signed: true, whole: true })} tone={toneOf(k.net)} />
        <Stat label="Expectancy" value={money(k.expectancy, { signed: true })} tone={toneOf(k.expectancy)} sub="avg net per trade" />
        <Stat label="Profit factor" value={k.profitFactor == null ? '—' : n(k.profitFactor)} sub="wins ÷ losses" />
        <Stat label="Avg win" value={money(k.avgWin, { whole: true })} />
        <Stat label="Avg loss" value={money(k.avgLoss, { whole: true })} />
        <Stat label="Avg hold" value={k.avgHold == null ? '—' : k.avgHold < 600 ? `${Math.round(k.avgHold)}m` : `${(k.avgHold / 1440).toFixed(1)}d`} />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Card title="Does confidence predict results?" subtitle="Closed trades grouped by the panel's consensus confidence">
          {decisions.loading && !ai ? (
            <div className="py-8 text-center text-sm text-ink-2">Loading {decisionIds.length} decisions…</div>
          ) : !ai || ai.buckets.every((b) => !b.n) ? (
            <div className="py-8 text-center text-sm text-ink-2">No closed trades with a decision in this period.</div>
          ) : (
            <>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={ai.buckets} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="30%">
                  <CartesianGrid vertical={false} stroke={colors.grid} />
                  <XAxis dataKey="label" stroke={colors.axis} tickLine={false} />
                  <YAxis domain={[0, 1]} tickFormatter={(v: number) => `${Math.round(v * 100)}%`} stroke="transparent" tickLine={false} width={40} />
                  <Tooltip
                    cursor={{ fill: colors.grid, opacity: 0.4 }}
                    content={({ active, payload }: TooltipContentProps<number, string>) => {
                      if (!active || !payload?.length) return null
                      const b = payload[0].payload as (typeof ai.buckets)[number] & { rate: number }
                      return (
                        <TooltipBox
                          title={`Confidence ${b.label}`}
                          rows={[
                            { label: 'Win rate', value: b.n ? pct(b.w / b.n, { ratio: true, digits: 0 }) : '—', color: colors.accent },
                            { label: 'Trades', value: b.n },
                            { label: 'Net P&L', value: money(b.net, { signed: true }) },
                          ]}
                        />
                      )
                    }}
                  />
                  <Bar dataKey={(b: { n: number; w: number }) => (b.n ? b.w / b.n : 0)} fill={colors.accent} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
              <Table
                rows={ai.buckets}
                rowKey={(b) => b.label}
                cols={[
                  { key: 'l', header: 'Confidence', cell: (b) => b.label },
                  { key: 'n', header: 'Trades', align: 'right', cell: (b) => b.n },
                  { key: 'w', header: 'Win rate', align: 'right', cell: (b) => (b.n ? pct(b.w / b.n, { ratio: true, digits: 0 }) : '—') },
                  { key: 'p', header: 'Net P&L', align: 'right', cell: (b) => <span className={toneOf(b.net)}>{money(b.net, { signed: true })}</span> },
                ]}
              />
            </>
          )}
        </Card>

        <Card title="From alert to trade" subtitle={`Stocks named in alerts received in the period (${funnel.alerts} alerts)`}>
          <Async state={alerts}>
            {() => (
              <div className="space-y-5">
                <MeterList
                  rows={[
                    { key: 'a', label: 'Stocks in alerts', value: funnel.stocks },
                    { key: 'e', label: 'Evaluated by AI', value: funnel.evaluated },
                    { key: 's', label: 'Trade signal', value: funnel.signals },
                    { key: 't', label: 'Traded (live/paper)', value: funnel.traded },
                  ]}
                  format={(v) => `${n(v, 0)}${funnel.stocks ? ` · ${Math.round((v / funnel.stocks) * 100)}%` : ''}`}
                />
                <div>
                  <div className="mb-2 text-xs font-medium text-ink-2">Why stocks were not traded</div>
                  <MeterList rows={funnel.reasons.map(([r, c]) => ({ key: r, label: r, value: c }))} format={(v) => n(v, 0)} color={colors.ink2} />
                </div>
              </div>
            )}
          </Async>
        </Card>
      </div>

      <Card className="mt-5" title="Model scoreboard" subtitle="Votes on the entry decisions of closed trades. A right call backs a trade that won, or votes against one that lost." pad={false}>
        {!ai ? (
          <div className="py-8 text-center text-sm text-ink-2">{decisions.loading ? 'Loading decisions…' : 'No closed trades with decisions in this period.'}</div>
        ) : (
          <Table
            rows={ai.models}
            rowKey={(m) => m.model}
            initialSort={{ key: 'acc', dir: 'desc' }}
            cols={[
              { key: 'm', header: 'Model', cell: (m) => m.model, sort: (m) => m.model },
              { key: 'v', header: 'Votes', align: 'right', cell: (m) => m.votes, sort: (m) => m.votes },
              { key: 'e', header: 'Errors', align: 'right', cell: (m) => `${m.errors} (${pct(m.votes ? m.errors / m.votes : null, { ratio: true, digits: 0 })})`, sort: (m) => m.errors / (m.votes || 1) },
              { key: 'b', header: 'Backed the trade', align: 'right', cell: (m) => pct(m.votes - m.errors ? m.withFinal / (m.votes - m.errors) : null, { ratio: true, digits: 0 }) },
              {
                key: 'acc',
                header: 'Right calls',
                align: 'right',
                cell: (m) => (m.correct + m.wrong ? <b>{pct(m.correct / (m.correct + m.wrong), { ratio: true, digits: 0 })}</b> : '—'),
                sort: (m) => (m.correct + m.wrong ? m.correct / (m.correct + m.wrong) : null),
              },
              { key: 'cw', header: 'Right / wrong', align: 'right', cell: (m) => `${m.correct} / ${m.wrong}` },
              {
                key: 'l',
                header: 'Median latency',
                align: 'right',
                cell: (m) => {
                  const s = [...m.latency].sort((a, b) => a - b)
                  return s.length ? `${(s[Math.floor(s.length / 2)] / 1000).toFixed(1)}s` : '—'
                },
              },
            ]}
          />
        )}
      </Card>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Card title="Exit reasons" pad={false}>
          <Table
            rows={exitReasons}
            rowKey={([r]) => r}
            cols={[
              { key: 'r', header: 'Reason', cell: ([r]) => <Badge>{r}</Badge> },
              { key: 'n', header: 'Trades', align: 'right', cell: ([, v]) => v.n },
              { key: 'w', header: 'Win rate', align: 'right', cell: ([, v]) => pct(v.w / v.n, { ratio: true, digits: 0 }) },
              { key: 'p', header: 'Net P&L', align: 'right', cell: ([, v]) => <span className={toneOf(v.net)}>{money(v.net, { signed: true })}</span> },
            ]}
          />
        </Card>
        <Card title="By product and side" pad={false}>
          <Table
            rows={byProduct}
            rowKey={([r]) => r}
            cols={[
              { key: 'r', header: 'Bucket', cell: ([r]) => r },
              { key: 'n', header: 'Trades', align: 'right', cell: ([, v]) => v.n },
              { key: 'w', header: 'Win rate', align: 'right', cell: ([, v]) => pct(v.w / v.n, { ratio: true, digits: 0 }) },
              { key: 'p', header: 'Net P&L', align: 'right', cell: ([, v]) => <span className={toneOf(v.net)}>{money(v.net, { signed: true })}</span> },
            ]}
          />
        </Card>
      </div>

      <Card className="mt-5" title="Trades in the period" pad={false}>
        <Table
          rows={mine}
          rowKey={(p) => p.id}
          onRowClick={(p) => setOpen(p.id)}
          maxHeight={480}
          initialSort={{ key: 'o', dir: 'desc' }}
          empty="No trades in this period."
          cols={[
            { key: 'o', header: 'Opened', cell: (p) => dateTime(p.opened_at ?? p.created_at), sort: (p) => p.opened_at ?? p.created_at },
            { key: 's', header: 'Symbol', cell: (p) => <b>{p.symbol}</b>, sort: (p) => p.symbol },
            { key: 'sd', header: 'Side', cell: (p) => <Side side={p.side} /> },
            { key: 'm', header: 'Mode', cell: (p) => <Badge tone={p.is_paper ? 'info' : 'good'}>{p.is_paper ? 'PAPER' : 'LIVE'}</Badge> },
            { key: 'conf', header: 'AI conf.', align: 'right', cell: (p) => pct(decisions.data?.get(p.entry_decision_id ?? -1)?.consensus?.confidence, { ratio: true, digits: 0 }) },
            {
              key: 'c',
              header: 'Change',
              align: 'right',
              cell: (p) => {
                const c = tradeChangePct(p.side, p.entry_price, p.exit_price ?? p.last_price)
                return <span className={toneOf(c)}>{pct(c, { signed: true })}</span>
              },
            },
            { key: 'r', header: 'Exit reason', cell: (p) => p.exit_reason ?? '—' },
            { key: 'n', header: 'Net', align: 'right', cell: (p) => <b className={toneOf(p.net_pnl)}>{money(p.net_pnl, { signed: true })}</b>, sort: (p) => p.net_pnl },
          ]}
        />
      </Card>
      <AiPositionDrawer id={open} onClose={() => setOpen(null)} />
    </>
  )
}
