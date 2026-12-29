import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, Heart, Music2, Trash2, Search, Plus, X, ListMusic, Play, Pause } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { DEFAULT_MOOD_PRESETS, MOOD_GRADIENTS, formatRelativeTime } from '../lib/utils';
import type { MoodItem, MoodPlaylistItem, MusicTrackInfo } from '../types';
import { Avatar } from '../components/Avatar';
import { MusicPickerModal } from '../components/MusicPickerModal';
import { ConfirmModal } from '../components/ConfirmModal';
import { TCLoader } from '../components/TCLoader';

export function MoodsPage() {
  const { user, isAdmin, showToast, openUserProfile } = useApp();
  const [tab, setTab] = useState<'moods' | 'playlists'>('moods');
  const [moods, setMoods] = useState<MoodItem[]>([]);
  const [playlists, setPlaylists] = useState<MoodPlaylistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [composerOpen, setComposerOpen] = useState(false);

  // Mood composer state (supports custom typed mood!)
  const [moodLabel, setMoodLabel] = useState<string>(DEFAULT_MOOD_PRESETS[0]);
  const [customMood, setCustomMood] = useState('');
  const [caption, setCaption] = useState('');
  const [gradient, setGradient] = useState<string>(MOOD_GRADIENTS[0].css);
  const [music, setMusic] = useState<MusicTrackInfo | null>(null);
  const [musicOpen, setMusicOpen] = useState(false);
  const [musicTarget, setMusicTarget] = useState<'mood' | 'playlist'>('mood');
  const [posting, setPosting] = useState(false);

  // Playlist of the Day / Week composer & editor
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const [plTitle, setPlTitle] = useState('');
  const [plPeriod, setPlPeriod] = useState<'day' | 'week'>('day');
  const [plDesc, setPlDesc] = useState('');
  const [plTracks, setPlTracks] = useState<MusicTrackInfo[]>([]);
  const [savingPlaylist, setSavingPlaylist] = useState(false);
  const [editingPlaylistId, setEditingPlaylistId] = useState<string | null>(null);
  const [playlistQueue, setPlaylistQueue] = useState<{ playlistId: string; tracks: Array<{ tid: string; previewUrl: string }>; idx: number } | null>(null);

  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<{ moods: MoodItem[] }>('/api/moods').catch(() => ({ moods: [] })),
      apiFetch<{ playlists: MoodPlaylistItem[] }>('/api/mood-playlists').catch(() => ({ playlists: [] })),
    ])
      .then(([mRes, pRes]) => {
        setMoods(mRes.moods || []);
        setPlaylists(pRes.playlists || []);
      })
      .finally(() => setLoading(false));
  }, []);

  const toggleTrackAudio = (id: string, preview?: string) => {
    if (!preview) return;
    if (playingId === id) {
      audioRef.current?.pause();
      setPlayingId(null);
      setPlaylistQueue(null);
      return;
    }
    setPlaylistQueue(null);
    if (audioRef.current) {
      audioRef.current.src = preview;
      audioRef.current.muted = false;
      audioRef.current.play().catch(() => {});
      setPlayingId(id);
    }
  };

  const handlePlayAllPlaylist = (pl: MoodPlaylistItem) => {
    const playable = pl.tracks
      .filter((t) => Boolean(t.previewUrl))
      .map((t) => ({ tid: `${pl.id}-${t.trackId}`, previewUrl: t.previewUrl! }));
    if (playable.length === 0) {
      showToast('No audio previews available in this playlist.', 'info');
      return;
    }
    if (playlistQueue?.playlistId === pl.id && playingId) {
      audioRef.current?.pause();
      setPlayingId(null);
      setPlaylistQueue(null);
      return;
    }
    const first = playable[0];
    setPlaylistQueue({ playlistId: pl.id, tracks: playable, idx: 0 });
    if (audioRef.current) {
      audioRef.current.src = first.previewUrl;
      audioRef.current.muted = false;
      audioRef.current.play().catch(() => {});
      setPlayingId(first.tid);
    }
  };

  const handleAudioEnded = () => {
    if (playlistQueue && playlistQueue.idx < playlistQueue.tracks.length - 1) {
      const nextIdx = playlistQueue.idx + 1;
      const nextTrack = playlistQueue.tracks[nextIdx];
      setPlaylistQueue({ ...playlistQueue, idx: nextIdx });
      if (audioRef.current) {
        audioRef.current.src = nextTrack.previewUrl;
        audioRef.current.play().catch(() => {});
        setPlayingId(nextTrack.tid);
        return;
      }
    }
    setPlayingId(null);
    setPlaylistQueue(null);
  };

  const openEditPlaylist = (pl: MoodPlaylistItem) => {
    setEditingPlaylistId(pl.id);
    setPlTitle(pl.title);
    setPlPeriod(pl.cadence === 'weekly' ? 'week' : 'day');
    setPlDesc(pl.note || '');
    setPlTracks([...pl.tracks]);
    setPlaylistOpen(true);
  };

  const resetPlaylistModal = () => {
    setEditingPlaylistId(null);
    setPlTitle('');
    setPlDesc('');
    setPlTracks([]);
    setPlPeriod('day');
    setPlaylistOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalLabel = (customMood.trim() || moodLabel).trim();
    if (!finalLabel) {
      showToast('Pick a mood or type your own.', 'error');
      return;
    }
    setPosting(true);
    try {
      const res = await apiFetch<{ mood: MoodItem }>('/api/moods', {
        method: 'POST',
        body: JSON.stringify({
          moodLabel: finalLabel,
          caption: caption.trim(),
          gradient,
          music,
          visibility: 'public',
        }),
      });
      setMoods((prev) => [res.mood, ...prev]);
      setCaption('');
      setCustomMood('');
      setMusic(null);
      setComposerOpen(false);
      showToast('Mood posted for 24 hours!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not post mood.', 'error');
    } finally {
      setPosting(false);
    }
  };

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plTitle.trim()) {
      showToast('Give your playlist a title.', 'error');
      return;
    }
    if (plTracks.length === 0) {
      showToast('Add at least one song to your playlist.', 'error');
      return;
    }
    setSavingPlaylist(true);
    try {
      if (editingPlaylistId) {
        const res = await apiFetch<{ playlist: MoodPlaylistItem }>(`/api/mood-playlists/${editingPlaylistId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: plTitle.trim(),
            cadence: plPeriod === 'week' ? 'weekly' : 'daily',
            note: plDesc.trim(),
            tracks: plTracks,
          }),
        });
        setPlaylists((prev) => prev.map((p) => (p.id === res.playlist.id ? res.playlist : p)));
        resetPlaylistModal();
        showToast('Playlist updated!', 'success');
      } else {
        const res = await apiFetch<{ playlist: MoodPlaylistItem }>('/api/mood-playlists', {
          method: 'POST',
          body: JSON.stringify({
            title: plTitle.trim(),
            cadence: plPeriod === 'week' ? 'weekly' : 'daily',
            note: plDesc.trim(),
            tracks: plTracks,
          }),
        });
        setPlaylists((prev) => [res.playlist, ...prev]);
        resetPlaylistModal();
        showToast(`Playlist of the ${plPeriod === 'day' ? 'Day' : 'Week'} shared!`, 'success');
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not save playlist.', 'error');
    } finally {
      setSavingPlaylist(false);
    }
  };

  const handleLikePlaylist = async (id: string) => {
    try {
      const res = await apiFetch<{ likesCount: number }>(`/api/mood-playlists/${id}/like`, {
        method: 'POST',
      });
      setPlaylists((prev) =>
        prev.map((p) => (p.id === id ? { ...p, likesCount: res.likesCount } : p))
      );
    } catch {
      // ignore
    }
  };

  const handleReact = async (id: string) => {
    try {
      const res = await apiFetch<{ reactionsCount: number }>(`/api/moods/${id}/react`, { method: 'POST' });
      setMoods((prev) => prev.map((m) => (m.id === id ? { ...m, reactionsCount: res.reactionsCount } : m)));
    } catch {
      // ignore
    }
  };

  const confirmDelete = async () => {
    if (!deleteId) return;
    try {
      await apiFetch(`/api/moods/${deleteId}`, { method: 'DELETE' });
      setMoods((prev) => prev.filter((m) => m.id !== deleteId));
      showToast('Mood removed.', 'info');
    } catch {
      showToast('Could not remove mood.', 'error');
    } finally {
      setDeleteId(null);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return moods;
    return moods.filter(
      (m) =>
        m.moodLabel.toLowerCase().includes(q) ||
        (m.caption || '').toLowerCase().includes(q) ||
        m.authorName.toLowerCase().includes(q) ||
        m.authorUsername.toLowerCase().includes(q)
    );
  }, [moods, query]);

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <audio ref={audioRef} onEnded={handleAudioEnded} className="hidden" />

      {/* Top Bar: Title + Auto-search + Post Mood / Playlist (NO global mute button) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 text-[var(--tc-accent)] text-[11px] font-bold uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" /> Mood of the Day
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-extrabold">Community Vibes</h1>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {tab === 'moods' && (
            <div className="relative flex-1 sm:w-56">
              <Search className="w-3.5 h-3.5 text-[var(--tc-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Auto-search moods or users..."
                className="tc-input w-full pl-8 pr-3 py-1.5 text-xs"
              />
            </div>
          )}
          {tab === 'moods' ? (
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="tc-btn-primary px-3.5 py-2 text-xs font-extrabold flex items-center gap-1.5 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> Post mood
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setPlaylistOpen(true)}
              className="tc-btn-primary px-3.5 py-2 text-xs font-extrabold flex items-center gap-1.5 shrink-0"
            >
              <ListMusic className="w-3.5 h-3.5" /> New Playlist
            </button>
          )}
        </div>
      </div>

      {/* Section Switcher: Moods vs Playlist of the Day / Week */}
      <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-[var(--tc-surface)] border border-[var(--tc-border)] w-fit">
        <button
          type="button"
          onClick={() => setTab('moods')}
          className={`px-4 py-1.5 rounded-xl text-xs font-bold transition ${
            tab === 'moods' ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]' : 'text-[var(--tc-muted)] hover:text-[var(--tc-ink)]'
          }`}
        >
          Moods
        </button>
        <button
          type="button"
          onClick={() => setTab('playlists')}
          className={`px-4 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
            tab === 'playlists' ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]' : 'text-[var(--tc-muted)] hover:text-[var(--tc-ink)]'
          }`}
        >
          <ListMusic className="w-3.5 h-3.5" /> Playlist of the Day / Week
        </button>
      </div>

      {tab === 'moods' ? (
        <>
          {/* Horizontal Mood Filter Strip with explicit "All" button */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="shrink-0 flex items-center gap-2 px-3 py-2 rounded-2xl bg-[var(--tc-surface)] border border-dashed border-[var(--tc-accent)]/60 hover:bg-[var(--tc-accent)]/10 transition"
            >
              <span className="w-7 h-7 rounded-full bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] flex items-center justify-center font-bold">
                <Plus className="w-4 h-4" />
              </span>
              <div className="text-left">
                <div className="text-[11px] font-bold leading-tight">Your mood</div>
                <div className="text-[10px] text-[var(--tc-muted)] leading-tight">24h note</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setQuery('')}
              className={`shrink-0 px-3.5 py-1.5 rounded-full text-[11px] font-bold border transition ${
                !query.trim()
                  ? 'border-[var(--tc-accent)] bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                  : 'border-[var(--tc-border)] bg-[var(--tc-surface)] text-[var(--tc-muted)] hover:text-[var(--tc-ink)]'
              }`}
            >
              All
            </button>

            {DEFAULT_MOOD_PRESETS.map((preset) => {
              const active = query.toLowerCase() === preset.toLowerCase();
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setQuery(active ? '' : preset)}
                  className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-bold border transition ${
                    active
                      ? 'border-[var(--tc-accent)] bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                      : 'border-[var(--tc-border)] bg-[var(--tc-surface)] text-[var(--tc-muted)] hover:text-[var(--tc-ink)]'
                  }`}
                >
                  {preset}
                </button>
              );
            })}
          </div>

          {loading ? (
            <div className="py-16 flex justify-center">
              <TCLoader label="Loading vibes..." />
            </div>
          ) : filtered.length === 0 ? (
            <div className="tc-card p-10 text-center text-xs text-[var(--tc-muted)]">
              {query ? `No moods matching "${query}".` : 'No moods shared yet today. Tap "Post mood" to share yours!'}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {filtered.map((m) => {
                const canDelete = user && (m.authorId === user.uid || isAdmin);
                const isPlaying = playingId === m.id;
                return (
                  <div
                    key={m.id}
                    className="rounded-2xl p-3.5 text-white flex flex-col justify-between aspect-square shadow-md relative overflow-hidden"
                    style={{
                      background: m.gradient?.startsWith('linear-gradient')
                        ? m.gradient
                        : MOOD_GRADIENTS.find((g) => g.id === m.gradient)?.css || MOOD_GRADIENTS[0].css,
                    }}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <button onClick={() => openUserProfile(m.authorId)} className="flex items-center gap-1.5 min-w-0 text-left">
                        <Avatar name={m.authorName} photoUrl={m.authorPhotoUrl} size={24} />
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold truncate leading-tight">{m.authorName}</div>
                          <div className="text-[9px] opacity-80 leading-tight">{formatRelativeTime(m.createdAt)}</div>
                        </div>
                      </button>
                      {canDelete && (
                        <button
                          onClick={() => setDeleteId(m.id)}
                          className="p-1 rounded-full bg-black/35 hover:bg-red-500/70 shrink-0"
                          aria-label="Delete mood"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    <div className="py-1.5 space-y-1">
                      <div className="font-display font-extrabold text-sm sm:text-base leading-tight line-clamp-2">
                        {m.moodLabel}
                      </div>
                      {m.caption && <p className="text-[11px] opacity-90 line-clamp-2">{m.caption}</p>}
                    </div>

                    <div className="flex items-center justify-between gap-1">
                      {m.music ? (
                        <button
                          type="button"
                          onClick={() => toggleTrackAudio(m.id, m.music?.previewUrl)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/40 hover:bg-black/60 text-[10px] max-w-[68%] truncate"
                          title={m.music.previewUrl ? 'Play / pause snippet' : m.music.title}
                        >
                          <Music2 className={`w-2.5 h-2.5 shrink-0 ${isPlaying ? 'animate-pulse text-[var(--tc-accent)]' : ''}`} />
                          <span className="truncate">{m.music.title}</span>
                        </button>
                      ) : (
                        <span />
                      )}

                      <button
                        onClick={() => handleReact(m.id)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/35 hover:bg-black/55 text-[11px] font-bold shrink-0"
                      >
                        <Heart className="w-3 h-3 text-[var(--tc-accent)]" />
                        <span>{m.reactionsCount || 0}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* Playlist of the Day / Week */
        <div className="space-y-4">
          {loading ? (
            <div className="py-16 flex justify-center">
              <TCLoader label="Loading playlists..." />
            </div>
          ) : playlists.length === 0 ? (
            <div className="tc-card p-10 text-center space-y-3">
              <ListMusic className="w-10 h-10 mx-auto text-[var(--tc-accent)] opacity-80" />
              <div className="font-display font-bold text-base">No playlists yet</div>
              <p className="text-xs text-[var(--tc-muted)]">
                Curate a Playlist of the Day or Week and share the tracks you&apos;re looping.
              </p>
              <button
                type="button"
                onClick={() => setPlaylistOpen(true)}
                className="tc-btn-primary px-4 py-2 text-xs font-bold"
              >
                Create first playlist
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {playlists.map((pl) => (
                  <div key={pl.id} className="tc-card p-4 space-y-3 border border-[var(--tc-border)]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap mb-1">
                          <span className="inline-block px-2 py-0.5 rounded-full bg-[var(--tc-accent-soft)] text-[var(--tc-accent)] text-[10px] font-extrabold uppercase tracking-wider">
                            Playlist of the {pl.cadence === 'weekly' ? 'Week' : 'Day'}
                          </span>
                          <span className="inline-block px-2 py-0.5 rounded-full bg-[var(--tc-surface-muted)] text-[var(--tc-muted)] text-[10px] font-bold">
                            {pl.tracks.length} {pl.tracks.length === 1 ? 'song' : 'songs'}
                          </span>
                        </div>
                        <h3 className="font-display font-bold text-base truncate">{pl.title}</h3>
                        <button
                          type="button"
                          onClick={() => openUserProfile(pl.authorId)}
                          className="text-[11px] text-[var(--tc-muted)] hover:text-[var(--tc-accent)]"
                        >
                          Curated by @{pl.authorUsername}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleLikePlaylist(pl.id)}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-full border border-[var(--tc-border)] text-xs font-bold text-[var(--tc-muted)] hover:border-[var(--tc-accent)] hover:text-[var(--tc-accent)] shrink-0"
                      >
                        <Heart className="w-3.5 h-3.5" />
                        <span>{pl.likesCount || 0}</span>
                      </button>
                    </div>
                    {pl.note && <p className="text-xs text-[var(--tc-muted)]">{pl.note}</p>}
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => handlePlayAllPlaylist(pl)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] text-[11px] font-extrabold"
                      >
                        {playlistQueue?.playlistId === pl.id && playingId ? (
                          <>
                            <Pause className="w-3 h-3" /> Stop Queue
                          </>
                        ) : (
                          <>
                            <Play className="w-3 h-3" /> Play all
                          </>
                        )}
                      </button>
                      {user && (pl.authorId === user.uid || isAdmin) && (
                        <button
                          type="button"
                          onClick={() => openEditPlaylist(pl)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--tc-border)] hover:border-[var(--tc-accent)] text-[11px] font-bold"
                        >
                          <Plus className="w-3 h-3 text-[var(--tc-accent)]" /> Add / edit songs
                        </button>
                      )}
                    </div>
                    <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
                      {pl.tracks.map((tr) => {
                        const tid = `${pl.id}-${tr.trackId}`;
                        const isPlaying = playingId === tid;
                        return (
                          <div
                            key={tr.trackId}
                            className={`flex items-center gap-2.5 p-2 rounded-xl transition ${
                              isPlaying ? 'bg-[var(--tc-accent-soft)] border border-[var(--tc-accent)]/40' : 'bg-[var(--tc-surface-muted)]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => toggleTrackAudio(tid, tr.previewUrl)}
                              disabled={!tr.previewUrl}
                              className="w-7 h-7 rounded-full bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] flex items-center justify-center shrink-0 disabled:opacity-40"
                            >
                              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                            </button>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold truncate">{tr.title}</div>
                              <div className="text-[10px] text-[var(--tc-muted)] truncate">{tr.artist}</div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Mood Composer Modal (supports custom typed mood!) */}
      {composerOpen && (
        <div
          className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setComposerOpen(false)}
        >
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-sm tc-card overflow-hidden shadow-2xl border border-[var(--tc-accent)]/30"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 text-white flex items-start justify-between gap-2" style={{ background: gradient }}>
              <div className="space-y-1 min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">24h Mood Card</div>
                <div className="font-display text-lg font-extrabold truncate">{customMood.trim() || moodLabel}</div>
                {caption && <p className="text-xs opacity-90 line-clamp-2">{caption}</p>}
                {music && (
                  <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/40 text-[10px]">
                    <Music2 className="w-3 h-3" /> {music.title}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="p-1 rounded-full bg-black/35 hover:bg-black/55"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {DEFAULT_MOOD_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setMoodLabel(preset);
                      setCustomMood('');
                    }}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${
                      !customMood.trim() && moodLabel === preset
                        ? 'border-[var(--tc-accent)] bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                        : 'border-[var(--tc-border)] bg-[var(--tc-surface-muted)] text-[var(--tc-muted)]'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <input
                type="text"
                value={customMood}
                onChange={(e) => setCustomMood(e.target.value)}
                maxLength={40}
                placeholder="Or type your own custom mood..."
                className="tc-input w-full px-3 py-2 text-xs"
              />

              <input
                type="text"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                maxLength={120}
                placeholder="Short status (optional)..."
                className="tc-input w-full px-3 py-2 text-xs"
              />

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {MOOD_GRADIENTS.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setGradient(g.css)}
                      className={`w-6 h-6 rounded-full border-2 ${
                        gradient === g.css ? 'border-white scale-110' : 'border-transparent'
                      }`}
                      style={{ background: g.css }}
                      title={g.label}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMusicTarget('mood');
                    setMusicOpen(true);
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] text-[11px] font-bold flex items-center gap-1 hover:border-[var(--tc-accent)]"
                >
                  <Music2 className="w-3.5 h-3.5 text-[var(--tc-accent)]" />
                  {music ? 'Change' : 'Song'}
                </button>
              </div>

              <button type="submit" disabled={posting} className="tc-btn-primary w-full py-2 text-xs font-extrabold">
                {posting ? 'Sharing...' : 'Share Mood'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* New / Edit Playlist Modal */}
      {playlistOpen && (
        <div
          className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={resetPlaylistModal}
        >
          <form
            onSubmit={handleCreatePlaylist}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md tc-card p-5 space-y-3 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">
                {editingPlaylistId ? 'Edit Playlist & Add Songs' : 'Create Multi-Song Playlist'}
              </h3>
              <button type="button" onClick={resetPlaylistModal} className="p-1 rounded-lg hover:bg-[var(--tc-surface-muted)]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex gap-2">
              {(['day', 'week'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPlPeriod(p)}
                  className={`flex-1 py-1.5 rounded-xl text-xs font-bold border ${
                    plPeriod === p
                      ? 'border-[var(--tc-accent)] bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                      : 'border-[var(--tc-border)] bg-[var(--tc-surface-muted)]'
                  }`}
                >
                  Of the {p === 'day' ? 'Day' : 'Week'}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={plTitle}
              onChange={(e) => setPlTitle(e.target.value)}
              placeholder="Playlist title (e.g. Late Night Coding)"
              className="tc-input w-full px-3 py-2 text-xs"
              required
            />
            <textarea
              value={plDesc}
              onChange={(e) => setPlDesc(e.target.value)}
              rows={2}
              placeholder="Short vibe note (optional)..."
              className="tc-input w-full px-3 py-2 text-xs resize-none"
            />

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-[var(--tc-muted)]">
                  Songs in playlist ({plTracks.length} / 50)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setMusicTarget('playlist');
                    setMusicOpen(true);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[var(--tc-accent-soft)] text-[11px] font-extrabold text-[var(--tc-accent)] flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add song
                </button>
              </div>
              {plTracks.length === 0 ? (
                <div className="p-3 rounded-xl border border-dashed border-[var(--tc-border)] text-center text-[11px] text-[var(--tc-muted)]">
                  Tap &ldquo;Add song&rdquo; to add multiple songs to this playlist.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {plTracks.map((t, idx) => (
                    <div key={t.trackId} className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[var(--tc-surface-muted)] text-xs">
                      <span className="truncate font-semibold">
                        <span className="text-[var(--tc-muted)] mr-1.5">{idx + 1}.</span>
                        {t.title} — {t.artist}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPlTracks((prev) => prev.filter((x) => x.trackId !== t.trackId))}
                        className="text-[var(--tc-muted)] hover:text-red-400 shrink-0"
                        aria-label="Remove song"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button type="submit" disabled={savingPlaylist} className="tc-btn-primary w-full py-2.5 text-xs font-extrabold">
              {savingPlaylist ? 'Saving...' : editingPlaylistId ? 'Save Playlist Changes' : 'Publish Playlist'}
            </button>
          </form>
        </div>
      )}

      <MusicPickerModal
        open={musicOpen}
        onClose={() => setMusicOpen(false)}
        selectedTrack={musicTarget === 'mood' ? music : null}
        onSelect={(track) => {
          if (musicTarget === 'mood') {
            setMusic(track);
          } else if (track) {
            setPlTracks((prev) => (prev.some((x) => x.trackId === track.trackId) ? prev : [...prev, track]));
          }
        }}
      />

      <ConfirmModal
        open={!!deleteId}
        title="Delete mood?"
        description="Are you sure you want to remove this mood card? This cannot be undone."
        confirmLabel="Delete"
        onCancel={() => setDeleteId(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
