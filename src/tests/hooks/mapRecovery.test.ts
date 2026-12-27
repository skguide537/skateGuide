import { useEnhancedMap as mountMap } from '@/hooks/useEnhancedMap';

const mockLoad = jest.fn();
const mockWrite = jest.fn();
const mockEffects: Array<() => void | (() => void)> = [];

jest.mock('@/services/skateparkClient', () => ({
  skateparkClient: { getAllSkateparks: () => mockLoad() },
}));
jest.mock('@/services/map.service', () => ({ MapService: { getUniqueTags: () => [] } }));
jest.mock('@/services/mapFilter.service', () => ({
  MapFilterService: { getDefaultFilterState: () => ({ filters: {} }) },
}));
jest.mock('@/lib/logger', () => ({ logger: { error: jest.fn() } }));
jest.mock('@/i18n/LocaleProvider', () => ({ useLocale: () => 'en' }));
jest.mock('@/context/ToastContext', () => ({ useCache: jest.fn() }));
jest.mock('react', () => ({
  useState: (initial: unknown) => [initial, mockWrite],
  useRef: (current: unknown) => ({ current }),
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: () => void) => mockEffects.push(effect),
  useMemo: () => [],
}));

afterEach(() => {
  mockEffects.length = 0;
  mockLoad.mockReset();
  mockWrite.mockClear();
});

it('recovers from failure with an empty list and keeps that map on background failure', async () => {
  const map = mountMap(null);
  mockLoad.mockRejectedValueOnce(new Error('offline'));
  await map.fetchSpots();
  expect(mockWrite).toHaveBeenCalledWith('Unable to load skateparks');

  mockWrite.mockClear();
  mockLoad.mockResolvedValueOnce([]);
  map.retry();
  await Promise.resolve();
  expect(mockWrite.mock.calls).toEqual([[true], [[]], [null], [false]]);

  mockWrite.mockClear();
  mockLoad.mockRejectedValueOnce(new Error('offline'));
  await map.fetchSpots();
  expect(mockWrite.mock.calls).toEqual([[false]]);
});

it('ignores both older results and older errors after the newest request succeeds', async () => {
  const map = mountMap(null);
  let resolveOld!: (spots: unknown[]) => void;
  let rejectOld!: (error: Error) => void;
  mockLoad
    .mockReturnValueOnce(new Promise<unknown[]>(resolve => { resolveOld = resolve; }))
    .mockReturnValueOnce(new Promise((_, reject) => { rejectOld = reject; }))
    .mockResolvedValueOnce([{ title: 'Latest' }]);

  const first = map.fetchSpots();
  const second = map.fetchSpots();
  await map.fetchSpots();
  expect(mockWrite).toHaveBeenCalledWith([{ title: 'Latest' }]);
  mockWrite.mockClear();
  resolveOld([{ title: 'Old' }]);
  rejectOld(new Error('late failure'));
  await Promise.all([first, second]);
  expect(mockWrite).not.toHaveBeenCalled();
});

it('ignores a pending initial response after cleanup', async () => {
  mockLoad.mockResolvedValueOnce([]);
  mountMap(null);
  const cleanups = mockEffects.map(effect => effect());
  expect(mockLoad).toHaveBeenCalledTimes(1);
  for (const cleanup of cleanups) cleanup?.();
  await Promise.resolve();
  expect(mockWrite).not.toHaveBeenCalled();
});
