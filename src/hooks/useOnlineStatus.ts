import { useCallback, useEffect, useState } from 'react';
import { getPendingActions, onOfflineQueueChange, syncPendingActions } from '../lib/offlineQueue';
import { apiFetch } from '../lib/api';

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncedCount, setLastSyncedCount] = useState<number>(0);

  const refreshQueueCount = useCallback(async () => {
    const items = await getPendingActions();
    setPendingCount(items.length);
  }, []);

  const runSync = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const current = await getPendingActions();
    if (current.length === 0) {
      setPendingCount(0);
      return;
    }
    setIsSyncing(true);
    try {
      const result = await syncPendingActions(apiFetch);
      if (result.synced > 0) {
        setLastSyncedCount(result.synced);
        setTimeout(() => setLastSyncedCount(0), 4000);
      }
    } finally {
      setIsSyncing(false);
      await refreshQueueCount();
    }
  }, [refreshQueueCount]);

  useEffect(() => {
    refreshQueueCount();
    const unsubQueue = onOfflineQueueChange(() => {
      refreshQueueCount();
    });

    const handleOnline = () => {
      setIsOnline(true);
      runSync();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      unsubQueue();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [refreshQueueCount, runSync]);

  return {
    isOnline,
    pendingCount,
    isSyncing,
    lastSyncedCount,
    runSync,
  };
}
