import { HOME_PAGE_CONSTANTS } from '@/constants/homePage';
import { readStorage, removeStorage } from '@/lib/optionalStorage';

const keys = HOME_PAGE_CONSTANTS.LOCAL_STORAGE_KEYS;

export function recentSpot(now: number, lastHandled?: number): number | undefined {
    if (readStorage(keys.SPOT_JUST_ADDED) !== 'true') return;
    const saved = readStorage(keys.SPOT_ADDED_AT);
    if (!saved || !/^\d+$/.test(saved)) return;
    const timestamp = Number(saved);
    const age = now - timestamp;
    if (timestamp === lastHandled || age < 0 || age >= HOME_PAGE_CONSTANTS.TIMEOUTS.NEW_SPOT_THRESHOLD) return;

    removeStorage(keys.SPOT_JUST_ADDED);
    removeStorage(keys.SPOT_ADDED_AT);
    return timestamp;
}

export function refreshDelay(): number {
    const saved = readStorage(keys.REFRESH_INTERVAL);
    const delay = saved && /^\d+$/.test(saved) ? Number(saved) * 60_000 : 0;
    // Browser timers use a signed 32-bit delay in milliseconds.
    return delay > 0 && delay <= 2_147_483_647 ? delay : HOME_PAGE_CONSTANTS.BACKGROUND_REFRESH_INTERVAL;
}

export interface RefreshState {
    pending?: number;
    handled?: number;
}

export function watchRecentSpot(state: RefreshState, refresh: () => void) {
    const { NEW_SPOT_REFRESH, NEW_SPOT_CHECK } = HOME_PAGE_CONSTANTS.TIMEOUTS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
        const timestamp = state.pending ?? recentSpot(Date.now(), state.handled);
        if (timestamp === undefined) return;
        state.pending = timestamp;
        timer = setTimeout(() => {
            state.handled = timestamp;
            delete state.pending;
            refresh();
        }, NEW_SPOT_REFRESH);
    };

    check();
    const followUp = setTimeout(check, NEW_SPOT_CHECK);
    return () => {
        clearTimeout(followUp);
        clearTimeout(timer);
    };
}
