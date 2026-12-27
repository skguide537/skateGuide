'use client';

import React, { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';

import { readStorage, writeStorage } from '@/lib/optionalStorage';

type Theme = 'light' | 'dark';

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

// Hydration has no subscription events. React switches to the client snapshot
// after matching the server-rendered markup.
const subscribeToHydration = () => () => {};

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const isHydrated = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  const [preferredTheme, setThemeState] = useState<Theme>(() => {
    if (typeof window !== 'undefined') {
      const savedTheme = readStorage('skateGuide-theme');
      if (savedTheme === 'light' || savedTheme === 'dark') return savedTheme;
      
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      return prefersDark ? 'dark' : 'light';
    }
    return 'light';
  });
  const theme = isHydrated ? preferredTheme : 'light';

  useEffect(() => {
    if (!isHydrated) return;
    document.body.setAttribute('data-theme', theme);
    writeStorage('skateGuide-theme', theme);
  }, [isHydrated, theme]);

  const toggleTheme = () => {
    setThemeState(prev => prev === 'light' ? 'dark' : 'light');
  };

  const setTheme = (newTheme: Theme) => {
    setThemeState(newTheme);
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextType {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
