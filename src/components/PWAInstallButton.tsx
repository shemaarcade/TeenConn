import React, { useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  Share2,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { usePWAInstall, type BrowserFamily, type DevicePlatform } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { clearPendingActions, shareWithNativeOrClipboard } from '../lib/offlineQueue';
import { useApp } from '../contexts/AppContext';

function platformLabel(p: DevicePlatform): string {
  switch (p) {
    case 'windows':
      return 'Windows';
    case 'android':
      return 'Android';
    case 'ios':
      return 'iPhone / iPad';
    case 'macos':
      return 'macOS';
    case 'linux':
      return 'Linux';
    default:
      return 'Your device';
  }
}

function browserLabel(b: BrowserFamily): string {
  switch (b) {
    case 'edge':
      return 'Microsoft Edge';
    case 'chrome':
      return 'Google Chrome';
    case 'safari':
      return 'Safari';
    case 'firefox':
      return 'Firefox';
    case 'samsung':
      return 'Samsung Internet';
    default:
      return 'Browser';
  }
}

function getManualSteps(platform: DevicePlatform, browser: BrowserFamily): string[] {
  if (platform === 'ios') {
    return [
      'Tap the Share icon (square with ↑) in Safari.',
      'Tap "Add to Home Screen".',
      'Tap "Add" to finish.',
    ];
  }
  if (platform === 'android') {
    if (browser === 'samsung') {
      return ['Tap Menu (≡) → "Add page to" → "Home screen".'];
    }
    return ['Tap the browser menu (⋮) → "Install app" or "Add to Home screen".'];
  }
  if (platform === 'macos' && browser === 'safari') {
    return ['In Safari, click File → "Add to Dock…".', 'Click "Add".'];
  }
  return [
    'Open teenConn in Google Chrome or Microsoft Edge.',
    'Click the Install icon on the right side of the address bar, then confirm Install.',
  ];
}

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'card' | 'icon' | 'footer' }> = ({
  variant = 'compact',
}) => {
  const { showToast, rewardShareApp } = useApp();
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isInIframe,
    platform,
    browser,
    installStatus,
    unavailableReason,
    install,
  } = usePWAInstall();
  const { isOnline, pendingCount, isSyncing, runSync } = useOnlineStatus();
  const [showFallbackSheet, setShowFallbackSheet] = useState(false);
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  const handleDirectInstall = async () => {
    // 1. Supported Chromium/Edge/Android/Windows/macOS/Linux: trigger native prompt IMMEDIATELY (zero popup!)
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'accepted') {
        showToast('teenConn installed! Launch it anytime from your device.', 'success');
      } else if (outcome === 'dismissed') {
        showToast('Install cancelled. You can install teenConn anytime from Settings.', 'info');
      } else if (outcome === 'error') {
        showToast('Could not start install prompt. Try the browser install icon in the address bar.', 'error');
      }
      return;
    }

    // 2. iOS Safari: Apple requires manual Share -> Add to Home Screen
    if (isIOS) {
      setShowFallbackSheet(true);
      return;
    }

    // 3. Prompt unavailable (already installed, preview iframe, Firefox, etc.)
    if (isInIframe) {
      showToast('Open teenConn in its own browser tab to install directly.', 'info');
      setShowFallbackSheet(true);
      return;
    }
    showToast(unavailableReason || 'Direct install is not available in this browser right now.', 'info');
    setShowFallbackSheet(true);
  };

  const handleRequestNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      showToast('Notifications are not supported in this browser.', 'info');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setNotifPerm(perm);
      if (perm === 'granted') {
        showToast('Notifications enabled for teenConn!', 'success');
      } else if (perm === 'denied') {
        showToast('Notifications were blocked in browser settings.', 'info');
      }
    } catch {
      showToast('Could not request notification permission.', 'error');
    }
  };

  const handleShareApp = async () => {
    const result = await shareWithNativeOrClipboard({
      title: 'teenConn',
      text: 'Join me on teenConn — installable social app with Daily Drops, Reels, Face-Off, Games, and chat!',
      url: window.location.origin,
    });
    if (result === 'copied') showToast('teenConn app link copied!', 'success');
    else if (result === 'error') showToast('Could not share link on this device.', 'error');
    if (result !== 'error') {
      await rewardShareApp();
    }
  };

  // Hide compact/icon button completely once installed
  if (variant === 'icon') {
    if (isInstalled) return null;
    if (!isInstallable && !isIOS) return null;
    return (
      <>
        <button
          type="button"
          onClick={handleDirectInstall}
          disabled={installStatus === 'installing'}
          className="md:hidden p-2 rounded-xl hover:bg-[var(--tc-surface-muted)] text-[var(--tc-accent)] disabled:opacity-60"
          title={isIOS ? 'Add teenConn to Home Screen' : 'Install teenConn App'}
          aria-label={isIOS ? 'Add teenConn to Home Screen' : 'Install teenConn App'}
        >
          <Download className="w-5 h-5" />
        </button>
        {showFallbackSheet && (
          <MinimalFallbackSheet
            isIOS={isIOS}
            isInIframe={isInIframe}
            reason={unavailableReason}
            steps={getManualSteps(platform, browser)}
            onClose={() => setShowFallbackSheet(false)}
          />
        )}
      </>
    );
  }

  if (variant === 'footer') {
    if (isInstalled) return null;
    const isDirectIframeHandoff = isInIframe && !isInstallable && !isIOS;
    const label =
      installStatus === 'installing'
        ? 'Installing...'
        : isInstallable
        ? 'Install App'
        : isIOS
        ? 'Add to Home Screen'
        : isDirectIframeHandoff
        ? 'Install App'
        : 'Install App';

    if (isDirectIframeHandoff) {
      return (
        <a
          href={typeof window !== 'undefined' ? window.location.href : '/'}
          target="_blank"
          rel="noopener noreferrer"
          title="Open teenConn in a full browser tab to install directly to your device"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--tc-accent-soft)] border border-[var(--tc-accent)]/50 hover:border-[var(--tc-accent)] hover:bg-[var(--tc-accent)]/20 text-[var(--tc-accent)] font-bold transition-colors"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>{label}</span>
        </a>
      );
    }

    return (
      <>
        <button
          type="button"
          onClick={handleDirectInstall}
          disabled={installStatus === 'installing'}
          title={
            isInstallable
              ? 'Install teenConn directly to your device'
              : isIOS
              ? 'Add teenConn to your Home Screen'
              : 'Install teenConn on your device'
          }
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--tc-accent-soft)] border border-[var(--tc-accent)]/50 hover:border-[var(--tc-accent)] hover:bg-[var(--tc-accent)]/20 text-[var(--tc-accent)] font-bold transition-colors disabled:opacity-60"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>{label}</span>
        </button>
        {showFallbackSheet && (
          <MinimalFallbackSheet
            isIOS={isIOS}
            isInIframe={isInIframe}
            reason={unavailableReason}
            steps={getManualSteps(platform, browser)}
            onClose={() => setShowFallbackSheet(false)}
          />
        )}
      </>
    );
  }

  if (variant === 'compact') {
    if (isInstalled || (!isInstallable && !isIOS)) return null;
    const label =
      installStatus === 'installing'
        ? 'Opening prompt...'
        : isInstallable
        ? 'Install App'
        : 'Add to Home Screen';

    return (
      <>
        <button
          type="button"
          onClick={handleDirectInstall}
          disabled={installStatus === 'installing'}
          title={
            isInstallable
              ? 'Download and install teenConn directly to your device'
              : isIOS
              ? 'Add teenConn to your Home Screen'
              : 'Install teenConn on your device'
          }
          className="w-full flex items-center justify-center gap-2 px-3 py-2 mb-3 rounded-xl bg-[var(--tc-accent-soft)] border border-[var(--tc-accent)]/50 hover:border-[var(--tc-accent)] hover:bg-[var(--tc-accent)]/20 text-xs font-bold text-[var(--tc-accent)] transition-colors disabled:opacity-60"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>{label}</span>
        </button>
        {showFallbackSheet && (
          <MinimalFallbackSheet
            isIOS={isIOS}
            isInIframe={isInIframe}
            reason={unavailableReason}
            steps={getManualSteps(platform, browser)}
            onClose={() => setShowFallbackSheet(false)}
          />
        )}
      </>
    );
  }

  // Full Settings -> Install App Hub
  return (
    <div className="space-y-4">
      <div className="tc-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <img
              src="/pwa-96x96.png"
              alt="teenConn App Icon"
              className="w-12 h-12 rounded-2xl border border-[var(--tc-border)] shrink-0"
            />
            <div>
              <h2 className="font-display font-extrabold text-base flex items-center gap-2 flex-wrap">
                <span>teenConn App</span>
                {isInstalled ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-[10px] font-bold">
                    <CheckCircle2 className="w-3 h-3" /> Installed
                  </span>
                ) : isInstallable ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--tc-accent-soft)] border border-[var(--tc-accent)]/40 text-[var(--tc-accent)] text-[10px] font-bold">
                    Ready for Direct Install
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] text-[var(--tc-muted)] text-[10px] font-bold">
                    Browser Mode
                  </span>
                )}
              </h2>
              <p className="text-xs text-[var(--tc-muted)] mt-0.5">
                {platformLabel(platform)} · {browserLabel(browser)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {isInstalled ? null : isInstallable ? (
              <button
                type="button"
                onClick={handleDirectInstall}
                disabled={installStatus === 'installing'}
                className="tc-btn-primary px-4 py-2 text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-60"
              >
                <Download className="w-4 h-4" />
                {installStatus === 'installing' ? 'Installing...' : 'Install App'}
              </button>
            ) : isIOS ? (
              <button
                type="button"
                onClick={() => setShowFallbackSheet(true)}
                className="tc-btn-primary px-4 py-2 text-xs font-extrabold flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                Add to Home Screen
              </button>
            ) : isInIframe ? (
              <a
                href={window.location.href}
                target="_blank"
                rel="noopener noreferrer"
                className="tc-btn-primary px-4 py-2 text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <ExternalLink className="w-4 h-4" />
                Open Tab to Install
              </a>
            ) : null}

            <button
              type="button"
              onClick={handleShareApp}
              className="tc-btn-ghost px-3 py-2 text-xs font-bold flex items-center gap-1.5"
            >
              <Share2 className="w-3.5 h-3.5 text-[var(--tc-accent)]" /> Share
            </button>
          </div>
        </div>

        {/* Success / Dismissed / Unavailable status inline — no unnecessary modal before direct install */}
        {installStatus === 'installed' && (
          <div className="text-xs text-emerald-300 bg-emerald-950/50 border border-emerald-400/35 rounded-xl px-3.5 py-2.5 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>teenConn is installed! You can open it directly from your Home Screen, Dock, or Start Menu.</span>
          </div>
        )}

        {isInstallable && !isInstalled && (platform === 'windows' || platform === 'macos' || platform === 'linux') && (
          <p className="text-[11px] text-[var(--tc-muted)]">
            Clicking <strong>Install App</strong> opens your browser&apos;s native desktop installer to create a standalone window (no address bar) plus a Start Menu / Applications icon.
          </p>
        )}

        {!isInstalled && !isInstallable && unavailableReason && (
          <div className="rounded-xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] p-3.5 space-y-2 text-xs">
            <p className="text-[var(--tc-ink)] font-semibold">{unavailableReason}</p>
            <ol className="list-decimal list-inside space-y-1 text-[11px] text-[var(--tc-muted)]">
              {getManualSteps(platform, browser).map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          </div>
        )}

        {!isInstalled && isIOS && (
          <div className="rounded-xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] p-3.5 space-y-1.5 text-xs">
            <div className="font-bold text-[var(--tc-accent)]">Add to Home Screen (iPhone / iPad)</div>
            <ol className="list-decimal list-inside space-y-1 text-[11px] text-[var(--tc-muted)]">
              {getManualSteps('ios', 'safari').map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          </div>
        )}
      </div>

      {/* Offline Status & Sync Queue */}
      <div className="tc-card p-5 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            {isOnline ? (
              <Wifi className="w-4 h-4 text-[var(--tc-accent)]" />
            ) : (
              <WifiOff className="w-4 h-4 text-amber-400" />
            )}
            <h3 className="font-display font-bold text-sm">
              Connection: {isOnline ? 'Online' : 'Offline Mode'}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={runSync}
              disabled={!isOnline || isSyncing || pendingCount === 0}
              className="tc-btn-ghost px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              Sync ({pendingCount})
            </button>
            {pendingCount > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await clearPendingActions();
                  showToast('Cleared pending offline queue.', 'info');
                }}
                className="tc-btn-ghost p-1.5 text-red-400 hover:bg-red-500/10"
                title="Clear queued actions"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] p-3 space-y-1">
            <div className="font-bold text-[var(--tc-accent)]">Works Offline</div>
            <ul className="space-y-0.5 text-[var(--tc-muted)] text-[11px]">
              <li>• Cached app shell, styles &amp; UI screens</li>
              <li>• Previously viewed local images &amp; fonts</li>
              <li>• Text drafts queued safely in IndexedDB</li>
              <li>• Automatic sync when back online</li>
            </ul>
          </div>
          <div className="rounded-xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] p-3 space-y-1">
            <div className="font-bold text-amber-300">Requires Internet</div>
            <ul className="space-y-0.5 text-[var(--tc-muted)] text-[11px]">
              <li>• Sign-in, sign-up &amp; security checks</li>
              <li>• Live DMs, voice/video calls &amp; Live Rooms</li>
              <li>• Photo/video uploads &amp; music previews</li>
              <li>• Ask Vox live web search &amp; images</li>
            </ul>
          </div>
        </div>
      </div>

      {/* Optional Push Notification Permission */}
      <div className="tc-card p-5 flex items-center justify-between gap-4 flex-wrap">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Bell className="w-4 h-4 text-[var(--tc-accent)]" />
            <span>Device Notifications</span>
          </div>
          <p className="text-xs text-[var(--tc-muted)]">
            {notifPerm === 'granted'
              ? 'Enabled on this device.'
              : notifPerm === 'denied'
              ? 'Blocked by browser settings.'
              : notifPerm === 'unsupported'
              ? 'Not supported in this browser.'
              : 'Optional — only requested when you tap Enable.'}
          </p>
        </div>
        {notifPerm === 'default' && (
          <button
            type="button"
            onClick={handleRequestNotifications}
            className="tc-btn-ghost px-4 py-2 text-xs font-bold border border-[var(--tc-accent)]/40 text-[var(--tc-accent)]"
          >
            Enable Notifications
          </button>
        )}
        {notifPerm === 'granted' && (
          <span className="px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-xs font-bold">
            Active
          </span>
        )}
      </div>

      {showFallbackSheet && (
        <MinimalFallbackSheet
          isIOS={isIOS}
          isInIframe={isInIframe}
          reason={unavailableReason}
          steps={getManualSteps(platform, browser)}
          onClose={() => setShowFallbackSheet(false)}
        />
      )}
    </div>
  );
};

