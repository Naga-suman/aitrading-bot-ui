import { http } from '../lib/http'
import { clean } from './kite'

const V = '/api/v1'

export interface TradingFlags {
  intraday_enabled: boolean
  delivery_enabled: boolean
  trading_enabled: boolean
  dry_run?: boolean
  [k: string]: unknown
}

export interface AiHealth {
  status: 'ok' | 'degraded' | 'unhealthy'
  checks: {
    database?: string
    redis?: string
    stream_pending?: number
    kite_connect_analysis?: string
    ai_voters?: number
    dry_run?: boolean
    trading_flags?: TradingFlags
    warnings?: string[]
  }
}

export interface AlertTicker {
  id: number
  alert_id: number
  symbol: string
  status: string
  status_reason: string | null
  eligible_at: string | null
  deferred: boolean
  retry_count: number
  decision_id: number | null
  position_id: number | null
  created_at: string
  updated_at: string
}
export interface Alert {
  id: number
  article_id: number | null
  cluster_id: string | null
  source: string
  title: string | null
  tickers: string[]
  urgency_score: number | null
  published_at: string | null
  received_at: string
  received_in_market_hours: boolean
  status: string
  order_placed: boolean
  outcome_summary: string | null
  updated_at: string
  ticker_statuses?: AlertTicker[]
  payload?: Record<string, unknown>
}
export interface ProviderResponse {
  id: number
  decision_id: number
  provider: string
  model: string
  latency_ms: number | null
  raw_text: string | null
  parsed: {
    action?: string
    confidence?: number
    news_valid?: boolean
    product?: string | null
    entry_price?: number | null
    stop_loss?: number | null
    target?: number | null
    reasoning?: string
    [k: string]: unknown
  } | null
  error: string | null
  created_at: string
}
export interface Consensus {
  action: string
  reason: string
  valid_votes: number
  total_votes: number
  tally: Record<string, number>
  agreeing?: string[]
  confidence?: number | null
  entry_price?: number | null
  stop_loss?: number | null
  target?: number | null
  product_votes?: Record<string, number>
  reasoning?: string[]
  [k: string]: unknown
}
export interface Decision {
  id: number
  symbol: string
  kind: 'ENTRY' | 'PRE_OPEN' | 'EXIT' | string
  deferred: boolean
  position_id: number | null
  alert_ids: number[]
  prompt_version: string
  market_context: Record<string, unknown> | null
  consensus: Consensus | null
  risk_result: { ok?: boolean; reason?: string; quantity?: number; reward_risk?: number | null; [k: string]: unknown } | null
  final_action: string | null
  created_at: string
  provider_responses: ProviderResponse[]
}
export interface AlertDetail extends Alert {
  tickers_detail?: never
  decisions: Decision[]
}

export interface AiPosition {
  id: number
  symbol: string
  exchange: string
  side: 'BUY' | 'SELL'
  product: 'MIS' | 'CNC' | string
  quantity: number
  is_paper: boolean
  status: string
  entry_decision_id: number | null
  entry_order_id: string | null
  entry_price: number | null
  stop_loss: number
  target: number
  time_horizon_minutes: number | null
  thesis: string | null
  opened_at: string | null
  last_price: number | null
  unrealized_pnl: number | null
  exit_price: number | null
  exit_reason: string | null
  exit_decision_id: number | null
  realized_pnl: number | null
  charges_total: number | null
  net_pnl: number | null
  closed_at: string | null
  note: string | null
  created_at: string
  updated_at: string
}
export interface OrderChargeRow {
  id: number
  position_id: number
  leg: 'ENTRY' | 'EXIT'
  trade_date: string
  is_paper: boolean
  order_id: string | null
  symbol: string
  product: string
  transaction_type: string
  quantity: number
  price: number
  turnover: number
  status: string
  brokerage: number
  stt: number
  exchange_txn_charge: number
  sebi_charge: number
  stamp_duty: number
  gst: number
  dp_charge: number
  total: number
  mode?: 'LIVE' | 'PAPER'
  created_at: string
}
export interface AiPositionDetail extends AiPosition {
  charges: OrderChargeRow[]
}

