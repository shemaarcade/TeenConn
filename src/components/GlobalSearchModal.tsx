import { useEffect, useState } from 'react';
import { Search, X, User, FileText, Swords, Compass } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import type { CommunityItem, FaceOffItem, PostItem, UserProfile } from '../types';
import { Avatar } from './Avatar';

export function GlobalSearchModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { openUserProfile, setActiveSection } = useApp();
  const [term, setTerm] = useState('');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [faceoffs, setFaceoffs] = useState<FaceOffItem[]>([]);
  const [communities, setCommunities] = useState<CommunityItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    Promise.all([
      apiFetch<{ users: UserProfile[] }>('/api/users').catch(() => ({ users: [] })),
      apiFetch<{ posts: PostItem[] }>('/api/posts').catch(() => ({ posts: [] })),
      apiFetch<{ faceoffs: FaceOffItem[] }>('/api/faceoffs').catch(() => ({ faceoffs: [] })),
      apiFetch<{ communities: CommunityItem[] }>('/api/communities').catch(() => ({ communities: [] })),
    ])
      .then(([u, p, f, c]) => {
        setUsers(u.users || []);
        setPosts(p.posts || []);
        setFaceoffs(f.faceoffs || []);
        setCommunities(c.communities || []);
      })
      .finally(() => setLoading(false));
  }, [open]);

  // Live prefix-first profile lookup whenever user types a letter
  useEffect(() => {
    if (!open) return;
    const q = term.trim();
    if (!q) return;
    const timer = window.setTimeout(() => {
      apiFetch<{ users: UserProfile[] }>(`/api/users?q=${encodeURIComponent(q)}`)
        .then((res) => {
          if (res.users && res.users.length > 0) {
            setUsers((prev) => {
              const map = new Map<string, UserProfile>();
              res.users.forEach((u) => map.set(u.uid, u));
              prev.forEach((u) => {
                if (!map.has(u.uid)) map.set(u.uid, u);
              });
              return Array.from(map.values());
            });
          }
        })
        .catch(() => {});
    }, 150);
    return () => window.clearTimeout(timer);
  }, [open, term]);

  if (!open) return null;

  const q = term.trim().toLowerCase();
  const matchedUsers = users
    .filter((u) => {
      if (!q) return true;
      const dn = u.displayName.toLowerCase();
      const un = u.username.toLowerCase();
      return dn.startsWith(q) || un.startsWith(q) || dn.includes(q) || un.includes(q);
    })
    .sort((a, b) => {
      if (!q) return 0;
      const aDn = a.displayName.toLowerCase();
      const aUn = a.username.toLowerCase();
      const bDn = b.displayName.toLowerCase();
      const bUn = b.username.toLowerCase();
      const aPrefix = aDn.startsWith(q) || aUn.startsWith(q) ? 0 : 1;
      const bPrefix = bDn.startsWith(q) || bUn.startsWith(q) ? 0 : 1;
      if (aPrefix !== bPrefix) return aPrefix - bPrefix;
      return aDn.localeCompare(bDn);
    })
    .slice(0, 12);
  const matchedPosts = posts
    .filter((p) => !q || p.content.toLowerCase().includes(q) || p.category.toLowerCase().includes(q) || p.authorUsername.toLowerCase().includes(q))
    .slice(0, 5);
  const matchedFaceoffs = faceoffs
    .filter((f) => !q || f.question.toLowerCase().includes(q))
    .slice(0, 4);
  const matchedCommunities = communities
    .filter((c) => !q || c.name.toLowerCase().includes(q) || (c.description || '').toLowerCase().includes(q))
    .slice(0, 4);

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center pt-14 sm:pt-20 px-4 bg-black/65 backdrop-blur-sm">
      <div className="tc-card w-full max-w-xl shadow-2xl overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--tc-border)]">
          <Search className="w-4 h-4 text-[var(--tc-accent)] shrink-0" />
          <input
            autoFocus
            type="text"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Search people, posts, Face-Offs, communities..."
            className="flex-1 bg-transparent text-sm focus:outline-none text-[var(--tc-ink)]"
          />
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--tc-surface-muted)]"
            aria-label="Close search"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto p-4 space-y-5">
          {loading ? (
            <div className="text-center py-8 text-xs text-[var(--tc-muted)]">Searching teenConn...</div>
          ) : (
            <>
              {matchedUsers.length > 0 && (
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--tc-muted)] mb-2">
                    <User className="w-3.5 h-3.5" /> People
                  </div>
                  <div className="space-y-1">
                    {matchedUsers.map((u) => (
                      <button
                        key={u.uid}
                        onClick={() => {
                          openUserProfile(u.uid);
                          onClose();
                        }}
                        className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-[var(--tc-surface-muted)] text-left"
                      >
                        <Avatar name={u.displayName} photoUrl={u.photoUrl} size={32} />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{u.displayName}</div>
                          <div className="text-[11px] text-[var(--tc-muted)] truncate">@{u.username}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {matchedPosts.length > 0 && (
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--tc-muted)] mb-2">
                    <FileText className="w-3.5 h-3.5" /> Posts & Reels
                  </div>
                  <div className="space-y-1">
                    {matchedPosts.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => {
                          setActiveSection(p.kind === 'reel' ? 'reels' : 'home');
                          onClose();
                        }}
                        className="w-full flex items-center justify-between gap-3 p-2 rounded-xl hover:bg-[var(--tc-surface-muted)] text-left"
                      >
                        <span className="text-xs truncate">{p.content || `Shared a ${p.kind}`}</span>
                        <span className="text-[11px] text-[var(--tc-muted)] shrink-0">@{p.authorUsername}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {matchedFaceoffs.length > 0 && (
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--tc-muted)] mb-2">
                    <Swords className="w-3.5 h-3.5" /> Face-Offs
                  </div>
                  <div className="space-y-1">
                    {matchedFaceoffs.map((f) => (
                      <button
                        key={f.id}
                        onClick={() => {
                          setActiveSection('faceoff');
                          onClose();
                        }}
                        className="w-full p-2 rounded-xl hover:bg-[var(--tc-surface-muted)] text-left text-xs truncate"
                      >
                        {f.question}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {matchedCommunities.length > 0 && (
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--tc-muted)] mb-2">
                    <Compass className="w-3.5 h-3.5" /> Communities
                  </div>
                  <div className="space-y-1">
                    {matchedCommunities.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => {
                          setActiveSection('communities');
                          onClose();
                        }}
                        className="w-full flex items-center justify-between gap-2 p-2 rounded-xl hover:bg-[var(--tc-surface-muted)] text-left"
                      >
                        <span className="text-xs font-medium truncate">{c.name}</span>
                        <span className="text-[11px] text-[var(--tc-muted)] shrink-0">{c.membersCount} members</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {matchedUsers.length === 0 &&
                matchedPosts.length === 0 &&
                matchedFaceoffs.length === 0 &&
                matchedCommunities.length === 0 && (
                  <div className="text-center py-8 text-xs text-[var(--tc-muted)]">No results matched "{term}".</div>
                )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
