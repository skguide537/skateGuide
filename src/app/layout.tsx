import { AppRouterCacheProvider } from '@mui/material-nextjs/v16-appRouter';
import { cookies } from 'next/headers';
import { LocaleProvider, LocaleSurface } from '@/i18n/LocaleProvider';
import { localeCookie, localeDirection, resolveLocale } from '@/i18n/locale';
import { Suspense } from 'react';
import { Inter } from 'next/font/google';
import './globals.css';
import NavBar from '@/components/navbar/NavBar';
import { UserProvider } from '@/context/UserContext';
import { ToastProvider } from '@/context/ToastContext';
import { FavoritesProvider } from '@/context/FavoritesContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { GeolocationProvider } from '@/context/GeolocationContext';
import Loading from '@/components/loading/Loading';

const inter = Inter({ subsets: ['latin'] });

export const metadata = {
  title: 'SkateGuide - Discover Skateparks Near You',
  description: 'Find, rate, and share skateparks around your city. From wooden ramps to metallic rails, discover the best spots for skating.',
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const locale = resolveLocale((await cookies()).get(localeCookie)?.value);
  return (
    <html lang={locale} dir={localeDirection(locale)}>
      <body className={inter.className}>
        <AppRouterCacheProvider>
          <LocaleProvider locale={locale}>
            <ThemeProvider>
              <UserProvider>
                <ToastProvider>
                  <FavoritesProvider>
                    <GeolocationProvider>
                      <LocaleSurface><NavBar /></LocaleSurface>
                      <div lang="en" dir="ltr" className="route-content">
                        <Suspense fallback={<Loading />}>
                          {children}
                        </Suspense>
                      </div>
                    </GeolocationProvider>
                  </FavoritesProvider>
                </ToastProvider>
              </UserProvider>
            </ThemeProvider>
          </LocaleProvider>
        </AppRouterCacheProvider>
      </body>
    </html>
  );
}