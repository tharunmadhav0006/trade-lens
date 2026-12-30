import { sha256Hex } from '@/local/math';

const LOCK_KEY = 'tl_app_lock_v1';

export interface AppLockConfig {
  enabled: boolean;
  pinHash: string | null;
  biometricEnabled: boolean;
  promptDismissed: boolean;
}

declare global {
  interface Window {
    TradeLensBiometric?: {
      isAvailable: () => boolean;
      authenticate: (title: string, subtitle: string) => void;
    };
    __tlOnBiometricResult?: (ok: boolean, message: string) => void;
  }
}

const DEFAULT_CONFIG: AppLockConfig = {
  enabled: false,
  pinHash: null,
  biometricEnabled: false,
  promptDismissed: false,
};

export function loadAppLockConfig(): AppLockConfig {
  try {
    const raw = localStorage.getItem(LOCK_KEY);
    if (!raw) return { ...DEFAULT_CONFIG };
    const parsed = JSON.parse(raw);
    return {
      enabled: Boolean(parsed.enabled && parsed.pinHash),
      pinHash: typeof parsed.pinHash === 'string' ? parsed.pinHash : null,
      biometricEnabled: Boolean(parsed.biometricEnabled),
      promptDismissed: Boolean(parsed.promptDismissed),
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function saveAppLockConfig(next: AppLockConfig): void {
  try {
    localStorage.setItem(LOCK_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export async function hashPin(pin: string): Promise<string> {
  return sha256Hex(`tl_pin_salt_v1:${pin}`);
}

export async function verifyPin(pin: string, storedHash: string | null): Promise<boolean> {
  if (!storedHash || pin.length !== 4) return false;
  return (await hashPin(pin)) === storedHash;
}

export function isBiometricAvailable(): boolean {
  try {
    return Boolean(window.TradeLensBiometric?.isAvailable?.());
  } catch {
    return false;
  }
}

export function promptBiometricAuth(
  title = 'Unlock Trade Lens',
  subtitle = 'Verify with fingerprint or face'
): Promise<{ ok: boolean; message: string }> {
  return new Promise((resolve) => {
    if (!window.TradeLensBiometric) {
      resolve({ ok: false, message: 'Biometric unlock is only available on the installed phone app.' });
      return;
    }
    window.__tlOnBiometricResult = (ok: boolean, message: string) => {
      delete window.__tlOnBiometricResult;
      resolve({ ok, message });
    };
    try {
      window.TradeLensBiometric.authenticate(title, subtitle);
    } catch {
      delete window.__tlOnBiometricResult;
      resolve({ ok: false, message: 'Biometric prompt failed.' });
    }
  });
}
