/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

export type Theme = 'dark' | 'light'

export interface ChartColors {
  surface: string
  ink: string
  ink2: string
  grid: string
  axis: string
  pos: string
  neg: string
  accent: string
  series: string[]
  status: { good: string; warning: string; serious: string; critical: string }
}

function read(): ChartColors {
  const s = getComputedStyle(document.documentElement)
  const v = (n: string) => s.getPropertyValue(n).trim()
  return {
    surface: v('--surface'),
    ink: v('--ink'),
    ink2: v('--ink-2'),
    grid: v('--grid'),
    axis: v('--axis'),
    pos: v('--pos-fill'),
    neg: v('--neg-fill'),
    accent: v('--accent'),
    series: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => v(`--s${i}`)),
    status: { good: v('--good'), warning: v('--warning'), serious: v('--serious'), critical: v('--critical') },
  }
}

const Ctx = createContext<{ theme: Theme; toggle: () => void; colors: ChartColors } | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'))
  const toggle = useCallback(() => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    localStorage.setItem('ui.theme', next)
    setTheme(next)
  }, [theme])
  // The data-theme attribute is set before the state changes, so the tokens read here are current.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const colors = useMemo(() => read(), [theme])
  return <Ctx.Provider value={{ theme, toggle, colors }}>{children}</Ctx.Provider>
}

export function useTheme() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useTheme outside ThemeProvider')
  return c
}
