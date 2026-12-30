import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AlertTriangle, Bot, CheckCircle2, Circle, ListChecks, Loader2, Rocket, ShieldCheck, XCircle } from 'lucide-react'
import { aiApi, type TradingFlags } from '../api/ai'
import { kiteApi, type Instrument, type PlaceOrderRequest, type ScanResponse } from '../api/kite'
import { newsApi, type Article } from '../api/news'
import { SymbolSearch } from '../components/SymbolSearch'
import { Badge, Button, Card, Confirm, Field, KV, Modal, PageHeader, Segmented, cx, useToast } from '../components/ui'
import { addDays, isNum, istDay, marketOpenNow, money, n, pct } from '../lib/format'
import { ApiError, errorText } from '../lib/http'
import { useKiteSession } from '../lib/kiteSession'
import { interpret, type Bias } from '../lib/signals'
import { ArticleList, SentimentBadge } from './NewsPage'
import { BiasBadge } from './IndicatorsPage'

type Verdict = 'pass' | 'warn' | 'fail' | 'info'
interface Check {
  id: string
  title: string
  verdict: Verdict
  detail: string
}

interface Ticket {
  symbol: string
  exchange: 'NSE' | 'BSE'
  side: 'BUY' | 'SELL'
  quantity: number
  product: 'MIS' | 'CNC'
  order_type: 'MARKET' | 'LIMIT'
  price: number | ''
}

interface Context {
  ltp: number | null
  margin: number | null
  available: number | null
  charges: number | null
  daily?: Bias
  dailyScan?: ScanResponse
  intraday?: Bias
  articles: Article[]
  avgSentiment: number | null
  flags?: TradingFlags
}

const ICON: Record<Verdict, typeof CheckCircle2> = { pass: CheckCircle2, warn: AlertTriangle, fail: XCircle, info: Circle }
const TONE: Record<Verdict, string> = { pass: 'text-good', warn: 'text-warning', fail: 'text-critical', info: 'text-ink-2' }
const LABEL: Record<Verdict, string> = { pass: 'pass', warn: 'check', fail: 'blocked', info: 'info' }

/** Does a bias agree with the side we want to take? */
function trendCheck(id: string, title: string, b: Bias | undefined, side: Ticket['side'], err?: unknown): Check {
  if (!b) return { id, title, verdict: 'warn', detail: `Scan failed: ${errorText(err)}` }
  const s = side === 'BUY' ? b.score : -b.score
  const summary = `${b.label}: ${b.bull} bullish vs ${b.bear} bearish readings`
  if (s >= 0.15) return { id, title, verdict: 'pass', detail: `${summary}. Agrees with ${side}.` }
  if (s <= -0.15) return { id, title, verdict: 'fail', detail: `${summary}. Against a ${side}.` }
  return { id, title, verdict: 'warn', detail: `${summary}. No clear direction.` }
}

