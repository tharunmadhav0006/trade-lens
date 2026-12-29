import React, { useState } from 'react';
import { ShieldCheck, Lock, TrendingUp, Receipt, Smartphone } from 'lucide-react';
import {
  apiRequest, discoverWorkingApiBase, getApiBaseUrl, getStorageMode,
  isNativeApp, setApiBaseUrl, setStorageMode, type StorageMode,
} from '@/services/api';
import { useApp } from '@/contexts/AppContext';
import { Button, Card, Input } from '@/components/ui/Primitives';

export function AuthPage() {
  const { setAuthSession } = useApp();
  const [storageMode, setModeState] = useState<StorageMode>(() => getStorageMode());
  const [mode, setMode] = useState<'login' | 'register'>(() => (getStorageMode() === 'local' ? 'register' : 'login'));
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showServer, setShowServer] = useState(false);
  const [serverUrl, setServerUrl] = useState(() => getApiBaseUrl());
  const [connStatus, setConnStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  const changeStorageMode = (next: StorageMode) => {
    setModeState(next);
    setStorageMode(next);
    setError(null);
    setConnStatus(null);
    setShowServer(next === 'server' && isNativeApp());
  };

  const testConnection = async () => {
    setConnStatus(null);
    const clean = serverUrl.trim().replace(/\/+$/, '');
    try {
      const r = await fetch(`${clean}/api/health`, { method: 'GET', credentials: 'omit' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d = await r.json();
      setApiBaseUrl(clean);
      setConnStatus({ ok: true, msg: `Connected (${d.app || 'OK'})` });
    } catch (err: any) {
      setConnStatus({ ok: false, msg: `Cannot reach ${clean} — ${err?.message || 'network error'}` });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      setStorageMode(storageMode);
      if (storageMode === 'server' && isNativeApp()) {
        const found = await discoverWorkingApiBase(serverUrl);
        if (found) {
          setServerUrl(found);
          setConnStatus({ ok: true, msg: `Connected to ${found}` });
        } else {
          throw new Error('Cannot reach PC server. Switch to Phone Storage (Offline) or check Wi-Fi.');
        }
      } else if (storageMode === 'server' && showServer && serverUrl.trim()) {
        setApiBaseUrl(serverUrl);
      }
      const path = mode === 'login' ? '/auth/login' : '/auth/register';
      const body = mode === 'login' ? { email, password } : { displayName, email, password };
      const res = await apiRequest(path, { method: 'POST', body: JSON.stringify(body) });
      await setAuthSession(res.user, res.token);
    } catch (err: any) {
      setError(err?.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center p-4">
      <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
        {/* Left brand panel */}
        <div className="hidden md:flex flex-col justify-between rounded-lg border border-line bg-surface p-8">
          <div>
            <div className="flex items-center gap-2.5">
              <img src="/icon-192.png" alt="TradeLedger" className="h-9 w-9 rounded-lg object-cover border border-line bg-[#0D1F1B]" />
              <div>
                <div className="text-lg font-semibold text-ink tracking-tight">TradeLedger</div>
                <div className="text-xs text-ink-muted">Personal F&amp;O Trading Intelligence</div>
              </div>
            </div>
            <h2 className="mt-8 text-2xl font-semibold tracking-tight text-ink leading-snug">
              Know your real profit after every brokerage fee, tax, and charge.
            </h2>
            <p className="mt-3 text-sm text-ink-secondary leading-relaxed">
              Import broker reports, match trades with exact decimal FIFO accounting, track capital separately from P&amp;L, and inspect every day in one private workspace.
            </p>
            <div className="mt-8 space-y-4">
              <div className="flex items-start gap-3">
                <TrendingUp className="h-4 w-4 text-accent mt-0.5 shrink-0" />
                <div className="text-xs text-ink-secondary">
                  <strong className="text-ink">Exact decimal calculations.</strong> Zero floating-point drift across partial exits, reversals, and overnight holds.
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Receipt className="h-4 w-4 text-accent mt-0.5 shrink-0" />
                <div className="text-xs text-ink-secondary">
                  <strong className="text-ink">Honest charges tracking.</strong> Clearly separates actual, allocated, estimated, and unavailable charges.
                </div>
              </div>
              <div className="flex items-start gap-3">
                <ShieldCheck className="h-4 w-4 text-accent mt-0.5 shrink-0" />
                <div className="text-xs text-ink-secondary">
                  <strong className="text-ink">Private &amp; local-first.</strong> Never asks for Groww passwords, trading PINs, or OTPs.
                </div>
              </div>
            </div>
          </div>
          <div className="pt-6 border-t border-line text-[11px] text-ink-muted flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5" />
            <span>Passwords hashed with scrypt · Server-side session isolation · INR / Asia/Kolkata</span>
          </div>
        </div>

        {/* Right form panel */}
        <Card className="p-6 sm:p-8 flex flex-col justify-center">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <h1 className="text-lg font-semibold text-ink">
                {mode === 'login' ? 'Sign in to TradeLedger' : 'Create local workspace'}
              </h1>
              <p className="mt-1 text-xs text-ink-muted">
                {mode === 'login' ? 'Access your private trading ledger.' : 'Set up your single-user account in seconds.'}
              </p>
            </div>
          </div>

          <div className="mb-5 grid grid-cols-2 rounded-md border border-line bg-canvas p-1">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(null); }}
              className={`rounded py-1.5 text-xs font-medium transition-colors ${mode === 'login' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'}`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setError(null); }}
              className={`rounded py-1.5 text-xs font-medium transition-colors ${mode === 'register' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'}`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-secondary">Your Name</label>
                <Input
                  required
                  placeholder="e.g. Arjun Mehta"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-secondary">Email</label>
              <Input
                type="email"
                required
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-secondary">Password</label>
              <Input
                type="password"
                required
                minLength={mode === 'register' ? 8 : 1}
                placeholder={mode === 'register' ? 'At least 8 characters' : 'Your password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            {error && (
              <div className="rounded-md border border-loss/30 bg-loss-soft px-3 py-2 text-xs text-loss">
                {error}
              </div>
            )}

            <Button type="submit" className="w-full" size="lg" disabled={loading}>
              {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account & Enter'}
            </Button>
          </form>

          <div className="mt-5 space-y-2.5">
            <div className="rounded-lg border border-line bg-canvas p-2.5 text-[11px] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-medium text-ink-secondary">
                  <Smartphone className="h-3.5 w-3.5 text-profit" /> Storage Mode
                </span>
                <div className="inline-flex rounded-md border border-line bg-surface p-0.5">
                  <button
                    type="button"
                    onClick={() => changeStorageMode('local')}
                    className={`rounded px-2 py-0.5 text-[10px] font-medium transition-colors ${storageMode === 'local' ? 'bg-profit text-white' : 'text-ink-muted hover:text-ink'}`}
                  >
                    Phone (Offline)
                  </button>
                  <button
                    type="button"
                    onClick={() => changeStorageMode('server')}
                    className={`rounded px-2 py-0.5 text-[10px] font-medium transition-colors ${storageMode === 'server' ? 'bg-profit text-white' : 'text-ink-muted hover:text-ink'}`}
                  >
                    PC Server
                  </button>
                </div>
              </div>
              {storageMode === 'local' ? (
                <p className="text-[10px] text-ink-muted">
                  All trades, charges &amp; files are saved directly inside your <strong>phone storage</strong>. Works 100% offline — no PC or Wi-Fi needed!
                </p>
              ) : (
                <div className="space-y-1.5 pt-1">
                  <div className="flex gap-1.5">
                    <Input
                      placeholder="http://192.168.1.27:8000"
                      value={serverUrl}
                      onChange={(e) => setServerUrl(e.target.value)}
                      className="py-1.5 text-xs"
                    />
                    <Button type="button" variant="secondary" size="sm" onClick={testConnection}>
                      Test
                    </Button>
                  </div>
                  {connStatus && (
                    <div className={`text-[10px] font-medium ${connStatus.ok ? 'text-profit' : 'text-loss'}`}>
                      {connStatus.msg}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

