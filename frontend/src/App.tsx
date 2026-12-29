import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppProvider, useApp } from '@/contexts/AppContext';
import { AppShell } from '@/layouts/AppShell';
import { AuthPage } from '@/pages/AuthPage';
import { OverviewPage } from '@/pages/OverviewPage';
import { ImportPage, dispatchIncomingSharedFile } from '@/pages/ImportPage';
import { TradesPage } from '@/pages/TradesPage';
import { PnlPage } from '@/pages/PnlPage';
import { CalendarPage } from '@/pages/CalendarPage';
import { ChargesPage } from '@/pages/ChargesPage';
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

function base64ToFile(base64: string, fileName: string, mimeType: string): File {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], fileName, { type: mimeType || 'application/octet-stream' });
}

declare global {
  interface Window {
    __tlReceiveSharedFile?: (fileName: string, base64: string, mimeType: string) => void;
    __tlPendingSharedFile?: { fileName: string; base64: string; mimeType: string };
  }
}

function SharedFileBridge() {
  const navigate = useNavigate();

  useEffect(() => {
    const handle = (fileName: string, base64: string, mimeType: string) => {
      const file = base64ToFile(base64, fileName || 'groww_report.xlsx', mimeType);
      dispatchIncomingSharedFile(file);
      navigate('/import');
    };
    window.__tlReceiveSharedFile = handle;

    if (window.__tlPendingSharedFile) {
      const p = window.__tlPendingSharedFile;
      window.__tlPendingSharedFile = undefined;
      handle(p.fileName, p.base64, p.mimeType);
    }

    return () => {
      delete window.__tlReceiveSharedFile;
    };
  }, [navigate]);

  return null;
}

function AppRoutes() {
  const { user, authLoading } = useApp();

  if (authLoading) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-canvas text-sm text-ink-muted">
        Loading TradeLedger...
      </div>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  return (
    <AppShell>
      <SharedFileBridge />
      <Routes>
        <Route path="/" element={<OverviewPage />} />
        <Route path="/import" element={<ImportPage />} />
        <Route path="/trades" element={<TradesPage />} />
        <Route path="/pnl" element={<PnlPage />} />
        <Route path="/calendar" element={<CalendarPage />} />
        <Route path="/charges" element={<ChargesPage />} />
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
