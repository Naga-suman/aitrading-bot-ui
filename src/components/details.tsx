import { useState } from 'react'
import { aiApi, type Decision } from '../api/ai'
import { kiteApi } from '../api/kite'
import { dateTime, money, n, pct, toneOf, tradeChangePct } from '../lib/format'
import { useApi } from '../lib/useApi'
import { Async, Badge, Card, Drawer, KV, Side, StatusBadge, Table } from './ui'

/** Ledger order: request, Kite status changes, fills, charges and FIFO P&L. */
export function LedgerOrderDrawer({ id, onClose }: { id: number | null; onClose: () => void }) {
  const state = useApi(() => kiteApi.ledgerOrder(id!), [id], { enabled: id != null })
  return (
    <Drawer open={id != null} onClose={onClose} title={`Order #${id ?? ''}`} wide>
      <Async state={state}>
        {(o) => {
          const change = tradeChangePct(o.transaction_type === 'SELL' ? 'BUY' : 'SELL', o.pnl?.avg_entry_price, o.pnl?.exit_price)
          return (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-lg font-semibold">{o.tradingsymbol}</span>
                <Side side={o.transaction_type} />
                <StatusBadge status={o.status} />
                <Badge>{o.product}</Badge>
                <Badge>{o.order_type}</Badge>
                <Badge tone={o.source === 'api' ? 'info' : 'neutral'}>{o.source === 'api' ? 'placed via API' : 'external'}</Badge>
              </div>
              {o.status_message && <p className="text-sm text-ink-2">{o.status_message}</p>}
              {o.error && <p className="text-sm text-critical">{o.error}</p>}
              <KV
                items={[
                  ['Kite order id', o.order_id ?? '—'],
                  ['Quantity', `${o.filled_quantity}/${o.quantity ?? '—'} filled`],
                  ['Avg price', n(o.average_price)],
                  ['Limit / trigger', `${n(o.price)} / ${n(o.trigger_price)}`],
                  ['Placed', dateTime(o.order_timestamp ?? o.created_at)],
                  ['Exchange time', dateTime(o.exchange_timestamp)],
                ]}
              />
              {o.pnl && (
                <Card title="Profit & loss (FIFO)">
                  <KV
                    items={[
                      ['Closed qty', o.pnl.closed_quantity],
                      ['Opened qty', o.pnl.opened_quantity],
                      ['Entry → exit', `${n(o.pnl.avg_entry_price)} → ${n(o.pnl.exit_price)}`],
                      ['Change', <span className={toneOf(change)}>{pct(change, { signed: true })}</span>],
                      ['Gross', <span className={toneOf(o.pnl.gross_pnl)}>{money(o.pnl.gross_pnl, { signed: true })}</span>],
                      ['Charges', money(o.pnl.charges)],
                      ['Net', <span className={toneOf(o.pnl.net_pnl)}>{money(o.pnl.net_pnl, { signed: true })}</span>],
                      ['Position after', o.pnl.position_after],
                      ['Charges final', o.pnl.charges_complete ? 'yes' : 'pending'],
                    ]}
                  />
                </Card>
              )}
              {o.charges && (
                <Card title="Charges">
                  <KV
                    items={[
                      ['Brokerage', money(o.charges.brokerage)],
                      [o.charges.transaction_tax_type?.toUpperCase() ?? 'STT', money(o.charges.transaction_tax)],
                      ['Exchange txn', money(o.charges.exchange_turnover_charge)],
                      ['SEBI', money(o.charges.sebi_turnover_charge)],
                      ['Stamp duty', money(o.charges.stamp_duty)],
                      ['GST', money(o.charges.gst)],
                      ['Total', <b>{money(o.charges.total)}</b>],
                    ]}
                  />
                </Card>
              )}
              <Card title="Status changes" subtitle="Every update recorded for this order (API, sync, postback)" pad={false}>
                <ol className="relative space-y-3 p-4 pl-8">
                  <span className="absolute bottom-4 left-[19px] top-4 w-px bg-line" />
                  {o.events.length === 0 && <li className="text-sm text-ink-2">No events recorded.</li>}
                  {o.events.map((e) => (
                    <li key={e.id} className="relative text-sm">
                      <span className="absolute -left-[17px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-accent" />
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={e.status} />
                        <span className="text-xs text-ink-2">{dateTime(e.event_time ?? e.created_at)} · {e.event_source}</span>
                      </div>
                      <div className="mt-0.5 text-ink-2">
                        {e.filled_quantity != null && <>filled {e.filled_quantity} </>}
                        {e.average_price ? <>@ {n(e.average_price)} </> : null}
                        {e.status_message}
                      </div>
                    </li>
                  ))}
                </ol>
              </Card>
              {o.trades.length > 0 && (
                <Card title="Fills" pad={false}>
                  <Table
                    rows={o.trades}
                    rowKey={(t) => t.trade_id}
                    cols={[
                      { key: 'id', header: 'Trade', cell: (t) => t.trade_id },
                      { key: 'q', header: 'Qty', align: 'right', cell: (t) => t.quantity },
                      { key: 'p', header: 'Price', align: 'right', cell: (t) => n(t.price) },
                      { key: 't', header: 'Time', cell: (t) => dateTime(t.exchange_timestamp ?? t.fill_timestamp) },
                    ]}
                  />
                </Card>
              )}
            </div>
          )
        }}
      </Async>
    </Drawer>
  )
}

