import React from 'react';
import { Download, Printer, AlertCircle } from 'lucide-react';
import { downloadExport, buildDateQuery } from '@/services/api';
import { useApp } from '@/contexts/AppContext';
import { Card, CardHeader, Button } from '@/components/ui/Primitives';

const EXPORT_ITEMS = [
  { key: 'trades', title: 'Complete Trade History', desc: 'FIFO matched trade lots with gross P&L, allocated charges, net P&L, and accuracy labels.' },
  { key: 'daily_pnl', title: 'Daily Profit & Loss Report', desc: 'Date-wise executions, wins, losses, brokerage, taxes, and net realised P&L (IST).' },
  { key: 'monthly_pnl', title: 'Monthly / Period P&L Summary', desc: 'Filtered using the global date range selector (supports Indian FY Apr 1 – Mar 31).' },
  { key: 'charges', title: 'Charges & Brokerage Statement', desc: 'Itemized brokerage, STT, GST, exchange charges, SEBI fees, and stamp duty.' },
  { key: 'capital', title: 'Capital Ledger', desc: 'Initial capital, deposits, withdrawals, adjustments, and balance snapshots.' },
  { key: 'journal', title: 'Trading Journal Export', desc: 'Private notes, strategies, mistakes, emotions, and lessons learned.' },
];

export function ReportsPage() {
  const { dateFilter } = useApp();
  const dateQ = buildDateQuery(dateFilter);

  const exportUrl = (key: string, format: 'csv' | 'xlsx') => {
    const sep = dateQ ? '&' : '?';
    return `/exports/${key}${dateQ}${sep}format=${format}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-2 rounded-lg border border-warn/30 bg-warn-soft px-4 py-3 text-xs text-warn">
        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
        <span>
          <strong>Personal tracking reports only.</strong> Exports include methodology metadata and actual/allocated charge labels, and must NOT be treated as official broker statements or certified tax documents.
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {EXPORT_ITEMS.map((item) => (
          <Card key={item.key}>
            <CardHeader title={item.title} subtitle={item.desc} />
            <div className="flex flex-wrap gap-2 p-4">
              <Button variant="secondary" size="sm" onClick={() => downloadExport(exportUrl(item.key, 'csv'), `tradeledger_${item.key}.csv`)}>
                <Download className="h-3.5 w-3.5" /> Export CSV
              </Button>
              <Button variant="secondary" size="sm" onClick={() => downloadExport(exportUrl(item.key, 'xlsx'), `tradeledger_${item.key}.xlsx`)}>
                <Download className="h-3.5 w-3.5" /> Export Excel (XLSX)
              </Button>
            </div>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader
          title="Printable PDF Summary"
          subtitle="Use browser print-to-PDF on any page (Overview, Profit & Loss, Charges, Calendar) for a clean formatted PDF copy."
        />
        <div className="p-4">
          <Button variant="secondary" onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Print / Save Current View as PDF
          </Button>
        </div>
      </Card>
    </div>
  );
}

