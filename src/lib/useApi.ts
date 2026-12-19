import { useCallback, useEffect, useRef, useState } from 'react'

export interface ApiState<T> {
  data: T | undefined
  error: unknown
  loading: boolean
  reload: () => void
  setData: (d: T) => void
}

/**
 * Load data and keep it fresh. `key` lists what the request depends on; a change reloads.
 * Stale responses (from an older key) are dropped.
 */
export function useApi<T>(fn: () => Promise<T>, key: unknown[], opts: { interval?: number; enabled?: boolean } = {}): ApiState<T> {
  const { interval, enabled = true } = opts
  const [data, setData] = useState<T>()
  const [error, setError] = useState<unknown>(null)
  const [loading, setLoading] = useState(enabled)
  const seq = useRef(0)
  const fnRef = useRef(fn)
  useEffect(() => {
    fnRef.current = fn
  })
  const keyStr = JSON.stringify(key)

  const run = useCallback(
    (quiet: boolean) => {
      const id = ++seq.current
      if (!quiet) setLoading(true)
      fnRef
        .current()
        .then((d) => {
          if (id !== seq.current) return
          setData(d)
          setError(null)
        })
        .catch((e) => {
          if (id === seq.current) setError(e)
        })
        .finally(() => {
          if (id === seq.current) setLoading(false)
        })
    },
    [],
  )

  useEffect(() => {
    if (!enabled) return
    // Fetching on mount / key change is the point of this hook.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    run(false)
    if (!interval) return
    const t = setInterval(() => run(true), interval)
    return () => clearInterval(t)
  }, [keyStr, enabled, interval, run])

  const reload = useCallback(() => run(false), [run])
  return { data, error, loading, reload, setData }
}

/** Run `fn` over items with at most `limit` in flight. Failures become undefined. */
export async function pool<I, O>(items: I[], limit: number, fn: (i: I) => Promise<O>): Promise<(O | undefined)[]> {
  const out: (O | undefined)[] = new Array(items.length)
  let next = 0
  async function worker() {
    while (next < items.length) {
      const i = next++
      try {
        out[i] = await fn(items[i])
      } catch {
        out[i] = undefined
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return out
}
