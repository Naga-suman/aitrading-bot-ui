import { useState } from 'react'
import { BarChart3, CheckCircle2, CircleHelp, KeyRound, WifiOff, XCircle } from 'lucide-react'
import { useAuth, type KeyCheck, type LoginResult } from '../lib/auth'
import { SERVICE_LABEL, type ServiceName } from '../lib/http'
import { Button, cx } from '../components/ui'

const ICON: Record<KeyCheck['state'], typeof CheckCircle2> = { ok: CheckCircle2, bad: XCircle, unreachable: WifiOff, unverified: CircleHelp }
const TONE: Record<KeyCheck['state'], string> = { ok: 'text-good', bad: 'text-critical', unreachable: 'text-warning', unverified: 'text-ink-2' }

const HINT: Record<ServiceName, string> = {
  kite: 'SERVICE_API_KEY of kite-connect-analysis',
  ai: 'SERVICE_API_KEY of ai-trade-decision-service',
  news: 'SERVICE_API_KEY of news-signals (needed to trigger collections)',
}

export default function LoginPage() {
  const { login, logoutReason } = useAuth()
  const [shared, setShared] = useState('')
  const [separate, setSeparate] = useState(false)
  const [keys, setKeys] = useState<Record<ServiceName, string>>({ kite: '', ai: '', news: '' })
  const [remember, setRemember] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<LoginResult | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setResult(null)
    const k = separate ? keys : { kite: shared, ai: shared, news: shared }
    const r = await login(k, remember)
    setBusy(false)
    if (!r.ok) setResult(r)
  }

  const canSubmit = separate ? Object.values(keys).some(Boolean) : !!shared

  return (
    <div className="grid min-h-full place-items-center bg-page p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-accent text-accent-ink">
            <BarChart3 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold">Trading Console</h1>
            <p className="text-sm text-ink-2">Sign in with your service access key</p>
          </div>
        </div>

        <form onSubmit={submit} className="space-y-4 rounded-xl border border-line bg-surface p-6">
          {logoutReason && <div className="rounded-lg bg-warning/10 p-3 text-sm text-warning">{logoutReason}</div>}

          {!separate ? (
            <label className="block">
              <span className="label">Access key (same key on all services)</span>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-2" />
                <input type="password" autoFocus autoComplete="current-password" className="input !pl-9" value={shared} onChange={(e) => setShared(e.target.value)} placeholder="X-API-Key" />
              </div>
            </label>
          ) : (
            (['kite', 'ai', 'news'] as ServiceName[]).map((s) => (
              <label key={s} className="block">
                <span className="label">{SERVICE_LABEL[s]} key</span>
                <input type="password" className="input" value={keys[s]} onChange={(e) => setKeys({ ...keys, [s]: e.target.value })} placeholder={HINT[s]} />
              </label>
            ))
          )}

          <div className="flex items-center justify-between text-sm">
            <button type="button" className="text-accent hover:underline" onClick={() => setSeparate(!separate)}>
              {separate ? 'Use one key for all' : 'Use a different key per service'}
            </button>
            <label className="flex items-center gap-2 text-ink-2">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              Remember on this device
            </label>
          </div>

          <Button type="submit" variant="primary" className="w-full" loading={busy} disabled={!canSubmit}>
            Sign in
          </Button>

          {result && (
            <div className="space-y-2 rounded-lg border border-line bg-surface-2 p-3 text-sm">
              <div className="font-medium">Could not sign in</div>
              {(Object.keys(result.checks) as ServiceName[]).map((s) => {
                const c = result.checks[s]
                const I = ICON[c.state]
                return (
                  <div key={s} className="flex items-start gap-2">
                    <I className={cx('mt-0.5 h-4 w-4 shrink-0', TONE[c.state])} />
                    <div>
                      <span className="font-medium">{SERVICE_LABEL[s]}:</span> <span className="text-ink-2">{c.note}</span>
                    </div>
                  </div>
                )
              })}
              <p className="text-xs text-ink-2">At least Kite or the AI service must accept the key, and no service may refuse it.</p>
            </div>
          )}
        </form>
        <p className="mt-4 text-center text-xs text-ink-2">
          Keys are sent only to your own services through this server and kept in this browser {remember ? '(until you sign out)' : '(this tab only)'}.
        </p>
      </div>
    </div>
  )
}
