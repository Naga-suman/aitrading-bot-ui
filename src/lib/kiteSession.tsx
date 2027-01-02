/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { kiteApi, type Profile } from '../api/kite'
import { ApiError, onApiError } from './http'
import { useAuth } from './auth'

/**
 * Kite Connect session held by kite-connect-analysis (in its memory).
 * It ends when that service restarts or when Kite expires the token (daily, early morning),
 * so the status is re-checked periodically and on every "no session" error.
 *
 * Flow: connect() -> GET /auth/login-url -> browser goes to Kite -> Kite redirects to
 * <this UI>/kite/callback?request_token=... -> completeLogin() -> POST /auth/session.
 */
export type KiteStatus = 'checking' | 'connected' | 'disconnected' | 'unreachable'

interface KiteCtx {
  status: KiteStatus
  profile: Profile | null
  error: string | null
  refresh: () => Promise<void>
  connect: (returnTo?: string) => Promise<void>
  completeLogin: (requestToken: string) => Promise<void>
  disconnect: () => Promise<void>
}

const RETURN_KEY = 'ui.kite.returnTo'
const Ctx = createContext<KiteCtx | null>(null)

export function KiteSessionProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth()
  const [status, setStatus] = useState<KiteStatus>('checking')
  const [profile, setProfile] = useState<Profile | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      const p = await kiteApi.profile()
      setProfile(p)
      setStatus('connected')
      setError(null)
    } catch (e) {
      const err = e as ApiError
      setProfile(null)
      // Only a missing session means "logged out"; any other failure leaves that unknown.
      setStatus(err.kind === 'kite-session' ? 'disconnected' : 'unreachable')
      setError(err.message)
    }
  }, [])

  useEffect(() => {
    if (!isAuthenticated) return
    void refresh()
    const t = setInterval(refresh, 5 * 60_000)
    // A tab left open overnight shows the truth as soon as it is looked at again.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [isAuthenticated, refresh])

  useEffect(
    () =>
      onApiError((e) => {
        if (e.kind === 'kite-session') {
          setStatus('disconnected')
          setProfile(null)
          setError(e.message)
        }
      }),
    [],
  )

  const connect = useCallback(async (returnTo?: string) => {
    sessionStorage.setItem(RETURN_KEY, returnTo ?? window.location.pathname + window.location.search)
    const { login_url } = await kiteApi.loginUrl()
    window.location.assign(login_url)
  }, [])

  const completeLogin = useCallback(
    async (requestToken: string) => {
      await kiteApi.createSession(requestToken)
      await refresh()
    },
    [refresh],
  )

  const disconnect = useCallback(async () => {
    try {
      await kiteApi.logout()
    } finally {
      setStatus('disconnected')
      setProfile(null)
    }
  }, [])

  const value = useMemo(
    () => ({ status, profile, error, refresh, connect, completeLogin, disconnect }),
    [status, profile, error, refresh, connect, completeLogin, disconnect],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function takeKiteReturnPath(): string {
  const p = sessionStorage.getItem(RETURN_KEY)
  sessionStorage.removeItem(RETURN_KEY)
  return p && p.startsWith('/') && !p.startsWith('/kite/callback') ? p : '/'
}

export function useKiteSession() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useKiteSession outside KiteSessionProvider')
  return c
}