export interface DailySummary {
  trade_date: string
  mode: 'LIVE' | 'PAPER'
  orders_executed: number
  buy_orders: number
  sell_orders: number
  orders_failed: number
  turnover: number
  brokerage: number
  stt: number
  exchange_txn_charge: number
  sebi_charge: number
  stamp_duty: number
  gst: number
  dp_charge: number
  total_charges: number
  charges_pending: number
  charges_estimated: number
  positions_opened: number
  positions_closed: number
  winners: number
  losers: number
  gross_pnl: number
  net_pnl: number
  [k: string]: unknown
}
export type DailyTotals = Omit<DailySummary, 'trade_date' | 'mode'> & { trading_days: number }
export interface DailyReport {
  from_date: string
  to_date: string
  days: DailySummary[]
  totals: Partial<Record<'LIVE' | 'PAPER', DailyTotals>>
}
export interface DailyDetail {
  trade_date: string
  summary: DailySummary[]
  orders: OrderChargeRow[]
}

export interface Notification {
  id: number
  kind: string
  severity: 'INFO' | 'WARNING' | 'CRITICAL' | string
  title: string
  message: string
  read: boolean
  created_at: string
}
export interface VoterStatus { voter: string; cooling_down_seconds: number; last_problem: string | null }

export const AI_JOBS = ['dispatch', 'exits', 'pre_open', 'backfill', 'charges', 'archive'] as const
export type AiJob = (typeof AI_JOBS)[number]

export const aiApi = {
  health: () => http.ai.get<AiHealth>(`/health`).then((r) => r.data),
  flags: () => http.ai.get<TradingFlags>(`${V}/settings/trading`).then((r) => r.data),
  setFlags: (f: Partial<Pick<TradingFlags, 'intraday_enabled' | 'delivery_enabled' | 'trading_enabled'>>) =>
    http.ai.put<TradingFlags>(`${V}/settings/trading`, f).then((r) => r.data),
  killSwitch: (enabled: boolean) => http.ai.post<TradingFlags>(`${V}/kill-switch`, null, { params: { enabled } }).then((r) => r.data),

  alerts: (p: { status?: string; order_placed?: boolean; symbol?: string; day?: string; limit?: number; offset?: number }) =>
    http.ai.get<{ total: number; items: Alert[] }>(`${V}/alerts`, { params: clean(p) }).then((r) => r.data),
  alert: (id: number) => http.ai.get<Alert & { tickers: AlertTicker[]; decisions: Decision[] }>(`${V}/alerts/${id}`).then((r) => r.data),
  /** Inject a news_signal by hand; it follows the normal path (AI panel, risk rules, DRY_RUN). */
  /** Stocks a market scan (this page or the scheduled one) already sent for today's session or later. */
  scanSent: () => http.ai.get<{ since: string; symbols: string[] }>(`${V}/scan/sent`).then((r) => r.data),
  evaluate: (payload: Record<string, unknown>) => http.ai.post<{ alert_id: number }>(`${V}/evaluate`, payload).then((r) => r.data),
  reprocess: (id: number) =>
    http.ai.post<{ queued: number; skipped: { symbol: string; status: string }[]; evaluate_at: string }>(`${V}/alerts/${id}/reprocess`).then((r) => r.data),

  decision: (id: number) => http.ai.get<Decision>(`${V}/decisions/${id}`).then((r) => r.data),
  positions: (status?: string, limit = 500) =>
    http.ai.get<AiPosition[]>(`${V}/positions`, { params: clean({ status, limit }) }).then((r) => r.data),
  position: (id: number) => http.ai.get<AiPositionDetail>(`${V}/positions/${id}`).then((r) => r.data),
  closePosition: (id: number) => http.ai.post<AiPosition>(`${V}/positions/${id}/close`).then((r) => r.data),

  daily: (p: { from_date: string; to_date: string; mode?: 'LIVE' | 'PAPER' }) =>
    http.ai.get<DailyReport>(`${V}/reports/daily`, { params: clean(p) }).then((r) => r.data),
  dailyDetail: (day: string, mode?: 'LIVE' | 'PAPER') =>
    http.ai.get<DailyDetail>(`${V}/reports/daily/${day}`, { params: clean({ mode }) }).then((r) => r.data),
  rebuildDaily: (from_date: string, to_date: string) =>
    http.ai.post(`${V}/reports/daily/rebuild`, null, { params: { from_date, to_date } }).then((r) => r.data),

  notifications: (unread_only = false) =>
    http.ai.get<Notification[]>(`${V}/notifications`, { params: { unread_only, limit: 100 } }).then((r) => r.data),
  markRead: (id: number) => http.ai.post(`${V}/notifications/${id}/read`).then((r) => r.data),

  voters: (refresh = false) => http.ai.get<VoterStatus[]>(`${V}/ai/voters`, { params: { refresh } }).then((r) => r.data),
  runJob: (name: AiJob) => http.ai.post<{ job: string; result: unknown }>(`${V}/jobs/${name}/run`, null, { timeout: 180_000 }).then((r) => r.data),
}
