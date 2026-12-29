import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Eye,
  Heart,
  Send,
  Pause,
  Play,
  Volume2,
  VolumeX,
  ChevronLeft,
  ChevronRight,
  Music2,
  Trash2,
  MessageCircle,
} from 'lucide-react';
import type { StoryItem } from '../types';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { buildImageFilterCss, formatRelativeTime, safeUrl } from '../lib/utils';
import { Avatar } from './Avatar';
import { ConfirmModal } from './ConfirmModal';
import { VibeBadge } from './VibeBadge';
import { SponsoredAdCard } from './SponsoredAdCard';
import { useSponsoredAds } from '../hooks/useSponsoredAds';
import { LikesModal } from './LikesModal';

const STORY_DURATION_MS = 8000; // Exact 8 seconds per story, auto-advancing across all stories

export function StoryViewer({
  stories,
  startIndex,
  onClose,
  onStoryUpdated,
  onStoryDeleted,
}: {
  stories: StoryItem[];
  startIndex: number;
  onClose: () => void;
  onStoryUpdated: (updated: StoryItem) => void;
  onStoryDeleted: (id: string) => void;
}) {
  const { user, isAdmin, showToast, openUserProfile, globalMuted, setGlobalMuted, registerStoryViewer, pauseAllMedia, openSongDetails } = useApp();
  const sponsoredAds = useSponsoredAds();
  const [index, setIndex] = useState(startIndex);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [sendingComment, setSendingComment] = useState(false);
  const [showInsights, setShowInsights] = useState(false);
  const [likesOpen, setLikesOpen] = useState(false);
  const [activeAdIdx, setActiveAdIdx] = useState<number | null>(null);
  const advanceCountRef = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const viewedSet = useRef<Set<string>>(new Set());
  const muted = globalMuted;

  // Announce open StoryViewer so all background posts/reels pause & stay silent until closed
  useEffect(() => {
    pauseAllMedia('story-viewer');
    const unregister = registerStoryViewer();
    return () => {
      unregister();
    };
  }, [pauseAllMedia, registerStoryViewer]);

  const story = stories[index];
  const isOwner = !!user && !!story && (story.authorId === user.uid || isAdmin);

  // Per-profile progress lines: if current profile has 2 stories, show exactly 2 lines!
  const authorStories = story ? stories.filter((s) => s.authorId === story.authorId) : [];
  const authorStoryIdx = story ? authorStories.findIndex((s) => s.id === story.id) : 0;
  const totalSeconds = authorStories.length * 8;

  // Record view for non-owner
  useEffect(() => {
    if (!story || !user || story.authorId === user.uid) return;
    if (viewedSet.current.has(story.id)) return;
    viewedSet.current.add(story.id);
    apiFetch<{ viewersCount: number; viewers: StoryItem['viewers'] }>(`/api/stories/${story.id}/view`, {
      method: 'POST',
    })
      .then((res) => onStoryUpdated({ ...story, viewers: res.viewers || story.viewers }))
      .catch(() => {});
  }, [story, user, onStoryUpdated]);

  // Manage attached song audio preview
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (!story?.music?.previewUrl) return;
    const audio = new Audio(story.music.previewUrl);
    audio.loop = true;
    audio.muted = muted;
    audio.volume = 0.65;
    if (!paused && !showInsights) {
      audio.play().catch(() => {});
    }
    audioRef.current = audio;
    return () => {
      audio.pause();
      audioRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story?.id]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = muted;
      if (paused || showInsights || likesOpen || activeAdIdx !== null) audioRef.current.pause();
      else audioRef.current.play().catch(() => {});
    }
    if (videoRef.current) {
      videoRef.current.muted = muted;
      if (paused || showInsights || likesOpen || activeAdIdx !== null) videoRef.current.pause();
      else videoRef.current.play().catch(() => {});
    }
  }, [muted, paused, showInsights, likesOpen, activeAdIdx, story?.id]);

  // 8-second auto-advancing timer per story
  useEffect(() => {
    setProgress(0);
  }, [index]);

  useEffect(() => {
    if (!story || paused || showInsights || likesOpen || activeAdIdx !== null) return;
    const tickMs = 50;
    const increment = (tickMs / STORY_DURATION_MS) * 100;
    const timer = setInterval(() => {
      setProgress((prev) => Math.min(100, prev + increment));
    }, tickMs);
    return () => clearInterval(timer);
  }, [index, paused, showInsights, likesOpen, activeAdIdx, story]);

  const advanceToNext = () => {
    if (index < stories.length - 1) {
      advanceCountRef.current += 1;
      if (sponsoredAds.length > 0 && advanceCountRef.current % 2 === 0) {
        const nextAd = Math.floor(advanceCountRef.current / 2 - 1) % sponsoredAds.length;
        setActiveAdIdx(nextAd);
        return;
      }
      setIndex((i) => i + 1);
      setProgress(0);
    } else {
      onClose();
    }
  };

  useEffect(() => {
    if (progress < 100 || !story || activeAdIdx !== null) return;
    advanceToNext();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress, index, stories.length, story, activeAdIdx]);

  if (!story) return null;

  const goPrev = () => {
    if (index > 0) setIndex((i) => i - 1);
    else setProgress(0);
  };

  const goNext = () => {
    advanceToNext();
  };

  const handleDismissAd = () => {
    setActiveAdIdx(null);
    if (index < stories.length - 1) {
      setIndex((i) => i + 1);
      setProgress(0);
    } else {
      onClose();
    }
  };

  const isStoryLiked = Boolean(user && (story.likedBy || []).includes(user.uid));

  const handleReact = async () => {
    try {
      const res = await apiFetch<{ liked?: boolean; reactionsCount: number; likedBy?: string[] }>(
        `/api/stories/${story.id}/react`,
        { method: 'POST' }
      );
      const nextLikedBy =
        res.likedBy ||
        (() => {
          const s = new Set(story.likedBy || []);
          if (user) {
            if (res.liked === false) s.delete(user.uid);
            else s.add(user.uid);
          }
          return Array.from(s);
        })();
      onStoryUpdated({ ...story, reactionsCount: res.reactionsCount, likedBy: nextLikedBy });
    } catch (err: any) {
      showToast(err?.message || 'Could not react.', 'error');
    }
  };

  const handleComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    setSendingComment(true);
    try {
      const res = await apiFetch<{ comments: StoryItem['comments'] }>(`/api/stories/${story.id}/comment`, {
        method: 'POST',
        body: JSON.stringify({ text: commentText.trim() }),
      });
      onStoryUpdated({ ...story, comments: res.comments || [] });
      setCommentText('');
      showToast('Reply sent to their Messages!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not send comment.', 'error');
    } finally {
      setSendingComment(false);
    }
  };

  const handleDeleteConfirmed = async () => {
    setConfirmDeleteOpen(false);
    try {
      await apiFetch(`/api/stories/${story.id}`, { method: 'DELETE' });
      onStoryDeleted(story.id);
      showToast('Daily Drop deleted.', 'info');
      if (stories.length <= 1) onClose();
      else setIndex((i) => Math.max(0, i - 1));
    } catch (err: any) {
      showToast(err?.message || 'Could not delete Daily Drop.', 'error');
    }
  };

  const overlay = story.textOverlay;
  const overlayBgClass =
    overlay?.bg === 'lime'
      ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] px-3.5 py-1.5 rounded-xl'
      : overlay?.bg === 'dark'
      ? 'bg-black/75 text-white px-3.5 py-1.5 rounded-xl backdrop-blur-md'
      : overlay?.bg === 'light'
      ? 'bg-white/90 text-black px-3.5 py-1.5 rounded-xl'
      : 'drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]';

  return (
    <div className="fixed inset-0 z-[80] bg-black/95 flex items-center justify-center p-0 sm:p-4">
      <div className="relative w-full h-full sm:w-[420px] sm:h-[760px] sm:max-h-[92vh] sm:rounded-3xl overflow-hidden bg-zinc-950 border border-white/10 flex flex-col">
        {/* Background Media */}
        <div
          className="absolute inset-0"
          style={
            story.mediaType === 'text'
              ? { background: story.gradient || 'linear-gradient(135deg, #1a2e05 0%, #65a30d 100%)' }
              : undefined
          }
        >
          {story.mediaType === 'image' && safeUrl(story.mediaUrl) && (
            <img
              src={safeUrl(story.mediaUrl)}
              alt=""
              className="w-full h-full object-cover"
              style={{ filter: buildImageFilterCss(story.imageEdit) }}
            />
          )}
          {story.mediaType === 'video' && safeUrl(story.mediaUrl) && (
            <video
              ref={videoRef}
              src={safeUrl(story.mediaUrl)}
              className="w-full h-full object-cover"
              style={{ filter: buildImageFilterCss(story.imageEdit) }}
              autoPlay
              loop
              muted={muted}
              playsInline
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-transparent to-black/80 pointer-events-none" />
        </div>

        {/* Left / Right Tap Zones */}
        <button
          type="button"
          onClick={goPrev}
          aria-label="Previous story"
          className="absolute left-0 top-20 bottom-24 w-1/3 z-10 cursor-pointer"
        />
        <button
          type="button"
          onClick={goNext}
          aria-label="Next story"
          className="absolute right-0 top-20 bottom-24 w-1/3 z-10 cursor-pointer"
        />

        {/* Desktop Side Arrows */}
        {index > 0 && (
          <button
            type="button"
            onClick={goPrev}
            className="hidden sm:flex absolute left-2 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/50 text-white items-center justify-center hover:bg-black/80"
            aria-label="Previous"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}
        {index < stories.length - 1 && (
          <button
            type="button"
            onClick={goNext}
            className="hidden sm:flex absolute right-2 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/50 text-white items-center justify-center hover:bg-black/80"
            aria-label="Next"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}

        {/* Per-Profile Progress Bars (scales to THIS person's story count × 8s, then moves to next profile) */}
        <div className="relative z-20 px-3 pt-3 space-y-2.5">
          <div className="flex items-center gap-1">
            {authorStories.map((s, idx) => (
              <div key={s.id} className="h-[3px] flex-1 bg-white/30 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[var(--tc-accent)] transition-[width] duration-75"
                  style={{
                    width: idx < authorStoryIdx ? '100%' : idx === authorStoryIdx ? `${progress}%` : '0%',
                  }}
                />
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                openUserProfile(story.authorId);
              }}
              className="flex items-center gap-2.5 min-w-0 text-left"
            >
              <Avatar name={story.authorName} photoUrl={story.authorPhotoUrl} vibeScore={story.authorVibeScore} size={34} ring />
              <div className="min-w-0">
                <div className="flex items-center gap-1 text-xs font-bold text-white truncate">
                  <span className="truncate">{story.authorName}</span>
                  <VibeBadge vibeScore={story.authorVibeScore} isVerified={story.authorIsVerified} size={13} />
                </div>
                <div className="text-[10px] text-white/75 flex items-center gap-1.5">
                  <span>@{story.authorUsername}</span>
                  <span>·</span>
                  <span>{formatRelativeTime(story.createdAt)}</span>
                  <span>·</span>
                  <span className="text-[var(--tc-accent)]">{authorStoryIdx + 1}/{authorStories.length} ({totalSeconds}s)</span>
                </div>
              </div>
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                className="p-1.5 rounded-full bg-black/40 text-white hover:bg-black/70"
                aria-label={paused ? 'Play' : 'Pause'}
              >
                {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </button>
              {story.music?.previewUrl && (
                <button
                  type="button"
                  onClick={() => setGlobalMuted((m) => !m)}
                  className="p-1.5 rounded-full bg-black/40 text-white hover:bg-black/70"
                  aria-label={muted ? 'Unmute' : 'Mute'}
                >
                  {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
              )}
              {isOwner && (
                <button
                  type="button"
                  onClick={() => {
                    setPaused(true);
                    setConfirmDeleteOpen(true);
                  }}
                  className="p-1.5 rounded-full bg-black/40 text-red-300 hover:bg-red-500/40"
                  aria-label="Delete story"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-full bg-black/40 text-white hover:bg-black/70"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {story.dailyDropTheme && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] text-[10px] font-extrabold max-w-full">
                <span>🔥 Daily Drop:</span>
                <span className="truncate">{story.dailyDropTheme}</span>
              </div>
            )}
            {story.music && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setPaused(true);
                  openSongDetails(story.music!, () => onClose());
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/55 hover:bg-black/80 backdrop-blur-md text-[11px] text-white border border-white/15 hover:border-[var(--tc-accent)] transition max-w-full cursor-pointer"
                title="View song details & use in Story, Post, or Reel"
              >
                <Music2 className="w-3 h-3 text-[var(--tc-accent)] shrink-0 tc-disc-spin" />
                <span className="truncate font-medium">
                  {story.music.title} — {story.music.artist}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Center Text / Overlay / Lyrics */}
        <div className="relative z-10 flex-1 pointer-events-none flex items-center justify-center px-6">
          {story.mediaType === 'text' && !overlay?.text && story.caption && (
            <p className="font-display font-bold text-2xl sm:text-3xl text-white text-center leading-snug drop-shadow-lg">
              {story.caption}
            </p>
          )}
          {overlay?.text && (
            <div
              className="absolute max-w-[85%] flex justify-center"
              style={{
                left: `${overlay.xPct ?? 50}%`,
                top: `${overlay.yPct ?? 50}%`,
                transform: 'translate(-50%, -50%)',
              }}
            >
              <span
                className={`font-display font-bold text-center break-words leading-tight ${
                  overlay.animation && overlay.animation !== 'none' ? `tc-anim-${overlay.animation}` : ''
                } ${overlayBgClass}`}
                style={{
                  fontSize: overlay.fontSize
                    ? `${overlay.fontSize}px`
                    : overlay.size === 'sm'
                    ? '16px'
                    : overlay.size === 'lg'
                    ? '32px'
                    : '22px',
                  ...(overlay.bg === 'none' ? { color: overlay.color } : {}),
                }}
              >
                {overlay.text}
              </span>
            </div>
          )}

          {story.includeLyrics && story.lyricsSnippet && (() => {
            const ls = story.lyricsStyle;
            const bgCls =
              ls?.bg === 'lime'
                ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] border-transparent'
                : ls?.bg === 'light'
                ? 'bg-white/90 text-zinc-950 border-white/40'
                : ls?.bg === 'none'
                ? 'bg-transparent border-transparent'
                : 'bg-black/65 backdrop-blur-md border-[var(--tc-accent)]/40';
            const animCls = ls?.animation && ls.animation !== 'none' ? `tc-anim-${ls.animation}` : '';
            return (
              <div
                className="absolute left-4 right-4 flex justify-center"
                style={{
                  top: ls?.yPct != null ? `${ls.yPct}%` : undefined,
                  bottom: ls?.yPct != null ? undefined : '16px',
                  transform: ls?.yPct != null ? 'translateY(-50%)' : undefined,
                }}
              >
                <div className={`px-4 py-2 rounded-2xl border text-center max-w-[92%] ${bgCls} ${animCls}`}>
                  <div
                    className={`text-[9px] uppercase tracking-wider font-extrabold mb-0.5 flex items-center justify-center gap-1 ${
                      ls?.bg === 'lime' || ls?.bg === 'light' ? 'opacity-75' : 'text-[var(--tc-accent)]'
                    }`}
                  >
                    <Music2 className="w-2.5 h-2.5" /> Lyrics
                  </div>
                  <p
                    className={`font-semibold leading-snug whitespace-pre-wrap ${
                      ls?.fontStyle === 'normal' ? 'not-italic' : 'italic'
                    } ${ls?.bg === 'none' ? 'drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]' : ''}`}
                    style={{
                      fontSize: ls?.fontSize ? `${ls.fontSize}px` : undefined,
                      color:
                        ls?.bg === 'lime'
                          ? '#09090b'
                          : ls?.bg === 'light'
                          ? '#09090b'
                          : ls?.color || '#ffffff',
                    }}
                  >
                    “{story.lyricsSnippet}”
                  </p>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Bottom Caption + Owner Views Button + Inline Comment Input */}
        <div className="relative z-20 p-3.5 space-y-2.5">
          {story.caption && (story.mediaType !== 'text' || Boolean(overlay?.text)) && (
            <p className="text-xs text-white/95 bg-black/45 backdrop-blur-sm rounded-xl px-3 py-1.5 break-words">
              {story.caption.split(/(@[a-zA-Z0-9_]+)/g).map((part, i) =>
                part.startsWith('@') ? (
                  <span key={i} className="text-[var(--tc-accent)] font-bold">
                    {part}
                  </span>
                ) : (
                  <React.Fragment key={i}>{part}</React.Fragment>
                )
              )}
            </p>
          )}

          {/* Owner Views Counter & Comments Preview */}
          <div className="flex items-center justify-between text-xs text-white/90">
            <button
              type="button"
              onClick={() => setShowInsights(true)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/50 backdrop-blur-md hover:bg-black/75"
            >
              {isOwner ? (
                <>
                  <Eye className="w-3.5 h-3.5 text-[var(--tc-accent)]" />
                  <span className="font-semibold">{story.viewers?.length || 0} views</span>
                  <span className="text-white/50">·</span>
                </>
              ) : null}
              <MessageCircle className="w-3.5 h-3.5" />
              <span>{story.comments?.length || 0} comments</span>
            </button>

            <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/50 backdrop-blur-md">
              <button
                type="button"
                onClick={handleReact}
                className="flex items-center hover:scale-110 transition-transform"
                aria-label={isStoryLiked ? 'Unlike story' : 'Like story'}
              >
                <Heart
                  className={`w-4 h-4 ${
                    isStoryLiked ? 'fill-[var(--tc-accent)] text-[var(--tc-accent)]' : 'text-white'
                  }`}
                />
              </button>
              <button
                type="button"
                onClick={() => setLikesOpen(true)}
                className="px-1 font-bold hover:text-[var(--tc-accent)] hover:underline"
                title="See who liked this Daily Drop"
              >
                {story.reactionsCount || 0}
              </button>
            </div>
          </div>

          {/* Inline Comment Input directly on story */}
          <form onSubmit={handleComment} className="flex items-center gap-2">
            <input
              type="text"
              value={commentText}
              onFocus={() => setPaused(true)}
              onBlur={() => setPaused(false)}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Add a comment..."
              className="flex-1 bg-white/15 backdrop-blur-md border border-white/25 rounded-full px-4 py-2 text-xs text-white placeholder:text-white/65 focus:outline-none focus:border-[var(--tc-accent)]"
            />
            <button
              type="submit"
              disabled={sendingComment || !commentText.trim()}
              className="w-9 h-9 rounded-full bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] flex items-center justify-center shrink-0 disabled:opacity-50"
              aria-label="Send comment"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>

        {/* Views & Comments Sheet inside Viewer */}
        {showInsights && (
          <div className="absolute inset-0 z-30 bg-black/80 backdrop-blur-md flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
              <h4 className="font-display font-bold text-sm text-white">
                {isOwner ? `Views (${story.viewers?.length || 0}) & Comments` : `Comments (${story.comments?.length || 0})`}
              </h4>
              <button
                type="button"
                onClick={() => setShowInsights(false)}
                className="p-1.5 rounded-full bg-white/10 text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              {isOwner && (
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--tc-accent)] mb-2">
                    Daily Drop Viewers
                  </div>
                  {!story.viewers || story.viewers.length === 0 ? (
                    <p className="text-xs text-white/60">No viewers yet. Your Daily Drop stays live for 24 hours.</p>
                  ) : (
                    <div className="space-y-2">
                      {story.viewers.map((v) => (
                        <div key={v.uid} className="flex items-center justify-between">
                          <div className="flex items-center gap-2.5">
                            <Avatar name={v.displayName} photoUrl={v.photoUrl} size={30} />
                            <div>
                              <div className="text-xs font-semibold text-white">{v.displayName}</div>
                              <div className="text-[10px] text-white/60">@{v.username}</div>
                            </div>
                          </div>
                          <span className="text-[10px] text-white/50">{formatRelativeTime(v.viewedAt)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-white/60 mb-2">
                  Comments
                </div>
                {!story.comments || story.comments.length === 0 ? (
                  <p className="text-xs text-white/60">No comments yet. Be the first to reply.</p>
                ) : (
                  <div className="space-y-2.5">
                    {story.comments.map((c) => (
                      <div key={c.id} className="flex items-start gap-2.5">
                        <Avatar name={c.authorName} photoUrl={c.authorPhotoUrl} size={28} />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-baseline gap-2">
                            <span className="text-xs font-semibold text-white">{c.authorName}</span>
                            <span className="text-[10px] text-white/50">{formatRelativeTime(c.createdAt)}</span>
                          </div>
                          <p className="text-xs text-white/90 break-words">{c.text}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeAdIdx !== null && sponsoredAds[activeAdIdx] && (
          <SponsoredAdCard
            ad={sponsoredAds[activeAdIdx]}
            variant="story"
            onDismiss={handleDismissAd}
          />
        )}
      </div>

      <ConfirmModal
        open={confirmDeleteOpen}
        title="Delete this Daily Drop?"
        description="This Daily Drop will be permanently removed."
        confirmLabel="Delete Daily Drop"
        onConfirm={handleDeleteConfirmed}
        onCancel={() => {
          setConfirmDeleteOpen(false);
          setPaused(false);
        }}
      />
      <LikesModal
        open={likesOpen}
        targetType="story"
        targetId={story.id}
        countHint={story.reactionsCount || 0}
        onClose={() => setLikesOpen(false)}
      />
    </div>
  );
}
