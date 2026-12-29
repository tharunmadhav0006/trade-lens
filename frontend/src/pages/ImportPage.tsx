import React, { useState, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Upload, FileSpreadsheet, AlertTriangle, CheckCircle2, Trash2, Info, Sparkles, ArrowRight,
} from 'lucide-react';
import { apiRequest } from '@/services/api';
import { useApp } from '@/contexts/AppContext';
import { Card, CardHeader, Button, Badge, Select, Input } from '@/components/ui/Primitives';
import { formatTimestampIST } from '@/utils/format';

const REPORT_TYPES = [
  { value: 'trade_book', label: 'Trade Book (Executions)' },
  { value: 'contract_note', label: 'Contract Note (Executions + Charges)' },
  { value: 'funds_statement', label: 'Funds Statement (Deposits/Withdrawals)' },
  { value: 'charges_statement', label: 'Brokerage & Charges Statement' },
  { value: 'fno_pnl', label: 'F&O P&L Statement (Reconciliation)' },
  { value: 'positions', label: 'Positions Report' },
];

export function ImportPage() {
  const { refreshAuth, setDateFilter } = useApp();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [dragActive, setDragActive] = useState(false);
  const [brokerName, setBrokerName] = useState('Groww');
  const [reportTypeOverride, setReportTypeOverride] = useState('');
  const [uploading, setUploading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<any | null>(null);
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({});
  const [saveMappingName, setSaveMappingName] = useState('');
  const [commitResult, setCommitResult] = useState<any | null>(null);

  const { data: historyData, refetch: refetchHistory } = useQuery({
    queryKey: ['import-history'],
    queryFn: () => apiRequest('/imports/history'),
  });

  const handleFile = async (file: File) => {
    setError(null);
    setCommitResult(null);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('brokerName', brokerName);
      if (reportTypeOverride) fd.append('reportType', reportTypeOverride);
      const res = await apiRequest('/imports/preview', { method: 'POST', body: fd });
      setPreview(res);
      setColumnMapping(res.suggestedMapping || {});
    } catch (err: any) {
      setError(err?.message || 'Failed to parse uploaded file.');
    } finally {
      setUploading(false);
    }
  };

  const handleCommit = async () => {
    if (!preview) return;
    setError(null);
    setCommitting(true);
    try {
      const res = await apiRequest(`/imports/${preview.batchId}/commit`, {
        method: 'POST',
        body: JSON.stringify({
          reportType: preview.reportType,
          columnMapping,
          saveMappingName: saveMappingName.trim() || undefined,
        }),
      });
      setCommitResult(res);
      setPreview(null);
      setSaveMappingName('');
      // Reset global date filter to All Time so newly imported historical data is immediately visible everywhere
      setDateFilter({ preset: 'all', startDate: '', endDate: '' });
      await refreshAuth();
      refetchHistory();
      await qc.invalidateQueries();
      await qc.refetchQueries();
      // Automatically bring the user to the Overview dashboard when new data was imported
      if (res.insertedRows > 0) {
        navigate('/');
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to commit import.');
    } finally {
      setCommitting(false);
    }
  };

  const handleDeleteBatch = async (batchId: string) => {
    if (!window.confirm('Delete this import batch and recalculate all dependent P&L, equity, and positions?')) return;
    await apiRequest(`/imports/${batchId}`, { method: 'DELETE' });
    await refreshAuth();
    refetchHistory();
    qc.invalidateQueries();
  };

  const handleLoadDemo = async () => {
    setError(null);
    try {
      await apiRequest('/auth/load-synthetic-demo', { method: 'POST' });
      await refreshAuth();
      refetchHistory();
      qc.invalidateQueries();
    } catch (err: any) {
      setError(err?.message || 'Could not load synthetic data.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Honest Groww Adapter Notice */}
      <div className="flex items-start gap-3 rounded-lg border border-warn/30 bg-warn-soft px-4 py-3 text-xs text-warn">
        <Info className="h-4 w-4 mt-0.5 shrink-0" />
        <div>
          <strong>Groww adapter status: XLSX P&amp;L statements verified</strong> (F&amp;O &amp; Stocks `.xlsx` exports auto-detect paired trades and exact summary charges with ₹0.00 reconciliation check). Groww PDF contract notes and standalone CSV trade books still use the generic mapper until real samples are tested.
        </div>
      </div>

      {/* Upload Box */}
      <Card>
        <CardHeader
          title="Upload Trading Reports"
          subtitle="Supports CSV, XLSX (and PDF text extraction foundation). Max 15 MB per file."
          action={
            <Button variant="secondary" size="sm" onClick={handleLoadDemo}>
              <Sparkles className="h-3.5 w-3.5" /> Load Synthetic Demo
            </Button>
          }
        />
        <div className="p-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-secondary">Broker Adapter</label>
              <Select value={brokerName} onChange={(e) => setBrokerName(e.target.value)}>
                <option value="Groww">Groww (Generic Adapter — Unverified)</option>
                <option value="Generic">Generic CSV / Excel</option>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-secondary">Report Category (Auto-detect or override)</label>
              <Select value={reportTypeOverride} onChange={(e) => setReportTypeOverride(e.target.value)}>
                <option value="">Auto-detect from headers</option>
                {REPORT_TYPES.map((rt) => (
                  <option key={rt.value} value={rt.value}>{rt.label}</option>
                ))}
              </Select>
            </div>
          </div>

          <div
            onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const f = e.dataTransfer.files?.[0];
              if (f) handleFile(f);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`cursor-pointer rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors ${
              dragActive ? 'border-accent bg-accent-soft' : 'border-line bg-canvas hover:border-accent/60'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls,.pdf,.txt"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
                e.target.value = '';
              }}
            />
            <Upload className="mx-auto h-7 w-7 text-ink-muted" />
            <p className="mt-2 text-sm font-medium text-ink">
              {uploading ? 'Parsing report...' : 'Drop your report here or click to browse'}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              Files are hashed (SHA-256) and stored privately outside public directories. Duplicate rows are automatically detected.
            </p>
          </div>

          {error && (
            <div className="rounded-md border border-loss/30 bg-loss-soft px-3 py-2 text-xs text-loss">
              {error}
            </div>
          )}
        </div>
      </Card>

      {/* Preview & Column Mapping */}
      {preview && (
        <Card>
          <CardHeader
            title={`Import Preview — ${preview.originalName}`}
            subtitle={`${preview.totalRows} rows detected · Parser: ${preview.parserName} · Report Type: ${preview.reportType}`}
            action={<Button variant="ghost" size="sm" onClick={() => setPreview(null)}>Cancel</Button>}
          />
          <div className="p-4 space-y-4">
            {preview.isDuplicateFile && (
              <div className="flex items-start gap-2 rounded-md border border-warn/30 bg-warn-soft px-3 py-2 text-xs text-warn">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{preview.duplicateFileWarning}</span>
              </div>
            )}

            {preview.warnings?.map((w: string, i: number) => (
              <div key={i} className="rounded-md border border-line bg-subtle px-3 py-2 text-xs text-ink-secondary">
                {w}
              </div>
            ))}

            {/* Verified Groww Summary Card OR Manual Column Mapper */}
            {preview.growwSummary ? (
              <div className="rounded-lg border border-profit/40 bg-profit-soft p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-profit">
                    Verified Groww Statement Detected — Ready to Import (No manual mapping needed!)
                  </div>
                  <Badge tone="profit">Verified</Badge>
                </div>
                <div className="text-ink-secondary">{preview.growwSummary.statementTitle}</div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div className="rounded-md border border-line bg-surface p-2.5">
                    <div className="text-[11px] text-ink-muted">Paired Trades Found</div>
                    <div className="num text-base font-semibold text-ink">{preview.growwSummary.tradesCount}</div>
                  </div>
                  <div className="rounded-md border border-line bg-surface p-2.5">
                    <div className="text-[11px] text-ink-muted">Groww Realised P&amp;L</div>
                    <div className={`num text-base font-semibold ${Number(preview.growwSummary.reportedGrossPnl) >= 0 ? 'text-profit' : 'text-loss'}`}>
                      ₹{Number(preview.growwSummary.reportedGrossPnl).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                  <div className="rounded-md border border-line bg-surface p-2.5">
                    <div className="text-[11px] text-ink-muted">Exact Total Charges</div>
                    <div className="num text-base font-semibold text-loss">
                      ₹{Number(preview.growwSummary.reportedTotalCharges).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                </div>
                {preview.growwSummary.charges?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {preview.growwSummary.charges.map((ch: any) => (
                      <Badge key={ch.category} tone="neutral">
                        {ch.label}: ₹{Number(ch.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Column Mapping (adjust any uncertain mapping)
                </h4>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {[...preview.requiredFields, ...preview.optionalFields].map((field: string) => {
                    const isReq = preview.requiredFields.includes(field);
                    return (
                      <div key={field}>
                        <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-ink-secondary">
                          <span>{field.replace(/_/g, ' ')}</span>
                          {isReq && <span className="text-loss">*</span>}
                        </label>
                        <Select
                          value={columnMapping[field] || ''}
                          onChange={(e) =>
                            setColumnMapping((prev) => ({
                              ...prev,
                              [field]: e.target.value,
                            }))
                          }
                        >
                          <option value="">— Not mapped —</option>
                          {preview.headers.map((h: string) => (
                            <option key={h} value={h}>{h}</option>
                          ))}
                        </Select>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Sample rows */}
            {preview.sampleRows?.length > 0 && (
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Sample Rows (first {preview.sampleRows.length})
                </h4>
                <div className="overflow-x-auto rounded-md border border-line">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-subtle text-ink-secondary">
                      <tr>
                        {preview.headers.map((h: string) => (
                          <th key={h} className="px-3 py-2 font-medium whitespace-nowrap">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {preview.sampleRows.map((row: Record<string, any>, idx: number) => (
                        <tr key={idx}>
                          {preview.headers.map((h: string) => (
                            <td key={h} className="px-3 py-1.5 whitespace-nowrap text-ink">{String(row[h] ?? '')}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-end justify-between gap-3 pt-2 border-t border-line">
              <div className="w-full sm:w-72">
                <label className="mb-1 block text-[11px] text-ink-muted">Save mapping preset (optional)</label>
                <Input
                  placeholder="e.g. Groww F&O Trade Book v1"
                  value={saveMappingName}
                  onChange={(e) => setSaveMappingName(e.target.value)}
                />
              </div>
              <Button onClick={handleCommit} disabled={committing} size="lg">
                <CheckCircle2 className="h-4 w-4" />
                {committing ? 'Importing & Recalculating...' : `Confirm & Import ${preview.totalRows} Rows`}
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Import Result Summary */}
      {commitResult && (
        <Card className="border-profit/40">
          <CardHeader
            title="Import Complete"
            subtitle={`Batch ${commitResult.batchId.slice(0, 8)} · ${commitResult.reportType}`}
          />
          <div className="p-4 space-y-3">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-md bg-subtle p-3">
                <div className="text-[11px] text-ink-muted">Inserted</div>
                <div className="num text-lg font-semibold text-profit">{commitResult.insertedRows}</div>
              </div>
              <div className="rounded-md bg-subtle p-3">
                <div className="text-[11px] text-ink-muted">Duplicates Skipped</div>
                <div className="num text-lg font-semibold text-warn">{commitResult.duplicateRows}</div>
              </div>
              <div className="rounded-md bg-subtle p-3">
                <div className="text-[11px] text-ink-muted">Failed Rows</div>
                <div className="num text-lg font-semibold text-loss">{commitResult.failedRows}</div>
              </div>
              <div className="rounded-md bg-subtle p-3">
                <div className="text-[11px] text-ink-muted">Reconciled</div>
                <div className="num text-lg font-semibold text-ink">{commitResult.reconciliationCount}</div>
              </div>
            </div>
            {commitResult.errors?.length > 0 && (
              <div className="rounded-md border border-loss/30 bg-loss-soft p-3 text-xs">
                <div className="font-semibold text-loss mb-1">Failed Row Details</div>
                <ul className="space-y-1 text-ink-secondary">
                  {commitResult.errors.map((e: any, i: number) => (
                    <li key={i}>Row {e.rowNumber}: {e.message}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-line">
              <Button onClick={() => navigate('/')}>
                View Updated Dashboard <ArrowRight className="h-3.5 w-3.5" />
              </Button>
              <Button variant="secondary" onClick={() => navigate('/pnl')}>
                Profit &amp; Loss
              </Button>
              <Button variant="secondary" onClick={() => navigate('/trades')}>
                Trade History
              </Button>
              <Button variant="secondary" onClick={() => navigate('/calendar')}>
                Trading Calendar
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Import History */}
      <Card>
        <CardHeader title="Import History" subtitle="Deleting any batch safely recalculates all derived summaries" />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-line bg-subtle/60 text-ink-secondary">
              <tr>
                <th className="px-4 py-2.5 font-medium">Imported At</th>
                <th className="px-4 py-2.5 font-medium">File / Source</th>
                <th className="px-4 py-2.5 font-medium">Type</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium text-right">Inserted</th>
                <th className="px-4 py-2.5 font-medium text-right">Duplicates</th>
                <th className="px-4 py-2.5 font-medium text-right">Failed</th>
                <th className="px-4 py-2.5 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {(!historyData?.batches || historyData.batches.length === 0) && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-ink-muted">
                    No import batches yet.
                  </td>
                </tr>
              )}
              {historyData?.batches?.map((b: any) => (
                <tr key={b.id} className="hover:bg-subtle/40">
                  <td className="px-4 py-2.5 whitespace-nowrap text-ink-secondary">{formatTimestampIST(b.committed_at || b.created_at)}</td>
                  <td className="px-4 py-2.5 font-medium text-ink">
                    <div className="flex items-center gap-2">
                      <FileSpreadsheet className="h-3.5 w-3.5 text-ink-muted shrink-0" />
                      <span className="truncate max-w-[260px]">{b.file_name || b.adapter_name}</span>
                      {b.is_synthetic === 1 && <Badge tone="warn">Synthetic</Badge>}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-ink-secondary">{b.report_type}</td>
                  <td className="px-4 py-2.5">
                    <Badge tone={b.status === 'committed' ? 'profit' : 'neutral'}>{b.status}</Badge>
                  </td>
                  <td className="num px-4 py-2.5 text-right">{b.inserted_rows}</td>
                  <td className="num px-4 py-2.5 text-right">{b.duplicate_rows}</td>
                  <td className="num px-4 py-2.5 text-right text-loss">{b.failed_rows}</td>
                  <td className="px-4 py-2.5 text-right">
                    <Button variant="ghost" size="sm" onClick={() => handleDeleteBatch(b.id)}>
                      <Trash2 className="h-3.5 w-3.5 text-loss" />
                    </Button>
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

