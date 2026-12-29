import { useEffect, useState } from 'react';
import { Heart, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import type { UserProfile } from '../types';
import { Avatar } from './Avatar';
import { VibeBadge } from './VibeBadge';

export function LikesModal({
  open,
  targetType,
  targetId,
  countHint = 0,
  onClose,
}: {
  open: boolean;
  targetType: 'post' | 'story';
  targetId: string;
  countHint?: number;
  onClose: () => void;
}) {
  const { openUserProfile } = useApp();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [total, setTotal] = useState(countHint);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !targetId) return;
    setLoading(true);
    const url = targetType === 'story' ? `/api/stories/${targetId}/likes` : `/api/posts/${targetId}/likes`;
    apiFetch<{ users: UserProfile[]; total: number }>(url)
      .then((res) => {
        setUsers(res.users || []);
        setTotal(res.total ?? res.users?.length ?? countHint);
      })
      .catch(() => {
        setUsers([]);
        setTotal(countHint);
      })
      .finally(() => setLoading(false));
  }, [open, targetType, targetId, countHint]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="tc-card w-full max-w-sm max-h-[75vh] flex flex-col overflow-hidden shadow-2xl border border-[var(--tc-border)]"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--tc-border)]">
          <h3 className="font-display font-bold text-sm flex items-center gap-2">
            <Heart className="w-4 h-4 fill-[var(--tc-accent)] text-[var(--tc-accent)]" />
            <span>Liked by ({total})</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--tc-surface-muted)]"
            aria-label="Close likes list"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {loading ? (
            <p className="text-center text-xs text-[var(--tc-muted)] py-8">Loading likes...</p>
          ) : users.length === 0 ? (
            <p className="text-center text-xs text-[var(--tc-muted)] py-8">
              {total > 0 ? 'Older likes were recorded before profile tracking.' : 'No likes yet.'}
            </p>
          ) : (
            users.map((u) => (
              <button
                key={u.uid}
                type="button"
                onClick={() => {
                  onClose();
                  openUserProfile(u.uid);
                }}
                className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-[var(--tc-surface-muted)] text-left transition"
              >
                <Avatar name={u.displayName} photoUrl={u.photoUrl} vibeScore={u.vibeScore} size={36} />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold flex items-center gap-1 truncate">
                    <span className="truncate">{u.displayName}</span>
                    <VibeBadge vibeScore={u.vibeScore} isVerified={u.isVerified} size={12} />
                  </div>
                  <div className="text-[11px] text-[var(--tc-muted)] truncate">@{u.username}</div>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
