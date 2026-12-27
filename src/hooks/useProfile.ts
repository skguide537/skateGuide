import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { userClient } from '@/services/userClient';
import { logger } from '@/lib/logger';

export interface ProfileData {
  profile: any | null;
  spots: any[];
  comments: any[];
  stats: any | null;
  isLoading: boolean;
  error: string | null;
}

const empty = { profile: null, spots: [], comments: [], stats: null, error: null };

export function useProfile(userId: string | null) {
  // Returning to the same ID after another visit must start a fresh load.
  const visit = useMemo(() => ({ userId }), [userId]);
  const active = useRef<{ visit: typeof visit; request: number } | null>(null);
  const [result, setResult] = useState<{ data: ProfileData; visit: typeof visit } | null>(null);

  const fetchProfile = useCallback(async () => {
    const session = active.current;
    const id = visit.userId;
    if (!id || !session || session.visit !== visit) return;
    const request = ++session.request;
    const current = () => active.current === session && session.request === request;

    try {
      const profile = await userClient.getProfile(id);
      if (!current()) return;
      const [spots, comments, stats] = await Promise.allSettled([
        userClient.getSpots(id, 1, 20),
        userClient.getComments(id, 5),
        userClient.getStats(id),
      ]);
      if (!current()) return;

      if (spots.status === 'rejected') logger.warn('Failed to fetch spots', spots.reason, 'useProfile');
      if (comments.status === 'rejected') logger.warn('Failed to fetch comments', comments.reason, 'useProfile');
      if (stats.status === 'rejected') logger.warn('Failed to fetch stats', stats.reason, 'useProfile');

      const data: ProfileData = {
        profile, isLoading: false, error: null,
        spots: spots.status === 'fulfilled' ? spots.value.data || [] : [],
        comments: comments.status === 'fulfilled' ? comments.value.comments || [] : [],
        stats: stats.status === 'fulfilled' ? stats.value : null,
      };
      setResult({ visit, data });
    } catch (err: unknown) {
      if (!current()) return;
      const error = err instanceof Error ? err.message : 'Failed to load profile';
      logger.error('Error loading profile', err, 'useProfile');
      setResult({ visit, data: { ...empty, isLoading: false, error } });
    }
  }, [visit]);

  const refetch = useCallback(async () => {
    if (!visit.userId || active.current?.visit !== visit) return;
    setResult(null);
    await fetchProfile();
  }, [visit, fetchProfile]);

  useEffect(() => {
    const session = { visit, request: 0 };
    active.current = session;
    void Promise.resolve().then(() => {
      if (active.current === session && session.request === 0) return fetchProfile();
    });
    return () => { active.current = null; };
  }, [visit, fetchProfile]);

  const data: ProfileData = result?.visit === visit ? result.data : { ...empty, isLoading: Boolean(userId) };
  return { ...data, refetch };
}
