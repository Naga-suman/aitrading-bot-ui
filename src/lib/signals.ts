import type { Candle, Indicators, PatternSignal, ScanResponse } from '../api/kite'
import { isNum, n } from './format'

export type Dir = 'bullish' | 'bearish' | 'neutral'

export interface Reading {
  name: string
  value: string
  dir: Dir
  note: string
}

export interface Bias {
  readings: Reading[]
  recentPatterns: PatternSignal[]
  bull: number
  bear: number
  /** -1 (all bearish) … +1 (all bullish) */
  score: number
  label: 'Strong bullish' | 'Bullish' | 'Neutral' | 'Bearish' | 'Strong bearish'
  lastClose: number | null
}

/** Read the latest indicator snapshot (and recent patterns) into plain bullish/bearish calls. */
export function interpret(scan: ScanResponse, lastClose?: number | null, recentBars = 5): Bias {
  const ind: Indicators = scan.indicators ?? {}
  const close = lastClose ?? scan.candles.at(-1)?.close ?? null
  const out: Reading[] = []

  const rsi = ind.rsi
  if (isNum(rsi)) {
    if (rsi >= 70) out.push({ name: 'RSI', value: n(rsi, 1), dir: 'bearish', note: 'Overbought (≥ 70): pullback risk' })
    else if (rsi <= 30) out.push({ name: 'RSI', value: n(rsi, 1), dir: 'bullish', note: 'Oversold (≤ 30): rebound potential' })
    else if (rsi >= 55) out.push({ name: 'RSI', value: n(rsi, 1), dir: 'bullish', note: 'Positive momentum (55–70)' })
    else if (rsi <= 45) out.push({ name: 'RSI', value: n(rsi, 1), dir: 'bearish', note: 'Weak momentum (30–45)' })
    else out.push({ name: 'RSI', value: n(rsi, 1), dir: 'neutral', note: 'Neutral zone (45–55)' })
  }

  const m = ind.macd
  if (m && isNum(m.histogram)) {
    out.push({
      name: 'MACD',
      value: `${n(m.macd)} / ${n(m.signal)}`,
      dir: m.histogram > 0 ? 'bullish' : m.histogram < 0 ? 'bearish' : 'neutral',
      note: m.histogram > 0 ? `MACD above signal (hist ${n(m.histogram)})` : `MACD below signal (hist ${n(m.histogram)})`,
    })
  }

  const st = ind.stochastic
  if (st && isNum(st.k) && isNum(st.d)) {
    let dir: Dir = 'neutral'
    let note = '%K and %D level'
    if (st.k > 80) [dir, note] = ['bearish', 'Overbought (> 80)']
    else if (st.k < 20) [dir, note] = ['bullish', 'Oversold (< 20)']
    else if (st.k > st.d) [dir, note] = ['bullish', '%K crossed above %D']
    else if (st.k < st.d) [dir, note] = ['bearish', '%K below %D']
    out.push({ name: 'Stochastic', value: `${n(st.k, 1)} / ${n(st.d, 1)}`, dir, note })
  }

  if (isNum(close)) {
    for (const [key, v] of Object.entries(ind)) {
      const mm = /^(sma|ema)_(\d+)$/.exec(key)
      if (!mm || !isNum(v)) continue
      const above = close > v
      out.push({
        name: `${mm[1].toUpperCase()} ${mm[2]}`,
        value: n(v),
        dir: above ? 'bullish' : 'bearish',
        note: `Price ${above ? 'above' : 'below'} (${n(((close - v) / v) * 100, 1)}%)`,
      })
    }
    const bb = ind.bollinger_bands
    if (bb && isNum(bb.upper) && isNum(bb.lower) && bb.upper > bb.lower) {
      const b = (close - bb.lower) / (bb.upper - bb.lower)
      let dir: Dir = 'neutral'
      let note = `Inside the bands (%B ${n(b * 100, 0)})`
      if (b > 1) [dir, note] = ['bearish', 'Above upper band: stretched']
      else if (b < 0) [dir, note] = ['bullish', 'Below lower band: stretched down']
      out.push({ name: 'Bollinger', value: `${n(bb.lower)} – ${n(bb.upper)}`, dir, note })
    }
    if (isNum(ind.vwap)) {
      out.push({ name: 'VWAP', value: n(ind.vwap), dir: close > ind.vwap ? 'bullish' : 'bearish', note: `Price ${close > ind.vwap ? 'above' : 'below'} VWAP` })
    }
  }

  const lastIdx = scan.candle_count - 1
  const all = [...scan.candlestick_patterns, ...scan.chart_patterns, ...scan.harmonic_patterns]
  const recentPatterns = all.filter((p) => p.index == null || p.index >= lastIdx - recentBars + 1)
  for (const p of recentPatterns) {
    if (p.direction === 'bullish' || p.direction === 'bearish') {
      out.push({ name: p.name, value: `${Math.round(p.confidence * 100)}%`, dir: p.direction, note: `${p.category} pattern` })
    }
  }

  const bull = out.filter((r) => r.dir === 'bullish').length
  const bear = out.filter((r) => r.dir === 'bearish').length
  const score = out.length ? (bull - bear) / out.length : 0
  const label = score >= 0.5 ? 'Strong bullish' : score >= 0.15 ? 'Bullish' : score <= -0.5 ? 'Strong bearish' : score <= -0.15 ? 'Bearish' : 'Neutral'
  return { readings: out, recentPatterns, bull, bear, score, label, lastClose: close }
}

/* Series for charts (computed in the browser from the returned candles). */

export function smaSeries(values: number[], period: number): (number | null)[] {
  let sum = 0
  return values.map((v, i) => {
    sum += v
    if (i >= period) sum -= values[i - period]
    return i >= period - 1 ? sum / period : null
  })
}

export function bollingerSeries(values: number[], period = 20, k = 2) {
  const mid = smaSeries(values, period)
  return values.map((_, i) => {
    const m = mid[i]
    if (m == null) return { upper: null, lower: null, mid: null }
    const win = values.slice(i - period + 1, i + 1)
    const sd = Math.sqrt(win.reduce((s, x) => s + (x - m) ** 2, 0) / period)
    return { upper: m + k * sd, lower: m - k * sd, mid: m }
  })
}

export function rsiSeries(values: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = values.map(() => null)
  if (values.length <= period) return out
  let gain = 0
  let loss = 0
  for (let i = 1; i <= period; i++) {
    const d = values[i] - values[i - 1]
    gain += Math.max(d, 0)
    loss += Math.max(-d, 0)
  }
  gain /= period
  loss /= period
  out[period] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss)
  for (let i = period + 1; i < values.length; i++) {
    const d = values[i] - values[i - 1]
    gain = (gain * (period - 1) + Math.max(d, 0)) / period
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period
    out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss)
  }
  return out
}

export function candleLabel(c: Candle, interval: string): string {
  const d = new Date(c.timestamp)
  return interval === 'day'
    ? d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short' })
    : d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
}
