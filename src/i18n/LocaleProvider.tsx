'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import { translateHebrew } from './hebrew';
import { localeDirection, type Locale } from './locale';

const LocaleContext = createContext<Locale>('he');
const rtlTheme = createTheme({ direction: 'rtl' });

export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function LocaleSurface({ children }: { children: ReactNode }) {
  return useLocale() === 'he' ? <ThemeProvider theme={rtlTheme}>{children}</ThemeProvider> : children;
}

export function useLocale() {
  return useContext(LocaleContext);
}

export function useDirection() {
  return localeDirection(useLocale());
}

const identity = (text: string) => text;

export function useTranslation() {
  return useLocale() === 'he' ? translateHebrew : identity;
}
