import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { KiteSessionProvider } from './lib/kiteSession'
import { ThemeProvider } from './lib/theme'
import AppShell from './components/AppShell'
import { Loading, ToastProvider } from './components/ui'
import LoginPage from './pages/LoginPage'
import KiteCallbackPage from './pages/KiteCallbackPage'

const OverviewPage = lazy(() => import('./pages/OverviewPage'))
const TradeDeskPage = lazy(() => import('./pages/TradeDeskPage'))
const IndicatorsPage = lazy(() => import('./pages/IndicatorsPage'))
const NewsPage = lazy(() => import('./pages/NewsPage'))
const AiDecisionsPage = lazy(() => import('./pages/AiDecisionsPage'))
const AiPerformancePage = lazy(() => import('./pages/AiPerformancePage'))
const ActivityPage = lazy(() => import('./pages/ActivityPage'))
const OrdersPage = lazy(() => import('./pages/OrdersPage'))
const KitePage = lazy(() => import('./pages/KitePage'))

const CALLBACK_KEY = 'ui.kite.pendingCallback'

function Protected({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth()
  const loc = useLocation()
  if (!isAuthenticated) {
    // Kite may redirect back before the user has signed in here: keep the token for after login.
    if (loc.pathname === '/kite/callback') sessionStorage.setItem(CALLBACK_KEY, loc.search)
    return <Navigate to="/login" replace />
  }
  return <>{children}</>
}

function LoginRoute() {
  const { isAuthenticated } = useAuth()
  if (isAuthenticated) {
    const pending = sessionStorage.getItem(CALLBACK_KEY)
    if (pending) {
      sessionStorage.removeItem(CALLBACK_KEY)
      return <Navigate to={`/kite/callback${pending}`} replace />
    }
    return <Navigate to="/" replace />
  }
  return <LoginPage />
}

function Page({ children }: { children: ReactNode }) {
  return (
    <Protected>
      <AppShell>
        <Suspense fallback={<Loading />}>{children}</Suspense>
      </AppShell>
    </Protected>
  )
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <KiteSessionProvider>
            <BrowserRouter>
              <Routes>
                <Route path="/login" element={<LoginRoute />} />
                <Route path="/kite/callback" element={<Protected><KiteCallbackPage /></Protected>} />
                <Route path="/" element={<Page><OverviewPage /></Page>} />
                <Route path="/trade" element={<Page><TradeDeskPage /></Page>} />
                <Route path="/indicators" element={<Page><IndicatorsPage /></Page>} />
                <Route path="/news" element={<Page><NewsPage /></Page>} />
                <Route path="/ai" element={<Page><AiDecisionsPage /></Page>} />
                <Route path="/ai/performance" element={<Page><AiPerformancePage /></Page>} />
                <Route path="/activity" element={<Page><ActivityPage /></Page>} />
                <Route path="/orders" element={<Page><OrdersPage /></Page>} />
                <Route path="/kite" element={<Page><KitePage /></Page>} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BrowserRouter>
          </KiteSessionProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  )
}
