import React, { useEffect, useMemo, useState } from 'react';
import { Archive, BookmarkPlus, Eye, History, Lock, Music2, Plus, Search, Trash2, Upload } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatRelativeTime, safeUrl, uploadMediaFile } from '../lib/utils';
import { useApp } from '../contexts/AppContext';
import type { MemoryItem, StoryItem } from '../types';
import { ConfirmModal } from '../components/ConfirmModal';
import { StoryViewer } from '../components/StoryViewer';

type MemoriesTab = 'vault' | 'ended_stories';

export function MemoriesPage() {
  const { user, showToast } = useApp();
  const [tab, setTab] = useState<MemoriesTab>('vault');
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [endedStories, setEndedStories] = useState<Array<StoryItem & { viewersCount?: number }>>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [collection, setCollection] = useState('Favorites');
  const [mediaUrl, setMediaUrl] = useState('');
  const [momentDate, setMomentDate] = useState('');
  const [query, setQuery] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'memory' | 'story'; id: string } | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  useEffect(() => {
    apiFetch<{ memories: MemoryItem[] }>('/api/memories')
      .then((res) => setMemories(res.memories || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!user?.uid) return;
    apiFetch<{ stories: Array<StoryItem & { viewersCount?: number }> }>(
      `/api/stories?includeEnded=1&authorId=${encodeURIComponent(user.uid)}`
    )
      .then((res) => setEndedStories(res.stories || []))
      .catch(() => {});
  }, [user?.uid]);

  const handleUpload = async (file: File) => {
    try {
      const res = await uploadMediaFile(file);
      setMediaUrl(res.url);
      showToast('Memory photo uploaded!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Upload failed.', 'error');
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      const res = await apiFetch<{ memory: MemoryItem }>('/api/memories', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          note: note.trim(),
          collection: collection.trim() || 'Favorites',
          mediaUrl: mediaUrl || undefined,
          momentDate,
        }),
      });
      setMemories((prev) => [res.memory, ...prev]);
      setTitle('');
      setNote('');
      setMediaUrl('');
      setMomentDate('');
      setShowAdd(false);
      setTab('vault');
      showToast('Saved privately to your Memories Vault!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not save memory.', 'error');
    }
  };

  const handleSaveStoryToMemory = async (st: StoryItem) => {
    try {
      const res = await apiFetch<{ memory: MemoryItem }>('/api/memories', {
        method: 'POST',
        body: JSON.stringify({
          title: st.dailyDropTheme || st.caption?.slice(0, 60) || st.textOverlay?.text?.slice(0, 60) || 'Saved Daily Drop',
          note: st.caption || (st.music ? `Song: ${st.music.title} — ${st.music.artist}` : 'Saved from Past Daily Drops'),
          collection: 'Daily Drops',
          mediaUrl: st.mediaUrl || undefined,
          momentDate: st.createdAt.slice(0, 10),
        }),
      });
      setMemories((prev) => [res.memory, ...prev]);
      showToast('Saved Daily Drop to your Memories Vault!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not save Daily Drop.', 'error');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      if (deleteTarget.kind === 'memory') {
        await apiFetch(`/api/memories/${deleteTarget.id}`, { method: 'DELETE' });
        setMemories((prev) => prev.filter((m) => m.id !== deleteTarget.id));
        showToast('Memory deleted.', 'info');
      } else {
        await apiFetch(`/api/stories/${deleteTarget.id}`, { method: 'DELETE' });
        setEndedStories((prev) => prev.filter((s) => s.id !== deleteTarget.id));
        showToast('Past Daily Drop deleted.', 'info');
      }
    } catch {
      showToast('Could not delete item.', 'error');
    } finally {
      setDeleteTarget(null);
    }
  };

  const filteredMemories = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return memories;
    return memories.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        (m.note || '').toLowerCase().includes(q) ||
        m.collection.toLowerCase().includes(q)
    );
  }, [memories, query]);

  const filteredStories = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return endedStories;
    return endedStories.filter(
      (s) =>
        (s.caption || '').toLowerCase().includes(q) ||
        (s.dailyDropTheme || '').toLowerCase().includes(q) ||
        (s.music?.title || '').toLowerCase().includes(q)
    );
  }, [endedStories, query]);

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 text-[var(--tc-accent)] text-xs font-bold uppercase tracking-wider">
            <Lock className="w-3.5 h-3.5" /> Private Vault &amp; Archive
          </div>
          <h1 className="font-display text-2xl font-extrabold">Memories</h1>
          <p className="text-xs text-[var(--tc-muted)]">Your saved moments and past Daily Drops history — only visible to you.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--tc-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tab === 'vault' ? 'Auto-search memories...' : 'Auto-search Daily Drops...'}
              className="tc-input pl-8 pr-3 py-2 text-xs w-44 sm:w-52"
            />
          </div>
          {tab === 'vault' && (
            <button
              onClick={() => setShowAdd((v) => !v)}
              className="tc-btn-primary px-4 py-2 text-xs font-bold flex items-center gap-1.5 shrink-0"
            >
              <Plus className="w-4 h-4" /> Add Memory
            </button>
          )}
        </div>
      </div>

      {/* Tab Switcher: Vault Memories | Ended Stories */}
      <div className="flex items-center gap-2 border-b border-[var(--tc-border)] px-1">
        <button
          type="button"
          onClick={() => setTab('vault')}
          className={`flex items-center gap-1.5 py-2.5 px-3 text-xs font-bold border-b-2 transition ${
            tab === 'vault'
              ? 'border-[var(--tc-accent)] text-[var(--tc-ink)]'
              : 'border-transparent text-[var(--tc-muted)] hover:text-[var(--tc-ink)]'
          }`}
        >
          <Archive className="w-4 h-4" />
          <span>Vault Memories</span>
          <span className="text-[10px] opacity-75">({memories.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('ended_stories')}
          className={`flex items-center gap-1.5 py-2.5 px-3 text-xs font-bold border-b-2 transition ${
            tab === 'ended_stories'
              ? 'border-[var(--tc-accent)] text-[var(--tc-ink)]'
              : 'border-transparent text-[var(--tc-muted)] hover:text-[var(--tc-ink)]'
          }`}
        >
          <History className="w-4 h-4" />
          <span>Past Daily Drops</span>
          <span className="text-[10px] opacity-75">({endedStories.length})</span>
        </button>
      </div>

      {tab === 'vault' && showAdd && (
        <form onSubmit={handleAdd} className="tc-card p-5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Memory title"
              className="tc-input px-3.5 py-2 text-xs"
              required
            />
            <input
              type="text"
              value={collection}
              onChange={(e) => setCollection(e.target.value)}
              placeholder="Collection (e.g. Summer 2026)"
              className="tc-input px-3.5 py-2 text-xs"
            />
          </div>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            placeholder="Write a personal note..."
            className="tc-input w-full px-3.5 py-2 text-xs resize-none"
          />
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="date"
              value={momentDate}
              onChange={(e) => setMomentDate(e.target.value)}
              className="tc-input px-3 py-2 text-xs"
            />
            <label className="tc-btn-ghost px-3.5 py-2 text-xs font-bold cursor-pointer flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5" /> {mediaUrl ? 'Change Photo' : 'Attach Photo'}
              <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && handleUpload(e.target.files[0])} />
            </label>
            <button type="submit" className="tc-btn-primary px-5 py-2 text-xs font-bold ml-auto">
              Save Memory
            </button>
          </div>
        </form>
      )}

      {tab === 'vault' && (
        filteredMemories.length === 0 ? (
          <div className="tc-card p-10 text-center space-y-2 text-[var(--tc-muted)]">
            <Archive className="w-8 h-8 mx-auto text-[var(--tc-accent)] opacity-75" />
            <p className="text-xs">{query ? `No memories matching "${query}".` : 'No saved memories yet.'}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredMemories.map((m) => (
              <div key={m.id} className="tc-card overflow-hidden flex flex-col">
                {safeUrl(m.mediaUrl) && (
                  <img src={safeUrl(m.mediaUrl)} alt="" className="w-full h-44 object-cover" />
                )}
                <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-bold uppercase text-[var(--tc-accent)]">{m.collection}</div>
                    <div className="font-display font-bold text-sm mt-0.5">{m.title}</div>
                    {m.note && <p className="text-xs text-[var(--tc-muted)] mt-1">{m.note}</p>}
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-[var(--tc-border)] text-[10px] text-[var(--tc-muted)]">
                    <span>{m.momentDate || new Date(m.createdAt).toLocaleDateString()}</span>
                    <button onClick={() => setDeleteTarget({ kind: 'memory', id: m.id })} className="hover:text-red-400">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'ended_stories' && (
        filteredStories.length === 0 ? (
          <div className="tc-card p-10 text-center space-y-2 text-[var(--tc-muted)]">
            <History className="w-8 h-8 mx-auto text-[var(--tc-accent)] opacity-75" />
            <p className="text-xs">
              {query
                ? `No Daily Drops matching "${query}".`
                : 'No past Daily Drops archived yet. Your Daily Drops appear here after they are posted.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {filteredStories.map((st, idx) => {
              const media = safeUrl(st.mediaUrl);
              return (
                <div
                  key={st.id}
                  className="relative group rounded-2xl overflow-hidden aspect-[3/4] bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] cursor-pointer hover:border-[var(--tc-accent)]/60 transition"
                  onClick={() => setViewerIndex(idx)}
                  style={
                    st.mediaType === 'text'
                      ? { background: st.gradient || 'linear-gradient(135deg,#1f2937,#3f6212)' }
                      : undefined
                  }
                >
                  {st.mediaType === 'video' && media ? (
                    <video src={media} className="w-full h-full object-cover" muted playsInline />
                  ) : media ? (
                    <img src={media} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center p-4 text-center text-white font-display font-bold text-sm">
                      {st.caption || st.textOverlay?.text || 'Story'}
                    </div>
                  )}

                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent p-3 flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-1">
                      <span className="px-2 py-0.5 rounded-full bg-black/60 text-[10px] text-white/90 font-semibold">
                        {st.dailyDropTheme ? 'Daily Drop' : 'Story'}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSaveStoryToMemory(st);
                          }}
                          className="p-1.5 rounded-full bg-black/60 text-[var(--tc-accent)] hover:bg-[var(--tc-accent)] hover:text-[var(--tc-accent-ink)] transition"
                          title="Save to Memories Vault"
                        >
                          <BookmarkPlus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteTarget({ kind: 'story', id: st.id });
                          }}
                          className="p-1.5 rounded-full bg-black/60 text-white hover:bg-red-500/85 transition"
                          title="Delete story"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="text-white space-y-1">
                      {st.caption && <p className="text-[11px] font-medium line-clamp-2">{st.caption}</p>}
                      <div className="flex items-center justify-between text-[10px] opacity-85">
                        <span>{formatRelativeTime(st.createdAt)}</span>
                        <span className="inline-flex items-center gap-1">
                          <Eye className="w-3 h-3" /> {st.viewersCount ?? st.viewers?.length ?? 0}
                        </span>
                      </div>
                      {st.music && (
                        <div className="inline-flex items-center gap-1 text-[10px] text-[var(--tc-accent)] truncate max-w-full">
                          <Music2 className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate">{st.music.title}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      {viewerIndex !== null && filteredStories[viewerIndex] && (
        <StoryViewer
          stories={filteredStories}
          startIndex={viewerIndex}
          onClose={() => setViewerIndex(null)}
          onStoryUpdated={(updated) => {
            setEndedStories((prev) => prev.map((s) => (s.id === updated.id ? { ...s, ...updated } : s)));
          }}
          onStoryDeleted={(id) => {
            setEndedStories((prev) => prev.filter((s) => s.id !== id));
            setViewerIndex(null);
          }}
        />
      )}

      <ConfirmModal
        open={!!deleteTarget}
        title={deleteTarget?.kind === 'story' ? 'Delete past Daily Drop?' : 'Delete memory?'}
        description={`Are you sure you want to permanently delete this ${
          deleteTarget?.kind === 'story' ? 'past Daily Drop' : 'memory from your private vault'
        }?`}
        confirmLabel="Delete"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
