import React, { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Trash2, Check } from 'lucide-react';
import { apiRequest } from '@/services/api';
import { Card, Button, Modal, Badge, Input } from '@/components/ui/Primitives';
import { formatINR, formatDateShort, pnlColorClass } from '@/utils/format';

type MoodKey = 'disciplined' | 'patience' | 'fomo' | 'revenge';

const MOOD_OPTIONS: Array<{ key: MoodKey; label: string; dot: string; activeCls: string }> = [
  { key: 'disciplined', label: 'Disciplined', dot: 'bg-profit', activeCls: 'border-profit bg-profit-soft text-profit' },
  { key: 'patience', label: 'Patience', dot: 'bg-sky-400', activeCls: 'border-sky-400/70 bg-sky-500/[0.15] text-sky-500 dark:text-sky-400' },
  { key: 'fomo', label: 'FOMO', dot: 'bg-warn', activeCls: 'border-warn bg-warn-soft text-warn' },
  { key: 'revenge', label: 'Revenge', dot: 'bg-loss', activeCls: 'border-loss bg-loss-soft text-loss' },
];

function moodDotClass(mood?: string | null): string {
  const found = MOOD_OPTIONS.find((m) => m.key === mood);
  return found ? found.dot : 'bg-accent';
}

function compactCellPnl(value: number): string {
  const abs = Math.abs(value);
  const sign = value > 0 ? '+' : value < 0 ? '-' : '';
  if (abs >= 10000000) return `${sign}${(abs / 10000000).toFixed(1)}Cr`;
  if (abs >= 100000) return `${sign}${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}${(abs / 1000).toFixed(1)}k`;
  return `${sign}${Math.round(abs)}`;
}

