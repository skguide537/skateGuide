import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { commentsClient, CommentDTO } from '@/services/commentsClient';
import { logger } from '@/lib/logger';

type Change = { kind: 'created' | 'updated'; comment: CommentDTO } | { kind: 'deleted'; id: string };

export interface UseCommentsReturn {
    comments: CommentDTO[];
    total: number;
    page: number;
    limit: number;
    isLoading: boolean;
    error: string | null;
    loadMore: () => Promise<void>;
    refresh: () => Promise<void>;
    confirmChange: (change: Change) => boolean;
    isCurrentVisit: () => boolean;
    hasMore: boolean;
}

const limit = 20;
type CommentPage = Pick<UseCommentsReturn, 'comments' | 'total' | 'page' | 'error'>;
const empty: CommentPage = { comments: [], total: 0, page: 1, error: null };

export function useComments(skateparkId: string): UseCommentsReturn {
    // A return visit to the same spot must not reuse a previous visit's callbacks or data.
    const visit = useMemo(() => ({ skateparkId }), [skateparkId]);
    const [result, setResult] = useState({ ...empty, visit, isLoading: Boolean(skateparkId) });
    const active = useRef<{
        visit: typeof visit;
        request: number;
        busy: boolean;
        page: number;
    } | null>(null);

    const fetchComments = useCallback(async (page: number) => {
        const session = active.current;
        if (!session || session.visit !== visit || !visit.skateparkId) return;

        // Refresh supersedes any pending page. Pagination waits for the current request.
        const request = ++session.request;
        session.busy = true;
        const current = () => active.current === session && session.request === request;

        try {
            const response = await commentsClient.listComments(visit.skateparkId, page, limit);
            if (!current()) return;
            session.page = response.page;
            setResult(prev => {
                const previous = page > 1 && prev.visit === visit ? prev.comments : [];
                const byId = new Map(previous.map(comment => [comment.id, comment]));
                for (const comment of response.items) byId.set(comment.id, comment);
                return {
                    visit, comments: Array.from(byId.values()), total: response.total,
                    page: response.page, isLoading: false, error: null
                };
            });
        } catch (err) {
            if (!current()) return;
            const error = err instanceof Error ? err.message : 'Failed to load comments';
            setResult(prev => ({ ...(prev.visit === visit ? prev : empty), visit, isLoading: false, error }));
            logger.error('Failed to fetch comments', err, 'useComments');
        } finally {
            if (current()) session.busy = false;
        }
    }, [visit]);

    useEffect(() => {
        const session = { visit, request: 0, busy: false, page: 1 };
        active.current = session;
        queueMicrotask(() => {
            // Cleanup, effect replay or an immediate refresh can supersede this load.
            if (active.current === session && session.request === 0) {
                void fetchComments(1);
            }
        });
        return () => {
            if (active.current === session) active.current = null;
        };
    }, [visit, fetchComments]);

    // Initial loading is derived from the visit. Only user actions set it synchronously.
    const requestPage = useCallback(async (page: number) => {
        const session = active.current;
        if (!session || session.visit !== visit || !visit.skateparkId) return;
        if (page > 1 && (session.busy || page !== session.page + 1)) return;
        setResult(prev => ({ ...(prev.visit === visit ? prev : empty), visit, isLoading: true, error: null }));
        await fetchComments(page);
    }, [visit, fetchComments]);

    const { comments, total, page, error } = result.visit === visit ? result : empty;
    const isLoading = result.visit === visit ? result.isLoading : Boolean(skateparkId);
    const hasMore = comments.length < total;
    const loadMore = useCallback(async () => {
        if (hasMore && !isLoading) await requestPage(page + 1);
    }, [requestPage, page, hasMore, isLoading]);
    const refresh = useCallback(() => requestPage(1), [requestPage]);

    const isCurrentVisit = useCallback(() => active.current?.visit === visit, [visit]);

    // Keep confirmed writes visible even if the following list request fails.
    const confirmChange = useCallback((change: Change) => {
        if (!isCurrentVisit()) return false;
        setResult(prev => {
            const data = prev.visit === visit ? prev : { ...empty, visit, isLoading: false };
            if (change.kind === 'deleted') {
                const remaining = data.comments.filter(item => item.id !== change.id);
                return { ...data, comments: remaining, total: data.total - (data.comments.length - remaining.length) };
            }
            const { comment } = change;
            if (change.kind === 'created' && !data.comments.some(item => item.id === comment.id)) {
                return { ...data, comments: [comment, ...data.comments], total: data.total + 1 };
            }
            // Mutation responses can lack populated author details. Keep list permissions and attribution.
            return { ...data, comments: data.comments.map(item => item.id === comment.id
                ? { ...item, body: comment.body, editedAt: comment.editedAt, updatedAt: comment.updatedAt }
                : item) };
        });
        void refresh();
        return true;
    }, [visit, refresh, isCurrentVisit]);

    return { comments, total, page, limit, isLoading, error, loadMore, refresh, hasMore, confirmChange, isCurrentVisit };
}
