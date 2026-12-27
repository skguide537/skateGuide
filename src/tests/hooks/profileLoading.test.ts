import { useProfile as renderProfile } from '@/hooks/useProfile';

const mockProfile = jest.fn();
const mockSpots = jest.fn();
const mockComments = jest.fn();
const mockStats = jest.fn();
let mockState: unknown;
let mockVisit: { userId: string | null };
let mockStart: () => () => void;
const mockRef = { current: null };
const mockWrite = jest.fn((value: unknown) => { mockState = value; });

jest.mock('@/services/userClient', () => ({
  userClient: {
    getProfile: () => mockProfile(), getSpots: () => mockSpots(),
    getComments: () => mockComments(), getStats: () => mockStats(),
  },
}));
jest.mock('@/lib/logger', () => ({ logger: { warn: jest.fn(), error: jest.fn() } }));
jest.mock('react', () => ({
  useState: () => [mockState, mockWrite],
  useCallback: (fn: unknown) => fn,
  useRef: () => mockRef,
  useMemo: (create: () => typeof mockVisit, [id]: [string | null]) => {
    if (mockVisit?.userId !== id) mockVisit = create();
    return mockVisit;
  },
  useEffect: (start: typeof mockStart) => { mockStart = start; },
}));

const flush = () => new Promise<void>(resolve => setImmediate(resolve));

beforeEach(() => {
  mockState = null;
  mockRef.current = null;
  mockProfile.mockReset().mockResolvedValue({ _id: 'B' });
  mockSpots.mockReset().mockResolvedValue({ data: ['B'] });
  mockComments.mockReset().mockResolvedValue({ comments: ['B'] });
  mockStats.mockReset().mockResolvedValue({ totalSpots: 1 });
});

it('ignores old related data, old callbacks and a late profile after cleanup', async () => {
  let finish!: (value: unknown) => void;
  mockProfile.mockResolvedValueOnce({ _id: 'A' });
  mockSpots.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const first = renderProfile('A');
  const stop = mockStart();
  await flush();
  stop();
  expect(renderProfile('B')).toMatchObject({ isLoading: true, profile: null, spots: [] });
  const cleanup = mockStart();
  await flush();
  await first.refetch();
  finish({ data: ['A'] });
  await flush();
  expect(mockProfile).toHaveBeenCalledTimes(2);
  expect(renderProfile('B')).toMatchObject({
    profile: { _id: 'B' }, spots: ['B'], comments: ['B'], isLoading: false, error: null,
  });
  const pending = renderProfile('B').refetch();
  cleanup();
  mockWrite.mockClear();
  await pending;
  expect(mockWrite).not.toHaveBeenCalled();
  expect(mockSpots).toHaveBeenCalledTimes(2);
  expect(renderProfile(null)).toMatchObject({ profile: null, isLoading: false, spots: [] });
});

it('retries a failed load and keeps successful sections when comments fail', async () => {
  mockProfile.mockRejectedValueOnce(new Error('Unavailable'));
  renderProfile('B');
  const stop = mockStart();
  await flush();
  expect(renderProfile('B')).toMatchObject({ error: 'Unavailable', isLoading: false, profile: null });
  mockComments.mockRejectedValueOnce(new Error('Unavailable'));
  const retry = renderProfile('B').refetch();
  expect(renderProfile('B')).toMatchObject({ error: null, isLoading: true });
  await retry;
  expect(renderProfile('B')).toMatchObject({
    profile: { _id: 'B' }, spots: ['B'], comments: [], stats: { totalSpots: 1 },
    error: null, isLoading: false,
  });
  stop();
});

it('a delayed failed refresh cannot replace a newer success', async () => {
  renderProfile('B');
  const stop = mockStart();
  await flush();
  let fail!: (error: Error) => void;
  mockProfile.mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
  const older = renderProfile('B').refetch();
  expect(renderProfile('B')).toMatchObject({ profile: null, isLoading: true, spots: [] });
  await renderProfile('B').refetch();
  fail(new Error('Outdated'));
  await older;
  expect(renderProfile('B')).toMatchObject({ profile: { _id: 'B' }, isLoading: false, error: null });
  stop();
});
