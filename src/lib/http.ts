import axios, { AxiosError, type AxiosInstance } from 'axios'

export type ServiceName = 'kite' | 'ai' | 'news'

/** logging-service shares the AI service's key, so it is not asked for at login. */
export type ApiName = ServiceName | 'logs'

export const SERVICE_LABEL: Record<ApiName, string> = {
  kite: 'Kite Connect',
  ai: 'AI decisions',
  news: 'News signals',
  logs: 'Logging service',
}

/** Why a request failed, in the terms the UI needs to react to. */
export type ErrorKind =
  | 'bad-key' //          the X-API-Key was refused: log out
  | 'kite-session' //     key fine, but Kite has no live session: ask to connect Kite
  | 'not-configured' //   the service has no key configured (fails closed)
  | 'unreachable' //      the service is down / proxy could not connect
  | 'http' //             any other error response

export class ApiError extends Error {
  service: ApiName
  kind: ErrorKind
  status?: number
  constructor(service: ApiName, kind: ErrorKind, message: string, status?: number) {
    super(message)
    this.service = service
    this.kind = kind
    this.status = status
  }
}

type Keys = Partial<Record<ServiceName, string>>
let currentKeys: Keys = {}
type Listener = (e: ApiError) => void
const listeners = new Set<Listener>()

export function setServiceKeys(keys: Keys) {
  currentKeys = keys
}

/** Subscribe to every failed request (auth uses it to log out, Kite session to show the banner). */
export function onApiError(fn: Listener): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function detailText(data: unknown): string | undefined {
  if (!data || typeof data !== 'object') return typeof data === 'string' && data.length < 300 ? data : undefined
  const d = (data as Record<string, unknown>).detail
  if (typeof d === 'string') return d
  if (Array.isArray(d)) {
    return d
      .map((x) => (x && typeof x === 'object' ? `${(x as { loc?: unknown[] }).loc?.slice(1).join('.')}: ${(x as { msg?: string }).msg}` : String(x)))
      .join('; ')
  }
  return undefined
}

export function classify(service: ApiName, err: unknown): ApiError {
  if (err instanceof ApiError) return err
  const ax = err as AxiosError
  const res = ax.response
  if (!res) return new ApiError(service, 'unreachable', `${SERVICE_LABEL[service]} is unreachable (${ax.message}).`)
  const data = res.data as Record<string, unknown> | string | undefined
  const msg = detailText(data) ?? `${SERVICE_LABEL[service]} answered ${res.status}.`
  // The dev proxy answers 500/502/504 with an empty or text body when it cannot connect.
  if ([502, 504].includes(res.status) || (res.status === 500 && (!data || typeof data === 'string'))) {
    return new ApiError(service, 'unreachable', `${SERVICE_LABEL[service]} is unreachable (is it running?).`, res.status)
  }
  if (res.status === 401) {
    // kite-connect-analysis: domain errors carry {"error": "AuthenticationError"} -> Kite session missing.
    if (service === 'kite' && typeof data === 'object' && data?.error === 'AuthenticationError') {
      return new ApiError(service, 'kite-session', msg, 401)
    }
    return new ApiError(service, 'bad-key', msg, 401)
  }
  if (res.status === 503 && /not configured/i.test(msg)) return new ApiError(service, 'not-configured', msg, 503)
  return new ApiError(service, 'http', msg, res.status)
}

function client(service: ApiName, base: string): AxiosInstance {
  const c = axios.create({ baseURL: base, timeout: 60_000 })
  c.interceptors.request.use((config) => {
    const key = currentKeys[service === 'logs' ? 'ai' : service]
    if (key) config.headers.set('X-API-Key', key)
    return config
  })
  c.interceptors.response.use(
    (r) => r,
    (err) => {
      const e = classify(service, err)
      listeners.forEach((l) => l(e))
      return Promise.reject(e)
    },
  )
  return c
}

export const http = {
  kite: client('kite', '/svc/kite'),
  ai: client('ai', '/svc/ai'),
  news: client('news', '/svc/news'),
  logs: client('logs', '/svc/logs'),
}

/** Run a probe without notifying listeners (used while validating keys at login). */
export async function probe<T>(service: ServiceName, path: string, key: string): Promise<T> {
  try {
    const base = { kite: '/svc/kite', ai: '/svc/ai', news: '/svc/news' }[service]
    const r = await axios.get<T>(base + path, { headers: key ? { 'X-API-Key': key } : {}, timeout: 20_000 })
    return r.data
  } catch (err) {
    throw classify(service, err)
  }
}

export function errorText(e: unknown): string {
  if (e instanceof ApiError) return e.message
  if (e instanceof Error) return e.message
  return String(e)
}