export default function TradeDeskPage() {
  const toast = useToast()
  const [params] = useSearchParams()
  const { status: kiteStatus } = useKiteSession()
  const [t, setT] = useState<Ticket>({
    symbol: (params.get('symbol') ?? '').toUpperCase(),
    exchange: params.get('exchange')?.toUpperCase() === 'BSE' ? 'BSE' : 'NSE',
    side: params.get('side') === 'SELL' ? 'SELL' : 'BUY',
    quantity: 1,
    product: 'MIS',
    order_type: 'MARKET',
    price: '',
  })
  const [checks, setChecks] = useState<Check[] | null>(null)
  const [ctx, setCtx] = useState<Context | null>(null)
  const [running, setRunning] = useState(false)
  const [checkedFor, setCheckedFor] = useState<string>('')
  const [ack, setAck] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [aiOpen, setAiOpen] = useState(false)
  const [placed, setPlaced] = useState<string | null>(null)

  const ticketKey = JSON.stringify(t)
  const stale = checks != null && checkedFor !== ticketKey
  const upd = (p: Partial<Ticket>) => setT((x) => ({ ...x, ...p }))

  // Live price of the picked symbol: shown under the box and used as the default limit price.
  // ltp: undefined while loading, null when Kite gave no price.
  const [quote, setQuote] = useState<{ key: string; ltp?: number | null; tick: number } | null>(null)
  const quoteFor = `${t.exchange}:${t.symbol}`
  const shownQuote = quote?.key === quoteFor ? quote : null
  const roundToTick = (p: number, tick: number) => Math.round(Math.round(p / tick) * tick * 100) / 100
  const pickSymbol = async (inst: Instrument) => {
    const exchange: Ticket['exchange'] = inst.exchange === 'BSE' ? 'BSE' : 'NSE'
    const key = `${exchange}:${inst.tradingsymbol}`
    const tick = inst.tick_size || 0.05
    upd({ symbol: inst.tradingsymbol, exchange, price: '' })
    setQuote({ key, tick })
    try {
      const ltp = (await kiteApi.ltp([key]))[key]?.last_price ?? null
      setQuote((q) => (q?.key === key ? { ...q, ltp } : q))
      if (ltp != null) setT((x) => (x.order_type === 'LIMIT' && x.price === '' && `${x.exchange}:${x.symbol}` === key ? { ...x, price: roundToTick(ltp, tick) } : x))
    } catch {
      setQuote((q) => (q?.key === key ? { ...q, ltp: null } : q))
    }
  }

  const order: PlaceOrderRequest = {
    exchange: t.exchange,
    tradingsymbol: t.symbol.trim().toUpperCase(),
    transaction_type: t.side,
    quantity: t.quantity,
    product: t.product,
    order_type: t.order_type,
    ...(t.order_type === 'LIMIT' && t.price !== '' ? { price: Number(t.price) } : {}),
    tag: 'ui-desk',
  }

  const run = async () => {
    const sym = order.tradingsymbol
    if (!sym || t.quantity < 1) return
    setRunning(true)
    setAck(false)
    setPlaced(null)
    const inst = `${t.exchange}:${sym}`
    const marginParam = { ...order, variety: 'regular', price: order.price ?? 0, trigger_price: 0 }
    delete (marginParam as { tag?: string }).tag

    const [ltpR, marginR, fundsR, chargesR, dailyR, intraR, newsR, flagsR, posR, holdR] = await Promise.allSettled([
      kiteApi.ltp([inst]),
      kiteApi.orderMargins([marginParam]),
      kiteApi.margins(),
      kiteApi.orderCharges([marginParam]),
      kiteApi.scan({ symbol: sym, exchange: t.exchange, interval: 'day', from_date: addDays(istDay(), -365), to_date: istDay(), include_candles: true }),
      kiteApi.scan({ symbol: sym, exchange: t.exchange, interval: '15minute', from_date: addDays(istDay(), -10), to_date: istDay(), include_candles: true }),
      newsApi.articles({ ticker: sym, since: new Date(Date.now() - 48 * 3600e3).toISOString(), limit: 50 }),
      aiApi.flags(),
      kiteApi.positions(),
      t.side === 'SELL' && t.product === 'CNC' ? kiteApi.holdings() : Promise.resolve([]),
    ])
    const ok = <T,>(r: PromiseSettledResult<T>) => (r.status === 'fulfilled' ? r.value : undefined)
    const why = (r: PromiseSettledResult<unknown>) => (r.status === 'rejected' ? r.reason : undefined)

    const out: Check[] = []

    // 1. broker session
    out.push(
      kiteStatus === 'connected'
        ? { id: 'kite', title: 'Kite session', verdict: 'pass', detail: 'Connected.' }
        : { id: 'kite', title: 'Kite session', verdict: 'fail', detail: 'Kite is not connected. Connect it first (banner at the top).' },
    )

    // 2. market hours
    const open = marketOpenNow()
    out.push(
      open
        ? { id: 'mkt', title: 'Market hours', verdict: 'pass', detail: 'NSE is open (09:15–15:30 IST).' }
        : { id: 'mkt', title: 'Market hours', verdict: 'fail', detail: 'NSE is closed now; a regular order would be rejected.' },
    )
    if (t.product === 'MIS' && open) {
      const now = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour12: false })
      if (now >= '15:00') out.push({ id: 'mis', title: 'Intraday cut-off', verdict: 'warn', detail: 'Less than 30 minutes before intraday square-off.' })
    }

    // 3. instrument + price
    const ltp = ok(ltpR)?.[inst]?.last_price ?? null
    out.push(
      isNum(ltp)
        ? { id: 'ltp', title: 'Instrument & price', verdict: 'pass', detail: `${inst} last traded at ${n(ltp)}.` }
        : { id: 'ltp', title: 'Instrument & price', verdict: 'fail', detail: why(ltpR) ? errorText(why(ltpR)) : `No price for ${inst}: check the symbol.` },
    )
    if (t.order_type === 'LIMIT') {
      if (t.price === '' || Number(t.price) <= 0) out.push({ id: 'lim', title: 'Limit price', verdict: 'fail', detail: 'Enter a limit price.' })
      else if (isNum(ltp) && Math.abs(Number(t.price) - ltp) / ltp > 0.05)
        out.push({ id: 'lim', title: 'Limit price', verdict: 'warn', detail: `Limit is ${pct(((Number(t.price) - ltp) / ltp) * 100, { signed: true })} from the last price.` })
    }

    // 4. funds
    const margin = ok(marginR)?.[0]?.total ?? null
    const funds = ok(fundsR)?.equity
    const available = funds?.net ?? funds?.available?.live_balance ?? null
    const need = margin ?? (isNum(ltp) ? ltp * t.quantity * (t.product === 'MIS' ? 0.2 : 1) : null)
    if (!isNum(available) || !isNum(need)) {
      out.push({ id: 'funds', title: 'Funds', verdict: 'warn', detail: `Could not compute: ${errorText(why(fundsR) ?? why(marginR) ?? 'no data')}` })
    } else if (need > available) {
      out.push({ id: 'funds', title: 'Funds', verdict: 'fail', detail: `Needs ${money(need)}${margin == null ? ' (estimate)' : ''}, only ${money(available)} available.` })
    } else {
      const share = need / available
      out.push({
        id: 'funds',
        title: 'Funds',
        verdict: share > 0.5 ? 'warn' : 'pass',
        detail: `Needs ${money(need)}${margin == null ? ' (estimate)' : ''} of ${money(available)} available (${pct(share, { ratio: true, digits: 0 })}).${share > 0.5 ? ' Over half your funds on one trade.' : ''}`,
      })
    }

    // 5. selling without holdings
    if (t.side === 'SELL' && t.product === 'CNC') {
      const held = (ok(holdR) ?? []).find((h) => h.tradingsymbol === order.tradingsymbol)?.quantity ?? 0
      out.push(
        held >= t.quantity
          ? { id: 'hold', title: 'Holdings to sell', verdict: 'pass', detail: `You hold ${held}.` }
          : { id: 'hold', title: 'Holdings to sell', verdict: 'fail', detail: `Delivery sell needs ${t.quantity} in holdings; you hold ${held}. Use intraday (MIS) to short.` },
      )
    }

    // 6. existing exposure
    const existing = (ok(posR) ?? []).filter((p) => p.tradingsymbol === order.tradingsymbol && p.quantity !== 0)
    if (existing.length) {
      out.push({ id: 'pos', title: 'Existing position', verdict: 'warn', detail: `Already ${existing.map((p) => `${p.quantity > 0 ? 'long' : 'short'} ${Math.abs(p.quantity)} (${p.product})`).join(', ')} in ${order.tradingsymbol}.` })
    }

    // 7-8. technicals
    const dailyScan = ok(dailyR)
    const daily = dailyScan ? interpret(dailyScan) : undefined
    const intraScan = ok(intraR)
    const intraday = intraScan ? interpret(intraScan) : undefined
    out.push(trendCheck('daily', 'Daily indicators', daily, t.side, why(dailyR)))
    out.push(trendCheck('intra', '15-minute indicators', intraday, t.side, why(intraR)))
    if (daily && isNum(dailyScan?.indicators.rsi)) {
      const rsi = dailyScan.indicators.rsi
      if (t.side === 'BUY' && rsi >= 75) out.push({ id: 'rsi', title: 'Overbought', verdict: 'warn', detail: `Daily RSI ${n(rsi, 1)}: buying into an overbought move.` })
      if (t.side === 'SELL' && rsi <= 25) out.push({ id: 'rsi', title: 'Oversold', verdict: 'warn', detail: `Daily RSI ${n(rsi, 1)}: shorting into an oversold move.` })
    }

    // 9. news
    const articles = ok(newsR)?.items ?? []
    const scored = articles.filter((a) => isNum(a.sentiment_score))
    const avgSentiment = scored.length ? scored.reduce((s, a) => s + (a.sentiment_score as number), 0) / scored.length : null
    if (newsR.status === 'rejected') out.push({ id: 'news', title: 'News (48h)', verdict: 'warn', detail: `News service: ${errorText(newsR.reason)}` })
    else if (!isNum(avgSentiment)) out.push({ id: 'news', title: 'News (48h)', verdict: 'warn', detail: 'No recent news for this stock: the trade rests on technicals only.' })
    else {
      const s = t.side === 'BUY' ? avgSentiment : -avgSentiment
      const d = `${scored.length} articles, average sentiment ${avgSentiment > 0 ? '+' : ''}${avgSentiment.toFixed(2)}`
      out.push(
        s >= 0.2
          ? { id: 'news', title: 'News (48h)', verdict: 'pass', detail: `${d}: supports ${t.side}.` }
          : s <= -0.2
            ? { id: 'news', title: 'News (48h)', verdict: 'fail', detail: `${d}: against a ${t.side}.` }
            : { id: 'news', title: 'News (48h)', verdict: 'warn', detail: `${d}: mixed or neutral.` },
      )
    }

    // 10. bot guardrails
    const flags = ok(flagsR)
    if (!flags) out.push({ id: 'bot', title: 'Bot guardrails', verdict: 'info', detail: `AI service: ${errorText(why(flagsR))}` })
    else if (!flags.trading_enabled) out.push({ id: 'bot', title: 'Bot guardrails', verdict: 'warn', detail: 'The kill switch is on: the bot is told to take no new trades. This manual order would still go to Kite.' })
    else if ((t.product === 'MIS' && !flags.intraday_enabled) || (t.product === 'CNC' && !flags.delivery_enabled))
      out.push({ id: 'bot', title: 'Bot guardrails', verdict: 'warn', detail: `${t.product === 'MIS' ? 'Intraday' : 'Delivery'} is switched off for the bot.` })
    else out.push({ id: 'bot', title: 'Bot guardrails', verdict: 'pass', detail: 'Trading is enabled for this product.' })

    // 11. charges (info)
    const chargesRow = ok(chargesR)?.[0]
    const charges = (chargesRow?.charges?.total as number | undefined) ?? null
    out.push({ id: 'chg', title: 'Charges (this leg)', verdict: 'info', detail: isNum(charges) ? `About ${money(charges)}.` : 'Kite did not return a charge estimate.' })

    setChecks(out)
    setCtx({ ltp, margin, available, charges, daily, dailyScan, intraday, articles, avgSentiment, flags })
    setCheckedFor(ticketKey)
    setRunning(false)
  }

  const fails = checks?.filter((c) => c.verdict === 'fail') ?? []
  const warns = checks?.filter((c) => c.verdict === 'warn') ?? []
  const ready = checks != null && !stale && fails.length === 0 && (warns.length === 0 || ack)
  const value = ctx?.ltp ? ctx.ltp * t.quantity : null

  const verdictBox = useMemo(() => {
    if (!checks) return null
    if (stale) return { tone: 'border-line bg-surface-2', icon: AlertTriangle, cls: 'text-warning', text: 'The ticket changed: run the checks again.' }
    if (fails.length) return { tone: 'border-critical/40 bg-critical/10', icon: XCircle, cls: 'text-critical', text: `Blocked: ${fails.length} check${fails.length > 1 ? 's' : ''} failed.` }
    if (warns.length) return { tone: 'border-warning/40 bg-warning/10', icon: AlertTriangle, cls: 'text-warning', text: `${warns.length} thing${warns.length > 1 ? 's' : ''} to review before trading.` }
    return { tone: 'border-good/40 bg-good/10', icon: ShieldCheck, cls: 'text-good', text: 'All checks passed. Good to trade.' }
  }, [checks, stale, fails.length, warns.length])

  return (
    <>
      <PageHeader
        title="Trade desk"
        subtitle="Check a trade against funds, market hours, indicators, news and bot guardrails, then raise it."
        actions={
          <Link to="/indicators?tab=scan" title="Rank NIFTY 50 / 500 by their indicators and send the best to the AI panel">
            <Button>
              <ListChecks className="h-4 w-4" /> Scan all stocks
            </Button>
          </Link>
        }
      />
      <div className="grid gap-5 xl:grid-cols-[380px_1fr]">
        <Card title="Order ticket">
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              void run()
            }}
          >
            <div className="grid grid-cols-[1fr_90px] gap-3">
              <Field label="Symbol">
                <SymbolSearch value={t.symbol} onChange={(symbol) => upd({ symbol })} onPick={(inst) => void pickSymbol(inst)} exchange={t.exchange} />
                {shownQuote && (
                  <span className="mt-1 block text-xs text-ink-2">
                    LTP{' '}
                    {shownQuote.ltp === undefined ? <Loader2 className="inline h-3 w-3 animate-spin" /> : shownQuote.ltp === null ? 'unavailable (is Kite connected?)' : money(shownQuote.ltp)}
                  </span>
                )}
              </Field>
              <Field label="Exchange">
                <select className="input" value={t.exchange} onChange={(e) => upd({ exchange: e.target.value as Ticket['exchange'] })}>
                  <option>NSE</option>
                  <option>BSE</option>
                </select>
              </Field>
            </div>
            <div>
              <span className="label">Side</span>
              <div className="grid grid-cols-2 gap-2">
                {(['BUY', 'SELL'] as const).map((s) => (
                  <button
                    type="button"
                    key={s}
                    onClick={() => upd({ side: s })}
                    className={cx('rounded-lg border py-2 text-sm font-semibold transition', t.side === s ? (s === 'BUY' ? 'border-accent bg-accent/15 text-accent' : 'border-serious bg-serious/15 text-serious') : 'border-line text-ink-2 hover:text-ink')}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Quantity">
                <input type="number" min={1} step={1} className="input" value={t.quantity} onChange={(e) => upd({ quantity: Math.max(1, Math.floor(Number(e.target.value) || 1)) })} />
              </Field>
              <div>
                <span className="label">Product</span>
                <Segmented value={t.product} onChange={(v) => upd({ product: v })} options={[{ id: 'MIS', label: 'Intraday' }, { id: 'CNC', label: 'Delivery' }]} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="label">Order type</span>
                <Segmented
                  value={t.order_type}
                  onChange={(v) =>
                    upd(v === 'LIMIT' && t.price === '' && shownQuote?.ltp != null ? { order_type: v, price: roundToTick(shownQuote.ltp, shownQuote.tick) } : { order_type: v })
                  }
                  options={[{ id: 'MARKET', label: 'Market' }, { id: 'LIMIT', label: 'Limit' }]}
                />
              </div>
              {t.order_type === 'LIMIT' && (
                <Field label="Limit price">
                  <input type="number" step="0.05" min={0} className="input" value={t.price} onChange={(e) => upd({ price: e.target.value === '' ? '' : Number(e.target.value) })} />
                </Field>
              )}
            </div>
            <Button type="submit" variant="primary" className="w-full" loading={running} disabled={!t.symbol}>
              <ShieldCheck className="h-4 w-4" /> Run pre-trade checks
            </Button>
          </form>

          {checks && (
            <div className="mt-5 space-y-3 border-t border-line pt-4">
              {verdictBox && (
                <div className={cx('flex items-center gap-2 rounded-lg border p-3 text-sm font-medium', verdictBox.tone)}>
                  <verdictBox.icon className={cx('h-4 w-4', verdictBox.cls)} /> {verdictBox.text}
                </div>
              )}
              {!stale && fails.length === 0 && warns.length > 0 && (
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-1" checked={ack} onChange={(e) => setAck(e.target.checked)} />
                  I have reviewed the {warns.length} warning{warns.length > 1 ? 's' : ''} and still want to trade.
                </label>
              )}
              <Button variant="primary" className="w-full" disabled={!ready} onClick={() => setConfirm(true)}>
                <Rocket className="h-4 w-4" /> Raise {t.side} order on Kite
              </Button>
              <Button className="w-full" disabled={stale || !order.tradingsymbol} onClick={() => setAiOpen(true)}>
                <Bot className="h-4 w-4" /> Or ask the AI panel to decide
              </Button>
              {placed && (
                <p className="text-sm text-good">
                  Order {placed} sent. Follow it in{' '}
                  <Link className="underline" to="/kite">
                    Kite account → Today's orders
                  </Link>
                  .
                </p>
              )}
            </div>
          )}
        </Card>

        <div className="space-y-5">
          <Card title="Pre-trade checks" subtitle={checks ? `${order.tradingsymbol} · ${t.side} ${t.quantity} · ${t.product} · ${t.order_type}` : 'Fill the ticket and run the checks.'}>
            {running && (
              <div className="flex items-center gap-2 py-6 text-sm text-ink-2">
                <Loader2 className="h-4 w-4 animate-spin" /> Asking Kite, the analysis engine, news-signals and the AI service…
              </div>
            )}
            {!running && !checks && <p className="py-6 text-sm text-ink-2">Nothing checked yet.</p>}
            {!running && checks && (
              <ul className="divide-y divide-line">
                {checks.map((c) => {
                  const I = ICON[c.verdict]
                  return (
                    <li key={c.id} className="flex items-start gap-3 py-2.5">
                      <I className={cx('mt-0.5 h-4 w-4 shrink-0', TONE[c.verdict])} />
                      <div className="flex-1">
                        <div className="flex items-center gap-2 text-sm font-medium">
                          {c.title}
                          <span className={cx('text-[11px] font-normal', TONE[c.verdict])}>{LABEL[c.verdict]}</span>
                        </div>
                        <div className="text-sm text-ink-2">{c.detail}</div>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>

          {ctx && !running && (
            <div className="grid gap-5 lg:grid-cols-2">
              <Card title="Technicals">
                <div className="space-y-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-ink-2">Daily</span>
                    {ctx.daily ? <BiasBadge bias={ctx.daily} /> : <Badge>n/a</Badge>}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-ink-2">15-minute</span>
                    {ctx.intraday ? <BiasBadge bias={ctx.intraday} /> : <Badge>n/a</Badge>}
                  </div>
                  {ctx.dailyScan && (
                    <KV
                      items={[
                        ['RSI', n(ctx.dailyScan.indicators.rsi ?? null, 1)],
                        ['MACD hist', n(ctx.dailyScan.indicators.macd?.histogram ?? null)],
                        ['ATR', n(ctx.dailyScan.indicators.atr ?? null)],
                      ]}
                    />
                  )}
                  <Link to="/indicators" className="text-xs text-accent hover:underline">
                    Full analysis →
                  </Link>
                </div>
              </Card>
              <Card title="Recent news" actions={<SentimentBadge v={ctx.avgSentiment} />}>
                {ctx.articles.length ? <ArticleList items={ctx.articles.slice(0, 4)} /> : <p className="text-sm text-ink-2">No articles in the last 48 hours.</p>}
              </Card>
            </div>
          )}
        </div>
      </div>

      <Confirm
        open={confirm}
        onClose={() => setConfirm(false)}
        title={`Place ${t.side} ${t.quantity} ${order.tradingsymbol}?`}
        confirmLabel={`Place ${t.side} order`}
        danger={t.side === 'SELL'}
        run={async () => {
          const r = await kiteApi.placeOrder(order)
          setPlaced(r.order_id)
          toast('good', `Order placed: ${r.order_id}`)
          setChecks(null)
          // Pull the fill and charges into the ledger shortly after.
          setTimeout(() => kiteApi.ledgerSync().catch(() => undefined), 4000)
        }}
      >
        <KV
          items={[
            ['Instrument', `${t.exchange}:${order.tradingsymbol}`],
            ['Side / qty', `${t.side} ${t.quantity}`],
            ['Product', t.product === 'MIS' ? 'Intraday (MIS)' : 'Delivery (CNC)'],
            ['Type', t.order_type === 'LIMIT' ? `LIMIT @ ${n(Number(t.price))}` : 'MARKET'],
            ['Approx. value', money(value)],
            ['Margin needed', money(ctx?.margin)],
            ['Charges (est.)', money(ctx?.charges)],
            ['Warnings accepted', String(warns.length)],
          ]}
        />
        <p className="mt-3 text-xs text-ink-2">This sends a real order to Zerodha through kite-connect-analysis. It is not affected by the AI service's DRY_RUN setting.</p>
      </Confirm>

      <AskAiModal open={aiOpen} onClose={() => setAiOpen(false)} symbol={order.tradingsymbol} ctx={ctx} />
    </>
  )
}

/** Send the idea through the bot instead: it gets the AI panel's vote, risk sizing and DRY_RUN. */
function AskAiModal({ open, onClose, symbol, ctx }: { open: boolean; onClose: () => void; symbol: string; ctx: Context | null }) {
  const toast = useToast()
  const top = ctx?.articles[0]
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<unknown>(null)
  const headline = title || top?.title || ''
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Ask the AI panel about ${symbol}`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            loading={busy}
            disabled={!headline.trim()}
            onClick={async () => {
              setBusy(true)
              setErr(null)
              try {
                const now = new Date().toISOString()
                const r = await aiApi.evaluate({
                  type: 'news_signal',
                  tickers: [symbol],
                  title: headline.trim(),
                  url: top && !title ? top.canonical_url : undefined,
                  source_name: 'manual-ui',
                  sentiment_score: ctx?.avgSentiment ?? undefined,
                  urgency_score: 1,
                  is_first_report: true,
                  published_at: now,
                  ingested_at: now,
                })
                toast('good', `Sent to the AI panel as alert #${r.alert_id}. Watch it under AI decisions → Alerts.`)
                onClose()
              } catch (e) {
                setErr(e)
              } finally {
                setBusy(false)
              }
            }}
          >
            <Bot className="h-4 w-4" /> Send to AI panel
          </Button>
        </>
      }
    >
      <p className="mb-3 text-ink-2">
        The bot evaluates this like any news alert: every AI model votes, the risk rules size the trade and set stop-loss and target, and with DRY_RUN on it trades on paper only. The models judge the
        headline, so give the real reason for the trade.
      </p>
      <Field label="Headline / reason">
        <textarea className="input min-h-20" value={headline} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Q3 profit beats estimates by 12%" />
      </Field>
      {err ? <p className="mt-2 text-sm text-critical">{err instanceof ApiError ? err.message : String(err)}</p> : null}
    </Modal>
  )
}
