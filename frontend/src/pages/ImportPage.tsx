import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Upload, FileSpreadsheet, AlertTriangle, CheckCircle2, Trash2, ArrowRight, RefreshCw,
} from 'lucide-react';
import { apiRequest } from '@/services/api';
import { useApp } from '@/contexts/AppContext';
import { Card, CardHeader, Button, Badge, Select } from '@/components/ui/Primitives';
import { formatTimestampIST } from '@/utils/format';

// Shared module-level slot so files opened from Groww ("Open with / Share to TradeLedger") jump straight here
let pendingSharedFile: File | null = null;
const listeners = new Set<(f: File) => void>();

export function dispatchIncomingSharedFile(file: File) {
  if (listeners.size > 0) {
    listeners.forEach((cb) => cb(file));
  } else {
    pendingSharedFile = file;
  }
}

export function ImportPage() {
  const { refreshAuth, setDateFilter } = useApp();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const clearedBanner = searchParams.get('cleared') === '1';
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<any | null>(null);
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({});
  const [commitResult, setCommitResult] = useState<any | null>(null);

  const { data: historyData, refetch: refetchHistory } = useQuery({
    queryKey: ['import-history'],
    queryFn: () => apiRequest('/imports/history'),
  });

  const committedBatches = (historyData?.batches || []).filter((b: any) => b.status === 'committed');
  const hasExistingFiles = committedBatches.length > 0;

  const handleFile = useCallback(async (file: File) => {
    setError(null);
    setCommitResult(null);
    if (searchParams.get('cleared') === '1') {
      searchParams.delete('cleared');
      setSearchParams(searchParams, { replace: true });
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('brokerName', 'Groww');
      const res = await apiRequest('/imports/preview', { method: 'POST', body: fd });
      setPreview(res);
      setColumnMapping(res.suggestedMapping || {});
    } catch (err: any) {
      setError(err?.message || 'Could not read this file. Please choose a valid .xlsx or .csv report.');
    } finally {
      setUploading(false);
    }
  }, [searchParams, setSearchParams]);

  // Automatically pick up files opened directly from Groww / Files app!
  useEffect(() => {
    const onShared = (file: File) => {
      handleFile(file);
    };
    listeners.add(onShared);
    if (pendingSharedFile) {
      const f = pendingSharedFile;
      pendingSharedFile = null;
      handleFile(f);
    }
    return () => {
      listeners.delete(onShared);
    };
  }, [handleFile]);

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
          replaceAll: true,
        }),
      });
      setCommitResult(res);
      setPreview(null);
      setDateFilter({ preset: 'all', startDate: '', endDate: '' });
      await refreshAuth();
      refetchHistory();
      await qc.invalidateQueries();
      await qc.refetchQueries();
      if (res.insertedRows > 0) {
        navigate('/');
      }
    } catch (err: any) {
      setError(err?.message || 'Import failed.');
    } finally {
      setCommitting(false);
    }
  };

  const handleDeleteBatch = async (batchId: string) => {
    if (!window.confirm('Delete this import and recalculate your P&L?')) return;
    await apiRequest(`/imports/${batchId}`, { method: 'DELETE' });
    await refreshAuth();
    refetchHistory();
    qc.invalidateQueries();
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {clearedBanner && !preview && (
        <div className="flex items-start gap-2.5 rounded-xl border border-accent/40 bg-accent-soft px-4 py-3 text-xs text-ink">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
          <div>
            <div className="font-semibold text-accent">All previous data cleared</div>
            <div className="mt-0.5 text-ink-secondary">Upload a new Groww report below to start fresh with zero mismatched data.</div>
          </div>
        </div>
      )}

      {/* Simple 1-tap Upload Card */}
      <Card className="rounded-xl">
        <CardHeader
          title="Import Groww Report"
          subtitle="Uploading a new file automatically clears old imported files so data never mismatches."
        />
        <div className="p-4 space-y-3">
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
            className={`cursor-pointer rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
              dragActive ? 'border-accent bg-accent-soft' : 'border-line bg-canvas hover:border-accent/60'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv,.txt"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
                e.target.value = '';
              }}
            />
            <Upload className="mx-auto h-7 w-7 text-accent" />
            <p className="mt-2 text-sm font-semibold text-ink">
              {uploading ? 'Reading report...' : 'Tap to choose Groww .xlsx or .csv'}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              Tip: You can also tap <strong>Open with / Share → Trade Lens</strong> right after downloading from Groww.
            </p>
          </div>

          {error && (
            <div className="rounded-lg border border-loss/30 bg-loss-soft px-3 py-2 text-xs text-loss">
              {error}
            </div>
          )}
        </div>
      </Card>

      {/* Preview & Confirm */}
      {preview && (
        <Card className="rounded-xl">
          <CardHeader
            title={preview.originalName}
            subtitle={`${preview.totalRows} trade(s) detected`}
            action={<Button variant="ghost" size="sm" onClick={() => setPreview(null)}>Cancel</Button>}
          />
          <div className="space-y-4 p-4">
            {hasExistingFiles && (
              <div className="flex items-start gap-2 rounded-lg border border-accent/30 bg-accent-soft px-3 py-2 text-xs text-ink-secondary">
                <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                <span>
                  Confirming will <strong className="text-ink">clear {committedBatches.length} old imported file(s)</strong> and load only <strong className="text-ink">{preview.originalName}</strong> so nothing mismatches.
                </span>
              </div>
            )}

            {preview.isDuplicateFile && !hasExistingFiles && (
              <div className="flex items-start gap-2 rounded-lg border border-warn/30 bg-warn-soft px-3 py-2 text-xs text-warn">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{preview.duplicateFileWarning}</span>
              </div>
            )}

            {preview.growwSummary ? (
              <div className="space-y-3 rounded-xl border border-profit/40 bg-profit-soft p-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-profit">Verified Groww Report — Ready!</span>
                  <Badge tone="profit">Verified</Badge>
                </div>
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                  <div className="min-w-0 rounded-lg border border-line bg-surface p-2 sm:p-2.5 text-center">
                    <div className="text-[10px] text-ink-muted">Trades</div>
                    <div className="num text-xs min-[380px]:text-sm font-bold text-ink">{preview.growwSummary.tradesCount}</div>
                  </div>
                  <div className="min-w-0 rounded-lg border border-line bg-surface p-2 sm:p-2.5 text-center">
                    <div className="text-[10px] text-ink-muted">Gross P&amp;L</div>
                    <div className={`num truncate text-xs min-[380px]:text-sm font-bold ${Number(preview.growwSummary.reportedGrossPnl) >= 0 ? 'text-profit' : 'text-loss'}`}>
                      ₹{Number(preview.growwSummary.reportedGrossPnl).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                  <div className="min-w-0 rounded-lg border border-line bg-surface p-2 sm:p-2.5 text-center">
                    <div className="text-[10px] text-ink-muted">Charges</div>
                    <div className="num truncate text-xs min-[380px]:text-sm font-bold text-loss">
                      ₹{Number(preview.growwSummary.reportedTotalCharges).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[...preview.requiredFields, ...preview.optionalFields].map((field: string) => (
                  <div key={field}>
                    <label className="mb-1 block text-[11px] font-medium text-ink-secondary">
                      {field.replace(/_/g, ' ')} {preview.requiredFields.includes(field) && <span className="text-loss">*</span>}
                    </label>
                    <Select
                      value={columnMapping[field] || ''}
                      onChange={(e) => setColumnMapping((prev) => ({ ...prev, [field]: e.target.value }))}
                    >
                      <option value="">— Skip —</option>
                      {preview.headers.map((h: string) => <option key={h} value={h}>{h}</option>)}
                    </Select>
                  </div>
                ))}
              </div>
            )}

            <Button onClick={handleCommit} disabled={committing} className="w-full rounded-lg py-2.5" size="lg">
              <CheckCircle2 className="h-4 w-4" />
              {committing
                ? 'Importing...'
                : hasExistingFiles
                  ? `Clear Old & Import ${preview.totalRows} Trades`
                  : `Confirm & Import ${preview.totalRows} Trades`}
            </Button>
          </div>
        </Card>
      )}

      {/* Result Summary (only shown if 0 new rows were inserted, e.g. duplicates) */}
      {commitResult && (
        <Card className="rounded-xl border-line">
          <div className="space-y-3 p-4 text-xs">
            <div className="font-semibold text-ink">
              {commitResult.insertedRows > 0
                ? `Imported ${commitResult.insertedRows} new trade(s)`
                : `No new trades added (${commitResult.duplicateRows} duplicates skipped)`}
            </div>
            {commitResult.errors?.length > 0 && (
              <div className="rounded-lg border border-loss/30 bg-loss-soft p-2.5 text-loss">
                {commitResult.errors.slice(0, 5).map((e: any, i: number) => (
                  <div key={i}>Row {e.rowNumber}: {e.message}</div>
                ))}
              </div>
            )}
            <Button size="sm" onClick={() => navigate('/')}>
              Go to Dashboard <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </Card>
      )}

      {/* Simple Import History */}
      {committedBatches.length > 0 && (
        <Card className="rounded-xl">
          <CardHeader title="Imported Files" />
          <div className="divide-y divide-line">
            {committedBatches.map((b: any) => (
              <div key={b.id} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                <div className="flex min-w-0 items-center gap-2.5">
                  <FileSpreadsheet className="h-4 w-4 shrink-0 text-accent" />
                  <div className="min-w-0">
                    <div className="truncate font-medium text-ink">{b.file_name}</div>
                    <div className="text-[10px] text-ink-muted">
                      {b.inserted_rows} trades · {formatTimestampIST(b.committed_at || b.created_at)}
                    </div>
                  </div>
                </div>
                <Button variant="ghost" size="sm" onClick={() => handleDeleteBatch(b.id)} aria-label="Delete import">
                  <Trash2 className="h-4 w-4 text-loss" />
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
