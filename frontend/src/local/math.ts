import { Decimal as DecimalCls } from 'decimal.js';

DecimalCls.set({ precision: 28, rounding: DecimalCls.ROUND_HALF_UP });

export const Decimal = DecimalCls;
export type Decimal = DecimalCls;
export const ZERO = new DecimalCls(0);

export function D(v: DecimalCls.Value | null | undefined): DecimalCls {
  if (v === null || v === undefined || v === '') return ZERO;
  if (v instanceof DecimalCls) return v;
  try {
    return new DecimalCls(v);
  } catch {
    return ZERO;
  }
}

export function toFixed2(v: DecimalCls.Value): string {
  return D(v).toDecimalPlaces(2, DecimalCls.ROUND_HALF_UP).toFixed(2);
}

export function toFixed4(v: DecimalCls.Value): string {
  return D(v).toDecimalPlaces(4, DecimalCls.ROUND_HALF_UP).toFixed(4);
}

export function toNum(v: DecimalCls.Value | null | undefined): number | null {
  if (v === null || v === undefined || v === '') return null;
  return D(v).toDecimalPlaces(2, DecimalCls.ROUND_HALF_UP).toNumber();
}

export function parseFinancialNumber(raw: unknown): DecimalCls | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? new DecimalCls(raw) : null;
  let s = String(raw).trim();
  if (!s || s === '-' || s === '--' || s.toLowerCase() === 'na' || s.toLowerCase() === 'n/a') return null;
  let negative = false;
  if (s.startsWith('(') && s.endsWith(')')) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (/dr$/i.test(s)) {
    negative = true;
    s = s.replace(/dr$/i, '');
  } else if (/cr$/i.test(s)) {
    s = s.replace(/cr$/i, '');
  }
  s = s.replace(/[₹$,\s]/g, '').replace(/INR/gi, '').replace(/Rs\.?/gi, '');
  if (!/^[-+]?\d*\.?\d+$/.test(s)) return null;
  const d = new DecimalCls(s);
  return negative ? d.abs().negated() : d;
}

export function formatINRPlain(v: DecimalCls.Value | null | undefined): string {
  if (v === null || v === undefined) return 'Unavailable';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(D(v).toDecimalPlaces(2).toNumber());
}

// ---------- IST Dates ----------
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function toIstDateString(input: Date | string | number): string {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid date: ${String(input)}`);
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function todayIst(): string {
  return toIstDateString(new Date());
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function resolveDatePreset(
  preset?: string | null,
  customStart?: string | null,
  customEnd?: string | null,
  refDate = todayIst()
): { startDate: string | null; endDate: string | null } {
  if (customStart || customEnd) {
    return { startDate: customStart || null, endDate: customEnd || null };
  }
  const [y, m, d] = refDate.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  const dow = utc.getUTCDay();
  const mondayOffset = dow === 0 ? -6 : 1 - dow;
  switch ((preset || 'all').toLowerCase()) {
    case 'today': return { startDate: refDate, endDate: refDate };
    case 'yesterday': { const yest = addDays(refDate, -1); return { startDate: yest, endDate: yest }; }
    case 'this_week': { const s = addDays(refDate, mondayOffset); return { startDate: s, endDate: addDays(s, 6) }; }
    case 'last_week': { const s = addDays(refDate, mondayOffset - 7); return { startDate: s, endDate: addDays(s, 6) }; }
    case 'this_month': {
      const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
      return { startDate: `${y}-${String(m).padStart(2, '0')}-01`, endDate: `${y}-${String(m).padStart(2, '0')}-${String(last).padStart(2, '0')}` };
    }
    case 'last_month': {
      const lm = m === 1 ? 12 : m - 1;
      const ly = m === 1 ? y - 1 : y;
      const last = new Date(Date.UTC(ly, lm, 0)).getUTCDate();
      return { startDate: `${ly}-${String(lm).padStart(2, '0')}-01`, endDate: `${ly}-${String(lm).padStart(2, '0')}-${String(last).padStart(2, '0')}` };
    }
    case 'this_year': return { startDate: `${y}-01-01`, endDate: `${y}-12-31` };
    case 'financial_year':
    case 'fy': {
      const startYear = m >= 4 ? y : y - 1;
      return { startDate: `${startYear}-04-01`, endDate: `${startYear + 1}-03-31` };
    }
    default: return { startDate: null, endDate: null };
  }
}

function isValidYmd(y: number, m: number, d: number): boolean {
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function normalizeDateString(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) return toIstDateString(raw);
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 20000 && raw < 80000) {
    return toIstDateString(new Date(Math.round((raw - 25569) * 86400 * 1000)));
  }
  const s = String(raw).trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m && isValidYmd(+m[1], +m[2], +m[3])) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (m && isValidYmd(+m[3], +m[2], +m[1])) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const months: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
  m = s.match(/^(\d{1,2})[\s-/]+([A-Za-z]{3,4})[\s-/]+(\d{2,4})/);
  if (m) {
    const mo = months[m[2].toLowerCase()];
    const yr = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    if (mo && isValidYmd(yr, mo, +m[1])) return `${yr}-${String(mo).padStart(2, '0')}-${String(+m[1]).padStart(2, '0')}`;
  }
  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? null : toIstDateString(parsed);
}

export function normalizeTimestamp(raw: unknown, fallbackDate?: string | null): string | null {
  if (raw === null || raw === undefined || raw === '') return fallbackDate ? `${fallbackDate}T09:15:00+05:30` : null;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) return raw.toISOString();
  const s = String(raw).trim();
  const timeOnly = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (timeOnly && fallbackDate) {
    let hh = +timeOnly[1];
    const mer = timeOnly[4]?.toUpperCase();
    if (mer === 'PM' && hh < 12) hh += 12;
    if (mer === 'AM' && hh === 12) hh = 0;
    return `${fallbackDate}T${String(hh).padStart(2, '0')}:${timeOnly[2]}:${timeOnly[3] || '00'}+05:30`;
  }
  const dOnly = normalizeDateString(s);
  return dOnly ? `${dOnly}T09:15:00+05:30` : null;
}

// ---------- Crypto & IDs (Works offline on Android WebView + HTTP) ----------
export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

// Pure-JS FNV/SHA-style deterministic digest fallback when crypto.subtle is unavailable over http://localhost WebView
export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
      return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
      // fall through to deterministic JS hash
    }
  }
  // 256-bit deterministic multi-seed fallback (never throws in insecure WebView context)
  const seeds = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35, 0x27d4eb2f, 0x165667b1, 0xd3a2646c];
  const h = seeds.slice();
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    for (let j = 0; j < 8; j++) {
      h[j] = Math.imul(h[j] ^ ((b + i + j) & 0xff), 0x01000193 + j * 2) >>> 0;
    }
  }
  return h.map((v) => v.toString(16).padStart(8, '0')).join('');
}

export async function hashPasswordLocal(password: string): Promise<string> {
  const salt = newId().replace(/-/g, '').slice(0, 16);
  const hash = await sha256Hex(`${salt}$${password}$tradeledger`);
  return `local$${salt}$${hash}`;
}

export async function verifyPasswordLocal(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'local') return false;
  const check = await sha256Hex(`${parts[1]}$${password}$tradeledger`);
  return check === parts[2];
}

export function generateToken(): string {
  return `${newId().replace(/-/g, '')}${newId().replace(/-/g, '')}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}
