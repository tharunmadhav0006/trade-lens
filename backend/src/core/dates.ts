// All trading date computations default to Asia/Kolkata (IST, UTC+05:30).

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function toIstDateString(input: Date | string | number): string {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) {
    throw new Error(`Invalid date value: ${String(input)}`);
  }
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  return ist.toISOString().slice(0, 10);
}

export function todayIst(): string {
  return toIstDateString(new Date());
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function getDayOfWeekName(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dt.getUTCDay()];
}

export function getIndianFinancialYearRange(refDateStr: string): { start: string; end: string; label: string } {
  const [y, m] = refDateStr.split('-').map(Number);
  const startYear = m >= 4 ? y : y - 1;
  const endYear = startYear + 1;
  return {
    start: `${startYear}-04-01`,
    end: `${endYear}-03-31`,
    label: `FY ${startYear}-${String(endYear).slice(-2)}`,
  };
}

export interface DateRange {
  startDate: string | null;
  endDate: string | null;
}

export function resolveDatePreset(
  preset?: string | null,
  customStart?: string | null,
  customEnd?: string | null,
  refDate = todayIst()
): DateRange {
  if (customStart || customEnd) {
    return {
      startDate: customStart || null,
      endDate: customEnd || null,
    };
  }
  const [y, m, d] = refDate.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  const dow = utc.getUTCDay(); // 0=Sun..6=Sat
  const mondayOffset = dow === 0 ? -6 : 1 - dow;

  switch ((preset || 'all').toLowerCase()) {
    case 'today':
      return { startDate: refDate, endDate: refDate };
    case 'yesterday': {
      const yest = addDays(refDate, -1);
      return { startDate: yest, endDate: yest };
    }
    case 'this_week': {
      const start = addDays(refDate, mondayOffset);
      return { startDate: start, endDate: addDays(start, 6) };
    }
    case 'last_week': {
      const start = addDays(refDate, mondayOffset - 7);
      return { startDate: start, endDate: addDays(start, 6) };
    }
    case 'this_month': {
      const start = `${y}-${String(m).padStart(2, '0')}-01`;
      const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
      return { startDate: start, endDate: `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}` };
    }
    case 'last_month': {
      const lm = m === 1 ? 12 : m - 1;
      const ly = m === 1 ? y - 1 : y;
      const lastDay = new Date(Date.UTC(ly, lm, 0)).getUTCDate();
      return {
        startDate: `${ly}-${String(lm).padStart(2, '0')}-01`,
        endDate: `${ly}-${String(lm).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
      };
    }
    case 'this_year':
      return { startDate: `${y}-01-01`, endDate: `${y}-12-31` };
    case 'financial_year':
    case 'fy': {
      const fy = getIndianFinancialYearRange(refDate);
      return { startDate: fy.start, endDate: fy.end };
    }
    case 'all':
    default:
      return { startDate: null, endDate: null };
  }
}

export function normalizeDateString(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (raw instanceof Date) {
    return toIstDateString(raw);
  }
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 20000 && raw < 80000) {
    // Excel serial date (epoch 1899-12-30)
    const ms = Math.round((raw - 25569) * 86400 * 1000);
    return toIstDateString(new Date(ms));
  }
  const s = String(raw).trim();
  if (!s) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) {
    const [, yr, mo, da] = m;
    if (isValidYmd(+yr, +mo, +da)) return `${yr}-${mo.padStart(2, '0')}-${da.padStart(2, '0')}`;
    return null;
  }

  // DD-MM-YYYY or DD/MM/YYYY
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (m) {
    const [, da, mo, yr] = m;
    if (isValidYmd(+yr, +mo, +da)) return `${yr}-${mo.padStart(2, '0')}-${da.padStart(2, '0')}`;
    return null;
  }

  // DD MMM YYYY or DD-MMM-YYYY or DD-MMM-YY
  const months: Record<string, number> = {
    jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
    jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
  };
  m = s.match(/^(\d{1,2})[\s-/]+([A-Za-z]{3,4})[\s-/]+(\d{2,4})/);
  if (m) {
    const da = +m[1];
    const mo = months[m[2].toLowerCase()];
    const yr = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    if (mo && isValidYmd(yr, mo, da)) {
      return `${yr}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`;
    }
    return null;
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return toIstDateString(parsed);
  }
  return null;
}

export function normalizeTimestamp(raw: unknown, fallbackDate?: string | null): string | null {
  if (raw === null || raw === undefined || raw === '') {
    return fallbackDate ? `${fallbackDate}T09:15:00+05:30` : null;
  }
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString();
  }
  const s = String(raw).trim();
  if (!s) return fallbackDate ? `${fallbackDate}T09:15:00+05:30` : null;

  // Time only like 09:24:10 or 9:24 AM
  const timeOnly = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (timeOnly && fallbackDate) {
    let hh = +timeOnly[1];
    const mm = +timeOnly[2];
    const ss = +(timeOnly[3] || 0);
    const mer = timeOnly[4]?.toUpperCase();
    if (mer === 'PM' && hh < 12) hh += 12;
    if (mer === 'AM' && hh === 12) hh = 0;
    return `${fallbackDate}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}+05:30`;
  }

  // Date + time like DD-MM-YYYY HH:MM:SS or YYYY-MM-DD HH:MM:SS
  const dtMatch = s.match(/^(\d{1,4}[-/]\d{1,2}[-/]\d{1,4})[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?/i);
  if (dtMatch) {
    const datePart = normalizeDateString(dtMatch[1]);
    if (datePart) {
      let hh = +dtMatch[2];
      const mm = +dtMatch[3];
      const ss = +(dtMatch[4] || 0);
      const mer = dtMatch[5]?.toUpperCase();
      if (mer === 'PM' && hh < 12) hh += 12;
      if (mer === 'AM' && hh === 12) hh = 0;
      const hasTz = /[zZ]$|[+-]\d{2}:?\d{2}$/.test(s);
      if (hasTz) {
        const d = new Date(s);
        if (!Number.isNaN(d.getTime())) return d.toISOString();
      }
      return `${datePart}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}+05:30`;
    }
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString();
  }
  const dOnly = normalizeDateString(s);
  return dOnly ? `${dOnly}T09:15:00+05:30` : null;
}

function isValidYmd(y: number, m: number, d: number): boolean {
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function extractIstHour(isoOrIst: string | null): number | null {
  if (!isoOrIst) return null;
  const m = isoOrIst.match(/T(\d{2}):(\d{2})/);
  if (isoOrIst.includes('+05:30') && m) return Number(m[1]);
  const d = new Date(isoOrIst);
  if (Number.isNaN(d.getTime())) return null;
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  return ist.getUTCHours();
}

