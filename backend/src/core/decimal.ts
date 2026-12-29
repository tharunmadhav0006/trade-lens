import { Decimal as DecimalCls } from 'decimal.js';

DecimalCls.set({ precision: 28, rounding: DecimalCls.ROUND_HALF_UP });

export const Decimal = DecimalCls;
export type Decimal = DecimalCls;

export const ZERO = new DecimalCls(0);

export function D(value: DecimalCls.Value | null | undefined): DecimalCls {
  if (value === null || value === undefined || value === '') return ZERO;
  if (value instanceof DecimalCls) return value;
  try {
    return new DecimalCls(value);
  } catch {
    return ZERO;
  }
}

export function toFixed2(value: DecimalCls.Value): string {
  return D(value).toDecimalPlaces(2, DecimalCls.ROUND_HALF_UP).toFixed(2);
}

export function toFixed4(value: DecimalCls.Value): string {
  return D(value).toDecimalPlaces(4, DecimalCls.ROUND_HALF_UP).toFixed(4);
}

export function toNum(value: DecimalCls.Value | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  return D(value).toDecimalPlaces(2, DecimalCls.ROUND_HALF_UP).toNumber();
}

export function parseFinancialNumber(raw: unknown): DecimalCls | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? new DecimalCls(raw) : null;
  }
  let s = String(raw).trim();
  if (!s || s === '-' || s === '--' || s.toLowerCase() === 'na' || s.toLowerCase() === 'n/a') {
    return null;
  }
  let negative = false;
  // Accounting parenthesis format: (1,250.50)
  if (s.startsWith('(') && s.endsWith(')')) {
    negative = true;
    s = s.slice(1, -1);
  }
  // Remove currency symbols, spaces, commas, CR/DR hints
  if (/dr$/i.test(s)) {
    negative = true;
    s = s.replace(/dr$/i, '');
  } else if (/cr$/i.test(s)) {
    s = s.replace(/cr$/i, '');
  }
  s = s.replace(/[₹$,\s]/g, '').replace(/INR/gi, '').replace(/Rs\.?/gi, '');
  if (!/^[-+]?\d*\.?\d+$/.test(s)) {
    return null;
  }
  const d = new DecimalCls(s);
  return negative ? d.negated().abs().negated() : d;
}

export function formatINR(value: DecimalCls.Value | null | undefined): string {
  if (value === null || value === undefined) return 'Unavailable';
  const num = D(value).toDecimalPlaces(2).toNumber();
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}
