import React, { useState, useRef, useEffect } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  LayoutDashboard, Upload, History, TrendingUp, Calendar,
  Receipt, Settings, ChevronLeft, ChevronRight, Sun, Moon,
  Menu, X, LogOut, CalendarRange, Trash2, AlertTriangle, ChevronDown,
} from 'lucide-react';
import { useApp, DATE_PRESETS } from '@/contexts/AppContext';
import { apiRequest } from '@/services/api';
import { cn } from '@/utils/format';
import { Badge, Button } from '@/components/ui/Primitives';

const NAV_ITEMS = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/import', label: 'Import Reports', icon: Upload },
  { path: '/trades', label: 'Trade History', icon: History },
  { path: '/pnl', label: 'Profit & Loss', icon: TrendingUp },
  { path: '/calendar', label: 'Trading Calendar', icon: Calendar },
  { path: '/charges', label: 'Charges', icon: Receipt },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, theme, toggleTheme, logout, refreshAuth, dateFilter, setDateFilter } = useApp();
  const qc = useQueryClient();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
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

  const SidebarContent = (
    <div className="flex h-full flex-col">
      <div className={cn('flex h-[64px] items-center border-b border-line px-4', collapsed ? 'justify-center' : 'justify-between')}>
        {!collapsed && (
          <div className="flex items-center gap-3">
            <img src="/icon-192.png" alt="Trade Lens" className="h-8 w-8 rounded-lg object-cover border border-line bg-[#0D1F1B]" />
            <div className="leading-tight">
              <div className="text-[15px] font-bold text-ink tracking-tight">Trade Lens</div>
              <div className="text-[11px] text-ink-muted">F&amp;O Intelligence</div>
            </div>
          </div>
        )}
        <button
          onClick={() => setCollapsed((v) => !v)}
          className="hidden lg:flex h-8 w-8 items-center justify-center rounded-md text-ink-muted hover:bg-subtle hover:text-ink"
          aria-label="Toggle sidebar"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-subtle"
          aria-label="Close menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              onClick={() => setMobileOpen(false)}
              title={collapsed ? item.label : undefined}
              className={({ isActive }) =>
                cn(
                  'flex min-h-[44px] items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors',
                  collapsed && 'justify-center px-0',
                  isActive
                    ? 'bg-accent-soft text-accent'
                    : 'text-ink-secondary hover:bg-subtle hover:text-ink'
                )
              }
            >
              <Icon className="h-5 w-5 shrink-0" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </NavLink>
          );
        })}
      </nav>
    </div>
  );

  return (
    <div className="flex min-h-[100dvh] w-full overflow-x-clip bg-canvas text-ink">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          'hidden lg:block shrink-0 border-r border-line bg-surface sticky top-0 h-screen transition-all duration-150',
          collapsed ? 'w-[64px]' : 'w-[232px]'
        )}
      >
        {SidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 h-full w-[250px] border-r border-line bg-surface">
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-line bg-surface px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-4 lg:px-6">
          <div className="flex min-h-[44px] flex-wrap items-center justify-between gap-2">
            {/* Left: Menu + Page title */}
            <div className="flex items-center gap-2 min-w-0">
              <button
                onClick={() => setMobileOpen(true)}
                className="lg:hidden flex h-10 w-10 items-center justify-center rounded-lg text-ink-secondary hover:bg-subtle shrink-0"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <h1 className="truncate text-[17px] sm:text-base font-semibold tracking-tight text-ink">{currentTitle}</h1>
            </div>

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

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-4 lg:p-6">
          {children}
        </main>
      </div>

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

