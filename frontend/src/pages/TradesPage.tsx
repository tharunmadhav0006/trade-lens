import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, Download, FileCode, ChevronLeft, ChevronRight, ArrowUpDown } from 'lucide-react';
import { apiRequest, buildDateQuery, downloadExport } from '@/services/api';
import { useApp } from '@/contexts/AppContext';
import {
  Card, Button, Input, Select, Badge, ChargeAccuracyBadge, Modal,
} from '@/components/ui/Primitives';
import { formatINR, formatDateShort, formatQty, formatDuration, pnlColorClass } from '@/utils/format';

export function TradesPage() {
  const { dateFilter } = useApp();
  const [search, setSearch] = useState('');
  const [instrument, setInstrument] = useState('ALL');
  const [outcome, setOutcome] = useState('ALL');
  const [optionType, setOptionType] = useState('ALL');
  const [direction, setDirection] = useState('ALL');
  const [sortBy, setSortBy] = useState('exit_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [selectedTrade, setSelectedTrade] = useState<any | null>(null);
  const [sourceModal, setSourceModal] = useState<any | null>(null);

  const dateQ = buildDateQuery(dateFilter);
  const params = new URLSearchParams(dateQ.replace(/^\?/, ''));
  if (search) params.set('search', search);
  if (instrument !== 'ALL') params.set('instrument', instrument);
  if (outcome !== 'ALL') params.set('outcome', outcome);
  if (optionType !== 'ALL') params.set('optionType', optionType);
  if (direction !== 'ALL') params.set('direction', direction);
  params.set('sortBy', sortBy);
  params.set('sortDir', sortDir);
  params.set('page', String(page));
  params.set('limit', '25');

  const { data, isLoading } = useQuery({
    queryKey: ['trades', params.toString()],
    queryFn: () => apiRequest(`/trades?${params.toString()}`),
  });

  const handleSort = (col: string) => {
    if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortBy(col); setSortDir('desc'); }
  };

  const openSourceRecord = async (sourceRecordId: string) => {
    const rec = await apiRequest(`/trades/source-record/${sourceRecordId}`);
    setSourceModal(rec);
  };

  return (
    <div className="space-y-4">
      <Card className="p-3 sm:p-4">
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-6">
          <div className="relative col-span-2">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
            <Input
              placeholder="Search symbol..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              className="pl-9"
            />
          </div>
          <Select value={instrument} onChange={(e) => { setInstrument(e.target.value); setPage(1); }}>
            <option value="ALL">All Instruments</option>
            {data?.instruments?.map((sym: string) => <option key={sym} value={sym}>{sym}</option>)}
          </Select>
          <Select value={outcome} onChange={(e) => { setOutcome(e.target.value); setPage(1); }}>
            <option value="ALL">All Outcomes</option>
            <option value="WIN">Winning</option>
            <option value="LOSS">Losing</option>
            <option value="BREAKEVEN">Breakeven</option>
          </Select>
          <Select value={optionType} onChange={(e) => { setOptionType(e.target.value); setPage(1); }}>
            <option value="ALL">CE / PE / FUT</option>
            <option value="CE">CE</option>
            <option value="PE">PE</option>
            <option value="FUT">FUT</option>
          </Select>
          <div className="flex min-w-0 gap-1.5 sm:gap-2">
            <Select className="min-w-0 flex-1" value={direction} onChange={(e) => { setDirection(e.target.value); setPage(1); }}>
              <option value="ALL">Long &amp; Short</option>
              <option value="LONG">Long</option>
              <option value="SHORT">Short</option>
            </Select>
            <Button
              variant="secondary"
              size="sm"
              className="shrink-0"
              onClick={() => downloadExport(`/exports/trades${dateQ}&format=csv`, 'tradeledger_trades.csv')}
              title="Export CSV"
              aria-label="Export CSV"
            >
              <Download className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </Card>

      <Card>
        {/* Mobile-friendly card list — zero sideways scrolling needed on any phone */}
        <div className="divide-y divide-line sm:hidden">
          {isLoading && (
            <div className="px-4 py-8 text-center text-xs text-ink-muted">Loading trades...</div>
          )}
          {!isLoading && (!data?.trades || data.trades.length === 0) && (
            <div className="px-4 py-8 text-center text-xs text-ink-muted">No matched trades match the current filters.</div>
          )}
          {data?.trades?.map((t: any) => (
            <button
              key={`m-${t.id}`}
              type="button"
              onClick={() => setSelectedTrade(t)}
              className="flex w-full items-center justify-between gap-2.5 px-3.5 py-3 text-left text-xs hover:bg-subtle/40 active:bg-subtle/60"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-ink">{t.trading_symbol}</div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-ink-muted">
                  <span>{formatDateShort(t.exit_date)}</span>
                  <span>·</span>
                  <Badge tone={t.direction === 'LONG' ? 'accent' : 'neutral'} className="px-1 py-0 text-[9px]">{t.direction}</Badge>
                  <span>Qty {formatQty(t.quantity)}</span>
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className={`num text-sm font-semibold ${pnlColorClass(t.net_pnl)}`}>{formatINR(t.net_pnl, true)}</div>
                <div className="num text-[10px] text-ink-muted">Chg {formatINR(t.allocated_charges)}</div>
              </div>
            </button>
          ))}
        </div>

        {/* Tablet & Desktop full table */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-line bg-subtle/60 text-ink-secondary">
              <tr>
                <th className="px-3 py-2.5 font-medium cursor-pointer" onClick={() => handleSort('exit_date')}>
                  <span className="inline-flex items-center gap-1">Exit Date <ArrowUpDown className="h-3 w-3" /></span>
                </th>
                <th className="px-3 py-2.5 font-medium cursor-pointer" onClick={() => handleSort('trading_symbol')}>
                  Contract
                </th>
                <th className="px-3 py-2.5 font-medium">Type</th>
                <th className="px-3 py-2.5 font-medium">Dir</th>
                <th className="px-3 py-2.5 font-medium text-right cursor-pointer" onClick={() => handleSort('quantity')}>Qty</th>
                <th className="px-3 py-2.5 font-medium text-right">Entry</th>
                <th className="px-3 py-2.5 font-medium text-right">Exit</th>
                <th className="px-3 py-2.5 font-medium text-right cursor-pointer" onClick={() => handleSort('gross_pnl')}>Gross P&amp;L</th>
                <th className="px-3 py-2.5 font-medium text-right">Charges</th>
                <th className="px-3 py-2.5 font-medium text-right cursor-pointer" onClick={() => handleSort('net_pnl')}>Net P&amp;L</th>
                <th className="px-3 py-2.5 font-medium">Charge Src</th>
                <th className="px-3 py-2.5 font-medium text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {isLoading && (
                <tr><td colSpan={12} className="px-4 py-8 text-center text-ink-muted">Loading trades...</td></tr>
              )}
              {!isLoading && (!data?.trades || data.trades.length === 0) && (
                <tr><td colSpan={12} className="px-4 py-8 text-center text-ink-muted">No matched trades match the current filters.</td></tr>
              )}
              {data?.trades?.map((t: any) => (
                <tr key={t.id} className="hover:bg-subtle/40">
                  <td className="px-3 py-2.5 whitespace-nowrap text-ink-secondary">
                    {formatDateShort(t.exit_date)}
                    {t.is_overnight === 1 && <Badge tone="neutral" className="ml-1.5">ON</Badge>}
                  </td>
                  <td className="px-3 py-2.5 font-medium text-ink whitespace-nowrap">
                    {t.trading_symbol}
                    {t.is_synthetic === 1 && <Badge tone="warn" className="ml-1.5">Demo</Badge>}
                  </td>
                  <td className="px-3 py-2.5 text-ink-secondary">{t.option_type}</td>
                  <td className="px-3 py-2.5"><Badge tone={t.direction === 'LONG' ? 'accent' : 'neutral'}>{t.direction}</Badge></td>
                  <td className="num px-3 py-2.5 text-right">{formatQty(t.quantity)}</td>
                  <td className="num px-3 py-2.5 text-right">{formatINR(t.entry_price)}</td>
                  <td className="num px-3 py-2.5 text-right">{formatINR(t.exit_price)}</td>
                  <td className={`num px-3 py-2.5 text-right font-medium ${pnlColorClass(t.gross_pnl)}`}>{formatINR(t.gross_pnl, true)}</td>
                  <td className="num px-3 py-2.5 text-right text-ink-secondary">{formatINR(t.allocated_charges)}</td>
                  <td className={`num px-3 py-2.5 text-right font-semibold ${pnlColorClass(t.net_pnl)}`}>{formatINR(t.net_pnl, true)}</td>
                  <td className="px-3 py-2.5"><ChargeAccuracyBadge accuracy={t.charge_accuracy} /></td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">
                    <Button variant="ghost" size="sm" onClick={() => setSelectedTrade(t)}>Inspect</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-2 border-t border-line px-3.5 py-3 text-xs text-ink-secondary sm:flex-row sm:items-center sm:justify-between sm:px-4">
          <span>Showing {data?.trades?.length || 0} of {data?.total || 0} matched lots</span>
          <div className="flex items-center justify-between gap-2 sm:justify-end">
            <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <span>Page {page} / {data?.totalPages || 1}</span>
            <Button variant="secondary" size="sm" disabled={page >= (data?.totalPages || 1)} onClick={() => setPage((p) => p + 1)}>
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </Card>

      <Modal open={Boolean(selectedTrade)} onClose={() => setSelectedTrade(null)} title={selectedTrade?.trading_symbol || 'Trade Details'}>
        {selectedTrade && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div><span className="text-ink-muted">Exchange / Segment</span><div className="font-medium text-ink">{selectedTrade.exchange} · {selectedTrade.segment}</div></div>
              <div><span className="text-ink-muted">Direction</span><div className="font-medium text-ink">{selectedTrade.direction}</div></div>
              <div><span className="text-ink-muted">Holding Duration</span><div className="font-medium text-ink">{formatDuration(selectedTrade.holding_seconds)}</div></div>
              <div><span className="text-ink-muted">Entry Date</span><div className="font-medium text-ink">{formatDateShort(selectedTrade.entry_date)}</div></div>
              <div><span className="text-ink-muted">Exit / Realised Date</span><div className="font-medium text-ink">{formatDateShort(selectedTrade.exit_date)}</div></div>
              <div><span className="text-ink-muted">Expiry / Strike</span><div className="font-medium text-ink">{selectedTrade.expiry_date || '—'} {selectedTrade.strike_price ? `/ ${selectedTrade.strike_price}` : ''}</div></div>
              <div><span className="text-ink-muted">Entry Order ID</span><div className="font-mono text-ink">{selectedTrade.entry_order_id || '—'}</div></div>
              <div><span className="text-ink-muted">Entry Trade ID</span><div className="font-mono text-ink">{selectedTrade.entry_trade_id || '—'}</div></div>
              <div><span className="text-ink-muted">Exit Trade ID</span><div className="font-mono text-ink">{selectedTrade.exit_trade_id || '—'}</div></div>
              <div><span className="text-ink-muted">Gross P&amp;L</span><div className={`num font-semibold ${pnlColorClass(selectedTrade.gross_pnl)}`}>{formatINR(selectedTrade.gross_pnl, true)}</div></div>
              <div><span className="text-ink-muted">Allocated Charges</span><div className="num font-medium text-ink">{formatINR(selectedTrade.allocated_charges)}</div></div>
              <div><span className="text-ink-muted">Net P&amp;L</span><div className={`num font-semibold ${pnlColorClass(selectedTrade.net_pnl)}`}>{formatINR(selectedTrade.net_pnl, true)}</div></div>
            </div>
            {(selectedTrade.entry_source_record_id || selectedTrade.exit_source_record_id) && (
              <div className="flex flex-wrap gap-2 pt-3 border-t border-line">
                {selectedTrade.entry_source_record_id && (
                  <Button variant="secondary" size="sm" onClick={() => openSourceRecord(selectedTrade.entry_source_record_id)}>
                    <FileCode className="h-3.5 w-3.5" /> View Entry Raw Row
                  </Button>
                )}
                {selectedTrade.exit_source_record_id && (
                  <Button variant="secondary" size="sm" onClick={() => openSourceRecord(selectedTrade.exit_source_record_id)}>
                    <FileCode className="h-3.5 w-3.5" /> View Exit Raw Row
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal open={Boolean(sourceModal)} onClose={() => setSourceModal(null)} title="Original Imported Source Record">
        {sourceModal && (
          <div className="space-y-3 text-xs">
            <div className="text-ink-secondary">
              File: <strong className="text-ink">{sourceModal.original_name || 'N/A'}</strong> · Row #{sourceModal.row_number}
            </div>
            <pre className="overflow-x-auto rounded-md border border-line bg-canvas p-3 font-mono text-[11px] text-ink">
              {JSON.stringify(sourceModal.raw, null, 2)}
            </pre>
          </div>
        )}
      </Modal>
    </div>
  );
}

