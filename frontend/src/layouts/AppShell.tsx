import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Upload, History, TrendingUp, Calendar,
  Receipt, Wallet, ShieldAlert, Bot,
  FileSpreadsheet, Settings, ChevronLeft, ChevronRight, Sun, Moon,
  Menu, X, LogOut, CalendarRange, AlertTriangle,
} from 'lucide-react';
import { useApp, DATE_PRESETS } from '@/contexts/AppContext';
import { cn, formatTimestampIST } from '@/utils/format';
import { Badge, Button } from '@/components/ui/Primitives';

const NAV_ITEMS = [
  { path: '/', label: 'Overview', icon: LayoutDashboard },
  { path: '/import', label: 'Import Reports', icon: Upload },
  { path: '/trades', label: 'Trade History', icon: History },
  { path: '/pnl', label: 'Profit & Loss', icon: TrendingUp },
  { path: '/calendar', label: 'Trading Calendar', icon: Calendar },
  { path: '/charges', label: 'Charges Analysis', icon: Receipt },
  { path: '/capital', label: 'Capital Management', icon: Wallet },
  { path: '/risk', label: 'Risk Management', icon: ShieldAlert },
  { path: '/analyst', label: 'AI Analyst', icon: Bot },
  { path: '/reports', label: 'Reports', icon: FileSpreadsheet },
  { path: '/settings', label: 'Settings', icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, settings, lastImport, theme, toggleTheme, logout, dateFilter, setDateFilter } = useApp();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const currentNav = NAV_ITEMS.find((n) => n.path === location.pathname) || NAV_ITEMS[0];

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
      <div className={cn('flex h-[60px] items-center border-b border-line px-3', collapsed ? 'justify-center' : 'justify-between')}>
        {!collapsed && (
          <div className="flex items-center gap-2.5">
            <img src="/icon-192.png" alt="TradeLedger" className="h-7 w-7 rounded-lg object-cover border border-line bg-[#0D1F1B]" />
            <div className="leading-tight">
              <div className="text-sm font-semibold text-ink tracking-tight">TradeLedger</div>
              <div className="text-[10px] text-ink-muted">F&amp;O Intelligence</div>
            </div>
          </div>
        )}
        <button
          onClick={() => setCollapsed((v) => !v)}
          className="hidden lg:flex h-7 w-7 items-center justify-center rounded-md text-ink-muted hover:bg-subtle hover:text-ink"
          aria-label="Toggle sidebar"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden rounded-md p-1 text-ink-muted hover:bg-subtle"
          aria-label="Close menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-0.5">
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
                  'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors',
                  collapsed && 'justify-center px-0',
                  isActive
                    ? 'bg-accent-soft text-accent'
                    : 'text-ink-secondary hover:bg-subtle hover:text-ink'
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-line p-2">
        <button
          onClick={logout}
          title="Sign out"
          className={cn(
            'flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium text-ink-secondary hover:bg-subtle hover:text-loss transition-colors',
            collapsed && 'justify-center px-0'
          )}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {!collapsed && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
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
        <header className="sticky top-0 z-30 flex min-h-[60px] flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-2 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-md p-1.5 text-ink-secondary hover:bg-subtle"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-base font-semibold tracking-tight text-ink">{currentNav.label}</h1>
              <p className="hidden sm:block text-[11px] text-ink-muted">
                Last import: {lastImport?.committed_at ? formatTimestampIST(lastImport.committed_at) : 'No imports yet'}
                {' · '}IST (Asia/Kolkata)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Global Date-Range Selector */}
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
              <span className="hidden sm:inline">Import</span>
            </Button>

            <button
              onClick={toggleTheme}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-line bg-surface text-ink-secondary hover:bg-subtle hover:text-ink"
              aria-label="Toggle light/dark theme"
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <div className="hidden md:flex items-center gap-2 rounded-md border border-line bg-canvas px-2.5 py-1">
              <div className="flex h-5 w-5 items-center justify-center rounded-full bg-accent text-[10px] font-semibold text-white">
                {(user?.displayName || 'U').charAt(0).toUpperCase()}
              </div>
              <span className="text-xs font-medium text-ink max-w-[110px] truncate">
                {user?.displayName}
              </span>
            </div>
          </div>
        </header>

        {/* Honest synthetic data indicator banner */}
        {settings?.has_synthetic_data === 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-warn/30 bg-warn-soft px-4 py-1.5 text-xs text-warn lg:px-6">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>
                <strong>Synthetic demo data active.</strong> These records are labeled demonstration fixtures — not real Groww imports.
              </span>
            </div>
            <button
              onClick={() => navigate('/import')}
              className="font-semibold underline hover:opacity-80"
            >
              Manage / Delete in Import Reports
            </button>
          </div>
        )}

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 lg:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}

export { Badge };

