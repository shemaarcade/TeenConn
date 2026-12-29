import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Contact,
  MessageCircle,
  Search,
  Share2,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import type { UserProfile } from '../types';
import { Avatar } from '../components/Avatar';
import { VibeBadge } from '../components/VibeBadge';

type FriendsSuggestion = UserProfile & {
  isFollowing?: boolean;
  followsYou?: boolean;
  mutualFriendsCount?: number;
  mutualFriendsPreview?: Array<{ uid: string; displayName: string; username: string; photoUrl?: string }>;
  sharedInterests?: number;
  sameLocation?: boolean;
};

export function FriendsPage() {
  const { user, openUserProfile, openDirectMessage, showToast } = useApp();
  const [requests, setRequests] = useState<FriendsSuggestion[]>([]);
  const [suggestions, setSuggestions] = useState<FriendsSuggestion[]>([]);
  const [followingList, setFollowingList] = useState<FriendsSuggestion[]>([]);
  const [followingSet, setFollowingSet] = useState<Set<string>>(new Set());
  const [matched, setMatched] = useState<FriendsSuggestion[]>([]);
  const [inviteList, setInviteList] = useState<Array<{ name?: string; email?: string; phone?: string }>>([]);
  const [manualInput, setManualInput] = useState('');
  const [showManual, setShowManual] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const loadFriendsOverview = async () => {
    try {
      const res = await apiFetch<{
        requests: FriendsSuggestion[];
        suggestions: FriendsSuggestion[];
        following: FriendsSuggestion[];
      }>('/api/friends/overview');
      setRequests(res.requests || []);
      setSuggestions(res.suggestions || []);
      setFollowingList(res.following || []);
      setFollowingSet(new Set((res.following || []).map((u) => u.uid)));
    } catch {
      // fallback to /api/users if overview unavailable
      try {
        const res = await apiFetch<{ users: FriendsSuggestion[] }>('/api/users');
        const others = (res.users || []).filter((u) => u.uid !== user?.uid);
        setSuggestions(others.filter((u) => !u.isFollowing));
        setFollowingList(others.filter((u) => u.isFollowing));
        setFollowingSet(new Set(others.filter((u) => u.isFollowing).map((u) => u.uid)));
      } catch {
        // ignore
      }
    }
  };

  useEffect(() => {
    loadFriendsOverview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const matchContacts = async (entries: Array<{ name?: string; email?: string; phone?: string }>) => {
    setSyncing(true);
    try {
      const res = await apiFetch<{
        matched: FriendsSuggestion[];
        unmatched: Array<{ name: string; contact: string }>;
      }>('/api/contacts/match', {
        method: 'POST',
        body: JSON.stringify({ contacts: entries }),
      });
      setMatched(res.matched || []);
      setInviteList(
        (res.unmatched || []).map((u) =>
          u.contact.includes('@') ? { name: u.name, email: u.contact } : { name: u.name, phone: u.contact }
        )
      );
      showToast(
        res.matched?.length
          ? `Found ${res.matched.length} friend(s) already on teenConn!`
          : 'No existing accounts matched yet — invite them below!',
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Could not check contacts.', 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleRequestDeviceContacts = async () => {
    const nav = navigator as any;
    if (nav.contacts && typeof nav.contacts.select === 'function') {
      try {
        const picked = await nav.contacts.select(['name', 'email', 'tel'], { multiple: true });
        if (!picked || picked.length === 0) return;
        const normalized = picked.map((c: any) => ({
          name: c.name?.[0] || 'Friend',
          email: c.email?.[0] || undefined,
          phone: c.tel?.[0] || undefined,
        }));
        await matchContacts(normalized);
      } catch {
        showToast('Contact permission was canceled.', 'info');
      }
    } else {
      setShowManual(true);
      showToast('Your browser does not support direct contact picking — paste emails or phones instead.', 'info');
    }
  };

  const handleManualCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = manualInput
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (lines.length === 0) return;
    const entries = lines.map((line) =>
      line.includes('@') ? { name: line.split('@')[0], email: line } : { name: line, phone: line }
    );
    await matchContacts(entries);
  };

  const handleFollowToggle = async (targetUid: string, isAcceptingRequest = false) => {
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
      if (isAcceptingRequest && res.following) {
        showToast('Confirmed! You are now mutual friends.', 'success');
      }
      await loadFriendsOverview();
    } catch (err: any) {
      showToast(err?.message || 'Could not update follow.', 'error');
    }
  };

  const handleDismissRequest = async (requesterUid: string) => {
    try {
      await apiFetch(`/api/users/${requesterUid}/dismiss-follower`, { method: 'POST' });
      setRequests((prev) => prev.filter((u) => u.uid !== requesterUid));
      showToast('Follow request removed.', 'info');
    } catch (err: any) {
      showToast(err?.message || 'Could not remove request.', 'error');
    }
  };

  const handleInvite = async (name?: string) => {
    const msg = `Hey${name ? ` ${name}` : ''}! Join me on teenConn — ${window.location.origin}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Join me on teenConn', text: msg });
      else if (navigator.clipboard) {
        await navigator.clipboard.writeText(msg);
        showToast('Invite link copied to clipboard!', 'success');
      }
    } catch {
      // cancelled
    }
  };

  const matchSearch = (u: FriendsSuggestion) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      u.displayName.toLowerCase().includes(q) ||
      u.username.toLowerCase().includes(q) ||
      (u.broadLocation || '').toLowerCase().includes(q)
    );
  };

  const filteredRequests = useMemo(() => requests.filter(matchSearch), [requests, searchQuery]);
  const filteredSuggestions = useMemo(() => suggestions.filter(matchSearch), [suggestions, searchQuery]);
  const filteredMatched = useMemo(() => matched.filter(matchSearch), [matched, searchQuery]);
  const filteredFollowing = useMemo(() => followingList.filter(matchSearch), [followingList, searchQuery]);

  const renderMutualLine = (u: FriendsSuggestion) => {
    const count = u.mutualFriendsCount || 0;
    const hints: string[] = [];
    if (count > 0) hints.push(`${count} mutual ${count === 1 ? 'friend' : 'friends'}`);
    if (u.sameLocation && u.broadLocation) hints.push(u.broadLocation);
    else if (u.sharedInterests && u.sharedInterests > 0) hints.push(`${u.sharedInterests} shared interests`);
    if (hints.length === 0) return null;
    return (
      <div className="text-[11px] text-[var(--tc-accent)]/90 font-semibold truncate flex items-center gap-1.5 mt-0.5">
        {(u.mutualFriendsPreview || []).length > 0 && (
          <span className="flex -space-x-1.5 shrink-0">
            {(u.mutualFriendsPreview || []).slice(0, 2).map((mf) => (
              <span key={mf.uid} className="rounded-full ring-1 ring-[var(--tc-surface)]">
                <Avatar name={mf.displayName} photoUrl={mf.photoUrl} size={14} />
              </span>
            ))}
          </span>
        )}
        <span className="truncate">{hints.join(' · ')}</span>
      </div>
    );
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">Friends</h1>
          <p className="text-xs text-[var(--tc-muted)]">
            Accept follow requests, discover people you may know, and sync your contacts.
          </p>
        </div>

        <div className="relative sm:w-64">
          <Search className="w-3.5 h-3.5 text-[var(--tc-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter friends..."
            className="tc-input w-full pl-9 pr-3 py-2 text-xs"
          />
        </div>
      </div>

      {/* Follow Requests (People who followed/requested to follow you) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--tc-accent)]">
            <UserCheck className="w-4 h-4" />
            <span>Follow Requests</span>
            {requests.length > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] text-[10px] font-extrabold">
                {requests.length}
              </span>
            )}
          </div>
        </div>

        {filteredRequests.length === 0 ? (
          <div className="tc-card px-4 py-5 text-xs text-[var(--tc-muted)] text-center">
            No pending follow requests right now.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {filteredRequests.map((u) => (
              <div key={u.uid} className="tc-card p-3.5 flex items-center justify-between gap-2 border-[var(--tc-accent)]/35">
                <button
                  type="button"
                  onClick={() => openUserProfile(u.uid)}
                  className="flex items-center gap-3 min-w-0 text-left flex-1"
                >
                  <Avatar name={u.displayName} photoUrl={u.photoUrl} size={42} ring />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 text-sm font-bold truncate">
                      <span className="truncate">{u.displayName}</span>
                      <VibeBadge vibeScore={u.vibeScore} isVerified={u.isVerified} size={13} />
                    </div>
                    <div className="text-xs text-[var(--tc-muted)] truncate">@{u.username} · wants to connect</div>
                    {renderMutualLine(u)}
                  </div>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleFollowToggle(u.uid, true)}
                    className="px-3 py-1.5 rounded-xl bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] text-xs font-extrabold"
                  >
                    Follow back
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDismissRequest(u.uid)}
                    className="p-1.5 rounded-xl border border-[var(--tc-border)] text-[var(--tc-muted)] hover:text-red-400 hover:bg-red-500/10"
                    title="Remove request"
                    aria-label="Remove request"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* People You May Know */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--tc-muted)]">
          <Users className="w-3.5 h-3.5 text-[var(--tc-accent)]" /> People you may know
        </div>
        {filteredSuggestions.length === 0 ? (
          <div className="tc-card p-8 text-center text-xs text-[var(--tc-muted)]">
            {searchQuery
              ? `No suggestions matching "${searchQuery}".`
              : 'You are caught up with everyone on teenConn right now! Share your invite link to bring more friends.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {filteredSuggestions.map((u) => {
              const isFol = followingSet.has(u.uid);
              return (
                <div key={u.uid} className="tc-card p-3.5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openUserProfile(u.uid)}
                    className="flex items-center gap-3 min-w-0 text-left flex-1"
                  >
                    <Avatar name={u.displayName} photoUrl={u.photoUrl} size={42} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 text-sm font-bold truncate">
                        <span className="truncate">{u.displayName}</span>
                        <VibeBadge vibeScore={u.vibeScore} isVerified={u.isVerified} size={13} />
                      </div>
                      <div className="text-xs text-[var(--tc-muted)] truncate">
                        @{u.username}
                        {u.broadLocation ? ` · ${u.broadLocation}` : ''}
                      </div>
                      {renderMutualLine(u)}
                    </div>
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openDirectMessage({ uid: u.uid, displayName: u.displayName })}
                      className="p-2 rounded-xl border border-[var(--tc-border)] hover:border-[var(--tc-accent)] text-[var(--tc-accent)]"
                      title="Message"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFollowToggle(u.uid)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 ${
                        isFol
                          ? 'bg-[var(--tc-surface-muted)] text-[var(--tc-muted)]'
                          : 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                      }`}
                    >
                      {isFol ? 'Following' : 'Follow'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Contacts Permission Banner */}
      <div className="tc-card p-5 sm:p-6 border-[var(--tc-accent)]/35 bg-gradient-to-br from-[var(--tc-accent-soft)] to-transparent space-y-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] flex items-center justify-center shrink-0">
            <Contact className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="font-display font-bold text-base">Allow contact access to find friends</h2>
            <p className="text-xs text-[var(--tc-muted)] mt-1 leading-relaxed">
              With your permission, teenConn checks emails or phone numbers you select to show friends you can follow or invite. We never spam your contacts.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={handleRequestDeviceContacts}
            disabled={syncing}
            className="tc-btn-primary px-4 py-2 text-xs font-bold flex items-center gap-2"
          >
            <UserPlus className="w-4 h-4" />
            {syncing ? 'Checking...' : 'Allow Contacts'}
          </button>
          <button
            onClick={() => setShowManual((v) => !v)}
            className="tc-btn-ghost px-4 py-2 text-xs font-semibold"
          >
            Enter emails / phones
          </button>
          <button
            onClick={() => handleInvite()}
            className="tc-btn-ghost px-4 py-2 text-xs font-semibold flex items-center gap-1.5"
          >
            <Share2 className="w-3.5 h-3.5" /> Share Invite Link
          </button>
        </div>

        {showManual && (
          <form onSubmit={handleManualCheck} className="pt-2 space-y-2">
            <textarea
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              rows={2}
              placeholder="Paste emails or phone numbers separated by commas..."
              className="tc-input w-full px-3 py-2 text-xs resize-none"
            />
            <button type="submit" disabled={syncing} className="tc-btn-primary px-4 py-1.5 text-xs font-bold">
              Find matches
            </button>
          </form>
        )}
      </div>

      {/* Matched Friends from Contacts */}
      {filteredMatched.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--tc-accent)]">
            <Sparkles className="w-3.5 h-3.5" /> Friends from your contacts
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {filteredMatched.map((u) => {
              const isFol = followingSet.has(u.uid);
              return (
                <div key={u.uid} className="tc-card p-3.5 flex items-center justify-between gap-2">
                  <button
                    onClick={() => openUserProfile(u.uid)}
                    className="flex items-center gap-3 min-w-0 text-left flex-1"
                  >
                    <Avatar name={u.displayName} photoUrl={u.photoUrl} size={42} ring />
                    <div className="min-w-0">
                      <div className="text-sm font-bold truncate">{u.displayName}</div>
                      <div className="text-xs text-[var(--tc-muted)] truncate">@{u.username}</div>
                      {renderMutualLine(u)}
                    </div>
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => openDirectMessage({ uid: u.uid, displayName: u.displayName })}
                      className="p-2 rounded-xl border border-[var(--tc-border)] hover:border-[var(--tc-accent)] text-[var(--tc-accent)]"
                      title="Message"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleFollowToggle(u.uid)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 ${
                        isFol
                          ? 'bg-[var(--tc-surface-muted)] text-[var(--tc-muted)]'
                          : 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                      }`}
                    >
                      {isFol ? <Check className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                      {isFol ? 'Following' : 'Follow'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Invite unmatched contacts */}
      {inviteList.length > 0 && (
        <div className="space-y-2.5">
          <div className="text-xs font-bold uppercase tracking-wider text-[var(--tc-muted)]">
            Invite to teenConn
          </div>
          <div className="tc-card divide-y divide-[var(--tc-border)]">
            {inviteList.map((c, idx) => (
              <div key={idx} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{c.name || 'Friend'}</div>
                  <div className="text-[11px] text-[var(--tc-muted)] truncate">{c.email || c.phone}</div>
                </div>
                <button
                  onClick={() => handleInvite(c.name)}
                  className="px-3 py-1.5 rounded-xl bg-[var(--tc-surface-muted)] hover:bg-[var(--tc-accent)] hover:text-[var(--tc-accent-ink)] text-xs font-bold transition-colors"
                >
                  Invite
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Connected / Following */}
      {filteredFollowing.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--tc-muted)]">
            <Check className="w-3.5 h-3.5 text-[var(--tc-accent)]" /> Your Connections ({filteredFollowing.length})
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {filteredFollowing.map((u) => (
              <div key={u.uid} className="tc-card p-3.5 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => openUserProfile(u.uid)}
                  className="flex items-center gap-3 min-w-0 text-left flex-1"
                >
                  <Avatar name={u.displayName} photoUrl={u.photoUrl} size={40} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 text-sm font-bold truncate">
                      <span className="truncate">{u.displayName}</span>
                      <VibeBadge vibeScore={u.vibeScore} isVerified={u.isVerified} size={13} />
                    </div>
                    <div className="text-xs text-[var(--tc-muted)] truncate">
                      @{u.username}
                      {u.followsYou ? ' · Mutual' : ''}
                    </div>
                    {renderMutualLine(u)}
                  </div>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openDirectMessage({ uid: u.uid, displayName: u.displayName })}
                    className="p-2 rounded-xl border border-[var(--tc-border)] hover:border-[var(--tc-accent)] text-[var(--tc-accent)]"
                    title="Message"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFollowToggle(u.uid)}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-[var(--tc-surface-muted)] text-[var(--tc-muted)] hover:text-red-400"
                  >
                    Following
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
