import React, { useState } from 'react';
import { apiRequest } from '@/services/api';
import { useApp } from '@/contexts/AppContext';
import { Button, Card, Input } from '@/components/ui/Primitives';

/**
 * Subtle creative trading-market background: rising green & falling red trend lines,
 * sleek arrowheads, and faint candlestick silhouettes.
 */
function TradingBackground() {
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
      <svg
        viewBox="0 0 1200 900"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full opacity-[0.22] dark:opacity-[0.18]"
      >
        <defs>
          <linearGradient id="greenLineGrad" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="#00D09C" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#00D09C" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id="redLineGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FF6B4A" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#FF6B4A" stopOpacity="0.9" />
          </linearGradient>
          <linearGradient id="greenArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#00D09C" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#00D09C" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Subtle grid */}
        <g stroke="currentColor" className="text-line" strokeWidth="1" opacity="0.45">
          <line x1="0" y1="180" x2="1200" y2="180" />
          <line x1="0" y1="360" x2="1200" y2="360" />
          <line x1="0" y1="540" x2="1200" y2="540" />
          <line x1="0" y1="720" x2="1200" y2="720" />
          <line x1="240" y1="0" x2="240" y2="900" />
          <line x1="480" y1="0" x2="480" y2="900" />
          <line x1="720" y1="0" x2="720" y2="900" />
          <line x1="960" y1="0" x2="960" y2="900" />
        </g>

        {/* Faint candlesticks */}
        <g opacity="0.45">
          <line x1="110" y1="540" x2="110" y2="670" stroke="#00D09C" strokeWidth="2.5" />
          <rect x="98" y="575" width="24" height="65" rx="4" fill="#00D09C" />

          <line x1="170" y1="500" x2="170" y2="610" stroke="#FF6B4A" strokeWidth="2.5" />
          <rect x="158" y="525" width="24" height="55" rx="4" fill="#FF6B4A" />

          <line x1="230" y1="450" x2="230" y2="580" stroke="#00D09C" strokeWidth="2.5" />
          <rect x="218" y="478" width="24" height="72" rx="4" fill="#00D09C" />

          <line x1="920" y1="220" x2="920" y2="360" stroke="#00D09C" strokeWidth="2.5" />
          <rect x="908" y="255" width="24" height="70" rx="4" fill="#00D09C" />

          <line x1="980" y1="270" x2="980" y2="410" stroke="#FF6B4A" strokeWidth="2.5" />
          <rect x="968" y="300" width="24" height="78" rx="4" fill="#FF6B4A" />

          <line x1="1040" y1="180" x2="1040" y2="320" stroke="#00D09C" strokeWidth="2.5" />
          <rect x="1028" y="210" width="24" height="80" rx="4" fill="#00D09C" />

          <line x1="1100" y1="130" x2="1100" y2="260" stroke="#00D09C" strokeWidth="2.5" />
          <rect x="1088" y="155" width="24" height="70" rx="4" fill="#00D09C" />
        </g>

        {/* Rising green trade line + soft area + bold arrow tip */}
        <path
          d="M-20,760 L140,660 L260,700 L430,520 L560,570 L760,340 L890,390 L1090,140 L1090,920 L-20,920 Z"
          fill="url(#greenArea)"
        />
        <polyline
          points="-20,760 140,660 260,700 430,520 560,570 760,340 890,390 1090,140"
          fill="none"
          stroke="url(#greenLineGrad)"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polyline
          points="1038,148 1090,140 1084,194"
          fill="none"
          stroke="#00D09C"
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Falling red counter-trend line + arrow tip */}
        <polyline
          points="40,140 210,260 330,210 500,400 660,360 850,620 990,585 1130,760"
          fill="none"
          stroke="url(#redLineGrad)"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="10 8"
        />
        <polyline
          points="1078,754 1130,760 1122,708"
          fill="none"
          stroke="#FF6B4A"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Crisp mini accent arrows */}
        <g stroke="#00D09C" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.8">
          <path d="M180 410 L215 375 M190 375 H215 V400" />
          <path d="M710 210 L750 170 M722 170 H750 V198" />
        </g>
        <g stroke="#FF6B4A" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.75">
          <path d="M380 650 L415 685 M390 685 H415 V660" />
          <path d="M890 680 L925 715 M900 715 H925 V690" />
        </g>
      </svg>
    </div>
  );
}

export function AuthPage() {
  const { setAuthSession } = useApp();
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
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
    <div className="relative min-h-[100dvh] w-full overflow-y-auto bg-canvas">
      <TradingBackground />

      {/* Top-anchored on mobile so opening the keyboard NEVER pushes fields off-screen */}
      <div className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-md flex-col justify-start px-4 pb-10 pt-8 sm:justify-center sm:py-10">
        {/* Brand Header */}
        <div className="mb-6 flex flex-col items-center text-center">
          <img
            src="/icon-192.png"
            alt="TradeLedger"
            className="h-14 w-14 rounded-2xl border border-line bg-[#0D1F1B] object-cover shadow-lg"
          />
          <h1 className="mt-3 text-xl font-bold tracking-tight text-ink">TradeLedger</h1>
          <p className="mt-0.5 text-xs text-ink-muted">Simple F&amp;O profit, loss &amp; charges tracker</p>
        </div>

        {/* Clean Glass-subtle Card */}
        <Card className="rounded-2xl border border-line bg-surface/95 p-5 shadow-xl backdrop-blur-sm sm:p-6">
          <div className="mb-5 grid grid-cols-2 rounded-lg border border-line bg-canvas p-1">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(null); }}
              className={`rounded-md py-2 text-xs font-semibold transition-colors ${
                mode === 'login' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setError(null); }}
              className={`rounded-md py-2 text-xs font-semibold transition-colors ${
                mode === 'register' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'register' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-secondary">Your Name</label>
                <Input
                  required
                  autoComplete="name"
                  placeholder="Enter your name"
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
                autoComplete="email"
                inputMode="email"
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
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                minLength={mode === 'register' ? 8 : 1}
                placeholder={mode === 'register' ? 'At least 8 characters' : 'Your password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            {error && (
              <div className="rounded-lg border border-loss/30 bg-loss-soft px-3 py-2 text-xs text-loss">
                {error}
              </div>
            )}

            <Button type="submit" className="w-full rounded-lg py-2.5 text-sm font-semibold" disabled={loading}>
              {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
            </Button>
          </form>
        </Card>

        <p className="mt-4 text-center text-[11px] text-ink-muted">
          100% private · Saved directly on your device
        </p>
      </div>
    </div>
  );
}
