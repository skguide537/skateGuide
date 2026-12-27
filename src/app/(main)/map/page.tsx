'use client';

import { useMemo } from 'react';
import { Box, Typography, CircularProgress } from '@mui/material';
import { useGeolocationContext } from '@/context/GeolocationContext';
import { LocaleSurface, useDirection, useLocale, useTranslation } from '@/i18n/LocaleProvider';
import dynamic from 'next/dynamic';

// Loading component for the map
function MapLoading() {
  const t = useTranslation();
  return (
    <Box sx={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      height: '100%',
      gap: 3,
      p: 4,
      backgroundColor: 'var(--color-surface-elevated)',
      borderRadius: 'var(--radius-lg)',
      border: '1px solid var(--color-border)',
      boxShadow: 'var(--shadow-md)',
      background: 'linear-gradient(135deg, var(--color-surface-elevated) 0%, var(--color-surface) 100%)',
      margin: 0,
      overflow: 'hidden'
    }} id="map-loading-container">
      <CircularProgress size={48} sx={{ color: 'var(--color-accent-green)' }} />
      <Typography variant="h6" sx={{ color: 'var(--color-text-primary)', fontWeight: 600 }} id="map-loading-text">
        {t('Loading Interactive Map...')}
      </Typography>
    </Box>
  );
}

const EnhancedMap = dynamic(() => import('@/components/map/EnhancedMap'), {
  ssr: false,
  loading: MapLoading,
});

export default function MapPage() {
  const direction = useDirection();
  const locale = useLocale();
  const { coords } = useGeolocationContext();
  const userLocation = useMemo<[number, number] | null>(
    () => coords ? [coords.lat, coords.lng] : null,
    [coords]
  );

  return (
    <Box lang={locale} dir={direction} sx={{
      width: '100%',
      margin: 0,
      padding: 0
    }} id="map-container" className="map-page">
      <LocaleSurface><EnhancedMap userLocation={userLocation} /></LocaleSurface>
    </Box>
  );
}
