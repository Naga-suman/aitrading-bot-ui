import { http } from '../lib/http'
import { clean } from './kite'

/** logging-service: what happened in every service, day by day (archived days included). */
const V = '/api/v1'

type Counts = Record<string, number>

/** `history` = old articles loaded for a stock; they are never traded on. */
export type NewsCounts = Record<'collected' | 'new' | 'updated' | 'unchanged' | 'unreadable' | 'alerts' | 'history', number>

export interface DaySummary {
  day: string
  news: { runs: number; runs_failed: number; runs_running: number } & NewsCounts
  redis: { emitted: number; failed: number; received: number }
  stocks: { total: number; traded: number; waiting: number; not_traded: number; by_status: Counts }
  analysis: Counts
  analysis_calls: Counts
  decisions: Counts
  trades: Counts
  jobs: { ok: number; failed: number }
  events: number
  log_problems: number
}

export interface NewsRun {
  run_id: number
  job: string | null
  started_at: string | null
  finished_at: string | null
  status: string
  duration_ms: number | null
  error: string | null
  counts: NewsCounts
  stats: Record<string, unknown>
}

export interface StockDay {
  symbol: string
  status: string | null
  reason: string | null
  decision: string | null
  decision_id: number | null
  confidence: number | null
  votes: Counts | null
  analysis_up_share: number | null
  trade: {
    status: string
    position_id: number | null
    side: string | null
    quantity: number | null
    entry_price: number | null
    exit_price: number | null
    exit_reason: string | null
    realized_pnl: number | null
    is_paper: boolean | null
  } | null
  articles: number
  evaluations: number
  updated_at: string
}

export interface LogEvent {
  id: number
  event_uid: string
  ts: string
  day: string
  service: string
  type: string
  status: string | null
  message: string | null
  symbol: string | null
  article_id: number | null
  evaluation_id: string | null
  run_id: number | null
  duration_ms: number | null
  data: Record<string, unknown>
}

export const logsApi = {
  days: () => http.logs.get<{ day: string; events: number }[]>(`${V}/days`, { params: { limit: 365 } }).then((r) => r.data),
  summary: (day: string) => http.logs.get<DaySummary>(`${V}/summary`, { params: { day } }).then((r) => r.data),
  runs: (day: string) => http.logs.get<NewsRun[]>(`${V}/runs`, { params: { day } }).then((r) => r.data),
  stocks: (day: string) => http.logs.get<StockDay[]>(`${V}/stocks`, { params: { day } }).then((r) => r.data),
  timeline: (symbol: string, day: string) =>
    http.logs.get<LogEvent[]>(`${V}/stocks/${encodeURIComponent(symbol)}/timeline`, { params: { day } }).then((r) => r.data),
  events: (p: { day: string; type?: string; service?: string; status?: string; symbol?: string; limit?: number; offset?: number }) =>
    http.logs.get<{ total: number; items: LogEvent[] }>(`${V}/events`, { params: clean(p) }).then((r) => r.data),
  analysis: (eventUid: string) => http.logs.get<Record<string, unknown>>(`${V}/analysis/${eventUid}`).then((r) => r.data),
}
