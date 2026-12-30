import React, { useEffect, useRef, useState, useCallback } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppProvider, useApp } from '@/contexts/AppContext';
import { AppShell } from '@/layouts/AppShell';
import { SplashScreen } from '@/components/SplashScreen';
import { LockScreen } from '@/components/LockScreen';
import { tryCloseTopOverlay } from '@/utils/backHandler';
import { loadAppLockConfig, saveAppLockConfig } from '@/utils/appLock';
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
    __tlHandleBack?: () => 'handled' | 'exit';
  }
}

/**
 * Intercepts phone back gestures/buttons:
 * 1) Closes any open drawer, profile dropdown, or modal first.
 * 2) Otherwise steps back to the previous in-app page visited.
 * 3) If no previous page exists and user is off Dashboard, navigates to Dashboard (/).
 * 4) Only returns 'exit' when already on Dashboard with no overlays open.
 */
function NavigationBackBridge() {
  const navigate = useNavigate();
  const location = useLocation();
  const stackRef = useRef<string[]>([location.pathname || '/']);
  const poppingRef = useRef(false);

  // Track visited routes cleanly without duplicate consecutive entries
  useEffect(() => {
    const current = location.pathname || '/';
    if (poppingRef.current) {
      poppingRef.current = false;
      return;
    }
    const stack = stackRef.current;
    // Reset stack cleanly when landing back on Dashboard root after direct navigation
    if (current === '/' && stack[stack.length - 1] !== '/') {
      stackRef.current = ['/'];
      return;
    }
    if (stack[stack.length - 1] !== current) {
      stack.push(current);
      if (stack.length > 30) stack.shift();
    }
  }, [location.pathname]);

  useEffect(() => {
    window.__tlHandleBack = () => {
      if (tryCloseTopOverlay()) {
        return 'handled';
      }
      const stack = stackRef.current;
      const current = location.pathname || '/';

      if (stack.length > 1) {
        stack.pop();
        const prev = stack[stack.length - 1] || '/';
        poppingRef.current = true;
        navigate(prev, { replace: true });
        return 'handled';
      }

      if (current !== '/') {
        stackRef.current = ['/'];
        poppingRef.current = true;
        navigate('/', { replace: true });
        return 'handled';
      }

      return 'exit';
    };

    return () => {
      delete window.__tlHandleBack;
    };
  }, [location.pathname, navigate]);

  return null;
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

function AppRoutes({ splashActive }: { splashActive: boolean }) {
  const { user, authLoading } = useApp();
  const [lockCfg, setLockCfg] = useState(() => loadAppLockConfig());
  const [isLocked, setIsLocked] = useState(() => loadAppLockConfig().enabled);

  // Sync lock state if user changes App Lock settings from Settings page
  useEffect(() => {
    const onChanged = () => {
      const latest = loadAppLockConfig();
      setLockCfg(latest);
    };
    window.addEventListener('tl-lock-config-changed', onChanged);
    return () => window.removeEventListener('tl-lock-config-changed', onChanged);
  }, []);

  // Auto-lock when app returns from background (after >= 2s hidden)
  useEffect(() => {
    if (!user || !lockCfg.enabled) return;
    let hiddenAt = 0;
    const onVis = () => {
      if (document.hidden) {
        hiddenAt = Date.now();
      } else if (hiddenAt > 0 && Date.now() - hiddenAt >= 2000) {
        setIsLocked(true);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [user, lockCfg.enabled]);

  if (authLoading) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[#0D1F1B] text-sm text-[#A6AAB3]">
        Loading Trade Lens...
      </div>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  // Right after entering Name + Email (first time, before a PIN is configured), go straight to Set PIN & Biometric page!
  if (!splashActive && !lockCfg.enabled && !lockCfg.promptDismissed) {
    return (
      <LockScreen
        mode="setup"
        userName={user.displayName}
        onSetupComplete={(pinHash, enableBio) => {
          const next = { enabled: true, pinHash, biometricEnabled: enableBio, promptDismissed: true };
          saveAppLockConfig(next);
          setLockCfg(next);
          setIsLocked(false);
          window.dispatchEvent(new Event('tl-lock-config-changed'));
        }}
      />
    );
  }

  return (
    <>
      <AppShell>
        <NavigationBackBridge />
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

      {/* Active App Lock Screen (shows after splash completes) */}
      {!splashActive && isLocked && lockCfg.enabled && (
        <LockScreen
          mode="unlock"
          userName={user.displayName}
          storedPinHash={lockCfg.pinHash}
          biometricEnabled={lockCfg.biometricEnabled}
          onUnlock={() => setIsLocked(false)}
        />
      )}
    </>
  );
}

export function App() {
  const [showSplash, setShowSplash] = useState(true);
  const handleSplashDone = useCallback(() => setShowSplash(false), []);

  return (
    <QueryClientProvider client={queryClient}>
      <AppProvider>
        <BrowserRouter>
          <AppRoutes splashActive={showSplash} />
        </BrowserRouter>
        {showSplash && <SplashScreen onFinish={handleSplashDone} />}
      </AppProvider>
    </QueryClientProvider>
  );
}

export default App;
