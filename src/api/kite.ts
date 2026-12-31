import { http } from '../lib/http'

const V = '/api/v1'

export type Interval = 'minute' | '3minute' | '5minute' | '10minute' | '15minute' | '30minute' | '60minute' | 'day'
export const INTERVALS: Interval[] = ['minute', '3minute', '5minute', '10minute', '15minute', '30minute', '60minute', 'day']

export interface Profile {
  user_id: string
  user_name?: string
  user_shortname?: string
  email?: string
  broker?: string
  exchanges?: string[]
  products?: string[]
  [k: string]: unknown
}

export interface SegmentMargin {
  enabled?: boolean
  net?: number
  available?: { cash?: number; live_balance?: number; opening_balance?: number; intraday_payin?: number; collateral?: number; adhoc_margin?: number }
  utilised?: Record<string, number>
}
export interface Margins { equity?: SegmentMargin; commodity?: SegmentMargin }

export interface KitePosition {
  tradingsymbol: string
  exchange: string
  product: string
  quantity: number
  average_price: number
  last_price: number
  pnl: number
  m2m?: number
  unrealised?: number
  realised?: number
  buy_quantity?: number
  sell_quantity?: number
  instrument_token?: number
  close_price?: number
}
export type KiteHolding = KitePosition & { day_change?: number; day_change_percentage?: number; t1_quantity?: number }

export interface KiteOrder {
  order_id: string
  status: string
  status_message?: string | null
  tradingsymbol: string
  exchange: string
  transaction_type: string
  product: string
  order_type: string
  variety: string
  quantity: number
  filled_quantity: number
  pending_quantity: number
  price: number
  trigger_price: number
  average_price: number
  order_timestamp?: string
  tag?: string | null
  parent_order_id?: string | null
}

export interface PlaceOrderRequest {
  exchange: string
  tradingsymbol: string
  transaction_type: 'BUY' | 'SELL'
  quantity: number
  product: 'MIS' | 'CNC' | 'NRML'
  order_type: 'MARKET' | 'LIMIT' | 'SL' | 'SL-M'
  variety?: 'regular' | 'amo' | 'co' | 'iceberg'
  price?: number
  trigger_price?: number
  validity?: 'DAY' | 'IOC' | 'TTL'
  tag?: string
}

export interface OrderCharges {
  quantity: number
  brokerage: number
  transaction_tax: number
  transaction_tax_type?: string | null
  exchange_turnover_charge: number
  sebi_turnover_charge: number
  stamp_duty: number
  gst: number
  total: number
  calculated_at: string
}
export interface OrderPnl {
  filled_quantity: number
  closed_quantity: number
  opened_quantity: number
  unmatched_quantity: number
  avg_entry_price: number | null
  exit_price: number | null
  gross_pnl: number
  charges: number
  net_pnl: number
  position_after: number
  charges_complete: boolean
  computed_at: string
}
export interface LedgerOrder {
  id: number
  order_id: string | null
  parent_order_id?: string | null
  client_tag: string | null
  source: string
  variety: string | null
  exchange: string | null
  tradingsymbol: string | null
  transaction_type: string | null
  product: string | null
  order_type: string | null
  quantity: number | null
  price: number | null
  trigger_price: number | null
  status: string
  status_message: string | null
  filled_quantity: number
  pending_quantity: number
  cancelled_quantity: number
  average_price: number | null
  order_timestamp: string | null
  exchange_timestamp: string | null
  error: string | null
  created_at: string
  updated_at: string
  charges: OrderCharges | null
  pnl: OrderPnl | null
}
/** A ledger order plus what its still-held part is worth now. */
export interface BookOrder extends LedgerOrder {
  open_quantity: number
  last_price: number | null
  unrealised_pnl: number | null
  exit_missing: boolean
}
export interface OrderBook {
  from_date: string
  to_date: string
  truncated: boolean
  price_error: string | null
  tracking: { enabled: boolean; last_sync_at: string | null; error: string | null }
  summary: {
    orders: number
    completed: number
    failed: number
    winners: number
    losers: number
    gross_pnl: number
    charges_on_closed: number
    net_pnl: number
    unrealised_pnl: number | null
    charges_paid: number
  }
  orders: BookOrder[]
}
export interface OrderEvent {
  id: number
  event_source: string
  status: string
  status_message: string | null
  filled_quantity: number | null
  average_price: number | null
  event_time: string | null
  created_at: string
}
export interface Trade {
  trade_id: string
  order_id: string | null
  quantity: number
  price: number
  fill_timestamp: string | null
  exchange_timestamp: string | null
}
export interface LedgerOrderDetail extends LedgerOrder {
  request_payload: Record<string, unknown> | null
  kite_data: Record<string, unknown> | null
  events: OrderEvent[]
  trades: Trade[]
}
export interface PnlLine {
  id: number
  order_id: string | null
  tradingsymbol: string | null
  exchange: string | null
  product: string | null
  transaction_type: string | null
  closed_at: string | null
  closed_quantity: number
  unmatched_quantity: number
  avg_entry_price: number | null
  exit_price: number | null
  gross_pnl: number
  charges: number
  net_pnl: number
  charges_complete: boolean
}
export interface PnlReport {
  from_date: string
  to_date: string
  trades_closed: number
  winners: number
  losers: number
  gross_pnl: number
  charges_on_closed: number
  net_pnl: number
  all_charges_paid: number
  lines: PnlLine[]
}
export interface SyncSummary {
  orders_seen: number
  orders_created: number
  orders_updated: number
  trades_saved: number
  charges_calculated: number
  positions_repriced: number
  warnings: string[]
}

