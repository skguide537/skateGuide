export const localeCookie = 'skateguide-locale';
export type Locale = 'he' | 'en';

export function resolveLocale(value?: string): Locale {
  return value === 'en' ? 'en' : 'he';
}

export function localeDirection(locale: Locale) {
  return locale === 'he' ? 'rtl' : 'ltr';
}
