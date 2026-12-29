import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { apiRequest } from '@/services/api';
import { Card, CardHeader, Button, Modal, Badge } from '@/components/ui/Primitives';
import { formatINR, formatDateShort, pnlColorClass } from '@/utils/format';

function compactCellPnl(value: number): string {
  const abs = Math.abs(value);
  const sign = value > 0 ? '+' : value < 0 ? '-' : '';
  if (abs >= 10000000) return `${sign}${(abs / 10000000).toFixed(1)}Cr`;
  if (abs >= 100000) return `${sign}${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}${(abs / 1000).toFixed(1)}k`;
  return `${sign}${Math.round(abs)}`;
}

export function CalendarPage() {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [activeDate, setActiveDate] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ['calendar', month],
    queryFn: () => apiRequest(`/calendar?month=${month}`),
  });

  const { data: dayDetail } = useQuery({
    queryKey: ['pnl-date', activeDate],
    queryFn: () => apiRequest(`/pnl/date/${activeDate}`),
    enabled: Boolean(activeDate),
  });

  const [y, m] = month.split('-').map(Number);
  const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); // 0=Sun..6=Sat
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const monthLabel = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

  const shiftMonth = (delta: number) => {
    const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
    setMonth(dt.toISOString().slice(0, 7));
  };

  const dayMap = new Map<string, any>((data?.days || []).map((d: any) => [d.trade_date, d]));
  const sum = data?.summary || { grossPnl: 0, totalCharges: 0, netPnl: 0, winDays: 0, lossDays: 0, breakevenDays: 0 };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-3.5 sm:space-y-4">
      {/* Clean Monthly Summary Card */}
      <Card className="rounded-xl p-3.5 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2.5 sm:gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] sm:text-xs font-medium text-ink-muted">{monthLabel} · Net P&amp;L</div>
            <div className={`num mt-1 text-xl min-[380px]:text-2xl sm:text-3xl font-bold tracking-tight break-words ${pnlColorClass(sum.netPnl)}`}>
              {formatINR(sum.netPnl, true)}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1 rounded-lg border border-line bg-canvas p-1">
            <Button variant="ghost" size="sm" onClick={() => shiftMonth(-1)} aria-label="Previous month" className="h-7 w-7 p-0">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="sm" onClick={() => shiftMonth(1)} aria-label="Next month" className="h-7 w-7 p-0">
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="mt-3.5 sm:mt-4 grid grid-cols-3 gap-2 sm:gap-3 border-t border-line pt-3 text-xs">
          <div className="min-w-0">
            <div className="text-[10px] sm:text-[11px] text-ink-muted">Charges</div>
            <div className="num mt-0.5 truncate font-semibold text-loss">{formatINR(sum.totalCharges)}</div>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] sm:text-[11px] text-ink-muted">Green Days</div>
            <div className="num mt-0.5 font-semibold text-profit">{sum.winDays}</div>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] sm:text-[11px] text-ink-muted">Red Days</div>
            <div className="num mt-0.5 font-semibold text-loss">{sum.lossDays}</div>
          </div>
        </div>
      </Card>

      {/* Symmetrical, Mobile-Perfect Calendar Grid */}
      <Card className="rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2.5 sm:px-4">
          <span className="text-sm font-semibold text-ink">{monthLabel}</span>
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            aria-label="Select month"
            className="max-w-full rounded-md border border-line bg-canvas px-2 py-1 text-xs text-ink focus:border-accent focus:outline-none"
          />
        </div>

        <div className="p-1.5 sm:p-4">
          {/* Day Headers — strict equal 7 columns */}
          <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-1 sm:mb-1.5 text-center">
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((short, idx) => (
              <div key={idx} className="text-[10px] sm:text-[11px] font-semibold text-ink-muted py-1">
                <span className="sm:hidden">{short}</span>
                <span className="hidden sm:inline">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][idx]}</span>
              </div>
            ))}
          </div>

          {/* Calendar Cells — fluid height adapts to 320px through 430px+ phones */}
          <div className="grid grid-cols-7 gap-1 sm:gap-2">
            {Array.from({ length: firstDow }).map((_, i) => (
              <div key={`pad-${i}`} className="h-[52px] min-[380px]:h-[60px] sm:h-[82px]" />
            ))}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const day = idx + 1;
              const dateStr = `${month}-${String(day).padStart(2, '0')}`;
              const info = dayMap.get(dateStr);
              const net = info ? Number(info.net_pnl) : null;

              let cls = 'border-line/70 bg-canvas/60 text-ink-muted';
              if (info && net !== null) {
                if (net > 0) cls = 'border-profit/40 bg-profit-soft text-profit';
                else if (net < 0) cls = 'border-loss/40 bg-loss-soft text-loss';
                else if (info.completed_trades > 0) cls = 'border-warn/40 bg-warn-soft text-warn';
              }

              return (
                <button
                  key={dateStr}
                  type="button"
                  onClick={() => setActiveDate(dateStr)}
                  className={`flex h-[52px] min-[380px]:h-[60px] sm:h-[82px] w-full min-w-0 flex-col items-center justify-center rounded-md sm:rounded-lg border px-0.5 py-1 transition-colors hover:opacity-90 active:scale-[0.98] ${cls}`}
                >
                  <span className={`num text-[10px] min-[380px]:text-[11px] sm:text-xs font-semibold leading-none ${info ? 'text-ink' : 'text-ink-muted'}`}>
                    {day}
                  </span>
                  {info && net !== null ? (
                    <>
                      <span className={`num mt-0.5 sm:mt-1 w-full truncate text-center text-[8.5px] min-[380px]:text-[9.5px] sm:text-xs font-bold leading-tight ${pnlColorClass(net)}`}>
                        {compactCellPnl(net)}
                      </span>
                      <span className="hidden sm:block mt-0.5 text-[10px] text-ink-muted leading-none">
                        {info.completed_trades}T
                      </span>
                    </>
                  ) : (
                    <span className="mt-0.5 text-[8.5px] leading-none opacity-0">.</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      {/* Subtle legend */}
      <div className="flex items-center justify-center gap-4 text-[11px] text-ink-muted">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-profit" /> Profit</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-loss" /> Loss</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm border border-line bg-canvas" /> No trade</span>
      </div>

      {/* Clean Day Drill-Down Modal */}
      <Modal
        open={Boolean(activeDate)}
        onClose={() => setActiveDate(null)}
        title={formatDateShort(activeDate)}
        maxWidth="max-w-lg"
      >
        {!dayDetail?.summary ? (
          <p className="py-6 text-center text-xs text-ink-muted">No trades on {formatDateShort(activeDate)}.</p>
        ) : (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-line bg-canvas p-4 text-center">
              <div className="text-[11px] text-ink-muted">Day Net P&amp;L (after charges)</div>
              <div className={`num mt-1 text-2xl font-bold ${pnlColorClass(dayDetail.summary.net_pnl)}`}>
                {formatINR(dayDetail.summary.net_pnl, true)}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 border-t border-line pt-2.5 text-[11px]">
                <div>
                  <div className="text-ink-muted">Gross</div>
                  <div className={`num font-semibold ${pnlColorClass(dayDetail.summary.gross_pnl)}`}>
                    {formatINR(dayDetail.summary.gross_pnl, true)}
                  </div>
                </div>
                <div>
                  <div className="text-ink-muted">Charges</div>
                  <div className="num font-semibold text-loss">{formatINR(dayDetail.summary.total_charges)}</div>
                </div>
                <div>
                  <div className="text-ink-muted">Trades</div>
                  <div className="num font-semibold text-ink">
                    {dayDetail.summary.completed_trades} ({dayDetail.summary.winning_trades}W/{dayDetail.summary.losing_trades}L)
                  </div>
                </div>
              </div>
            </div>

            {dayDetail.matchedLots?.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Trades</div>
                {dayDetail.matchedLots.map((l: any) => (
                  <div key={l.id} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-canvas px-3 py-2.5">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-ink">{l.trading_symbol}</div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-ink-muted">
                        <Badge tone={l.direction === 'LONG' ? 'accent' : 'neutral'}>{l.direction}</Badge>
                        <span>Qty {Number(l.quantity)}</span>
                      </div>
                    </div>
                    <span className={`num shrink-0 font-semibold ${pnlColorClass(l.net_pnl)}`}>
                      {formatINR(l.net_pnl, true)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
