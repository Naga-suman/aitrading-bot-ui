const IST = 'Asia/Kolkata'

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 })
const inr0 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const num = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 })

export const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

export function money(v: number | null | undefined, opts: { signed?: boolean; whole?: boolean } = {}): string {
  if (!isNum(v)) return '—'
  const s = (opts.whole ? inr0 : inr).format(Math.abs(v))
  if (v < 0) return `−${s}`
  return opts.signed && v > 0 ? `+${s}` : s
}

/** Compact rupees for axes: ₹1.2L, ₹3.4Cr, ₹950. */
export function moneyShort(v: number): string {
  const a = Math.abs(v)
  const sign = v < 0 ? '−' : ''
  if (a >= 1e7) return `${sign}₹${(a / 1e7).toFixed(1)}Cr`
  if (a >= 1e5) return `${sign}₹${(a / 1e5).toFixed(1)}L`
  if (a >= 1e3) return `${sign}₹${(a / 1e3).toFixed(1)}k`
  return `${sign}₹${a.toFixed(0)}`
}

export function n(v: number | null | undefined, digits = 2): string {
  if (!isNum(v)) return '—'
  return digits === 2 ? num.format(v) : v.toLocaleString('en-IN', { maximumFractionDigits: digits })
}

export function pct(v: number | null | undefined, opts: { signed?: boolean; digits?: number; ratio?: boolean } = {}): string {
  if (!isNum(v)) return '—'
  const x = opts.ratio ? v * 100 : v
  const s = Math.abs(x).toFixed(opts.digits ?? 2)
  if (x < 0) return `−${s}%`
  return `${opts.signed && x > 0 ? '+' : ''}${s}%`
}

export function dateTime(v: string | null | undefined): string {
  if (!v) return '—'
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return v
  return d.toLocaleString('en-IN', { timeZone: IST, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
}

export function dateOnly(v: string | null | undefined): string {
  if (!v) return '—'
  const d = new Date(v.length === 10 ? `${v}T00:00:00+05:30` : v)
  return d.toLocaleDateString('en-IN', { timeZone: IST, day: '2-digit', month: 'short', year: 'numeric' })
}

export function ago(v: string | null | undefined): string {
  if (!v) return '—'
  const s = (Date.now() - new Date(v).getTime()) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

/** IST calendar date (YYYY-MM-DD) of an instant. */
export function istDay(v: string | Date = new Date()): string {
  const d = typeof v === 'string' ? new Date(v) : v
  return d.toLocaleDateString('en-CA', { timeZone: IST })
}

export function addDays(day: string, delta: number): string {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + delta)
  return d.toISOString().slice(0, 10)
}

/** Signed % move of a trade from its entry, for the side held. */
export function tradeChangePct(side: string | null | undefined, entry: number | null | undefined, exit: number | null | undefined): number | null {
  if (!isNum(entry) || !isNum(exit) || entry === 0) return null
  const raw = ((exit - entry) / entry) * 100
  return side === 'SELL' ? -raw : raw
}

export function toneOf(v: number | null | undefined): string {
  if (!isNum(v) || v === 0) return 'text-ink'
  return v > 0 ? 'text-up' : 'text-down'
}

/** Is the NSE cash market open right now (Mon-Fri 09:15-15:30 IST; holidays not known here)? */
export function marketOpenNow(now = new Date()): boolean {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: IST, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  )
  if (parts.weekday === 'Sat' || parts.weekday === 'Sun') return false
  const mins = Number(parts.hour) * 60 + Number(parts.minute)
  return mins >= 9 * 60 + 15 && mins <= 15 * 60 + 30
}
