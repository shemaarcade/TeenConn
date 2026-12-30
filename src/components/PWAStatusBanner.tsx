import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, WifiOff, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

const DISMISSED_VERSION_KEY = 'tc_sw_dismissed_ver_v2';
const LAST_APPLIED_VERSION_KEY = 'tc_sw_applied_ver_v2';

interface AppVersionInfo {
  version: string;
  buildId: string;
  updatedAt: string;
  releaseNotes?: string;
  pwaConfig?: {
    autoCheckIntervalMinutes?: number;
    autoUpdatePrompt?: boolean;
  };
}

async function fetchSwSignature(): Promise<string> {
  try {
    const res = await fetch('/sw.js', { cache: 'no-store' });
    if (!res.ok) return '';
    const text = await res.text();
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16);
  } catch {
    return '';
  }
}

async function fetchServerVersion(): Promise<AppVersionInfo | null> {
  try {
    const res = await fetch('/api/app/version', { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as AppVersionInfo;
  } catch {
    return null;
  }
}

export const PWAStatusBanner: React.FC = () => {
  const { isOnline, pendingCount, isSyncing, lastSyncedCount, runSync } = useOnlineStatus();
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [verifiedNewVersion, setVerifiedNewVersion] = useState<string | null>(null);
  const [releaseLabel, setReleaseLabel] = useState<string>('');
  const [releaseNotes, setReleaseNotes] = useState<string>('');
  const [swRegistration, setSwRegistration] = useState<ServiceWorkerRegistration | null>(null);

  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, r) {
      if (r) setSwRegistration(r);
    },
  });

  const checkForUpdates = useCallback(async () => {
    if (!import.meta.env.PROD || !navigator.onLine) return;
    if (swRegistration) {
      swRegistration.update().catch(() => {});
    }
    const info = await fetchServerVersion();
    if (!info) return;
    if (info.pwaConfig?.autoUpdatePrompt === false) return;
    const swSig = await fetchSwSignature();
    const compositeId = `${info.version}:${info.buildId}:${swSig}`;
    try {
      const applied = localStorage.getItem(LAST_APPLIED_VERSION_KEY);
      const dismissed = localStorage.getItem(DISMISSED_VERSION_KEY);
      if (!applied) {
        localStorage.setItem(LAST_APPLIED_VERSION_KEY, compositeId);
        return;
      }
      if (compositeId !== applied && compositeId !== dismissed) {
        // Only surface banner when service worker has a newer script or version string actually changed
        const [appliedVer] = applied.split(':');
        if (needRefresh || info.version !== appliedVer) {
          setVerifiedNewVersion(compositeId);
          setReleaseLabel(info.version);
          setReleaseNotes(info.releaseNotes || '');
          setUpdateDismissed(false);
        }
      }
    } catch {
      // ignore storage errors
    }
  }, [needRefresh, swRegistration]);

  // Check on mount, on focus, when reconnecting online, and periodically
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    checkForUpdates();
    const onFocus = () => checkForUpdates();
    const onOnline = () => checkForUpdates();
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    const interval = setInterval(checkForUpdates, 15 * 60 * 1000);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
      clearInterval(interval);
    };
  }, [checkForUpdates]);

  const handleApplyUpdate = () => {
    try {
      if (verifiedNewVersion) {
        localStorage.setItem(LAST_APPLIED_VERSION_KEY, verifiedNewVersion);
        localStorage.removeItem(DISMISSED_VERSION_KEY);
      }
    } catch {
      // ignore
    }
    if (needRefresh) {
      updateServiceWorker(true);
    } else {
      window.location.reload();
    }
  };

  const handleDismissUpdate = () => {
    try {
      if (verifiedNewVersion) {
        localStorage.setItem(DISMISSED_VERSION_KEY, verifiedNewVersion);
      }
    } catch {
      // ignore
    }
    setUpdateDismissed(true);
  };

  const showUpdateBanner = Boolean(import.meta.env.PROD && verifiedNewVersion && !updateDismissed);

  return (
    <div className="fixed bottom-20 md:bottom-5 left-3 right-3 md:left-auto md:right-5 z-[90] flex flex-col items-stretch md:items-end gap-2 pointer-events-none">
      {showUpdateBanner && (
        <div className="pointer-events-auto flex items-start gap-3 rounded-2xl bg-[var(--tc-surface)] border border-[var(--tc-accent)]/60 px-4 py-3 shadow-2xl max-w-sm">
          <div className="w-8 h-8 rounded-xl bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] flex items-center justify-center shrink-0 mt-0.5">
            <RefreshCw className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-extrabold text-[var(--tc-ink)]">
              Update ready{releaseLabel ? ` (v${releaseLabel})` : ''}
            </div>
            <div className="text-[11px] text-[var(--tc-muted)] line-clamp-2">
              {releaseNotes || 'A newer version of teenConn is available. Your account stays signed in.'}
            </div>
          </div>
          <button
            type="button"
            onClick={handleApplyUpdate}
            className="px-3 py-1.5 rounded-xl bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] text-[11px] font-extrabold shrink-0 hover:brightness-95 transition"
          >
            Update
          </button>
          <button
            type="button"
            onClick={handleDismissUpdate}
            className="p-1 rounded-lg text-[var(--tc-muted)] hover:text-[var(--tc-ink)]"
            aria-label="Dismiss update notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {isOnline && isSyncing && (
        <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-[var(--tc-surface)] border border-[var(--tc-accent)]/50 px-3.5 py-1.5 text-[11px] font-bold text-[var(--tc-accent)] shadow-lg">
          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          <span>Syncing {pendingCount} offline {pendingCount === 1 ? 'action' : 'actions'}...</span>
        </div>
      )}

      {isOnline && !isSyncing && lastSyncedCount > 0 && (
        <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-emerald-950/95 border border-emerald-400/50 px-3.5 py-1.5 text-[11px] font-bold text-emerald-300 shadow-lg">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>Synced {lastSyncedCount} pending {lastSyncedCount === 1 ? 'action' : 'actions'}</span>
        </div>
      )}

      {isOnline && !isSyncing && pendingCount > 0 && (
        <button
          type="button"
          onClick={runSync}
          className="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-[var(--tc-surface)] border border-[var(--tc-accent)]/40 px-3.5 py-1.5 text-[11px] font-bold text-[var(--tc-ink)] shadow-lg hover:border-[var(--tc-accent)]"
        >
          <RefreshCw className="w-3.5 h-3.5 text-[var(--tc-accent)]" />
          <span>{pendingCount} pending — Tap to sync</span>
        </button>
      )}

      {!isOnline && (
        <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-amber-950/95 border border-amber-400/55 px-3.5 py-1.5 text-[11px] font-bold text-amber-200 shadow-xl">
          <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>
            Offline Mode{pendingCount > 0 ? ` · ${pendingCount} queued` : ' · Cached UI active'}
          </span>
        </div>
      )}
    </div>
  );
};
