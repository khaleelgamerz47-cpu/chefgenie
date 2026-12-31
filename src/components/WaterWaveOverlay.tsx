import React, { createContext, useCallback, useContext, useRef, useState } from 'react';

export type WaveVariant = 'theme-dark' | 'theme-light' | 'ingredients';

interface WaveState {
  id: number;
  x: number;
  y: number;
  variant: WaveVariant;
}

interface WaterWaveContextValue {
  triggerWave: (variant: WaveVariant, origin?: { x: number; y: number } | React.MouseEvent) => void;
}

const WaterWaveContext = createContext<WaterWaveContextValue>({
  triggerWave: () => {},
});

function resolveOrigin(
  origin?: { x: number; y: number } | React.MouseEvent
): { x: number; y: number } {
  if (!origin) {
    return { x: window.innerWidth * 0.5, y: 40 };
  }
  if ('clientX' in origin && typeof origin.clientX === 'number') {
    if (origin.clientX === 0 && origin.clientY === 0) {
      return { x: window.innerWidth * 0.5, y: 40 };
    }
    return { x: origin.clientX, y: origin.clientY };
  }
  if ('x' in origin && 'y' in origin) {
    return { x: origin.x, y: origin.y };
  }
  return { x: window.innerWidth * 0.5, y: 40 };
}

export function WaterWaveProvider({ children }: { children: React.ReactNode }) {
  const [wave, setWave] = useState<WaveState | null>(null);
  const timerRef = useRef<number | null>(null);

  const triggerWave = useCallback(
    (variant: WaveVariant, origin?: { x: number; y: number } | React.MouseEvent) => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      const pt = resolveOrigin(origin);
      const id = Date.now() + Math.random();
      setWave({ id, x: pt.x, y: pt.y, variant });
      timerRef.current = window.setTimeout(() => {
        setWave((prev) => (prev && prev.id === id ? null : prev));
      }, 950);
    },
    []
  );

  const colors =
    wave?.variant === 'ingredients'
      ? {
          outer: 'radial-gradient(circle, rgba(16,185,129,0.28) 0%, rgba(13,148,136,0.16) 45%, rgba(99,91,255,0.06) 72%, transparent 100%)',
          ring: 'rgba(16, 185, 129, 0.52)',
          crest: 'rgba(45, 212, 191, 0.38)',
        }
      : wave?.variant === 'theme-dark'
        ? {
            outer: 'radial-gradient(circle, rgba(15,23,42,0.52) 0%, rgba(55,48,163,0.28) 45%, rgba(15,17,23,0.08) 72%, transparent 100%)',
            ring: 'rgba(99, 102, 241, 0.55)',
            crest: 'rgba(129, 140, 248, 0.42)',
          }
        : {
            outer: 'radial-gradient(circle, rgba(251,191,36,0.34) 0%, rgba(56,189,248,0.22) 48%, rgba(255,255,255,0.08) 72%, transparent 100%)',
            ring: 'rgba(245, 158, 11, 0.52)',
            crest: 'rgba(56, 189, 248, 0.38)',
          };

  return (
    <WaterWaveContext.Provider value={{ triggerWave }}>
      {children}
      {wave && (
        <div
          key={wave.id}
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[9999] overflow-hidden"
        >
          {/* Main expanding radial liquid wash */}
          <span
            className="waterwave-fill absolute rounded-full"
            style={{
              left: wave.x,
              top: wave.y,
              background: colors.outer,
            }}
          />
          {/* Primary wave crest ring */}
          <span
            className="waterwave-ring absolute rounded-full"
            style={{
              left: wave.x,
              top: wave.y,
              borderColor: colors.ring,
            }}
          />
          {/* Secondary trailing ripple ring */}
          <span
            className="waterwave-ring-delayed absolute rounded-full"
            style={{
              left: wave.x,
              top: wave.y,
              borderColor: colors.crest,
            }}
          />
        </div>
      )}
    </WaterWaveContext.Provider>
  );
}

export function useWaterWave() {
  return useContext(WaterWaveContext);
}
