import { useEffect, useId, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { kiteApi, type Instrument } from '../api/kite'
import { cx } from './ui'

/**
 * Symbol box with suggestions from the instrument master while you type.
 * Arrow keys move through the list, Enter or a click picks one, Escape closes it.
 * Typing a symbol and submitting without picking still works.
 */
export function SymbolSearch({
  value,
  onChange,
  onPick,
  exchange,
  placeholder = 'INFY',
  autoFocus,
}: {
  value: string
  onChange: (text: string) => void
  onPick: (inst: Instrument) => void
  /** Only suggest instruments on this exchange (NSE, BSE). */
  exchange?: string
  placeholder?: string
  autoFocus?: boolean
}) {
  const [items, setItems] = useState<Instrument[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const typed = useRef(false) // only search after the user types, not when the value is set for them
  const listId = useId()

  useEffect(() => {
    const q = value.trim()
    if (!typed.current || q.length < 1) {
      setItems([])
      return
    }
    const ctrl = new AbortController()
    const timer = setTimeout(async () => {
      setLoading(true)
      try {
        const found = await kiteApi.searchInstruments(q, { exchange, instrument_type: 'EQ' }, ctrl.signal)
        setItems(found)
        setActive(found.length ? 0 : -1)
        setOpen(true)
        setFailed(false)
      } catch {
        if (!ctrl.signal.aborted) {
          setItems([])
          setFailed(true)
        }
      } finally {
        if (!ctrl.signal.aborted) setLoading(false)
      }
    }, 200)
    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [value, exchange])

  const pick = (inst: Instrument) => {
    typed.current = false
    setOpen(false)
    setItems([])
    onPick(inst)
  }

  return (
    <div className="relative">
      <input
        className="input uppercase"
        value={value}
        placeholder={placeholder}
        autoFocus={autoFocus}
        required
        role="combobox"
        aria-expanded={open && items.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => {
          typed.current = true
          onChange(e.target.value.toUpperCase())
        }}
        onFocus={() => items.length && setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (!open || !items.length) return
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setActive((i) => (i + 1) % items.length)
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((i) => (i <= 0 ? items.length - 1 : i - 1))
          } else if (e.key === 'Enter' && active >= 0) {
            e.preventDefault() // pick, don't submit the form
            pick(items[active])
          } else if (e.key === 'Escape') {
            setOpen(false)
          }
        }}
      />
      {loading && <Loader2 className="absolute right-2 top-2.5 h-4 w-4 animate-spin text-ink-2" />}
      {open && (items.length > 0 || failed) && (
        <ul id={listId} role="listbox" className="absolute z-30 mt-1 max-h-72 w-full min-w-64 overflow-auto rounded-lg border border-line bg-surface shadow-lg">
          {failed && <li className="px-3 py-2 text-xs text-ink-2">Search is unavailable (is Kite synced?). Type the symbol.</li>}
          {items.map((inst, i) => (
            <li
              key={inst.instrument_token}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()} // keep focus so the click lands
              onClick={() => pick(inst)}
              onMouseEnter={() => setActive(i)}
              className={cx('flex cursor-pointer items-baseline justify-between gap-3 px-3 py-1.5 text-sm', i === active ? 'bg-surface-3' : '')}
            >
              <span className="min-w-0">
                <b>{inst.tradingsymbol}</b>
                {inst.name && <span className="ml-2 truncate text-xs text-ink-2">{inst.name}</span>}
              </span>
              <span className="shrink-0 text-xs text-ink-2">{inst.exchange}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
