import React, { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, WifiOff, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

const DISMISSED_VERSION_KEY = 'tc_sw_dismissed_ver_v1';
const LAST_APPLIED_VERSION_KEY = 'tc_sw_applied_ver_v1';

async function fetchSwSignature(): Promise<string> {
  try {
    const res = await fetch('/sw.js', { cache: 'no-store' });
    if (!res.ok) return '';
    const text = await res.text();
    // Lightweight deterministic FNV-1a hash of the sw.js content (captures real precache/build changes)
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

export const PWAStatusBanner: React.FC = () => {
  const { isOnline, pendingCount, isSyncing, lastSyncedCount, runSync } = useOnlineStatus();
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [verifiedNewVersion, setVerifiedNewVersion] = useState<string | null>(null);

  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, r) {
      // Only poll for real updates in production builds
      if (r && import.meta.env.PROD) {
        setInterval(() => {
          r.update().catch(() => {});
        }, 30 * 60 * 1000);
      }
    },
  });

  // Only surface the update banner when running in production AND the SW script actually changed
  useEffect(() => {
    if (!import.meta.env.PROD || !needRefresh) {
      setVerifiedNewVersion(null);
      return;
    }
    if (!navigator.serviceWorker?.controller) {
      // First-time install — not an update
      setVerifiedNewVersion(null);
      return;
    }
    let cancelled = false;
    fetchSwSignature().then((sig) => {
      if (cancelled || !sig) return;
      try {
        const applied = localStorage.getItem(LAST_APPLIED_VERSION_KEY);
        const dismissed = localStorage.getItem(DISMISSED_VERSION_KEY);
        if (!applied) {
          // Record baseline version on first check so we don't falsely prompt when nothing changed
          localStorage.setItem(LAST_APPLIED_VERSION_KEY, sig);
          setVerifiedNewVersion(null);
          return;
        }
        if (sig !== applied && sig !== dismissed) {
          setVerifiedNewVersion(sig);
          setUpdateDismissed(false);
        } else {
          setVerifiedNewVersion(null);
        }
      } catch {
        setVerifiedNewVersion(null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [needRefresh]);

  const handleApplyUpdate = () => {
    try {
      if (verifiedNewVersion) {
        localStorage.setItem(LAST_APPLIED_VERSION_KEY, verifiedNewVersion);
        localStorage.removeItem(DISMISSED_VERSION_KEY);
      }
    } catch {
      // ignore
    }
    updateServiceWorker(true);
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
      {/* Update Available Prompt (ONLY shown when a genuinely newer production build is detected) */}
      {showUpdateBanner && (
        <div className="pointer-events-auto flex items-center gap-3 rounded-2xl bg-[var(--tc-surface)] border border-[var(--tc-accent)]/60 px-4 py-3 shadow-2xl max-w-sm">
          <div className="w-8 h-8 rounded-xl bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] flex items-center justify-center shrink-0">
            <RefreshCw className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-extrabold text-[var(--tc-ink)]">Update available</div>
            <div className="text-[11px] text-[var(--tc-muted)]">
              A newer version of teenConn is ready.
            </div>
          </div>
          <button
            type="button"
            onClick={handleApplyUpdate}
            className="px-3 py-1.5 rounded-xl bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] text-[11px] font-extrabold shrink-0 hover:brightness-95 transition"
          >
            Update Now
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

      {/* Syncing Pending Actions */}
      {isOnline && isSyncing && (
        <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-[var(--tc-surface)] border border-[var(--tc-accent)]/50 px-3.5 py-1.5 text-[11px] font-bold text-[var(--tc-accent)] shadow-lg">
          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          <span>Syncing {pendingCount} offline {pendingCount === 1 ? 'action' : 'actions'}...</span>
        </div>
      )}

      {/* Sync Completed Confirmation */}
      {isOnline && !isSyncing && lastSyncedCount > 0 && (
        <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-emerald-950/95 border border-emerald-400/50 px-3.5 py-1.5 text-[11px] font-bold text-emerald-300 shadow-lg">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>Synced {lastSyncedCount} pending {lastSyncedCount === 1 ? 'action' : 'actions'}</span>
        </div>
      )}

      {/* Queued Items Waiting While Online */}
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

      {/* Offline Connection Indicator */}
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
