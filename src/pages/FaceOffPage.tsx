import React, { useEffect, useRef, useState } from 'react';
import { Swords, Plus, Upload, X, Check, Pencil, Trash2, Users, Music2, Play, Pause } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { CATEGORIES, formatRelativeTime, safeUrl, uploadMediaFile } from '../lib/utils';
import type { FaceOffItem, MusicTrackInfo } from '../types';
import { Avatar } from '../components/Avatar';
import { ConfirmModal } from '../components/ConfirmModal';
import { TCLoader } from '../components/TCLoader';
import { MusicPickerModal } from '../components/MusicPickerModal';

export function FaceOffPage() {
  const { user, isAdmin, showToast, openUserProfile, openSongDetails, pauseAllMedia, activeSection } = useApp();
  const [items, setItems] = useState<FaceOffItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  const [question, setQuestion] = useState('');
  const [category, setCategory] = useState<string>(CATEGORIES[2]);
  const [optALabel, setOptALabel] = useState('');
  const [optBLabel, setOptBLabel] = useState('');
  const [optAImg, setOptAImg] = useState('');
  const [optBImg, setOptBImg] = useState('');
  const [createMusic, setCreateMusic] = useState<MusicTrackInfo | null>(null);
  const [uploadingAudioTarget, setUploadingAudioTarget] = useState<'create' | 'edit' | null>(null);
  const [musicPickerTarget, setMusicPickerTarget] = useState<'create' | 'edit' | null>(null);
  const [creating, setCreating] = useState(false);

  // Playback state for Face-Off attached songs
  const [playingFoId, setPlayingFoId] = useState<string | null>(null);
  const foAudioRef = useRef<HTMLAudioElement | null>(null);

  // Edit / Delete / Voters modals
  const [editing, setEditing] = useState<FaceOffItem | null>(null);
  const [editQuestion, setEditQuestion] = useState('');
  const [editCategory, setEditCategory] = useState<string>(CATEGORIES[2]);
  const [editOptA, setEditOptA] = useState('');
  const [editOptB, setEditOptB] = useState('');
  const [editOptAImg, setEditOptAImg] = useState('');
  const [editOptBImg, setEditOptBImg] = useState('');
  const [editMusic, setEditMusic] = useState<MusicTrackInfo | null>(null);
  const [uploadingEditSide, setUploadingEditSide] = useState<'a' | 'b' | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [votersModal, setVotersModal] = useState<FaceOffItem | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ faceoffs: FaceOffItem[] }>('/api/faceoffs');
      setItems(data.faceoffs || []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  const stopFaceOffAudio = () => {
    if (foAudioRef.current) {
      foAudioRef.current.pause();
      foAudioRef.current = null;
    }
    setPlayingFoId(null);
  };

  useEffect(() => {
    load();
    const onPauseMedia = (ev: Event) => {
      const exceptId = (ev as CustomEvent<{ exceptId?: string }>).detail?.exceptId || '';
      if (exceptId.startsWith('faceoff-')) return;
      stopFaceOffAudio();
    };
    const onVisibility = () => {
      if (document.hidden) stopFaceOffAudio();
    };
    const onBlur = () => {
      stopFaceOffAudio();
    };
    window.addEventListener('tc-pause-media', onPauseMedia);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('tc-pause-media', onPauseMedia);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
      stopFaceOffAudio();
    };
  }, []);

  // Pause Face-Off song whenever user switches section/tab
  useEffect(() => {
    if (activeSection !== 'faceoff') {
      stopFaceOffAudio();
    }
  }, [activeSection]);

  const toggleFaceOffAudio = (fo: FaceOffItem) => {
    const preview = safeUrl(fo.music?.previewUrl);
    if (!preview) return;
    if (playingFoId === fo.id && foAudioRef.current) {
      foAudioRef.current.pause();
      foAudioRef.current = null;
      setPlayingFoId(null);
      return;
    }
    if (foAudioRef.current) {
      foAudioRef.current.pause();
      foAudioRef.current = null;
    }
    pauseAllMedia(`faceoff-${fo.id}`);
    const audio = new Audio(preview);
    audio.volume = 0.7;
    audio.loop = true;
    audio.play().catch(() => setPlayingFoId(null));
    foAudioRef.current = audio;
    setPlayingFoId(fo.id);
  };

  const uploadSide = async (file: File, side: 'a' | 'b') => {
    try {
      const res = await uploadMediaFile(file);
      if (side === 'a') setOptAImg(res.url);
      else setOptBImg(res.url);
      showToast(`Photo ${side.toUpperCase()} uploaded!`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Upload failed.', 'error');
    }
  };

  const uploadAudioFile = async (file: File, target: 'create' | 'edit') => {
    setUploadingAudioTarget(target);
    try {
      const res = await uploadMediaFile(file);
      const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Uploaded Song';
      const track: MusicTrackInfo = {
        trackId: `upload_${Date.now()}`,
        title: cleanName.slice(0, 80),
        artist: user?.displayName ? `${user.displayName} (Uploaded)` : 'Uploaded Audio',
        previewUrl: res.url,
      };
      if (target === 'create') setCreateMusic(track);
      else setEditMusic(track);
      showToast(`Song "${track.title}" uploaded!`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Audio upload failed.', 'error');
    } finally {
      setUploadingAudioTarget(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || !optALabel.trim() || !optBLabel.trim()) {
      showToast('Add a question and both options A & B.', 'error');
      return;
    }
    setCreating(true);
    try {
      const res = await apiFetch<{ faceoff: FaceOffItem }>('/api/faceoffs', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'classic',
          question: question.trim(),
          category,
          options: [
            { id: 'a', label: optALabel.trim(), mediaUrl: optAImg || undefined },
            { id: 'b', label: optBLabel.trim(), mediaUrl: optBImg || undefined },
          ],
          music: createMusic || null,
        }),
      });
      setItems((prev) => [res.faceoff, ...prev]);
      setQuestion('');
      setOptALabel('');
      setOptBLabel('');
      setOptAImg('');
      setOptBImg('');
      setCreateMusic(null);
      setShowCreate(false);
      showToast('Face-Off is live!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not create Face-Off.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const openEdit = (fo: FaceOffItem) => {
    stopFaceOffAudio();
    setEditing(fo);
    setEditQuestion(fo.question);
    setEditCategory(fo.category || CATEGORIES[2]);
    setEditOptA(fo.options[0]?.label || '');
    setEditOptB(fo.options[1]?.label || '');
    setEditOptAImg(fo.options[0]?.mediaUrl || '');
    setEditOptBImg(fo.options[1]?.mediaUrl || '');
    setEditMusic(fo.music || null);
  };

  const uploadEditSide = async (file: File, side: 'a' | 'b') => {
    setUploadingEditSide(side);
    try {
      const res = await uploadMediaFile(file);
      if (side === 'a') setEditOptAImg(res.url);
      else setEditOptBImg(res.url);
      showToast(`Option ${side.toUpperCase()} image updated!`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Upload failed.', 'error');
    } finally {
      setUploadingEditSide(null);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSavingEdit(true);
    try {
      const updatedOptions = editing.options.map((opt, idx) => ({
        ...opt,
        label: idx === 0 ? editOptA.trim() || opt.label : idx === 1 ? editOptB.trim() || opt.label : opt.label,
        mediaUrl: idx === 0 ? editOptAImg || '' : idx === 1 ? editOptBImg || '' : opt.mediaUrl || '',
      }));
      const res = await apiFetch<{ faceoff: FaceOffItem }>(`/api/faceoffs/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          question: editQuestion.trim(),
          category: editCategory,
          options: updatedOptions,
          music: editMusic || null,
        }),
      });
      setItems((prev) => prev.map((f) => (f.id === res.faceoff.id ? res.faceoff : f)));
      setEditing(null);
      showToast('Face-Off updated!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not update Face-Off.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteId) return;
    try {
      await apiFetch(`/api/faceoffs/${deleteId}`, { method: 'DELETE' });
      setItems((prev) => prev.filter((f) => f.id !== deleteId));
      showToast('Face-Off removed.', 'info');
    } catch (err: any) {
      showToast(err?.message || 'Could not delete Face-Off.', 'error');
    } finally {
      setDeleteId(null);
    }
  };

  const handleVote = async (faceoffId: string, optionId: string) => {
    stopFaceOffAudio();
    try {
      const res = await apiFetch<{ faceoff: FaceOffItem }>(`/api/faceoffs/${faceoffId}/vote`, {
        method: 'POST',
        body: JSON.stringify({ optionId }),
      });
      setItems((prev) => prev.map((f) => (f.id === res.faceoff.id ? res.faceoff : f)));
      showToast('Vote counted!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not vote.', 'error');
    }
  };

  return (
    <div className="max-w-xl mx-auto space-y-4">
      {/* Compact Vibrant Split Yellow / Orange Showdown Header */}
      <div
        className="relative rounded-2xl overflow-hidden p-4 shadow-lg border border-black/10"
        style={{
          background: 'linear-gradient(90deg, #facc15 0%, #f5b700 50%, #f97316 50%, #ea580c 100%)',
        }}
      >
        <div className="relative z-10 flex items-center justify-between gap-3 flex-wrap">
          <div className="space-y-0.5">
            <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/80 text-white text-[10px] font-extrabold uppercase tracking-wider">
              <Swords className="w-3 h-3 text-[#facc15]" /> Face-Off Showdown
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-extrabold text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)] uppercase tracking-tight">
              Pick A or B
            </h1>
            <p className="text-[11px] font-bold text-white/95 drop-shadow-[0_1px_3px_rgba(0,0,0,0.35)]">
              Two hype looks, tracks, or takes — one vote per member.
            </p>
          </div>
          <button
            onClick={() => setShowCreate((v) => !v)}
            className="px-3.5 py-2 rounded-xl bg-zinc-950 text-white hover:bg-zinc-900 text-xs font-extrabold flex items-center gap-1.5 shadow-lg transition"
          >
            {showCreate ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5 text-[#facc15]" />}
            {showCreate ? 'Close' : 'New Face-Off'}
          </button>
        </div>
      </div>

      {showCreate && (
        <form onSubmit={handleCreate} className="tc-card p-5 space-y-4">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Who nailed the outfit? Which track hits harder?"
            className="tc-input w-full px-3.5 py-2.5 text-sm font-medium"
            required
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(['a', 'b'] as const).map((side) => {
              const label = side === 'a' ? optALabel : optBLabel;
              const setLabel = side === 'a' ? setOptALabel : setOptBLabel;
              const img = side === 'a' ? optAImg : optBImg;
              return (
                <div
                  key={side}
                  className="p-3 rounded-2xl space-y-2.5 border border-black/15"
                  style={{
                    background:
                      side === 'a'
                        ? 'linear-gradient(135deg, rgba(250,204,21,0.22) 0%, rgba(234,179,8,0.12) 100%)'
                        : 'linear-gradient(135deg, rgba(249,115,22,0.24) 0%, rgba(234,88,12,0.14) 100%)',
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span className="w-7 h-7 rounded-full bg-zinc-950 text-white text-xs font-extrabold flex items-center justify-center uppercase shadow">
                      {side}
                    </span>
                    <label className="text-[11px] font-bold text-white cursor-pointer flex items-center gap-1 hover:text-[#facc15]">
                      <Upload className="w-3.5 h-3.5" /> Photo
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => e.target.files?.[0] && uploadSide(e.target.files[0], side)}
                      />
                    </label>
                  </div>
                  {img && (
                    <div className="relative">
                      <img src={img} alt="" className="w-full h-28 object-cover rounded-xl" />
                      <button
                        type="button"
                        onClick={() => (side === 'a' ? setOptAImg('') : setOptBImg(''))}
                        className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/75 text-white hover:bg-red-600"
                        title="Remove photo"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                  <input
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder={`Option ${side.toUpperCase()} label`}
                    className="tc-input w-full px-3 py-2 text-xs"
                    required
                  />
                </div>
              );
            })}
          </div>

          {/* Optional Song (Search library or upload custom audio file) */}
          <div className="rounded-2xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--tc-ink)]">
                <Music2 className="w-3.5 h-3.5 text-[var(--tc-accent)]" /> Soundtrack (Optional)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMusicPickerTarget('create')}
                  className="px-2.5 py-1 rounded-xl bg-[var(--tc-surface)] border border-[var(--tc-border)] hover:border-[var(--tc-accent)] text-[11px] font-bold"
                >
                  Search Song
                </button>
                <label className="px-2.5 py-1 rounded-xl bg-[var(--tc-surface)] border border-[var(--tc-border)] hover:border-[var(--tc-accent)] text-[11px] font-bold cursor-pointer inline-flex items-center gap-1">
                  <Upload className="w-3 h-3 text-[var(--tc-accent)]" />
                  <span>{uploadingAudioTarget === 'create' ? 'Uploading...' : 'Upload Audio'}</span>
                  <input
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) uploadAudioFile(f, 'create');
                    }}
                  />
                </label>
              </div>
            </div>
            {createMusic && (
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[var(--tc-surface)] border border-[var(--tc-accent)]/40 text-xs">
                <div className="min-w-0 truncate">
                  <span className="font-bold text-[var(--tc-accent)]">{createMusic.title}</span>
                  <span className="text-[var(--tc-muted)]"> — {createMusic.artist}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setCreateMusic(null)}
                  className="p-0.5 text-[var(--tc-muted)] hover:text-red-400"
                  aria-label="Remove song"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-3">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="tc-input px-3 py-2 text-xs"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={creating || uploadingAudioTarget === 'create'}
              className="tc-btn-primary px-5 py-2 text-xs font-bold disabled:opacity-60"
            >
              {creating ? 'Launching...' : 'Launch Face-Off'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="py-16 flex justify-center">
          <TCLoader label="Loading Face-Offs..." />
        </div>
      ) : items.length === 0 ? (
        <div className="tc-card p-10 text-center text-xs text-[var(--tc-muted)]">
          No Face-Offs yet. Start the first A vs B showdown above!
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((fo) => {
            const myVote = user ? fo.votes?.[user.uid] : undefined;
            const total = fo.totalVotes || 0;
            const canManage = !!user && (fo.authorId === user.uid || isAdmin);
            const voterCount = fo.voters?.length || total;
            return (
              <div
                key={fo.id}
                className="rounded-2xl overflow-hidden shadow-xl border border-black/15"
                style={{
                  background: 'linear-gradient(90deg, #facc15 0%, #eab308 50%, #f97316 50%, #ea580c 100%)',
                }}
              >
                {/* Compact Author bar + Edit / Delete / Voters controls */}
                <div className="flex items-center justify-between gap-2 px-3 py-2 bg-black/20 backdrop-blur-[2px]">
                  <button
                    onClick={() => openUserProfile(fo.authorId)}
                    className="flex items-center gap-2 text-left min-w-0"
                  >
                    <Avatar name={fo.authorName} photoUrl={fo.authorPhotoUrl} size={28} />
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-white drop-shadow truncate">{fo.authorName}</div>
                      <div className="text-[10px] font-semibold text-white/90 drop-shadow truncate">
                        @{fo.authorUsername} · {formatRelativeTime(fo.createdAt)} · {fo.category}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        stopFaceOffAudio();
                        setVotersModal(fo);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-950/85 hover:bg-zinc-950 text-[10px] font-extrabold text-[#facc15]"
                      title="See who voted"
                    >
                      <Users className="w-3 h-3" />
                      <span>{voterCount} votes</span>
                    </button>
                    {canManage && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEdit(fo)}
                          className="p-1.5 rounded-full bg-zinc-950/75 text-white hover:bg-zinc-950 hover:text-[var(--tc-accent)]"
                          title="Edit Face-Off"
                          aria-label="Edit Face-Off"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteId(fo.id)}
                          className="p-1.5 rounded-full bg-zinc-950/75 text-red-300 hover:bg-red-600 hover:text-white"
                          title="Delete Face-Off"
                          aria-label="Delete Face-Off"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Compact Side-by-Side A vs B Cards inside Yellow | Orange Split */}
                <div className="grid grid-cols-2 gap-2.5 px-3 pt-2.5 pb-3">
                  {fo.options.slice(0, 2).map((opt, idx) => {
                    const count = fo.voteCounts?.[opt.id] || 0;
                    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                    const isPicked = myVote === opt.id;
                    const letter = idx === 0 ? 'A' : 'B';
                    const img = safeUrl(opt.mediaUrl);

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleVote(fo.id, opt.id)}
                        className={`relative rounded-xl overflow-hidden min-h-[150px] sm:min-h-[190px] flex flex-col justify-end text-left transition-transform active:scale-[0.99] shadow-lg border-2 ${
                          isPicked ? 'border-zinc-950 ring-2 ring-white' : 'border-white/90 hover:scale-[1.01]'
                        }`}
                      >
                        {img ? (
                          <img src={img} alt={opt.label} className="absolute inset-0 w-full h-full object-cover" />
                        ) : (
                          <div
                            className="absolute inset-0"
                            style={{
                              background:
                                idx === 0
                                  ? 'linear-gradient(155deg, #0284c7 0%, #ea580c 100%)'
                                  : 'linear-gradient(155deg, #facc15 0%, #dc2626 100%)',
                            }}
                          />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />

                        <span
                          className={`absolute bottom-11 left-1/2 -translate-x-1/2 w-9 h-9 rounded-full font-display font-extrabold text-sm flex items-center justify-center shadow-xl ${
                            isPicked
                              ? 'bg-[#a3e635] text-zinc-950 ring-2 ring-white'
                              : 'bg-zinc-900/95 text-white border border-white/25'
                          }`}
                        >
                          {isPicked ? <Check className="w-4 h-4 stroke-[3]" /> : letter}
                        </span>

                        <div className="relative z-10 p-2 space-y-0.5">
                          <div className="text-[11px] sm:text-xs font-extrabold text-white drop-shadow truncate text-center">
                            {opt.label}
                          </div>
                          {myVote && (
                            <div className="space-y-0.5">
                              <div className="flex justify-between text-[10px] font-extrabold text-[#facc15] drop-shadow">
                                <span>{pct}%</span>
                                <span>{count}</span>
                              </div>
                              <div className="h-1 rounded-full bg-white/30 overflow-hidden">
                                <div className="h-full bg-[#facc15] transition-all" style={{ width: `${pct}%` }} />
                              </div>
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Compact High-contrast White Bottom Caption Bar + Voter Preview */}
                <div className="relative px-3 pt-4 pb-2.5 mx-3 mb-2.5 rounded-t-xl bg-white text-zinc-950 text-center shadow">
                  <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 w-7 h-7 rounded-full bg-zinc-950 text-white text-xs font-extrabold flex items-center justify-center shadow">
                    ↓
                  </span>
                  <h3 className="font-display font-extrabold text-sm sm:text-base tracking-tight uppercase leading-tight">
                    {fo.question}
                  </h3>
                  {fo.music && (
                    <div className="mt-1.5 flex items-center justify-center">
                      <div className="inline-flex items-center gap-1 rounded-full bg-zinc-950 text-white pl-1 pr-2.5 py-0.5 text-[10px] font-bold shadow max-w-full">
                        {fo.music.previewUrl && (
                          <button
                            type="button"
                            onClick={() => toggleFaceOffAudio(fo)}
                            className="w-5 h-5 rounded-full bg-[#a3e635] text-zinc-950 flex items-center justify-center shrink-0"
                            aria-label={playingFoId === fo.id ? 'Pause song' : 'Play song'}
                          >
                            {playingFoId === fo.id ? (
                              <Pause className="w-2.5 h-2.5 fill-current" />
                            ) : (
                              <Play className="w-2.5 h-2.5 fill-current ml-0.5" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (playingFoId === fo.id) {
                              foAudioRef.current?.pause();
                              setPlayingFoId(null);
                            }
                            openSongDetails(fo.music!);
                          }}
                          className="inline-flex items-center gap-1 truncate hover:text-[#a3e635] transition pl-1"
                          title="View song details & use in Story, Post, or Reel"
                        >
                          <Music2 className={`w-3 h-3 text-[#a3e635] shrink-0 ${playingFoId === fo.id ? 'tc-disc-spin' : ''}`} />
                          <span className="truncate max-w-[140px]">{fo.music.title}</span>
                          <span className="text-white/60 truncate max-w-[90px]">— {fo.music.artist}</span>
                        </button>
                      </div>
                    </div>
                  )}
                  {fo.voters && fo.voters.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        stopFaceOffAudio();
                        setVotersModal(fo);
                      }}
                      className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-zinc-700 hover:text-zinc-950 underline-offset-2 hover:underline"
                    >
                      <Users className="w-3 h-3" />
                      Voted by @{fo.voters[0].username}
                      {fo.voters.length > 1 ? ` and ${fo.voters.length - 1} other${fo.voters.length - 1 === 1 ? '' : 's'}` : ''}
                    </button>
                  ) : !myVote ? (
                    <p className="text-[10px] font-semibold text-zinc-600 mt-0.5">
                      Tap A or B above to lock in your vote
                    </p>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Face-Off Modal */}
      {editing && (
        <div
          className="fixed inset-0 z-[90] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setEditing(null)}
        >
          <form
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
            className="tc-card w-full max-w-md p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Edit Face-Off</h3>
              <button type="button" onClick={() => setEditing(null)} className="p-1 rounded-lg hover:bg-[var(--tc-surface-muted)]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={editQuestion}
              onChange={(e) => setEditQuestion(e.target.value)}
              className="tc-input w-full px-3.5 py-2.5 text-sm"
              required
            />
            <div className="grid grid-cols-2 gap-2.5">
              {(['a', 'b'] as const).map((side) => {
                const labelVal = side === 'a' ? editOptA : editOptB;
                const setLabelVal = side === 'a' ? setEditOptA : setEditOptB;
                const imgVal = side === 'a' ? editOptAImg : editOptBImg;
                const setImgVal = side === 'a' ? setEditOptAImg : setEditOptBImg;
                const isUp = uploadingEditSide === side;
                return (
                  <div
                    key={side}
                    className="p-2.5 rounded-2xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="w-6 h-6 rounded-full bg-zinc-950 text-white text-[11px] font-extrabold flex items-center justify-center uppercase">
                        {side}
                      </span>
                      <label className="text-[10px] font-bold text-[var(--tc-accent)] cursor-pointer flex items-center gap-1 hover:underline">
                        <Upload className="w-3 h-3" />
                        {isUp ? 'Uploading...' : imgVal ? 'Change' : 'Photo'}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) uploadEditSide(f, side);
                          }}
                        />
                      </label>
                    </div>
                    {imgVal ? (
                      <div className="relative">
                        <img
                          src={safeUrl(imgVal)}
                          alt={`Option ${side.toUpperCase()}`}
                          className="w-full h-24 object-cover rounded-xl"
                        />
                        <button
                          type="button"
                          onClick={() => setImgVal('')}
                          className="absolute top-1 right-1 p-1 rounded-full bg-black/75 text-white hover:bg-red-600"
                          title="Remove photo"
                          aria-label={`Remove option ${side.toUpperCase()} photo`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <label className="h-24 rounded-xl border border-dashed border-[var(--tc-border)] flex flex-col items-center justify-center gap-1 text-[10px] text-[var(--tc-muted)] cursor-pointer hover:border-[var(--tc-accent)] hover:text-[var(--tc-ink)] transition">
                        <Upload className="w-4 h-4" />
                        <span>{isUp ? 'Uploading...' : 'Add photo'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) uploadEditSide(f, side);
                          }}
                        />
                      </label>
                    )}
                    <input
                      type="text"
                      value={labelVal}
                      onChange={(e) => setLabelVal(e.target.value)}
                      placeholder={`Option ${side.toUpperCase()}`}
                      className="tc-input w-full px-2.5 py-1.5 text-xs"
                      required
                    />
                  </div>
                );
              })}
            </div>
            {/* Edit Song (Search or Upload Audio) */}
            <div className="rounded-2xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] p-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold">
                  <Music2 className="w-3.5 h-3.5 text-[var(--tc-accent)]" /> Song
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setMusicPickerTarget('edit')}
                    className="px-2 py-1 rounded-lg bg-[var(--tc-surface)] border border-[var(--tc-border)] hover:border-[var(--tc-accent)] text-[10px] font-bold"
                  >
                    {editMusic ? 'Change Song' : 'Search Song'}
                  </button>
                  <label className="px-2 py-1 rounded-lg bg-[var(--tc-surface)] border border-[var(--tc-border)] hover:border-[var(--tc-accent)] text-[10px] font-bold cursor-pointer inline-flex items-center gap-1">
                    <Upload className="w-3 h-3 text-[var(--tc-accent)]" />
                    <span>{uploadingAudioTarget === 'edit' ? 'Uploading...' : 'Upload Audio'}</span>
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) uploadAudioFile(f, 'edit');
                      }}
                    />
                  </label>
                </div>
              </div>
              {editMusic && (
                <div className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-xl bg-[var(--tc-surface)] border border-[var(--tc-accent)]/35 text-[11px]">
                  <span className="truncate">
                    <strong className="text-[var(--tc-accent)]">{editMusic.title}</strong> — {editMusic.artist}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditMusic(null)}
                    className="p-0.5 text-[var(--tc-muted)] hover:text-red-400"
                    aria-label="Remove song"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
            <select
              value={editCategory}
              onChange={(e) => setEditCategory(e.target.value)}
              className="tc-input w-full px-3 py-2 text-xs"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(null)} className="tc-btn-ghost px-4 py-2 text-xs font-bold">
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit || uploadingEditSide !== null || uploadingAudioTarget === 'edit'}
                className="tc-btn-primary px-5 py-2 text-xs font-bold disabled:opacity-60"
              >
                {savingEdit ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Voters List Modal (grouped by Option A & B) */}
      {votersModal && (
        <div
          className="fixed inset-0 z-[90] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setVotersModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="tc-card w-full max-w-md max-h-[80vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--tc-border)]">
              <h3 className="font-display font-bold text-base">Who Voted ({votersModal.voters?.length || 0})</h3>
              <button type="button" onClick={() => setVotersModal(null)} className="p-1 rounded-lg hover:bg-[var(--tc-surface-muted)]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {votersModal.options.slice(0, 2).map((opt, idx) => {
                const list = (votersModal.voters || []).filter((v) => v.optionId === opt.id);
                return (
                  <div key={opt.id} className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-[var(--tc-accent)]">
                        Option {idx === 0 ? 'A' : 'B'}: {opt.label}
                      </span>
                      <span className="text-[var(--tc-muted)]">{list.length}</span>
                    </div>
                    {list.length === 0 ? (
                      <p className="text-[11px] text-[var(--tc-muted)]">No votes yet.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {list.map((v) => (
                          <button
                            key={v.uid}
                            type="button"
                            onClick={() => {
                              setVotersModal(null);
                              openUserProfile(v.uid);
                            }}
                            className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-[var(--tc-surface-muted)] text-left"
                          >
                            <Avatar name={v.displayName} photoUrl={v.photoUrl} size={30} />
                            <div className="min-w-0">
                              <div className="text-xs font-bold truncate">{v.displayName}</div>
                              <div className="text-[11px] text-[var(--tc-muted)] truncate">@{v.username}</div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={!!deleteId}
        title="Delete this Face-Off?"
        description="This showdown and all its votes will be permanently removed."
        confirmLabel="Delete Face-Off"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteId(null)}
      />

      <MusicPickerModal
        open={musicPickerTarget !== null}
        onClose={() => setMusicPickerTarget(null)}
        selectedTrack={musicPickerTarget === 'edit' ? editMusic : createMusic}
        onSelect={(track) => {
          if (musicPickerTarget === 'edit') setEditMusic(track);
          else setCreateMusic(track);
          setMusicPickerTarget(null);
        }}
      />
    </div>
  );
}
