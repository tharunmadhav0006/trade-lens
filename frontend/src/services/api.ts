import { Capacitor } from '@capacitor/core';
import { handleLocalApiRequest } from '@/local/localApi';

const TOKEN_KEY = 'tl_auth_token';

export type StorageMode = 'local';

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

// TradeLedger now runs strictly on-device using private Phone / Browser storage (100% offline).
export function getStorageMode(): StorageMode {
  return 'local';
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  try {
    return await handleLocalApiRequest<T>(path, options, getStoredToken());
  } catch (err: any) {
    throw new ApiError(err?.message || 'Storage error', err?.status || 400);
  }
}

export async function downloadExport(path: string, filename: string) {
  const content = await handleLocalApiRequest<string>(path, { method: 'GET' }, getStoredToken());
  const mime = filename.endsWith('.json') ? 'application/json' : 'text/csv;charset=utf-8';
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function buildDateQuery(filter: { preset: string; startDate: string; endDate: string }): string {
  const params = new URLSearchParams();
  if (filter.preset === 'custom' || filter.preset === 'single') {
    if (filter.startDate) params.set('startDate', filter.startDate);
    if (filter.endDate) params.set('endDate', filter.endDate);
  } else if (filter.preset && filter.preset !== 'all') {
    params.set('preset', filter.preset);
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}
