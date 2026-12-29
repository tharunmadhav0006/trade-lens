import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell, ReferenceLine,
} from 'recharts';
import { AlertCircle } from 'lucide-react';
import { apiRequest, buildDateQuery } from '@/services/api';
import { useApp } from '@/contexts/AppContext';
import { Card, CardHeader, StatCard, Badge } from '@/components/ui/Primitives';
import { formatINR, formatCompactINR, formatDuration, pnlColorClass } from '@/utils/format';

function BreakdownTable({ title, rows }: { title: string; rows: Array<any> }) {
  return (
    <Card>
      <CardHeader title={title} />
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-line bg-subtle/60 text-ink-secondary">
            <tr>
              <th className="px-4 py-2 font-medium">Segment</th>
              <th className="px-4 py-2 font-medium text-right">Lots</th>
              <th className="px-4 py-2 font-medium text-right">Win %</th>
              <th className="px-4 py-2 font-medium text-right">Gross P&amp;L</th>
              <th className="px-4 py-2 font-medium text-right">Charges</th>
              <th className="px-4 py-2 font-medium text-right">Net P&amp;L</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-6 text-center text-ink-muted">No data</td></tr>
            )}
            {rows.map((r) => (
              <tr key={r.label}>
                <td className="px-4 py-2 font-medium text-ink">{r.label}</td>
                <td className="num px-4 py-2 text-right">{r.trades}</td>
                <td className="num px-4 py-2 text-right">{r.winRate}%</td>
                <td className={`num px-4 py-2 text-right ${pnlColorClass(r.grossPnl)}`}>{formatINR(r.grossPnl, true)}</td>
                <td className="num px-4 py-2 text-right text-ink-secondary">{formatINR(r.charges)}</td>
                <td className={`num px-4 py-2 text-right font-semibold ${pnlColorClass(r.netPnl)}`}>{formatINR(r.netPnl, true)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function AnalyticsPage() {
  const { dateFilter } = useApp();
  const dateQ = buildDateQuery(dateFilter);
  const { data, isLoading } = useQuery({
    queryKey: ['analytics', dateQ],
    queryFn: () => apiRequest(`/analytics${dateQ}`),
  });

  if (isLoading) return <Card className="p-8 text-center text-xs text-ink-muted">Computing analytics...</Card>;
  const s = data?.summary || {};

  return (
    <div className="space-y-6">
      {!data?.sufficientData && (
        <div className="flex items-start gap-2 rounded-lg border border-warn/30 bg-warn-soft px-4 py-3 text-xs text-warn">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>
            <strong>Insufficient sample size ({data?.totalLots || 0} completed lots).</strong> Patterns below are descriptive only — historical results never guarantee future profitability.
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard label="Largest Win" value={formatINR(s.largestWinningTrade ?? 0, true)} tone="profit" />
        <StatCard label="Largest Loss" value={formatINR(s.largestLosingTrade ?? 0)} tone={s.largestLosingTrade < 0 ? 'loss' : 'neutral'} />
        <StatCard label="Max Win Streak" value={`${s.maxConsecutiveWins || 0} lots`} />
        <StatCard label="Max Loss Streak" value={`${s.maxConsecutiveLosses || 0} lots`} />
        <StatCard label="Avg Holding Time" value={formatDuration(s.avgHoldingSeconds)} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <BreakdownTable title="Instrument Breakdown" rows={data?.byInstrument || []} />
        <BreakdownTable title="CE vs PE vs FUT" rows={data?.byOptionType || []} />
        <BreakdownTable title="Futures vs Options" rows={data?.bySegmentType || []} />
        <BreakdownTable title="Long vs Short" rows={data?.byDirection || []} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Day-of-Week Performance" subtitle="Aggregated net P&L by trading weekday" />
          <div className="h-[240px] p-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.byDayOfWeek || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={formatCompactINR} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} width={60} />
                <ReferenceLine y={0} stroke="var(--text-muted)" />
                <Tooltip formatter={(v: any) => formatINR(v)} />
                <Bar dataKey="netPnl" name="Net P&L" radius={[3, 3, 0, 0]}>
                  {(data?.byDayOfWeek || []).map((r: any, i: number) => (
                    <Cell key={i} fill={r.netPnl >= 0 ? '#10B981' : '#EF4444'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader title="Time-of-Day Entry Performance (IST)" subtitle="Net P&L grouped by entry hour" />
          <div className="h-[240px] p-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.byHour || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="hour" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={formatCompactINR} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} width={60} />
                <ReferenceLine y={0} stroke="var(--text-muted)" />
                <Tooltip formatter={(v: any) => formatINR(v)} />
                <Bar dataKey="netPnl" name="Net P&L" radius={[3, 3, 0, 0]}>
                  {(data?.byHour || []).map((r: any, i: number) => (
                    <Cell key={i} fill={r.netPnl >= 0 ? '#10B981' : '#EF4444'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {data?.reconciliations?.length > 0 && (
        <Card>
          <CardHeader title="Broker P&L Reconciliation" subtitle="Comparing reconstructed ledger vs uploaded F&O P&L statements" />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-line bg-subtle/60 text-ink-secondary">
                <tr>
                  <th className="px-4 py-2 font-medium">Date</th>
                  <th className="px-4 py-2 font-medium text-right">Calculated Net</th>
                  <th className="px-4 py-2 font-medium text-right">Broker Net</th>
                  <th className="px-4 py-2 font-medium text-right">Variance</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.reconciliations.map((rec: any) => (
                  <tr key={rec.id}>
                    <td className="px-4 py-2">{rec.recon_date}</td>
                    <td className="num px-4 py-2 text-right">{formatINR(rec.calculated_net_pnl, true)}</td>
                    <td className="num px-4 py-2 text-right">{formatINR(rec.broker_net_pnl, true)}</td>
                    <td className="num px-4 py-2 text-right">{formatINR(rec.discrepancy_amount, true)}</td>
                    <td className="px-4 py-2"><Badge tone={rec.status === 'matched' ? 'profit' : 'warn'}>{rec.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

