import { http } from '../lib/http'
import { clean } from './kite'

export interface Article {
  id: number
  canonical_url: string
  source_name: string
  title: string
  summary: string | null
  author: string | null
  published_at: string
  ingested_at: string
  cluster_id: string | null
  tickers: string[]
  topics: string[]
  sentiment_score: number | null
  trading_metadata: {
    is_first_report?: boolean
    is_breaking?: boolean
    event_type?: string | null
    urgency_score?: number
    impact_horizon?: string
    [k: string]: unknown
  }
}
export interface ArticlePage { items: Article[]; next_cursor: string | null }

export interface Cluster {
  id: string
  canonical_topic: string
  sector_tags: string[]
  first_seen_at: string
  last_updated_at: string
  article_count: number
  source_names: string[]
  tickers: string[]
  sentiment: { avg: number | null; min: number | null; max: number | null }
  articles: Article[]
}

export interface IngestionRunInfo {
  status: string
  started_at: string
  finished_at: string | null
  stats: Record<string, unknown> | null
  error: string | null
}
export interface NewsHealth {
  status: string
  checks: {
    postgres?: string
    pgvector?: string
    redis?: string
    scheduler_running?: boolean
    scheduler?: string
    last_run?: IngestionRunInfo | null
    last_stock_news_run?: IngestionRunInfo | null
  }
}
export interface Coverage {
  symbols_tracked: number
  symbols_polled: number
  backfill_completed: number
  backfill_articles: number
  symbols: { symbol: string; last_polled_at: string | null; history_from: string | null; backfill_done: boolean; backfill_articles: number }[]
}

export type NewsJob = 'live' | 'stock_news'

export interface UniverseMember { symbol: string; name: string }

export const newsApi = {
  /** Members of NIFTY 50 or NIFTY 500 (the lists the bot's per-stock news job follows). */
  universe: (index: 'nifty50' | 'nifty500') =>
    http.news.get<{ index: string; count: number; symbols: UniverseMember[] }>(`/stocks/universe`, { params: { index } }).then((r) => r.data),
  // /health answers 503 when unhealthy but still carries the checks.
  health: () =>
    http.news.get<NewsHealth>(`/health`, { validateStatus: (s) => s === 200 || s === 503 }).then((r) => r.data),
  articles: (p: {
    ticker?: string
    topic?: string
    source?: string
    since?: string
    since_field?: 'published_at' | 'ingested_at'
    first_report_only?: boolean
    limit?: number
    cursor?: string
  }) => http.news.get<ArticlePage>(`/articles/latest`, { params: clean(p) }).then((r) => r.data),
  trending: (p: { window_hours?: number; min_articles?: number; limit?: number; ticker?: string }) =>
    http.news.get<Cluster[]>(`/clusters/trending`, { params: clean({ articles_per_cluster: 5, ...p }) }).then((r) => r.data),
  coverage: (symbol?: string) => http.news.get<Coverage>(`/stocks/coverage`, { params: clean({ symbol, limit: 200 }) }).then((r) => r.data),
  trigger: (job: NewsJob) => http.news.post<{ status: string; job: string }>(`/ingest/run`, null, { params: { job } }).then((r) => r.data),
}

/** Page through /articles/latest until `max` items or the end. */
export async function fetchArticles(p: Parameters<typeof newsApi.articles>[0], max = 1500): Promise<Article[]> {
  const out: Article[] = []
  let cursor: string | undefined
  do {
    const page = await newsApi.articles({ ...p, limit: 500, cursor })
    out.push(...page.items)
    cursor = page.next_cursor ?? undefined
  } while (cursor && out.length < max)
  return out
}
