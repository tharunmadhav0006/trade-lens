import React, { useState, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Upload, Trash2 } from 'lucide-react';
import { apiRequest, downloadExport, getApiBaseUrl, getStorageMode, setApiBaseUrl, setStorageMode, setStoredToken } from '@/services/api';
import { useApp } from '@/contexts/AppContext';
import { Card, CardHeader, Button, Input, Select } from '@/components/ui/Primitives';

export function SettingsPage() {
  const { refreshAuth, setTheme } = useApp();
  const qc = useQueryClient();
  const restoreRef = useRef<HTMLInputElement>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiRequest('/settings'),
  });

  const [form, setForm] = useState({
    displayName: '',
    currency: 'INR',
    timezone: 'Asia/Kolkata',
    theme: 'dark' as 'light' | 'dark',
    initialCapital: '0',
    winRateBasis: 'NET' as 'NET' | 'GROSS',
    breakevenThreshold: '0',
  });
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [serverUrl, setServerUrl] = useState(() => getApiBaseUrl());
  const [storageMode, setModeState] = useState<'local' | 'server'>(() => getStorageMode());

  useEffect(() => {
    if (data?.user && data?.settings) {
      setForm({
        displayName: data.user.display_name || '',
        currency: data.settings.currency || 'INR',
        timezone: data.settings.timezone || 'Asia/Kolkata',
        theme: data.settings.theme === 'light' ? 'light' : 'dark',
        initialCapital: data.settings.initial_capital || '0',
        winRateBasis: data.settings.win_rate_basis === 'GROSS' ? 'GROSS' : 'NET',
        breakevenThreshold: data.settings.breakeven_threshold || '0',
      });
    }
  }, [data]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    await apiRequest('/settings', {
      method: 'PUT',
      body: JSON.stringify({
        displayName: form.displayName,
        currency: form.currency,
        timezone: form.timezone,
        theme: form.theme,
        initialCapital: Number(form.initialCapital) || 0,
        winRateBasis: form.winRateBasis,
        breakevenThreshold: Number(form.breakevenThreshold) || 0,
      }),
    });
    setTheme(form.theme);
    await refreshAuth();
    qc.invalidateQueries();
    setStatusMsg('Settings saved & ledger recalculated.');
  };

  const handleRestore = async (file: File) => {
    const text = await file.text();
    const parsed = JSON.parse(text);
    await apiRequest('/settings/restore', { method: 'POST', body: JSON.stringify(parsed) });
    await refreshAuth();
    qc.invalidateQueries();
    setStatusMsg('Backup restored successfully!');
  };

  const handleDeleteAll = async () => {
    if (deleteConfirm !== 'DELETE') return;
    await apiRequest('/settings/delete-all', { method: 'POST', body: JSON.stringify({ confirmText: 'DELETE' }) });
    setDeleteConfirm('');
    await refreshAuth();
    qc.invalidateQueries();
    setStatusMsg('All personal trading data wiped.');
  };

  if (isLoading) return <Card className="p-8 text-center text-xs text-ink-muted">Loading settings...</Card>;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Profile & Calculation Settings" subtitle="Changes automatically recalculate derived P&L summaries." />
        <form onSubmit={handleSave} className="p-4 space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div><label className="mb-1 block text-ink-secondary">Display Name</label><Input value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} /></div>
            <div><label className="mb-1 block text-ink-secondary">Currency</label><Select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}><option value="INR">INR (₹)</option></Select></div>
            <div><label className="mb-1 block text-ink-secondary">Timezone</label><Select value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })}><option value="Asia/Kolkata">Asia/Kolkata (IST)</option></Select></div>
            <div><label className="mb-1 block text-ink-secondary">Theme</label><Select value={form.theme} onChange={(e) => setForm({ ...form, theme: e.target.value as 'light' | 'dark' })}><option value="dark">Dark Mode</option><option value="light">Light Mode</option></Select></div>
            <div><label className="mb-1 block text-ink-secondary">Fallback Initial Capital (₹)</label><Input type="number" step="0.01" min="0" value={form.initialCapital} onChange={(e) => setForm({ ...form, initialCapital: e.target.value })} /></div>
            <div><label className="mb-1 block text-ink-secondary">Win Rate Classification Basis</label><Select value={form.winRateBasis} onChange={(e) => setForm({ ...form, winRateBasis: e.target.value as 'NET' | 'GROSS' })}><option value="NET">Net P&amp;L (after charges)</option><option value="GROSS">Gross P&amp;L (before charges)</option></Select></div>
            <div><label className="mb-1 block text-ink-secondary">Breakeven Threshold (₹)</label><Input type="number" step="0.01" min="0" value={form.breakevenThreshold} onChange={(e) => setForm({ ...form, breakevenThreshold: e.target.value })} /></div>
          </div>
          <div className="flex items-center gap-3">
            <Button type="submit">Save Settings</Button>
            {statusMsg && <span className="text-xs text-profit">{statusMsg}</span>}
          </div>
        </form>
      </Card>

      <Card>
        <CardHeader title="Saved Import Column Mappings" />
        <div className="p-4 text-xs">
          {(!data?.columnMappings || data.columnMappings.length === 0) ? (
            <p className="text-ink-muted">No saved presets yet. Save a preset during your next import preview.</p>
          ) : (
            <div className="space-y-2">
              {data.columnMappings.map((m: any) => (
                <div key={m.id} className="flex items-center justify-between rounded-md border border-line bg-canvas px-3 py-2">
                  <div><strong className="text-ink">{m.mapping_name}</strong> <span className="text-ink-muted">· {m.broker_name} / {m.report_type}</span></div>
                  <Button variant="ghost" size="sm" onClick={async () => { await apiRequest(`/settings/mappings/${m.id}`, { method: 'DELETE' }); qc.invalidateQueries({ queryKey: ['settings'] }); }}>
                    <Trash2 className="h-3.5 w-3.5 text-loss" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Storage Mode (Phone Offline vs PC Server)"
          subtitle={storageMode === 'local' ? 'Currently storing 100% of your data inside this device (IndexedDB). Works offline without a PC.' : 'Currently connected to your PC backend server.'}
        />
        <div className="space-y-3 p-4 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={storageMode === 'local' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => {
                setStorageMode('local');
                setModeState('local');
                setStoredToken(null);
                window.location.reload();
              }}
            >
              Phone Storage (Offline)
            </Button>
            <Button
              variant={storageMode === 'server' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => {
                setStorageMode('server');
                setModeState('server');
                setStoredToken(null);
                window.location.reload();
              }}
            >
              PC Server (Wi-Fi / USB)
            </Button>
          </div>
          {storageMode === 'server' && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Input
                placeholder="http://192.168.1.27:8000"
                value={serverUrl}
                onChange={(e) => setServerUrl(e.target.value)}
                className="max-w-sm"
              />
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setApiBaseUrl(serverUrl);
                  setStatusMsg('Server URL saved. Refreshing...');
                  setTimeout(() => window.location.reload(), 400);
                }}
              >
                Save Server URL
              </Button>
            </div>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title="Data Backup & Restore" subtitle="Export or restore your entire TradeLedger workspace as JSON." />
        <div className="flex flex-wrap gap-2 p-4">
          <Button variant="secondary" onClick={() => downloadExport('/settings/backup', 'tradeledger_backup.json')}>
            <Download className="h-4 w-4" /> Download Full Backup (JSON)
          </Button>
          <input ref={restoreRef} type="file" accept=".json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleRestore(f); e.target.value = ''; }} />
          <Button variant="secondary" onClick={() => restoreRef.current?.click()}>
            <Upload className="h-4 w-4" /> Restore from JSON Backup
          </Button>
        </div>
      </Card>

      <Card className="border-loss/40">
        <CardHeader title="Danger Zone — Delete All Personal Data" subtitle="Wipes all imported batches, executions, charges, capital entries, and journal notes for this account." />
        <div className="flex flex-wrap items-center gap-3 p-4">
          <Input placeholder='Type "DELETE" to confirm' value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} className="w-56" />
          <Button variant="danger" disabled={deleteConfirm !== 'DELETE'} onClick={handleDeleteAll}>
            <Trash2 className="h-4 w-4" /> Delete All Data
          </Button>
        </div>
      </Card>
    </div>
  );
}

