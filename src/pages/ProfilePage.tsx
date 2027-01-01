import React, { useEffect, useState } from 'react';
import {
  Archive,
  Bookmark,
  Camera,
  Check,
  Edit3,
  ExternalLink,
  Film,
  Grid3x3,
  Heart,
  Layers,
  Link2,
  LogOut,
  MessageCircle,
  Radio,
  Search,
  Sparkles,
  Swords,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { buildImageFilterCss, formatRelativeTime, safeUrl, uploadMediaFile } from '../lib/utils';
import { formatCompactScore, getVibeTier, VIBE_TIERS } from '../lib/vibeTiers';
import type { FaceOffItem, LiveSessionItem, PostItem, StoryItem, UserProfile } from '../types';
import { Avatar } from '../components/Avatar';
import { AvatarCropModal } from '../components/AvatarCropModal';
import { TCLoader } from '../components/TCLoader';
import { VibeBadge } from '../components/VibeBadge';
import { PostCard } from '../components/PostCard';
import { ConfirmModal } from '../components/ConfirmModal';
import { SponsoredAdCard } from '../components/SponsoredAdCard';
import { useSponsoredAds } from '../hooks/useSponsoredAds';

type ProfileTab = 'posts' | 'reels' | 'faceoffs' | 'saved' | 'archive';
type FollowListKind = 'followers' | 'following' | 'mutual' | null;

function normalizeExternalUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function ProfilePage() {
  const {
    user,
    isAdmin,
    activeProfileUid,
    activeStoryAuthorIds,
    openStoryModalForUser,
    refreshProfile,
    setActiveSection,
    openUserProfile,
    openDirectMessage,
    signOut,
    showToast,
  } = useApp();

  const targetUid = activeProfileUid || user?.uid;
  const isMe = !activeProfileUid || activeProfileUid === user?.uid;
  const sponsoredAds = useSponsoredAds();
  const profileAd =
    sponsoredAds.length > 0 && targetUid
      ? sponsoredAds[targetUid.charCodeAt(targetUid.length - 1) % sponsoredAds.length]
      : null;

  const [viewed, setViewed] = useState<(UserProfile & { isFollowing?: boolean }) | null>(null);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [faceoffs, setFaceoffs] = useState<FaceOffItem[]>([]);
  const [archivedStories, setArchivedStories] = useState<StoryItem[]>([]);
  const [tab, setTab] = useState<ProfileTab>('posts');
  const [editing, setEditing] = useState(false);

  // Edit form fields
  const [editName, setEditName] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editLink, setEditLink] = useState('');
  const [editPrivate, setEditPrivate] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  // Followers / Following modal
  const [followModal, setFollowModal] = useState<FollowListKind>(null);
  const [followUsers, setFollowUsers] = useState<Array<UserProfile & { isFollowing?: boolean }>>([]);
  const [followLoading, setFollowLoading] = useState(false);
  const [followSearch, setFollowSearch] = useState('');

  // Delete / Sign Out confirmation warnings
  const [confirmDelete, setConfirmDelete] = useState<{ kind: 'faceoff'; id: string; label: string } | null>(null);
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  // Avatar choice popover when user has active stories
  const [showAvatarChoice, setShowAvatarChoice] = useState(false);
  // Avatar crop/edit modal file
  const [cropFile, setCropFile] = useState<File | null>(null);
  // Opened post/reel modal from 3-column square grid
  const [selectedPostModal, setSelectedPostModal] = useState<PostItem | null>(null);
  // vibeScore Milestone Card popover (opened ONLY on click)
  const [showVibeCard, setShowVibeCard] = useState(false);
  const [activeLiveSession, setActiveLiveSession] = useState<LiveSessionItem | null>(null);

  useEffect(() => {
    if (!targetUid) return;
    setTab('posts');
    setActiveLiveSession(null);
    if (isMe) {
      apiFetch<{ stories: StoryItem[] }>('/api/stories/archive')
        .then((res) => setArchivedStories(res.stories || []))
        .catch(() => setArchivedStories([]));
    } else {
      setArchivedStories([]);
    }
    setEditing(false);
    setFollowModal(null);
    setShowAvatarChoice(false);
    Promise.all([
      apiFetch<{ user: UserProfile & { isFollowing?: boolean } }>(`/api/users/${targetUid}`),
      apiFetch<{ posts: PostItem[] }>('/api/posts'),
      apiFetch<{ faceoffs: FaceOffItem[] }>('/api/faceoffs').catch(() => ({ faceoffs: [] })),
      apiFetch<{ session: LiveSessionItem | null }>(`/api/live-sessions/active-by-user/${targetUid}`).catch(() => ({
        session: null,
      })),
    ])
      .then(([uRes, pRes, fRes, lRes]) => {
        setViewed(uRes.user);
        setPosts(pRes.posts || []);
        setFaceoffs((fRes.faceoffs || []).filter((f) => f.authorId === targetUid));
        setActiveLiveSession(lRes?.session || null);
        setEditName(uRes.user.displayName || '');
        setEditBio(uRes.user.bio || '');
        setEditLocation(uRes.user.broadLocation || '');
        setEditLink(uRes.user.link || '');
        setEditPrivate(Boolean(uRes.user.isPrivate));
      })
      .catch(() => {});
  }, [targetUid]);

  const openFollowModal = async (kind: 'followers' | 'following' | 'mutual') => {
    if (!viewed) return;
    setFollowModal(kind);
    setFollowSearch('');
    setFollowLoading(true);
    try {
      const res = await apiFetch<{ users: Array<UserProfile & { isFollowing?: boolean }> }>(
        `/api/users/${viewed.uid}/${kind}`
      );
      setFollowUsers(res.users || []);
    } catch {
      setFollowUsers([]);
      showToast(`Could not load ${kind}.`, 'error');
    } finally {
      setFollowLoading(false);
    }
  };

  const handleFollowModalToggle = async (uid: string) => {
    try {
      const res = await apiFetch<{ following: boolean; followersCount: number }>(`/api/users/${uid}/follow`, {
        method: 'POST',
      });
      setFollowUsers((prev) => prev.map((u) => (u.uid === uid ? { ...u, isFollowing: res.following } : u)));
      if (isMe && followModal === 'following') {
        setViewed((prev) =>
          prev
            ? {
                ...prev,
                followingCount: Math.max(0, (prev.followingCount || 0) + (res.following ? 1 : -1)),
              }
            : prev
        );
      }
      if (viewed && uid === viewed.uid) {
        setViewed((prev) =>
          prev ? { ...prev, isFollowing: res.following, followersCount: res.followersCount } : prev
        );
      }
    } catch {
      // ignore
    }
  };

  const handlePhotoUpload = async (file: File) => {
    try {
      const res = await uploadMediaFile(file);
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ photoUrl: res.url }),
      });
      await refreshProfile();
      setViewed((prev) => (prev ? { ...prev, photoUrl: res.url } : prev));
      setPosts((prev) =>
        prev.map((p) => ({
          ...p,
          authorPhotoUrl: p.authorId === targetUid ? res.url : p.authorPhotoUrl,
          comments: (p.comments || []).map((c) =>
            c.authorId === targetUid ? { ...c, authorPhotoUrl: res.url } : c
          ),
        }))
      );
      setFaceoffs((prev) =>
        prev.map((f) => (f.authorId === targetUid ? { ...f, authorPhotoUrl: res.url } : f))
      );
      showToast('Profile photo updated everywhere!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Upload failed.', 'error');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    const normalizedLink = normalizeExternalUrl(editLink);
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: editName.trim(),
          bio: editBio.trim(),
          broadLocation: editLocation.trim(),
          link: normalizedLink,
          isPrivate: editPrivate,
        }),
      });
      setViewed(res.user);
      setEditLink(res.user.link || '');
      await refreshProfile();
      setEditing(false);
      showToast('Profile updated!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not update profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleFollow = async () => {
    if (!viewed) return;
    try {
      const res = await apiFetch<{ following: boolean; followersCount: number }>(`/api/users/${viewed.uid}/follow`, {
        method: 'POST',
      });
      setViewed((prev) =>
        prev ? { ...prev, isFollowing: res.following, followersCount: res.followersCount } : prev
      );
    } catch {
      // ignore
    }
  };

  const handleConfirmedDelete = async () => {
    if (!confirmDelete) return;
    try {
      await apiFetch(`/api/faceoffs/${confirmDelete.id}`, { method: 'DELETE' });
      setFaceoffs((prev) => prev.filter((f) => f.id !== confirmDelete.id));
      showToast('Face-Off deleted.', 'info');
    } catch (err: any) {
      showToast(err?.message || 'Delete failed.', 'error');
    } finally {
      setConfirmDelete(null);
    }
  };

  if (!viewed) {
    return <div className="max-w-3xl mx-auto tc-card h-64 animate-pulse" />;
  }

  const userPosts = posts.filter((p) => p.authorId === viewed.uid && p.kind !== 'reel');
  const userReels = posts.filter((p) => p.authorId === viewed.uid && p.kind === 'reel');
  const savedPosts = posts.filter((p) => (p.savedBy || []).includes(viewed.uid));
  const hasActiveStory = activeStoryAuthorIds.has(viewed.uid);

  const vibeScore = viewed.vibeScore || 0;
  const currentTier = getVibeTier(vibeScore);
  const progressPct = currentTier.nextScore
    ? Math.min(
        100,
        Math.max(4, Math.round(((vibeScore - currentTier.minScore) / (currentTier.nextScore - currentTier.minScore)) * 100))
      )
    : 100;
  const profileLinkHref = safeUrl(viewed.link ? normalizeExternalUrl(viewed.link) : undefined);

  const filteredFollowUsers = followUsers.filter((u) => {
    const q = followSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.displayName.toLowerCase().includes(q) ||
      u.username.toLowerCase().includes(q) ||
      (u.broadLocation || '').toLowerCase().includes(q)
    );
  });

  const tabs: Array<{ id: ProfileTab; label: string; icon: React.ReactNode; count: number; show: boolean }> = [
    { id: 'posts', label: 'Posts', icon: <Grid3x3 className="w-5 h-5" />, count: userPosts.length, show: true },
    { id: 'reels', label: 'Reels', icon: <Film className="w-5 h-5" />, count: userReels.length, show: true },
    { id: 'faceoffs', label: 'Face-Offs', icon: <Swords className="w-5 h-5" />, count: faceoffs.length, show: true },
    { id: 'saved', label: 'Saved', icon: <Bookmark className="w-5 h-5" />, count: savedPosts.length, show: isMe },
    { id: 'archive', label: 'Archive', icon: <Archive className="w-5 h-5" />, count: archivedStories.length, show: isMe },
  ];

  const renderSquareGrid = (items: PostItem[], emptyText: string) => {
    if (items.length === 0) {
      return (
        <div className="tc-card p-10 text-center text-xs text-[var(--tc-muted)]">
          {emptyText}
        </div>
      );
    }
    return (
      <div className="grid grid-cols-3 gap-[2px] rounded-xl overflow-hidden bg-[var(--tc-border)]/40">
        {items.map((p) => {
          const isVideo = p.mediaType === 'video' && Boolean(p.mediaUrl);
          const isImage = p.mediaType === 'image' && Boolean(p.mediaUrl);
          const isReel = p.kind === 'reel' || isVideo;
          const isMultiOrRepost = p.kind === 'repost' || (!isReel && Boolean(p.originalPostId));
          const imgFilter = p.imageEdit ? buildImageFilterCss(p.imageEdit) : undefined;

          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedPostModal(p)}
              className="relative aspect-square w-full bg-[#1a1c18] overflow-hidden group focus:outline-none text-left"
              aria-label={p.content ? p.content.slice(0, 60) : 'Open post'}
            >
              {isImage ? (
                <img
                  src={p.mediaUrl}
                  alt={p.content || 'Post'}
                  loading="lazy"
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  style={imgFilter ? { filter: imgFilter } : undefined}
                />
              ) : isVideo ? (
                <video
                  src={p.mediaUrl}
                  muted
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
              ) : (
                <div className="w-full h-full p-2.5 sm:p-4 flex flex-col justify-center items-center text-center bg-gradient-to-br from-[#232720] via-[#191b16] to-[#121410]">
                  <p className="text-[11px] sm:text-xs font-semibold text-white/90 line-clamp-4 leading-snug break-words">
                    {p.content || p.category || 'Post'}
                  </p>
                </div>
              )}

              {/* Subtle top-right corner indicator icon matching reference */}
              {isReel ? (
                <span className="absolute top-2 right-2 text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]">
                  <Film className="w-4 h-4" strokeWidth={2.2} />
                </span>
              ) : isMultiOrRepost || (!isImage && !isVideo) ? (
                <span className="absolute top-2 right-2 text-white/90 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]">
                  <Layers className="w-4 h-4" strokeWidth={2.2} />
                </span>
              ) : null}

              {/* Hover stats scrim */}
              <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4 text-white text-xs font-extrabold">
                <span className="inline-flex items-center gap-1">
                  <Heart className="w-4 h-4 fill-white" /> {p.likesCount || 0}
                </span>
                <span className="inline-flex items-center gap-1">
                  <MessageCircle className="w-4 h-4 fill-white" /> {p.commentsCount || 0}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Profile Header Card */}
      <div className="tc-card p-6 relative overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="relative w-fit">
            <button
              type="button"
              onClick={() => {
                if (hasActiveStory) setShowAvatarChoice((v) => !v);
              }}
              className={`block ${hasActiveStory ? 'cursor-pointer' : 'cursor-default'}`}
              title={hasActiveStory ? 'View story or profile' : viewed.displayName}
            >
              <Avatar
                name={viewed.displayName}
                photoUrl={viewed.photoUrl}
                size={88}
                ring={hasActiveStory || vibeScore >= 1000}
                vibeScore={vibeScore}
                isOnline={viewed.isOnline}
                showBirthdayHat={Boolean(viewed.isBirthday)}
              />
            </button>

            {showAvatarChoice && hasActiveStory && (
              <div className="absolute left-0 top-full mt-2 z-30 w-44 rounded-2xl bg-[var(--tc-surface)] border border-[var(--tc-border)] shadow-2xl p-1.5 space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowAvatarChoice(false);
                    openStoryModalForUser(viewed.uid);
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl text-xs font-bold hover:bg-[var(--tc-accent-soft)] text-[var(--tc-accent)] transition"
                >
                  View Daily Drop
                </button>
                <button
                  type="button"
                  onClick={() => setShowAvatarChoice(false)}
                  className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold hover:bg-[var(--tc-surface-muted)] transition"
                >
                  Stay on Profile
                </button>
              </div>
            )}

            {isMe && (
              <>
                <label
                  className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] flex items-center justify-center cursor-pointer shadow-lg border-2 border-[var(--tc-surface)] hover:scale-105 transition"
                  title="Change photo"
                >
                  <Camera className="w-4 h-4" />
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) setCropFile(f);
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="absolute -top-1 -right-1 w-7 h-7 rounded-full bg-[var(--tc-surface)] border border-[var(--tc-accent)] text-[var(--tc-accent)] flex items-center justify-center shadow hover:bg-[var(--tc-accent)] hover:text-[var(--tc-accent-ink)] transition"
                  title="Edit profile"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-extrabold">{viewed.displayName}</h1>
              <VibeBadge vibeScore={vibeScore} isVerified={viewed.isVerified} size={16} showLabel />
              {activeLiveSession && (
                <button
                  type="button"
                  onClick={() => {
                    try {
                      sessionStorage.setItem('tc_open_live_room_id', activeLiveSession.id);
                    } catch {
                      // ignore
                    }
                    setActiveSection('live');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-red-500 text-white text-[10px] font-extrabold uppercase tracking-wider hover:bg-red-600 transition"
                >
                  <Radio className="w-3 h-3 animate-pulse" /> LIVE · Watch
                </button>
              )}
            </div>
            <div className="text-xs text-[var(--tc-muted)]">
              @{viewed.username}
              {viewed.broadLocation ? ` · ${viewed.broadLocation}` : ''}
              {viewed.isPrivate ? ' · Private' : ''}
              {viewed.isOnline && <span className="text-[var(--tc-accent)] font-semibold"> · Active now</span>}
            </div>
            {viewed.bio && <p className="text-sm mt-2 leading-relaxed">{viewed.bio}</p>}

            {profileLinkHref && (
              <a
                href={profileLinkHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 mt-2 text-xs font-bold text-[var(--tc-accent)] hover:underline break-all"
              >
                <Link2 className="w-3.5 h-3.5 shrink-0" />
                <span>{viewed.link?.replace(/^https?:\/\//i, '')}</span>
                <ExternalLink className="w-3 h-3 shrink-0 opacity-75" />
              </a>
            )}

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mt-3 text-xs">
              <span>
                <strong>{userPosts.length + userReels.length}</strong> posts
              </span>
              <button
                type="button"
                onClick={() => openFollowModal('followers')}
                className="hover:text-[var(--tc-accent)] transition underline-offset-2 hover:underline"
              >
                <strong>{viewed.followersCount || 0}</strong> followers
              </button>
              <button
                type="button"
                onClick={() => openFollowModal('following')}
                className="hover:text-[var(--tc-accent)] transition underline-offset-2 hover:underline"
              >
                <strong>{viewed.followingCount || 0}</strong> following
              </button>
              <button
                type="button"
                onClick={() => setShowVibeCard((v) => !v)}
                className="font-extrabold inline-flex items-center gap-1 hover:underline underline-offset-2 focus:outline-none cursor-pointer"
                style={{ color: currentTier.color }}
                aria-expanded={showVibeCard}
                title="Click to view vibeScore Milestone Card"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>vibeScore {formatCompactScore(vibeScore)}</span>
              </button>
            </div>

            {!isMe && (
              <div className="mt-2.5 flex items-center gap-2">
                {(viewed.mutualFriendsPreview || []).length > 0 && (
                  <div className="flex -space-x-2">
                    {(viewed.mutualFriendsPreview || []).map((mf) => (
                      <div key={mf.uid} className="rounded-full ring-2 ring-[var(--tc-surface)]">
                        <Avatar name={mf.displayName} photoUrl={mf.photoUrl} size={20} />
                      </div>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => openFollowModal('mutual')}
                  className="text-[11px] font-semibold text-[var(--tc-muted)] hover:text-[var(--tc-accent)] transition inline-flex items-center gap-1"
                >
                  <Users className="w-3.5 h-3.5 text-[var(--tc-accent)]" />
                  <span>
                    <strong className="text-[var(--tc-ink)]">{viewed.mutualFriendsCount || 0}</strong>{' '}
                    mutual {(viewed.mutualFriendsCount || 0) === 1 ? 'friend' : 'friends'}
                  </span>
                </button>
                {viewed.followsYou && (
                  <span className="text-[10px] font-bold text-[var(--tc-accent)] bg-[var(--tc-accent-soft)] px-2 py-0.5 rounded-full">
                    Follows you
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {isMe ? (
              <>
                <button
                  onClick={() => setActiveSection('friends')}
                  className="tc-btn-ghost px-3.5 py-2 text-xs font-bold flex items-center gap-1.5"
                >
                  <Users className="w-3.5 h-3.5 text-[var(--tc-accent)]" /> Contacts
                </button>
                <button
                  onClick={() => setConfirmSignOut(true)}
                  className="tc-btn-ghost px-3 py-2 text-xs font-bold flex items-center gap-1.5 text-red-400 hover:bg-red-500/10"
                  title="Sign out"
                >
                  <LogOut className="w-4 h-4" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={handleFollow}
                  className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                    viewed.isFollowing
                      ? 'bg-[var(--tc-surface-muted)] text-[var(--tc-muted)] border border-[var(--tc-border)]'
                      : 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                  }`}
                >
                  {viewed.isFollowing ? <Check className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
                  {viewed.isFollowing ? 'Following' : 'Follow'}
                </button>
                <button
                  onClick={() => openDirectMessage({ uid: viewed.uid, displayName: viewed.displayName })}
                  className="tc-btn-ghost px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border border-[var(--tc-accent)]/40 text-[var(--tc-ink)] hover:bg-[var(--tc-accent)]/15"
                >
                  <MessageCircle className="w-4 h-4 text-[var(--tc-accent)]" />
                  Message
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Click-only Floating vibeScore Milestone Card */}
      {showVibeCard && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
          onClick={() => setShowVibeCard(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl p-4 sm:p-5 border border-white/25 shadow-2xl relative overflow-hidden"
            style={{ background: currentTier.gradient }}
          >
            <button
              type="button"
              onClick={() => setShowVibeCard(false)}
              className="absolute top-3 right-3 p-1.5 rounded-full bg-black/35 text-white hover:bg-black/60"
              aria-label="Close milestone card"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="flex flex-wrap items-center justify-between gap-3 pr-8">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-white/90">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>vibeScore Milestone Card</span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-display text-xl font-extrabold text-white">{currentTier.label}</span>
                  <span className="text-xs font-extrabold text-white/90">{vibeScore.toLocaleString()} pts</span>
                </div>
                <p className="text-[11px] text-white/85">{currentTier.description}</p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap mt-3">
              {VIBE_TIERS.filter((t) => t.minScore > 0).map((tier) => {
                const unlocked = vibeScore >= tier.minScore;
                return (
                  <div
                    key={tier.id}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold border ${
                      unlocked
                        ? 'bg-black/45 border-white/40 text-white'
                        : 'bg-black/20 border-white/10 text-white/45'
                    }`}
                    title={`${tier.label} unlocked at ${tier.badgeText}`}
                  >
                    {tier.badgeText}
                  </div>
                );
              })}
            </div>

            <div className="mt-3 space-y-1">
              <div className="flex items-center justify-between text-[10px] font-bold text-white/85">
                <span>
                  {currentTier.nextScore
                    ? `Progress to ${formatCompactScore(currentTier.nextScore)}`
                    : 'Max legend tier reached'}
                </span>
                <span>{progressPct}%</span>
              </div>
              <div className="h-2 rounded-full bg-black/35 overflow-hidden">
                <div
                  className="h-full rounded-full bg-white transition-all duration-500"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Clean Icon Tabs matching reference layout */}
      <div className="grid border-t border-b border-[var(--tc-border)]" style={{ gridTemplateColumns: `repeat(${tabs.filter((t) => t.show).length}, minmax(0, 1fr))` }}>
        {tabs
          .filter((t) => t.show)
          .map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              title={`${item.label} (${item.count})`}
              aria-label={`${item.label} (${item.count})`}
              className={`flex items-center justify-center gap-1.5 py-3 text-xs font-bold border-b-2 transition ${
                tab === item.id
                  ? 'border-[var(--tc-ink)] text-[var(--tc-ink)]'
                  : 'border-transparent text-[var(--tc-muted)] hover:text-[var(--tc-ink)]'
              }`}
            >
              {item.icon}
              <span className="hidden sm:inline">{item.label}</span>
            </button>
          ))}
      </div>

      {/* Tab Content */}
      {tab === 'posts' && (
        <div className="space-y-4">
          {renderSquareGrid(userPosts, 'No posts published yet.')}
          {profileAd && <SponsoredAdCard ad={profileAd} variant="compact" />}
        </div>
      )}

      {tab === 'reels' && renderSquareGrid(userReels, 'No reels shared yet.')}

      {tab === 'faceoffs' && (
        faceoffs.length === 0 ? (
          <div className="tc-card p-10 text-center text-xs text-[var(--tc-muted)]">
            No Face-Offs created yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {faceoffs.map((fo) => {
              const canDelete = user && (fo.authorId === user.uid || isAdmin);
              const total = fo.totalVotes || 0;
              return (
                <div key={fo.id} className="tc-card p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--tc-accent)]">
                        {fo.category} · {fo.status}
                      </span>
                      <h3 className="font-display font-bold text-sm mt-0.5">{fo.question}</h3>
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete({ kind: 'faceoff', id: fo.id, label: 'this Face-Off' })}
                        className="p-1.5 rounded-lg text-[var(--tc-muted)] hover:text-red-400 hover:bg-red-500/10"
                        title="Delete Face-Off"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {fo.options.map((opt) => {
                      const votes = fo.voteCounts?.[opt.id] || 0;
                      const pct = total > 0 ? Math.round((votes / total) * 100) : 0;
                      return (
                        <div
                          key={opt.id}
                          className="relative overflow-hidden rounded-xl border border-[var(--tc-border)] bg-[var(--tc-surface-muted)] px-3 py-2 text-xs"
                        >
                          <div
                            className="absolute inset-y-0 left-0 bg-[var(--tc-accent)]/20"
                            style={{ width: `${pct}%` }}
                          />
                          <div className="relative flex items-center justify-between gap-2">
                            <span className="font-semibold truncate">{opt.label}</span>
                            <span className="text-[11px] font-bold text-[var(--tc-accent)]">
                              {pct}% ({votes})
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-[var(--tc-muted)]">
                    <span>{total} total votes</span>
                    <span>{formatRelativeTime(fo.createdAt)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      {tab === 'saved' && isMe && renderSquareGrid(savedPosts, 'No saved posts yet. Open the triple-dot menu or Share to save posts here.')}

      {tab === 'archive' && isMe && (
        archivedStories.length === 0 ? (
          <div className="tc-card p-10 text-center space-y-2">
            <Archive className="w-7 h-7 mx-auto text-[var(--tc-muted)]" />
            <div className="text-xs font-bold">Your Story Archive is empty</div>
            <p className="text-[11px] text-[var(--tc-muted)]">
              After 24 hours, your Daily Drops automatically move here privately where only you can view them.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {archivedStories.map((st) => (
              <div
                key={st.id}
                className="relative aspect-[9/14] rounded-2xl overflow-hidden border border-[var(--tc-border)] bg-gradient-to-br from-[#131d0a] to-black flex flex-col justify-between p-3"
              >
                {st.mediaUrl && st.mediaType === 'image' && (
                  <img
                    src={safeUrl(st.mediaUrl)}
                    alt={st.caption || 'Archived story'}
                    className="absolute inset-0 w-full h-full object-cover opacity-85"
                  />
                )}
                {st.mediaUrl && st.mediaType === 'video' && (
                  <video
                    src={safeUrl(st.mediaUrl)}
                    className="absolute inset-0 w-full h-full object-cover opacity-85"
                    muted
                  />
                )}
                <div className="relative z-10 flex items-center justify-between gap-1">
                  <span className="px-2 py-0.5 rounded-full bg-black/65 text-[10px] font-bold text-white">
                    {new Date(st.createdAt).toLocaleDateString()}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await apiFetch(`/api/stories/${st.id}`, { method: 'DELETE' });
                        setArchivedStories((prev) => prev.filter((x) => x.id !== st.id));
                        showToast('Archived story deleted.', 'info');
                      } catch {
                        showToast('Could not delete archived story.', 'error');
                      }
                    }}
                    className="p-1.5 rounded-full bg-black/65 text-red-400 hover:bg-red-500/25"
                    title="Delete archived story"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
                <div className="relative z-10 bg-black/60 backdrop-blur-sm rounded-xl p-2 text-[11px] text-white space-y-0.5">
                  {st.caption && <div className="line-clamp-2 font-medium">{st.caption}</div>}
                  <div className="text-[10px] text-zinc-300">
                    {st.reactionsCount || 0} likes · {(st.viewers || []).length} views
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {/* Floating Edit Profile Modal */}
      {editing && isMe && (
        <div
          className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setEditing(false)}
        >
          <div
            className="w-full max-w-md tc-card p-6 space-y-4 shadow-2xl border border-[var(--tc-accent)]/35"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] flex items-center justify-center">
                  <Edit3 className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="font-display font-extrabold text-base leading-tight">Edit Profile</h2>
                  <p className="text-[11px] text-[var(--tc-muted)]">@{viewed.username}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="p-1.5 rounded-full hover:bg-[var(--tc-surface-muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-[var(--tc-muted)] block mb-1">Nickname</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Your display name"
                  className="tc-input w-full px-3.5 py-2.5 text-xs"
                  required
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-[var(--tc-muted)] block mb-1">City / Region</label>
                <input
                  type="text"
                  value={editLocation}
                  onChange={(e) => setEditLocation(e.target.value)}
                  placeholder="Where are you based?"
                  className="tc-input w-full px-3.5 py-2.5 text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-[var(--tc-muted)] block mb-1">Website / Social Link</label>
                <input
                  type="text"
                  value={editLink}
                  onChange={(e) => setEditLink(e.target.value)}
                  placeholder="https://your-site.com"
                  className="tc-input w-full px-3.5 py-2.5 text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-[var(--tc-muted)] block mb-1">Bio</label>
                <textarea
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  rows={3}
                  placeholder="Tell people about your vibe..."
                  className="tc-input w-full px-3.5 py-2.5 text-xs resize-none"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-[var(--tc-muted)] pt-1">
                <input
                  type="checkbox"
                  checked={editPrivate}
                  onChange={(e) => setEditPrivate(e.target.checked)}
                  className="accent-[var(--tc-accent)]"
                />
                Private account (only followers see full activity)
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="tc-btn-ghost px-4 py-2 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="tc-btn-primary px-5 py-2 text-xs font-extrabold disabled:opacity-60"
                >
                  {savingProfile ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Followers / Following Modal */}
      {followModal && (
        <div
          className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setFollowModal(null)}
        >
          <div
            className="w-full max-w-md tc-card p-5 space-y-3 max-h-[80vh] flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display font-extrabold text-base capitalize">
                {followModal === 'mutual' ? 'Mutual Friends' : followModal} ({followUsers.length})
              </h2>
              <button
                type="button"
                onClick={() => setFollowModal(null)}
                className="p-1.5 rounded-full hover:bg-[var(--tc-surface-muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--tc-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={followSearch}
                onChange={(e) => setFollowSearch(e.target.value)}
                placeholder={`Auto-search ${followModal}...`}
                className="tc-input w-full pl-9 pr-3 py-2 text-xs"
              />
            </div>

            <div className="overflow-y-auto flex-1 space-y-2 pr-1">
              {followLoading ? (
                <div className="py-8 flex justify-center"><TCLoader size="sm" label="Loading..." /></div>
              ) : filteredFollowUsers.length === 0 ? (
                <div className="py-8 text-center text-xs text-[var(--tc-muted)]">
                  No {followModal} found.
                </div>
              ) : (
                filteredFollowUsers.map((u) => {
                  const isSelf = u.uid === user?.uid;
                  return (
                    <div
                      key={u.uid}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setFollowModal(null);
                          openUserProfile(u.uid);
                        }}
                        className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                      >
                        <Avatar
                          name={u.displayName}
                          photoUrl={u.photoUrl}
                          size={38}
                          vibeScore={u.vibeScore}
                          isOnline={u.isOnline}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1">
                            <span className="text-xs font-bold truncate">{u.displayName}</span>
                            <VibeBadge vibeScore={u.vibeScore} isVerified={u.isVerified} size={13} />
                          </div>
                          <div className="text-[11px] text-[var(--tc-muted)] truncate">@{u.username}</div>
                        </div>
                      </button>

                      {!isSelf && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setFollowModal(null);
                              openDirectMessage({ uid: u.uid, displayName: u.displayName });
                            }}
                            className="p-1.5 rounded-xl border border-[var(--tc-border)] hover:border-[var(--tc-accent)] text-[var(--tc-accent)]"
                            title="Message"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleFollowModalToggle(u.uid)}
                            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold ${
                              u.isFollowing
                                ? 'bg-[var(--tc-surface)] text-[var(--tc-muted)] border border-[var(--tc-border)]'
                                : 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                            }`}
                          >
                            {u.isFollowing ? 'Following' : 'Follow'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Warning */}
      <ConfirmModal
        open={!!confirmDelete}
        title="Delete confirmation"
        description={`Are you sure you want to permanently delete ${confirmDelete?.label || 'this item'}? This action cannot be undone.`}
        confirmLabel="Delete"
        onCancel={() => setConfirmDelete(null)}
        onConfirm={handleConfirmedDelete}
      />

      {/* Sign Out Warning */}
      <ConfirmModal
        open={confirmSignOut}
        title="Sign out of teenConn?"
        description="You will need to log back in with your username, email, or phone number to access your account."
        confirmLabel="Sign Out"
        onCancel={() => setConfirmSignOut(false)}
        onConfirm={() => {
          setConfirmSignOut(false);
          signOut();
        }}
      />

      {/* Profile Photo Crop, Edit & Position Modal */}
      {cropFile && (
        <AvatarCropModal
          file={cropFile}
          onCancel={() => setCropFile(null)}
          onSave={async (croppedFile) => {
            await handlePhotoUpload(croppedFile);
            setCropFile(null);
          }}
        />
      )}

      {/* Selected Post / Reel Modal from Square Grid */}
      {selectedPostModal && (
        <div
          className="fixed inset-0 z-[85] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
          onClick={() => setSelectedPostModal(null)}
        >
          <div
            className="relative w-full max-w-xl my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSelectedPostModal(null)}
              className="absolute -top-10 right-0 p-2 rounded-full bg-black/70 border border-white/20 text-white hover:bg-black transition"
              aria-label="Close post"
            >
              <X className="w-4 h-4" />
            </button>
            <PostCard
              post={posts.find((p) => p.id === selectedPostModal.id) || selectedPostModal}
              onUpdated={(updated) => {
                setPosts((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
                setSelectedPostModal(updated);
              }}
              onDeleted={(id) => {
                setPosts((prev) => prev.filter((x) => x.id !== id));
                setSelectedPostModal(null);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
