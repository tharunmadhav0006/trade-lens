import React, { useState, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Upload, Trash2 } from 'lucide-react';
import { apiRequest, downloadExport } from '@/services/api';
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
    theme: 'dark' as 'light' | 'dark',
    winRateBasis: 'NET' as 'NET' | 'GROSS',
  });
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState('');

  useEffect(() => {
    if (data?.user && data?.settings) {
      setForm({
        displayName: data.user.display_name || '',
        theme: data.settings.theme === 'light' ? 'light' : 'dark',
        winRateBasis: data.settings.win_rate_basis === 'GROSS' ? 'GROSS' : 'NET',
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
        theme: form.theme,
        winRateBasis: form.winRateBasis,
      }),
    });
    setTheme(form.theme);
    await refreshAuth();
    qc.invalidateQueries();
    setStatusMsg('Settings saved.');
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
    setStatusMsg('All data cleared.');
  };

  if (isLoading) return <Card className="p-8 text-center text-xs text-ink-muted">Loading settings...</Card>;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Card className="rounded-xl">
        <CardHeader title="Preferences" subtitle="All data is stored privately on this device." />
        <form onSubmit={handleSave} className="space-y-4 p-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-ink-secondary">Name</label>
              <Input value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block text-ink-secondary">Theme</label>
              <Select value={form.theme} onChange={(e) => setForm({ ...form, theme: e.target.value as 'light' | 'dark' })}>
                <option value="dark">Dark Mode</option>
                <option value="light">Light Mode</option>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-ink-secondary">Win Rate Calculation</label>
              <Select value={form.winRateBasis} onChange={(e) => setForm({ ...form, winRateBasis: e.target.value as 'NET' | 'GROSS' })}>
                <option value="NET">After Charges (Net)</option>
                <option value="GROSS">Before Charges (Gross)</option>
              </Select>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Button type="submit">Save</Button>
            {statusMsg && <span className="text-xs text-profit">{statusMsg}</span>}
          </div>
        </form>
      </Card>

      <Card className="rounded-xl">
        <CardHeader title="Backup & Restore" subtitle="Save or restore a copy of your trades anytime." />
        <div className="flex flex-wrap gap-2 p-4">
          <Button variant="secondary" size="sm" onClick={() => downloadExport('/settings/backup', 'tradeledger_backup.json')}>
            <Download className="h-3.5 w-3.5" /> Save Backup
          </Button>
          <input ref={restoreRef} type="file" accept=".json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleRestore(f); e.target.value = ''; }} />
          <Button variant="secondary" size="sm" onClick={() => restoreRef.current?.click()}>
            <Upload className="h-3.5 w-3.5" /> Restore Backup
          </Button>
        </div>
      </Card>

      <Card className="rounded-xl border-loss/40">
        <CardHeader title="Clear All Data" subtitle="Removes all imported trades and charges from this device." />
        <div className="flex flex-col gap-2.5 p-3.5 sm:flex-row sm:items-center sm:p-4">
          <Input placeholder='Type "DELETE"' value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} className="w-full sm:w-40" />
          <Button variant="danger" size="sm" className="w-full sm:w-auto" disabled={deleteConfirm !== 'DELETE'} onClick={handleDeleteAll}>
            <Trash2 className="h-3.5 w-3.5" /> Delete All
          </Button>
        </div>
      </Card>
    </div>
  );
}
