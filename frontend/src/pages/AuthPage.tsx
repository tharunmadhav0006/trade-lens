import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { apiRequest } from '@/services/api';
import { useApp } from '@/contexts/AppContext';
import { Button, Card, Input } from '@/components/ui/Primitives';

/**
 * Vivid, portrait- and desktop-aware trading-market background:
 * glowing rising green & falling red trend lines with sharp arrowheads,
 * candlesticks, volume bars, and soft emerald/coral ambient highlights.
 */
function TradingBackground() {
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
      {/* Ambient emerald & coral spotlights */}
      <div
        className="absolute -top-24 right-[-18%] h-80 w-80 rounded-full opacity-[0.35] blur-3xl dark:opacity-[0.28]"
        style={{ background: 'radial-gradient(circle, #00D09C 0%, transparent 70%)' }}
      />
      <div
        className="absolute bottom-[-8%] left-[-15%] h-80 w-80 rounded-full opacity-[0.25] blur-3xl dark:opacity-[0.22]"
        style={{ background: 'radial-gradient(circle, #FF6B4A 0%, transparent 70%)' }}
      />
      <div
        className="absolute bottom-[8%] right-[-10%] h-72 w-72 rounded-full opacity-[0.30] blur-3xl dark:opacity-[0.25]"
        style={{ background: 'radial-gradient(circle, #00D09C 0%, transparent 70%)' }}
      />

      {/* Mobile portrait SVG — framed so candles, lines & arrowheads sit clearly in view */}
      <svg
        viewBox="0 0 430 932"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full sm:hidden"
      >
        <defs>
          <filter id="mGlowGreen" x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="4.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="mGlowRed" x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <linearGradient id="mGreenLine" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="#00D09C" stopOpacity="0.35" />
            <stop offset="55%" stopColor="#00E8AE" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#00D09C" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="mRedLine" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FF6B4A" stopOpacity="0.35" />
            <stop offset="55%" stopColor="#FF6B4A" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#FF5A36" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="mGreenArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#00D09C" stopOpacity="0.34" />
            <stop offset="65%" stopColor="#00D09C" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#00D09C" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="mRedArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FF6B4A" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#FF6B4A" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Subtle terminal grid */}
        <g stroke="currentColor" className="text-line" strokeWidth="1" opacity="0.55">
          <line x1="0" y1="150" x2="430" y2="150" strokeDasharray="4 6" />
          <line x1="0" y1="310" x2="430" y2="310" strokeDasharray="4 6" />
          <line x1="0" y1="470" x2="430" y2="470" strokeDasharray="4 6" />
          <line x1="0" y1="630" x2="430" y2="630" strokeDasharray="4 6" />
          <line x1="0" y1="790" x2="430" y2="790" strokeDasharray="4 6" />
          <line x1="86" y1="0" x2="86" y2="932" strokeDasharray="4 6" />
          <line x1="172" y1="0" x2="172" y2="932" strokeDasharray="4 6" />
          <line x1="258" y1="0" x2="258" y2="932" strokeDasharray="4 6" />
          <line x1="344" y1="0" x2="344" y2="932" strokeDasharray="4 6" />
        </g>

        {/* Top header corner candlesticks */}
        <g opacity="0.72">
          <line x1="32" y1="76" x2="32" y2="148" stroke="#00D09C" strokeWidth="2" />
          <rect x="25" y="92" width="14" height="38" rx="3" fill="#00D09C" />
          <line x1="56" y1="54" x2="56" y2="128" stroke="#FF6B4A" strokeWidth="2" />
          <rect x="49" y="72" width="14" height="32" rx="3" fill="#FF6B4A" />
          <line x1="80" y1="38" x2="80" y2="106" stroke="#00D09C" strokeWidth="2" />
          <rect x="73" y="50" width="14" height="38" rx="3" fill="#00D09C" />
        </g>

        {/* Top-right rising sparkline + crisp upward arrow */}
        <g filter="url(#mGlowGreen)" opacity="0.9">
          <polyline
            points="318,128 344,104 364,114 400,66"
            fill="none"
            stroke="url(#mGreenLine)"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <polygon points="406,56 388,63 402,77" fill="#00D09C" />
        </g>

        {/* Top-left subtle falling red accent arrow */}
        <g filter="url(#mGlowRed)" opacity="0.82">
          <polyline
            points="24,186 58,214 78,202 108,232"
            fill="none"
            stroke="url(#mRedLine)"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="6 5"
          />
          <polygon points="115,239 108,221 97,233" fill="#FF5A36" />
        </g>

        {/* Lower hero trading chart (fully visible below the login card!) */}
        {/* Volume bars at bottom */}
        <g opacity="0.32">
          <rect x="18" y="882" width="12" height="50" rx="2" fill="#00D09C" />
          <rect x="38" y="896" width="12" height="36" rx="2" fill="#FF6B4A" />
          <rect x="58" y="870" width="12" height="62" rx="2" fill="#00D09C" />
          <rect x="78" y="888" width="12" height="44" rx="2" fill="#00D09C" />
          <rect x="98" y="864" width="12" height="68" rx="2" fill="#FF6B4A" />
          <rect x="118" y="892" width="12" height="40" rx="2" fill="#00D09C" />
          <rect x="138" y="856" width="12" height="76" rx="2" fill="#00D09C" />
          <rect x="158" y="880" width="12" height="52" rx="2" fill="#FF6B4A" />
          <rect x="178" y="868" width="12" height="64" rx="2" fill="#00D09C" />
          <rect x="198" y="886" width="12" height="46" rx="2" fill="#FF6B4A" />
          <rect x="218" y="850" width="12" height="82" rx="2" fill="#00D09C" />
          <rect x="238" y="874" width="12" height="58" rx="2" fill="#00D09C" />
          <rect x="258" y="860" width="12" height="72" rx="2" fill="#FF6B4A" />
          <rect x="278" y="844" width="12" height="88" rx="2" fill="#00D09C" />
          <rect x="298" y="868" width="12" height="64" rx="2" fill="#00D09C" />
          <rect x="318" y="838" width="12" height="94" rx="2" fill="#00D09C" />
          <rect x="338" y="862" width="12" height="70" rx="2" fill="#FF6B4A" />
          <rect x="358" y="830" width="12" height="102" rx="2" fill="#00D09C" />
          <rect x="378" y="818" width="12" height="114" rx="2" fill="#00D09C" />
          <rect x="398" y="846" width="12" height="86" rx="2" fill="#00D09C" />
        </g>

        {/* Detailed lower candlesticks */}
        <g opacity="0.72">
          <line x1="36" y1="736" x2="36" y2="830" stroke="#00D09C" strokeWidth="2.5" />
          <rect x="27" y="762" width="18" height="44" rx="3" fill="#00D09C" />

          <line x1="76" y1="712" x2="76" y2="808" stroke="#FF6B4A" strokeWidth="2.5" />
          <rect x="67" y="734" width="18" height="46" rx="3" fill="#FF6B4A" />

          <line x1="116" y1="696" x2="116" y2="796" stroke="#00D09C" strokeWidth="2.5" />
          <rect x="107" y="720" width="18" height="52" rx="3" fill="#00D09C" />

          <line x1="156" y1="684" x2="156" y2="778" stroke="#00D09C" strokeWidth="2.5" />
          <rect x="147" y="704" width="18" height="44" rx="3" fill="#00D09C" />

          <line x1="196" y1="664" x2="196" y2="766" stroke="#FF6B4A" strokeWidth="2.5" />
          <rect x="187" y="690" width="18" height="48" rx="3" fill="#FF6B4A" />

          <line x1="236" y1="646" x2="236" y2="748" stroke="#00D09C" strokeWidth="2.5" />
          <rect x="227" y="668" width="18" height="54" rx="3" fill="#00D09C" />

          <line x1="276" y1="620" x2="276" y2="720" stroke="#00D09C" strokeWidth="2.5" />
          <rect x="267" y="644" width="18" height="50" rx="3" fill="#00D09C" />

          <line x1="316" y1="600" x2="316" y2="704" stroke="#FF6B4A" strokeWidth="2.5" />
          <rect x="307" y="624" width="18" height="52" rx="3" fill="#FF6B4A" />

          <line x1="356" y1="572" x2="356" y2="674" stroke="#00D09C" strokeWidth="2.5" />
          <rect x="347" y="594" width="18" height="56" rx="3" fill="#00D09C" />

          <line x1="396" y1="544" x2="396" y2="650" stroke="#00D09C" strokeWidth="2.5" />
          <rect x="387" y="564" width="18" height="58" rx="3" fill="#00D09C" />
        </g>

        {/* Rising glowing green area & hero trend line + arrowhead */}
        <path
          d="M-10,828 L58,768 L112,796 L184,704 L244,736 L318,622 L358,644 L402,554 L402,940 L-10,940 Z"
          fill="url(#mGreenArea)"
        />
        <g filter="url(#mGlowGreen)">
          <polyline
            points="-10,828 58,768 112,796 184,704 244,736 318,622 358,644 402,554"
            fill="none"
            stroke="url(#mGreenLine)"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <polygon points="412,538 386,554 408,568" fill="#00D09C" />
          <circle cx="184" cy="704" r="5" fill="#0D1F1B" stroke="#00D09C" strokeWidth="2.5" />
          <circle cx="318" cy="622" r="5" fill="#0D1F1B" stroke="#00D09C" strokeWidth="2.5" />
        </g>

        {/* Counter-trend glowing red dashed line + arrowhead */}
        <path
          d="M14,618 L86,668 L144,644 L224,724 L290,702 L372,786 L372,940 L14,940 Z"
          fill="url(#mRedArea)"
          opacity="0.55"
        />
        <g filter="url(#mGlowRed)">
          <polyline
            points="14,618 86,668 144,644 224,724 290,702 368,782"
            fill="none"
            stroke="url(#mRedLine)"
            strokeWidth="3.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="9 7"
          />
          <polygon points="380,794 373,768 355,785" fill="#FF5A36" />
          <circle cx="224" cy="724" r="4.5" fill="#1F1210" stroke="#FF5A36" strokeWidth="2.2" />
        </g>
      </svg>

      {/* Tablet / Desktop widescreen SVG */}
      <svg
        viewBox="0 0 1200 820"
        preserveAspectRatio="xMidYMid slice"
        className="hidden h-full w-full sm:block"
      >
        <defs>
          <filter id="dGlowGreen" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="dGlowRed" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="4.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <linearGradient id="greenLineGrad" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="#00D09C" stopOpacity="0.25" />
            <stop offset="55%" stopColor="#00E8AE" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#00D09C" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="redLineGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FF6B4A" stopOpacity="0.25" />
            <stop offset="60%" stopColor="#FF6B4A" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#FF5A36" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="greenArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#00D09C" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#00D09C" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="redArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FF6B4A" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#FF6B4A" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Subtle grid */}
        <g stroke="currentColor" className="text-line" strokeWidth="1" opacity="0.5">
          <line x1="0" y1="164" x2="1200" y2="164" strokeDasharray="5 7" />
          <line x1="0" y1="328" x2="1200" y2="328" strokeDasharray="5 7" />
          <line x1="0" y1="492" x2="1200" y2="492" strokeDasharray="5 7" />
          <line x1="0" y1="656" x2="1200" y2="656" strokeDasharray="5 7" />
          <line x1="200" y1="0" x2="200" y2="820" strokeDasharray="5 7" />
          <line x1="400" y1="0" x2="400" y2="820" strokeDasharray="5 7" />
          <line x1="600" y1="0" x2="600" y2="820" strokeDasharray="5 7" />
          <line x1="800" y1="0" x2="800" y2="820" strokeDasharray="5 7" />
          <line x1="1000" y1="0" x2="1000" y2="820" strokeDasharray="5 7" />
        </g>

        {/* Bottom volume bars */}
        <g opacity="0.28">
          <rect x="60" y="760" width="18" height="60" rx="3" fill="#00D09C" />
          <rect x="96" y="776" width="18" height="44" rx="3" fill="#FF6B4A" />
          <rect x="132" y="746" width="18" height="74" rx="3" fill="#00D09C" />
          <rect x="168" y="768" width="18" height="52" rx="3" fill="#00D09C" />
          <rect x="204" y="740" width="18" height="80" rx="3" fill="#FF6B4A" />
          <rect x="240" y="756" width="18" height="64" rx="3" fill="#00D09C" />
          <rect x="276" y="728" width="18" height="92" rx="3" fill="#00D09C" />
          <rect x="880" y="742" width="18" height="78" rx="3" fill="#00D09C" />
          <rect x="916" y="764" width="18" height="56" rx="3" fill="#FF6B4A" />
          <rect x="952" y="730" width="18" height="90" rx="3" fill="#00D09C" />
          <rect x="988" y="716" width="18" height="104" rx="3" fill="#00D09C" />
          <rect x="1024" y="746" width="18" height="74" rx="3" fill="#FF6B4A" />
          <rect x="1060" y="710" width="18" height="110" rx="3" fill="#00D09C" />
          <rect x="1096" y="698" width="18" height="122" rx="3" fill="#00D09C" />
          <rect x="1132" y="726" width="18" height="94" rx="3" fill="#00D09C" />
        </g>

        {/* Left & right side candlesticks */}
        <g opacity="0.72">
          <line x1="90" y1="490" x2="90" y2="630" stroke="#00D09C" strokeWidth="2.8" />
          <rect x="78" y="528" width="24" height="66" rx="4" fill="#00D09C" />

          <line x1="150" y1="448" x2="150" y2="572" stroke="#FF6B4A" strokeWidth="2.8" />
          <rect x="138" y="476" width="24" height="58" rx="4" fill="#FF6B4A" />

          <line x1="210" y1="402" x2="210" y2="544" stroke="#00D09C" strokeWidth="2.8" />
          <rect x="198" y="432" width="24" height="74" rx="4" fill="#00D09C" />

          <line x1="270" y1="364" x2="270" y2="496" stroke="#00D09C" strokeWidth="2.8" />
          <rect x="258" y="392" width="24" height="68" rx="4" fill="#00D09C" />

          <line x1="920" y1="210" x2="920" y2="352" stroke="#00D09C" strokeWidth="2.8" />
          <rect x="908" y="242" width="24" height="72" rx="4" fill="#00D09C" />

          <line x1="980" y1="258" x2="980" y2="402" stroke="#FF6B4A" strokeWidth="2.8" />
          <rect x="968" y="290" width="24" height="76" rx="4" fill="#FF6B4A" />

          <line x1="1040" y1="168" x2="1040" y2="306" stroke="#00D09C" strokeWidth="2.8" />
          <rect x="1028" y="198" width="24" height="78" rx="4" fill="#00D09C" />

          <line x1="1100" y1="120" x2="1100" y2="254" stroke="#00D09C" strokeWidth="2.8" />
          <rect x="1088" y="148" width="24" height="72" rx="4" fill="#00D09C" />
        </g>

        {/* Rising glowing green trade line + area + sharp arrow */}
        <path
          d="M-20,690 L130,588 L250,628 L420,456 L550,504 L760,296 L890,342 L1085,126 L1085,840 L-20,840 Z"
          fill="url(#greenArea)"
        />
        <g filter="url(#dGlowGreen)">
          <polyline
            points="-20,690 130,588 250,628 420,456 550,504 760,296 890,342 1085,126"
            fill="none"
            stroke="url(#greenLineGrad)"
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <polygon points="1102,108 1068,123 1094,146" fill="#00D09C" />
          <circle cx="250" cy="628" r="6" fill="#0D1F1B" stroke="#00D09C" strokeWidth="3" />
          <circle cx="420" cy="456" r="6" fill="#0D1F1B" stroke="#00D09C" strokeWidth="3" />
          <circle cx="760" cy="296" r="6" fill="#0D1F1B" stroke="#00D09C" strokeWidth="3" />
        </g>

        {/* Falling glowing red counter-trend line + sharp arrow */}
        <path
          d="M36,128 L204,244 L322,196 L496,368 L658,332 L852,554 L992,520 L1120,680 L1120,840 L36,840 Z"
          fill="url(#redArea)"
          opacity="0.45"
        />
        <g filter="url(#dGlowRed)">
          <polyline
            points="36,128 204,244 322,196 496,368 658,332 852,554 992,520 1114,672"
            fill="none"
            stroke="url(#redLineGrad)"
            strokeWidth="4.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="12 8"
          />
          <polygon points="1130,692 1126,654 1096,676" fill="#FF5A36" />
          <circle cx="204" cy="244" r="5.5" fill="#1F1210" stroke="#FF5A36" strokeWidth="2.5" />
          <circle cx="852" cy="554" r="5.5" fill="#1F1210" stroke="#FF5A36" strokeWidth="2.5" />
        </g>

        {/* Accent corner arrows */}
        <g filter="url(#dGlowGreen)" stroke="#00D09C" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.88">
          <path d="M168 352 L206 314 M180 314 H206 V340" />
          <path d="M726 188 L768 146 M740 146 H768 V174" />
        </g>
        <g filter="url(#dGlowRed)" stroke="#FF5A36" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.84">
          <path d="M342 630 L380 668 M354 668 H380 V642" />
          <path d="M890 648 L928 686 M902 686 H928 V660" />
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
  const [showPassword, setShowPassword] = useState(false);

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

      {/* Fixed top-anchored layout — adapts cleanly to every phone size & stays still above the keyboard */}
      <div className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-md flex-col justify-start px-3 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))] sm:justify-center sm:px-4 sm:py-10">
        {/* Brand Header */}
        <div className="mb-4 flex flex-col items-center text-center">
          <img
            src="/icon-192.png"
            alt="Trade Lens"
            className="h-14 w-14 rounded-2xl border border-[#00D09C]/40 bg-[#0D1F1B] object-cover shadow-[0_0_24px_rgba(0,208,156,0.35)]"
          />
          <h1 className="mt-2.5 text-xl font-bold tracking-tight text-ink">Trade Lens</h1>
          <p className="mt-0.5 text-[11px] text-ink-secondary">Simple F&amp;O profit, loss &amp; charges tracker</p>
        </div>

        {/* Clean Frosted Card so highlighted trend lines glow around & behind it */}
        <Card className="rounded-2xl border border-line/80 bg-surface/[0.84] p-5 shadow-2xl backdrop-blur-md sm:p-6">
          <div className="mb-5 grid grid-cols-2 rounded-lg border border-line bg-canvas p-1">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(null); }}
              className={`rounded-md py-2.5 text-sm font-semibold transition-colors ${
                mode === 'login' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setError(null); }}
              className={`rounded-md py-2.5 text-sm font-semibold transition-colors ${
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
              <div className="relative">
                <Input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  minLength={mode === 'register' ? 8 : 1}
                  placeholder={mode === 'register' ? 'At least 8 characters' : 'Your password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pr-12"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-ink-muted hover:bg-subtle hover:text-ink transition-colors"
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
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
      </div>
    </div>
  );
}
