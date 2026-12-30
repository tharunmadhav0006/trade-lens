import React, { useState, useRef, useEffect } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  LayoutDashboard, Upload, History, TrendingUp, Calendar,
  Receipt, Settings, Sun, Moon,
  LogOut, CalendarRange, Trash2, AlertTriangle, ChevronDown,
} from 'lucide-react';
import { useApp, DATE_PRESETS } from '@/contexts/AppContext';
import { apiRequest } from '@/services/api';
import { cn } from '@/utils/format';
import { registerOverlayBackHandler } from '@/utils/backHandler';
import { Badge, Button } from '@/components/ui/Primitives';

const NAV_ITEMS = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/import', label: 'Import Reports', icon: Upload },
  { path: '/trades', label: 'Trade History', icon: History },
  { path: '/pnl', label: 'Profit & Loss', icon: TrendingUp },
  { path: '/calendar', label: 'Trading Calendar', icon: Calendar },
  { path: '/charges', label: 'Charges', icon: Receipt },
];

const MOBILE_BOTTOM_TABS = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/trades', label: 'Trades', icon: History },
  { path: '/calendar', label: 'Calendar', icon: Calendar },
  { path: '/charges', label: 'Charges', icon: Receipt },
  { path: '/import', label: 'Import', icon: Upload },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, theme, toggleTheme, logout, refreshAuth, dateFilter, setDateFilter } = useApp();
  const qc = useQueryClient();
  const [profileOpen, setProfileOpen] = useState(false);
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearError, setClearError] = useState<string | null>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (!profileOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [profileOpen]);

  // Android back gesture closes open menus/modals before navigating back
  useEffect(() => {
    if (!profileOpen) return;
    return registerOverlayBackHandler(() => {
      setProfileOpen(false);
      return true;
    });
  }, [profileOpen]);

  useEffect(() => {
    if (!clearModalOpen) return;
    return registerOverlayBackHandler(() => {
      if (!clearing) setClearModalOpen(false);
      return true;
    });
  }, [clearModalOpen, clearing]);

  const handleConfirmClearAll = async () => {
    setClearError(null);
    setClearing(true);
    try {
      await apiRequest('/settings/delete-all', {
        method: 'POST',
        body: JSON.stringify({ confirmText: 'DELETE' }),
      });
      setDateFilter({ preset: 'all', startDate: '', endDate: '' });
      await refreshAuth();
      await qc.invalidateQueries();
      await qc.refetchQueries();
      setClearModalOpen(false);
      navigate('/import?cleared=1');
    } catch (err: any) {
      setClearError(err?.message || 'Could not clear data. Please try again.');
    } finally {
      setClearing(false);
    }
  };

  const currentTitle =
    location.pathname === '/settings'
      ? 'Settings'
      : (NAV_ITEMS.find((n) => n.path === location.pathname) || NAV_ITEMS[0]).label;

  const handlePresetChange = (preset: string) => {
    if (preset === 'single') {
      const today = new Date().toISOString().slice(0, 10);
      setDateFilter({ preset: 'single', startDate: dateFilter.startDate || today, endDate: dateFilter.startDate || today });
    } else if (preset === 'custom') {
      setDateFilter({ preset: 'custom', startDate: dateFilter.startDate, endDate: dateFilter.endDate });
    } else {
      setDateFilter({ preset, startDate: '', endDate: '' });
    }
  };

  return (
    <div className="flex min-h-[100dvh] w-full flex-col overflow-x-clip bg-canvas text-ink">
      {/* Main full-width area (no left sidebar!) */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-md px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-4 lg:px-6">
          <div className="mx-auto flex min-h-[44px] w-full max-w-[1440px] flex-wrap items-center justify-between gap-2">
            {/* Left: Trade Lens icon + Page title */}
            <button
              type="button"
              onClick={() => navigate('/')}
              className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-90 transition-opacity"
              aria-label="Go to Dashboard"
            >
              <img
                src="/icon-192.png"
                alt="Trade Lens"
                className="h-8 w-8 rounded-lg border border-line bg-[#0D1F1B] object-cover shrink-0"
              />
              <h1 className="truncate text-[17px] sm:text-base font-semibold tracking-tight text-ink">
                {currentTitle}
              </h1>
            </button>

            {/* Center: Clean horizontal nav tabs on desktop/laptop (no left column needed) */}
            <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-1 rounded-xl border border-line bg-canvas p-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    end={item.path === '/'}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap',
                        isActive
                          ? 'bg-accent-soft text-accent'
                          : 'text-ink-secondary hover:bg-subtle hover:text-ink'
                      )
                    }
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{item.path === '/import' ? 'Import' : item.path === '/trades' ? 'Trades' : item.path === '/pnl' ? 'P&L' : item.path === '/calendar' ? 'Calendar' : item.label}</span>
                  </NavLink>
                );
              })}
            </nav>

            {/* Right: Profile menu stays ALWAYS at the far top-right */}
            <div className="flex items-center gap-2 shrink-0">
              <div className="hidden lg:flex items-center gap-2">
                <div className="flex items-center gap-1.5 rounded-md border border-line bg-canvas px-2 py-1">
                  <CalendarRange className="h-3.5 w-3.5 text-ink-muted shrink-0" />
                  <select
                    value={dateFilter.preset}
                    onChange={(e) => handlePresetChange(e.target.value)}
                    aria-label="Global date range"
                    className="bg-transparent text-xs font-medium text-ink focus:outline-none"
                  >
                    {DATE_PRESETS.map((p) => (
                      <option key={p.value} value={p.value} className="bg-surface text-ink">
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                {dateFilter.preset === 'single' && (
                  <input
                    type="date"
                    value={dateFilter.startDate}
                    onChange={(e) => setDateFilter({ preset: 'single', startDate: e.target.value, endDate: e.target.value })}
                    className="rounded-md border border-line bg-surface px-2 py-1 text-xs text-ink"
                  />
                )}

                {dateFilter.preset === 'custom' && (
                  <div className="flex items-center gap-1">
                    <input
                      type="date"
                      value={dateFilter.startDate}
                      onChange={(e) => setDateFilter({ ...dateFilter, startDate: e.target.value })}
                      className="rounded-md border border-line bg-surface px-2 py-1 text-xs text-ink"
                    />
                    <span className="text-xs text-ink-muted">to</span>
                    <input
                      type="date"
                      value={dateFilter.endDate}
                      onChange={(e) => setDateFilter({ ...dateFilter, endDate: e.target.value })}
                      className="rounded-md border border-line bg-surface px-2 py-1 text-xs text-ink"
                    />
                  </div>
                )}

                <Button size="sm" onClick={() => navigate('/import')}>
                  <Upload className="h-3.5 w-3.5" />
                  <span>Import</span>
                </Button>
              </div>

              <button
                onClick={toggleTheme}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary hover:bg-subtle hover:text-ink"
                aria-label="Toggle light/dark theme"
                title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>

              {/* Top-right Profile button with Settings, Clear All Data & Log Out */}
              <div className="relative" ref={profileRef}>
                <button
                  type="button"
                  onClick={() => setProfileOpen((v) => !v)}
                  aria-label="Profile menu"
                  aria-expanded={profileOpen}
                  className="flex h-9 items-center gap-2 rounded-full sm:rounded-lg border border-line bg-canvas pl-1 pr-2 sm:px-3 text-ink hover:bg-subtle transition-colors"
                >
                  <div className="flex h-7 w-7 sm:h-6 sm:w-6 items-center justify-center rounded-full bg-accent text-xs font-bold text-white shrink-0">
                    {(user?.displayName || 'U').charAt(0).toUpperCase()}
                  </div>
                  <span className="hidden md:inline text-sm font-medium text-ink max-w-[120px] truncate">
                    {user?.displayName}
                  </span>
                  <ChevronDown className="h-4 w-4 text-ink-muted shrink-0" />
                </button>

                {profileOpen && (
                  <div className="absolute right-0 mt-2 w-64 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-line bg-surface shadow-2xl z-50">
                    <div className="border-b border-line px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-accent text-sm font-bold text-white shrink-0">
                          {(user?.displayName || 'U').charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-ink">{user?.displayName || 'Trader'}</div>
                          <div className="truncate text-xs text-ink-muted">{user?.email}</div>
                        </div>
                      </div>
                    </div>
                    <div className="p-2 space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          navigate('/settings');
                        }}
                        className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-ink hover:bg-subtle transition-colors"
                      >
                        <Settings className="h-5 w-5 shrink-0 text-ink-secondary" />
                        <span>Settings</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          setClearError(null);
                          setClearModalOpen(true);
                        }}
                        className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-warn hover:bg-warn-soft transition-colors"
                      >
                        <Trash2 className="h-5 w-5 shrink-0" />
                        <span>Clear All Data</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          logout();
                        }}
                        className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-loss hover:bg-loss-soft transition-colors"
                      >
                        <LogOut className="h-5 w-5 shrink-0" />
                        <span>Log Out</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Mobile / Tablet second compact row: Date Range + Import */}
          <div className="mt-2 flex flex-wrap items-center gap-2 lg:hidden">
            <div className="flex flex-1 min-w-[140px] items-center gap-2 rounded-lg border border-line bg-canvas px-2.5 py-2">
              <CalendarRange className="h-4 w-4 text-ink-muted shrink-0" />
              <select
                value={dateFilter.preset}
                onChange={(e) => handlePresetChange(e.target.value)}
                aria-label="Global date range"
                className="w-full bg-transparent text-sm font-medium text-ink focus:outline-none"
              >
                {DATE_PRESETS.map((p) => (
                  <option key={p.value} value={p.value} className="bg-surface text-ink">
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <Button size="md" onClick={() => navigate('/import')} className="py-2 text-sm">
              <Upload className="h-4 w-4" />
              <span>Import</span>
            </Button>

            {dateFilter.preset === 'single' && (
              <input
                type="date"
                value={dateFilter.startDate}
                onChange={(e) => setDateFilter({ preset: 'single', startDate: e.target.value, endDate: e.target.value })}
                className="w-full rounded-md border border-line bg-surface px-2 py-1 text-xs text-ink"
              />
            )}

            {dateFilter.preset === 'custom' && (
              <div className="flex w-full items-center gap-1">
                <input
                  type="date"
                  value={dateFilter.startDate}
                  onChange={(e) => setDateFilter({ ...dateFilter, startDate: e.target.value })}
                  className="flex-1 rounded-md border border-line bg-surface px-2 py-1 text-xs text-ink"
                />
                <span className="text-xs text-ink-muted">to</span>
                <input
                  type="date"
                  value={dateFilter.endDate}
                  onChange={(e) => setDateFilter({ ...dateFilter, endDate: e.target.value })}
                  className="flex-1 rounded-md border border-line bg-surface px-2 py-1 text-xs text-ink"
                />
              </div>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-3 pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:p-4 sm:pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:p-6 lg:pb-6">
          {children}
        </main>
      </div>

      {/* Groww-style Mobile Bottom Tab Bar */}
      <nav
        aria-label="Primary bottom navigation"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-line bg-surface/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {MOBILE_BOTTOM_TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.path}
                to={tab.path}
                end={tab.path === '/'}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] font-medium transition-colors active:scale-95',
                    isActive ? 'text-accent' : 'text-ink-muted hover:text-ink'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <div
                      className={cn(
                        'flex h-7 w-11 items-center justify-center rounded-full transition-colors',
                        isActive ? 'bg-accent-soft' : 'bg-transparent'
                      )}
                    >
                      <Icon className={cn('h-5 w-5', isActive ? 'text-accent' : 'text-ink-muted')} />
                    </div>
                    <span className="truncate leading-none">{tab.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>

      {/* Clear All Data Confirmation Modal */}
      {clearModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[1px]"
            onClick={() => { if (!clearing) setClearModalOpen(false); }}
          />
          <div className="relative z-10 w-full max-w-sm rounded-2xl border border-line bg-surface p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-loss-soft text-loss">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-ink">Clear all imported data?</h2>
                <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                  This removes all uploaded files, trades, P&amp;L, and charges from your device so nothing mismatches with your next file. Your login account stays safe.
                </p>
              </div>
            </div>

            {clearError && (
              <div className="mt-3 rounded-lg border border-loss/30 bg-loss-soft px-3 py-2 text-xs text-loss">
                {clearError}
              </div>
            )}

            <div className="mt-5 flex items-center justify-end gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={clearing}
                onClick={() => setClearModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                disabled={clearing}
                onClick={handleConfirmClearAll}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {clearing ? 'Clearing...' : 'Clear & Import New'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export { Badge };

