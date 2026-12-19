/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Info, Loader2, X, XCircle } from 'lucide-react'
import { ApiError, errorText } from '../lib/http'
import { PRESETS, presetPeriod, type Period } from '../lib/period'

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ')
}

/* ---------------------------------------------------------------- layout */
export function Card({ title, subtitle, actions, children, className, pad = true }: {
  title?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  pad?: boolean
}) {
  return (
    <section className={cx('rounded-xl border border-line bg-surface', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-2 border-b border-line px-4 py-3">
          <div>
            {title && <h2 className="text-sm font-semibold">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-ink-2">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={pad ? 'p-4' : ''}>{children}</div>
    </section>
  )
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

/** Stat tile: label, hero value, optional sub line. Value colour only via text tokens. */
export function Stat({ label, value, sub, tone, icon }: { label: string; value: ReactNode; sub?: ReactNode; tone?: string; icon?: ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <div className="flex items-center justify-between text-xs text-ink-2">
        <span>{label}</span>
        {icon}
      </div>
      <div className={cx('mt-1.5 text-2xl font-semibold tracking-tight', tone)}>{value}</div>
      {sub && <div className="mt-1 text-xs text-ink-2">{sub}</div>}
    </div>
  )
}

/* ---------------------------------------------------------------- controls */
type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export function Button({ variant = 'secondary', size = 'md', loading, children, className, disabled, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: BtnVariant
  size?: 'sm' | 'md'
  loading?: boolean
}) {
  const v = {
    primary: 'bg-accent text-accent-ink hover:brightness-110 border-transparent',
    secondary: 'bg-surface-2 text-ink hover:bg-surface-3 border-line',
    ghost: 'bg-transparent text-ink-2 hover:text-ink hover:bg-surface-2 border-transparent',
    danger: 'bg-critical text-white hover:brightness-110 border-transparent',
  }[variant]
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-lg border font-medium transition disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-2 text-sm',
        v,
        className,
      )}
    >
      {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {children}
    </button>
  )
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: ReactNode }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="mb-4 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line">
      {tabs.map((t) => (
        <button
          key={t.id}
          onClick={() => onChange(t.id)}
          className={cx(
            '-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm transition',
            value === t.id ? 'border-accent font-medium text-ink' : 'border-transparent text-ink-2 hover:text-ink',
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}

export function Segmented<T extends string>({ options, value, onChange }: { options: { id: T; label: ReactNode }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-lg border border-line bg-surface-2 p-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          onClick={() => onChange(o.id)}
          className={cx('rounded-md px-2.5 py-1 text-xs font-medium transition', value === o.id ? 'bg-surface-3 text-ink shadow-sm' : 'text-ink-2 hover:text-ink')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="label">{label}</span>
      {children}
    </label>
  )
}

export function Toggle({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx('relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition disabled:opacity-50', checked ? 'bg-accent' : 'bg-surface-3')}
    >
      <span className={cx('inline-block h-5 w-5 rounded-full bg-white shadow transition', checked ? 'translate-x-5' : 'translate-x-0.5')} />
    </button>
  )
}

/** Period filter: presets in one row + custom range. */
export function PeriodFilter({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex rounded-lg border border-line bg-surface-2 p-0.5">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            onClick={() => onChange(presetPeriod(p.id))}
            className={cx('rounded-md px-2.5 py-1 text-xs font-medium', value.preset === p.id ? 'bg-surface-3 text-ink' : 'text-ink-2 hover:text-ink')}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-1 text-xs text-ink-2">
        <input
          type="date"
          className="input !w-auto !py-1 text-xs"
          value={value.from}
          max={value.to}
          onChange={(e) => e.target.value && onChange({ preset: 'custom', from: e.target.value, to: value.to })}
        />
        <span>to</span>
        <input
          type="date"
          className="input !w-auto !py-1 text-xs"
          value={value.to}
          min={value.from}
          onChange={(e) => e.target.value && onChange({ preset: 'custom', from: value.from, to: e.target.value })}
        />
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- status */
export type Tone = 'good' | 'warning' | 'serious' | 'critical' | 'neutral' | 'info'
const toneCls: Record<Tone, string> = {
  good: 'bg-good/15 text-good',
  warning: 'bg-warning/15 text-warning',
  serious: 'bg-serious/15 text-serious',
  critical: 'bg-critical/15 text-critical',
  neutral: 'bg-surface-3 text-ink-2',
  info: 'bg-accent/15 text-accent',
}
export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium', toneCls[tone], className)}>{children}</span>
}

/** Status word -> tone; always rendered with its text, never colour alone. */
export function statusTone(s: string | null | undefined): Tone {
  const v = (s ?? '').toUpperCase()
  if (/^(COMPLETE|OK|OPEN|CONNECTED|ORDER_PLACED|SUCCESS|CLOSED|CALCULATED|LIVE)$/.test(v)) return 'good'
  if (/(REJECT|FAIL|ERROR|CANCEL|UNHEALTHY|CRITICAL|UNREACHABLE|INVALID)/.test(v)) return 'critical'
  if (/(PENDING|DEFERRED|DEGRADED|WARNING|EVALUATING|PROCESSING|SUBMIT|EXIT_PENDING|ESTIMATED|RUNNING|TRIGGER)/.test(v)) return 'warning'
  if (/(DRY_RUN|PAPER)/.test(v)) return 'info'
  return 'neutral'
}
export function StatusBadge({ status }: { status: string | null | undefined }) {
  return <Badge tone={statusTone(status)}>{status ?? '—'}</Badge>
}

export function Side({ side }: { side: string | null | undefined }) {
  return <Badge tone={side === 'BUY' ? 'info' : side === 'SELL' ? 'serious' : 'neutral'}>{side ?? '—'}</Badge>
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 py-8 text-sm text-ink-2 justify-center">
      <Loader2 className="h-4 w-4 animate-spin" /> {label}
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="py-8 text-center text-sm text-ink-2">{children}</div>
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  if (!error) return null
  const kite = error instanceof ApiError && error.kind === 'kite-session'
  return (
    <div className="flex items-start gap-2 rounded-lg border border-critical/30 bg-critical/10 p-3 text-sm">
      <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-critical" />
      <div className="flex-1">
        <div className="font-medium">{kite ? 'Kite is not connected' : 'Request failed'}</div>
        <div className="text-ink-2">{errorText(error)}</div>
      </div>
      {onRetry && (
        <Button size="sm" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  )
}

/** Show loading / error / content for one request. */
export function Async<T>({ state, children, empty }: { state: { data: T | undefined; error: unknown; loading: boolean; reload: () => void }; children: (d: T) => ReactNode; empty?: ReactNode }) {
  if (state.error && state.data === undefined) return <ErrorBox error={state.error} onRetry={state.reload} />
  if (state.data === undefined) return <Loading />
  if (empty && Array.isArray(state.data) && state.data.length === 0) return <Empty>{empty}</Empty>
  return (
    <>
      {state.error ? <div className="mb-3"><ErrorBox error={state.error} onRetry={state.reload} /></div> : null}
      {children(state.data)}
    </>
  )
}

/* ---------------------------------------------------------------- table */
export interface Col<R> {
  key: string
  header: ReactNode
  cell: (r: R) => ReactNode
  align?: 'left' | 'right' | 'center'
  sort?: (r: R) => number | string | null | undefined
  className?: string
}
export function Table<R>({ rows, cols, rowKey, onRowClick, empty = 'Nothing to show.', maxHeight, initialSort }: {
  rows: R[]
  cols: Col<R>[]
  rowKey: (r: R) => string | number
  onRowClick?: (r: R) => void
  empty?: ReactNode
  maxHeight?: number
  initialSort?: { key: string; dir: 'asc' | 'desc' }
}) {
  const [sort, setSort] = useState(initialSort)
  const col = sort && cols.find((c) => c.key === sort.key)
  const sorted = col?.sort
    ? [...rows].sort((a, b) => {
        const x = col.sort!(a)
        const y = col.sort!(b)
        if (x == null) return 1
        if (y == null) return -1
        const r = x < y ? -1 : x > y ? 1 : 0
        return sort!.dir === 'asc' ? r : -r
      })
    : rows
  if (!rows.length) return <Empty>{empty}</Empty>
  return (
    <div className="overflow-auto" style={maxHeight ? { maxHeight } : undefined}>
      <table className="w-full text-sm num">
        <thead className="sticky top-0 z-10 bg-surface">
          <tr className="border-b border-line text-xs text-ink-2">
            {cols.map((c) => (
              <th
                key={c.key}
                onClick={() => c.sort && setSort((s) => ({ key: c.key, dir: s?.key === c.key && s.dir === 'desc' ? 'asc' : 'desc' }))}
                className={cx(
                  'whitespace-nowrap px-3 py-2 font-medium',
                  c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left',
                  c.sort && 'cursor-pointer select-none hover:text-ink',
                )}
              >
                {c.header}
                {sort?.key === c.key ? (sort.dir === 'desc' ? ' ↓' : ' ↑') : ''}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr
              key={rowKey(r)}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
              className={cx('border-b border-line last:border-0', onRowClick && 'cursor-pointer hover:bg-surface-2')}
            >
              {cols.map((c) => (
                <td
                  key={c.key}
                  className={cx('whitespace-nowrap px-3 py-2', c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left', c.className)}
                >
                  {c.cell(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/* ---------------------------------------------------------------- overlays */
export function Drawer({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <aside className={cx('relative flex h-full w-full flex-col border-l border-line bg-surface shadow-2xl', wide ? 'max-w-4xl' : 'max-w-2xl')}>
        <header className="flex items-center justify-between border-b border-line px-5 py-3">
          <h3 className="text-base font-semibold">{title}</h3>
          <button onClick={onClose} className="rounded p-1 text-ink-2 hover:bg-surface-2 hover:text-ink" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </aside>
    </div>
  )
}

export function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode }) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative w-full max-w-lg rounded-xl border border-line bg-surface shadow-2xl">
        <header className="border-b border-line px-5 py-3 text-base font-semibold">{title}</header>
        <div className="p-5 text-sm">{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</footer>}
      </div>
    </div>
  )
}

/** Confirm a consequential action. `run` errors stay in the dialog. */
export function Confirm({ open, onClose, title, children, confirmLabel = 'Confirm', danger, run }: {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  confirmLabel?: string
  danger?: boolean
  run: () => Promise<unknown>
}) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<unknown>(null)
  const close = () => {
    if (busy) return
    setErr(null)
    onClose()
  }
  return (
    <Modal
      open={open}
      onClose={close}
      title={title}
      footer={
        <>
          <Button onClick={close} disabled={busy}>Cancel</Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            loading={busy}
            onClick={async () => {
              setBusy(true)
              setErr(null)
              try {
                await run()
                setBusy(false)
                onClose()
              } catch (e) {
                setErr(e)
                setBusy(false)
              }
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
      {err ? <div className="mt-3"><ErrorBox error={err} /></div> : null}
    </Modal>
  )
}

/* ---------------------------------------------------------------- toasts */
type ToastT = { id: number; tone: 'good' | 'critical' | 'info' | 'warning'; text: string }
const ToastCtx = createContext<(tone: ToastT['tone'], text: string) => void>(() => {})
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastT[]>([])
  const push = useCallback((tone: ToastT['tone'], text: string) => {
    const id = Date.now() + Math.random()
    setItems((x) => [...x, { id, tone, text }])
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), tone === 'critical' ? 8000 : 4500)
  }, [])
  const Icon = { good: CheckCircle2, critical: XCircle, info: Info, warning: AlertTriangle }
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-4 right-4 z-[60] flex w-96 max-w-[calc(100vw-2rem)] flex-col gap-2">
        {items.map((t) => {
          const I = Icon[t.tone]
          return (
            <div key={t.id} className="flex items-start gap-2 rounded-lg border border-line bg-surface-2 p-3 text-sm shadow-xl">
              <I className={cx('mt-0.5 h-4 w-4 shrink-0', { good: 'text-good', critical: 'text-critical', info: 'text-accent', warning: 'text-warning' }[t.tone])} />
              <span className="flex-1 break-words">{t.text}</span>
            </div>
          )
        })}
      </div>
    </ToastCtx.Provider>
  )
}
export const useToast = () => useContext(ToastCtx)

/** Small key/value grid for detail panes. */
export function KV({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
      {items.map(([k, v], i) => (
        <div key={i}>
          <dt className="text-xs text-ink-2">{k}</dt>
          <dd className="num mt-0.5 break-words">{v}</dd>
        </div>
      ))}
    </dl>
  )
}
