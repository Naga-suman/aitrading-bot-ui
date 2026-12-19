import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { CheckCircle2, Loader2, XCircle } from 'lucide-react'
import { takeKiteReturnPath, useKiteSession } from '../lib/kiteSession'
import { errorText } from '../lib/http'
import { Button } from '../components/ui'

/**
 * Kite redirects here after login: /kite/callback?action=login&status=success&request_token=...
 * (set this URL as the app's Redirect URL in the Kite developer console).
 */
export default function KiteCallbackPage() {
  const [params] = useSearchParams()
  const { completeLogin, connect } = useKiteSession()
  const navigate = useNavigate()
  const [state, setState] = useState<{ phase: 'working' | 'done' | 'error'; msg?: string }>({ phase: 'working' })
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return // request tokens are single-use: never exchange twice (StrictMode)
    started.current = true
    const token = params.get('request_token')
    const status = params.get('status')
    if (status && status !== 'success') {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot result of the redirect
      setState({ phase: 'error', msg: `Kite login was not completed (status: ${status}).` })
      return
    }
    if (!token) {
      setState({ phase: 'error', msg: 'Kite did not send a request_token.' })
      return
    }
    completeLogin(token)
      .then(() => {
        setState({ phase: 'done' })
        setTimeout(() => navigate(takeKiteReturnPath(), { replace: true }), 900)
      })
      .catch((e) => setState({ phase: 'error', msg: errorText(e) }))
  }, [params, completeLogin, navigate])

  return (
    <div className="grid min-h-full place-items-center p-4">
      <div className="w-full max-w-md rounded-xl border border-line bg-surface p-6 text-center">
        {state.phase === 'working' && (
          <>
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-accent" />
            <p className="mt-3 text-sm">Completing Kite login…</p>
          </>
        )}
        {state.phase === 'done' && (
          <>
            <CheckCircle2 className="mx-auto h-8 w-8 text-good" />
            <p className="mt-3 text-sm">Kite connected. Taking you back…</p>
          </>
        )}
        {state.phase === 'error' && (
          <>
            <XCircle className="mx-auto h-8 w-8 text-critical" />
            <p className="mt-3 text-sm">{state.msg}</p>
            <div className="mt-4 flex justify-center gap-2">
              <Button onClick={() => navigate(takeKiteReturnPath(), { replace: true })}>Back</Button>
              <Button variant="primary" onClick={() => connect('/')}>Try again</Button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
