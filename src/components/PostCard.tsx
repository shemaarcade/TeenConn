import React, { useEffect, useRef, useState } from 'react';
import {
  Heart,
  MessageCircle,
  Bookmark,
  Share2,
  Repeat2,
  Flag,
  Trash2,
  Music2,
  Send,
  Plus,
  Volume2,
  VolumeX,
  X,
  PlusCircle,
  MoreVertical,
  CornerDownRight,
} from 'lucide-react';
import type { PostItem, StoryItem, UserProfile } from '../types';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { buildImageFilterCss, formatRelativeTime, safeUrl } from '../lib/utils';
import { Avatar } from './Avatar';
import { ShareModal } from './ShareModal';
import { ConfirmModal } from './ConfirmModal';
import { VibeBadge } from './VibeBadge';
import { LikesModal } from './LikesModal';

// Shared cache so mounted PostCards do not fire N parallel /api/users requests during feed load
let cachedUsersData: UserProfile[] | null = null;
let cachedUsersAt = 0;
let cachedUsersInflight: Promise<UserProfile[]> | null = null;
const USERS_CACHE_TTL_MS = 60_000;

function fetchUsersCached(): Promise<UserProfile[]> {
  if (cachedUsersData && Date.now() - cachedUsersAt < USERS_CACHE_TTL_MS) {
    return Promise.resolve(cachedUsersData);
  }
  if (!cachedUsersInflight) {
    cachedUsersInflight = apiFetch<{ users: UserProfile[] }>('/api/users')
      .then((res) => {
        cachedUsersData = res.users || [];
        cachedUsersAt = Date.now();
        return cachedUsersData;
      })
      .catch(() => cachedUsersData || [])
      .finally(() => {
        cachedUsersInflight = null;
      });
  }
  return cachedUsersInflight;
}

