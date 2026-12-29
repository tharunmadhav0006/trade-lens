import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '@/services/api';
import { Card, CardHeader, StatCard, Button, Input, Select, Badge } from '@/components/ui/Primitives';
import { formatINR, formatCompactINR, formatDateShort } from '@/utils/format';

export function CapitalPage() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['capital'],
    queryFn: () => apiRequest('/capital'),
  });

  const [txDate, setTxDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [txType, setTxType] = useState('deposit');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) return;
    setSaving(true);
    try {
      await apiRequest('/capital', {
        method: 'POST',
        body: JSON.stringify({ txDate, txType, amount: num, description }),
      });
      setAmount('');
      setDescription('');
      qc.invalidateQueries({ queryKey: ['capital'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Delete this capital ledger entry?')) return;
    await apiRequest(`/capital/${id}`, { method: 'DELETE' });
    qc.invalidateQueries({ queryKey: ['capital'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  if (isLoading) return <Card className="p-8 text-center text-xs text-ink-muted">Loading capital ledger...</Card>;
  const s = data?.summary || {};

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard label="Initial Capital" value={formatINR(s.initialCapital ?? 0)} />
        <StatCard label="Total Deposits" value={formatINR(s.totalDeposits ?? 0)} sub="Never counted as profit" />
        <StatCard label="Total Withdrawals" value={formatINR(s.totalWithdrawals ?? 0)} sub="Never counted as loss" />
        <StatCard label="Net Invested Capital" value={formatINR(s.netInvestedCapital ?? 0)} />
        <StatCard label="Estimated Equity" value={formatINR(s.estimatedAccountEquity ?? 0)} tone={s.lifetimeNetPnl >= 0 ? 'profit' : 'loss'} sub={`Lifetime Net P&L: ${formatINR(s.lifetimeNetPnl ?? 0, true)}`} />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Broker-Reported Balance" value={s.brokerReportedBalance !== null ? formatINR(s.brokerReportedBalance) : 'Unavailable'} sub="From imported balance snapshot" />
        <StatCard label="Available Cash" value={s.availableCash !== null ? formatINR(s.availableCash) : 'Unavailable'} />
        <StatCard label="Used Margin" value={s.usedMargin !== null ? formatINR(s.usedMargin) : 'Unavailable'} />
      </div>

      <Card>
        <CardHeader title="Add Capital Transaction" subtitle="Deposits, withdrawals, initial capital, or broker balance snapshots" />
        <form onSubmit={handleAdd} className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
          <Input type="date" required value={txDate} onChange={(e) => setTxDate(e.target.value)} />
          <Select value={txType} onChange={(e) => setTxType(e.target.value)}>
            <option value="initial">Initial Capital</option>
            <option value="deposit">Deposit</option>
            <option value="withdrawal">Withdrawal</option>
            <option value="adjustment">Adjustment</option>
            <option value="broker_balance_snapshot">Broker Balance Snapshot</option>
          </Select>
          <Input type="number" step="0.01" min="0.01" required placeholder="Amount (₹)" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <Input placeholder="Description / Ref" value={description} onChange={(e) => setDescription(e.target.value)} />
          <Button type="submit" disabled={saving}>
            <Plus className="h-4 w-4" /> Add Entry
          </Button>
        </form>
      </Card>

      <Card>
        <CardHeader title="Account Equity Growth" subtitle="Opening + External Cash Flows + Net Realised P&L + Adjustments" />
        <div className="h-[250px] p-4">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={(data?.equityCurve || []).map((r: any) => ({ date: r.snapshot_date, equity: Number(r.closing_equity) }))}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={formatCompactINR} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} width={68} domain={['auto', 'auto']} />
              <Tooltip formatter={(v: any) => formatINR(v)} />
              <Line type="monotone" dataKey="equity" name="Estimated Equity" stroke="#10B981" strokeWidth={2} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card>
        <CardHeader title="Capital Ledger" />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-line bg-subtle/60 text-ink-secondary">
              <tr>
                <th className="px-4 py-2.5 font-medium">Date</th>
                <th className="px-4 py-2.5 font-medium">Type</th>
                <th className="px-4 py-2.5 font-medium">Direction</th>
                <th className="px-4 py-2.5 font-medium text-right">Amount</th>
                <th className="px-4 py-2.5 font-medium">Description</th>
                <th className="px-4 py-2.5 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {(!data?.transactions || data.transactions.length === 0) && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-ink-muted">No capital entries recorded yet.</td></tr>
              )}
              {data?.transactions?.map((t: any) => (
                <tr key={t.id} className="hover:bg-subtle/40">
                  <td className="px-4 py-2.5 whitespace-nowrap text-ink-secondary">{formatDateShort(t.tx_date)}</td>
                  <td className="px-4 py-2.5 font-medium text-ink uppercase">
                    {t.tx_type.replace(/_/g, ' ')}
                    {t.is_synthetic === 1 && <Badge tone="warn" className="ml-2">Demo</Badge>}
                  </td>
                  <td className="px-4 py-2.5"><Badge tone={t.direction === 'IN' ? 'profit' : t.direction === 'OUT' ? 'loss' : 'neutral'}>{t.direction}</Badge></td>
                  <td className="num px-4 py-2.5 text-right font-medium text-ink">{formatINR(t.amount)}</td>
                  <td className="px-4 py-2.5 text-ink-secondary">{t.description || '—'}</td>
                  <td className="px-4 py-2.5 text-right">
                    <Button variant="ghost" size="sm" onClick={() => handleDelete(t.id)}><Trash2 className="h-3.5 w-3.5 text-loss" /></Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

