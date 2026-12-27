import { HOME_PAGE_CONSTANTS } from '@/constants/homePage';
import { useParksData as mountParksData } from '@/hooks/useParksData';
import { skateparkClient } from '@/services/skateparkClient';

const mockToast = jest.fn();
const mockEffects: Array<() => void | (() => void)> = [];
const mockUpdates = jest.fn();

// Run the hook's effects with controlled timers, observing state writes without a DOM.
jest.mock('react', () => ({
  useState: (value: unknown) => [value, mockUpdates],
  useRef: (current: unknown) => ({ current }),
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: () => void) => mockEffects.push(effect),
}));
jest.mock('@/context/ToastContext', () => ({ useToast: () => ({ showToast: mockToast }) }));
jest.mock('@/lib/logger', () => ({ logger: { error: jest.fn() } }));
jest.mock('@/services/authClient', () => ({}));

const park = { _id: 'synthetic', title: 'Test Plaza' };
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  jest.clearAllMocks();
  mockEffects.length = 0;
  if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
  else Reflect.deleteProperty(globalThis, 'localStorage');
  if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
  else Reflect.deleteProperty(globalThis, 'document');
});

it('accepts empty and populated lists in all supported envelopes, including the map request', async () => {
  const fetchList = jest.spyOn(globalThis, 'fetch');
  for (const list of [[], [park]]) {
    for (const payload of [list, { data: list, totalCount: list.length }, { parks: list }]) {
      fetchList.mockResolvedValueOnce(Response.json(payload));
      await expect(skateparkClient.getAllSkateparks()).resolves.toEqual(list);
    }
  }
  expect(fetchList).toHaveBeenCalledWith('/api/skateparks');
});

it('rejects failed or unrecognized responses instead of returning an empty directory', async () => {
  const fetchList = jest.spyOn(globalThis, 'fetch');
  for (const response of [
    new Response(null, { status: 503 }), new Response('invalid JSON'),
    Response.json(null), Response.json({}), Response.json({ data: {} }), Response.json({ parks: 'bad' }),
  ]) {
    fetchList.mockResolvedValueOnce(response);
    await expect(skateparkClient.getAllSkateparks(1000)).rejects.toThrow();
  }
});

it('keeps the loaded list on failure and clears it with a success toast only after a valid empty refresh', async () => {
  jest.useFakeTimers();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => null } });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { visibilityState: 'visible' } });
  const fetchList = jest.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({ data: [park] }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ data: 'invalid' }))
    .mockResolvedValueOnce(Response.json({ parks: [] }))
    .mockRejectedValueOnce(new Error('offline'));

  const { fetchParks } = mountParksData();
  const cleanups = mockEffects.map(effect => effect());
  await jest.advanceTimersByTimeAsync(0);
  expect(mockUpdates).toHaveBeenCalledWith([park]);
  mockUpdates.mockClear();

  const interval = HOME_PAGE_CONSTANTS.BACKGROUND_REFRESH_INTERVAL;
  await jest.advanceTimersByTimeAsync(2 * interval);
  expect(fetchList).toHaveBeenCalledTimes(3);
  expect(mockUpdates).not.toHaveBeenCalled();
  expect(mockToast).not.toHaveBeenCalled();

  await jest.advanceTimersByTimeAsync(interval);
  expect(mockUpdates).toHaveBeenCalledWith([]);
  expect(mockUpdates).toHaveBeenCalledWith(expect.any(Date));
  expect(mockToast).toHaveBeenCalledTimes(1);
  expect(mockToast).toHaveBeenCalledWith('Data refreshed in background', 'info');

  mockUpdates.mockClear();
  await fetchParks();
  expect(mockUpdates.mock.calls).toEqual([[true], [false]]);
  for (const cleanup of cleanups) cleanup?.();
});