export interface Candle { timestamp: string; open: number; high: number; low: number; close: number; volume: number }
export interface PatternSignal {
  name: string
  category: string
  direction: 'bullish' | 'bearish' | 'neutral' | string
  index: number | null
  confidence: number
  details: Record<string, unknown>
}
export interface Indicators {
  rsi?: number | null
  atr?: number | null
  vwap?: number | null
  obv?: number | null
  macd?: { macd: number | null; signal: number | null; histogram: number | null }
  stochastic?: { k: number | null; d: number | null }
  bollinger_bands?: { upper: number | null; middle: number | null; lower: number | null }
  [k: string]: unknown
}
export interface ScanResponse {
  instrument_token: number
  tradingsymbol: string | null
  exchange: string | null
  interval: string
  candle_count: number
  indicators: Indicators
  candlestick_patterns: PatternSignal[]
  chart_patterns: PatternSignal[]
  harmonic_patterns: PatternSignal[]
  candles: Candle[]
}

export interface LtpQuote { instrument_token: number; last_price: number }
export interface Instrument {
  instrument_token: number
  tradingsymbol: string
  name?: string | null
  exchange: string
  instrument_type?: string | null
  tick_size?: number | null
  lot_size?: number | null
  last_price?: number | null
}

export const kiteApi = {
  loginUrl: () => http.kite.get<{ login_url: string }>(`${V}/auth/login-url`).then((r) => r.data),
  createSession: (request_token: string) =>
    http.kite.post<{ user_id: string; user_name?: string; login_time?: string }>(`${V}/auth/session`, { request_token }).then((r) => r.data),
  logout: () => http.kite.delete<{ success: boolean }>(`${V}/auth/session`).then((r) => r.data),

  profile: () => http.kite.get<Profile>(`${V}/user/profile`).then((r) => r.data),
  margins: () => http.kite.get<Margins>(`${V}/user/margins`).then((r) => r.data),

  positions: () => http.kite.get<KitePosition[]>(`${V}/portfolio/positions`).then((r) => r.data),
  holdings: () => http.kite.get<KiteHolding[]>(`${V}/portfolio/holdings`).then((r) => r.data),

  orders: () => http.kite.get<KiteOrder[]>(`${V}/orders`).then((r) => r.data),
  placeOrder: (o: PlaceOrderRequest) => http.kite.post<{ order_id: string }>(`${V}/orders/place`, o).then((r) => r.data),
  cancelOrder: (variety: string, orderId: string) =>
    http.kite.delete<{ order_id: string }>(`${V}/orders/${variety}/${orderId}`).then((r) => r.data),

  /** Search-as-you-type over the instrument master: exact symbol first, then prefixes, then names. */
  searchInstruments: (q: string, p: { exchange?: string; instrument_type?: string; limit?: number } = {}, signal?: AbortSignal) =>
    http.kite.get<Instrument[]>(`${V}/instruments`, { params: clean({ q, limit: 8, ...p }), signal }).then((r) => r.data),
  ltp: (instruments: string[]) =>
    http.kite.get<Record<string, LtpQuote>>(`${V}/market/ltp`, { params: { i: instruments }, paramsSerializer: { indexes: null } }).then((r) => r.data),
  orderMargins: (orders: object[]) => http.kite.post<Array<{ total: number; [k: string]: unknown }>>(`${V}/margins/orders`, orders).then((r) => r.data),
  orderCharges: (orders: object[]) =>
    http.kite.post<Array<{ charges?: { total?: number; [k: string]: unknown }; [k: string]: unknown }>>(`${V}/margins/charges`, orders).then((r) => r.data),

  ledgerSync: () => http.kite.post<SyncSummary>(`${V}/ledger/sync`).then((r) => r.data),
  orderBook: (p: { from_date: string; to_date: string; symbol?: string; status?: string }) =>
    http.kite.get<OrderBook>(`${V}/ledger/book`, { params: clean(p) }).then((r) => r.data),
  ledgerOrder: (id: number) => http.kite.get<LedgerOrderDetail>(`${V}/ledger/orders/${id}`).then((r) => r.data),
  pnl: (p: { from_date: string; to_date: string; symbol?: string }) =>
    http.kite.get<PnlReport>(`${V}/ledger/pnl`, { params: clean(p) }).then((r) => r.data),

  scan: (p: { symbol: string; interval: Interval; from_date: string; to_date: string; exchange?: string; include_candles?: boolean }) =>
    http.kite.get<ScanResponse>(`${V}/analysis/scan-by-symbol`, { params: clean(p), timeout: 120_000 }).then((r) => r.data),

  health: () => http.kite.get<{ status: string; app: string }>(`/health`).then((r) => r.data),
}

export function clean<T extends object>(p: T): Partial<T> {
  return Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined && v !== null && v !== '')) as Partial<T>
}
