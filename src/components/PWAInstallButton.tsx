import React, { useState } from 'react';
import {
  ArrowLeft,
  Bell,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Monitor,
  RefreshCw,
  Share2,
  Smartphone,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { usePWAInstall, type BrowserFamily, type DevicePlatform } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { clearPendingActions, shareWithNativeOrClipboard } from '../lib/offlineQueue';
import { useApp } from '../contexts/AppContext';

type DeviceChoice = 'pick' | 'phone' | 'pc';
type PhoneOS = 'android' | 'ios';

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

function downloadAndroidTwaConfig() {
  if (typeof window === 'undefined') return;
  const origin = window.location.origin;
  const host = window.location.host;
  const twaManifest = {
    packageId: 'com.teenconn.app',
    host,
    name: 'teenConn',
    launcherName: 'teenConn',
    display: 'standalone',
    themeColor: '#090D07',
    navigationColor: '#090D07',
    navigationColorDark: '#090D07',
    backgroundColor: '#090D07',
    enableNotifications: true,
    startUrl: '/',
    iconUrl: `${origin}/pwa-512x512.png`,
    maskableIconUrl: `${origin}/pwa-maskable-512x512.png`,
    splashScreenFadeOutDuration: 300,
    signingKey: {
      path: './android.keystore',
      alias: 'teenconn',
    },
    appVersionName: '1.0.0',
    appVersionCode: 1,
    shortcuts: [
      { name: 'Create Daily Drop', shortName: 'Daily Drop', url: '/?action=create' },
      { name: 'Messages', shortName: 'Messages', url: '/?action=messages' },
      { name: 'Ask Vox', shortName: 'Ask Vox', url: '/?action=askvox' },
    ],
    generatorApp: 'pwabuilder-bubblewrap',
    webManifestUrl: `${origin}/manifest.webmanifest`,
    fallbackType: 'customtabs',
    orientation: 'portrait',
  };
  const blob = new Blob([JSON.stringify(twaManifest, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'teenConn-android-twa.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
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
  const [showDeviceModal, setShowDeviceModal] = useState(false);
  const [deviceChoice, setDeviceChoice] = useState<DeviceChoice>('pick');
  const [phoneOS, setPhoneOS] = useState<PhoneOS>(() => (platform === 'ios' ? 'ios' : 'android'));
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  const openChooser = () => {
    setDeviceChoice('pick');
    setPhoneOS(platform === 'ios' ? 'ios' : 'android');
    setShowDeviceModal(true);
  };

  const handleTriggerNativeInstall = async (target: 'phone' | 'pc') => {
    if (!isInstallable) return;
    const outcome = await install();
    if (outcome === 'accepted') {
      setShowDeviceModal(false);
      showToast(
        target === 'phone'
          ? 'teenConn installed on your phone!'
          : 'teenConn installed on your PC!',
        'success'
      );
    } else if (outcome === 'dismissed') {
      showToast('Install cancelled. You can install teenConn anytime.', 'info');
    } else if (outcome === 'error') {
      showToast('Could not start install prompt. Try your browser menu instead.', 'error');
    }
  };

  const handleCopyLink = async () => {
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(window.location.origin);
        showToast('App link copied! Open it on your device to install.', 'success');
        return;
      }
    } catch {
      // fallback toast below
    }
    showToast(`Open ${window.location.origin} in your browser to install.`, 'info');
  };

  const handleDownloadTwaConfig = () => {
    try {
      downloadAndroidTwaConfig();
      showToast('Android APK build config (teenConn-android-twa.json) downloaded!', 'success');
    } catch {
      showToast('Could not download Android build config.', 'error');
    }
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

  const modalEl = showDeviceModal ? (
    <DeviceInstallModal
      choice={deviceChoice}
      onChoiceChange={setDeviceChoice}
      phoneOS={phoneOS}
      onPhoneOSChange={setPhoneOS}
      platform={platform}
      browser={browser}
      isInstallable={isInstallable}
      isInIframe={isInIframe}
      installStatus={installStatus}
      unavailableReason={unavailableReason}
      onNativeInstall={handleTriggerNativeInstall}
      onCopyLink={handleCopyLink}
      onDownloadTwaConfig={handleDownloadTwaConfig}
      onClose={() => setShowDeviceModal(false)}
    />
  ) : null;

  // Hide icon button completely once installed
  if (variant === 'icon') {
    if (isInstalled) return null;
    return (
      <>
        <button
          type="button"
          onClick={openChooser}
          disabled={installStatus === 'installing'}
          className="md:hidden p-2 rounded-xl hover:bg-[var(--tc-surface-muted)] text-[var(--tc-accent)] disabled:opacity-60"
          title="Download / Install teenConn (Phone or PC)"
          aria-label="Download or install teenConn"
        >
          <Download className="w-5 h-5" />
        </button>
        {modalEl}
      </>
    );
  }

  // Footer button (always asks Phone or PC; hidden once installed)
  if (variant === 'footer') {
    if (isInstalled) return null;
    const label = installStatus === 'installing' ? 'Installing...' : 'Install App';
    return (
      <>
        <button
          type="button"
          onClick={openChooser}
          disabled={installStatus === 'installing'}
          title="Download teenConn for Phone (Android / iPhone) or PC"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--tc-accent-soft)] border border-[var(--tc-accent)]/50 hover:border-[var(--tc-accent)] hover:bg-[var(--tc-accent)]/20 text-[var(--tc-accent)] font-bold transition-colors disabled:opacity-60"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>{label}</span>
        </button>
        {modalEl}
      </>
    );
  }

  if (variant === 'compact') {
    if (isInstalled) return null;
    const label = installStatus === 'installing' ? 'Opening prompt...' : 'Install App';
    return (
      <>
        <button
          type="button"
          onClick={openChooser}
          disabled={installStatus === 'installing'}
          title="Download teenConn for Phone (Android / iPhone) or PC"
          className="w-full flex items-center justify-center gap-2 px-3 py-2 mb-3 rounded-xl bg-[var(--tc-accent-soft)] border border-[var(--tc-accent)]/50 hover:border-[var(--tc-accent)] hover:bg-[var(--tc-accent)]/20 text-xs font-bold text-[var(--tc-accent)] transition-colors disabled:opacity-60"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>{label}</span>
        </button>
        {modalEl}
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
                    Phone &amp; PC Ready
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
            {!isInstalled && (
              <button
                type="button"
                onClick={openChooser}
                disabled={installStatus === 'installing'}
                className="tc-btn-primary px-4 py-2 text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-60"
              >
                <Download className="w-4 h-4" />
                {installStatus === 'installing' ? 'Installing...' : 'Download / Install'}
              </button>
            )}

            <button
              type="button"
              onClick={handleShareApp}
              className="tc-btn-ghost px-3 py-2 text-xs font-bold flex items-center gap-1.5"
            >
              <Share2 className="w-3.5 h-3.5 text-[var(--tc-accent)]" /> Share
            </button>
          </div>
        </div>

        {/* Direct Phone vs PC quick tiles inside Settings card */}
        {!isInstalled && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                setPhoneOS(platform === 'ios' ? 'ios' : 'android');
                setDeviceChoice('phone');
                setShowDeviceModal(true);
              }}
              className="p-3.5 rounded-2xl border border-[var(--tc-border)] bg-[var(--tc-surface-muted)] hover:border-[var(--tc-accent)] text-left flex items-center gap-3 transition"
            >
              <div className="w-10 h-10 rounded-xl bg-[var(--tc-accent-soft)] text-[var(--tc-accent)] flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-[var(--tc-ink)]">Phone (Android / iPhone)</div>
                <div className="text-[11px] text-[var(--tc-muted)]">WebAPK install, APK build config &amp; iOS</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setDeviceChoice('pc');
                setShowDeviceModal(true);
              }}
              className="p-3.5 rounded-2xl border border-[var(--tc-border)] bg-[var(--tc-surface-muted)] hover:border-[var(--tc-accent)] text-left flex items-center gap-3 transition"
            >
              <div className="w-10 h-10 rounded-xl bg-[var(--tc-accent-soft)] text-[var(--tc-accent)] flex items-center justify-center shrink-0">
                <Monitor className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-[var(--tc-ink)]">PC (Windows / Mac / Linux)</div>
                <div className="text-[11px] text-[var(--tc-muted)]">Standalone desktop app &amp; taskbar icon</div>
              </div>
            </button>
          </div>
        )}

        {installStatus === 'installed' && (
          <div className="text-xs text-emerald-300 bg-emerald-950/50 border border-emerald-400/35 rounded-xl px-3.5 py-2.5 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>teenConn is installed! You can open it directly from your Home Screen, Dock, or Start Menu.</span>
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

      {modalEl}
    </div>
  );
};

