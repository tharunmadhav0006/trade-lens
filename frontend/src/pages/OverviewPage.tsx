import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, XAxis, YAxis,
  CartesianGrid, Tooltip, Cell, ReferenceLine,
} from 'recharts';
import { Upload, ArrowRight, ChevronRight } from 'lucide-react';
import { apiRequest, buildDateQuery } from '@/services/api';
import { useApp } from '@/contexts/AppContext';
import {
  Card, CardHeader, Button, EmptyState, LoadingGrid,
} from '@/components/ui/Primitives';
import {
  formatINR, formatCompactINR, formatPct, formatDateShort, pnlColorClass,
} from '@/utils/format';

function SimpleTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-lg">
      {label && <div className="mb-0.5 text-[11px] text-ink-muted">{formatDateShort(label)}</div>}
      {payload.map((entry: any, i: number) => (
        <div key={i} className={`num text-sm font-semibold ${pnlColorClass(entry.value)}`}>
          {formatINR(entry.value, true)}
        </div>
      ))}
    </div>
  );
}

export function OverviewPage() {
  const { dateFilter } = useApp();
  const navigate = useNavigate();

  const query = buildDateQuery(dateFilter);
  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard', query],
    queryFn: () => apiRequest(`/dashboard${query}`),
  });

  if (isLoading) return <LoadingGrid count={3} />;
  if (error) {
    return (
      <Card className="p-5 text-sm text-loss">
        Could not load dashboard: {(error as Error).message}
      </Card>
    );
  }

  if (!data?.hasData) {
    return (
      <div className="py-10">
        <EmptyState
          icon={<Upload className="h-5 w-5" />}
          title="No trades yet"
          description="Import your Groww F&O or Stocks P&L report (.xlsx) to view your real profit, loss, and charges."
          action={
            <Button onClick={() => navigate('/import')}>
              <Upload className="h-4 w-4" /> Import Report
            </Button>
          }
        />
      </div>
    );
  }

  const p = data.performance;
  const c = data.charts;
  const isNetPositive = Number(p.netRealisedPnl) >= 0;
  const lineColor = isNetPositive ? '#00D09C' : '#FF6B4A';

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 sm:space-y-5">
      {/* 1. Clean Groww-style Hero Portfolio Card */}
      <Card className="overflow-hidden rounded-xl border border-line bg-surface p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-2.5 sm:gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium text-ink-muted">Net Realised P&amp;L</div>
            <div className={`num mt-1 sm:mt-1.5 text-2xl min-[380px]:text-3xl sm:text-4xl font-bold tracking-tight break-words ${pnlColorClass(p.netRealisedPnl)}`}>
              {formatINR(p.netRealisedPnl, true)}
            </div>
            <div className="mt-1 text-[10px] sm:text-[11px] text-ink-muted leading-snug">
              After deducting all brokerage, taxes &amp; charges
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={() => navigate('/import')} className="rounded-lg shrink-0">
            <Upload className="h-3.5 w-3.5" /> Import
          </Button>
        </div>

        {/* Clean 3-stat strip */}
        <div className="mt-4 sm:mt-5 grid grid-cols-3 gap-2 sm:gap-4 border-t border-line pt-3.5 sm:pt-4">
          <div className="min-w-0">
            <div className="text-[10px] sm:text-[11px] text-ink-muted">Gross P&amp;L</div>
            <div className={`num mt-0.5 text-xs min-[380px]:text-sm sm:text-base font-semibold truncate ${pnlColorClass(p.grossRealisedPnl)}`}>
              {formatINR(p.grossRealisedPnl, true)}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] sm:text-[11px] text-ink-muted">Charges</div>
            <div className="num mt-0.5 text-xs min-[380px]:text-sm sm:text-base font-semibold text-loss truncate">
              {formatINR(p.totalCharges)}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] sm:text-[11px] text-ink-muted">Trades</div>
            <div className="num mt-0.5 text-xs min-[380px]:text-sm sm:text-base font-semibold text-ink">
              {p.totalCompletedTrades}
            </div>
          </div>
        </div>
      </Card>

      {/* 2. Only 2 clean boxes: Win Rate & Loss Rate */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
        <Card className="min-w-0 rounded-xl p-3.5 sm:p-5">
          <div className="text-[11px] sm:text-xs font-medium text-ink-muted">Win Rate</div>
          <div className="num mt-1 sm:mt-1.5 text-xl sm:text-2xl font-bold text-profit">
            {p.winRate === null ? '—' : formatPct(p.winRate)}
          </div>
          <div className="mt-1 text-[10px] sm:text-[11px] text-ink-muted">
            {p.winningTrades} of {p.totalCompletedTrades} trades
          </div>
          <div className="mt-2.5 sm:mt-3 h-1.5 w-full overflow-hidden rounded-full bg-subtle">
            <div
              className="h-full rounded-full bg-profit transition-all"
              style={{ width: `${Math.min(100, Math.max(0, p.winRate || 0))}%` }}
            />
          </div>
        </Card>

        <Card className="min-w-0 rounded-xl p-3.5 sm:p-5">
          <div className="text-[11px] sm:text-xs font-medium text-ink-muted">Loss Rate</div>
          <div className="num mt-1 sm:mt-1.5 text-xl sm:text-2xl font-bold text-loss">
            {p.lossRate === null ? '—' : formatPct(p.lossRate)}
          </div>
          <div className="mt-1 text-[10px] sm:text-[11px] text-ink-muted">
            {p.losingTrades} of {p.totalCompletedTrades} trades
          </div>
          <div className="mt-2.5 sm:mt-3 h-1.5 w-full overflow-hidden rounded-full bg-subtle">
            <div
              className="h-full rounded-full bg-loss transition-all"
              style={{ width: `${Math.min(100, Math.max(0, p.lossRate || 0))}%` }}
            />
          </div>
        </Card>
      </div>

      {/* 3. Groww-clean P&L Curve */}
      <Card className="rounded-xl">
        <CardHeader title="Net P&L Trend" subtitle="Cumulative after charges" className="border-b-0 pb-0" />
        <div className="h-[190px] sm:h-[220px] px-1.5 pb-3 pt-2 sm:px-2 sm:pb-4">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={c.cumulativeSeries} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="pnlFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={lineColor} stopOpacity={0.22} />
                  <stop offset="95%" stopColor={lineColor} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis
                dataKey="date"
                tickFormatter={(v) => String(v).slice(5)}
                tick={{ fontSize: 10, fill: 'var(--text-muted)' }}
                tickLine={false}
                axisLine={false}
                minTickGap={24}
              />
              <YAxis
                tickFormatter={formatCompactINR}
                tick={{ fontSize: 10, fill: 'var(--text-muted)' }}
                tickLine={false}
                axisLine={false}
                width={44}
              />
              <ReferenceLine y={0} stroke="var(--border)" strokeDasharray="3 3" />
              <Tooltip content={<SimpleTooltip />} />
              <Area
                type="monotone"
                dataKey="cumulativeNetPnl"
                stroke={lineColor}
                strokeWidth={2.2}
                fill="url(#pnlFill)"
                dot={false}
                activeDot={{ r: 4, fill: lineColor }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* 4. Clean Daily P&L Bar Chart */}
      <Card className="rounded-xl">
        <CardHeader title="Daily P&L" subtitle="Profit & loss per day" className="border-b-0 pb-0" />
        <div className="h-[180px] sm:h-[200px] px-1.5 pb-3 pt-2 sm:px-2 sm:pb-4">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={c.cumulativeSeries} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis
                dataKey="date"
                tickFormatter={(v) => String(v).slice(5)}
                tick={{ fontSize: 10, fill: 'var(--text-muted)' }}
                tickLine={false}
                axisLine={false}
                minTickGap={24}
              />
              <YAxis
                tickFormatter={formatCompactINR}
                tick={{ fontSize: 10, fill: 'var(--text-muted)' }}
                tickLine={false}
                axisLine={false}
                width={44}
              />
              <ReferenceLine y={0} stroke="var(--border)" />
              <Tooltip content={<SimpleTooltip />} />
              <Bar dataKey="dailyNetPnl" radius={[4, 4, 0, 0]} maxBarSize={28}>
                {c.cumulativeSeries.map((entry: any, i: number) => (
                  <Cell key={i} fill={entry.dailyNetPnl >= 0 ? '#00D09C' : '#FF6B4A'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* 5. Quick Links Row (Groww-style clean shortcuts) */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <button
          onClick={() => navigate('/pnl')}
          className="flex min-h-[48px] min-w-0 items-center justify-between gap-1 rounded-xl border border-line bg-surface px-2.5 py-3 sm:px-4 text-left text-[11px] sm:text-sm font-medium text-ink hover:bg-subtle transition-colors"
        >
          <span className="truncate">Daily P&amp;L</span>
          <ChevronRight className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-ink-muted" />
        </button>
        <button
          onClick={() => navigate('/calendar')}
          className="flex min-h-[48px] min-w-0 items-center justify-between gap-1 rounded-xl border border-line bg-surface px-2.5 py-3 sm:px-4 text-left text-[11px] sm:text-sm font-medium text-ink hover:bg-subtle transition-colors"
        >
          <span className="truncate">Calendar</span>
          <ChevronRight className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-ink-muted" />
        </button>
        <button
          onClick={() => navigate('/charges')}
          className="flex min-h-[48px] min-w-0 items-center justify-between gap-1 rounded-xl border border-line bg-surface px-2.5 py-3 sm:px-4 text-left text-[11px] sm:text-sm font-medium text-ink hover:bg-subtle transition-colors"
        >
          <span className="truncate">Charges</span>
          <ChevronRight className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-ink-muted" />
        </button>
      </div>

      {/* 6. Simple Recent Trades */}
      <Card className="rounded-xl">
        <CardHeader
          title="Recent Trades"
          action={
            <Button variant="ghost" size="sm" onClick={() => navigate('/trades')}>
              See all <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          }
        />
        <div className="divide-y divide-line">
          {data.recentActivity.slice(0, 5).map((t: any) => (
            <div key={t.id} className="flex items-center justify-between gap-3 px-4 py-3.5 text-xs">
              <div className="min-w-0">
                <div className="truncate font-medium text-ink">{t.trading_symbol}</div>
                <div className="mt-0.5 text-[11px] text-ink-muted">
                  {formatDateShort(t.exit_date)} · Qty {Number(t.quantity)}
                </div>
              </div>
              <div className={`num shrink-0 text-sm font-semibold ${pnlColorClass(t.net_pnl)}`}>
                {formatINR(t.net_pnl, true)}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
