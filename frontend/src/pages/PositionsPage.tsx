import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Layers, Info } from 'lucide-react';
import { apiRequest } from '@/services/api';
import { Card, CardHeader, Button, Input, Badge, EmptyState } from '@/components/ui/Primitives';
import { formatINR, formatDateShort, formatTimestampIST, formatQty, pnlColorClass } from '@/utils/format';

export function PositionsPage() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['positions'],
    queryFn: () => apiRequest('/positions'),
  });
  const [priceInputs, setPriceInputs] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const savePrice = async (contractId: string) => {
    const val = Number(priceInputs[contractId]);
    if (!Number.isFinite(val) || val < 0) return;
    setSavingId(contractId);
    try {
      await apiRequest(`/positions/${contractId}/price`, {
        method: 'POST',
        body: JSON.stringify({ price: val }),
      });
      setPriceInputs((p) => ({ ...p, [contractId]: '' }));
      qc.invalidateQueries({ queryKey: ['positions'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    } finally {
      setSavingId(null);
    }
  };

  if (isLoading) return <Card className="p-8 text-center text-xs text-ink-muted">Loading open positions...</Card>;

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-lg border border-line bg-surface px-4 py-3 text-xs text-ink-secondary">
        <Info className="h-4 w-4 shrink-0 mt-0.5 text-accent" />
        <span>
          TradeLedger v1 does not use live paid market data APIs. Enter the latest available market price manually to compute unrealised P&amp;L. Missing prices are shown honestly as <strong>Unavailable</strong>.
        </span>
      </div>

      {!data?.positions || data.positions.length === 0 ? (
        <EmptyState
          icon={<Layers className="h-5 w-5" />}
          title="No open positions"
          description="All reconstructed contracts are currently flat, or no reports have been imported yet."
        />
      ) : (
        <Card>
          <CardHeader title="Reconstructed Open Positions" subtitle={`${data.positions.length} active open lot(s)`} />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-line bg-subtle/60 text-ink-secondary">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Contract</th>
                  <th className="px-4 py-2.5 font-medium">Dir</th>
                  <th className="px-4 py-2.5 font-medium text-right">Open Qty</th>
                  <th className="px-4 py-2.5 font-medium text-right">Avg Entry</th>
                  <th className="px-4 py-2.5 font-medium text-right">Latest Price</th>
                  <th className="px-4 py-2.5 font-medium text-right">Unrealised P&amp;L</th>
                  <th className="px-4 py-2.5 font-medium">Opened / Expiry</th>
                  <th className="px-4 py-2.5 font-medium text-right">Update Manual Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.positions.map((pos: any) => (
                  <tr key={pos.id} className="hover:bg-subtle/40">
                    <td className="px-4 py-3 font-medium text-ink whitespace-nowrap">
                      {pos.trading_symbol}
                      {pos.is_synthetic === 1 && <Badge tone="warn" className="ml-2">Demo</Badge>}
                    </td>
                    <td className="px-4 py-3"><Badge tone={pos.direction === 'LONG' ? 'accent' : 'neutral'}>{pos.direction}</Badge></td>
                    <td className="num px-4 py-3 text-right">{formatQty(pos.open_quantity)}</td>
                    <td className="num px-4 py-3 text-right">{formatINR(pos.avg_entry_price)}</td>
                    <td className="num px-4 py-3 text-right">
                      {pos.latest_price ? (
                        <div>
                          <div className="font-medium text-ink">{formatINR(pos.latest_price)}</div>
                          <div className="text-[10px] text-ink-muted">{formatTimestampIST(pos.latest_price_at)}</div>
                        </div>
                      ) : (
                        <Badge tone="neutral">Unavailable</Badge>
                      )}
                    </td>
                    <td className={`num px-4 py-3 text-right font-semibold ${pos.unrealised_pnl !== null ? pnlColorClass(pos.unrealised_pnl) : 'text-ink-muted'}`}>
                      {pos.unrealised_pnl !== null ? formatINR(pos.unrealised_pnl, true) : 'Unavailable'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-ink-secondary">
                      <div>In: {formatDateShort(pos.opened_date)}</div>
                      <div className="text-[10px] text-ink-muted">Exp: {pos.expiry_date ? formatDateShort(pos.expiry_date) : '—'}</div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Input
                          type="number"
                          step="0.05"
                          min="0"
                          placeholder="LTP ₹"
                          className="w-24 py-1 text-xs"
                          value={priceInputs[pos.contract_id] ?? ''}
                          onChange={(e) => setPriceInputs((p) => ({ ...p, [pos.contract_id]: e.target.value }))}
                        />
                        <Button size="sm" disabled={savingId === pos.contract_id} onClick={() => savePrice(pos.contract_id)}>
                          Save
                        </Button>
                      </div>
                    </td>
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