export function CalendarPage() {
  const qc = useQueryClient();
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [activeDate, setActiveDate] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');
  const [mood, setMood] = useState<MoodKey | null>(null);
  const [savingNote, setSavingNote] = useState(false);
  const [noteSaved, setNoteSaved] = useState(false);

  const { data } = useQuery({
    queryKey: ['calendar', month],
    queryFn: () => apiRequest(`/calendar?month=${month}`),
  });

  const { data: dayDetail } = useQuery({
    queryKey: ['pnl-date', activeDate],
    queryFn: () => apiRequest(`/pnl/date/${activeDate}`),
    enabled: Boolean(activeDate),
  });

  // Sync quick-note editor whenever a different day is opened or fetched
  useEffect(() => {
    if (!activeDate) return;
    setNoteSaved(false);
    const existing = dayDetail?.note;
    setNoteText(existing?.note_text || '');
    setMood(existing?.mood || null);
  }, [activeDate, dayDetail?.note?.note_date, dayDetail?.note?.updated_at]);

  const handleSaveNote = async () => {
    if (!activeDate) return;
    setSavingNote(true);
    setNoteSaved(false);
    try {
      await apiRequest(`/notes/${activeDate}`, {
        method: 'PUT',
        body: JSON.stringify({ noteText, mood }),
      });
      setNoteSaved(true);
      await qc.invalidateQueries({ queryKey: ['calendar', month] });
      await qc.invalidateQueries({ queryKey: ['pnl-date', activeDate] });
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteNote = async () => {
    if (!activeDate) return;
    setSavingNote(true);
    setNoteSaved(false);
    try {
      await apiRequest(`/notes/${activeDate}`, { method: 'DELETE' });
      setNoteText('');
      setMood(null);
      await qc.invalidateQueries({ queryKey: ['calendar', month] });
      await qc.invalidateQueries({ queryKey: ['pnl-date', activeDate] });
    } finally {
      setSavingNote(false);
    }
  };

  const [y, m] = month.split('-').map(Number);
  const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); // 0=Sun..6=Sat
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const monthLabel = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

  const shiftMonth = (delta: number) => {
    const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
    setMonth(dt.toISOString().slice(0, 7));
  };

  const dayMap = new Map<string, any>((data?.days || []).map((d: any) => [d.trade_date, d]));
  const noteMap = new Map<string, any>((data?.notes || []).map((n: any) => [n.note_date, n]));
  const sum = data?.summary || { grossPnl: 0, totalCharges: 0, netPnl: 0, winDays: 0, lossDays: 0, breakevenDays: 0 };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-3.5 sm:space-y-4">
      {/* Clean Monthly Summary Card */}
      <Card className="rounded-xl p-3.5 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2.5 sm:gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] sm:text-xs font-medium text-ink-muted">{monthLabel} · Net P&amp;L</div>
            <div className={`num mt-1 text-xl min-[380px]:text-2xl sm:text-3xl font-bold tracking-tight break-words ${pnlColorClass(sum.netPnl)}`}>
              {formatINR(sum.netPnl, true)}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1 rounded-lg border border-line bg-canvas p-1">
            <Button variant="ghost" size="sm" onClick={() => shiftMonth(-1)} aria-label="Previous month" className="h-8 w-8 p-0">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="sm" onClick={() => shiftMonth(1)} aria-label="Next month" className="h-8 w-8 p-0">
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="mt-3.5 sm:mt-4 grid grid-cols-3 gap-2 sm:gap-3 border-t border-line pt-3 text-xs">
          <div className="min-w-0">
            <div className="text-[10px] sm:text-[11px] text-ink-muted">Charges</div>
            <div className="num mt-0.5 truncate font-semibold text-loss">{formatINR(sum.totalCharges)}</div>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] sm:text-[11px] text-ink-muted">Green Days</div>
            <div className="num mt-0.5 font-semibold text-profit">{sum.winDays}</div>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] sm:text-[11px] text-ink-muted">Red Days</div>
            <div className="num mt-0.5 font-semibold text-loss">{sum.lossDays}</div>
          </div>
        </div>
      </Card>

      {/* Symmetrical, Mobile-Perfect Calendar Grid */}
      <Card className="rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2.5 sm:px-4">
          <span className="text-sm font-semibold text-ink">{monthLabel}</span>
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            aria-label="Select month"
            className="max-w-full rounded-md border border-line bg-canvas px-2 py-1 text-xs text-ink focus:border-accent focus:outline-none"
          />
        </div>

        <div className="p-1.5 sm:p-4">
          {/* Day Headers — strict equal 7 columns */}
          <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-1 sm:mb-1.5 text-center">
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((short, idx) => (
              <div key={idx} className="text-[10px] sm:text-[11px] font-semibold text-ink-muted py-1">
                <span className="sm:hidden">{short}</span>
                <span className="hidden sm:inline">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][idx]}</span>
              </div>
            ))}
          </div>

          {/* Calendar Cells — fluid height adapts to 320px through 430px+ phones */}
          <div className="grid grid-cols-7 gap-1 sm:gap-2">
            {Array.from({ length: firstDow }).map((_, i) => (
              <div key={`pad-${i}`} className="h-[52px] min-[380px]:h-[60px] sm:h-[82px]" />
            ))}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const day = idx + 1;
              const dateStr = `${month}-${String(day).padStart(2, '0')}`;
              const info = dayMap.get(dateStr);
              const note = noteMap.get(dateStr);
              const net = info ? Number(info.net_pnl) : null;

              let cls = 'border-line/70 bg-canvas/60 text-ink-muted';
              if (info && net !== null) {
                if (net > 0) cls = 'border-profit/40 bg-profit-soft text-profit';
                else if (net < 0) cls = 'border-loss/40 bg-loss-soft text-loss';
                else if (info.completed_trades > 0) cls = 'border-warn/40 bg-warn-soft text-warn';
              }

              return (
                <button
                  key={dateStr}
                  type="button"
                  onClick={() => setActiveDate(dateStr)}
                  className={`relative flex h-[52px] min-[380px]:h-[60px] sm:h-[82px] w-full min-w-0 flex-col items-center justify-center rounded-md sm:rounded-lg border px-0.5 py-1 transition-colors hover:opacity-90 active:scale-[0.98] ${cls}`}
                >
                  {note && (
                    <span
                      title={note.note_text || note.mood || 'Saved note'}
                      className={`absolute right-1 top-1 h-1.5 w-1.5 rounded-full ${moodDotClass(note.mood)}`}
                    />
                  )}
                  <span className={`num text-[10px] min-[380px]:text-[11px] sm:text-xs font-semibold leading-none ${info ? 'text-ink' : 'text-ink-muted'}`}>
                    {day}
                  </span>
                  {info && net !== null ? (
                    <>
                      <span className={`num mt-0.5 sm:mt-1 w-full truncate text-center text-[8.5px] min-[380px]:text-[9.5px] sm:text-xs font-bold leading-tight ${pnlColorClass(net)}`}>
                        {compactCellPnl(net)}
                      </span>
                      <span className="hidden sm:block mt-0.5 text-[10px] text-ink-muted leading-none">
                        {info.completed_trades}T
                      </span>
                    </>
                  ) : (
                    <span className="mt-0.5 text-[8.5px] leading-none opacity-0">.</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      {/* Subtle legend */}
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] text-ink-muted">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-profit" /> Profit</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-loss" /> Loss</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm border border-line bg-canvas" /> No trade</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-accent" /> Note</span>
      </div>

      {/* Clean Day Drill-Down Modal + Quick 1-Line Note & Mood */}
      <Modal
        open={Boolean(activeDate)}
        onClose={() => setActiveDate(null)}
        title={formatDateShort(activeDate)}
        maxWidth="max-w-lg"
      >
        <div className="space-y-4 text-xs">
          {!dayDetail?.summary ? (
            <p className="py-3 text-center text-xs text-ink-muted">
              No trades recorded on {formatDateShort(activeDate)}.
            </p>
          ) : (
            <div className="rounded-xl border border-line bg-canvas p-4 text-center">
              <div className="text-[11px] text-ink-muted">Day Net P&amp;L (after charges)</div>
              <div className={`num mt-1 text-2xl font-bold ${pnlColorClass(dayDetail.summary.net_pnl)}`}>
                {formatINR(dayDetail.summary.net_pnl, true)}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 border-t border-line pt-2.5 text-[11px]">
                <div>
                  <div className="text-ink-muted">Gross</div>
                  <div className={`num font-semibold ${pnlColorClass(dayDetail.summary.gross_pnl)}`}>
                    {formatINR(dayDetail.summary.gross_pnl, true)}
                  </div>
                </div>
                <div>
                  <div className="text-ink-muted">Charges</div>
                  <div className="num font-semibold text-loss">{formatINR(dayDetail.summary.total_charges)}</div>
                </div>
                <div>
                  <div className="text-ink-muted">Trades</div>
                  <div className="num font-semibold text-ink">
                    {dayDetail.summary.completed_trades} ({dayDetail.summary.winning_trades}W/{dayDetail.summary.losing_trades}L)
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Quick 1-line note & mood chip */}
          <div className="space-y-2.5 rounded-xl border border-line bg-canvas p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Quick Note &amp; Mood
              </span>
              {(dayDetail?.note?.note_text || dayDetail?.note?.mood) && (
                <button
                  type="button"
                  onClick={handleDeleteNote}
                  disabled={savingNote}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-loss hover:underline disabled:opacity-50"
                >
                  <Trash2 className="h-3 w-3" /> Clear
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {MOOD_OPTIONS.map((opt) => {
                const active = mood === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      setMood((prev) => (prev === opt.key ? null : opt.key));
                      setNoteSaved(false);
                    }}
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                      active ? opt.activeCls : 'border-line bg-surface text-ink-secondary hover:bg-subtle'
                    }`}
                  >
                    <span className={`h-2 w-2 rounded-full ${opt.dot}`} />
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <Input
              maxLength={160}
              placeholder="1-line lesson (e.g. Clean breakout, exited early...)"
              value={noteText}
              onChange={(e) => {
                setNoteText(e.target.value);
                setNoteSaved(false);
              }}
            />

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-profit">
                {noteSaved ? (
                  <span className="inline-flex items-center gap-1"><Check className="h-3.5 w-3.5" /> Saved</span>
                ) : (
                  <span className="text-ink-muted">{noteText.length}/160</span>
                )}
              </span>
              <Button size="sm" onClick={handleSaveNote} disabled={savingNote}>
                {savingNote ? 'Saving...' : 'Save Note'}
              </Button>
            </div>
          </div>

          {dayDetail?.matchedLots?.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Trades</div>
              {dayDetail.matchedLots.map((l: any) => (
                <div key={l.id} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-canvas px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="truncate font-medium text-ink">{l.trading_symbol}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-ink-muted">
                      <Badge tone={l.direction === 'LONG' ? 'accent' : 'neutral'}>{l.direction}</Badge>
                      <span>Qty {Number(l.quantity)}</span>
                    </div>
                  </div>
                  <span className={`num shrink-0 font-semibold ${pnlColorClass(l.net_pnl)}`}>
                    {formatINR(l.net_pnl, true)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
