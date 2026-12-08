# frontend — Trading Dashboard (React)

A React single-page app with login, dashboard, orders and positions screens.

> **Status: not connected, and does not build yet.** This UI was built for a
> Spring Boot backend that has been removed. It calls endpoints such as
> `/api/auth/login` and `/api/trading/orders` on `http://localhost:8080`, which
> no service provides today. `npm run build` currently fails with 10 TypeScript
> errors in `src/hooks/useAuth.tsx` and `src/services/websocket.ts`, all in the
> old login/WebSocket code that will be replaced when it is rewired to
> `tradingBot` (see [Next steps](#next-steps)). Vite's dev server does not
> type-check, so `npm run dev` may still start, but screens that need the
> backend will fail.

---

## Libraries and versions

From `package.json` (`^` means "this version or a newer compatible one").

| Library | Version | Used for |
|---|---|---|
| react, react-dom | ^19.2.0 | UI library |
| react-router-dom | ^6.30.2 | Page routing (`/login`, `/dashboard`, `/orders`, `/positions`) |
| axios | ^1.13.2 | HTTP calls to the backend (`src/services/api.ts`) |
| react-hook-form | ^7.68.0 | Form state (order form, login) |
| yup, @hookform/resolvers | ^1.7.1, ^5.2.2 | Form validation rules |
| tailwindcss, @tailwindcss/forms | ^4.1.17, ^0.5.10 | Styling |
| @headlessui/react | ^2.2.9 | Accessible UI components (menus, dialogs) |
| @heroicons/react, lucide-react | ^2.2.0, ^0.556.0 | Icons |
| recharts | ^3.5.1 | Charts |
| @stomp/stompjs, sockjs-client | ^7.2.1, ^1.6.1 | WebSocket client for the old Spring backend (not used by `tradingBot`) |

Dev tools: **vite** ^7.2.4 (dev server and build), **typescript** ~5.9.3,
**eslint** ^9.39.1, **postcss** ^8.5.6, **autoprefixer** ^10.4.22.

Requires **Node.js 20+**.

---

## Run it

```bash
cd frontend
```

```bash
npm install
```

```bash
npm run dev
```

Open the URL Vite prints (normally http://localhost:5173).

Other scripts: `npm run build` (production build into `dist/`),
`npm run preview` (serve the build), `npm run lint`.

The backend URL comes from `VITE_API_BASE_URL` (default `http://localhost:8080/api`).

---

## File-by-file guide

| File | What it contains |
|---|---|
| `index.html` | HTML page Vite serves; loads `src/main.tsx`. |
| `src/main.tsx` | Starts React and renders `<App />`. |
| `src/App.tsx` | Routes: `/login`, and protected `/dashboard`, `/orders`, `/positions` (redirects to login when not signed in). |
| `src/services/api.ts` | Axios client. Adds the saved auth token to requests and defines `authApi`, trading and market calls. |
| `src/services/websocket.ts` | `WebSocketService`: connects to `ws://localhost:8080/ws/market-data`, reconnects on drop, and lets components subscribe to price updates for symbols. `webSocketService` is the shared instance. |
| `src/hooks/useAuth.tsx` | Login state: stores the token and user in `localStorage`, exposes login/logout to components. |
| `src/hooks/useTradingData.ts` | `usePositions()`, `useOrders()` (load and refresh via `tradingApi`) and `useMarketData(symbols)` (live prices via `webSocketService`). |
| `src/types/index.ts` | TypeScript types: `Position`, orders, user, market data. |
| `src/components/auth/LoginPage.tsx` | Login form. |
| `src/components/common/Layout.tsx` | Page frame: navigation and header. |
| `src/components/dashboard/Dashboard.tsx` | Overview page. |
| `src/components/dashboard/MarketOverview.tsx` | Market summary widget. |
| `src/components/orders/OrdersPage.tsx`, `OrderCard.tsx`, `OrderForm.tsx` | Order list, one order, and the place-order form. |
| `src/components/positions/PositionsPage.tsx`, `PositionCard.tsx` | Position list and one position. |
| `src/App.css`, `src/index.css`, `src/styles.css` | Styles (Tailwind). |
| `vite.config.ts`, `tsconfig*.json`, `eslint.config.js`, `tailwind.config.js`, `postcss.config.*` | Build, TypeScript, lint and styling configuration. |

---

## Next steps

To connect it to `tradingBot`:

1. Set `VITE_API_BASE_URL=http://localhost:8000/api/v1`.
2. Send `X-API-Key: <API_AUTH_TOKEN>` on every request (in `src/services/api.ts`).
3. Replace the old login (`/auth/login`, `/auth/register`) with the Kite flow:
   `GET /auth/login-url`, then `POST /auth/session` with the `request_token`.
4. Map calls to the real routes: `/orders/place`, `/orders`, `/portfolio/positions`,
   `/market/quote`, and the WebSocket `/ws/ticks` instead of STOMP/SockJS.
