'use client';

import { useRef, useState } from 'react';
import { HOME_PAGE_CONSTANTS } from '@/constants/homePage';

export type GeolocationFailureReason = 'timeout' | 'denied' | 'unavailable';

type GeolocationState =
    | { status: 'idle' | 'loading'; coords: null }
    | { status: 'success'; coords: { lat: number; lng: number } }
    | { status: 'fallback'; coords: null; failureReason: GeolocationFailureReason };

export function useGeolocation() {
    const [state, setState] = useState<GeolocationState>({ status: 'idle', coords: null });
    // Lock synchronously, including between activation and React's next render.
    const requestLocked = useRef(false);

    function requestLocation() {
        if (requestLocked.current) return;

        const geolocation = navigator.geolocation;
        if (!geolocation) {
            setState({ status: 'fallback', coords: null, failureReason: 'unavailable' });
            return;
        }

        requestLocked.current = true;
        setState({ status: 'loading', coords: null });

        geolocation.getCurrentPosition(
            ({ coords }) => {
                // Keep the successful fix for this provider's lifetime.
                setState({
                    status: 'success',
                    coords: { lat: coords.latitude, lng: coords.longitude },
                });
            },
            (error) => {
                requestLocked.current = false;
                const failureReason = error.code === error.PERMISSION_DENIED ? 'denied'
                    : error.code === error.TIMEOUT ? 'timeout'
                    : 'unavailable';
                setState({ status: 'fallback', coords: null, failureReason });
            },
            {
                enableHighAccuracy: true,
                maximumAge: 0,
                timeout: HOME_PAGE_CONSTANTS.TIMEOUTS.GEOLOCATION,
            }
        );
    }

    return { ...state, requestLocation };
}
