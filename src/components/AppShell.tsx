import { useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import {
  Activity,
  BarChart3,
  Bot,
  BrainCircuit,
  CandlestickChart,
  LayoutDashboard,
  ListTree,
  LogOut,
  Menu,
  Moon,
  Newspaper,
  PlugZap,
  ReceiptText,
  Rocket,
  Sun,
  TriangleAlert,
  Wallet,
} from 'lucide-react'
import { useAuth } from '../lib/auth'
import { useKiteSession } from '../lib/kiteSession'
import { useTheme } from '../lib/theme'
import { Badge, Button, cx } from './ui'
import { marketOpenNow } from '../lib/format'

const NAV = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/trade', label: 'Trade desk', icon: Rocket },
  { to: '/orders', label: 'Orders', icon: ReceiptText },
  { to: '/indicators', label: 'Indicators', icon: CandlestickChart },
  { to: '/news', label: 'News', icon: Newspaper },
  { to: '/ai', label: 'AI decisions', icon: Bot },
  { to: '/ai/performance', label: 'AI performance', icon: BrainCircuit },
  { to: '/activity', label: 'Activity', icon: ListTree },
  { to: '/kite', label: 'Kite account', icon: Wallet },
]

function KiteChip() {
  const { status, profile } = useKiteSession()
  const map = {
    connected: { tone: 'good' as const, text: `Kite · ${profile?.user_id ?? 'connected'}` },
    disconnected: { tone: 'warning' as const, text: 'Kite · not connected' },
    unreachable: { tone: 'critical' as const, text: 'Kite · service down' },
    checking: { tone: 'neutral' as const, text: 'Kite · checking…' },
  }[status]
  return (
    <NavLink to="/kite">
      <Badge tone={map.tone}>
        <PlugZap className="h-3 w-3" /> {map.text}
      </Badge>
    </NavLink>
  )
}

/** Impossible to miss: without a Kite login every stock check fails and the bot places no orders. */
function KiteBanner() {
  const { status, connect, error } = useKiteSession()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  if (status !== 'disconnected' && status !== 'unreachable') return null
  const loggedOut = status === 'disconnected'
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-4 gap-y-3 bg-[#b42324] px-4 py-4 text-white lg:px-6">
      <TriangleAlert className="h-8 w-8 shrink-0" />
      <div className="min-w-60 flex-1">
        <div className="text-lg font-bold leading-snug">
          {loggedOut ? 'Not logged in to Zerodha: the bot cannot trade' : 'Cannot reach Zerodha: the bot may not be able to trade'}
        </div>
        <div className="mt-0.5 text-sm">
          {loggedOut
            ? 'Zerodha ends the login early every morning. Log in again each trading day before 09:00.'
            : `The login could not be checked. ${error ?? ''}`}
        </div>
        {err && <div className="mt-1 text-sm font-semibold">{err}</div>}
      </div>
      {loggedOut && (
        <button
          className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-sm font-bold text-[#b42324] hover:bg-white/90 disabled:opacity-70"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            setErr(null)
            try {
              await connect()
            } catch (e) {
              setErr((e as Error).message)
              setBusy(false)
            }
          }}
        >
          <PlugZap className="h-4 w-4" /> {busy ? 'Opening Zerodha…' : 'Log in to Zerodha'}
        </button>
      )}
    </div>
  )
}

export default function AppShell({ children }: { children: ReactNode }) {
  const { logout } = useAuth()
  const { theme, toggle } = useTheme()
  const [open, setOpen] = useState(false)
  const loc = useLocation()
  const marketOpen = marketOpenNow()

  return (
    <div className="flex h-full">
      {/* sidebar */}
      <aside
        className={cx(
          'fixed inset-y-0 left-0 z-30 flex w-60 flex-col border-r border-line bg-surface transition-transform lg:static lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex items-center gap-2 px-5 py-4">
          <div className="grid h-8 w-8 place-items-center rounded-lg bg-accent text-accent-ink">
            <BarChart3 className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-semibold leading-tight">Trading Console</div>
            <div className="text-[11px] text-ink-2">AI · News · Kite</div>
          </div>
        </div>
        <nav className="flex-1 space-y-0.5 px-3">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end ?? to === '/ai'}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                cx('flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition', isActive ? 'bg-surface-3 font-medium text-ink' : 'text-ink-2 hover:bg-surface-2 hover:text-ink')
              }
            >
              <Icon className="h-4 w-4" />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-line p-3">
          <Button variant="ghost" className="w-full justify-start" onClick={() => logout()}>
            <LogOut className="h-4 w-4" /> Sign out
          </Button>
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-20 bg-black/40 lg:hidden" onClick={() => setOpen(false)} />}

      {/* main */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-line bg-surface px-4 py-2.5 lg:px-6">
          <button className="rounded p-1 text-ink-2 hover:text-ink lg:hidden" onClick={() => setOpen(true)} aria-label="Menu">
            <Menu className="h-5 w-5" />
          </button>
          <div className="flex flex-1 items-center gap-2">
            <Badge tone={marketOpen ? 'good' : 'neutral'}>
              <Activity className="h-3 w-3" /> NSE {marketOpen ? 'open' : 'closed'}
            </Badge>
            <KiteChip />
          </div>
          <button onClick={toggle} className="rounded-lg p-2 text-ink-2 hover:bg-surface-2 hover:text-ink" aria-label="Toggle theme" title="Toggle theme">
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </header>
        <KiteBanner />
        <main key={loc.pathname} className="flex-1 overflow-y-auto px-4 py-6 lg:px-8">
          <div className="mx-auto max-w-[1400px]">{children}</div>
        </main>
      </div>
    </div>
  )
}
