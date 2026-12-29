/**
 * Secure IndexedDB offline action queue & lightweight device helpers for teenConn.
 * IMPORTANT: Never store passwords, authentication tokens, cookies, or private
 * credentials in IndexedDB or localStorage. Only non-sensitive user draft payloads
 * that await retry when connectivity returns belong here.
 */

export interface PendingOfflineAction {
  id: string;
  dedupeKey: string;
  label: string;
  endpoint: string;
  method: 'POST' | 'PATCH' | 'DELETE';
  body?: Record<string, unknown>;
  createdAt: string;
}

const DB_NAME = 'teenconn_offline_v1';
const DB_VERSION = 1;
const STORE_QUEUE = 'pending_actions';
const QUEUE_EVENT = 'tc-offline-queue-changed';

function emitQueueChange() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(QUEUE_EVENT));
  }
}

export function onOfflineQueueChange(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(QUEUE_EVENT, cb);
  return () => window.removeEventListener(QUEUE_EVENT, cb);
}

function openDB(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_QUEUE)) {
          const store = db.createObjectStore(STORE_QUEUE, { keyPath: 'id' });
          store.createIndex('dedupeKey', 'dedupeKey', { unique: true });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** Allowed non-sensitive endpoints safe for offline queuing */
const ALLOWED_QUEUE_PREFIXES = ['/api/posts', '/api/stories', '/api/memories', '/api/moods'];

export function isQueueableEndpoint(endpoint: string): boolean {
  return ALLOWED_QUEUE_PREFIXES.some((prefix) => endpoint.startsWith(prefix));
}

export async function getPendingActions(): Promise<PendingOfflineAction[]> {
  const db = await openDB();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_QUEUE, 'readonly');
      const store = tx.objectStore(STORE_QUEUE);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result || []) as PendingOfflineAction[];
        rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        resolve(rows);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function enqueueOfflineAction(input: {
  dedupeKey: string;
  label: string;
  endpoint: string;
  method: 'POST' | 'PATCH' | 'DELETE';
  body?: Record<string, unknown>;
}): Promise<{ queued: boolean; duplicate?: boolean }> {
  if (!isQueueableEndpoint(input.endpoint)) {
    return { queued: false };
  }
  const db = await openDB();
  if (!db) return { queued: false };

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_QUEUE, 'readwrite');
      const store = tx.objectStore(STORE_QUEUE);
      const idx = store.index('dedupeKey');
      const checkReq = idx.get(input.dedupeKey);
      checkReq.onsuccess = () => {
        if (checkReq.result) {
          resolve({ queued: false, duplicate: true });
          return;
        }
        const entry: PendingOfflineAction = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
          dedupeKey: input.dedupeKey,
          label: input.label,
          endpoint: input.endpoint,
          method: input.method,
          body: input.body,
          createdAt: new Date().toISOString(),
        };
        const addReq = store.add(entry);
        addReq.onsuccess = () => {
          emitQueueChange();
          resolve({ queued: true });
        };
        addReq.onerror = () => resolve({ queued: false });
      };
      checkReq.onerror = () => resolve({ queued: false });
    } catch {
      resolve({ queued: false });
    }
  });
}

export async function removePendingAction(id: string): Promise<void> {
  const db = await openDB();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_QUEUE, 'readwrite');
      const req = tx.objectStore(STORE_QUEUE).delete(id);
      req.onsuccess = () => {
        emitQueueChange();
        resolve();
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearPendingActions(): Promise<void> {
  const db = await openDB();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_QUEUE, 'readwrite');
      const req = tx.objectStore(STORE_QUEUE).clear();
      req.onsuccess = () => {
        emitQueueChange();
        resolve();
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function syncPendingActions(
  sender: (endpoint: string, options: RequestInit) => Promise<unknown>
): Promise<{ synced: number; failed: number }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { synced: 0, failed: 0 };
  }
  const items = await getPendingActions();
  if (items.length === 0) return { synced: 0, failed: 0 };

  let synced = 0;
  let failed = 0;

  for (const item of items) {
    try {
      await sender(item.endpoint, {
        method: item.method,
        body: item.body ? JSON.stringify(item.body) : undefined,
        headers: { 'X-Idempotency-Key': item.dedupeKey },
      });
      await removePendingAction(item.id);
      synced += 1;
    } catch (err: any) {
      // Stop on network/auth failure so we retry cleanly later
      const msg = String(err?.message || '').toLowerCase();
      if (msg.includes('network') || msg.includes('failed to fetch') || msg.includes('401') || msg.includes('auth')) {
        failed += 1;
        break;
      }
      // For permanent 4xx validation errors, drop to avoid stuck loops
      await removePendingAction(item.id);
      failed += 1;
    }
  }

  return { synced, failed };
}

/** Update installed app icon badge where supported (Chromium/Edge/macOS/Android) */
export function updateAppBadge(count: number): void {
  if (typeof navigator === 'undefined') return;
  const nav = navigator as Navigator & {
    setAppBadge?: (n?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  try {
    if (count > 0 && typeof nav.setAppBadge === 'function') {
      nav.setAppBadge(Math.min(99, count)).catch(() => {});
    } else if (typeof nav.clearAppBadge === 'function') {
      nav.clearAppBadge().catch(() => {});
    }
  } catch {
    // unsupported platform
  }
}

/** Native Web Share API with clean clipboard fallback */
export async function shareWithNativeOrClipboard(data: {
  title: string;
  text: string;
  url: string;
}): Promise<'shared' | 'copied' | 'cancelled' | 'error'> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share(data);
      return 'shared';
    } catch (err: any) {
      if (err?.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await navigator.clipboard.writeText(data.url);
    return 'copied';
  } catch {
    return 'error';
  }
}
