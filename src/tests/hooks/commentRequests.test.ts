import { useComments as renderComments } from '@/hooks/useComments';

// The node test environment has no DOM. Keep the hook's state and ref across
// renders, and run the initial effect explicitly for each visit.
const mockList = jest.fn();
const mockRef = { current: null };
let mockState: unknown;
let mockVisit: { skateparkId: string };
let mockStart: () => () => void;
const mockSet = jest.fn((update: (previous: unknown) => unknown) => { mockState = update(mockState); });

jest.mock('@/services/commentsClient', () => ({
    commentsClient: { listComments: (...args: unknown[]) => mockList(...args) },
}));
jest.mock('@/lib/logger', () => ({ logger: { error: jest.fn() } }));
jest.mock('react', () => ({
    useState: (initial: unknown) => [mockState ??= initial, mockSet],
    useRef: () => mockRef,
    useMemo: (create: () => { skateparkId: string }, [id]: string[]) => {
        if (mockVisit?.skateparkId !== id) mockVisit = create();
        return mockVisit;
    },
    useCallback: (callback: unknown) => callback,
    useEffect: (start: typeof mockStart) => { mockStart = start; },
}));

function page(ids: string[], number = 1, total = 3) {
    return { items: ids.map(id => ({ id, canDelete: false })), page: number, total, limit: 20 };
}

function pending() {
    let resolve!: (value: ReturnType<typeof page>) => void;
    mockList.mockReturnValueOnce(new Promise<ReturnType<typeof page>>(done => { resolve = done; }));
    return resolve;
}

afterEach(() => {
    mockState = undefined;
    mockRef.current = null;
    mockList.mockReset();
    mockSet.mockClear();
});

it('hides the previous visit immediately and ignores late results and old mutation callbacks', async () => {
    mockList.mockResolvedValueOnce(page(['a']));
    const first = renderComments('A');
    const stop = mockStart();
    expect(mockSet).not.toHaveBeenCalled();
    await new Promise<void>(resolve => setImmediate(resolve));
    expect(renderComments('A').total).toBe(3);
    const complete = pending();
    const refresh = first.refresh();
    stop();

    const next = renderComments('B');
    expect(next).toMatchObject({ comments: [], total: 0, isLoading: true, error: null });
    const finish = pending();
    mockSet.mockClear();
    const cleanup = mockStart();
    expect(mockSet).not.toHaveBeenCalled();
    complete(page(['late']));
    await refresh;
    await first.refresh();
    expect(mockList).toHaveBeenCalledTimes(3);
    expect(renderComments('B').isLoading).toBe(true);
    finish(page(['b']));
    await Promise.resolve();
    expect(renderComments('B')).toMatchObject({ comments: [{ id: 'b' }], isLoading: false });
    cleanup();
});

it('prevents duplicate page requests and ignores an append superseded by refresh', async () => {
    mockList.mockResolvedValueOnce(page(['a']));
    renderComments('A');
    const stop = mockStart();
    await new Promise<void>(resolve => setImmediate(resolve));
    const view = renderComments('A');
    const finish = pending();
    const append = view.loadMore();
    await view.loadMore();
    expect(mockList).toHaveBeenCalledTimes(2);
    expect(mockList).toHaveBeenLastCalledWith('A', 2, 20);
    mockList.mockResolvedValueOnce(page(['fresh']));
    await view.refresh();
    finish(page(['stale'], 2));
    await append;
    expect(renderComments('A')).toMatchObject({ comments: [{ id: 'fresh' }], page: 1 });
    stop();
});

it('keeps the latest refresh, retries failed pagination and ignores completion after cleanup', async () => {
    const complete = pending();
    renderComments('A');
    const stop = mockStart();
    await Promise.resolve();
    mockList.mockResolvedValueOnce(page(['new']));
    await renderComments('A').refresh();
    complete(page(['old']));
    await Promise.resolve();
    mockList.mockRejectedValueOnce(new Error('offline'));
    await renderComments('A').loadMore();
    expect(renderComments('A')).toMatchObject({ error: 'offline', page: 1, isLoading: false, comments: [{ id: 'new' }] });
    mockList.mockResolvedValueOnce(page(['new', 'next'], 2, 2));
    await renderComments('A').loadMore();
    expect(renderComments('A')).toMatchObject({
        error: null, page: 2, hasMore: false, comments: [{ id: 'new' }, { id: 'next', canDelete: false }],
    });

    const finish = pending();
    const refresh = renderComments('A').refresh();
    stop();
    mockSet.mockClear();
    finish(page([]));
    await refresh;
    expect(mockSet).not.toHaveBeenCalled();
});

it('skips the initial request when cleanup runs before dispatch', async () => {
    renderComments('A');
    const stop = mockStart();
    stop();
    await Promise.resolve();
    expect(mockList).not.toHaveBeenCalled();
    expect(mockSet).not.toHaveBeenCalled();
});

it('does not dispatch a second initial request after an immediate refresh', async () => {
    mockList.mockResolvedValueOnce(page(['fresh']));
    const view = renderComments('A');
    const stop = mockStart();
    await view.refresh();
    expect(mockList).toHaveBeenCalledTimes(1);
    expect(renderComments('A')).toMatchObject({ comments: [{ id: 'fresh' }], isLoading: false });
    stop();
});

it('dispatches only the active session during effect replay on the same visit', async () => {
    mockList.mockResolvedValueOnce(page(['current']));
    renderComments('A');
    const cleanup = mockStart();
    cleanup();
    const stop = mockStart();
    await new Promise<void>(resolve => setImmediate(resolve));
    expect(mockList).toHaveBeenCalledTimes(1);
    expect(renderComments('A')).toMatchObject({ comments: [{ id: 'current' }], isLoading: false });
    stop();
});

it('keeps confirmed writes when refresh fails and ignores old mutation callbacks', async () => {
    const comment = {
        id: 'one', skateparkId: 'A', body: 'posted', userId: 'author', userName: 'Rider',
        userPhotoUrl: '', userRole: 'user', createdAt: '', updatedAt: '', canEdit: true, canDelete: true,
    };
    mockList.mockResolvedValueOnce(page([], 1, 0));
    const view = renderComments('A');
    const stop = mockStart();
    const flush = () => new Promise<void>(resolve => setImmediate(resolve));
    await flush();
    mockList.mockRejectedValueOnce(new Error('offline'));
    expect(view.confirmChange({ kind: 'created', comment })).toBe(true);
    await flush();
    expect(renderComments('A')).toMatchObject({ comments: [comment], total: 1, error: 'offline' });

    mockList.mockRejectedValueOnce(new Error('offline'));
    view.confirmChange({ kind: 'updated', comment: { ...comment, body: 'edited', userName: 'Unknown User' } });
    await flush();
    expect(renderComments('A')).toMatchObject({ comments: [{ body: 'edited', userName: 'Rider' }], total: 1 });

    mockList.mockRejectedValueOnce(new Error('offline'));
    view.confirmChange({ kind: 'deleted', id: comment.id });
    await flush();
    expect(renderComments('A')).toMatchObject({ comments: [], total: 0, error: 'offline' });
    stop();
    renderComments('B');
    const cleanup = mockStart();
    mockSet.mockClear();
    expect(view.confirmChange({ kind: 'created', comment })).toBe(false);
    expect(mockSet).not.toHaveBeenCalled();
    cleanup();
});