/** AI-service position with its entry/exit charges and the AI decision that opened it. */
export function AiPositionDrawer({ id, onClose }: { id: number | null; onClose: () => void }) {
  const state = useApi(() => aiApi.position(id!), [id], { enabled: id != null })
  const [decisionId, setDecisionId] = useState<number | null>(null)
  return (
    <Drawer open={id != null} onClose={onClose} title={`Bot position #${id ?? ''}`} wide>
      <Async state={state}>
        {(p) => {
          const exitOrLast = p.exit_price ?? p.last_price
          const change = tradeChangePct(p.side, p.entry_price, exitOrLast)
          return (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-lg font-semibold">{p.symbol}</span>
                <Side side={p.side} />
                <StatusBadge status={p.status} />
                <Badge>{p.product === 'MIS' ? 'Intraday' : 'Delivery'}</Badge>
                <Badge tone={p.is_paper ? 'info' : 'good'}>{p.is_paper ? 'PAPER' : 'LIVE'}</Badge>
              </div>
              <KV
                items={[
                  ['Quantity', p.quantity],
                  ['Entry', n(p.entry_price)],
                  [p.exit_price != null ? 'Exit' : 'Last', n(exitOrLast)],
                  ['Change', <span className={toneOf(change)}>{pct(change, { signed: true })}</span>],
                  ['Stop loss', n(p.stop_loss)],
                  ['Target', n(p.target)],
                  ['Opened', dateTime(p.opened_at)],
                  ['Closed', dateTime(p.closed_at)],
                  ['Exit reason', p.exit_reason ?? '—'],
                  ['Gross P&L', <span className={toneOf(p.realized_pnl ?? p.unrealized_pnl)}>{money(p.realized_pnl ?? p.unrealized_pnl, { signed: true })}</span>],
                  ['Charges', money(p.charges_total)],
                  ['Net P&L', <span className={toneOf(p.net_pnl)}>{money(p.net_pnl, { signed: true })}</span>],
                ]}
              />
              {p.thesis && (
                <Card title="AI thesis">
                  <p className="whitespace-pre-wrap text-sm text-ink-2">{p.thesis}</p>
                </Card>
              )}
              {p.note && <p className="text-sm text-ink-2">Note: {p.note}</p>}
              <div className="flex flex-wrap gap-2 text-sm">
                {p.entry_decision_id && <button className="text-accent hover:underline" onClick={() => setDecisionId(p.entry_decision_id)}>Entry decision #{p.entry_decision_id}</button>}
                {p.exit_decision_id && <button className="text-accent hover:underline" onClick={() => setDecisionId(p.exit_decision_id)}>Exit decision #{p.exit_decision_id}</button>}
              </div>
              <Card title="Orders & charges" pad={false}>
                <Table
                  rows={p.charges}
                  rowKey={(c) => c.id}
                  empty="No orders recorded yet."
                  cols={[
                    { key: 'leg', header: 'Leg', cell: (c) => c.leg },
                    { key: 'side', header: 'Side', cell: (c) => <Side side={c.transaction_type} /> },
                    { key: 'q', header: 'Qty', align: 'right', cell: (c) => c.quantity },
                    { key: 'p', header: 'Price', align: 'right', cell: (c) => n(c.price) },
                    { key: 'to', header: 'Turnover', align: 'right', cell: (c) => money(c.turnover) },
                    { key: 'br', header: 'Brokerage', align: 'right', cell: (c) => money(c.brokerage) },
                    { key: 'stt', header: 'STT', align: 'right', cell: (c) => money(c.stt) },
                    { key: 'oth', header: 'Other', align: 'right', cell: (c) => money(c.exchange_txn_charge + c.sebi_charge + c.stamp_duty + c.gst + c.dp_charge) },
                    { key: 'tot', header: 'Total', align: 'right', cell: (c) => <b>{money(c.total)}</b> },
                    { key: 'st', header: 'Status', cell: (c) => <StatusBadge status={c.status} /> },
                  ]}
                />
              </Card>
              <DecisionDrawer id={decisionId} onClose={() => setDecisionId(null)} />
            </div>
          )
        }}
      </Async>
    </Drawer>
  )
}

export function DecisionDrawer({ id, onClose }: { id: number | null; onClose: () => void }) {
  const state = useApi(() => aiApi.decision(id!), [id], { enabled: id != null })
  return (
    <Drawer open={id != null} onClose={onClose} title={`AI decision #${id ?? ''}`} wide>
      <Async state={state}>{(d) => <DecisionView d={d} />}</Async>
    </Drawer>
  )
}

/** Consensus, risk check and every model's vote for one decision. */
export function DecisionView({ d }: { d: Decision }) {
  const c = d.consensus
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{d.symbol}</span>
        <Badge>{d.kind}</Badge>
        <Badge tone={d.final_action === 'BUY' || d.final_action === 'SELL' ? 'info' : 'neutral'}>final: {d.final_action ?? '—'}</Badge>
        {c && <Badge>{c.reason}</Badge>}
        {d.risk_result && <Badge tone={d.risk_result.ok ? 'good' : 'critical'}>risk: {d.risk_result.ok ? 'passed' : d.risk_result.reason}</Badge>}
        <span className="text-xs text-ink-2">{dateTime(d.created_at)} · prompt {d.prompt_version}</span>
      </div>
      {c && (
        <KV
          items={[
            ['Votes (valid/total)', `${c.valid_votes}/${c.total_votes}`],
            ['Tally', Object.entries(c.tally).map(([k, v]) => `${k} ${v}`).join(' · ') || '—'],
            ['Confidence', pct(c.confidence, { ratio: true, digits: 0 })],
            ['Entry / SL / target', `${n(c.entry_price)} / ${n(c.stop_loss)} / ${n(c.target)}`],
            ['Product votes', Object.entries(c.product_votes ?? {}).map(([k, v]) => `${k} ${v}`).join(' · ') || '—'],
            ['Risk qty / R:R', d.risk_result ? `${d.risk_result.quantity ?? '—'} / ${n(d.risk_result.reward_risk ?? null)}` : '—'],
          ]}
        />
      )}
      <Table
        rows={d.provider_responses}
        rowKey={(r) => r.id}
        empty="No model responses stored."
        cols={[
          { key: 'm', header: 'Model', cell: (r) => <span title={r.model}>{r.provider}/{r.model.split('/').pop()}</span> },
          { key: 'a', header: 'Vote', cell: (r) => (r.error ? <Badge tone="critical">error</Badge> : <Badge tone={r.parsed?.action === 'BUY' || r.parsed?.action === 'SELL' || r.parsed?.action === 'EXIT' ? 'info' : 'neutral'}>{r.parsed?.action ?? '—'}</Badge>) },
          { key: 'c', header: 'Conf.', align: 'right', cell: (r) => pct(r.parsed?.confidence, { ratio: true, digits: 0 }) },
          { key: 'nv', header: 'News valid', align: 'center', cell: (r) => (r.parsed?.news_valid == null ? '—' : r.parsed.news_valid ? 'yes' : 'no') },
          { key: 'l', header: 'Latency', align: 'right', cell: (r) => (r.latency_ms != null ? `${(r.latency_ms / 1000).toFixed(1)}s` : '—') },
          {
            key: 'r',
            header: 'Reasoning / error',
            className: '!whitespace-normal min-w-[280px] text-ink-2',
            cell: (r) => r.error ?? r.parsed?.reasoning ?? '—',
          },
        ]}
      />
      {d.market_context && (
        <details className="rounded-lg border border-line p-3 text-sm">
          <summary className="cursor-pointer text-ink-2">Market context given to the models</summary>
          <pre className="mt-2 max-h-80 overflow-auto text-xs">{JSON.stringify(d.market_context, null, 2)}</pre>
        </details>
      )}
    </div>
  )
}
