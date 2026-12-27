import { HOME_PAGE_CONSTANTS } from '@/constants/homePage';
import { recentSpot, refreshDelay, watchRecentSpot } from '@/hooks/parkRefresh';
import { writeStorage } from '@/lib/optionalStorage';

const keys = HOME_PAGE_CONSTANTS.LOCAL_STORAGE_KEYS;
const now = 1_750_000_000_000;
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');

function blocked(): never {
  throw new DOMException('Storage unavailable', 'SecurityError');
}

function installStorage(values: Map<string, string>, readOnly = false) {
  const localStorage = {
    getItem: (key: string) => values.get(key) ?? null,
    removeItem: readOnly ? blocked : (key: string) => values.delete(key),
    setItem: readOnly ? blocked : (key: string, value: string) => values.set(key, value),
  };
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage } });
  return localStorage;
}

afterEach(() => {
  if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
  else Reflect.deleteProperty(globalThis, 'window');
});

it('uses the ordinary refresh schedule when storage access or getItem throws', () => {
  Object.defineProperty(globalThis, 'window', {
    configurable: true, value: { get localStorage() { return blocked(); } },
  });
  expect(recentSpot(now)).toBeUndefined();
  expect(refreshDelay()).toBe(HOME_PAGE_CONSTANTS.BACKGROUND_REFRESH_INTERVAL);
  expect(writeStorage(keys.SHOW_HERO, 'false')).toBe(false);
  installStorage(new Map()).getItem = blocked;
  expect(recentSpot(now)).toBeUndefined();
  expect(refreshDelay()).toBe(HOME_PAGE_CONSTANTS.BACKGROUND_REFRESH_INTERVAL);
});

it('consumes a recent addition once and preserves the saved refresh interval', () => {
  const values = new Map<string, string>([[keys.REFRESH_INTERVAL, '3']]);
  installStorage(values);
  expect(recentSpot(now)).toBeUndefined();
  expect(writeStorage(keys.SPOT_JUST_ADDED, 'true')).toBe(true);
  expect(writeStorage(keys.SPOT_ADDED_AT, String(now))).toBe(true);
  expect(recentSpot(now + 2000)).toBe(now);
  expect(values.has(keys.SPOT_ADDED_AT)).toBe(false);
  expect(values.has(keys.SPOT_JUST_ADDED)).toBe(false);
  expect(refreshDelay()).toBe(180000);
});

it('allows one refresh even when marker removal and preference writes fail', () => {
  installStorage(new Map([[keys.SPOT_JUST_ADDED, 'true'], [keys.SPOT_ADDED_AT, String(now)]]), true);
  const handled = recentSpot(now);
  expect(handled).toBe(now);
  expect(recentSpot(now + 2000, handled)).toBeUndefined();
  expect(writeStorage(keys.SHOW_HERO, 'false')).toBe(false);
});

it('ignores malformed, future and expired markers and invalid timer delays', () => {
  const values = new Map<string, string>([[keys.SPOT_JUST_ADDED, 'true']]);
  installStorage(values);
  for (const timestamp of [String(now) + 'x', String(now + 1), String(now - 10000)]) {
    values.set(keys.SPOT_ADDED_AT, timestamp);
    expect(recentSpot(now)).toBeUndefined();
  }
  for (const delay of ['0', '3x', '-1', '999999999']) {
    values.set(keys.REFRESH_INTERVAL, delay);
    expect(refreshDelay()).toBe(HOME_PAGE_CONSTANTS.BACKGROUND_REFRESH_INTERVAL);
  }
});

describe('recent spot timers', () => {
  beforeEach(() => { jest.useFakeTimers({ now }); });
  afterEach(() => { jest.useRealTimers(); });

  it.each([true, false])('refreshes once across effect replay (readOnly=%s)', readOnly => {
    installStorage(new Map([[keys.SPOT_JUST_ADDED, 'true'], [keys.SPOT_ADDED_AT, String(now)]]), readOnly);
    const state = {};
    const refresh = jest.fn();
    const cleanup = watchRecentSpot(state, refresh);
    cleanup();
    expect(jest.getTimerCount()).toBe(0);
    const stop = watchRecentSpot(state, refresh);
    jest.advanceTimersByTime(999);
    expect(refresh).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    jest.runAllTimers();
    expect(refresh).toHaveBeenCalledTimes(1);
    stop();
  });

  it('cancels a refresh scheduled by the delayed check on navigation', () => {
    const values = new Map<string, string>();
    installStorage(values);
    const refresh = jest.fn();
    const stop = watchRecentSpot({}, refresh);
    values.set(keys.SPOT_JUST_ADDED, 'true');
    values.set(keys.SPOT_ADDED_AT, String(now));
    jest.advanceTimersByTime(HOME_PAGE_CONSTANTS.TIMEOUTS.NEW_SPOT_CHECK);
    expect(jest.getTimerCount()).toBe(1);
    stop();
    jest.runAllTimers();
    expect(refresh).not.toHaveBeenCalled();
  });
});
