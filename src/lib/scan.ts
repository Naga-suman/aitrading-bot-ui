// Market scan ranking and the headline sent to the AI panel. Shared by the Analysis
// page and the scheduled scan (scripts/market-scan.ts), so both rank alike.
import type { Interval, ScanResponse } from '../api/kite'
import { n } from './format'
import type { Bias } from './signals'

export interface ScanRow {
  symbol: string
  scan?: ScanResponse
  bias?: Bias
  error?: string
}

/** Best first: bias score, then how many readings agree with it. Failed or pending rows sink. */
export const rankScore = (r: ScanRow) => (r.bias ? r.bias.score * 100 + (r.bias.score >= 0 ? r.bias.bull : -r.bias.bear) : -1e9)

/** Bullish / bearish enough to select: the "Select top N" buttons. */
export const isBullish = (r: ScanRow) => !!r.bias && r.bias.score >= 0.15
export const isBearish = (r: ScanRow) => !!r.bias && r.bias.score <= -0.15

/** "Strong bullish" / "Strong bearish" (see interpret in signals.ts): sent to the AI on their own. */
export const STRONG_SCORE = 0.5

/**
 * The strong setups of a scan, strongest first, at most `maxPerSide` each way.
 * Strong bullish ones are BUY candidates; strong bearish ones are intraday shorts
 * (SELL first, BUY back lower): the AI service makes every SELL intraday.
 */
export function strongSignals(rows: ScanRow[], maxPerSide: number): { buys: ScanRow[]; sells: ScanRow[] } {
  const ranked = rows.filter((r) => r.bias).sort((a, b) => rankScore(b) - rankScore(a))
  return {
    buys: ranked.filter((r) => r.bias!.score >= STRONG_SCORE).slice(0, maxPerSide),
    sells: ranked.reverse().filter((r) => r.bias!.score <= -STRONG_SCORE).slice(0, maxPerSide),
  }
}

/** The headline the AI panel judges: what the scan found, stated as a technical setup, not news. */
export function scanHeadline(r: ScanRow, interval: Interval | string): string {
  const b = r.bias!
  const ind = r.scan!.indicators
  const parts = [`RSI ${n(ind.rsi ?? null, 1)}`, `MACD histogram ${n(ind.macd?.histogram ?? null)}`, `Stochastic %K ${n(ind.stochastic?.k ?? null, 1)}`]
  const pats = b.recentPatterns.map((p) => p.name).slice(0, 3)
  const short = b.score <= -0.15 ? ' Intraday short candidate: SELL first, BUY back lower the same day.' : ''
  return `Technical scan (${interval} candles, not news): ${r.symbol} reads ${b.label} (${b.bull} bullish / ${b.bear} bearish signals). ${parts.join(', ')}.${pats.length ? ` Recent patterns: ${pats.join(', ')}.` : ''}${short}`
}

/** The alert payload for POST /evaluate on the AI service. */
export function scanAlert(r: ScanRow, interval: Interval | string, now = new Date().toISOString()) {
  return {
    type: 'news_signal',
    tickers: [r.symbol],
    title: scanHeadline(r, interval),
    source_name: 'technical-scan-ui',
    urgency_score: 1,
    is_first_report: true,
    published_at: now,
    ingested_at: now,
  }
}
