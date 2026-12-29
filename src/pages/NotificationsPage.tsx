import { useEffect, useState } from 'react';
import { Bell, CheckCheck, Heart, MessageCircle, UserPlus, AtSign, Sparkles, Cake, Radio, X, Repeat2, ChevronRight } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { formatRelativeTime } from '../lib/utils';
import type { NotificationItem, PostItem } from '../types';
import { TCLoader } from '../components/TCLoader';
import { PostCard } from '../components/PostCard';

function getNotifVisual(type: string) {
  switch (type) {
    case 'like':
      return { icon: Heart, bg: 'bg-rose-500/15 text-rose-400 border-rose-500/25' };
    case 'comment':
    case 'story_reply':
    case 'story_comment':
      return { icon: MessageCircle, bg: 'bg-sky-500/15 text-sky-400 border-sky-500/25' };
    case 'repost':
      return { icon: Repeat2, bg: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25' };
    case 'follow':
      return { icon: UserPlus, bg: 'bg-[var(--tc-accent-soft)] text-[var(--tc-accent)] border-[var(--tc-accent)]/30' };
    case 'mention':
      return { icon: AtSign, bg: 'bg-amber-500/15 text-amber-400 border-amber-500/25' };
    case 'birthday':
      return { icon: Cake, bg: 'bg-pink-500/15 text-pink-400 border-pink-500/25' };
    case 'live':
      return { icon: Radio, bg: 'bg-purple-500/15 text-purple-400 border-purple-500/25' };
    default:
      return { icon: Sparkles, bg: 'bg-[var(--tc-accent-soft)] text-[var(--tc-accent)] border-[var(--tc-accent)]/25' };
  }
}

export function NotificationsPage() {
  const { setUnreadNotifications, showToast, openUserProfile, openStoryModalForUser, setActiveSection } = useApp();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activePost, setActivePost] = useState<PostItem | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications');
      const list = (res.notifications || []).filter((n) => n.type !== 'message');
      setItems(list);
      setUnreadNotifications(list.filter((n) => !n.isRead).length);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const markAllRead = async () => {
    try {
      await apiFetch('/api/notifications/read-all', { method: 'POST' });
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadNotifications(0);
      showToast('All notifications marked read.', 'success');
    } catch {
      // ignore
    }
  };

  const handleOpenNotification = async (n: NotificationItem) => {
    setOpeningId(n.id);
    if (!n.isRead) {
      apiFetch(`/api/notifications/${n.id}/read`, { method: 'POST' }).catch(() => {});
      setItems((prev) => {
        const next = prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x));
        setUnreadNotifications(next.filter((x) => !x.isRead).length);
        return next;
      });
    }

    try {
      const t = (n.type || '').toLowerCase();
      const targetType = (n.targetType || '').toLowerCase();

      if (t === 'follow' || t === 'birthday') {
        if (n.actorId) openUserProfile(n.actorId);
        return;
      }
      if (t === 'live' || targetType === 'live') {
        setActiveSection('live');
        return;
      }
      if (t === 'faceoff' || targetType === 'faceoff') {
        setActiveSection('faceoff');
        return;
      }
      if (t === 'mood' || targetType === 'mood') {
        setActiveSection('moods');
        return;
      }
      if (t.startsWith('story') || targetType === 'story') {
        if (n.actorId) {
          openStoryModalForUser(n.actorId);
        } else {
          setActiveSection('home');
        }
        return;
      }
      if (
        n.targetId &&
        (t === 'like' || t === 'comment' || t === 'repost' || t === 'mention' || targetType === 'post' || targetType === 'reel')
      ) {
        try {
          const res = await apiFetch<{ post: PostItem }>(`/api/posts/${encodeURIComponent(n.targetId)}`);
          if (res.post) {
            if (res.post.kind === 'reel') {
              setActivePost(res.post);
            } else {
              setActivePost(res.post);
            }
            return;
          }
        } catch {
          if (t === 'mention' && n.actorId) {
            openUserProfile(n.actorId);
            return;
          }
          showToast('That post is no longer available.', 'info');
          return;
        }
      }
      if (n.actorId) {
        openUserProfile(n.actorId);
      }
    } finally {
      setOpeningId(null);
    }
  };

  const unreadCount = items.filter((n) => !n.isRead).length;

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="tc-card p-5 flex items-center justify-between gap-3 flex-wrap">
        <div>
          <div className="flex items-center gap-2 text-[var(--tc-accent)] text-xs font-bold uppercase tracking-wider mb-0.5">
            <Bell className="w-3.5 h-3.5" /> Activity Center
          </div>
          <h1 className="font-display text-2xl font-extrabold flex items-center gap-2">
            Notifications
            {unreadCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] text-[11px] font-extrabold">
                {unreadCount} new
              </span>
            )}
          </h1>
          <p className="text-xs text-[var(--tc-muted)]">
            Likes, comments, follows, mentions, and updates. Tap any item to jump straight to it.
          </p>
        </div>
        {items.length > 0 && (
          <button
            onClick={markAllRead}
            className="tc-btn-ghost px-3.5 py-2 text-xs font-bold flex items-center gap-1.5"
          >
            <CheckCheck className="w-4 h-4 text-[var(--tc-accent)]" /> Mark all read
          </button>
        )}
      </div>

      {loading ? (
        <div className="py-16 flex justify-center">
          <TCLoader label="Loading activity..." />
        </div>
      ) : items.length === 0 ? (
        <div className="tc-card p-12 text-center space-y-2.5 text-[var(--tc-muted)]">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[var(--tc-accent-soft)] flex items-center justify-center">
            <Bell className="w-6 h-6 text-[var(--tc-accent)]" />
          </div>
          <p className="font-display font-bold text-sm text-[var(--tc-ink)]">All caught up</p>
          <p className="text-xs">New likes, comments, mentions, and follows will appear here.</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((n) => {
            const visual = getNotifVisual(n.type);
            const Icon = visual.icon;
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => handleOpenNotification(n)}
                disabled={openingId === n.id}
                className={`relative w-full text-left tc-card p-4 flex items-center gap-3.5 transition hover:border-[var(--tc-accent)]/60 overflow-hidden cursor-pointer disabled:opacity-70 ${
                  !n.isRead ? 'border-[var(--tc-accent)]/40 bg-[var(--tc-accent-soft)]/30' : ''
                }`}
              >
                {!n.isRead && (
                  <span className="absolute left-0 inset-y-0 w-1 bg-[var(--tc-accent)]" aria-hidden="true" />
                )}
                <div className={`w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0 ${visual.bg}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0 space-y-0.5">
                  <p className={`text-xs leading-relaxed ${!n.isRead ? 'font-bold text-[var(--tc-ink)]' : 'font-medium text-[var(--tc-ink)]/90'}`}>
                    {n.message}
                  </p>
                  <div className="flex items-center gap-2 text-[10px] text-[var(--tc-muted)]">
                    <span className="capitalize">{(n.type || 'activity').replace('_', ' ')}</span>
                    <span>·</span>
                    <span>{formatRelativeTime(n.createdAt)}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {!n.isRead && <span className="w-2.5 h-2.5 rounded-full bg-[var(--tc-accent)]" />}
                  <ChevronRight className="w-4 h-4 text-[var(--tc-muted)]" />
                </div>
              </button>
            );
          })}
        </div>
      )}

      {activePost && (
        <div
          className="fixed inset-0 z-[85] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setActivePost(null)}
        >
          <div className="w-full max-w-lg my-auto space-y-2" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-bold text-white/90 uppercase tracking-wider">
                {activePost.kind === 'reel' ? 'Reel' : 'Post'} from notification
              </span>
              <button
                type="button"
                onClick={() => setActivePost(null)}
                className="p-1.5 rounded-full bg-white/10 text-white hover:bg-white/20"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <PostCard
              post={activePost}
              onUpdated={(p) => setActivePost(p)}
              onDeleted={() => setActivePost(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
