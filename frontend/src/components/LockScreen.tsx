import React, { useState, useEffect, useCallback } from 'react';
import { Delete, Fingerprint, X } from 'lucide-react';
import {
  hashPin,
  verifyPin,
  isBiometricAvailable,
  promptBiometricAuth,
} from '@/utils/appLock';

interface LockScreenProps {
  mode: 'unlock' | 'setup';
  /** Delay auto-triggering native biometric prompt until splash finishes splitting */
  ready?: boolean;
  storedPinHash?: string | null;
  biometricEnabled?: boolean;
  onUnlock?: () => void;
  onSetupComplete?: (pinHash: string, enableBiometric: boolean) => void;
  onCancelSetup?: () => void;
  userName?: string;
}

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export function LockScreen({
  mode,
  ready = true,
  storedPinHash = null,
  biometricEnabled = false,
  onUnlock,
  onSetupComplete,
  onCancelSetup,
  userName,
}: LockScreenProps) {
  const [pin, setPin] = useState('');
  const [firstPin, setFirstPin] = useState<string | null>(null);
  const [pendingPinHash, setPendingPinHash] = useState<string | null>(null);
  const [bioError, setBioError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);
  const [bioReady, setBioReady] = useState(false);

  useEffect(() => {
    setBioReady(isBiometricAvailable());
  }, []);

  const triggerBio = useCallback(async () => {
    if (mode !== 'unlock' || !biometricEnabled || !isBiometricAvailable()) return;
    const res = await promptBiometricAuth('Unlock Trade Lens', 'Use fingerprint or face to view your P&L');
    if (res.ok && onUnlock) {
      onUnlock();
    }
  }, [mode, biometricEnabled, onUnlock]);

  // Auto-open native Fingerprint / Face prompt ONLY once splash animation finishes
  useEffect(() => {
    if (ready && mode === 'unlock' && biometricEnabled) {
      const t = window.setTimeout(() => {
        triggerBio();
      }, 120);
      return () => window.clearTimeout(t);
    }
  }, [ready, mode, biometricEnabled, triggerBio]);

  const showError = (msg: string) => {
    setError(msg);
    setShaking(true);
    setPin('');
    window.setTimeout(() => setShaking(false), 380);
  };

  const handleCompletePin = useCallback(async (entered: string) => {
    if (mode === 'unlock') {
      const ok = await verifyPin(entered, storedPinHash);
      if (ok) {
        setPin('');
        setError(null);
        onUnlock?.();
      } else {
        showError('Incorrect PIN. Try again.');
      }
      return;
    }

    // Setup mode (2-step confirm)
    if (firstPin === null) {
      setFirstPin(entered);
      setPin('');
      setError(null);
      return;
    }

    if (entered !== firstPin) {
      setFirstPin(null);
      showError('PINs did not match. Start again.');
      return;
    }

    const hashed = await hashPin(entered);
    setPin('');
    setFirstPin(null);
    if (isBiometricAvailable()) {
      setBioError(null);
      setPendingPinHash(hashed);
    } else {
      onSetupComplete?.(hashed, false);
    }
  }, [mode, storedPinHash, firstPin, onUnlock, onSetupComplete]);

  const handleEnableBiometric = async () => {
    if (!pendingPinHash) return;
    setBioError(null);
    const res = await promptBiometricAuth('Enable Biometric Unlock', 'Verify fingerprint or face for Trade Lens');
    if (res.ok) {
      onSetupComplete?.(pendingPinHash, true);
    } else {
      setBioError('Verification cancelled or failed. You can try again or use PIN only.');
    }
  };

  const pressDigit = (d: string) => {
    if (pin.length >= 4) return;
    setError(null);
    const next = pin + d;
    setPin(next);
    if (next.length === 4) {
      window.setTimeout(() => handleCompletePin(next), 90);
    }
  };

  const pressBackspace = () => {
    setError(null);
    setPin((p) => p.slice(0, -1));
  };

  const title =
    mode === 'setup'
      ? firstPin === null
        ? 'Set a 4-digit PIN'
        : 'Confirm your PIN'
      : userName
        ? `Hi, ${userName}`
        : 'Unlock Trade Lens';

  const subtitle =
    mode === 'setup'
      ? firstPin === null
        ? 'Protects your trading P&L on this device'
        : 'Re-enter the same 4 digits'
      : 'Enter your 4-digit PIN';

  if (mode === 'setup' && pendingPinHash) {
    return (
      <div className="fixed inset-0 z-[9000] flex flex-col items-center justify-between bg-[#0D1F1B] px-6 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-[max(3.5rem,env(safe-area-inset-top))] text-[#F5F5F5]">
        <div className="flex flex-col items-center text-center mt-8">
          <div className="flex h-24 w-24 items-center justify-center rounded-full border-2 border-[#00D09C]/50 bg-[#00D09C]/15 text-[#00D09C] shadow-[0_0_40px_rgba(0,208,156,0.35)]">
            <Fingerprint className="h-12 w-12" />
          </div>
          <h2 className="mt-6 text-xl font-bold tracking-tight">Enable Biometric Unlock?</h2>
          <p className="mt-2 max-w-[260px] text-xs leading-relaxed text-[#A6AAB3]">
            Your 4-digit PIN is ready. Use your phone&apos;s fingerprint or face to unlock Trade Lens instantly.
          </p>
          {bioError && (
            <p className="mt-4 max-w-[280px] rounded-lg border border-[#FF6B4A]/40 bg-[#FF6B4A]/15 px-3 py-2 text-xs text-[#FF6B4A]">
              {bioError}
            </p>
          )}
        </div>

        <div className="w-full max-w-xs space-y-3">
          <button
            type="button"
            onClick={handleEnableBiometric}
            className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#00D09C] px-5 py-3 text-sm font-bold text-[#0D1F1B] shadow-lg transition-transform active:scale-[0.98]"
          >
            <Fingerprint className="h-5 w-5" />
            Enable Fingerprint / Face
          </button>
          <button
            type="button"
            onClick={() => onSetupComplete?.(pendingPinHash, false)}
            className="min-h-[46px] w-full rounded-xl border border-white/15 bg-white/[0.06] px-5 py-2.5 text-sm font-semibold text-[#E6F8F3] transition-colors active:bg-white/10"
          >
            Use PIN Only
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[9000] flex flex-col items-center justify-between bg-[#0D1F1B] px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(3rem,env(safe-area-inset-top))] text-[#F5F5F5]">
      {mode === 'setup' && onCancelSetup && (
        <button
          type="button"
          onClick={onCancelSetup}
          aria-label="Cancel PIN setup"
          className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] flex h-10 w-10 items-center justify-center rounded-full text-[#A6AAB3] hover:bg-white/10 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
      )}

      {/* Top Branding & Status */}
      <div className="flex flex-col items-center text-center mt-4">
        <img
          src="/icon-192.png"
          alt="Trade Lens"
          className="h-14 w-14 rounded-2xl border border-[#00D09C]/40 bg-[#0D1F1B] object-cover shadow-[0_0_24px_rgba(0,208,156,0.3)]"
        />
        <h2 className="mt-4 text-xl font-bold tracking-tight">{title}</h2>
        <p className="mt-1 text-xs text-[#A6AAB3]">{subtitle}</p>

        {/* 4 PIN Dots */}
        <div
          className={`mt-7 flex items-center gap-4 ${shaking ? 'animate-pulse' : ''}`}
          aria-label={`Entered ${pin.length} of 4 digits`}
        >
          {[0, 1, 2, 3].map((i) => {
            const filled = i < pin.length;
            return (
              <div
                key={i}
                className={`h-4 w-4 rounded-full border-2 transition-all duration-150 ${
                  error
                    ? 'border-[#FF6B4A] bg-[#FF6B4A]/30'
                    : filled
                      ? 'scale-110 border-[#00D09C] bg-[#00D09C] shadow-[0_0_12px_rgba(0,208,156,0.7)]'
                      : 'border-[#00D09C]/40 bg-transparent'
                }`}
              />
            );
          })}
        </div>

        <div className="mt-3 h-5 text-xs font-medium text-[#FF6B4A]">
          {error || ''}
        </div>
      </div>

      {/* Tactile Mobile Numpad */}
      <div className="w-full max-w-[290px]">
        <div className="grid grid-cols-3 gap-x-5 gap-y-4">
          {DIGITS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => pressDigit(d)}
              className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-2xl font-semibold text-white transition-all active:scale-90 active:bg-[#00D09C]/25 active:border-[#00D09C]/60"
            >
              {d}
            </button>
          ))}

          {/* Bottom-left: Fingerprint / Biometric button */}
          <div className="flex items-center justify-center">
            {mode === 'unlock' && biometricEnabled && bioReady ? (
              <button
                type="button"
                onClick={triggerBio}
                aria-label="Unlock with fingerprint or face"
                className="flex h-16 w-16 items-center justify-center rounded-full border border-[#00D09C]/40 bg-[#00D09C]/15 text-[#00D09C] transition-all active:scale-90 active:bg-[#00D09C]/30"
              >
                <Fingerprint className="h-7 w-7" />
              </button>
            ) : (
              <div className="h-16 w-16" />
            )}
          </div>

          <button
            type="button"
            onClick={() => pressDigit('0')}
            className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-2xl font-semibold text-white transition-all active:scale-90 active:bg-[#00D09C]/25 active:border-[#00D09C]/60"
          >
            0
          </button>

          <button
            type="button"
            onClick={pressBackspace}
            aria-label="Delete digit"
            className="mx-auto flex h-16 w-16 items-center justify-center rounded-full text-[#A6AAB3] transition-all active:scale-90 active:bg-white/10 hover:text-white"
          >
            <Delete className="h-6 w-6" />
          </button>
        </div>
      </div>
    </div>
  );
}
