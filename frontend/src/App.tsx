import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppProvider, useApp } from '@/contexts/AppContext';
import { AppShell } from '@/layouts/AppShell';
import { AuthPage } from '@/pages/AuthPage';
import { OverviewPage } from '@/pages/OverviewPage';
import { ImportPage } from '@/pages/ImportPage';
import { TradesPage } from '@/pages/TradesPage';
import { PnlPage } from '@/pages/PnlPage';
import { CalendarPage } from '@/pages/CalendarPage';
import { ChargesPage } from '@/pages/ChargesPage';
import { CapitalPage } from '@/pages/CapitalPage';
import { RiskPage } from '@/pages/RiskPage';
import { AnalystPage } from '@/pages/AnalystPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { SettingsPage } from '@/pages/SettingsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function AppRoutes() {
  const { user, authLoading } = useApp();

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-ink-muted">
        Loading TradeLedger...
      </div>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<OverviewPage />} />
        <Route path="/import" element={<ImportPage />} />
        <Route path="/trades" element={<TradesPage />} />
        <Route path="/pnl" element={<PnlPage />} />
        <Route path="/calendar" element={<CalendarPage />} />
        <Route path="/charges" element={<ChargesPage />} />
        <Route path="/capital" element={<CapitalPage />} />
        <Route path="/risk" element={<RiskPage />} />
        <Route path="/analyst" element={<AnalystPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AppProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AppProvider>
    </QueryClientProvider>
  );
}

export default App;

