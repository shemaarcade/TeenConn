import React, { useState } from 'react';
import { Check, ChevronRight, Sparkles } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useApp } from '../contexts/AppContext';

const WATCH_TOPICS = [
  'Music & Artists',
  'Fashion & Outfits',
  'Gaming',
  'Tech & Coding',
  'Comedy & Memes',
  'Sports & Fitness',
  'Art & Design',
  'World News',
  'Study & Careers',
  'Travel & Vlogs',
];

const ACCOUNT_TYPES = [
  { id: 'content_creator', label: 'Content Creator', desc: 'Posts, reels & daily drops' },
  { id: 'blogger', label: 'Blogger / Writer', desc: 'Stories, thoughts & updates' },
  { id: 'designer', label: 'Designer', desc: 'Visual art, edits & style' },
  { id: 'programmer', label: 'Programmer', desc: 'Code, apps & tech builds' },
  { id: 'community', label: 'Community Account', desc: 'Groups, clubs & events' },
  { id: 'other', label: 'Personal / Other', desc: 'Hang out with friends' },
] as const;

const HEARD_OPTIONS = [
  'Friend or family invite',
  'Instagram / TikTok',
  'School or campus',
  'YouTube',
  'Google search',
  'Other',
];

export function OnboardingQuizModal({ open, onDone }: { open: boolean; onDone: () => void }) {
  const { refreshProfile, showToast } = useApp();
  const [step, setStep] = useState(1);
  const [watchPrefs, setWatchPrefs] = useState<string[]>([]);
  const [heardFrom, setHeardFrom] = useState('');
  const [accountType, setAccountType] = useState<string>('other');
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const toggleTopic = (topic: string) => {
    setWatchPrefs((prev) => (prev.includes(topic) ? prev.filter((x) => x !== topic) : [...prev, topic]));
  };

  const finish = async (skip = false) => {
    setSaving(true);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          onboardingDone: true,
          watchPreferences: skip ? [] : watchPrefs,
          interests: skip ? [] : watchPrefs,
          heardFrom: skip ? '' : heardFrom,
          accountType: skip ? 'other' : accountType,
        }),
      });
      await refreshProfile();
      showToast('Your feed is now personalized!', 'success');
      onDone();
    } catch (err: any) {
      showToast(err?.message || 'Could not save quiz.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[99] bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="tc-card tc-enter-scale w-full max-w-lg p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[var(--tc-accent)]" />
            <h2 className="font-display text-lg font-extrabold">Personalize your teenConn</h2>
          </div>
          <span className="text-[11px] font-bold text-[var(--tc-muted)]">Step {step} of 3</span>
        </div>

        {/* Progress line */}
        <div className="h-1.5 w-full rounded-full bg-[var(--tc-surface-muted)] overflow-hidden">
          <div
            className="h-full bg-[var(--tc-accent)] transition-all duration-300"
            style={{ width: `${(step / 3) * 100}%` }}
          />
        </div>

        {step === 1 && (
          <div className="space-y-3">
            <div>
              <h3 className="font-bold text-sm">What do you love watching?</h3>
              <p className="text-xs text-[var(--tc-muted)]">Pick a few topics so we can show you relevant reels and news.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {WATCH_TOPICS.map((topic) => {
                const picked = watchPrefs.includes(topic);
                return (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => toggleTopic(topic)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors flex items-center gap-1 ${
                      picked
                        ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] border-[var(--tc-accent)]'
                        : 'bg-[var(--tc-surface-muted)] text-[var(--tc-ink)] border-[var(--tc-border)] hover:border-[var(--tc-accent)]'
                    }`}
                  >
                    {picked && <Check className="w-3 h-3" />}
                    {topic}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <div>
              <h3 className="font-bold text-sm">Where did you hear about teenConn?</h3>
              <p className="text-xs text-[var(--tc-muted)]">Helps us grow the right community for you.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {HEARD_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setHeardFrom(opt)}
                  className={`p-3 rounded-xl text-xs font-bold text-left border transition-colors ${
                    heardFrom === opt
                      ? 'bg-[var(--tc-accent-soft)] border-[var(--tc-accent)] text-[var(--tc-accent)]'
                      : 'bg-[var(--tc-surface-muted)] border-[var(--tc-border)] hover:border-[var(--tc-accent)]/60'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <div>
              <h3 className="font-bold text-sm">Who are you on teenConn?</h3>
              <p className="text-xs text-[var(--tc-muted)]">Choose the account type that fits you best.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ACCOUNT_TYPES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setAccountType(t.id)}
                  className={`p-3 rounded-xl text-left border transition-colors ${
                    accountType === t.id
                      ? 'bg-[var(--tc-accent-soft)] border-[var(--tc-accent)]'
                      : 'bg-[var(--tc-surface-muted)] border-[var(--tc-border)] hover:border-[var(--tc-accent)]/60'
                  }`}
                >
                  <div className={`text-xs font-extrabold ${accountType === t.id ? 'text-[var(--tc-accent)]' : ''}`}>
                    {t.label}
                  </div>
                  <div className="text-[11px] text-[var(--tc-muted)]">{t.desc}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={() => (step === 1 ? finish(true) : setStep((s) => s - 1))}
            className="tc-btn-ghost px-4 py-2 text-xs font-bold"
          >
            {step === 1 ? 'Skip for now' : 'Back'}
          </button>
          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              className="tc-btn-primary px-5 py-2 text-xs font-extrabold flex items-center gap-1"
            >
              Next <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => finish(false)}
              className="tc-btn-primary px-5 py-2 text-xs font-extrabold"
            >
              {saving ? 'Saving...' : 'Start Exploring'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
