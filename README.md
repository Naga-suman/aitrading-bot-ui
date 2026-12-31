# Trading Console (trading-bot-ui)

One web console for the backend services:

| Service | Default URL | Used for |
|---|---|---|
| `kite-connect-analysis` | `http://localhost:8001` | Kite login, funds, positions, holdings, orders, order ledger & P&L, indicator scans |
| `ai-trade-decision-service` | `http://localhost:8090` | Alerts, AI votes, bot positions, daily reports, trading switches, kill switch, jobs |
| `news-signals` | `http://localhost:8080` | Articles, sentiment, trending clusters, coverage, manual collection runs |
| `logging-service` | `http://localhost:8003` | Activity: what happened on each day |

## Pages

- **Overview**: funds, today's P&L, bot positions, then a period filter (Today / 7D / 30D / MTD / 90D / YTD / custom dates) over
  net/gross P&L, charges, win rate, daily and cumulative P&L charts, P&L by symbol, and a trade-by-trade table
  (entry, exit, % change, gross, charges, net) with symbol and profit/loss filters. Switch between the bot's own report
  (live + paper) and the broker ledger. Click a day for its orders, a trade for its charges or its order status changes.
- **Trade desk**: pre-trade checks (Kite session, market hours, price, funds/margin, holdings for delivery sells,
  existing position, daily and 15-minute indicators, 48h news sentiment, bot guardrails, charges). Any failed check
  blocks the order; warnings must be acknowledged. Then raise the order on Kite (confirmation required), or send
  the idea to the AI panel instead.
- **Orders**: every order on the Zerodha account (AI bot, this console, Kite app), recorded automatically, with fills,
  charges, status and one P&L column: realised on the order that closed a position, live while shares are held.
- **Indicators**: run a scan for one stock (price with Bollinger bands and pattern markers, RSI, volume,
  readings, patterns) or a whole watchlist, ranked by bias.
- **News**: trigger a feed collection or per-stock search and watch it finish; sentiment dashboard, articles,
  trending clusters, per-stock coverage.
- **AI decisions**: service health, intraday/delivery switches, kill switch, run jobs, voter status, alerts with
  each model's vote and reasoning (re-evaluate an alert), bot positions (close now), notifications.
- **AI performance**: win rate, expectancy, profit factor, whether confidence predicts results, the alert-to-trade
  funnel and why stocks were skipped, a per-model scoreboard (right calls, errors, latency), exit reasons.
- **Activity**: one day at a time (arrows, date picker or the day buttons), older days included: news collected, new
  articles, Redis events sent and received, stocks, analysis runs, trades. Tabs for stocks, news runs, Redis events and
  every event. Click a stock for its full story: news, analysis response, each AI vote, risk checks, trade.
- **Kite account**: Kite session (connect / disconnect), funds, positions, holdings, and today's orders (cancel).

## Sign in

The console signs in with `SERVICE_API_KEY` from the shared `../.env` (sent as `X-API-Key`), the one key every
service accepts. You can also enter one key per service if they are deployed with different ones. Each key is checked
against its service at sign-in (logging-service gets the same key as the AI service). Keys stay in this browser tab (or on the device with "Remember").

## Kite Connect login

Kite's session lives in kite-connect-analysis and ends every morning (and when that service restarts). The console
shows a **Connect Kite** banner whenever it is missing:

1. The console asks the service for the login URL and sends you to Zerodha.
2. Zerodha redirects back to `http://localhost:5173/kite/callback?request_token=...`.
3. The console posts the token to `POST /api/v1/auth/session`, and the service keeps the access token.

One-time setup: in the [Kite developer console](https://developers.kite.trade/apps) set the app's **Redirect URL**
to `http://localhost:5173/kite/callback` (use your host/port if different).

## Run

Requires Node **20.19+** (Vite 7). With nvm-windows: `nvm use 22.18.0`.

```bash
# service URLs come from the shared ../.env
npm install
npm run dev              # http://localhost:5173
```

The services send no CORS headers, so the browser never calls them directly: the dev server (and `npm run preview`
after `npm run build`) proxies `/svc/kite`, `/svc/ai`, `/svc/news` and `/svc/logs` to the URLs in `../.env`. Behind another web server,
proxy those four prefixes the same way (strip the prefix).

## Code map

```
src/
  api/          kite.ts, ai.ts, news.ts, logs.ts: typed calls to each service
  lib/          http (clients, X-API-Key, error kinds), auth (key login), kiteSession (Kite login flow),
                signals (indicator interpretation), format, period, theme, useApi
  components/   ui kit, charts, AppShell (layout), details (order / position / decision drawers)
  pages/        one file per page
```
