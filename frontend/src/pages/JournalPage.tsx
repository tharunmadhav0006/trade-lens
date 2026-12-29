import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, Trash2, Edit3, BookOpen } from 'lucide-react';
import { apiRequest } from '@/services/api';
import { Card, CardHeader, Button, Input, Textarea, Badge, Modal, EmptyState } from '@/components/ui/Primitives';
import { formatDateShort } from '@/utils/format';

export function JournalPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    tradeDate: new Date().toISOString().slice(0, 10),
    title: '',
    strategy: '',
    entryReason: '',
    exitReason: '',
    mistakes: '',
    emotion: '',
    lessons: '',
    notes: '',
    tagsText: '',
  });

  const { data, isLoading } = useQuery({
    queryKey: ['journal', search],
    queryFn: () => apiRequest(`/journal${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  });

  const openNew = () => {
    setEditingId(null);
    setForm({
      tradeDate: new Date().toISOString().slice(0, 10),
      title: '', strategy: '', entryReason: '', exitReason: '',
      mistakes: '', emotion: '', lessons: '', notes: '', tagsText: '',
    });
    setModalOpen(true);
  };

  const openEdit = (entry: any) => {
    setEditingId(entry.id);
    setForm({
      tradeDate: entry.trade_date,
      title: entry.title || '',
      strategy: entry.strategy || '',
      entryReason: entry.entry_reason || '',
      exitReason: entry.exit_reason || '',
      mistakes: entry.mistakes || '',
      emotion: entry.emotion || '',
      lessons: entry.lessons || '',
      notes: entry.notes || '',
      tagsText: (entry.tags || []).join(', '),
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      tradeDate: form.tradeDate,
      title: form.title,
      strategy: form.strategy || null,
      entryReason: form.entryReason || null,
      exitReason: form.exitReason || null,
      mistakes: form.mistakes || null,
      emotion: form.emotion || null,
      lessons: form.lessons || null,
      notes: form.notes || null,
      tags: form.tagsText.split(',').map((s) => s.trim()).filter(Boolean),
    };
    if (editingId) {
      await apiRequest(`/journal/${editingId}`, { method: 'PUT', body: JSON.stringify(payload) });
    } else {
      await apiRequest('/journal', { method: 'POST', body: JSON.stringify(payload) });
    }
    setModalOpen(false);
    qc.invalidateQueries({ queryKey: ['journal'] });
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Delete this journal entry?')) return;
    await apiRequest(`/journal/${id}`, { method: 'DELETE' });
    qc.invalidateQueries({ queryKey: ['journal'] });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
          <Input placeholder="Search notes, strategy, tags..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>
        <Button onClick={openNew}><Plus className="h-4 w-4" /> New Journal Entry</Button>
      </div>

      {isLoading ? (
        <Card className="p-8 text-center text-xs text-ink-muted">Loading journal...</Card>
      ) : !data?.entries || data.entries.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-5 w-5" />}
          title="No journal entries yet"
          description="Document your setups, mistakes, emotions, and lessons learned. Everything stays strictly private."
          action={<Button onClick={openNew}><Plus className="h-4 w-4" /> Write First Entry</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {data.entries.map((e: any) => (
            <Card key={e.id}>
              <CardHeader
                title={e.title}
                subtitle={`${formatDateShort(e.trade_date)}${e.strategy ? ` · ${e.strategy}` : ''}${e.emotion ? ` · ${e.emotion}` : ''}`}
                action={
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="sm" onClick={() => openEdit(e)}><Edit3 className="h-3.5 w-3.5" /></Button>
                    <Button variant="ghost" size="sm" onClick={() => handleDelete(e.id)}><Trash2 className="h-3.5 w-3.5 text-loss" /></Button>
                  </div>
                }
              />
              <div className="space-y-2 p-4 text-xs">
                {e.entry_reason && <div><span className="font-medium text-ink-secondary">Entry: </span><span className="text-ink">{e.entry_reason}</span></div>}
                {e.exit_reason && <div><span className="font-medium text-ink-secondary">Exit: </span><span className="text-ink">{e.exit_reason}</span></div>}
                {e.mistakes && <div><span className="font-medium text-loss">Mistakes: </span><span className="text-ink">{e.mistakes}</span></div>}
                {e.lessons && <div><span className="font-medium text-profit">Lesson: </span><span className="text-ink">{e.lessons}</span></div>}
                {e.notes && <p className="text-ink-secondary pt-1">{e.notes}</p>}
                {e.tags?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-2">
                    {e.tags.map((t: string) => <Badge key={t} tone="neutral">#{t}</Badge>)}
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingId ? 'Edit Journal Entry' : 'New Journal Entry'}>
        <form onSubmit={handleSave} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div><label className="mb-1 block text-ink-secondary">Trading Date</label><Input type="date" required value={form.tradeDate} onChange={(e) => setForm({ ...form, tradeDate: e.target.value })} /></div>
            <div><label className="mb-1 block text-ink-secondary">Strategy</label><Input placeholder="e.g. ORB + VWAP" value={form.strategy} onChange={(e) => setForm({ ...form, strategy: e.target.value })} /></div>
          </div>
          <div><label className="mb-1 block text-ink-secondary">Title *</label><Input required placeholder="Short summary of the day or setup" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div><label className="mb-1 block text-ink-secondary">Emotional State</label><Input placeholder="e.g. Focused, FOMO, Calm" value={form.emotion} onChange={(e) => setForm({ ...form, emotion: e.target.value })} /></div>
            <div><label className="mb-1 block text-ink-secondary">Tags (comma separated)</label><Input placeholder="NIFTY, ORB, DISCIPLINE" value={form.tagsText} onChange={(e) => setForm({ ...form, tagsText: e.target.value })} /></div>
          </div>
          <div><label className="mb-1 block text-ink-secondary">Entry Reason</label><Textarea rows={2} value={form.entryReason} onChange={(e) => setForm({ ...form, entryReason: e.target.value })} /></div>
          <div><label className="mb-1 block text-ink-secondary">Exit Reason</label><Textarea rows={2} value={form.exitReason} onChange={(e) => setForm({ ...form, exitReason: e.target.value })} /></div>
          <div><label className="mb-1 block text-ink-secondary">Mistakes Made</label><Textarea rows={2} value={form.mistakes} onChange={(e) => setForm({ ...form, mistakes: e.target.value })} /></div>
          <div><label className="mb-1 block text-ink-secondary">Lessons Learned</label><Textarea rows={2} value={form.lessons} onChange={(e) => setForm({ ...form, lessons: e.target.value })} /></div>
          <div><label className="mb-1 block text-ink-secondary">Notes</label><Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit">Save Entry</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

