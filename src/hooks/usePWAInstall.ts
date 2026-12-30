import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __tcDeferredInstallPrompt?: BeforeInstallPromptEvent | null;
    __tcAppInstalled?: boolean;
  }
}

export type DevicePlatform = 'windows' | 'android' | 'ios' | 'macos' | 'linux' | 'other';
export type BrowserFamily = 'edge' | 'chrome' | 'safari' | 'firefox' | 'samsung' | 'other';

function detectPlatform(): DevicePlatform {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent.toLowerCase();
  const platform = (navigator.platform || '').toLowerCase();
  if (/iphone|ipad|ipod/.test(ua) || (platform === 'macintel' && navigator.maxTouchPoints > 1)) return 'ios';
  if (/android/.test(ua)) return 'android';
  if (/win/.test(platform) || /windows/.test(ua)) return 'windows';
  if (/mac/.test(platform) || /macintosh|mac os x/.test(ua)) return 'macos';
  if (/linux/.test(platform) || /linux/.test(ua)) return 'linux';
  return 'other';
}

function detectBrowser(): BrowserFamily {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent.toLowerCase();
  if (/edg\//.test(ua) || /edga\//.test(ua) || /edgios\//.test(ua)) return 'edge';
  if (/samsungbrowser/.test(ua)) return 'samsung';
  if (/firefox|fxios/.test(ua)) return 'firefox';
  if (/chrome|crios/.test(ua)) return 'chrome';
  if (/safari/.test(ua)) return 'safari';
  return 'other';
}

const PWA_INSTALLED_KEY = 'tc_pwa_installed';

function detectDisplayModeStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const mq = window.matchMedia?.('(display-mode: standalone)').matches;
  const wco = window.matchMedia?.('(display-mode: window-controls-overlay)').matches;
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return Boolean(mq || wco || iosStandalone || window.__tcAppInstalled);
}

function detectStandalone(): boolean {
  return detectDisplayModeStandalone();
}

function detectInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() =>
    typeof window !== 'undefined' ? window.__tcDeferredInstallPrompt || null : null
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectStandalone());
  const [installStatus, setInstallStatus] = useState<'idle' | 'installing' | 'installed' | 'dismissed' | 'error'>('idle');
  const [platform, setPlatform] = useState<DevicePlatform>(() => detectPlatform());
  const [browser, setBrowser] = useState<BrowserFamily>(() => detectBrowser());
  const [isInIframe, setIsInIframe] = useState<boolean>(() => detectInIframe());
  const [isSecure, setIsSecure] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.isSecureContext : true
  );

  useEffect(() => {
    setPlatform(detectPlatform());
    setBrowser(detectBrowser());
    setIsInIframe(detectInIframe());
    setIsSecure(window.isSecureContext);
    const alreadyStandalone = detectDisplayModeStandalone();
    setIsInstalled(alreadyStandalone);
    if (alreadyStandalone) {
      try {
        localStorage.setItem(PWA_INSTALLED_KEY, '1');
      } catch {
        // ignore
      }
    }
    if (window.__tcDeferredInstallPrompt) {
      setDeferredPrompt(window.__tcDeferredInstallPrompt);
    }

    const syncPrompt = () => {
      setDeferredPrompt(window.__tcDeferredInstallPrompt || null);
    };

    const handleBeforeInstallPrompt = (e: Event) => {
      // If running inside the installed standalone window, never prompt again
      if (detectDisplayModeStandalone()) return;
      // Browser firing beforeinstallprompt proves the app is NOT currently installed
      window.__tcAppInstalled = false;
      try {
        localStorage.removeItem(PWA_INSTALLED_KEY);
      } catch {
        // ignore
      }
      e.preventDefault();
      const ev = e as BeforeInstallPromptEvent;
      window.__tcDeferredInstallPrompt = ev;
      setIsInstalled(false);
      setDeferredPrompt(ev);
    };

    const handleAppInstalled = () => {
      window.__tcAppInstalled = true;
      window.__tcDeferredInstallPrompt = null;
      try {
        localStorage.setItem(PWA_INSTALLED_KEY, '1');
      } catch {
        // ignore
      }
      setIsInstalled(true);
      setDeferredPrompt(null);
      setInstallStatus('installed');
    };

    const mql = window.matchMedia?.('(display-mode: standalone)');
    const onMqChange = () => setIsInstalled(detectStandalone());
    mql?.addEventListener?.('change', onMqChange);

    const onStorage = (e: StorageEvent) => {
      if (e.key === PWA_INSTALLED_KEY && e.newValue === '1') {
        handleAppInstalled();
      }
    };
    window.addEventListener('storage', onStorage);

    const nav = navigator as Navigator & {
      getInstalledRelatedApps?: () => Promise<Array<{ platform?: string; url?: string; id?: string }>>;
    };
    if (!alreadyStandalone && typeof nav.getInstalledRelatedApps === 'function') {
      nav
        .getInstalledRelatedApps()
        .then((apps) => {
          if (Array.isArray(apps) && apps.length > 0) {
            handleAppInstalled();
          }
        })
        .catch(() => {
          // ignore unsupported/blocked environments
        });
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('tc-install-available', syncPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('tc-app-installed', handleAppInstalled);

    return () => {
      mql?.removeEventListener?.('change', onMqChange);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('tc-install-available', syncPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('tc-app-installed', handleAppInstalled);
    };
  }, []);

  const install = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable' | 'error'> => {
    const promptEvent = deferredPrompt || window.__tcDeferredInstallPrompt;
    if (!promptEvent) return 'unavailable';

    setInstallStatus('installing');
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      // Browser events are single-use after prompt()
      window.__tcDeferredInstallPrompt = null;
      setDeferredPrompt(null);
      if (outcome === 'accepted') {
        window.__tcAppInstalled = true;
        try {
          localStorage.setItem(PWA_INSTALLED_KEY, '1');
        } catch {
          // ignore
        }
        setIsInstalled(true);
        setInstallStatus('installed');
        return 'accepted';
      }
      setInstallStatus('dismissed');
      return 'dismissed';
    } catch {
      window.__tcDeferredInstallPrompt = null;
      setDeferredPrompt(null);
      setInstallStatus('error');
      return 'error';
    }
  }, [deferredPrompt]);

  const isIOS = platform === 'ios';
  const isInstallable = Boolean(deferredPrompt);

  let unavailableReason = '';
  if (!isInstalled && !isInstallable && !isIOS) {
    if (!isSecure) {
      unavailableReason = 'Direct install requires HTTPS (or localhost).';
    } else if (isInIframe) {
      unavailableReason = 'Browsers disable direct install inside preview frames. Open teenConn in its own browser tab to install directly.';
    } else if (browser === 'firefox') {
      unavailableReason = 'Firefox does not provide a native desktop install prompt. Open teenConn in Chrome or Edge to install directly.';
    } else if (browser === 'safari' && platform === 'macos') {
      unavailableReason = 'Safari on macOS uses File → Add to Dock instead of an automatic install prompt.';
    } else {
      unavailableReason = 'The browser has not offered a direct install prompt yet. It may already be installed, or you can use the browser install icon in the address bar.';
    }
  }

  return {
    isInstallable,
    isInstalled,
    isIOS,
    isInIframe,
    isSecure,
    platform,
    browser,
    installStatus,
    unavailableReason,
    install,
  };
}