function MinimalFallbackSheet({
  isIOS,
  isInIframe,
  reason,
  steps,
  onClose,
}: {
  isIOS: boolean;
  isInIframe: boolean;
  reason: string;
  steps: string[];
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xs rounded-2xl bg-[var(--tc-surface)] border border-[var(--tc-accent)]/40 p-4 space-y-3 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <img src="/pwa-96x96.png" alt="teenConn" className="w-8 h-8 rounded-lg" />
            <h3 className="font-display font-extrabold text-sm">
              {isIOS ? 'Add to Home Screen' : isInIframe ? 'Open in Browser Tab' : 'Install Unavailable'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-[var(--tc-surface-muted)]"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!isIOS && reason && (
          <p className="text-[11px] text-[var(--tc-muted)] leading-relaxed">{reason}</p>
        )}

        {isInIframe && !isIOS ? (
          <a
            href={window.location.href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onClose}
            className="tc-btn-primary w-full py-2 text-xs font-extrabold flex items-center justify-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" /> Open Tab to Install
          </a>
        ) : (
          <ol className="list-decimal list-inside space-y-1.5 text-xs text-[var(--tc-ink)] leading-relaxed">
            {steps.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        )}

        <button type="button" onClick={onClose} className="tc-btn-ghost w-full py-1.5 text-xs font-bold">
          Close
        </button>
      </div>
    </div>
  );
}
