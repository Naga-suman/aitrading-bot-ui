import { addDays, istDay } from './format'

export type PresetId = 'today' | '7d' | '30d' | 'mtd' | '90d' | 'ytd' | 'custom'

export interface Period {
  preset: PresetId
  from: string // IST YYYY-MM-DD, inclusive
  to: string
}

export const PRESETS: { id: Exclude<PresetId, 'custom'>; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7D' },
  { id: '30d', label: '30D' },
  { id: 'mtd', label: 'MTD' },
  { id: '90d', label: '90D' },
  { id: 'ytd', label: 'YTD' },
]

export function presetPeriod(id: Exclude<PresetId, 'custom'>): Period {
  const today = istDay()
  const from = {
    today,
    '7d': addDays(today, -6),
    '30d': addDays(today, -29),
    mtd: today.slice(0, 8) + '01',
    '90d': addDays(today, -89),
    ytd: today.slice(0, 5) + '01-01',
  }[id]
  return { preset: id, from, to: today }
}

export function inPeriod(iso: string | null | undefined, p: Period): boolean {
  if (!iso) return false
  const d = istDay(iso)
  return d >= p.from && d <= p.to
}

/** Every IST day in the period (capped), for gap-free time axes. */
export function daysOf(p: Period, cap = 400): string[] {
  const out: string[] = []
  for (let d = p.from; d <= p.to && out.length < cap; d = addDays(d, 1)) out.push(d)
  return out
}
