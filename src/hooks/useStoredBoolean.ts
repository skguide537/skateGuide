'use client';

import { useCallback, useState, useSyncExternalStore } from 'react';

import { readStorage, writeStorage } from '@/lib/optionalStorage';

const STORAGE_CHANGE_EVENT = 'skateGuide:storage-change';

function subscribe(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  window.addEventListener('storage', onStoreChange);
  window.addEventListener(STORAGE_CHANGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener('storage', onStoreChange);
    window.removeEventListener(STORAGE_CHANGE_EVENT, onStoreChange);
  };
}

export function parseStoredBoolean(value: string | null, fallback: boolean): boolean {
  if (value === null) return fallback;
  return value === 'true';
}

export function useStoredBoolean(key: string, fallback: boolean): [boolean, (value: boolean) => void] {
  const [temporary, setTemporary] = useState<{ key: string; value: boolean } | null>(null);
  const getSnapshot = useCallback(() => readStorage(key), [key]);
  const storedValue = useSyncExternalStore(subscribe, getSnapshot, () => null);
  const setValue = useCallback((value: boolean) => {
    if (!writeStorage(key, String(value)) || readStorage(key) !== String(value)) {
      setTemporary({ key, value });
      return;
    }
    setTemporary(null);
    window.dispatchEvent(new Event(STORAGE_CHANGE_EVENT));
  }, [key]);

  return [temporary?.key === key ? temporary.value : parseStoredBoolean(storedValue, fallback), setValue];
}
