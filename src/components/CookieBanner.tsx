import { useState } from 'react';
import { X, Cookie } from 'lucide-react';
import { useApp } from '../contexts/AppContext';

export function CookieBanner() {
  const { cookieConsent, showCookieSettings, setShowCookieSettings, saveCookieConsent, settings } = useApp();
  const [functional, setFunctional] = useState(cookieConsent?.functional ?? true);
  const [analytics, setAnalytics] = useState(cookieConsent?.analytics ?? false);
  const [personalization, setPersonalization] = useState(cookieConsent?.personalization ?? false);
  const [customizing, setCustomizing] = useState(false);

  const visible = showCookieSettings || cookieConsent === null;
  if (!visible) return null;

  const isModal = showCookieSettings || customizing;

  if (isModal) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
        <div className="tc-card w-full max-w-lg p-6 shadow-xl">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div className="flex items-center gap-2.5">
              <Cookie className="w-5 h-5 text-[var(--tc-accent)] shrink-0" />
              <div>
                <h2 className="font-display font-semibold text-lg">Cookie Preferences</h2>
                <p className="text-xs text-[var(--tc-muted)]">
                  Control how teenConn stores preferences and privacy-friendly insights.
                </p>
              </div>
            </div>
            <button
              onClick={() => {
                setCustomizing(false);
                setShowCookieSettings(false);
              }}
              className="p-1.5 rounded-lg hover:bg-[var(--tc-surface-muted)]"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="divide-y divide-[var(--tc-border)]">
            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium">Essential & Security</div>
                <p className="text-xs text-[var(--tc-muted)]">
                  Required for authentication, session security, and core navigation.
                </p>
              </div>
              <span className="text-xs font-medium text-[var(--tc-muted)] shrink-0">Always active</span>
            </div>

            <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium">Functional Preferences</div>
                <p className="text-xs text-[var(--tc-muted)]">
                  Remembers your theme mode, language, and layout preferences.
                </p>
              </div>
              <input
                type="checkbox"
                checked={functional}
                onChange={(e) => setFunctional(e.target.checked)}
                className="w-4 h-4 accent-[var(--tc-accent)]"
              />
            </label>

            <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium">Analytics</div>
                <p className="text-xs text-[var(--tc-muted)]">
                  Aggregated, privacy-preserving usage metrics to improve performance.
                </p>
              </div>
              <input
                type="checkbox"
                checked={analytics}
                onChange={(e) => setAnalytics(e.target.checked)}
                className="w-4 h-4 accent-[var(--tc-accent)]"
              />
            </label>

            <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium">Optional Personalization</div>
                <p className="text-xs text-[var(--tc-muted)]">
                  Refines discovery suggestions based on interests you select.
                </p>
              </div>
              <input
                type="checkbox"
                checked={personalization}
                onChange={(e) => setPersonalization(e.target.checked)}
                className="w-4 h-4 accent-[var(--tc-accent)]"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 mt-5 pt-4 border-t border-[var(--tc-border)]">
            <button
              onClick={() =>
                saveCookieConsent({ functional: false, analytics: false, personalization: false })
              }
              className="tc-btn-ghost px-3.5 py-2 text-xs font-medium whitespace-nowrap"
            >
              Reject optional
            </button>
            <button
              onClick={() => saveCookieConsent({ functional, analytics, personalization })}
              className="tc-btn-primary px-4 py-2 text-xs font-medium whitespace-nowrap"
            >
              Save preferences
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed bottom-20 md:bottom-4 left-4 right-4 md:left-auto md:right-4 md:max-w-md z-40 tc-card p-4 shadow-lg">
      <p className="text-xs text-[var(--tc-muted)] leading-relaxed mb-3">
        {settings.cookieNoticeText ||
          'Essential cookies keep teenConn secure. Choose whether to accept optional preference and analytics cookies.'}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() =>
            saveCookieConsent({ functional: true, analytics: true, personalization: true })
          }
          className="tc-btn-primary px-3.5 py-1.5 text-xs font-medium whitespace-nowrap"
        >
          Accept optional
        </button>
        <button
          onClick={() =>
            saveCookieConsent({ functional: false, analytics: false, personalization: false })
          }
          className="tc-btn-ghost px-3.5 py-1.5 text-xs font-medium whitespace-nowrap"
        >
          Reject optional
        </button>
        <button
          onClick={() => setCustomizing(true)}
          className="px-2 py-1.5 text-xs font-medium text-[var(--tc-muted)] hover:text-[var(--tc-ink)] whitespace-nowrap"
        >
          Customize
        </button>
      </div>
    </div>
  );
}
