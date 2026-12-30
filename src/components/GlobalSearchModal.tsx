import { useEffect, useState } from 'react';
import { Search, X, User, FileText, Film, Sparkles, Compass } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import type { CommunityItem, PostItem, StoryItem, UserProfile } from '../types';
import { Avatar } from './Avatar';

type SearchTab = 'all' | 'people' | 'posts' | 'reels' | 'stories' | 'groups';

const TABS: Array<{ id: SearchTab; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'people', label: 'People' },
  { id: 'posts', label: 'Posts' },
  { id: 'reels', label: 'Reels' },
  { id: 'stories', label: 'Stories' },
  { id: 'groups', label: 'Groups' },
];

export function GlobalSearchModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { openUserProfile, openStoryModalForUser, setActiveSection } = useApp();
  const [term, setTerm] = useState('');
  const [tab, setTab] = useState<SearchTab>('all');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [reels, setReels] = useState<PostItem[]>([]);
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [groups, setGroups] = useState<CommunityItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      apiFetch<{
        users: UserProfile[];
        posts: PostItem[];
        reels: PostItem[];
        stories: StoryItem[];
        groups: CommunityItem[];
      }>(`/api/search?q=${encodeURIComponent(term.trim())}&type=${tab}`)
        .then((res) => {
          if (!active) return;
          setUsers(res.users || []);
          setPosts(res.posts || []);
          setReels(res.reels || []);
          setStories(res.stories || []);
          setGroups(res.groups || []);
        })
        .catch(() => {
          if (!active) return;
          setUsers([]);
          setPosts([]);
          setReels([]);
          setStories([]);
          setGroups([]);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, term.trim() ? 160 : 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, term, tab]);

  if (!open) return null;

  const totalResults = users.length + posts.length + reels.length + stories.length + groups.length;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center pt-12 sm:pt-20 px-4 bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="tc-card w-full max-w-2xl shadow-2xl overflow-hidden border border-[var(--tc-accent)]/35"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--tc-border)]">
          <Search className="w-4 h-4 text-[var(--tc-accent)] shrink-0" />
          <input
            autoFocus
            type="text"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Search people, usernames, interests, posts, reels, stories, groups..."
            className="flex-1 bg-transparent text-sm focus:outline-none text-[var(--tc-ink)]"
          />
          {term && (
            <button
              type="button"
              onClick={() => setTerm('')}
              className="text-[11px] text-[var(--tc-muted)] hover:text-[var(--tc-ink)] px-2 py-1"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--tc-surface-muted)]"
            aria-label="Close search"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-1.5 px-4 py-2 border-b border-[var(--tc-border)] overflow-x-auto bg-[var(--tc-surface-muted)]/40">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap transition ${
                tab === t.id
                  ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                  : 'text-[var(--tc-muted)] hover:text-[var(--tc-ink)] hover:bg-[var(--tc-surface-muted)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Results */}
        <div className="max-h-[65vh] overflow-y-auto p-4 space-y-5">
          {loading ? (
            <div className="text-center py-8 text-xs text-[var(--tc-muted)]">Searching teenConn...</div>
          ) : (
            <>
              {(tab === 'all' || tab === 'people') && users.length > 0 && (
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--tc-muted)] mb-2">
                    <User className="w-3.5 h-3.5" /> People
                  </div>
                  <div className="space-y-1">
                    {users.map((u) => (
                      <button
                        key={u.uid}
                        type="button"
                        onClick={() => {
                          openUserProfile(u.uid);
                          onClose();
                        }}
                        className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-[var(--tc-surface-muted)] text-left"
                      >
                        <Avatar name={u.displayName} photoUrl={u.photoUrl} size={36} />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold truncate flex items-center gap-1.5">
                            <span>{u.displayName}</span>
                            {u.isVerified && (
                              <span className="text-[10px] text-[var(--tc-accent)] font-extrabold">✓</span>
                            )}
                          </div>
                          <div className="text-[11px] text-[var(--tc-muted)] truncate">
                            @{u.username}
                            {u.bio ? ` · ${u.bio}` : ''}
                          </div>
                          {u.interests && u.interests.length > 0 && (
                            <div className="text-[10px] text-[var(--tc-accent)]/80 truncate mt-0.5">
                              {u.interests.slice(0, 4).join(' · ')}
                            </div>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(tab === 'all' || tab === 'posts') && posts.length > 0 && (
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--tc-muted)] mb-2">
                    <FileText className="w-3.5 h-3.5" /> Posts
                  </div>
                  <div className="space-y-1">
                    {posts.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setActiveSection('home');
                          onClose();
                        }}
                        className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-[var(--tc-surface-muted)] text-left"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium truncate">{p.content || 'Shared a post'}</div>
                          <div className="text-[10px] text-[var(--tc-muted)]">
                            @{p.authorUsername} · {p.category} · {p.likesCount} likes
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(tab === 'all' || tab === 'reels') && reels.length > 0 && (
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--tc-muted)] mb-2">
                    <Film className="w-3.5 h-3.5" /> Reels
                  </div>
                  <div className="space-y-1">
                    {reels.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          setActiveSection('reels');
                          onClose();
                        }}
                        className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-[var(--tc-surface-muted)] text-left"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium truncate">{r.content || 'Shared a reel'}</div>
                          <div className="text-[10px] text-[var(--tc-muted)]">
                            @{r.authorUsername} · {r.category} · {r.likesCount} likes
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(tab === 'all' || tab === 'stories') && stories.length > 0 && (
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--tc-muted)] mb-2">
                    <Sparkles className="w-3.5 h-3.5" /> Active Stories
                  </div>
                  <div className="space-y-1">
                    {stories.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          openStoryModalForUser(s.authorId);
                          onClose();
                        }}
                        className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-[var(--tc-surface-muted)] text-left"
                      >
                        <Avatar name={s.authorName} photoUrl={s.authorPhotoUrl} size={32} ring />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold truncate">{s.authorName}</div>
                          <div className="text-[11px] text-[var(--tc-muted)] truncate">
                            {s.caption || s.dailyDropTheme || `Story by @${s.authorUsername}`}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(tab === 'all' || tab === 'groups') && groups.length > 0 && (
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--tc-muted)] mb-2">
                    <Compass className="w-3.5 h-3.5" /> Groups & Communities
                  </div>
                  <div className="space-y-1">
                    {groups.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setActiveSection('communities');
                          onClose();
                        }}
                        className="w-full flex items-center justify-between gap-2 p-2.5 rounded-xl hover:bg-[var(--tc-surface-muted)] text-left"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{c.name}</div>
                          <div className="text-[10px] text-[var(--tc-muted)] truncate">{c.description || c.category}</div>
                        </div>
                        <span className="text-[11px] text-[var(--tc-muted)] shrink-0">{c.membersCount} members</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {totalResults === 0 && (
                <div className="text-center py-8 text-xs text-[var(--tc-muted)]">
                  {term.trim()
                    ? `No results matched "${term.trim()}". Try a different name, interest, or hashtag.`
                    : 'Start typing to discover people, posts, reels, stories, and groups.'}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
