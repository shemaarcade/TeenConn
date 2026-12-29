import { useEffect, useState } from 'react';
import {
  X,
  Search,
  Send,
  Bookmark,
  Download,
  Copy,
  Check,
  Share2,
  PlusCircle,
} from 'lucide-react';
import type { PostItem, UserProfile } from '../types';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { safeUrl } from '../lib/utils';
import { Avatar } from './Avatar';

export function ShareModal({
  open,
  post,
  isSaved,
  onClose,
  onToggleSave,
  onPutOnStory,
}: {
  open: boolean;
  post: PostItem;
  isSaved: boolean;
  onClose: () => void;
  onToggleSave: () => void;
  onPutOnStory?: () => void;
}) {
  const { user, showToast } = useApp();
  const [friends, setFriends] = useState<UserProfile[]>([]);
  const [query, setQuery] = useState('');
  const [sentTo, setSentTo] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    apiFetch<{ users: UserProfile[] }>('/api/users')
      .then((res) => setFriends((res.users || []).filter((u) => u.uid !== user?.uid)))
      .catch(() => {});
  }, [open, user?.uid]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const filteredFriends = friends.filter(
    (f) => !q || f.displayName.toLowerCase().includes(q) || f.username.toLowerCase().includes(q)
  );

  const shareUrl = `${window.location.origin}/?post=${encodeURIComponent(post.id)}`;
  const shareText = `${post.authorName} (@${post.authorUsername}) on teenConn: "${(post.content || '').slice(0, 120)}"`;
  const encodedText = encodeURIComponent(`${shareText} ${shareUrl}`);
  const encodedUrl = encodeURIComponent(shareUrl);
  const mediaUrl = safeUrl(post.mediaUrl);

  const sendToFriend = async (friend: UserProfile) => {
    try {
      const convRes = await apiFetch<{ conversation: { id: string } }>('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({ memberIds: [friend.uid], title: friend.displayName }),
      });
      await apiFetch(`/api/conversations/${convRes.conversation.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          type: 'post_share',
          text: post.content ? `Check this out: "${post.content.slice(0, 80)}"` : 'Shared a post with you',
          postShare: {
            postId: post.id,
            authorUsername: post.authorUsername,
            content: post.content,
            mediaUrl: post.mediaUrl,
            mediaType: post.mediaType,
          },
        }),
      });
      setSentTo((prev) => new Set(prev).add(friend.uid));
      showToast(`Sent to @${friend.username}!`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not share with friend.', 'error');
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      showToast('Link copied!', 'success');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast('Could not copy link.', 'error');
    }
  };

  const openExternal = (href: string) => {
    const a = document.createElement('a');
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="fixed inset-0 z-[85] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-sm">
      <div className="tc-card w-full sm:max-w-md rounded-b-none sm:rounded-3xl p-5 shadow-2xl space-y-4 max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Share2 className="w-4 h-4 text-[var(--tc-accent)]" />
            <h3 className="font-display font-bold text-base">Share Post</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--tc-surface-muted)]"
            aria-label="Close share sheet"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Auto-search teenConn Friends */}
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--tc-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search teenConn friends to send..."
            className="tc-input w-full pl-9 pr-3 py-2 text-xs"
          />
        </div>

        <div className="overflow-y-auto max-h-44 space-y-1.5 pr-1">
          {filteredFriends.length === 0 ? (
            <div className="text-center py-4 text-xs text-[var(--tc-muted)]">No friends found.</div>
          ) : (
            filteredFriends.map((f) => {
              const sent = sentTo.has(f.uid);
              return (
                <div key={f.uid} className="flex items-center justify-between gap-2 p-2 rounded-xl hover:bg-[var(--tc-surface-muted)]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={f.displayName} photoUrl={f.photoUrl} size={34} />
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">{f.displayName}</div>
                      <div className="text-[11px] text-[var(--tc-muted)] truncate">@{f.username}</div>
                    </div>
                  </div>
                  <button
                    disabled={sent}
                    onClick={() => sendToFriend(f)}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 ${
                      sent
                        ? 'bg-[var(--tc-surface-muted)] text-[var(--tc-accent)]'
                        : 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                    }`}
                  >
                    {sent ? <Check className="w-3.5 h-3.5" /> : <Send className="w-3 h-3" />}
                    {sent ? 'Sent' : 'Send'}
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Save, Put on Story & Download options inside Share */}
        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--tc-border)]">
          <button
            onClick={onToggleSave}
            className="flex flex-col items-center gap-1.5 py-2.5 rounded-xl bg-[var(--tc-surface-muted)] hover:border-[var(--tc-accent)] border border-transparent text-[11px] font-semibold"
          >
            <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-[var(--tc-accent)] text-[var(--tc-accent)]' : ''}`} />
            <span>{isSaved ? 'Saved' : 'Save'}</span>
          </button>

          {onPutOnStory && (
            <button
              onClick={() => {
                onPutOnStory();
                onClose();
              }}
              className="flex flex-col items-center gap-1.5 py-2.5 rounded-xl bg-[var(--tc-surface-muted)] hover:border-[var(--tc-accent)] border border-transparent text-[11px] font-semibold"
            >
              <PlusCircle className="w-4 h-4 text-[var(--tc-accent)]" />
              <span>Add Story</span>
            </button>
          )}

          {mediaUrl && post.allowDownload !== false ? (
            <a
              href={mediaUrl}
              download
              className="flex flex-col items-center gap-1.5 py-2.5 rounded-xl bg-[var(--tc-surface-muted)] hover:border-[var(--tc-accent)] border border-transparent text-[11px] font-semibold"
            >
              <Download className="w-4 h-4 text-[var(--tc-accent)]" />
              <span>Download</span>
            </a>
          ) : (
            <button
              onClick={handleCopy}
              className="flex flex-col items-center gap-1.5 py-2.5 rounded-xl bg-[var(--tc-surface-muted)] hover:border-[var(--tc-accent)] border border-transparent text-[11px] font-semibold"
            >
              {copied ? <Check className="w-4 h-4 text-[var(--tc-accent)]" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'Copied' : 'Copy Link'}</span>
            </button>
          )}
        </div>

        {/* External Platforms: WhatsApp, Facebook, X, Telegram, Copy */}
        <div className="pt-2 border-t border-[var(--tc-border)]">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--tc-muted)] mb-2">
            Share to other apps
          </div>
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              onClick={() => openExternal(`https://wa.me/?text=${encodedText}`)}
              className="px-3 py-2 rounded-xl bg-emerald-600/20 text-emerald-400 border border-emerald-500/30 text-xs font-bold whitespace-nowrap"
            >
              WhatsApp
            </button>
            <button
              onClick={() => openExternal(`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`)}
              className="px-3 py-2 rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/30 text-xs font-bold whitespace-nowrap"
            >
              Facebook
            </button>
            <button
              onClick={() => openExternal(`https://twitter.com/intent/tweet?text=${encodedText}`)}
              className="px-3 py-2 rounded-xl bg-zinc-500/20 text-zinc-200 border border-zinc-500/30 text-xs font-bold whitespace-nowrap"
            >
              X
            </button>
            <button
              onClick={() => openExternal(`https://t.me/share/url?url=${encodedUrl}&text=${encodeURIComponent(shareText)}`)}
              className="px-3 py-2 rounded-xl bg-sky-500/20 text-sky-400 border border-sky-500/30 text-xs font-bold whitespace-nowrap"
            >
              Telegram
            </button>
            <button
              onClick={handleCopy}
              className="px-3 py-2 rounded-xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] text-xs font-bold whitespace-nowrap"
            >
              {copied ? 'Copied!' : 'Copy Link'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
