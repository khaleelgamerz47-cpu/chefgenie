import React, { createContext, useContext, useEffect, useState } from 'react';
import { useWaterWave } from '../components/WaterWaveOverlay.tsx';

type Theme = 'light' | 'dark';

interface ThemeContextValue {
  theme: Theme;
  toggleTheme: (e?: React.MouseEvent) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  toggleTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { triggerWave } = useWaterWave();
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      const stored = window.localStorage.getItem('chefgenie-theme');
      if (stored === 'dark' || stored === 'light') return stored;
    } catch {
      // ignore storage errors
    }
    return 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      window.localStorage.setItem('chefgenie-theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = (e?: React.MouseEvent) => {
    const next: Theme = theme === 'light' ? 'dark' : 'light';
    const x = e ? e.clientX : window.innerWidth - 96;
    const y = e ? e.clientY : 32;

    triggerWave(next === 'dark' ? 'theme-dark' : 'theme-light', { x, y });

    // Progressive enhancement: View Transitions API circular reveal when supported
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void> };
    };
    if (typeof doc.startViewTransition === 'function') {
      const maxRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );
      const transition = doc.startViewTransition(() => {
        setTheme(next);
      });
      transition.ready
        .then(() => {
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${x}px ${y}px)`,
                `circle(${maxRadius}px at ${x}px ${y}px)`,
              ],
            },
            {
              duration: 620,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              pseudoElement: '::view-transition-new(root)',
            }
          );
        })
        .catch(() => {
          // fallback handled by standard state update
        });
      return;
    }

    window.setTimeout(() => setTheme(next), 90);
  };

  return <ThemeContext.Provider value={{ theme, toggleTheme }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
