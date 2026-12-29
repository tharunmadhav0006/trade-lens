import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { apiRequest, setStoredToken } from '@/services/api';

export interface UserInfo {
  id: string;
  email: string;
  displayName: string;
  role: string;
}

export interface LastImportInfo {
  committed_at: string;
  broker_name: string;
  report_type: string;
  is_synthetic: number;
}

export interface DateFilterState {
  preset: string;
  startDate: string;
  endDate: string;
}

interface AppContextValue {
  user: UserInfo | null;
  settings: Record<string, any> | null;
  lastImport: LastImportInfo | null;
  authLoading: boolean;
  refreshAuth: () => Promise<void>;
  setAuthSession: (user: UserInfo, token?: string) => Promise<void>;
  logout: () => Promise<void>;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  setTheme: (t: 'light' | 'dark') => void;
  dateFilter: DateFilterState;
  setDateFilter: (f: DateFilterState) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const DATE_PRESETS = [
  { value: 'all', label: 'All Time' },
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'this_week', label: 'This Week' },
  { value: 'last_week', label: 'Last Week' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
  { value: 'this_year', label: 'This Year' },
  { value: 'financial_year', label: 'Financial Year (FY)' },
  { value: 'single', label: 'Single Date' },
  { value: 'custom', label: 'Custom Range' },
];

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [settings, setSettings] = useState<Record<string, any> | null>(null);
  const [lastImport, setLastImport] = useState<LastImportInfo | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [theme, setThemeState] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('tl_theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // ignore
    }
    return 'dark';
  });

  const [dateFilter, setDateFilter] = useState<DateFilterState>({
    preset: 'all',
    startDate: '',
    endDate: '',
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('tl_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const refreshAuth = useCallback(async () => {
    try {
      const data = await apiRequest('/auth/me');
      setUser(data.user);
      setSettings(data.settings);
      setLastImport(data.lastImport);
      if (data.settings?.theme === 'light' || data.settings?.theme === 'dark') {
        setThemeState(data.settings.theme);
      }
    } catch {
      setUser(null);
      setSettings(null);
      setLastImport(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const setAuthSession = async (nextUser: UserInfo, token?: string) => {
    if (token) setStoredToken(token);
    setUser(nextUser);
    await refreshAuth();
  };

  const logout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setStoredToken(null);
    setUser(null);
    setSettings(null);
    setLastImport(null);
  };

  const setTheme = (t: 'light' | 'dark') => {
    setThemeState(t);
    if (user) {
      apiRequest('/settings', { method: 'PUT', body: JSON.stringify({ theme: t }) }).catch(() => {});
    }
  };

  const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark');

  return (
    <AppContext.Provider
      value={{
        user,
        settings,
        lastImport,
        authLoading,
        refreshAuth,
        setAuthSession,
        logout,
        theme,
        toggleTheme,
        setTheme,
        dateFilter,
        setDateFilter,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