function DeviceInstallModal({
  choice,
  onChoiceChange,
  phoneOS,
  onPhoneOSChange,
  platform,
  browser,
  isInstallable,
  isInIframe,
  installStatus,
  unavailableReason,
  onNativeInstall,
  onCopyLink,
  onDownloadTwaConfig,
  onClose,
}: {
  choice: DeviceChoice;
  onChoiceChange: (c: DeviceChoice) => void;
  phoneOS: PhoneOS;
  onPhoneOSChange: (os: PhoneOS) => void;
  platform: DevicePlatform;
  browser: BrowserFamily;
  isInstallable: boolean;
  isInIframe: boolean;
  installStatus: string;
  unavailableReason: string;
  onNativeInstall: (target: 'phone' | 'pc') => void;
  onCopyLink: () => void;
  onDownloadTwaConfig: () => void;
  onClose: () => void;
}) {
  const isPhoneDetected = platform === 'android' || platform === 'ios';
  const isPCDetected = platform === 'windows' || platform === 'macos' || platform === 'linux';
  const fullUrl = typeof window !== 'undefined' ? window.location.href : '/';

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[var(--tc-surface)] border border-[var(--tc-accent)]/45 p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {choice !== 'pick' && (
              <button
                type="button"
                onClick={() => onChoiceChange('pick')}
                className="p-1.5 rounded-lg bg-[var(--tc-surface-muted)] hover:text-[var(--tc-accent)] shrink-0"
                aria-label="Back to device selection"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <img src="/pwa-96x96.png" alt="teenConn" className="w-8 h-8 rounded-lg shrink-0" />
            <div className="min-w-0">
              <h3 className="font-display font-extrabold text-sm sm:text-base truncate">
                {choice === 'pick'
                  ? 'Are you on Phone or PC?'
                  : choice === 'phone'
                  ? 'Install on Phone'
                  : 'Install on PC'}
              </h3>
              <p className="text-[11px] text-[var(--tc-muted)] truncate">
                {choice === 'pick'
                  ? 'Choose your device to get the right teenConn app.'
                  : `${platformLabel(platform)} · ${browserLabel(browser)}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--tc-surface-muted)] shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step 1: Phone or PC Selector */}
        {choice === 'pick' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onChoiceChange('phone')}
              className="group relative p-4 rounded-2xl border border-[var(--tc-border)] bg-[var(--tc-surface-muted)] hover:border-[var(--tc-accent)] hover:bg-[var(--tc-accent-soft)]/50 text-left space-y-2.5 transition"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="w-11 h-11 rounded-xl bg-[var(--tc-accent-soft)] text-[var(--tc-accent)] flex items-center justify-center">
                  <Smartphone className="w-6 h-6" />
                </div>
                {isPhoneDetected && (
                  <span className="text-[10px] font-extrabold text-[var(--tc-accent)] uppercase tracking-wider">
                    Detected
                  </span>
                )}
              </div>
              <div>
                <div className="font-display font-extrabold text-sm text-[var(--tc-ink)]">Phone</div>
                <p className="text-[11px] text-[var(--tc-muted)] leading-snug mt-0.5">
                  Android App / APK setup or iPhone Home Screen
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onChoiceChange('pc')}
              className="group relative p-4 rounded-2xl border border-[var(--tc-border)] bg-[var(--tc-surface-muted)] hover:border-[var(--tc-accent)] hover:bg-[var(--tc-accent-soft)]/50 text-left space-y-2.5 transition"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="w-11 h-11 rounded-xl bg-[var(--tc-accent-soft)] text-[var(--tc-accent)] flex items-center justify-center">
                  <Monitor className="w-6 h-6" />
                </div>
                {isPCDetected && (
                  <span className="text-[10px] font-extrabold text-[var(--tc-accent)] uppercase tracking-wider">
                    Detected
                  </span>
                )}
              </div>
              <div>
                <div className="font-display font-extrabold text-sm text-[var(--tc-ink)]">PC</div>
                <p className="text-[11px] text-[var(--tc-muted)] leading-snug mt-0.5">
                  Windows, macOS, or Linux standalone desktop app
                </p>
              </div>
            </button>
          </div>
        )}

        {/* Step 2A: Phone (Android WebAPK + APK Build Config / iPhone Safari) */}
        {choice === 'phone' && (
          <div className="space-y-3">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)]">
              <button
                type="button"
                onClick={() => onPhoneOSChange('android')}
                className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition ${
                  phoneOS === 'android'
                    ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                    : 'text-[var(--tc-muted)] hover:text-[var(--tc-ink)]'
                }`}
              >
                Android (App / APK)
              </button>
              <button
                type="button"
                onClick={() => onPhoneOSChange('ios')}
                className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition ${
                  phoneOS === 'ios'
                    ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                    : 'text-[var(--tc-muted)] hover:text-[var(--tc-ink)]'
                }`}
              >
                iPhone / iPad
              </button>
            </div>

            {phoneOS === 'android' ? (
              <div className="space-y-3">
                {/* Instant Android App Install (WebAPK) */}
                <div className="p-4 rounded-2xl bg-[var(--tc-surface-muted)] border border-[var(--tc-accent)]/35 space-y-2.5">
                  <div className="text-xs font-extrabold text-[var(--tc-ink)]">
                    Android App (Instant Install)
                  </div>
                  <p className="text-[11px] text-[var(--tc-muted)] leading-relaxed">
                    On Android Chrome, Edge, or Samsung Internet, teenConn installs straight to your app drawer and home screen as a native-style app with full-screen mode and zero Play Store wait.
                  </p>
                  {isInstallable && platform === 'android' ? (
                    <button
                      type="button"
                      onClick={() => onNativeInstall('phone')}
                      disabled={installStatus === 'installing'}
                      className="tc-btn-primary w-full py-2.5 text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-60"
                    >
                      <Download className="w-4 h-4" />
                      {installStatus === 'installing' ? 'Installing...' : 'Install on Android'}
                    </button>
                  ) : isInIframe ? (
                    <a
                      href={fullUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={onClose}
                      className="tc-btn-primary w-full py-2.5 text-xs font-extrabold flex items-center justify-center gap-1.5"
                    >
                      <ExternalLink className="w-4 h-4" /> Open in Browser Tab to Install
                    </a>
                  ) : (
                    <ol className="list-decimal list-inside space-y-1 text-[11px] text-[var(--tc-ink)]">
                      {getManualSteps('android', browser).map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ol>
                  )}
                  <button
                    type="button"
                    onClick={onCopyLink}
                    className="tc-btn-ghost w-full py-2 text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <Copy className="w-3.5 h-3.5 text-[var(--tc-accent)]" /> Copy Link to Open on Phone
                  </button>
                </div>

                {/* Standalone Signed Android APK Build Package */}
                <div className="p-4 rounded-2xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] space-y-2.5">
                  <div className="text-xs font-extrabold text-[var(--tc-ink)] flex items-center gap-1.5">
                    <FileCode2 className="w-4 h-4 text-[var(--tc-accent)]" /> Need a Standalone .APK File?
                  </div>
                  <p className="text-[11px] text-[var(--tc-muted)] leading-relaxed">
                    A pre-signed <span className="font-mono text-[var(--tc-ink)]">.apk</span> binary isn&apos;t hosted on this web server yet. Download the ready-made Android TWA build config below and package it into a signed <span className="font-mono text-[var(--tc-ink)]">.apk</span> using PWABuilder or Bubblewrap.
                  </p>
                  <button
                    type="button"
                    onClick={onDownloadTwaConfig}
                    className="w-full py-2 rounded-xl border border-[var(--tc-accent)]/45 hover:border-[var(--tc-accent)] bg-[var(--tc-surface)] text-[var(--tc-accent)] text-xs font-bold flex items-center justify-center gap-1.5 transition"
                  >
                    <Download className="w-3.5 h-3.5" /> Download Android APK Config (.json)
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] space-y-3">
                <div className="text-xs font-extrabold text-[var(--tc-ink)]">
                  Install on iPhone or iPad (Safari)
                </div>
                <ol className="list-decimal list-inside space-y-1.5 text-xs text-[var(--tc-ink)] leading-relaxed">
                  {getManualSteps('ios', 'safari').map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
                <button
                  type="button"
                  onClick={onCopyLink}
                  className="tc-btn-ghost w-full py-2 text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5 text-[var(--tc-accent)]" /> Copy Link for iPhone
                </button>
              </div>
            )}
          </div>
        )}

        {/* Step 2B: PC (Windows / macOS / Linux) */}
        {choice === 'pc' && (
          <div className="p-4 rounded-2xl bg-[var(--tc-surface-muted)] border border-[var(--tc-accent)]/35 space-y-3">
            <div className="text-xs font-extrabold text-[var(--tc-ink)]">
              Desktop App (Windows / Mac / Linux)
            </div>
            <p className="text-[11px] text-[var(--tc-muted)] leading-relaxed">
              Install teenConn as a standalone desktop window with no browser address bar, plus a Start Menu, Taskbar, or Applications icon.
            </p>
            {isInstallable ? (
              <button
                type="button"
                onClick={() => onNativeInstall('pc')}
                disabled={installStatus === 'installing'}
                className="tc-btn-primary w-full py-2.5 text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                <Download className="w-4 h-4" />
                {installStatus === 'installing' ? 'Installing...' : 'Install on PC'}
              </button>
            ) : isInIframe ? (
              <a
                href={fullUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onClose}
                className="tc-btn-primary w-full py-2.5 text-xs font-extrabold flex items-center justify-center gap-1.5"
              >
                <ExternalLink className="w-4 h-4" /> Open Tab to Install on PC
              </a>
            ) : (
              <div className="space-y-2">
                {unavailableReason && (
                  <p className="text-[11px] text-amber-300 leading-relaxed">{unavailableReason}</p>
                )}
                <ol className="list-decimal list-inside space-y-1 text-[11px] text-[var(--tc-ink)]">
                  {getManualSteps(isPCDetected ? platform : 'windows', browser).map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>
            )}
            <button
              type="button"
              onClick={onCopyLink}
              className="tc-btn-ghost w-full py-2 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Copy className="w-3.5 h-3.5 text-[var(--tc-accent)]" /> Copy Link for PC
            </button>
          </div>
        )}

        <button type="button" onClick={onClose} className="tc-btn-ghost w-full py-2 text-xs font-bold">
          Close
        </button>
      </div>
    </div>
  );
}
