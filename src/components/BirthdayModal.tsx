import React, { useState } from 'react';
import { Gift, Sparkles, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useApp } from '../contexts/AppContext';

const CONFETTI_COLORS = ['#a3e635', '#facc15', '#f97316', '#38bdf8', '#f472b6', '#ffffff'];

export function BirthdayModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, refreshProfile, showToast } = useApp();
  const [claiming, setClaiming] = useState(false);
  const [opened, setOpened] = useState(false);

  if (!open || !user) return null;

  const currentYear = new Date().getFullYear();
  const alreadyClaimed = user.birthdayGiftClaimedYear === currentYear;

  const claimGift = async () => {
    setOpened(true);
    if (alreadyClaimed) return;
    setClaiming(true);
    try {
      await apiFetch('/api/auth/birthday-gift', { method: 'POST' });
      await refreshProfile();
      showToast('Happy Birthday! +50 Vibe Score gift added to your account!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not claim gift right now.', 'error');
    } finally {
      setClaiming(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 overflow-hidden">
      {/* Animated confetti particles */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {Array.from({ length: 28 }).map((_, i) => (
          <span
            key={i}
            className="absolute top-0 w-2.5 h-4 rounded-sm tc-confetti"
            style={{
              left: `${(i * 3.7) % 100}%`,
              backgroundColor: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
              animationDelay: `${(i * 0.19) % 2.4}s`,
              animationDuration: `${2.8 + (i % 4) * 0.55}s`,
            }}
          />
        ))}
      </div>

      <div className="relative tc-card tc-enter-scale w-full max-w-sm p-6 text-center space-y-4 border-[var(--tc-accent)]/60 shadow-2xl overflow-hidden">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3 right-3 p-1.5 rounded-xl hover:bg-[var(--tc-surface-muted)] text-[var(--tc-muted)]"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="text-5xl tc-hat-bob inline-block">🎂</div>

        <div className="space-y-1">
          <div className="text-[11px] font-extrabold uppercase tracking-widest text-[var(--tc-accent)] flex items-center justify-center gap-1">
            <Sparkles className="w-3.5 h-3.5" /> Birthday Celebration
          </div>
          <h2 className="font-display text-2xl font-extrabold">
            Happy Birthday, {user.displayName}!
          </h2>
          <p className="text-xs text-[var(--tc-muted)]">
            Your teenConn crew is celebrating you today. You also unlocked a birthday hat badge on your profile!
          </p>
        </div>

        {opened || alreadyClaimed ? (
          <div className="rounded-2xl p-4 bg-[var(--tc-accent-soft)] border border-[var(--tc-accent)]/40 space-y-1 tc-enter-scale">
            <div className="text-3xl">📦✨</div>
            <div className="font-display font-extrabold text-sm text-[var(--tc-accent)]">
              +50 Vibe Score Gift Claimed!
            </div>
            <p className="text-[11px] text-[var(--tc-muted)]">
              Enjoy your birthday theme, profile hat, and extra shine today.
            </p>
          </div>
        ) : (
          <button
            type="button"
            disabled={claiming}
            onClick={claimGift}
            className="tc-btn-primary w-full py-3 text-sm font-extrabold flex items-center justify-center gap-2 shadow-lg"
          >
            <Gift className="w-5 h-5" />
            {claiming ? 'Opening Gift...' : 'Open Your Birthday Gift 📦'}
          </button>
        )}

        <button type="button" onClick={onClose} className="tc-btn-ghost w-full py-2 text-xs font-bold">
          Celebrate in teenConn
        </button>
      </div>
    </div>
  );
}
