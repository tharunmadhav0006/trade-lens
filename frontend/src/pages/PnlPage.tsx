import React, { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiRequest, buildDateQuery } from '@/services/api';
import { useApp } from '@/contexts/AppContext';
import { Card, CardHeader, StatCard, Badge, ChargeAccuracyBadge, Input } from '@/components/ui/Primitives';
import { formatINR, formatDateShort, formatPct, pnlColorClass, chargeLabel } from '@/utils/format';

export function PnlPage() {
  const { dateFilter } = useApp();
  const dateQ = buildDateQuery(dateFilter);
  const { data: listData } = useQuery({
    queryKey: ['pnl-daily', dateQ],
    queryFn: () => apiRequest(`/pnl/daily${dateQ}`),
  });

  const [selectedDate, setSelectedDate] = useState<string>('');
  useEffect(() => {
    if (!selectedDate && listData?.days?.length > 0) {
      setSelectedDate(listData.days[0].trade_date);
    }
  }, [listData, selectedDate]);

  const { data: dayData } = useQuery({
    queryKey: ['pnl-date', selectedDate],
    queryFn: () => apiRequest(`/pnl/date/${selectedDate}`),
    enabled: Boolean(selectedDate),
  });

  const s = dayData?.summary;
  const snap = dayData?.snapshot;

  return (
    <div className="space-y-4 sm:space-y-6">
      <Card>
        <CardHeader
          title="Selected Date Profit & Loss Inspector"
          subtitle="Overnight positions attribute realised P&L strictly to the closing/exit date (Asia/Kolkata)."
          action={
            <div className="flex items-center gap-2">
              <Input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full sm:w-40 py-1 text-xs"
              />
            </div>
          }
        />
        <div className="p-3 sm:p-4">
          {!selectedDate || !s ? (
            <p className="py-6 text-center text-xs text-ink-muted">
              No executions or charges recorded on {selectedDate || 'the selected date'}. Pick another date below.
            </p>
          ) : (
            <div className="space-y-3.5 sm:space-y-4">
              <div className="grid grid-cols-2 gap-2.5 sm:gap-3 sm:grid-cols-3 lg:grid-cols-5">
                <StatCard label="Gross Winning Profit" value={formatINR(s.gross_win, true)} tone="profit" />
                <StatCard label="Gross Losing Loss" value={formatINR(-Math.abs(Number(s.gross_loss)))} tone={Number(s.gross_loss) > 0 ? 'loss' : 'neutral'} />
                <StatCard label="Gross Realised P&L" value={formatINR(s.gross_pnl, true)} tone={Number(s.gross_pnl) >= 0 ? 'profit' : 'loss'} />
                <StatCard label="Total Charges" value={formatINR(s.total_charges)} tone={Number(s.total_charges) > 0 ? 'loss' : 'neutral'} badge={<ChargeAccuracyBadge accuracy={s.charge_accuracy} />} />
                <StatCard label="Actual Net P&L" value={formatINR(s.net_pnl, true)} tone={Number(s.net_pnl) >= 0 ? 'profit' : 'loss'} />
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:gap-3 sm:grid-cols-4 lg:grid-cols-6 text-xs">
                <div className="rounded-md border border-line bg-canvas p-3">
                  <div className="text-ink-muted">Buy / Sell Execs</div>
                  <div className="num mt-1 font-semibold text-ink">{s.buy_executions} / {s.sell_executions}</div>
                </div>
                <div className="rounded-md border border-line bg-canvas p-3">
                  <div className="text-ink-muted">Completed Lots (W/L)</div>
                  <div className="num mt-1 font-semibold text-ink">{s.completed_trades} ({s.winning_trades}W / {s.losing_trades}L)</div>
                </div>
                <div className="rounded-md border border-line bg-canvas p-3">
                  <div className="text-ink-muted">Brokerage</div>
                  <div className="num mt-1 font-semibold text-ink">{formatINR(s.brokerage)}</div>
                </div>
                <div className="rounded-md border border-line bg-canvas p-3">
                  <div className="text-ink-muted">Taxes (STT/GST/Stamp)</div>
                  <div className="num mt-1 font-semibold text-ink">{formatINR(s.taxes)}</div>
                </div>
                <div className="rounded-md border border-line bg-canvas p-3">
                  <div className="text-ink-muted">Other Charges</div>
                  <div className="num mt-1 font-semibold text-ink">{formatINR(s.other_charges)}</div>
                </div>
                <div className="rounded-md border border-line bg-canvas p-3">
                  <div className="text-ink-muted">Daily Return %</div>
                  <div className={`num mt-1 font-semibold ${pnlColorClass(snap?.daily_return_pct)}`}>
                    {snap?.daily_return_pct != null ? formatPct(Number(snap.daily_return_pct), true) : 'N/A'}
                  </div>
                </div>
              </div>

              {dayData?.charges?.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {dayData.charges.map((c: any) => (
                    <Badge key={c.id} tone="neutral">
                      {chargeLabel(c.category)}: {formatINR(c.amount)} ({c.source_type})
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </Card>

      {/* Date-wise Summary */}
      <Card>
        <CardHeader title="Daily Profit & Loss Ledger" subtitle="Tap any row to inspect full daily details above" />
        {/* Mobile card list */}
        <div className="divide-y divide-line sm:hidden">
          {(!listData?.days || listData.days.length === 0) && (
            <div className="px-4 py-8 text-center text-xs text-ink-muted">No daily P&amp;L data in this range.</div>
          )}
          {listData?.days?.map((d: any) => (
            <button
              key={`m-${d.trade_date}`}
              type="button"
              onClick={() => setSelectedDate(d.trade_date)}
              className={`flex w-full items-center justify-between gap-2.5 px-3.5 py-3 text-left text-xs ${selectedDate === d.trade_date ? 'bg-accent-soft' : 'hover:bg-subtle/60'}`}
            >
              <div className="min-w-0">
                <div className="font-medium text-ink">{formatDateShort(d.trade_date)}</div>
                <div className="mt-0.5 text-[10px] text-ink-muted">
                  {d.completed_trades}T ({d.winning_trades}W/{d.losing_trades}L) · Chg {formatINR(d.total_charges)}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className={`num text-sm font-semibold ${pnlColorClass(d.net_pnl)}`}>{formatINR(d.net_pnl, true)}</div>
                <div className="num text-[10px] text-ink-muted">Gross {formatINR(d.gross_pnl, true)}</div>
              </div>
            </button>
          ))}
        </div>

        {/* Tablet & Desktop full table */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-line bg-subtle/60 text-ink-secondary">
              <tr>
                <th className="px-4 py-2.5 font-medium">Date</th>
                <th className="px-4 py-2.5 font-medium text-right">Trades</th>
                <th className="px-4 py-2.5 font-medium text-right">Win / Loss</th>
                <th className="px-4 py-2.5 font-medium text-right">Gross Win</th>
                <th className="px-4 py-2.5 font-medium text-right">Gross Loss</th>
                <th className="px-4 py-2.5 font-medium text-right">Gross P&amp;L</th>
                <th className="px-4 py-2.5 font-medium text-right">Charges</th>
                <th className="px-4 py-2.5 font-medium text-right">Net P&amp;L</th>
                <th className="px-4 py-2.5 font-medium">Charges Src</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {(!listData?.days || listData.days.length === 0) && (
                <tr><td colSpan={9} className="px-4 py-8 text-center text-ink-muted">No daily P&amp;L data in this range.</td></tr>
              )}
              {listData?.days?.map((d: any) => (
                <tr
                  key={d.trade_date}
                  onClick={() => setSelectedDate(d.trade_date)}
                  className={`cursor-pointer hover:bg-subtle/60 ${selectedDate === d.trade_date ? 'bg-accent-soft' : ''}`}
                >
                  <td className="px-4 py-2.5 font-medium text-ink whitespace-nowrap">{formatDateShort(d.trade_date)}</td>
                  <td className="num px-4 py-2.5 text-right">{d.completed_trades}</td>
                  <td className="num px-4 py-2.5 text-right">{d.winning_trades} / {d.losing_trades}</td>
                  <td className="num px-4 py-2.5 text-right text-profit">{formatINR(d.gross_win, true)}</td>
                  <td className="num px-4 py-2.5 text-right text-loss">{Number(d.gross_loss) > 0 ? formatINR(-Math.abs(Number(d.gross_loss))) : '₹0.00'}</td>
                  <td className={`num px-4 py-2.5 text-right font-medium ${pnlColorClass(d.gross_pnl)}`}>{formatINR(d.gross_pnl, true)}</td>
                  <td className="num px-4 py-2.5 text-right text-ink-secondary">{formatINR(d.total_charges)}</td>
                  <td className={`num px-4 py-2.5 text-right font-semibold ${pnlColorClass(d.net_pnl)}`}>{formatINR(d.net_pnl, true)}</td>
                  <td className="px-4 py-2.5"><ChargeAccuracyBadge accuracy={d.charge_accuracy} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

