import React, { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldAlert, CheckCircle2, AlertTriangle } from 'lucide-react';
import { apiRequest } from '@/services/api';
import { Card, CardHeader, Button, Input } from '@/components/ui/Primitives';

export function RiskPage() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['risk'],
    queryFn: () => apiRequest('/risk'),
  });

  const [form, setForm] = useState({
    maxDailyLoss: '',
    maxWeeklyLoss: '',
    maxMonthlyLoss: '',
    maxTradesPerDay: '',
    maxCapitalAllocation: '',
    monthlyProfitTarget: '',
  });
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);

  useEffect(() => {
    if (data?.limits) {
      const l = data.limits;
      setForm({
        maxDailyLoss: l.max_daily_loss ?? '',
        maxWeeklyLoss: l.max_weekly_loss ?? '',
        maxMonthlyLoss: l.max_monthly_loss ?? '',
        maxTradesPerDay: l.max_trades_per_day != null ? String(l.max_trades_per_day) : '',
        maxCapitalAllocation: l.max_capital_allocation ?? '',
        monthlyProfitTarget: l.monthly_profit_target ?? '',
      });
    }
  }, [data]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(false);
    try {
      const toOptNum = (v: string) => (v.trim() === '' ? null : Number(v));
      await apiRequest('/risk', {
        method: 'PUT',
        body: JSON.stringify({
          maxDailyLoss: toOptNum(form.maxDailyLoss),
          maxWeeklyLoss: toOptNum(form.maxWeeklyLoss),
          maxMonthlyLoss: toOptNum(form.maxMonthlyLoss),
          maxTradesPerDay: form.maxTradesPerDay.trim() === '' ? null : Math.round(Number(form.maxTradesPerDay)),
          maxCapitalAllocation: toOptNum(form.maxCapitalAllocation),
          monthlyProfitTarget: toOptNum(form.monthlyProfitTarget),
        }),
      });
      setSavedMsg(true);
      qc.invalidateQueries({ queryKey: ['risk'] });
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return <Card className="p-8 text-center text-xs text-ink-muted">Loading risk rules...</Card>;

  const breaches = data?.breaches || [];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Personal Risk Limits"
          subtitle="Historical monitoring only — TradeLedger never places, modifies, or closes trades."
        />
        <form onSubmit={handleSave} className="p-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
            <div><label className="mb-1 block text-ink-secondary">Max Daily Loss (₹)</label><Input type="number" step="0.01" min="0" placeholder="e.g. 1000" value={form.maxDailyLoss} onChange={(e) => setForm({ ...form, maxDailyLoss: e.target.value })} /></div>
            <div><label className="mb-1 block text-ink-secondary">Max Weekly Loss (₹)</label><Input type="number" step="0.01" min="0" placeholder="e.g. 3000" value={form.maxWeeklyLoss} onChange={(e) => setForm({ ...form, maxWeeklyLoss: e.target.value })} /></div>
            <div><label className="mb-1 block text-ink-secondary">Max Monthly Loss (₹)</label><Input type="number" step="0.01" min="0" placeholder="e.g. 10000" value={form.maxMonthlyLoss} onChange={(e) => setForm({ ...form, maxMonthlyLoss: e.target.value })} /></div>
            <div><label className="mb-1 block text-ink-secondary">Max Trades / Day</label><Input type="number" min="1" step="1" placeholder="e.g. 4" value={form.maxTradesPerDay} onChange={(e) => setForm({ ...form, maxTradesPerDay: e.target.value })} /></div>
            <div><label className="mb-1 block text-ink-secondary">Max Capital Allocation (₹)</label><Input type="number" step="0.01" min="0" placeholder="e.g. 100000" value={form.maxCapitalAllocation} onChange={(e) => setForm({ ...form, maxCapitalAllocation: e.target.value })} /></div>
            <div><label className="mb-1 block text-ink-secondary">Monthly Profit Target (₹)</label><Input type="number" step="0.01" min="0" placeholder="e.g. 8000" value={form.monthlyProfitTarget} onChange={(e) => setForm({ ...form, monthlyProfitTarget: e.target.value })} /></div>
          </div>
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save Risk Limits'}</Button>
            {savedMsg && <span className="text-xs text-profit">Saved &amp; re-evaluated!</span>}
          </div>
        </form>
      </Card>

      <Card>
        <CardHeader title="Historical Limit Checks" subtitle="Evaluated against actual net realised P&L after charges" />
        <div className="p-4 space-y-2.5">
          {breaches.length === 0 ? (
            <div className="flex items-center gap-2 rounded-md border border-profit/30 bg-profit-soft px-3 py-3 text-xs text-profit">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>No historical risk limit breaches detected in your imported records.</span>
            </div>
          ) : (
            breaches.map((b: any, idx: number) => (
              <div
                key={idx}
                className={`flex items-start gap-2.5 rounded-md border px-3 py-3 text-xs ${
                  b.severity === 'positive'
                    ? 'border-profit/30 bg-profit-soft text-profit'
                    : 'border-loss/30 bg-loss-soft text-loss'
                }`}
              >
                {b.severity === 'positive' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="font-semibold">{b.message}</div>
                  <div className="mt-0.5 opacity-80">
                    Period: {b.period} · Limit: {b.limit} · Actual: {b.actual}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}

