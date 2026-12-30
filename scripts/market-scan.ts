// Scheduled market scan: the Analysis page's "Market scan" with "Auto-send strong setups
// to AI", without a browser. Runs as the `scanner` job container (deploy/market-scan.sh, every
// 10 minutes in market hours) and talks to the services directly on the Docker network.
//
// Sends the strongest "Strong bullish" stocks for a BUY and the strongest "Strong bearish"
// ones for an intraday SELL (short first, buy back the same day), up to N each way.
// Each stock is sent at most once per day: a run sends only setups not sent yet today.
// Remembered in $STATE_DIR.
//
// Settings (environment):
//   KITE_API_URL, NEWS_API_URL, AI_API_URL   service base URLs (docker-compose sets them)
//   SERVICE_API_KEY                          shared API key
//   SCAN_INDEX=nifty500 | nifty50            which stocks
//   SCAN_TOP_N=10                            at most this many strong setups each way
//   SCAN_INTERVAL=day                        candle interval
//   SCAN_SEND=true                           false = scan and log only
//   STATE_DIR=/state                         where sent symbols are remembered
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ScanResponse } from '../src/api/kite'
import { rankScore, scanAlert, strongSignals, type ScanRow } from '../src/lib/scan'
import { interpret } from '../src/lib/signals'

const env = (name: string, fallback?: string) => {
  const v = process.env[name] ?? fallback
  if (v === undefined) throw new Error(`${name} is not set`)
  return v
}
const KITE = env('KITE_API_URL').replace(/\/$/, '')
const NEWS = env('NEWS_API_URL').replace(/\/$/, '')
const AI = env('AI_API_URL').replace(/\/$/, '')
const INDEX = env('SCAN_INDEX', 'nifty500')
const TOP_N = Number(env('SCAN_TOP_N', '10'))
const INTERVAL = env('SCAN_INTERVAL', 'day')
const SEND = env('SCAN_SEND', 'true') !== 'false'
const STATE_DIR = env('STATE_DIR', '/state')
const HEADERS = { 'X-API-Key': env('SERVICE_API_KEY'), 'Content-Type': 'application/json' }
const CONCURRENCY = 3 // Kite allows 3 history requests a second

const istDay = (d = new Date()) => new Date(d.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10)
const log = (msg: string) => console.log(`${new Date().toISOString()} ${msg}`)

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(120_000) })
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 120)}`)
  return (await r.json()) as T
}

function sentToday(day: string): Set<string> {
  mkdirSync(STATE_DIR, { recursive: true })
  for (const f of readdirSync(STATE_DIR)) if (f.startsWith('sent-') && f !== `sent-${day}.json`) rmSync(join(STATE_DIR, f))
  try {
    return new Set(JSON.parse(readFileSync(join(STATE_DIR, `sent-${day}.json`), 'utf8')) as string[])
  } catch {
    return new Set()
  }
}

async function main() {
  const day = istDay()
  const universe = await getJson<{ symbols: { symbol: string }[] }>(`${NEWS}/stocks/universe?index=${INDEX}`)
  const symbols = universe.symbols.map((m) => m.symbol)
  const from = istDay(new Date(Date.now() - 365 * 86400e3))
  const t0 = Date.now()
  const rows: ScanRow[] = []
  let next = 0
  const worker = async () => {
    while (next < symbols.length) {
      const symbol = symbols[next++]
      const q = new URLSearchParams({ symbol, interval: INTERVAL, from_date: from, to_date: day, include_candles: 'true' })
      try {
        const scan = await getJson<ScanResponse>(`${KITE}/api/v1/analysis/scan-by-symbol?${q}`)
        rows.push({ symbol, scan, bias: interpret(scan) })
      } catch (e) {
        rows.push({ symbol, error: (e as Error).message })
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker))

  const ranked = rows.filter((r) => r.bias).sort((a, b) => rankScore(b) - rankScore(a))
  const failed = rows.filter((r) => r.error)
  const { buys, sells } = strongSignals(ranked, TOP_N)
  const all = strongSignals(ranked, Infinity)
  const show = (rs: ScanRow[]) => rs.map((r) => `${r.symbol}(${r.bias!.score.toFixed(2)})`).join(' ') || '-'
  log(`scanned ${symbols.length} ${INDEX} in ${((Date.now() - t0) / 1000).toFixed(0)}s: ${ranked.length} ranked, ${failed.length} failed`)
  log(`strong bullish ${all.buys.length}, strong bearish ${all.sells.length}; sending at most ${TOP_N} each way`)
  log(`BUY candidates: ${show(buys)}`)
  log(`SELL (intraday short) candidates: ${show(sells)}`)
  const top = [...buys, ...sells]
  for (const f of failed.slice(0, 5)) log(`failed ${f.symbol}: ${f.error}`)

  if (!SEND) return
  if (failed.length > symbols.length * 0.1) {
    log(`not sending: ${failed.length} of ${symbols.length} scans failed, so the ranking may be wrong`)
    process.exitCode = 1
    return
  }
  const sent = sentToday(day)
  // Also skip what the Analysis page's Market scan sent (the AI service keeps every scan alert).
  const server = await getJson<{ symbols: string[] }>(`${AI}/api/v1/scan/sent`)
  const fresh = top.filter((r) => !sent.has(r.symbol) && !server.symbols.includes(r.symbol))
  if (!fresh.length) {
    log(top.length ? 'nothing new to send: every strong setup was already sent today' : 'no strong setups this run')
    return
  }
  const now = new Date().toISOString()
  for (const r of fresh) {
    try {
      const res = await fetch(`${AI}/api/v1/evaluate`, { method: 'POST', headers: HEADERS, body: JSON.stringify(scanAlert(r, INTERVAL, now)) })
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 120)}`)
      const { alert_id } = (await res.json()) as { alert_id: number }
      sent.add(r.symbol)
      writeFileSync(join(STATE_DIR, `sent-${day}.json`), JSON.stringify([...sent]))
      log(`sent ${r.symbol} (${r.bias!.score > 0 ? 'BUY' : 'SELL'}) to the AI panel: alert #${alert_id}`)
    } catch (e) {
      log(`could not send ${r.symbol}: ${(e as Error).message}`)
      process.exitCode = 1
    }
  }
}

main().catch((e) => {
  log(`scan failed: ${(e as Error).stack ?? e}`)
  process.exit(1)
})
