import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Radio, Sparkles, RefreshCw, Flame, Users, Compass } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import type { CommunityItem, PostItem, StoryItem, UserProfile } from '../types';
import { Avatar } from '../components/Avatar';
import { PostCard } from '../components/PostCard';
import { StoryViewer } from '../components/StoryViewer';

interface StoryGroup {
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorPhotoUrl?: string;
  stories: StoryItem[];
}

export function HomePage() {
  const { user, setActiveSection, openUserProfile, openCreateStoryWithDraft, showToast, t } = useApp();
  const [tab, setTab] = useState<'foryou' | 'trending' | 'following'>('foryou');
  const [forYouPosts, setForYouPosts] = useState<PostItem[]>([]);
  const [trendingPosts, setTrendingPosts] = useState<PostItem[]>([]);
  const [followingPosts, setFollowingPosts] = useState<PostItem[]>([]);
  const [suggestedAccounts, setSuggestedAccounts] = useState<UserProfile[]>([]);
  const [suggestedGroups, setSuggestedGroups] = useState<CommunityItem[]>([]);
  const [personalizationEnabled, setPersonalizationEnabled] = useState(true);
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [dailyDrop, setDailyDrop] = useState<{ dateKey: string; theme: string; responsesCount: number } | null>(null);
  const [followingSet, setFollowingSet] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [activeStoryIndex, setActiveStoryIndex] = useState<number | null>(null);
  const [viewerStoriesOverride, setViewerStoriesOverride] = useState<StoryItem[] | null>(null);

  const loadFeed = useCallback(async () => {
    setLoading(true);
    try {
      const [discoverRes, storyRes, usersRes, dropRes] = await Promise.all([
        apiFetch<{
          personalizationEnabled: boolean;
          forYou: PostItem[];
          trending: PostItem[];
          following: PostItem[];
          suggestedAccounts: UserProfile[];
          suggestedGroups: CommunityItem[];
        }>('/api/discover'),
        apiFetch<{ stories: StoryItem[] }>('/api/stories'),
        apiFetch<{ users: Array<{ uid: string; isFollowing?: boolean }> }>('/api/users').catch(() => ({ users: [] })),
        apiFetch<{ dateKey: string; theme: string; responsesCount: number }>('/api/daily-drop').catch(() => null),
      ]);
      setForYouPosts((discoverRes.forYou || []).filter((p) => p.kind !== 'reel'));
      setTrendingPosts((discoverRes.trending || []).filter((p) => p.kind !== 'reel'));
      setFollowingPosts((discoverRes.following || []).filter((p) => p.kind !== 'reel'));
      setSuggestedAccounts(discoverRes.suggestedAccounts || []);
      setSuggestedGroups(discoverRes.suggestedGroups || []);
      setPersonalizationEnabled(discoverRes.personalizationEnabled !== false);
      setStories(storyRes.stories || []);
      setDailyDrop(dropRes);
      setFollowingSet(new Set((usersRes.users || []).filter((u) => u.isFollowing).map((u) => u.uid)));
    } catch (err: any) {
      showToast(err?.message || 'Could not load feed.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  const { storyGroups, orderedStories, groupStartIndex } = useMemo(() => {
    const map = new Map<string, StoryGroup>();
    stories.forEach((s) => {
      const existing = map.get(s.authorId);
      if (existing) existing.stories.push(s);
      else {
        map.set(s.authorId, {
          authorId: s.authorId,
          authorName: s.authorName,
          authorUsername: s.authorUsername,
          authorPhotoUrl: s.authorPhotoUrl,
          stories: [s],
        });
      }
    });
    const groups = Array.from(map.values());
    groups.sort((a, b) => (a.authorId === user?.uid ? -1 : b.authorId === user?.uid ? 1 : 0));
    const ordered: StoryItem[] = [];
    const startMap: Record<string, number> = {};
    groups.forEach((g) => {
      startMap[g.authorId] = ordered.length;
      ordered.push(...g.stories);
    });
    return { storyGroups: groups, orderedStories: ordered, groupStartIndex: startMap };
  }, [stories, user?.uid]);

  const handleFollowToggle = async (targetUid: string) => {
    try {
      const res = await apiFetch<{ following: boolean }>(`/api/users/${targetUid}/follow`, {
        method: 'POST',
      });
      setFollowingSet((prev) => {
        const next = new Set(prev);
        if (res.following) next.add(targetUid);
        else next.delete(targetUid);
        return next;
      });
      showToast(res.following ? 'Following user!' : 'Unfollowed.', 'info');
    } catch (err: any) {
      showToast(err?.message || 'Could not update follow.', 'error');
    }
  };

  const handleStoryUpdated = useCallback((updated: StoryItem) => {
    setStories((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  }, []);

  const handleStoryDeleted = useCallback((id: string) => {
    setStories((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const updatePostInLists = (updated: PostItem) => {
    const mapFn = (list: PostItem[]) => list.map((p) => (p.id === updated.id ? updated : p));
    setForYouPosts(mapFn);
    setTrendingPosts(mapFn);
    setFollowingPosts(mapFn);
  };

  const removePostFromLists = (id: string) => {
    const filterFn = (list: PostItem[]) => list.filter((p) => p.id !== id);
    setForYouPosts(filterFn);
    setTrendingPosts(filterFn);
    setFollowingPosts(filterFn);
  };

  const visiblePosts =
    tab === 'following' ? followingPosts : tab === 'trending' ? trendingPosts : forYouPosts;

  return (
    <div className="max-w-xl mx-auto space-y-3.5">
      {/* Top Feed Header: Following | For You | Trending */}
      <div className="flex items-center justify-between gap-2">
        <button
          onClick={() => setActiveSection('live')}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[var(--tc-surface)] border border-[var(--tc-border)] text-xs font-bold hover:border-[var(--tc-accent)] shrink-0"
          title="Live Experiences"
        >
          <Radio className="w-4 h-4 text-[var(--tc-accent)]" />
          <span className="hidden sm:inline">LIVE</span>
        </button>

        <div className="flex items-center gap-4">
          <button
            onClick={() => setTab('foryou')}
            className={`text-sm font-bold pb-1 border-b-2 transition-colors whitespace-nowrap ${
              tab === 'foryou'
                ? 'border-[var(--tc-accent)] text-[var(--tc-ink)]'
                : 'border-transparent text-[var(--tc-muted)] hover:text-[var(--tc-ink)]'
            }`}
          >
            {t('forYou', 'For You')}
          </button>
          <button
            onClick={() => setTab('trending')}
            className={`text-sm font-bold pb-1 border-b-2 transition-colors flex items-center gap-1 whitespace-nowrap ${
              tab === 'trending'
                ? 'border-[var(--tc-accent)] text-[var(--tc-ink)]'
                : 'border-transparent text-[var(--tc-muted)] hover:text-[var(--tc-ink)]'
            }`}
          >
            <Flame className="w-3.5 h-3.5 text-[var(--tc-accent)]" />
            <span>Trending</span>
          </button>
          <button
            onClick={() => setTab('following')}
            className={`text-sm font-bold pb-1 border-b-2 transition-colors whitespace-nowrap ${
              tab === 'following'
                ? 'border-[var(--tc-accent)] text-[var(--tc-ink)]'
                : 'border-transparent text-[var(--tc-muted)] hover:text-[var(--tc-ink)]'
            }`}
          >
            {t('following', 'Following')}
          </button>
        </div>

        <button
          onClick={loadFeed}
          className="p-2 rounded-xl bg-[var(--tc-surface)] border border-[var(--tc-border)] text-[var(--tc-muted)] hover:text-[var(--tc-accent)] shrink-0"
          aria-label="Refresh feed"
          title="Refresh recommendations"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Grouped Story Rings */}
      <div className="flex items-start gap-3.5 overflow-x-auto pb-2 px-0.5">
        <button
          onClick={() => setActiveSection('create')}
          className="flex flex-col items-center gap-1.5 shrink-0 w-[68px] group"
        >
          <div className="relative">
            <Avatar name={user?.displayName || 'You'} photoUrl={user?.photoUrl} size={58} />
            <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] border-2 border-[var(--tc-canvas)] flex items-center justify-center shadow">
              <Plus className="w-3.5 h-3.5 stroke-[3]" />
            </span>
          </div>
          <span className="text-[11px] font-medium text-[var(--tc-ink)] truncate w-full text-center">
            {t('create', 'Create')}
          </span>
        </button>

        {storyGroups.map((group) => {
          const topVibe = group.stories[0]?.authorVibeScore || 0;
          return (
            <button
              key={group.authorId}
              onClick={() => {
                setViewerStoriesOverride(null);
                setActiveStoryIndex(groupStartIndex[group.authorId] ?? 0);
              }}
              className="flex flex-col items-center gap-1.5 shrink-0 w-[68px] group"
            >
              <div className="relative p-[2.5px] rounded-full tc-story-ring transition-transform group-hover:scale-105">
                <div className="p-[2px] rounded-full bg-[var(--tc-canvas)]">
                  <Avatar name={group.authorName} photoUrl={group.authorPhotoUrl} vibeScore={topVibe} size={52} />
                </div>
                {group.stories.length > 1 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] border-2 border-[var(--tc-canvas)] text-[9px] font-extrabold flex items-center justify-center">
                    {group.stories.length}
                  </span>
                )}
              </div>
              <span className="text-[11px] font-medium text-[var(--tc-muted)] group-hover:text-[var(--tc-ink)] truncate w-full text-center">
                {group.authorId === user?.uid ? 'Your drop' : group.authorUsername}
              </span>
            </button>
          );
        })}

        {storyGroups.length === 0 && !loading && (
          <button
            onClick={() => setActiveSection('create')}
            className="flex-1 min-w-[200px] h-[66px] rounded-2xl border border-dashed border-[var(--tc-border)] flex items-center justify-center gap-2 text-xs text-[var(--tc-muted)] hover:border-[var(--tc-accent)] hover:text-[var(--tc-accent)] transition-colors px-4"
          >
            <Sparkles className="w-4 h-4 text-[var(--tc-accent)] shrink-0" />
            <span>Tap + to post the first 8s Daily Drop</span>
          </button>
        )}
      </div>

      {/* The Daily Drop */}
      {dailyDrop && (() => {
        const dropStories = stories.filter(
          (s) => s.dailyDropDate === dailyDrop.dateKey || (s.dailyDropTheme && s.dailyDropTheme === dailyDrop.theme)
        );
        return (
          <div className="rounded-2xl p-3.5 bg-gradient-to-r from-[#1a2e05] via-[var(--tc-surface)] to-[#111c08] border border-[var(--tc-accent)]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[var(--tc-accent)]">
                <Sparkles className="w-3.5 h-3.5" /> The Daily Drop · {dropStories.length} {dropStories.length === 1 ? 'response' : 'responses'}
              </div>
              <p className="font-display font-bold text-sm sm:text-base text-white leading-snug">
                &ldquo;{dailyDrop.theme}&rdquo;
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {dropStories.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setViewerStoriesOverride(dropStories);
                    setActiveStoryIndex(0);
                  }}
                  className="tc-btn-ghost px-3 py-1.5 text-xs font-bold border border-[var(--tc-accent)]/40 text-[var(--tc-accent)]"
                >
                  Watch ({dropStories.length})
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  openCreateStoryWithDraft({
                    mediaType: 'none',
                    caption: '',
                    dailyDropTheme: dailyDrop.theme,
                  })
                }
                className="tc-btn-primary px-3.5 py-1.5 text-xs font-extrabold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Join Drop
              </button>
            </div>
          </div>
        );
      })()}

      {/* Suggested Accounts Strip (Personalized Discovery) */}
      {tab === 'foryou' && suggestedAccounts.length > 0 && (
        <div className="tc-card p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[var(--tc-accent)]">
              <Users className="w-3.5 h-3.5" />
              <span>{personalizationEnabled ? 'Suggested for you' : 'Discover people'}</span>
            </div>
            <button
              type="button"
              onClick={() => setActiveSection('friends')}
              className="text-[11px] text-[var(--tc-muted)] hover:text-[var(--tc-accent)] font-semibold"
            >
              See all
            </button>
          </div>
          <div className="flex gap-2.5 overflow-x-auto pb-1">
            {suggestedAccounts.slice(0, 6).map((acc) => {
              const isFollowed = followingSet.has(acc.uid);
              return (
                <div
                  key={acc.uid}
                  className="min-w-[130px] rounded-xl border border-[var(--tc-border)] bg-[var(--tc-surface-muted)] p-2.5 flex flex-col items-center text-center gap-1.5 shrink-0"
                >
                  <button type="button" onClick={() => openUserProfile(acc.uid)} className="flex flex-col items-center gap-1">
                    <Avatar name={acc.displayName} photoUrl={acc.photoUrl} size={42} />
                    <div className="text-xs font-bold truncate max-w-[110px]">{acc.displayName}</div>
                    <div className="text-[10px] text-[var(--tc-muted)] truncate max-w-[110px]">@{acc.username}</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFollowToggle(acc.uid)}
                    className={`w-full py-1 rounded-lg text-[10px] font-extrabold transition ${
                      isFollowed
                        ? 'border border-[var(--tc-border)] text-[var(--tc-muted)]'
                        : 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                    }`}
                  >
                    {isFollowed ? 'Following' : 'Follow'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Feed Stream */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div key={i} className="tc-card h-80 animate-pulse bg-[var(--tc-surface-muted)]" />
          ))}
        </div>
      ) : visiblePosts.length === 0 ? (
        <div className="tc-card p-10 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[var(--tc-accent-soft)] flex items-center justify-center">
            <Plus className="w-6 h-6 text-[var(--tc-accent)]" />
          </div>
          <h3 className="font-display font-bold text-lg">
            {tab === 'following'
              ? 'Your following feed is quiet'
              : tab === 'trending'
              ? 'No trending posts yet'
              : 'Be the first to share on teenConn'}
          </h3>
          <p className="text-xs text-[var(--tc-muted)] max-w-sm mx-auto">
            {tab === 'following'
              ? 'Follow friends from your contacts or switch to For You to explore.'
              : 'Tap the + button in the navigation bar to snap a photo, add a song, and share with your crew.'}
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {visiblePosts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              followingSet={followingSet}
              onFollowToggle={handleFollowToggle}
              onUpdated={updatePostInLists}
              onDeleted={removePostFromLists}
              onStoryAdded={(st) => setStories((prev) => [st, ...prev])}
            />
          ))}
        </div>
      )}

      {/* Suggested Groups */}
      {tab === 'foryou' && suggestedGroups.length > 0 && (
        <div className="tc-card p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[var(--tc-accent)]">
              <Compass className="w-3.5 h-3.5" /> Suggested Groups
            </div>
            <button
              type="button"
              onClick={() => setActiveSection('communities')}
              className="text-[11px] text-[var(--tc-muted)] hover:text-[var(--tc-accent)] font-semibold"
            >
              Browse all
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {suggestedGroups.slice(0, 4).map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setActiveSection('communities')}
                className="p-3 rounded-xl border border-[var(--tc-border)] bg-[var(--tc-surface-muted)] hover:border-[var(--tc-accent)] text-left transition"
              >
                <div className="text-xs font-bold truncate">{g.name}</div>
                <div className="text-[10px] text-[var(--tc-muted)] truncate mt-0.5">
                  {g.category} · {g.membersCount} members
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 8-Second Story Viewer Overlay */}
      {activeStoryIndex !== null && (viewerStoriesOverride || orderedStories).length > 0 && (
        <StoryViewer
          stories={viewerStoriesOverride || orderedStories}
          startIndex={activeStoryIndex}
          onClose={() => {
            setActiveStoryIndex(null);
            setViewerStoriesOverride(null);
          }}
          onStoryUpdated={handleStoryUpdated}
          onStoryDeleted={handleStoryDeleted}
        />
      )}
    </div>
  );
}
