import React, { useEffect, useMemo, useState } from 'react';
import {
  Shield,
  Users,
  Flag,
  Palette,
  Megaphone,
  Check,
  Search,
  MessageCircle,
  Upload,
  X,
  ClipboardList,
  Server,
  Download,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch, getAuthToken } from '../lib/api';
import { formatRelativeTime, uploadMediaFile } from '../lib/utils';
import type {
  AdOrderItem,
  AnnouncementItem,
  AuditLogItem,
  ConversationItem,
  PostItem,
  ReportItem,
  SecurityEventItem,
  SecuritySummary,
  UserProfile,
} from '../types';
import { Avatar } from '../components/Avatar';
import { TCLoader } from '../components/TCLoader';

type AdminTab = 'overview' | 'users' | 'messages' | 'ads' | 'reports' | 'branding' | 'security' | 'system' | 'logs';

export function AdminPage() {
  const { isAdmin, isSuperAdmin, settings, refreshSettings, showToast } = useApp();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [adOrders, setAdOrders] = useState<AdOrderItem[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [securityEvents, setSecurityEvents] = useState<SecurityEventItem[]>([]);
  const [securityFilter, setSecurityFilter] = useState<string>('all');
  const [securitySummary, setSecuritySummary] = useState<SecuritySummary>({
    registrationAttempts: 0,
    successfulRegistrations: 0,
    duplicateAttempts: 0,
    recoveryAttempts: 0,
    failedRecoveries: 0,
    recoveryLockouts: 0,
    completedResets: 0,
    failedLogins: 0,
  });
  const [counts, setCounts] = useState({
    faceoffs: 0,
    communities: 0,
    liveSessions: 0,
    conversations: 0,
    stories: 0,
    adOrders: 0,
  });

  // Search & user inspection
  const [userQuery, setUserQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [selectedConvo, setSelectedConvo] = useState<ConversationItem | null>(null);
  const [adminTempPwd, setAdminTempPwd] = useState('');
  const [resettingPwd, setResettingPwd] = useState(false);

  // Appearance & Branding (no-code)
  const [appName, setAppName] = useState(settings.appName || 'teenConn');
  const [tagline, setTagline] = useState(settings.tagline || '');
  const [primaryColor, setPrimaryColor] = useState(settings.primaryColor || '#a3e635');
  const [logoUrl, setLogoUrl] = useState(settings.logoUrl || '');
  const [iconUrl, setIconUrl] = useState(settings.iconUrl || '');
  const [banner, setBanner] = useState(settings.announcementBanner || '');
  const [maintenanceMode, setMaintenanceMode] = useState(Boolean(settings.maintenanceMode));
  const [uploadingAsset, setUploadingAsset] = useState<'logo' | 'icon' | null>(null);

  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');

  // System & Controls state
  const [systemStatus, setSystemStatus] = useState<any>(null);
  const [sysVersion, setSysVersion] = useState(settings.appVersion || '2.0.0');
  const [sysNotes, setSysNotes] = useState(settings.releaseNotes || '');
  const [sysPublicUrl, setSysPublicUrl] = useState(
    settings.publicAppUrl || 'https://ais-pre-sawujk5izy5ktgjphj2bfu-1059558555854.asia-east1.run.app'
  );
  const [inactivityHours, setInactivityHours] = useState(settings.sessionConfig?.inactivityHours ?? 5);
  const [rememberMeDays, setRememberMeDays] = useState(settings.sessionConfig?.rememberMeDays ?? 14);
  const [allowPersistentLogin, setAllowPersistentLogin] = useState(
    settings.sessionConfig?.allowPersistentLogin !== false
  );
  const [storyExpiryHours, setStoryExpiryHours] = useState(settings.storageConfig?.storyExpiryHours ?? 24);
  const [searchEnabled, setSearchEnabled] = useState(settings.searchConfig?.enabled !== false);
  const [recEnabled, setRecEnabled] = useState(settings.recommendationConfig?.enabled !== false);
  const [pwaAutoPrompt, setPwaAutoPrompt] = useState(settings.pwaConfig?.autoUpdatePrompt !== false);
  const [savingSystem, setSavingSystem] = useState(false);
  const [exportingZip, setExportingZip] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{
        users: UserProfile[];
        posts: PostItem[];
        conversations?: ConversationItem[];
        adOrders?: AdOrderItem[];
        reports: ReportItem[];
        announcements: AnnouncementItem[];
        auditLogs?: AuditLogItem[];
        securityEvents?: SecurityEventItem[];
        securitySummary?: SecuritySummary;
        counts: typeof counts;
      }>('/api/admin/overview');
      setUsers(data.users || []);
      setPosts(data.posts || []);
      setConversations(data.conversations || []);
      setAdOrders(data.adOrders || []);
      setReports(data.reports || []);
      setAnnouncements(data.announcements || []);
      setAuditLogs(data.auditLogs || []);
      setSecurityEvents(data.securityEvents || []);
      if (data.securitySummary) setSecuritySummary(data.securitySummary);
      if (data.counts) setCounts((c) => ({ ...c, ...data.counts }));
      try {
        const sys = await apiFetch<any>('/api/admin/system-status');
        setSystemStatus(sys);
        if (sys.appVersion) setSysVersion(sys.appVersion);
        if (sys.releaseNotes) setSysNotes(sys.releaseNotes);
        if (sys.publicAppUrl) setSysPublicUrl(sys.publicAppUrl);
        if (sys.settings?.sessionConfig) {
          setInactivityHours(sys.settings.sessionConfig.inactivityHours ?? 5);
          setRememberMeDays(sys.settings.sessionConfig.rememberMeDays ?? 14);
          setAllowPersistentLogin(sys.settings.sessionConfig.allowPersistentLogin !== false);
        }
        if (sys.settings?.storageConfig) {
          setStoryExpiryHours(sys.settings.storageConfig.storyExpiryHours ?? 24);
        }
        if (sys.settings?.searchConfig) {
          setSearchEnabled(sys.settings.searchConfig.enabled !== false);
        }
        if (sys.settings?.recommendationConfig) {
          setRecEnabled(sys.settings.recommendationConfig.enabled !== false);
        }
        if (sys.settings?.pwaConfig) {
          setPwaAutoPrompt(sys.settings.pwaConfig.autoUpdatePrompt !== false);
        }
      } catch {
        // ignore
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin]);

  const filteredUsers = useMemo(() => {
    const q = userQuery.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.phone || '').toLowerCase().includes(q)
    );
  }, [users, userQuery]);

  if (!isAdmin) {
    return (
      <div className="max-w-lg mx-auto tc-card p-10 text-center space-y-2">
        <Shield className="w-8 h-8 mx-auto text-red-400" />
        <h2 className="font-display font-bold text-lg">Admin access required</h2>
        <p className="text-xs text-[var(--tc-muted)]">This control centre is restricted to teenConn staff.</p>
      </div>
    );
  }

  const updateUser = async (uid: string, patch: Partial<UserProfile>) => {
    try {
      const res = await apiFetch<{ user: UserProfile }>(`/api/admin/users/${uid}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setUsers((prev) => prev.map((u) => (u.uid === uid ? res.user : u)));
      if (selectedUser?.uid === uid) setSelectedUser(res.user);
      showToast('User updated.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Update failed.', 'error');
    }
  };

  const resetUserPassword = async (uid: string, username: string) => {
    const tempPwd = adminTempPwd.trim();
    if (tempPwd.length < 6) {
      showToast('Temporary password must be at least 6 characters.', 'error');
      return;
    }
    setResettingPwd(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>(`/api/admin/users/${uid}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: tempPwd }),
      });
      setAdminTempPwd('');
      showToast(res.message || `Password reset for @${username}.`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not reset password.', 'error');
    } finally {
      setResettingPwd(false);
    }
  };

  const resolveReport = async (id: string, status: 'resolved' | 'dismissed') => {
    try {
      const res = await apiFetch<{ report: ReportItem }>(`/api/admin/reports/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setReports((prev) => prev.map((r) => (r.id === id ? res.report : r)));
      showToast(`Report ${status}.`, 'success');
    } catch {
      // ignore
    }
  };

  const updateAdStatus = async (id: string, status: 'active' | 'rejected') => {
    try {
      const res = await apiFetch<{ ad: AdOrderItem }>(`/api/admin/ads/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setAdOrders((prev) => prev.map((a) => (a.id === id ? res.ad : a)));
      showToast(`Ad marked ${status}.`, 'success');
    } catch {
      showToast('Could not update ad status.', 'error');
    }
  };

  const handleUploadBrandAsset = async (file: File, kind: 'logo' | 'icon') => {
    setUploadingAsset(kind);
    try {
      const res = await uploadMediaFile(file);
      if (kind === 'logo') setLogoUrl(res.url);
      else setIconUrl(res.url);
      showToast(`${kind === 'logo' ? 'Logo' : 'App Icon'} uploaded! Click Save Live Theme to apply.`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Upload failed.', 'error');
    } finally {
      setUploadingAsset(null);
    }
  };

  const saveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          appName: appName.trim() || 'teenConn',
          tagline: tagline.trim(),
          primaryColor,
          logoUrl: logoUrl.trim(),
          iconUrl: iconUrl.trim(),
          announcementBanner: banner.trim(),
          maintenanceMode,
        }),
      });
      await refreshSettings();
      showToast('Appearance & branding updated live!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not save settings.', 'error');
    }
  };

  const postAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    try {
      const res = await apiFetch<{ announcement: AnnouncementItem }>('/api/admin/announcements', {
        method: 'POST',
        body: JSON.stringify({ title: annTitle.trim(), body: annBody.trim(), category: 'update' }),
      });
      setAnnouncements((prev) => [res.announcement, ...prev]);
      setAnnTitle('');
      setAnnBody('');
      showToast('Announcement published!', 'success');
    } catch {
      // ignore
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <div className="flex items-center gap-2 text-[var(--tc-accent)] text-xs font-bold uppercase tracking-wider">
            <Shield className="w-4 h-4" /> Admin Control Centre
          </div>
          <h1 className="font-display text-2xl font-extrabold">teenConn Administration</h1>
        </div>
        <div className="flex gap-1 p-1 rounded-xl bg-[var(--tc-surface)] border border-[var(--tc-border)] overflow-x-auto no-scrollbar">
          {(['overview', 'users', 'messages', 'ads', 'reports', 'branding', 'security', 'system', 'logs'] as AdminTab[]).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold capitalize ${
                tab === t ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]' : 'text-[var(--tc-muted)]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="py-16 flex justify-center">
          <TCLoader label="Loading Admin Centre..." />
        </div>
      ) : (
        <>
          {tab === 'overview' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                ['Users', users.length],
                ['Posts', posts.length],
                ['Daily Drops', counts.stories],
                ['Conversations', counts.conversations],
                ['Open Reports', reports.filter((r) => r.status === 'open').length],
                ['Ad Orders', adOrders.length],
              ].map(([label, val]) => (
                <div key={String(label)} className="tc-card p-4">
                  <div className="text-[11px] text-[var(--tc-muted)]">{label}</div>
                  <div className="font-display text-2xl font-extrabold text-[var(--tc-accent)]">{val}</div>
                </div>
              ))}
            </div>
          )}

          {tab === 'users' && (
            <div className="space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-[var(--tc-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userQuery}
                  onChange={(e) => setUserQuery(e.target.value)}
                  placeholder="Search any user by name, @username, email, or phone..."
                  className="tc-input w-full pl-10 pr-4 py-2.5 text-xs"
                />
              </div>

              <div className="tc-card divide-y divide-[var(--tc-border)] overflow-hidden">
                {filteredUsers.map((u) => (
                  <div key={u.uid} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedUser(u)}
                      className="flex items-center gap-3 text-left min-w-0 flex-1"
                    >
                      <Avatar name={u.displayName} photoUrl={u.photoUrl} size={36} showBirthdayHat={Boolean(u.isBirthday)} />
                      <div className="min-w-0">
                        <div className="text-sm font-bold flex items-center gap-1.5 truncate">
                          <Users className="w-3.5 h-3.5 text-[var(--tc-accent)] shrink-0" />
                          <span className="truncate">{u.displayName}</span>
                          <span className="text-xs text-[var(--tc-muted)] font-normal">@{u.username}</span>
                        </div>
                        <div className="text-[11px] text-[var(--tc-muted)] truncate">
                          {u.email || 'No email'} · {u.phone || 'No phone'} · Role: {u.role || 'member'} · {u.status}
                        </div>
                      </div>
                    </button>
                    <div className="flex gap-2 shrink-0">
                      <button
                        onClick={() => setSelectedUser(u)}
                        className="tc-btn-ghost px-3 py-1.5 text-xs font-bold"
                      >
                        Details
                      </button>
                      <button
                        onClick={() => updateUser(u.uid, { isVerified: !u.isVerified })}
                        className="tc-btn-ghost px-3 py-1.5 text-xs font-bold flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5 text-[var(--tc-accent)]" />
                        {u.isVerified ? 'Unverify' : 'Verify'}
                      </button>
                      <button
                        onClick={() => updateUser(u.uid, { status: u.status === 'active' ? 'suspended' : 'active' })}
                        className="px-3 py-1.5 rounded-xl bg-red-500/15 text-red-400 text-xs font-bold"
                      >
                        {u.status === 'active' ? 'Suspend' : 'Restore'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'messages' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="tc-card divide-y divide-[var(--tc-border)] max-h-[520px] overflow-y-auto">
                {conversations.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[var(--tc-muted)]">No conversations yet.</div>
                ) : (
                  conversations.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedConvo(c)}
                      className={`w-full text-left px-4 py-3 hover:bg-[var(--tc-surface-muted)] ${
                        selectedConvo?.id === c.id ? 'bg-[var(--tc-accent-soft)]' : ''
                      }`}
                    >
                      <div className="text-xs font-bold truncate flex items-center gap-1.5">
                        <MessageCircle className="w-3.5 h-3.5 text-[var(--tc-accent)] shrink-0" />
                        {c.displayTitle || c.title || (c.isGroup ? 'Group Chat' : 'Direct Chat')}
                      </div>
                      <div className="text-[11px] text-[var(--tc-muted)] truncate mt-0.5">
                        {c.lastMessageText || 'No messages yet'}
                      </div>
                    </button>
                  ))
                )}
              </div>

              <div className="md:col-span-2 tc-card p-4 max-h-[520px] overflow-y-auto space-y-2.5">
                {!selectedConvo ? (
                  <div className="py-16 text-center text-xs text-[var(--tc-muted)]">
                    Select any conversation on the left to inspect its messages.
                  </div>
                ) : (selectedConvo.messages || []).length === 0 ? (
                  <div className="py-16 text-center text-xs text-[var(--tc-muted)]">No messages in this conversation.</div>
                ) : (
                  (selectedConvo.messages || []).map((m) => (
                    <div key={m.id} className="p-3 rounded-xl bg-[var(--tc-surface-muted)] text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[var(--tc-accent)]">{m.senderName}</span>
                        <span className="text-[10px] text-[var(--tc-muted)]">{formatRelativeTime(m.createdAt)}</span>
                      </div>
                      <p className="text-[var(--tc-ink)] break-words">{m.text || `[${m.type || 'attachment'}]`}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'ads' && (
            <div className="tc-card divide-y divide-[var(--tc-border)]">
              {adOrders.length === 0 ? (
                <div className="p-8 text-center text-xs text-[var(--tc-muted)]">No ad orders submitted yet.</div>
              ) : (
                adOrders.map((a) => (
                  <div key={a.id} className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {a.mediaUrl && (
                        <div className="w-16 h-16 rounded-xl overflow-hidden border border-[var(--tc-border)] bg-black shrink-0">
                          {a.mediaType === 'video' || /\.(mp4|webm|mov|m4v|ogg)(\?|$)/i.test(a.mediaUrl) ? (
                            <video src={a.mediaUrl} className="w-full h-full object-cover" muted controls />
                          ) : (
                            <img src={a.mediaUrl} alt={a.title} className="w-full h-full object-cover" />
                          )}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-bold">
                          {a.title}{' '}
                          <span className="text-[var(--tc-muted)] font-normal">by @{a.ownerUsername}</span>
                        </div>
                        <div className="text-[11px] text-[var(--tc-muted)] line-clamp-1">{a.body}</div>
                        <div className="text-[11px] text-[var(--tc-muted)]">
                          {a.paymentMethod === 'free'
                            ? 'FREE AD'
                            : `${a.paymentMethod.toUpperCase()} (${a.paymentNumber}) · Ref: ${a.paymentRef} · ${a.amountRwf} RWF`}{' '}
                          · Status: <strong className="text-[var(--tc-accent)]">{a.status}</strong>
                        </div>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => updateAdStatus(a.id, 'active')}
                        className="tc-btn-primary px-3 py-1.5 text-xs font-bold"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => updateAdStatus(a.id, 'rejected')}
                        className="px-3 py-1.5 rounded-xl bg-red-500/15 text-red-400 text-xs font-bold"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'reports' && (
            <div className="tc-card divide-y divide-[var(--tc-border)]">
              {reports.length === 0 ? (
                <div className="p-8 text-center text-xs text-[var(--tc-muted)]">No reports submitted.</div>
              ) : (
                reports.map((r) => (
                  <div key={r.id} className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold flex items-center gap-1.5">
                        <Flag className="w-3.5 h-3.5 text-red-400" /> {r.targetType.toUpperCase()} · {r.status}
                      </div>
                      <div className="text-xs text-[var(--tc-muted)] mt-0.5">{r.reason}</div>
                    </div>
                    {r.status === 'open' && (
                      <div className="flex gap-2">
                        <button onClick={() => resolveReport(r.id, 'resolved')} className="tc-btn-primary px-3 py-1.5 text-xs font-bold">
                          Resolve
                        </button>
                        <button onClick={() => resolveReport(r.id, 'dismissed')} className="tc-btn-ghost px-3 py-1.5 text-xs">
                          Dismiss
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'branding' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <form onSubmit={saveBranding} className="tc-card p-5 space-y-3">
                <div className="flex items-center gap-2 font-display font-bold text-sm">
                  <Palette className="w-4 h-4 text-[var(--tc-accent)]" /> Appearance &amp; Branding (No Code)
                </div>

                {/* Upload Logo & App Icon */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-[var(--tc-surface-muted)] space-y-2 text-center">
                    {logoUrl && <img src={logoUrl} alt="Logo" className="w-10 h-10 rounded-xl object-cover mx-auto" />}
                    <label className="tc-btn-ghost w-full py-1.5 px-2 text-[11px] font-bold cursor-pointer flex items-center justify-center gap-1">
                      <Upload className="w-3 h-3" /> {uploadingAsset === 'logo' ? 'Uploading...' : 'Upload Logo'}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => e.target.files?.[0] && handleUploadBrandAsset(e.target.files[0], 'logo')}
                      />
                    </label>
                    {logoUrl && (
                      <button type="button" onClick={() => setLogoUrl('')} className="text-[10px] text-red-400">
                        Reset default TC
                      </button>
                    )}
                  </div>

                  <div className="p-3 rounded-xl bg-[var(--tc-surface-muted)] space-y-2 text-center">
                    {iconUrl && <img src={iconUrl} alt="Icon" className="w-10 h-10 rounded-xl object-cover mx-auto" />}
                    <label className="tc-btn-ghost w-full py-1.5 px-2 text-[11px] font-bold cursor-pointer flex items-center justify-center gap-1">
                      <Upload className="w-3 h-3" /> {uploadingAsset === 'icon' ? 'Uploading...' : 'Upload Icon'}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => e.target.files?.[0] && handleUploadBrandAsset(e.target.files[0], 'icon')}
                      />
                    </label>
                    {iconUrl && (
                      <button type="button" onClick={() => setIconUrl('')} className="text-[10px] text-red-400">
                        Reset icon
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-[var(--tc-muted)] mb-1">App Name</label>
                  <input value={appName} onChange={(e) => setAppName(e.target.value)} className="tc-input w-full px-3 py-2 text-xs" />
                </div>
                <div>
                  <label className="block text-xs text-[var(--tc-muted)] mb-1">Tagline</label>
                  <input value={tagline} onChange={(e) => setTagline(e.target.value)} className="tc-input w-full px-3 py-2 text-xs" />
                </div>
                <div>
                  <label className="block text-xs text-[var(--tc-muted)] mb-1">Official Primary Color (Lime default)</label>
                  <div className="flex items-center gap-2">
                    <input type="color" value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} className="w-10 h-9 rounded-lg bg-transparent cursor-pointer" />
                    <input value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} className="tc-input flex-1 px-3 py-2 text-xs" />
                    <button type="button" onClick={() => setPrimaryColor('#a3e635')} className="tc-btn-ghost px-2.5 py-2 text-[11px]">
                      Lime
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-[var(--tc-muted)] mb-1">Announcement Banner</label>
                  <input value={banner} onChange={(e) => setBanner(e.target.value)} placeholder="Optional banner text..." className="tc-input w-full px-3 py-2 text-xs" />
                </div>
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={maintenanceMode}
                    onChange={(e) => setMaintenanceMode(e.target.checked)}
                    className="accent-[var(--tc-accent)]"
                  />
                  <span>Maintenance mode</span>
                </label>
                <button type="submit" className="tc-btn-primary px-5 py-2 text-xs font-bold">
                  Save Live Theme
                </button>
              </form>

              <form onSubmit={postAnnouncement} className="tc-card p-5 space-y-3 h-fit">
                <div className="flex items-center gap-2 font-display font-bold text-sm">
                  <Megaphone className="w-4 h-4 text-[var(--tc-accent)]" /> Publish Announcement
                </div>
                <input value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} placeholder="Headline" className="tc-input w-full px-3 py-2 text-xs" required />
                <textarea value={annBody} onChange={(e) => setAnnBody(e.target.value)} rows={3} placeholder="Update message..." className="tc-input w-full px-3 py-2 text-xs resize-none" required />
                <button type="submit" className="tc-btn-primary px-5 py-2 text-xs font-bold">
                  Publish
                </button>
                {announcements.length > 0 && (
                  <div className="pt-2 border-t border-[var(--tc-border)] space-y-1">
                    {announcements.slice(0, 4).map((a) => (
                      <div key={a.id} className="text-[11px] text-[var(--tc-muted)] truncate">
                        • <strong className="text-[var(--tc-ink)]">{a.title}</strong>
                      </div>
                    ))}
                  </div>
                )}
              </form>
            </div>
          )}

          {tab === 'security' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: 'Signup Attempts', value: securitySummary.registrationAttempts },
                  { label: 'Successful Signups', value: securitySummary.successfulRegistrations },
                  { label: 'Duplicate Blocks', value: securitySummary.duplicateAttempts },
                  { label: 'Recovery Attempts', value: securitySummary.recoveryAttempts },
                  { label: 'Failed Recoveries', value: securitySummary.failedRecoveries },
                  { label: 'Lockouts', value: securitySummary.recoveryLockouts },
                  { label: 'Password Resets', value: securitySummary.completedResets },
                  { label: 'Failed Logins', value: securitySummary.failedLogins },
                ].map((stat) => (
                  <div key={stat.label} className="tc-card p-3.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--tc-muted)]">
                      {stat.label}
                    </div>
                    <div className="font-display text-2xl font-extrabold text-[var(--tc-accent)] mt-1">
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'all', label: 'All events' },
                  { id: 'registration_attempt', label: 'Signup attempts' },
                  { id: 'registration_success', label: 'Signups' },
                  { id: 'registration_duplicate', label: 'Duplicates' },
                  { id: 'password_recovery_attempt', label: 'Recovery attempts' },
                  { id: 'password_recovery_failed', label: 'Failed recovery' },
                  { id: 'password_recovery_locked', label: 'Lockouts' },
                  { id: 'password_reset_completed', label: 'Resets' },
                  { id: 'login_failed', label: 'Failed logins' },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setSecurityFilter(f.id)}
                    className={`px-3 py-1 rounded-lg text-[11px] font-bold border ${
                      securityFilter === f.id
                        ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] border-[var(--tc-accent)]'
                        : 'border-[var(--tc-border)] text-[var(--tc-muted)] hover:text-[var(--tc-ink)]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="tc-card divide-y divide-[var(--tc-border)]">
                <div className="px-4 py-2.5 text-[11px] text-[var(--tc-muted)] flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-[var(--tc-accent)]" />
                  Passwords, password hashes, and security answers are never stored in event logs or visible to admins.
                </div>
                {securityEvents.filter((e) => securityFilter === 'all' || e.type === securityFilter).length === 0 ? (
                  <div className="p-8 text-center text-xs text-[var(--tc-muted)]">No matching security events recorded yet.</div>
                ) : (
                  securityEvents
                    .filter((e) => securityFilter === 'all' || e.type === securityFilter)
                    .map((ev) => (
                      <div key={ev.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`text-[10px] font-bold uppercase tracking-wider ${
                                ev.type.includes('failed') || ev.type.includes('locked') || ev.type.includes('duplicate')
                                  ? 'text-red-400'
                                  : ev.type.includes('success') || ev.type.includes('completed')
                                  ? 'text-[var(--tc-accent)]'
                                  : 'text-zinc-400'
                              }`}
                            >
                              {ev.type.replace(/_/g, ' ')}
                            </span>
                            {ev.username && <span className="font-bold">@{ev.username}</span>}
                            {ev.field && <span className="text-[10px] text-amber-400">field: {ev.field}</span>}
                          </div>
                          <div className="text-[var(--tc-muted)] truncate">{ev.summary}</div>
                        </div>
                        <span className="text-[10px] text-[var(--tc-muted)] shrink-0">
                          {formatRelativeTime(ev.createdAt)}
                        </span>
                      </div>
                    ))
                )}
              </div>
            </div>
          )}

          {tab === 'system' && (
            <div className="space-y-4">
              {/* Health & Storage Monitoring */}
              <div className="tc-card p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h3 className="font-display font-bold text-base flex items-center gap-2">
                      <Server className="w-4 h-4 text-[var(--tc-accent)]" /> System Health &amp; Storage
                    </h3>
                    <p className="text-xs text-[var(--tc-muted)]">
                      Live platform diagnostics (no secrets exposed).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={load}
                    className="tc-btn-ghost px-3 py-1.5 text-xs font-bold"
                  >
                    Refresh Metrics
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    ['Status', systemStatus?.status || 'healthy'],
                    ['App Version', `v${systemStatus?.appVersion || sysVersion}`],
                    ['Active Sessions', systemStatus?.storage?.activeSessions ?? 0],
                    ['Memory (RSS)', `${systemStatus?.memoryRssMb ?? 0} MB`],
                    ['DB Size', `${Math.round(((systemStatus?.storage?.databaseBytes || 0) / 1024) * 10) / 10} KB`],
                    ['Uploads', `${systemStatus?.storage?.uploadsFiles ?? 0} files`],
                    ['Active Stories', systemStatus?.storage?.activeStories ?? 0],
                    ['Archived Stories', systemStatus?.storage?.archivedStories ?? 0],
                  ].map(([label, val]) => (
                    <div key={String(label)} className="p-3 rounded-xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)]">
                      <div className="text-[10px] text-[var(--tc-muted)]">{label}</div>
                      <div className="font-display font-extrabold text-sm text-[var(--tc-accent)] mt-0.5 capitalize">{val}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Version, Policies & Controls */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setSavingSystem(true);
                  try {
                    await apiFetch('/api/settings', {
                      method: 'PUT',
                      body: JSON.stringify({
                        appVersion: sysVersion.trim() || '2.0.0',
                        releaseNotes: sysNotes.trim(),
                        publicAppUrl: sysPublicUrl.trim(),
                        sessionConfig: {
                          inactivityHours: Number(inactivityHours) || 5,
                          rememberMeDays: Number(rememberMeDays) || 14,
                          allowPersistentLogin,
                        },
                        storageConfig: {
                          storyExpiryHours: Number(storyExpiryHours) || 24,
                          defaultStoryArchiveEnabled: true,
                          maxUploadMb: 25,
                        },
                        searchConfig: {
                          enabled: searchEnabled,
                          includeBioAndInterests: true,
                          includeStories: true,
                          includeGroups: true,
                        },
                        recommendationConfig: {
                          enabled: recEnabled,
                          boostInterests: true,
                          boostFollowing: true,
                          boostEngagement: true,
                          boostTrending: true,
                        },
                        pwaConfig: {
                          autoCheckIntervalMinutes: 15,
                          autoUpdatePrompt: pwaAutoPrompt,
                          allowShare: true,
                        },
                      }),
                    });
                    await Promise.all([refreshSettings(), load()]);
                    showToast('System settings & version updated!', 'success');
                  } catch (err: any) {
                    showToast(err?.message || 'Could not save system settings.', 'error');
                  } finally {
                    setSavingSystem(false);
                  }
                }}
                className="tc-card p-5 space-y-4"
              >
                <h3 className="font-display font-bold text-sm">Version, Session &amp; Discovery Controls</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-bold mb-1">App Version</label>
                    <input
                      value={sysVersion}
                      onChange={(e) => setSysVersion(e.target.value)}
                      className="tc-input w-full px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Public Share URL</label>
                    <input
                      value={sysPublicUrl}
                      onChange={(e) => setSysPublicUrl(e.target.value)}
                      className="tc-input w-full px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-bold mb-1">Release Notes (shown on update banner)</label>
                    <textarea
                      value={sysNotes}
                      onChange={(e) => setSysNotes(e.target.value)}
                      rows={2}
                      className="tc-input w-full px-3 py-2 text-xs resize-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Inactivity timeout (hours)</label>
                    <input
                      type="number"
                      min={1}
                      max={72}
                      value={inactivityHours}
                      onChange={(e) => setInactivityHours(Number(e.target.value))}
                      className="tc-input w-full px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Remember Me duration (days)</label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={rememberMeDays}
                      onChange={(e) => setRememberMeDays(Number(e.target.value))}
                      className="tc-input w-full px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Story public expiry (hours)</label>
                    <input
                      type="number"
                      min={1}
                      max={168}
                      value={storyExpiryHours}
                      onChange={(e) => setStoryExpiryHours(Number(e.target.value))}
                      className="tc-input w-full px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <label className="flex items-center justify-between p-3 rounded-xl bg-[var(--tc-surface-muted)] cursor-pointer">
                    <span className="font-semibold">Allow persistent login</span>
                    <input type="checkbox" checked={allowPersistentLogin} onChange={(e) => setAllowPersistentLogin(e.target.checked)} className="accent-[var(--tc-accent)] w-4 h-4" />
                  </label>
                  <label className="flex items-center justify-between p-3 rounded-xl bg-[var(--tc-surface-muted)] cursor-pointer">
                    <span className="font-semibold">Global smart search</span>
                    <input type="checkbox" checked={searchEnabled} onChange={(e) => setSearchEnabled(e.target.checked)} className="accent-[var(--tc-accent)] w-4 h-4" />
                  </label>
                  <label className="flex items-center justify-between p-3 rounded-xl bg-[var(--tc-surface-muted)] cursor-pointer">
                    <span className="font-semibold">Personalized recommendations</span>
                    <input type="checkbox" checked={recEnabled} onChange={(e) => setRecEnabled(e.target.checked)} className="accent-[var(--tc-accent)] w-4 h-4" />
                  </label>
                  <label className="flex items-center justify-between p-3 rounded-xl bg-[var(--tc-surface-muted)] cursor-pointer">
                    <span className="font-semibold">Auto-update prompt banner</span>
                    <input type="checkbox" checked={pwaAutoPrompt} onChange={(e) => setPwaAutoPrompt(e.target.checked)} className="accent-[var(--tc-accent)] w-4 h-4" />
                  </label>
                </div>

                <div className="flex justify-end">
                  <button type="submit" disabled={savingSystem} className="tc-btn-primary px-5 py-2 text-xs font-bold">
                    {savingSystem ? 'Saving...' : 'Save System Controls'}
                  </button>
                </div>
              </form>

              {/* Safe Source Code ZIP Export (Super Admin Owner Only) */}
              <div className="tc-card p-5 space-y-3 border border-[var(--tc-accent)]/35">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display font-bold text-sm flex items-center gap-2">
                      <Download className="w-4 h-4 text-[var(--tc-accent)]" /> Safe Project Source Export (.zip)
                    </h3>
                    <p className="text-[11px] text-[var(--tc-muted)] mt-0.5">
                      Downloads TeenConnect source code with all real <span className="font-mono">.env</span> secrets, <span className="font-mono">data/</span> user records, <span className="font-mono">uploads/</span>, <span className="font-mono">backups/</span>, keys, and <span className="font-mono">node_modules/</span> excluded.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!isSuperAdmin || exportingZip}
                    onClick={async () => {
                      setExportingZip(true);
                      try {
                        const token = getAuthToken();
                        const res = await fetch('/api/admin/export-project', {
                          method: 'GET',
                          credentials: 'include',
                          headers: token ? { Authorization: `Bearer ${token}` } : {},
                        });
                        if (!res.ok) {
                          const err = await res.json().catch(() => ({ error: 'Export failed.' }));
                          throw new Error(err.error || 'Export failed.');
                        }
                        const blob = await res.blob();
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `teenconn-source-export-${new Date().toISOString().slice(0, 10)}.zip`;
                        document.body.appendChild(a);
                        a.click();
                        a.remove();
                        URL.revokeObjectURL(url);
                        showToast('Safe project ZIP exported!', 'success');
                        load();
                      } catch (err: any) {
                        showToast(err?.message || 'Could not export ZIP.', 'error');
                      } finally {
                        setExportingZip(false);
                      }
                    }}
                    className="tc-btn-primary px-4 py-2 text-xs font-extrabold flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                  >
                    <Download className="w-4 h-4" />
                    {exportingZip ? 'Packaging ZIP...' : isSuperAdmin ? 'Download Project ZIP' : 'Super Admin Only'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'logs' && (
            <div className="tc-card divide-y divide-[var(--tc-border)]">
              {auditLogs.length === 0 ? (
                <div className="p-8 text-center text-xs text-[var(--tc-muted)]">No audit events recorded yet.</div>
              ) : (
                auditLogs.map((l) => (
                  <div key={l.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <ClipboardList className="w-3.5 h-3.5 text-[var(--tc-accent)] shrink-0" />
                      <span className="font-bold">{l.actorEmail}</span>
                      <span className="text-[var(--tc-muted)] truncate">{l.action}</span>
                    </div>
                    <span className="text-[10px] text-[var(--tc-muted)] shrink-0">{formatRelativeTime(l.createdAt)}</span>
                  </div>
                ))
              )}
            </div>
          )}
        </>
      )}

      {/* User Full Account Details Modal */}
      {selectedUser && (
        <div
          className="fixed inset-0 z-[90] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSelectedUser(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="tc-card w-full max-w-md p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Avatar name={selectedUser.displayName} photoUrl={selectedUser.photoUrl} size={46} ring showBirthdayHat={Boolean(selectedUser.isBirthday)} />
                <div>
                  <h3 className="font-display font-bold text-base">{selectedUser.displayName}</h3>
                  <div className="text-xs text-[var(--tc-muted)]">@{selectedUser.username}</div>
                </div>
              </div>
              <button onClick={() => setSelectedUser(null)} className="p-1 rounded-lg hover:bg-[var(--tc-surface-muted)]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-xl bg-[var(--tc-surface-muted)]">
                <div className="text-[10px] text-[var(--tc-muted)]">Email</div>
                <div className="font-semibold truncate">{selectedUser.email || '—'}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--tc-surface-muted)]">
                <div className="text-[10px] text-[var(--tc-muted)]">Phone</div>
                <div className="font-semibold truncate">{selectedUser.phone || '—'}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--tc-surface-muted)]">
                <div className="text-[10px] text-[var(--tc-muted)]">Birthday</div>
                <div className="font-semibold">{selectedUser.birthDate || '—'}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--tc-surface-muted)]">
                <div className="text-[10px] text-[var(--tc-muted)]">Account Type</div>
                <div className="font-semibold capitalize">{(selectedUser.accountType || 'member').replace('_', ' ')}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--tc-surface-muted)]">
                <div className="text-[10px] text-[var(--tc-muted)]">Vibe Score</div>
                <div className="font-extrabold text-[var(--tc-accent)]">{selectedUser.vibeScore || 0}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--tc-surface-muted)]">
                <div className="text-[10px] text-[var(--tc-muted)]">Free Ads Used</div>
                <div className="font-semibold">{selectedUser.freeAdsUsed || 0} / 3</div>
              </div>
            </div>

            {isSuperAdmin && (
              <div className="pt-2 border-t border-[var(--tc-border)] space-y-1.5">
                <label className="block text-[11px] font-bold text-[var(--tc-muted)]">
                  Account Role
                </label>
                <select
                  value={selectedUser.role || 'member'}
                  onChange={(e) => updateUser(selectedUser.uid, { role: e.target.value as UserProfile['role'] })}
                  className="tc-input w-full px-3 py-2 text-xs font-semibold"
                >
                  <option value="member">Member</option>
                  <option value="support">Support</option>
                  <option value="moderator">Moderator</option>
                  <option value="admin">Admin</option>
                  <option value="super_admin">Super Admin</option>
                </select>
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--tc-border)]">
              <button
                onClick={() => updateUser(selectedUser.uid, { isVerified: !selectedUser.isVerified })}
                className="tc-btn-primary px-3.5 py-2 text-xs font-bold"
              >
                {selectedUser.isVerified ? 'Remove Verified' : 'Verify Account'}
              </button>
              <button
                onClick={() =>
                  updateUser(selectedUser.uid, { status: selectedUser.status === 'active' ? 'suspended' : 'active' })
                }
                className="px-3.5 py-2 rounded-xl bg-red-500/20 text-red-400 text-xs font-bold"
              >
                {selectedUser.status === 'active' ? 'Suspend' : 'Restore'}
              </button>
            </div>

            <div className="pt-3 border-t border-[var(--tc-border)] space-y-2">
              <div className="text-[11px] font-bold text-[var(--tc-muted)]">
                Reset Password (No Email Needed)
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={adminTempPwd}
                  onChange={(e) => setAdminTempPwd(e.target.value)}
                  placeholder="Enter new temporary password (6+ chars)"
                  className="tc-input flex-1 px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  disabled={resettingPwd || adminTempPwd.trim().length < 6}
                  onClick={() => void resetUserPassword(selectedUser.uid, selectedUser.username)}
                  className="tc-btn-primary px-3.5 py-2 text-xs font-bold disabled:opacity-50 shrink-0"
                >
                  {resettingPwd ? 'Saving...' : 'Reset Password'}
                </button>
              </div>
              <p className="text-[10px] text-[var(--tc-muted)]">
                Share the temporary password privately with the user. All previous sessions will be signed out.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