export function PostCard({
  post,
  onUpdated,
  onDeleted,
  onFollowToggle,
  followingSet,
  onStoryAdded,
}: {
  post: PostItem;
  onUpdated?: (p: PostItem) => void;
  onDeleted?: (id: string) => void;
  onFollowToggle?: (uid: string) => void;
  followingSet?: Set<string>;
  onStoryAdded?: (story: StoryItem) => void;
}) {
  const {
    user,
    isAdmin,
    openUserProfile,
    openCreateStoryWithDraft,
    activeStoryAuthorIds,
    openStoryModalForUser,
    setReportTarget,
    showToast,
    globalMuted,
    setGlobalMuted,
    isStoryOpen,
    pauseAllMedia,
    openSongDetails,
  } = useApp();

  const [localPost, setLocalPost] = useState<PostItem>(post);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [longPressMenuOpen, setLongPressMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [authorChoiceOpen, setAuthorChoiceOpen] = useState(false);
  const [likesOpen, setLikesOpen] = useState(false);
  const [heartPop, setHeartPop] = useState(false);

  const [commentInput, setCommentInput] = useState('');
  const [replyingTo, setReplyingTo] = useState<{ id: string; username: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [allUsers, setAllUsers] = useState<UserProfile[]>(() => cachedUsersData || []);
  const [isInView, setIsInView] = useState(false);

  const cardRef = useRef<HTMLElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const inViewRef = useRef<boolean>(false);
  const playTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<number>(0);
  const holdTimerRef = useRef<number | null>(null);
  const holdOriginRef = useRef<{ x: number; y: number } | null>(null);
  const mediaIdRef = useRef<string>(`post-${post.id}-${Math.random().toString(36).slice(2, 7)}`);

  useEffect(() => {
    setLocalPost(post);
  }, [post]);

  // Load users once via shared cache for @mention lookup & clickable mentions
  useEffect(() => {
    if (!commentsOpen && !localPost.content?.includes('@')) return;
    let active = true;
    fetchUsersCached().then((users) => {
      if (active) setAllUsers(users);
    });
    return () => {
      active = false;
    };
  }, [commentsOpen, localPost.content]);

  // Listen for global pause signal (tab change, Story opened, another video started)
  useEffect(() => {
    const onPauseMedia = (ev: Event) => {
      const exceptId = (ev as CustomEvent<{ exceptId?: string }>).detail?.exceptId || '';
      if (exceptId && exceptId === mediaIdRef.current) return;
      if (playTimerRef.current) {
        clearTimeout(playTimerRef.current);
        playTimerRef.current = null;
      }
      if (videoRef.current && !videoRef.current.paused) {
        videoRef.current.pause();
      }
      if (audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
      }
    };
    window.addEventListener('tc-pause-media', onPauseMedia);
    return () => window.removeEventListener('tc-pause-media', onPauseMedia);
  }, []);

  // Immediately pause when a Story viewer opens
  useEffect(() => {
    if (isStoryOpen) {
      if (playTimerRef.current) {
        clearTimeout(playTimerRef.current);
        playTimerRef.current = null;
      }
      videoRef.current?.pause();
      audioRef.current?.pause();
    }
  }, [isStoryOpen]);

  // Lazily create & auto-play attached song/video strictly when card settles in view
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const hasAudio = Boolean(localPost.music?.previewUrl);
    const hasVideo = localPost.mediaType === 'video' && Boolean(localPost.mediaUrl);
    if (!hasAudio && !hasVideo) return;

    const ensureAudio = () => {
      if (!audioRef.current && localPost.music?.previewUrl) {
        const audio = new Audio(localPost.music.previewUrl);
        audio.preload = 'none';
        audio.loop = true;
        audio.volume = 0.5;
        audio.muted = globalMuted;
        audioRef.current = audio;
      }
      return audioRef.current;
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        const visible = entry.isIntersecting && entry.intersectionRatio >= 0.6;
        inViewRef.current = visible;
        setIsInView(visible);

        if (playTimerRef.current) {
          clearTimeout(playTimerRef.current);
          playTimerRef.current = null;
        }

        if (visible && !isStoryOpen) {
          // Wait briefly so rapid scrolling never triggers media decoders mid-swipe
          playTimerRef.current = window.setTimeout(() => {
            if (!inViewRef.current) return;
            const audio = hasAudio ? ensureAudio() : null;
            if (audio || videoRef.current) {
              pauseAllMedia(mediaIdRef.current);
            }
            if (audio) {
              audio.muted = globalMuted;
              audio.play().catch(() => {});
            }
            if (videoRef.current) {
              videoRef.current.muted = globalMuted;
              videoRef.current.play().catch(() => {});
            }
          }, 220);
        } else {
          audioRef.current?.pause();
          videoRef.current?.pause();
        }
      },
      { threshold: [0, 0.6] }
    );
    observer.observe(el);

    return () => {
      observer.disconnect();
      if (playTimerRef.current) {
        clearTimeout(playTimerRef.current);
        playTimerRef.current = null;
      }
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
        audioRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.pause();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localPost.music?.previewUrl, localPost.mediaType, localPost.mediaUrl, isStoryOpen]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.muted = globalMuted;
    if (videoRef.current) videoRef.current.muted = globalMuted;
  }, [globalMuted]);

  const isLiked = !!user && (localPost.likedBy || []).includes(user.uid);
  const isSaved = !!user && (localPost.savedBy || []).includes(user.uid);
  const isOwner = !!user && (localPost.authorId === user.uid || isAdmin);
  const isFollowingAuthor = followingSet?.has(localPost.authorId) ?? false;

  const updatePost = (p: PostItem) => {
    setLocalPost(p);
    onUpdated?.(p);
  };

  const handleLike = async (forceLike = false) => {
    if (forceLike && isLiked) {
      setHeartPop(true);
      setTimeout(() => setHeartPop(false), 750);
      return;
    }
    try {
      const res = await apiFetch<{ liked: boolean; likesCount: number }>(`/api/posts/${localPost.id}/like`, {
        method: 'POST',
      });
      const prevLiked = new Set(localPost.likedBy || []);
      if (user) {
        if (res.liked) prevLiked.add(user.uid);
        else prevLiked.delete(user.uid);
      }
      updatePost({ ...localPost, likesCount: res.likesCount, likedBy: Array.from(prevLiked) });
      if (res.liked) {
        setHeartPop(true);
        setTimeout(() => setHeartPop(false), 750);
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not like post.', 'error');
    }
  };

  const handleSave = async () => {
    try {
      const res = await apiFetch<{ saved: boolean; savesCount: number }>(`/api/posts/${localPost.id}/save`, {
        method: 'POST',
      });
      const prevSaved = new Set(localPost.savedBy || []);
      if (user) {
        if (res.saved) prevSaved.add(user.uid);
        else prevSaved.delete(user.uid);
      }
      updatePost({ ...localPost, savesCount: res.savesCount, savedBy: Array.from(prevSaved) });
      showToast(res.saved ? 'Saved to your collection.' : 'Removed from saved.', 'info');
    } catch (err: any) {
      showToast(err?.message || 'Could not save post.', 'error');
    }
  };

  const handlePutOnStory = () => {
    openCreateStoryWithDraft({
      mediaUrl: localPost.mediaUrl || undefined,
      mediaType: localPost.mediaType === 'none' ? 'none' : localPost.mediaType,
      caption: localPost.content
        ? `@${localPost.authorUsername}: ${localPost.content.slice(0, 140)}`
        : `Shared @${localPost.authorUsername}'s post`,
      imageEdit: localPost.imageEdit || undefined,
      music: localPost.music || null,
    });
    showToast('Opened in Daily Drop Editor! Edit & publish when ready.', 'info');
  };

  const handleAuthorClick = () => {
    if (activeStoryAuthorIds.has(localPost.authorId)) {
      setAuthorChoiceOpen(true);
    } else {
      openUserProfile(localPost.authorId);
    }
  };

  const handleRepost = async () => {
    try {
      const res = await apiFetch<{ post: PostItem; repostsCount: number }>(`/api/posts/${localPost.id}/repost`, {
        method: 'POST',
      });
      showToast('Added to your Reposts tab!', 'success');
      updatePost({ ...localPost, repostsCount: res.repostsCount ?? (localPost.repostsCount || 0) + 1 });
    } catch (err: any) {
      showToast(err?.message || 'Could not repost.', 'error');
    }
  };

  const handleComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentInput.trim()) return;
    setSubmitting(true);
    try {
      const res = await apiFetch<{ comment: NonNullable<PostItem['comments']>[number]; commentsCount: number }>(
        `/api/posts/${localPost.id}/comment`,
        {
          method: 'POST',
          body: JSON.stringify({
            content: commentInput.trim(),
            ...(replyingTo ? { parentId: replyingTo.id } : {}),
          }),
        }
      );
      updatePost({
        ...localPost,
        commentsCount: res.commentsCount,
        comments: [...(localPost.comments || []), res.comment],
      });
      setCommentInput('');
      setReplyingTo(null);
    } catch (err: any) {
      showToast(err?.message || 'Could not post comment.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCommentLike = async (commentId: string) => {
    try {
      const res = await apiFetch<{ liked: boolean; likesCount: number; likedBy: string[] }>(
        `/api/posts/${localPost.id}/comments/${commentId}/like`,
        { method: 'POST' }
      );
      updatePost({
        ...localPost,
        comments: (localPost.comments || []).map((c) =>
          c.id === commentId ? { ...c, likesCount: res.likesCount, likedBy: res.likedBy } : c
        ),
      });
    } catch (err: any) {
      showToast(err?.message || 'Could not like comment.', 'error');
    }
  };

  const handleConfirmedDelete = async () => {
    setConfirmDeleteOpen(false);
    try {
      await apiFetch(`/api/posts/${localPost.id}`, { method: 'DELETE' });
      showToast('Post deleted.', 'info');
      onDeleted?.(localPost.id);
    } catch (err: any) {
      showToast(err?.message || 'Could not delete post.', 'error');
    }
  };

  // Long-press 3 seconds to open Share / Save / Put on Story menu (cancelled immediately when scrolling)
  const startHold = (e: React.PointerEvent) => {
    clearHold();
    holdOriginRef.current = { x: e.clientX, y: e.clientY };
    holdTimerRef.current = window.setTimeout(() => {
      setLongPressMenuOpen(true);
    }, 3000);
  };

  const moveHold = (e: React.PointerEvent) => {
    if (!holdOriginRef.current || !holdTimerRef.current) return;
    if (Math.hypot(e.clientX - holdOriginRef.current.x, e.clientY - holdOriginRef.current.y) > 8) {
      clearHold();
    }
  };

  const clearHold = () => {
    holdOriginRef.current = null;
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  // Double-tap / double-click on media gives a Like with heart pop
  const handleMediaClick = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 320) {
      handleLike(true);
    }
    lastTapRef.current = now;
  };

  const renderMentions = (text: string) => {
    const parts = text.split(/(@[a-zA-Z0-9_]+)/g);
    return parts.map((part, idx) => {
      if (!part.startsWith('@')) return <React.Fragment key={idx}>{part}</React.Fragment>;
      const uname = part.slice(1).toLowerCase();
      const matched = allUsers.find((u) => u.username.toLowerCase() === uname);
      return (
        <button
          key={idx}
          type="button"
          onClick={() => matched && openUserProfile(matched.uid)}
          className="text-[var(--tc-accent)] font-semibold hover:underline"
        >
          {part}
        </button>
      );
    });
  };

  const mentionMatch = commentInput.match(/@([a-zA-Z0-9_]*)$/);
  const mentionSuggestions = mentionMatch
    ? allUsers
        .filter((u) => u.username.toLowerCase().startsWith(mentionMatch[1].toLowerCase()))
        .slice(0, 5)
    : [];

  const mediaUrl = safeUrl(localPost.mediaUrl);
  const hasMedia = localPost.mediaType !== 'none' && !!mediaUrl;

  return (
    <>
      <article
        ref={cardRef}
        onPointerDown={startHold}
        onPointerMove={moveHold}
        onPointerUp={clearHold}
        onPointerLeave={clearHold}
        onPointerCancel={clearHold}
        className="tc-card tc-post-card-perf overflow-hidden touch-pan-y"
      >
        {/* Top Author Row */}
        <div className="flex items-center justify-between gap-2 px-3 py-2 relative">
          <button
            onClick={handleAuthorClick}
            className="flex items-center gap-2 min-w-0 text-left"
          >
            <Avatar
              name={localPost.authorName}
              photoUrl={localPost.authorPhotoUrl}
              vibeScore={localPost.authorVibeScore}
              size={32}
              ring={activeStoryAuthorIds.has(localPost.authorId)}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1">
                <span className="text-xs font-bold truncate">{localPost.authorName}</span>
                <VibeBadge vibeScore={localPost.authorVibeScore} isVerified={localPost.authorIsVerified} size={13} />
                {localPost.kind === 'repost' && (
                  <span className="text-[10px] text-[var(--tc-accent)] font-medium">reposted</span>
                )}
              </div>
              <div className="text-[10px] text-[var(--tc-muted)] flex items-center gap-1 truncate">
                <span>@{localPost.authorUsername}</span>
                <span>·</span>
                <span>{formatRelativeTime(localPost.createdAt)}</span>
                <span>·</span>
                <span className="text-[var(--tc-accent)] font-medium">{localPost.category}</span>
              </div>
            </div>
          </button>

          <div className="flex items-center gap-1.5 relative">
            {user && localPost.authorId !== user.uid && onFollowToggle && (
              <button
                onClick={() => onFollowToggle(localPost.authorId)}
                className={`px-3 py-1 rounded-full text-[11px] font-bold transition-colors ${
                  isFollowingAuthor
                    ? 'bg-[var(--tc-surface-muted)] text-[var(--tc-muted)]'
                    : 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                }`}
              >
                {isFollowingAuthor ? 'Following' : 'Follow'}
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMoreMenuOpen((v) => !v);
              }}
              className="p-1.5 rounded-lg text-[var(--tc-muted)] hover:text-[var(--tc-ink)] hover:bg-[var(--tc-surface-muted)]"
              aria-label="Post options"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {moreMenuOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setMoreMenuOpen(false)} />
                <div className="absolute right-0 top-9 z-40 w-44 tc-card p-1.5 shadow-2xl border border-[var(--tc-border)] space-y-0.5">
                  <button
                    onClick={() => {
                      setMoreMenuOpen(false);
                      handleSave();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium hover:bg-[var(--tc-surface-muted)]"
                  >
                    <Bookmark className="w-3.5 h-3.5 text-[var(--tc-accent)]" />
                    <span>{isSaved ? 'Unsave' : 'Save post'}</span>
                  </button>
                  <button
                    onClick={() => {
                      setMoreMenuOpen(false);
                      handlePutOnStory();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium hover:bg-[var(--tc-surface-muted)]"
                  >
                    <PlusCircle className="w-3.5 h-3.5 text-[var(--tc-accent)]" />
                    <span>Add to Daily Drop</span>
                  </button>
                  <button
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setShareOpen(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium hover:bg-[var(--tc-surface-muted)]"
                  >
                    <Share2 className="w-3.5 h-3.5 text-[var(--tc-accent)]" />
                    <span>Share</span>
                  </button>
                  <button
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setReportTarget({ type: localPost.kind === 'reel' ? 'reel' : 'post', id: localPost.id });
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium hover:bg-[var(--tc-surface-muted)]"
                  >
                    <Flag className="w-3.5 h-3.5 text-amber-400" />
                    <span>Report</span>
                  </button>
                  {isOwner && (
                    <button
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setConfirmDeleteOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-bold text-red-400 hover:bg-red-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete post</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Full-bleed Media with Double-Tap Like + Right Vertical Rail (no standalone Download button) */}
        {hasMedia && (
          <div
            className="relative bg-black overflow-hidden cursor-pointer"
            onClick={handleMediaClick}
            onDoubleClick={() => handleLike(true)}
          >
            {localPost.mediaType === 'image' ? (
              <img
                src={mediaUrl}
                alt=""
                className="w-full max-h-[380px] object-cover"
                style={{ filter: buildImageFilterCss(localPost.imageEdit) }}
                loading="lazy"
                draggable={false}
              />
            ) : (
              <video
                ref={videoRef}
                src={mediaUrl}
                controls
                playsInline
                preload="metadata"
                loop
                muted={globalMuted}
                onPlay={() => pauseAllMedia(mediaIdRef.current)}
                onVolumeChange={(e) => {
                  const v = e.currentTarget;
                  if (!v.muted) {
                    pauseAllMedia(mediaIdRef.current);
                    if (globalMuted) setGlobalMuted(false);
                  }
                }}
                className="w-full max-h-[380px] object-cover"
                style={{ filter: buildImageFilterCss(localPost.imageEdit) }}
              />
            )}

            {/* Big Double-Tap Lime Heart Pop */}
            {heartPop && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-20">
                <Heart className="w-24 h-24 fill-[var(--tc-accent)] text-[var(--tc-accent)] drop-shadow-[0_8px_24px_rgba(163,230,53,0.75)] animate-ping" />
              </div>
            )}

            {/* Auto-play Music Mute/Unmute Toggle */}
            {localPost.music?.previewUrl && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setGlobalMuted((m) => !m);
                }}
                className="absolute top-3 right-3 z-20 p-2 rounded-full bg-black/75 text-white hover:text-[var(--tc-accent)]"
                aria-label={globalMuted ? 'Unmute song' : 'Mute song'}
              >
                {globalMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-[var(--tc-accent)]" />}
              </button>
            )}

            <div className="pointer-events-none absolute inset-y-0 right-0 w-20 bg-gradient-to-l from-black/55 to-transparent" />

            {/* Floating Vertical Action Rail */}
            <div
              className="absolute right-2.5 bottom-3 flex flex-col items-center gap-2.5 text-white z-10"
              onClick={(e) => e.stopPropagation()}
            >
              <button onClick={() => openUserProfile(localPost.authorId)} className="relative mb-0.5">
                <Avatar name={localPost.authorName} photoUrl={localPost.authorPhotoUrl} size={30} />
                {user && localPost.authorId !== user.uid && !isFollowingAuthor && (
                  <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] flex items-center justify-center">
                    <Plus className="w-2.5 h-2.5 stroke-[3]" />
                  </span>
                )}
              </button>

              <div className="flex flex-col items-center gap-0.5">
                <button onClick={() => handleLike(false)} aria-label={isLiked ? 'Unlike' : 'Like'}>
                  <Heart
                    className={`w-5 h-5 drop-shadow ${
                      isLiked ? 'fill-[var(--tc-accent)] text-[var(--tc-accent)]' : 'text-white'
                    }`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => setLikesOpen(true)}
                  className="text-[10px] font-bold drop-shadow hover:text-[var(--tc-accent)] hover:underline"
                  title="See who liked this"
                >
                  {localPost.likesCount || 0}
                </button>
              </div>

              <button onClick={() => setCommentsOpen(true)} className="flex flex-col items-center gap-0.5">
                <MessageCircle className="w-5 h-5 drop-shadow" />
                <span className="text-[10px] font-bold drop-shadow">{localPost.commentsCount || 0}</span>
              </button>

              <button onClick={handleSave} className="flex flex-col items-center gap-0.5">
                <Bookmark
                  className={`w-5 h-5 drop-shadow ${
                    isSaved ? 'fill-[var(--tc-accent)] text-[var(--tc-accent)]' : 'text-white'
                  }`}
                />
                <span className="text-[10px] font-bold drop-shadow">{localPost.savesCount || 0}</span>
              </button>

              <button onClick={() => setShareOpen(true)} className="flex flex-col items-center gap-0.5">
                <Share2 className="w-4 h-4 drop-shadow" />
              </button>

              {localPost.music && (
                <button
                  onClick={() => setGlobalMuted((m) => !m)}
                  className="relative w-8 h-8 rounded-full border-2 border-[var(--tc-accent)] overflow-hidden bg-zinc-900 flex items-center justify-center shadow-lg"
                  title={globalMuted ? 'Unmute song' : 'Mute song'}
                >
                  {localPost.music.artworkUrl ? (
                    <img
                      src={localPost.music.artworkUrl}
                      alt=""
                      className={`w-full h-full object-cover ${isInView && !globalMuted ? 'tc-disc-spin' : ''}`}
                    />
                  ) : (
                    <Music2 className={`w-3.5 h-3.5 text-[var(--tc-accent)] ${isInView && !globalMuted ? 'tc-disc-spin' : ''}`} />
                  )}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Prompt / Caption + Tags + Song strictly BELOW the post */}
        <div className="px-3 py-2 space-y-1.5">
          {localPost.content && (
            <p className="text-xs sm:text-[13px] leading-snug text-[var(--tc-ink)] whitespace-pre-wrap">
              <button
                onClick={() => openUserProfile(localPost.authorId)}
                className="font-bold mr-1.5 hover:text-[var(--tc-accent)]"
              >
                @{localPost.authorUsername}
              </button>
              {renderMentions(localPost.content)}
            </p>
          )}

          {localPost.tags && localPost.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 text-xs text-[var(--tc-accent)] font-medium">
              {localPost.tags.map((tag) => (
                <span key={tag}>#{tag.replace(/^#/, '')}</span>
              ))}
            </div>
          )}

          {localPost.music && (
            <div className="inline-flex items-center gap-1 rounded-full bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] hover:border-[var(--tc-accent)] transition pr-1 max-w-full">
              <button
                type="button"
                onClick={() => openSongDetails(localPost.music!)}
                className="inline-flex items-center gap-2 pl-3 pr-2 py-1 text-xs text-[var(--tc-ink)] hover:text-[var(--tc-accent)] min-w-0"
                title="View song details & use in Story, Post, or Reel"
              >
                <Music2 className={`w-3.5 h-3.5 text-[var(--tc-accent)] shrink-0 ${isInView && !globalMuted ? 'tc-disc-spin' : ''}`} />
                <span className="font-semibold truncate max-w-[175px]">{localPost.music.title}</span>
                <span className="text-[var(--tc-muted)] truncate max-w-[115px]">— {localPost.music.artist}</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setGlobalMuted((m) => !m);
                }}
                className="p-1 rounded-full text-[var(--tc-muted)] hover:text-[var(--tc-accent)] shrink-0"
                aria-label={globalMuted ? 'Unmute song' : 'Mute song'}
                title={globalMuted ? 'Unmute' : 'Mute'}
              >
                {globalMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5 text-[var(--tc-accent)]" />}
              </button>
            </div>
          )}

          {/* Compact Footer Actions (comments open in a clean modal, download moved inside Share) */}
          <div className="flex items-center justify-between pt-1.5 border-t border-[var(--tc-border)] text-[11px] text-[var(--tc-muted)]">
            <div className="flex items-center gap-3.5">
              {!hasMedia && (
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => handleLike(false)}
                    className={`flex items-center hover:text-[var(--tc-accent)] ${
                      isLiked ? 'text-[var(--tc-accent)] font-bold' : ''
                    }`}
                    aria-label={isLiked ? 'Unlike' : 'Like'}
                  >
                    <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-[var(--tc-accent)]' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setLikesOpen(true)}
                    className={`hover:text-[var(--tc-accent)] hover:underline ${
                      isLiked ? 'text-[var(--tc-accent)] font-bold' : ''
                    }`}
                    title="See who liked this"
                  >
                    {localPost.likesCount || 0}
                  </button>
                </div>
              )}
              <button
                onClick={() => setCommentsOpen(true)}
                className="flex items-center gap-1 hover:text-[var(--tc-accent)] font-medium"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>{localPost.commentsCount || 0} comments</span>
              </button>
              <button onClick={handleRepost} className="flex items-center gap-1 hover:text-[var(--tc-accent)]">
                <Repeat2 className="w-3.5 h-3.5" />
                <span>{localPost.repostsCount || 0}</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setShareOpen(true)}
                className="flex items-center gap-1 hover:text-[var(--tc-accent)] font-medium"
                aria-label="Share"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share</span>
              </button>
            </div>
          </div>
        </div>
      </article>

      {/* Clickable Auto-Display Comment Drawer / Modal */}
      {commentsOpen && (
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-sm">
          <div className="tc-card w-full sm:max-w-lg rounded-b-none sm:rounded-3xl max-h-[82vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--tc-border)]">
              <h3 className="font-display font-bold text-base">
                Comments ({localPost.commentsCount || 0})
              </h3>
              <button
                onClick={() => setCommentsOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[var(--tc-surface-muted)]"
                aria-label="Close comments"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {(localPost.comments || []).length === 0 ? (
                <p className="text-center py-8 text-xs text-[var(--tc-muted)]">
                  No comments yet. Mention a friend with @username!
                </p>
              ) : (
                (() => {
                  const all = localPost.comments || [];
                  const roots = all.filter((c) => !c.parentId || !all.some((p) => p.id === c.parentId));
                  const childrenMap = new Map<string, typeof all>();
                  all.forEach((c) => {
                    if (c.parentId && all.some((p) => p.id === c.parentId)) {
                      const arr = childrenMap.get(c.parentId) || [];
                      arr.push(c);
                      childrenMap.set(c.parentId, arr);
                    }
                  });
                  const renderCommentRow = (c: (typeof all)[number], isReply = false) => {
                    const cLiked = !!user && (c.likedBy || []).includes(user.uid);
                    return (
                      <div key={c.id} className={`flex items-start gap-2.5 ${isReply ? 'ml-9 mt-2' : ''}`}>
                        <Avatar name={c.authorName} photoUrl={c.authorPhotoUrl} size={isReply ? 24 : 30} />
                        <div className="flex-1 min-w-0">
                          <div className="bg-[var(--tc-surface-muted)] rounded-2xl px-3.5 py-2">
                            <div className="flex items-baseline justify-between gap-2">
                              <button
                                onClick={() => {
                                  setCommentsOpen(false);
                                  openUserProfile(c.authorId);
                                }}
                                className="text-xs font-bold hover:text-[var(--tc-accent)]"
                              >
                                @{c.authorUsername}
                              </button>
                              <span className="text-[10px] text-[var(--tc-muted)]">{formatRelativeTime(c.createdAt)}</span>
                            </div>
                            <p className="text-xs text-[var(--tc-ink)] break-words mt-0.5">{renderMentions(c.content)}</p>
                          </div>
                          <div className="flex items-center gap-3.5 mt-1 px-2 text-[11px] text-[var(--tc-muted)]">
                            <button
                              type="button"
                              onClick={() => handleCommentLike(c.id)}
                              className={`flex items-center gap-1 font-semibold transition-colors ${
                                cLiked ? 'text-[var(--tc-accent)]' : 'hover:text-[var(--tc-accent)]'
                              }`}
                            >
                              <Heart className={`w-3 h-3 ${cLiked ? 'fill-[var(--tc-accent)]' : ''}`} />
                              <span>{c.likesCount || 0}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReplyingTo({ id: isReply && c.parentId ? c.parentId : c.id, username: c.authorUsername });
                                setCommentInput((prev) => (prev.startsWith(`@${c.authorUsername} `) ? prev : `@${c.authorUsername} `));
                              }}
                              className="flex items-center gap-1 font-semibold hover:text-[var(--tc-accent)]"
                            >
                              <CornerDownRight className="w-3 h-3" />
                              <span>Reply</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  };
                  return roots.map((root) => (
                    <div key={root.id}>
                      {renderCommentRow(root, false)}
                      {(childrenMap.get(root.id) || []).map((reply) => renderCommentRow(reply, true))}
                    </div>
                  ));
                })()
              )}
            </div>

            {mentionSuggestions.length > 0 && (
              <div className="px-4 py-2 border-t border-[var(--tc-border)] bg-[var(--tc-surface-muted)] flex gap-1.5 overflow-x-auto">
                {mentionSuggestions.map((u) => (
                  <button
                    key={u.uid}
                    type="button"
                    onClick={() => setCommentInput((prev) => prev.replace(/@([a-zA-Z0-9_]*)$/, `@${u.username} `))}
                    className="px-2.5 py-1 rounded-full bg-[var(--tc-surface)] border border-[var(--tc-border)] text-[11px] font-semibold whitespace-nowrap hover:border-[var(--tc-accent)]"
                  >
                    @{u.username}
                  </button>
                ))}
              </div>
            )}

            {replyingTo && (
              <div className="px-4 py-1.5 border-t border-[var(--tc-border)] bg-[var(--tc-accent-soft)] flex items-center justify-between text-[11px]">
                <span className="font-semibold text-[var(--tc-accent)]">
                  Replying to @{replyingTo.username}
                </span>
                <button
                  type="button"
                  onClick={() => setReplyingTo(null)}
                  className="text-[var(--tc-muted)] hover:text-[var(--tc-ink)]"
                  aria-label="Cancel reply"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <form onSubmit={handleComment} className="p-3.5 border-t border-[var(--tc-border)] flex items-center gap-2">
              <input
                autoFocus
                type="text"
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder={replyingTo ? `Reply to @${replyingTo.username}...` : 'Write a comment or @mention...'}
                className="tc-input flex-1 px-3.5 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={submitting || !commentInput.trim()}
                className="tc-btn-primary px-3.5 py-2 text-xs font-bold disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Long-Press (3s) Quick Options Sheet */}
      {longPressMenuOpen && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="tc-card w-full max-w-xs p-3 space-y-1 shadow-2xl">
            <div className="flex items-center justify-between px-3 py-1.5 text-xs font-bold text-[var(--tc-muted)]">
              <span>Post options</span>
              <button onClick={() => setLongPressMenuOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <button
              onClick={() => {
                setLongPressMenuOpen(false);
                setShareOpen(true);
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[var(--tc-surface-muted)] text-sm font-medium"
            >
              <Share2 className="w-4 h-4 text-[var(--tc-accent)]" /> Share post
            </button>
            <button
              onClick={() => {
                setLongPressMenuOpen(false);
                handleSave();
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[var(--tc-surface-muted)] text-sm font-medium"
            >
              <Bookmark className="w-4 h-4 text-[var(--tc-accent)]" /> {isSaved ? 'Unsave post' : 'Save post'}
            </button>
            <button
              onClick={() => {
                setLongPressMenuOpen(false);
                handlePutOnStory();
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[var(--tc-surface-muted)] text-sm font-medium"
            >
              <PlusCircle className="w-4 h-4 text-[var(--tc-accent)]" /> Put on your Daily Drop
            </button>
          </div>
        </div>
      )}

      <ShareModal
        open={shareOpen}
        post={localPost}
        isSaved={isSaved}
        onClose={() => setShareOpen(false)}
        onToggleSave={handleSave}
        onPutOnStory={handlePutOnStory}
      />

      <ConfirmModal
        open={confirmDeleteOpen}
        title="Delete this post?"
        description="This will permanently remove your post and its comments from teenConn."
        confirmLabel="Delete post"
        onConfirm={handleConfirmedDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />

      {authorChoiceOpen && (
        <div
          className="fixed inset-0 z-[85] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setAuthorChoiceOpen(false)}
        >
          <div className="tc-card w-full max-w-xs p-4 space-y-2 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="text-xs font-bold text-center text-[var(--tc-muted)]">
              @{localPost.authorUsername} has an active Daily Drop
            </div>
            <button
              onClick={() => {
                setAuthorChoiceOpen(false);
                openStoryModalForUser(localPost.authorId);
              }}
              className="tc-btn-primary w-full py-2.5 text-xs font-extrabold"
            >
              View Daily Drop
            </button>
            <button
              onClick={() => {
                setAuthorChoiceOpen(false);
                openUserProfile(localPost.authorId);
              }}
              className="tc-btn-ghost w-full py-2.5 text-xs font-bold"
            >
              View Profile
            </button>
          </div>
        </div>
      )}
      <LikesModal
        open={likesOpen}
        targetType="post"
        targetId={localPost.id}
        countHint={localPost.likesCount || 0}
        onClose={() => setLikesOpen(false)}
      />
    </>
  );
}
