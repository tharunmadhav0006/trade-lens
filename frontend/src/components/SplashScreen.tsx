import React, { useEffect, useState } from 'react';

interface SplashScreenProps {
  onFinish: () => void;
}

/**
 * Flagship opening splash animation:
 * 1) Trade Lens "T" logo appears on matching #0D1F1B obsidian backdrop
 * 2) Logo zooms boldly toward the screen while a glowing emerald seam ignites
 * 3) Screen & zoomed logo split cleanly down the center, parting left & right
 */
export function SplashScreen({ onFinish }: SplashScreenProps) {
  const [phase, setPhase] = useState<'init' | 'reveal' | 'zoom' | 'split'>('init');

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      onFinish();
      return;
    }

    const raf = window.requestAnimationFrame(() => setPhase('reveal'));
    const tZoom = window.setTimeout(() => setPhase('zoom'), 420);
    const tSplit = window.setTimeout(() => setPhase('split'), 1020);
    const tDone = window.setTimeout(() => onFinish(), 1740);

    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(tZoom);
      window.clearTimeout(tSplit);
      window.clearTimeout(tDone);
    };
  }, [onFinish]);

  const isZoomOrSplit = phase === 'zoom' || phase === 'split';
  const isSplit = phase === 'split';

  const logoScale = isSplit ? 3.2 : phase === 'zoom' ? 2.75 : phase === 'reveal' ? 1 : 0.82;

  const renderHalf = (side: 'left' | 'right') => (
    <div
      className="absolute inset-0 overflow-hidden bg-[#0D1F1B]"
      style={{
        clipPath: side === 'left' ? 'inset(0 50% 0 0)' : 'inset(0 0 0 50%)',
        transform: isSplit
          ? side === 'left'
            ? 'translate3d(-104%, 0, 0)'
            : 'translate3d(104%, 0, 0)'
          : 'translate3d(0, 0, 0)',
        transition: 'transform 680ms cubic-bezier(0.76, 0, 0.24, 1)',
      }}
    >
      {/* Ambient emerald center glow */}
      <div
        className="absolute left-1/2 top-1/2 h-[380px] w-[380px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl"
        style={{
          background: 'radial-gradient(circle, rgba(0,208,156,0.44) 0%, rgba(0,208,156,0.1) 45%, transparent 72%)',
          opacity: isZoomOrSplit ? 0.95 : 0.45,
          transform: `translate(-50%, -50%) scale(${isZoomOrSplit ? 1.85 : 0.9})`,
          transition: 'transform 620ms cubic-bezier(0.22, 1, 0.36, 1), opacity 420ms ease',
        }}
      />

      {/* Inner zoomed logo "T" mark */}
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <div
          className="relative flex items-center justify-center"
          style={{
            transform: `scale(${logoScale})`,
            opacity: phase === 'init' ? 0.2 : 1,
            transition: isSplit
              ? 'transform 680ms cubic-bezier(0.22, 1, 0.36, 1)'
              : phase === 'zoom'
                ? 'transform 580ms cubic-bezier(0.16, 1, 0.3, 1)'
                : 'transform 360ms cubic-bezier(0.22, 1, 0.36, 1), opacity 280ms ease',
          }}
        >
          <img
            src="/icon-512.png"
            alt="Trade Lens"
            className="h-32 w-32 sm:h-36 sm:w-36 rounded-3xl object-cover shadow-[0_0_55px_rgba(0,208,156,0.45)]"
            draggable={false}
          />
        </div>

        {/* Brand wordmark during initial reveal */}
        <div
          className="mt-6 text-center"
          style={{
            opacity: phase === 'reveal' ? 1 : 0,
            transform: phase === 'reveal' ? 'translateY(0)' : 'translateY(10px)',
            transition: 'opacity 260ms ease, transform 260ms ease',
          }}
        >
          <div className="text-xl font-bold tracking-[0.18em] text-[#E6F8F3]">
            TRADE <span className="text-[#00D09C]">LENS</span>
          </div>
        </div>
      </div>

      {/* Glowing split edge along center seam */}
      <div
        className="absolute top-0 bottom-0 w-[2px]"
        style={{
          left: side === 'left' ? 'calc(50% - 2px)' : '50%',
          background: 'linear-gradient(180deg, transparent 0%, #00D09C 22%, #A6FFE8 50%, #00D09C 78%, transparent 100%)',
          boxShadow: '0 0 18px 2px rgba(0,208,156,0.85)',
          opacity: isZoomOrSplit ? 1 : 0,
          transition: 'opacity 220ms ease',
        }}
      />
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-[9999] overflow-hidden select-none pointer-events-none"
      aria-hidden="true"
    >
      {renderHalf('left')}
      {renderHalf('right')}

      {/* Center flash spark right as it begins splitting */}
      <div
        className="absolute left-1/2 top-0 bottom-0 w-[3px] -translate-x-1/2"
        style={{
          background: 'linear-gradient(180deg, transparent 0%, #00D09C 25%, #FFFFFF 50%, #00D09C 75%, transparent 100%)',
          boxShadow: '0 0 36px 8px rgba(0,208,156,0.75)',
          opacity: phase === 'zoom' ? 0.9 : 0,
          transform: `translateX(-50%) scaleY(${phase === 'zoom' ? 1 : 0.2})`,
          transition: 'opacity 260ms ease, transform 400ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      />
    </div>
  );
}
