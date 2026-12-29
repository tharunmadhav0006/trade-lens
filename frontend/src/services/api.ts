import { Capacitor } from '@capacitor/core';
import { handleLocalApiRequest } from '@/local/localApi';

const TOKEN_KEY = 'tl_auth_token';
const API_BASE_KEY = 'tl_api_base_url';
const STORAGE_MODE_KEY = 'tl_storage_mode';

export type StorageMode = 'local' | 'server';

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function getStorageMode(): StorageMode {
  try {
    const saved = localStorage.getItem(STORAGE_MODE_KEY);
    if (saved === 'local' || saved === 'server') return saved;
  } catch {
    // ignore
  }
  // Native Android app defaults to 100% offline On-Device Phone Storage!
  return isNativeApp() ? 'local' : 'server';
}

export function setStorageMode(mode: StorageMode) {
  try {
    localStorage.setItem(STORAGE_MODE_KEY, mode);
  } catch {
    // ignore
  }
}

export function getApiBaseUrl(): string {
  try {
    const saved = localStorage.getItem(API_BASE_KEY)?.trim();
    if (saved) return saved.replace(/\/+$/, '');
  } catch {
    // ignore
  }
  if (isNativeApp()) {
    return 'http://192.168.1.27:8000';
  }
  return '';
}

export async function discoverWorkingApiBase(preferred?: string): Promise<string | null> {
  if (!isNativeApp()) return '';
  const candidates = Array.from(
    new Set(
      [
        preferred?.trim().replace(/\/+$/, ''),
        getApiBaseUrl(),
        'http://192.168.1.27:8000',
        'http://localhost:8000',
        'http://10.0.2.2:8000',
      ].filter(Boolean) as string[]
    )
  );
  for (const base of candidates) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 3000);
      const res = await fetch(`${base}/api/health`, {
        method: 'GET',
        credentials: 'omit',
        signal: ctrl.signal,
      });
      clearTimeout(t);
      if (res.ok) {
        setApiBaseUrl(base);
        return base;
      }
    } catch {
      // try next candidate
    }
  }
  return null;
}

export function setApiBaseUrl(url: string) {
  try {
    const clean = url.trim().replace(/\/+$/, '');
    if (clean) localStorage.setItem(API_BASE_KEY, clean);
    else localStorage.removeItem(API_BASE_KEY);
  } catch {
    // ignore
  }
}

function buildApiUrl(path: string): string {
  return `${getApiBaseUrl()}/api${path}`;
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
    // ignore
  }
}

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;
  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiRequest<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();

  // On-Device Phone Storage Mode (100% offline, zero PC backend required!)
  if (getStorageMode() === 'local') {
    try {
      return await handleLocalApiRequest<T>(path, options, token);
    } catch (err: any) {
      throw new ApiError(err?.message || 'Local storage error', err?.status || 400);
    }
  }

  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(buildApiUrl(path), {
    ...options,
    headers,
    credentials: isNativeApp() ? 'omit' : 'include',
  });

  if (!res.ok) {
    let payload: any = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }
    throw new ApiError(payload?.error || `Request failed (${res.status})`, res.status, payload?.code, payload?.details);
  }

  if (res.headers.get('content-type')?.includes('application/json')) {
    return res.json();
  }
  return res.text() as unknown as T;
}

export async function downloadExport(path: string, filename: string) {
  let blob: Blob;
  if (getStorageMode() === 'local') {
    const content = await handleLocalApiRequest<string>(path, { method: 'GET' }, getStoredToken());
    const mime = filename.endsWith('.json') ? 'application/json' : 'text/csv;charset=utf-8';
    blob = new Blob([content], { type: mime });
  } else {
    const token = getStoredToken();
    const headers = new Headers();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const res = await fetch(buildApiUrl(path), {
      credentials: isNativeApp() ? 'omit' : 'include',
      headers,
    });
    if (!res.ok) throw new ApiError(`Export failed (${res.status})`, res.status);
    blob = await res.blob();
  }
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
