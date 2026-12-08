'use client';

import React, { createContext, useContext, ReactNode } from 'react';
import { useGeolocation } from '@/hooks/useGeolocation';

const GeolocationContext = createContext<ReturnType<typeof useGeolocation> | undefined>(undefined);

export function GeolocationProvider({ children }: { children: ReactNode }) {
    const geolocation = useGeolocation();

    return (
        <GeolocationContext.Provider value={geolocation}>
            {children}
        </GeolocationContext.Provider>
    );
}

export function useGeolocationContext() {
    const context = useContext(GeolocationContext);
    if (!context) throw new Error('GeolocationProvider is required');
    return context;
}
