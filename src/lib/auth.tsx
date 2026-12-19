/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ApiError, onApiError, probe, setServiceKeys, type ServiceName, SERVICE_LABEL } from './http'

/**
 * Login = the X-API-Key of the backend services: SERVICE_API_KEY in the shared ../.env.
 * Separate keys still work if a service is deployed with its own.
 * Keys live in sessionStorage (this tab only) or, with "remember me", localStorage.
 */
export type ServiceKeys = Record<ServiceName, string>

export type KeyCheck =
  | { state: 'ok'; note?: string }
  | { state: 'bad'; note: string }
  | { state: 'unreachable'; note: string }
  | { state: 'unverified'; note: string }

export interface LoginResult { ok: boolean; checks: Record<ServiceName, KeyCheck> }

interface AuthCtx {
  keys: ServiceKeys | null
  isAuthenticated: boolean
  login: (keys: ServiceKeys, remember: boolean) => Promise<LoginResult>
  logout: (reason?: string) => void
  logoutReason: string | null
}

const STORE = 'ui.keys'
const Ctx = createContext<AuthCtx | null>(null)

function load(): ServiceKeys | null {
  const raw = sessionStorage.getItem(STORE) ?? localStorage.getItem(STORE)
  if (!raw) return null
  try {
    const k = JSON.parse(raw) as ServiceKeys
    return k && typeof k === 'object' ? k : null
  } catch {
    return null
  }
}

async function check(service: ServiceName, key: string): Promise<KeyCheck> {
  try {
    if (service === 'kite') {
      await probe('kite', '/api/v1/user/profile', key)
      return { state: 'ok', note: 'Key accepted, Kite session active.' }
    }
    if (service === 'ai') {
      await probe('ai', '/api/v1/settings/trading', key)
      return { state: 'ok', note: 'Key accepted.' }
    }
    // news-signals has no read-only route behind the admin key; check it is up.
    await probe('news', '/articles/latest?limit=1', key)
    return { state: 'unverified', note: 'Service is up. The admin key is checked when you trigger a collection.' }
  } catch (e) {
    const err = e as ApiError
    switch (err.kind) {
      case 'kite-session':
        return { state: 'ok', note: 'Key accepted. Kite is not logged in yet: connect it after signing in.' }
      case 'bad-key':
        return { state: 'bad', note: `${SERVICE_LABEL[service]} refused this key.` }
      case 'not-configured':
        return { state: 'bad', note: err.message }
      case 'unreachable':
        return { state: 'unreachable', note: err.message }
      default:
        // Any other answer means the key itself passed the auth dependency.
        return { state: 'ok', note: `Key accepted (${err.message})` }
    }
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [keys, setKeys] = useState<ServiceKeys | null>(() => {
    const k = load()
    if (k) setServiceKeys(k)
    return k
  })
  const [logoutReason, setLogoutReason] = useState<string | null>(null)

  const logout = useCallback((reason?: string) => {
    sessionStorage.removeItem(STORE)
    localStorage.removeItem(STORE)
    setServiceKeys({})
    setKeys(null)
    setLogoutReason(reason ?? null)
  }, [])

  const login = useCallback(async (k: ServiceKeys, remember: boolean): Promise<LoginResult> => {
    const services: ServiceName[] = ['kite', 'ai', 'news']
    const results = await Promise.all(services.map((s) => check(s, k[s])))
    const checks = Object.fromEntries(services.map((s, i) => [s, results[i]])) as Record<ServiceName, KeyCheck>
    const anyBad = results.some((r) => r.state === 'bad')
    const anyVerified = checks.kite.state === 'ok' || checks.ai.state === 'ok'
    const ok = !anyBad && anyVerified
    if (ok) {
      const raw = JSON.stringify(k)
      sessionStorage.removeItem(STORE)
      localStorage.removeItem(STORE)
      ;(remember ? localStorage : sessionStorage).setItem(STORE, raw)
      setServiceKeys(k)
      setKeys(k)
      setLogoutReason(null)
    }
    return { ok, checks }
  }, [])

  // A Kite/AI key refused later (rotated on the server) ends the session. The news admin key
  // is only used to trigger collections, so a refusal there is shown where it happens instead.
  useEffect(
    () =>
      onApiError((e) => {
        if (e.kind === 'bad-key' && e.service !== 'news' && e.service !== 'logs') {
          logout(`${SERVICE_LABEL[e.service]} refused the stored key. Sign in again.`)
        }
      }),
    [logout],
  )

  const value = useMemo(() => ({ keys, isAuthenticated: !!keys, login, logout, logoutReason }), [keys, login, logout, logoutReason])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useAuth outside AuthProvider')
  return c
}
