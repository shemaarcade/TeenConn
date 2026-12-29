import React, { useEffect, useState } from 'react';
import { Trophy, Plus, Sparkles } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import { CATEGORIES } from '../lib/utils';
import type { ChallengeItem } from '../types';

export function ChallengesPage() {
  const { showToast } = useApp();
  const [items, setItems] = useState<ChallengeItem[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [cadence, setCadence] = useState<'daily' | 'weekly' | 'community'>('daily');
  const [category, setCategory] = useState<string>(CATEGORIES[3]);

  useEffect(() => {
    apiFetch<{ challenges: ChallengeItem[] }>('/api/challenges')
      .then((res) => setItems(res.challenges || []))
      .catch(() => {});
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      const res = await apiFetch<{ challenge: ChallengeItem }>('/api/challenges', {
        method: 'POST',
        body: JSON.stringify({ title: title.trim(), description: description.trim(), cadence, category }),
      });
      setItems((prev) => [res.challenge, ...prev]);
      setTitle('');
      setDescription('');
      setShowCreate(false);
      showToast('Challenge launched!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not create challenge.', 'error');
    }
  };

  const handleJoin = async (id: string) => {
    try {
      const res = await apiFetch<{ challenge: ChallengeItem }>(`/api/challenges/${id}/join`, { method: 'POST' });
      setItems((prev) => prev.map((c) => (c.id === id ? res.challenge : c)));
      showToast('Challenge joined! +4 Vibe Score', 'success');
    } catch {
      // ignore
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2 text-[var(--tc-accent)] text-xs font-bold uppercase tracking-wider">
            <Trophy className="w-4 h-4" /> Creator Prompts
          </div>
          <h1 className="font-display text-2xl font-extrabold">Challenges</h1>
        </div>
        <button
          onClick={() => setShowCreate((v) => !v)}
          className="tc-btn-primary px-4 py-2 text-xs font-bold flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" /> Start Challenge
        </button>
      </div>

      {showCreate && (
        <form onSubmit={handleCreate} className="tc-card p-5 space-y-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Challenge title (e.g. Lime Fit Check)"
            className="tc-input w-full px-3.5 py-2 text-xs"
            required
          />
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            placeholder="Describe the prompt..."
            className="tc-input w-full px-3.5 py-2 text-xs resize-none"
          />
          <div className="flex flex-wrap items-center gap-3">
            <select value={cadence} onChange={(e) => setCadence(e.target.value as any)} className="tc-input px-3 py-2 text-xs">
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="community">Community</option>
            </select>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="tc-input px-3 py-2 text-xs">
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <button type="submit" className="tc-btn-primary px-5 py-2 text-xs font-bold ml-auto">
              Publish
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {items.length === 0 ? (
          <div className="tc-card sm:col-span-2 p-10 text-center text-xs text-[var(--tc-muted)]">
            No challenges active yet. Launch the first one!
          </div>
        ) : (
          items.map((ch) => (
            <div key={ch.id} className="tc-card p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="text-[10px] font-bold uppercase text-[var(--tc-accent)] mb-1">
                  {ch.cadence} · {ch.category}
                </div>
                <h3 className="font-display font-bold text-base">{ch.title}</h3>
                <p className="text-xs text-[var(--tc-muted)] mt-1">{ch.description}</p>
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-[var(--tc-border)]">
                <span className="text-xs text-[var(--tc-muted)]">{ch.entriesCount} entries</span>
                <button
                  onClick={() => handleJoin(ch.id)}
                  className="tc-btn-primary px-3.5 py-1.5 text-xs font-bold flex items-center gap-1"
                >
                  <Sparkles className="w-3.5 h-3.5" /> Join
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
