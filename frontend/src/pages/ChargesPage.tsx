import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine } from 'recharts';
import { apiRequest, buildDateQuery } from '@/services/api';
import { useApp } from '@/contexts/AppContext';
import { Card, CardHeader, StatCard, ChargeAccuracyBadge } from '@/components/ui/Primitives';
import { formatINR, formatCompactINR, formatPct, formatDateShort, chargeLabel } from '@/utils/format';

export function ChargesPage() {
  const { dateFilter } = useApp();
  const dateQ = buildDateQuery(dateFilter);
  const { data, isLoading } = useQuery({
    queryKey: ['charges', dateQ],
    queryFn: () => apiRequest(`/charges${dateQ}`),
  });

  if (isLoading) return <Card className="p-8 text-center text-xs text-ink-muted">Loading charges analysis...</Card>;

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard label="Total Charges" value={formatINR(data?.totalCharges ?? 0)} tone={data?.totalCharges > 0 ? 'loss' : 'neutral'} sub={`${data?.actualRecords || 0} actual · ${data?.estimatedRecords || 0} est.`} />
        <StatCard label="Avg Charge / Trade" value={formatINR(data?.avgChargePerTrade ?? 0)} />
        <StatCard label="Charges / Gross Win" value={data?.chargesPctOfGrossProfit != null ? formatPct(data.chargesPctOfGrossProfit) : 'N/A'} sub="Profitability drag" />
        <StatCard label="Gross P&L" value={formatINR(data?.grossPnl ?? 0, true)} tone={data?.grossPnl > 0 ? 'profit' : data?.grossPnl < 0 ? 'loss' : 'neutral'} />
        <StatCard label="Net P&L (After Charges)" value={formatINR(data?.netPnl ?? 0, true)} tone={data?.netPnl > 0 ? 'profit' : data?.netPnl < 0 ? 'loss' : 'neutral'} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Charges by Category" subtitle="Actual reported brokerage, STT, GST, exchange & stamp duty" />
          <div className="h-[220px] sm:h-[260px] p-2 sm:p-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={(data?.byCategory || []).map((c: any) => ({ ...c, label: chargeLabel(c.category) }))} margin={{ bottom: 18 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} interval={0} angle={-20} textAnchor="end" height={42} />
                <YAxis tickFormatter={formatCompactINR} tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} width={48} />
                <Tooltip formatter={(v: any) => formatINR(v)} />
                <Bar dataKey="amount" fill="#F59E0B" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader title="Gross P&L vs Net P&L" subtitle="Visualising the impact of charges over time" />
          <div className="h-[220px] sm:h-[260px] p-2 sm:p-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.dailyComparison || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="date" tickFormatter={(v) => String(v).slice(5)} tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} minTickGap={24} />
                <YAxis tickFormatter={formatCompactINR} tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} width={48} />
                <ReferenceLine y={0} stroke="var(--text-muted)" />
                <Tooltip formatter={(v: any) => formatINR(v)} />
                <Bar dataKey="grossPnl" name="Gross P&L" fill="#94A3B8" radius={[2, 2, 0, 0]} />
                <Bar dataKey="netPnl" name="Net P&L" fill="#10B981" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader title="Recorded Charge Entries" subtitle="Daily/report totals are preserved verbatim; trade-level views show proportional allocation" />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-line bg-subtle/60 text-ink-secondary">
              <tr>
                <th className="px-4 py-2.5 font-medium">Date</th>
                <th className="px-4 py-2.5 font-medium">Category</th>
                <th className="px-4 py-2.5 font-medium">Scope</th>
                <th className="px-4 py-2.5 font-medium">Source</th>
                <th className="px-4 py-2.5 font-medium text-right">Amount</th>
                <th className="px-4 py-2.5 font-medium">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {(!data?.records || data.records.length === 0) && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-ink-muted">No charges recorded in this period.</td></tr>
              )}
              {data?.records?.map((r: any) => (
                <tr key={r.id} className="hover:bg-subtle/40">
                  <td className="px-4 py-2.5 whitespace-nowrap text-ink-secondary">{formatDateShort(r.charge_date)}</td>
                  <td className="px-4 py-2.5 font-medium text-ink">{chargeLabel(r.category)}</td>
                  <td className="px-4 py-2.5 text-ink-secondary uppercase">{r.scope}</td>
                  <td className="px-4 py-2.5"><ChargeAccuracyBadge accuracy={r.source_type} /></td>
                  <td className="num px-4 py-2.5 text-right font-medium text-ink">{formatINR(r.amount)}</td>
                  <td className="px-4 py-2.5 text-ink-muted">{r.description || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

