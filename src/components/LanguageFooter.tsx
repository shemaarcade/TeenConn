import { useState } from 'react';
import { Globe, Search, Check, X } from 'lucide-react';
import { WORLD_LANGUAGES } from '../lib/languages';
import { useApp } from '../contexts/AppContext';
import { PWAInstallButton } from './PWAInstallButton';

export function LanguageFooter({ compact = false }: { compact?: boolean }) {
  const { language, setLanguage, settings, setShowCookieSettings } = useApp();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');

  const current = WORLD_LANGUAGES.find((l) => l.code === language) || WORLD_LANGUAGES[0];
  const q = query.trim().toLowerCase();
  const filtered = WORLD_LANGUAGES.filter(
    (l) =>
      !q ||
      l.name.toLowerCase().includes(q) ||
      l.native.toLowerCase().includes(q) ||
      l.code.toLowerCase().includes(q)
  );

  return (
    <>
      <footer
        className={`w-full border-t border-[var(--tc-border)] bg-[var(--tc-canvas)]/90 ${
          compact ? 'px-4 py-3' : 'px-4 sm:px-6 py-4 mt-8 mb-20 md:mb-0'
        }`}
      >
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3 text-[11px] text-[var(--tc-muted)]">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold text-[var(--tc-ink)]">{settings.appName || 'teenConn'}</span>
            <span>© {new Date().getFullYear()}</span>
            <span>·</span>
            <button
              onClick={() => setShowCookieSettings(true)}
              className="hover:text-[var(--tc-accent)] transition-colors"
            >
              Privacy & Cookies
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <PWAInstallButton variant="footer" />
            <button
              onClick={() => setPickerOpen(true)}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[var(--tc-surface)] border border-[var(--tc-border)] hover:border-[var(--tc-accent)] text-[var(--tc-ink)] font-semibold transition-colors"
            >
              <Globe className="w-3.5 h-3.5 text-[var(--tc-accent)]" />
              <span>{current.flag}</span>
              <span>{current.name}</span>
            </button>
          </div>
        </div>
      </footer>

      {pickerOpen && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="tc-card w-full max-w-lg max-h-[80vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--tc-border)]">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-[var(--tc-accent)]" />
                <h3 className="font-display font-bold text-base">Choose Language</h3>
              </div>
              <button
                onClick={() => setPickerOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[var(--tc-surface-muted)]"
                aria-label="Close language picker"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 border-b border-[var(--tc-border)]">
              <div className="relative">
                <Search className="w-4 h-4 text-[var(--tc-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  autoFocus
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Auto-search any language..."
                  className="tc-input w-full pl-9 pr-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {filtered.map((lang) => {
                const selected = lang.code === language;
                return (
                  <button
                    key={lang.code}
                    onClick={() => {
                      setLanguage(lang.code);
                      setPickerOpen(false);
                      setQuery('');
                    }}
                    className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-left text-xs transition-colors border ${
                      selected
                        ? 'border-[var(--tc-accent)] bg-[var(--tc-accent-soft)] text-[var(--tc-accent)] font-bold'
                        : 'border-transparent hover:bg-[var(--tc-surface-muted)] text-[var(--tc-ink)]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className="text-base shrink-0">{lang.flag}</span>
                      <span className="truncate">
                        <span className="font-semibold">{lang.name}</span>
                        {lang.native !== lang.name && (
                          <span className="text-[10px] text-[var(--tc-muted)] ml-1.5">{lang.native}</span>
                        )}
                      </span>
                    </span>
                    {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
