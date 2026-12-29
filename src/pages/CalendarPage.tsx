import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Plus, Trash2, Search } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { CATEGORIES } from '../lib/utils';
import type { CommunityEventItem } from '../types';
import { ConfirmModal } from '../components/ConfirmModal';

export function CalendarPage() {
  const { user, isAdmin, showToast } = useApp();
  const [events, setEvents] = useState<CommunityEventItem[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>(CATEGORIES[1]);
  const [startsAt, setStartsAt] = useState('');
  const [query, setQuery] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ events: CommunityEventItem[] }>('/api/events')
      .then((res) => setEvents(res.events || []))
      .catch(() => {});
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !startsAt) return;
    try {
      const res = await apiFetch<{ event: CommunityEventItem }>('/api/events', {
        method: 'POST',
        body: JSON.stringify({ title: title.trim(), description: description.trim(), category, startsAt }),
      });
      setEvents((prev) => [res.event, ...prev]);
      setTitle('');
      setDescription('');
      setStartsAt('');
      setShowCreate(false);
      showToast('Event added to calendar!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not schedule event.', 'error');
    }
  };

  const confirmDelete = async () => {
    if (!deleteId) return;
    try {
      await apiFetch(`/api/events/${deleteId}`, { method: 'DELETE' });
      setEvents((prev) => prev.filter((e) => e.id !== deleteId));
      showToast('Event removed.', 'info');
    } catch {
      showToast('Could not remove event.', 'error');
    } finally {
      setDeleteId(null);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return events;
    return events.filter(
      (ev) =>
        ev.title.toLowerCase().includes(q) ||
        (ev.description || '').toLowerCase().includes(q) ||
        ev.category.toLowerCase().includes(q)
    );
  }, [events, query]);

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[var(--tc-accent)] text-xs font-bold uppercase tracking-wider">
            <CalendarDays className="w-4 h-4" /> Schedule
          </div>
          <h1 className="font-display text-2xl font-extrabold">Community Calendar</h1>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--tc-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Auto-search events..."
              className="tc-input pl-8 pr-3 py-2 text-xs w-44"
            />
          </div>
          <button
            onClick={() => setShowCreate((v) => !v)}
            className="tc-btn-primary px-4 py-2 text-xs font-bold flex items-center gap-1.5 shrink-0"
          >
            <Plus className="w-4 h-4" /> Add Event
          </button>
        </div>
      </div>

      {showCreate && (
        <form onSubmit={handleCreate} className="tc-card p-5 space-y-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Event title"
            className="tc-input w-full px-3.5 py-2 text-xs"
            required
          />
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            placeholder="Event details..."
            className="tc-input w-full px-3.5 py-2 text-xs resize-none"
          />
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="datetime-local"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              className="tc-input px-3 py-2 text-xs"
              required
            />
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="tc-input px-3 py-2 text-xs">
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <button type="submit" className="tc-btn-primary px-5 py-2 text-xs font-bold ml-auto">
              Save Event
            </button>
          </div>
        </form>
      )}

      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="tc-card p-10 text-center text-xs text-[var(--tc-muted)]">
            {query ? `No events matching "${query}".` : 'No upcoming events yet.'}
          </div>
        ) : (
          filtered.map((ev) => (
            <div key={ev.id} className="tc-card p-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-[var(--tc-accent)]">
                  {new Date(ev.startsAt).toLocaleString()} · {ev.category}
                </div>
                <div className="font-display font-bold text-base truncate">{ev.title}</div>
                {ev.description && <p className="text-xs text-[var(--tc-muted)] mt-0.5">{ev.description}</p>}
              </div>
              {user && (ev.creatorId === user.uid || isAdmin) && (
                <button
                  onClick={() => setDeleteId(ev.id)}
                  className="p-2 rounded-lg text-[var(--tc-muted)] hover:text-red-400"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))
        )}
      </div>

      <ConfirmModal
        open={!!deleteId}
        title="Delete event?"
        description="Are you sure you want to remove this event from the calendar?"
        confirmLabel="Delete"
        onCancel={() => setDeleteId(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
