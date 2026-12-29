import { useEffect, useMemo, useState } from 'react';
import { Flame, TrendingUp, BadgeCheck, Radio, Newspaper, Palette, Tv, Film } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { CATEGORIES } from '../lib/utils';
import type { PostItem, UserProfile } from '../types';
import { PostCard } from '../components/PostCard';
import { Avatar } from '../components/Avatar';
import { TCLoader } from '../components/TCLoader';
import { useApp } from '../contexts/AppContext';

const ADVANCED_BADGES: Record<string, { label: string; icon: typeof BadgeCheck }> = {
  community: { label: 'Community', icon: Newspaper },
  blogger: { label: 'News / Blog', icon: Newspaper },
  content_creator: { label: 'Creator / TV', icon: Tv },
  designer: { label: 'Designer', icon: Palette },
  programmer: { label: 'Tech', icon: Radio },
};

export function TrendingPage() {
  const { openUserProfile } = useApp();
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [category, setCategory] = useState<string>('All');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiFetch<{ posts: PostItem[] }>('/api/posts?feed=trending').catch(() => ({ posts: [] })),
      apiFetch<{ users: UserProfile[] }>('/api/users').catch(() => ({ users: [] })),
    ])
      .then(([pRes, uRes]) => {
        setPosts(pRes.posts || []);
        setUsers(uRes.users || []);
      })
      .finally(() => setLoading(false));
  }, []);

  // Rank strictly by total reactions (likes + comments*2 + reposts*2 + saves)
  const rankedPosts = useMemo(() => {
    const score = (p: PostItem) =>
      (p.likesCount || 0) * 2 + (p.commentsCount || 0) * 2 + (p.repostsCount || 0) * 3 + (p.savesCount || 0);
    const list = category === 'All' ? posts : posts.filter((p) => p.category === category);
    return [...list].sort((a, b) => score(b) - score(a));
  }, [posts, category]);

  // Verified / advanced creator & news accounts
  const featuredAccounts = useMemo(() => {
    return [...users]
      .filter((u) => u.isVerified || (u.accountType && u.accountType !== 'other') || (u.vibeScore || 0) >= 50)
      .sort((a, b) => (b.isVerified ? 1 : 0) - (a.isVerified ? 1 : 0) || (b.vibeScore || 0) - (a.vibeScore || 0))
      .slice(0, 8);
  }, [users]);

  const tagCounts: Record<string, number> = {};
  posts.forEach((p) => {
    (p.tags || []).forEach((t) => {
      tagCounts[t] = (tagCounts[t] || 0) + 1;
    });
  });
  const topTags = Object.entries(tagCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);

  return (
    <div className="max-w-xl mx-auto space-y-3.5">
      <div className="tc-card px-4 py-3 flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 text-[var(--tc-accent)] text-[10px] font-bold uppercase tracking-wider">
            <Flame className="w-3.5 h-3.5" /> What&apos;s Trending?
          </div>
          <h1 className="font-display text-lg font-extrabold leading-tight">Rising on teenConn</h1>
          <p className="text-[11px] text-[var(--tc-muted)]">
            Top reacted posts, Reels, news, TV, radio &amp; verified voices.
          </p>
        </div>
        <TrendingUp className="w-6 h-6 text-[var(--tc-accent)] opacity-80 shrink-0" />
      </div>

      {/* Verified & Advanced Accounts Spotlight */}
      {featuredAccounts.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--tc-accent)] px-1">
            <BadgeCheck className="w-3.5 h-3.5" /> Featured Channels
          </div>
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
            {featuredAccounts.map((acc) => {
              const badge = acc.accountType ? ADVANCED_BADGES[acc.accountType] : undefined;
              const BadgeIcon = badge?.icon || Film;
              return (
                <button
                  key={acc.uid}
                  type="button"
                  onClick={() => openUserProfile(acc.uid)}
                  className="shrink-0 w-28 tc-card p-2.5 flex flex-col items-center text-center gap-1 hover:border-[var(--tc-accent)] transition"
                >
                  <Avatar
                    name={acc.displayName}
                    photoUrl={acc.photoUrl}
                    size={38}
                    ring={Boolean(acc.isVerified)}
                    showBirthdayHat={Boolean(acc.isBirthday)}
                  />
                  <div className="text-[11px] font-bold truncate w-full flex items-center justify-center gap-1">
                    <span className="truncate">{acc.displayName}</span>
                    {acc.isVerified && <BadgeCheck className="w-3 h-3 text-[var(--tc-accent)] shrink-0" />}
                  </div>
                  <div className="text-[10px] text-[var(--tc-muted)] truncate w-full">@{acc.username}</div>
                  {badge && (
                    <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-[var(--tc-accent)]">
                      <BadgeIcon className="w-2.5 h-2.5" /> {badge.label}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {topTags.length > 0 && (
        <div className="flex flex-wrap gap-2 px-1 text-[11px]">
          {topTags.map(([tag, count]) => (
            <span key={tag} className="text-[var(--tc-muted)] font-medium">
              <span className="text-[var(--tc-accent)] font-bold">#{tag}</span> {count}
            </span>
          ))}
        </div>
      )}

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {['All', ...CATEGORIES].map((cat) => (
          <button
            key={cat}
            onClick={() => setCategory(cat)}
            className={`px-3 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors ${
              category === cat
                ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                : 'bg-[var(--tc-surface)] text-[var(--tc-muted)] hover:text-[var(--tc-ink)] border border-[var(--tc-border)]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-12 flex justify-center">
          <TCLoader label="Ranking top vibes..." />
        </div>
      ) : rankedPosts.length === 0 ? (
        <div className="tc-card p-8 text-center text-xs text-[var(--tc-muted)]">
          No trending posts in this category yet.
        </div>
      ) : (
        <div className="space-y-3">
          {rankedPosts.map((p, idx) => (
            <div key={p.id} className="space-y-1">
              {idx < 3 && (
                <div className="px-1 text-[10px] font-extrabold uppercase tracking-wider text-[var(--tc-accent)] flex items-center gap-1">
                  <Flame className="w-3 h-3" /> #{idx + 1} Trending {p.kind === 'reel' ? 'Reel' : 'Post'}
                </div>
              )}
              <PostCard
                post={p}
                onUpdated={(updated) => setPosts((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))}
                onDeleted={(id) => setPosts((prev) => prev.filter((x) => x.id !== id))}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
