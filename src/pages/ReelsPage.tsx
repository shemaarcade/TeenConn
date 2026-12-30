import React, { useEffect, useState } from 'react';
import { Film, Plus } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import type { PostItem } from '../types';
import { PostCard } from '../components/PostCard';
import { Avatar } from '../components/Avatar';
import { TCLoader } from '../components/TCLoader';
import { SponsoredAdCard } from '../components/SponsoredAdCard';
import { useSponsoredAds } from '../hooks/useSponsoredAds';

export function ReelsPage() {
  const { user, openCreateMode, openUserProfile } = useApp();
  const sponsoredAds = useSponsoredAds();
  const [reels, setReels] = useState<PostItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch<{ posts: PostItem[] }>('/api/posts?feed=reels')
      .then((res) => setReels(res.posts || []))
      .catch(() => setReels([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="max-w-lg mx-auto h-[calc(100dvh-8rem)] min-h-0 flex flex-col gap-3">
      {/* Compact Header: User avatar with + Reel badge & hover-expand + icon */}
      <div className="flex items-center justify-between shrink-0 px-1">
        <div className="flex items-center gap-3">
          {user && (
            <button
              type="button"
              onClick={() => openCreateMode('reel')}
              className="relative group shrink-0"
              title="Create a Reel"
              aria-label="Create a Reel"
            >
              <Avatar name={user.displayName} photoUrl={user.photoUrl} size={38} ring />
              <span className="absolute -bottom-0.5 -right-0.5 w-4.5 h-4.5 rounded-full bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] border-2 border-[var(--tc-bg)] flex items-center justify-center shadow group-hover:scale-110 transition-transform">
                <Plus className="w-3 h-3 stroke-[3]" />
              </span>
            </button>
          )}
          <div>
            <div className="flex items-center gap-1.5 text-[var(--tc-accent)] text-[10px] font-extrabold uppercase tracking-wider">
              <Film className="w-3.5 h-3.5" /> Short Video
            </div>
            <h1 className="font-display text-xl font-extrabold leading-tight">Reels</h1>
          </div>
        </div>

        {/* + Icon button that expands into "Create Reel" on hover */}
        <button
          type="button"
          onClick={() => openCreateMode('reel')}
          aria-label="Create Reel"
          className="group inline-flex items-center justify-center h-9 rounded-full bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] px-2.5 hover:px-3.5 transition-all duration-200 shadow-lg hover:shadow-[var(--tc-accent)]/30"
        >
          <Plus className="w-4 h-4 stroke-[2.5] shrink-0" />
          <span className="max-w-0 overflow-hidden whitespace-nowrap text-xs font-extrabold group-hover:max-w-[110px] group-hover:ml-1.5 transition-all duration-200">
            Create Reel
          </span>
        </button>
      </div>

      {/* Screen-fitted vertical snap-scrolling Reels feed */}
      {loading ? (
        <div className="flex-1 flex items-center justify-center">
          <TCLoader label="Loading Reels..." />
        </div>
      ) : reels.length === 0 ? (
        <div className="tc-card flex-1 flex flex-col items-center justify-center p-10 text-center space-y-3">
          <Film className="w-10 h-10 text-[var(--tc-accent)] opacity-80" />
          <h3 className="font-display font-bold text-base">No Reels yet</h3>
          <p className="text-xs text-[var(--tc-muted)] max-w-xs">
            Tap the + icon above to enter the Reel studio and share your first short video.
          </p>
          <button
            type="button"
            onClick={() => openCreateMode('reel')}
            className="w-11 h-11 rounded-full bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] flex items-center justify-center shadow-lg hover:scale-105 transition-transform"
            title="Create Reel"
            aria-label="Create Reel"
          >
            <Plus className="w-5 h-5 stroke-[2.5]" />
          </button>
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto snap-y snap-proximity tc-scroll-smooth space-y-4 pr-0.5 pb-6 no-scrollbar">
          {reels.map((r, idx) => {
            const adAfter =
              sponsoredAds.length > 0 && (idx + 1) % 2 === 0
                ? sponsoredAds[Math.floor(idx / 2) % sponsoredAds.length]
                : null;
            return (
              <React.Fragment key={r.id}>
                <div className="snap-start shrink-0">
                  <PostCard
                    post={r}
                    onUpdated={(updated) => setReels((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))}
                    onDeleted={(id) => setReels((prev) => prev.filter((x) => x.id !== id))}
                  />
                </div>
                {adAfter && (
                  <div className="snap-start shrink-0">
                    <SponsoredAdCard ad={adAfter} variant="reel" />
                  </div>
                )}
              </React.Fragment>
            );
          })}
          {sponsoredAds.length > 0 && reels.length === 1 && (
            <div className="snap-start shrink-0">
              <SponsoredAdCard ad={sponsoredAds[0]} variant="reel" />
            </div>
          )}
          {user && (
            <div className="text-center py-4">
              <button
                type="button"
                onClick={() => openUserProfile(user.uid)}
                className="text-[11px] font-semibold text-[var(--tc-muted)] hover:text-[var(--tc-accent)]"
              >
                Reposted Reels live on your Profile → Reposts tab
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
