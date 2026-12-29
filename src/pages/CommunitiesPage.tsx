import React, { useEffect, useMemo, useState } from 'react';
import { Compass, Plus, Users, Search, MessageSquare, Heart, ArrowLeft, Send } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { CATEGORIES, formatRelativeTime } from '../lib/utils';
import type { CommunityItem } from '../types';
import { Avatar } from '../components/Avatar';
import { TCLoader } from '../components/TCLoader';

export function CommunitiesPage() {
  const { user, showToast, openUserProfile } = useApp();
  const [items, setItems] = useState<CommunityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [query, setQuery] = useState('');

  // Topic composer
  const [topicTitle, setTopicTitle] = useState('');
  const [topicBody, setTopicBody] = useState('');
  const [postingTopic, setPostingTopic] = useState(false);

  useEffect(() => {
    apiFetch<{ communities: CommunityItem[] }>('/api/communities')
      .then((res) => setItems(res.communities || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      const res = await apiFetch<{ community: CommunityItem }>('/api/communities', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), description: description.trim(), category }),
      });
      setItems((prev) => [res.community, ...prev]);
      setName('');
      setDescription('');
      setShowCreate(false);
      setActiveId(res.community.id);
      showToast('Community created!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not create community.', 'error');
    }
  };

  const handleJoin = async (id: string) => {
    try {
      const res = await apiFetch<{ community: CommunityItem }>(`/api/communities/${id}/join`, { method: 'POST' });
      setItems((prev) => prev.map((c) => (c.id === id ? res.community : c)));
    } catch {
      // ignore
    }
  };

  const handleCreateTopic = async (e: React.FormEvent, communityId: string) => {
    e.preventDefault();
    if (!topicTitle.trim() && !topicBody.trim()) return;
    setPostingTopic(true);
    try {
      const res = await apiFetch<{ topic: CommunityItem['topics'] extends Array<infer U> ? U : any }>(`/api/communities/${communityId}/topics`, {
        method: 'POST',
        body: JSON.stringify({
          title: topicTitle.trim() || 'Discussion',
          body: topicBody.trim(),
        }),
      });
      setItems((prev) =>
        prev.map((c) => (c.id === communityId ? { ...c, topics: [res.topic, ...(c.topics || [])] } : c))
      );
      setTopicTitle('');
      setTopicBody('');
      showToast('Topic posted!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not post topic.', 'error');
    } finally {
      setPostingTopic(false);
    }
  };

  const handleLikeTopic = async (communityId: string, topicId: string) => {
    try {
      const res = await apiFetch<{ likesCount: number }>(`/api/communities/${communityId}/topics/${topicId}/like`, {
        method: 'POST',
      });
      setItems((prev) =>
        prev.map((c) =>
          c.id === communityId
            ? {
                ...c,
                topics: (c.topics || []).map((t) => (t.id === topicId ? { ...t, likesCount: res.likesCount } : t)),
              }
            : c
        )
      );
    } catch {
      // ignore
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.description || '').toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q)
    );
  }, [items, query]);

  const activeCommunity = activeId ? items.find((c) => c.id === activeId) || null : null;

  if (activeCommunity) {
    const joined = !!user && (activeCommunity.memberIds || []).includes(user.uid);
    const topics = activeCommunity.topics || [];
    return (
      <div className="max-w-3xl mx-auto space-y-5">
        <button
          type="button"
          onClick={() => setActiveId(null)}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--tc-muted)] hover:text-[var(--tc-accent)]"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Communities
        </button>

        <div className="tc-card p-5 space-y-3 border border-[var(--tc-accent)]/25">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--tc-accent)]">
                {activeCommunity.category}
              </div>
              <h1 className="font-display text-2xl font-extrabold">{activeCommunity.name}</h1>
              <p className="text-xs text-[var(--tc-muted)] mt-1">
                {activeCommunity.description || 'A teenConn community discussion space.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleJoin(activeCommunity.id)}
              className={`px-4 py-2 rounded-xl text-xs font-bold ${
                joined ? 'bg-[var(--tc-surface-muted)] text-[var(--tc-muted)]' : 'tc-btn-primary'
              }`}
            >
              {joined ? 'Joined' : 'Join Space'}
            </button>
          </div>
          <div className="flex items-center gap-4 text-xs text-[var(--tc-muted)] pt-2 border-t border-[var(--tc-border)]">
            <span className="flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-[var(--tc-accent)]" /> {activeCommunity.membersCount} members
            </span>
            <span className="flex items-center gap-1">
              <MessageSquare className="w-3.5 h-3.5 text-[var(--tc-accent)]" /> {topics.length} discussions
            </span>
          </div>
        </div>

        {/* New Discussion Topic Form */}
        <form onSubmit={(e) => handleCreateTopic(e, activeCommunity.id)} className="tc-card p-4 space-y-3">
          <div className="text-xs font-bold text-[var(--tc-accent)]">Start a Discussion Topic</div>
          <input
            type="text"
            value={topicTitle}
            onChange={(e) => setTopicTitle(e.target.value)}
            placeholder="Topic headline..."
            className="tc-input w-full px-3.5 py-2 text-xs font-semibold"
            required
          />
          <textarea
            value={topicBody}
            onChange={(e) => setTopicBody(e.target.value)}
            rows={2}
            placeholder="Share your thoughts, question, or resource with the space..."
            className="tc-input w-full px-3.5 py-2 text-xs resize-none"
            required
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={postingTopic}
              className="tc-btn-primary px-4 py-2 text-xs font-bold flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" /> {postingTopic ? 'Posting...' : 'Post Topic'}
            </button>
          </div>
        </form>

        {/* Topics Feed */}
        <div className="space-y-3">
          {topics.length === 0 ? (
            <div className="tc-card p-10 text-center text-xs text-[var(--tc-muted)]">
              No discussions yet. Start the first conversation above!
            </div>
          ) : (
            topics.map((t) => (
                <div key={t.id} className="tc-card p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => openUserProfile(t.authorId)}
                      className="flex items-center gap-2 text-left"
                    >
                      <Avatar name={t.authorName} photoUrl={t.authorPhotoUrl} size={28} />
                      <div>
                        <div className="text-xs font-bold">{t.authorName}</div>
                        <div className="text-[10px] text-[var(--tc-muted)]">
                          @{t.authorUsername} · {formatRelativeTime(t.createdAt)}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLikeTopic(activeCommunity.id, t.id)}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-full border border-[var(--tc-border)] text-xs font-bold text-[var(--tc-muted)] hover:border-[var(--tc-accent)] hover:text-[var(--tc-accent)]"
                    >
                      <Heart className="w-3.5 h-3.5" />
                      <span>{t.likesCount || 0}</span>
                    </button>
                  </div>
                  <h3 className="font-display font-bold text-sm">{t.title}</h3>
                  <p className="text-xs text-[var(--tc-ink)]/90 whitespace-pre-wrap leading-relaxed">{t.body}</p>
                </div>
              ))
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[var(--tc-accent)] text-xs font-bold uppercase tracking-wider">
            <Compass className="w-4 h-4" /> Explore Spaces
          </div>
          <h1 className="font-display text-2xl font-extrabold">Communities</h1>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--tc-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Auto-search spaces..."
              className="tc-input pl-8 pr-3 py-2 text-xs w-44 sm:w-52"
            />
          </div>
          <button
            onClick={() => setShowCreate((v) => !v)}
            className="tc-btn-primary px-4 py-2 text-xs font-bold flex items-center gap-1.5 shrink-0"
          >
            <Plus className="w-4 h-4" /> New Community
          </button>
        </div>
      </div>

      {showCreate && (
        <form onSubmit={handleCreate} className="tc-card p-5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Community name"
              className="tc-input px-3.5 py-2 text-xs"
              required
            />
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="tc-input px-3 py-2 text-xs">
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            placeholder="What is this community about?"
            className="tc-input w-full px-3.5 py-2 text-xs resize-none"
          />
          <button type="submit" className="tc-btn-primary px-5 py-2 text-xs font-bold">
            Create Space
          </button>
        </form>
      )}

      {loading ? (
        <div className="py-16 flex justify-center">
          <TCLoader label="Loading communities..." />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {filtered.length === 0 ? (
            <div className="tc-card sm:col-span-2 p-10 text-center text-xs text-[var(--tc-muted)]">
              {query ? `No communities matching "${query}".` : 'No communities yet. Start the first interest group!'}
            </div>
          ) : (
            filtered.map((c) => {
              const joined = !!user && (c.memberIds || []).includes(user.uid);
              const topicsCount = c.topics?.length || 0;
              return (
                <div key={c.id} className="tc-card p-5 flex flex-col justify-between gap-4 hover:border-[var(--tc-accent)]/50 transition">
                  <button
                    type="button"
                    onClick={() => setActiveId(c.id)}
                    className="text-left"
                  >
                    <div className="text-[10px] font-bold uppercase text-[var(--tc-accent)] mb-1">{c.category}</div>
                    <h3 className="font-display font-bold text-base hover:text-[var(--tc-accent)] transition">{c.name}</h3>
                    <p className="text-xs text-[var(--tc-muted)] mt-1">{c.description || 'A teenConn community space.'}</p>
                  </button>
                  <div className="flex items-center justify-between pt-3 border-t border-[var(--tc-border)]">
                    <div className="flex items-center gap-3 text-xs text-[var(--tc-muted)]">
                      <span className="flex items-center gap-1">
                        <Users className="w-3.5 h-3.5" /> {c.membersCount}
                      </span>
                      <span className="flex items-center gap-1">
                        <MessageSquare className="w-3.5 h-3.5" /> {topicsCount}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveId(c.id)}
                        className="px-3 py-1.5 rounded-xl border border-[var(--tc-border)] text-xs font-bold hover:border-[var(--tc-accent)]"
                      >
                        Open
                      </button>
                      <button
                        onClick={() => handleJoin(c.id)}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-bold ${
                          joined ? 'bg-[var(--tc-surface-muted)] text-[var(--tc-muted)]' : 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                        }`}
                      >
                        {joined ? 'Joined' : 'Join'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
