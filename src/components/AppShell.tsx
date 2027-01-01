import React, { useEffect, useState } from 'react';
import {
  Home,
  Users,
  Flame,
  Swords,
  Film,
  Sparkles,
  Radio,
  MessageCircle,
  Bell,
  Compass,
  Archive,
  Bot,
  Plus,
  User,
  Shield,
  Search,
  LogOut,
  Menu,
  X,
  Settings,
  Gamepad2,
  Share2,
  Lock,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import type { NavSection, StoryItem } from '../types';
import { BrandLogo } from './BrandLogo';
import { Avatar } from './Avatar';
import { GlobalSearchModal } from './GlobalSearchModal';
import { LanguageFooter } from './LanguageFooter';
import { StoryViewer } from './StoryViewer';
import { PWAStatusBanner } from './PWAStatusBanner';
import { updateAppBadge } from '../lib/offlineQueue';

interface NavDef {
  id: NavSection;
  labelKey?: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'main' | 'discover' | 'studio';
}

const NAV_ITEMS: NavDef[] = [
  { id: 'home', labelKey: 'home', label: 'Home', icon: Home, group: 'main' },
  { id: 'friends', labelKey: 'friends', label: 'Friends', icon: Users, group: 'main' },
  { id: 'reels', label: 'Reels', icon: Film, group: 'main' },
  { id: 'faceoff', label: 'Face-Off', icon: Swords, group: 'main' },
  { id: 'messages', labelKey: 'messages', label: 'Messages', icon: MessageCircle, group: 'main' },
  { id: 'notifications', labelKey: 'activity', label: 'Activity', icon: Bell, group: 'main' },
  { id: 'trending', label: "What's Trending?", icon: Flame, group: 'discover' },
  { id: 'games', label: 'Games', icon: Gamepad2, group: 'discover' },
  { id: 'moods', label: 'Mood of the Day', icon: Sparkles, group: 'discover' },
  { id: 'live', label: 'Live', icon: Radio, group: 'discover' },
  { id: 'communities', label: 'Communities', icon: Compass, group: 'discover' },
  { id: 'askvox', label: 'Ask Vox', icon: Bot, group: 'discover' },
  { id: 'memories', label: 'Memories', icon: Archive, group: 'studio' },
  { id: 'profile', labelKey: 'profile', label: 'Profile', icon: User, group: 'studio' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'studio' },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    profile,
    activeSection,
    setActiveSection,
    setActiveProfileUid,
    settings,
    unreadNotifications,
    unreadMessages,
    isAdmin,
    signOut,
    lockApp,
    setShareAppModalOpen,
    storyModalAuthorId,
    setStoryModalAuthorId,
    refreshActiveStoryAuthors,
    t,
  } = useApp();

  const [searchOpen, setSearchOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [modalStories, setModalStories] = useState<StoryItem[]>([]);
  const [modalStartIdx, setModalStartIdx] = useState(0);

  // Global Story Viewer triggered from anywhere (Messages, Profile, Posts)
  useEffect(() => {
    if (!storyModalAuthorId) {
      setModalStories([]);
      return;
    }
    apiFetch<{ stories: StoryItem[] }>('/api/stories')
      .then((res) => {
        const list = res.stories || [];
        const idx = list.findIndex((s) => s.authorId === storyModalAuthorId);
        if (idx >= 0) {
          setModalStories(list);
          setModalStartIdx(idx);
        } else {
          setStoryModalAuthorId(null);
        }
      })
      .catch(() => setStoryModalAuthorId(null));
  }, [storyModalAuthorId, setStoryModalAuthorId]);

  // Keep installed app icon badge synced with unread counts
  useEffect(() => {
    updateAppBadge(unreadNotifications + unreadMessages);
  }, [unreadNotifications, unreadMessages]);

  // Handle manifest shortcut launches (?action=create | messages | askvox)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    if (action === 'create' || action === 'messages' || action === 'askvox') {
      setActiveSection(action);
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [setActiveSection]);

  const hidden = new Set(settings.hiddenModules || []);
  const visibleItems = NAV_ITEMS.filter((item) => !hidden.has(item.id));

  const go = (id: NavSection) => {
    if (id === 'profile') setActiveProfileUid(null);
    setActiveSection(id);
    setDrawerOpen(false);
  };

  return (
    <div className="h-dvh overflow-hidden bg-[var(--tc-canvas)] text-[var(--tc-ink)] flex flex-col md:flex-row">
      {/* Fixed Desktop Left Sidebar (does NOT move when content scrolls) */}
      <aside className="hidden md:flex md:flex-col md:w-60 lg:w-64 shrink-0 border-r border-[var(--tc-border)] bg-[var(--tc-surface)] h-dvh overflow-y-auto tc-scroll-smooth px-3.5 py-5">
        <div className="px-2 mb-4 flex items-center justify-between">
          <button onClick={() => go('home')} className="focus:outline-none">
            <BrandLogo size={34} appName={settings.appName || 'teenConn'} logoUrl={settings.logoUrl} />
          </button>
        </div>

        {/* Lime Primary Create (+) Action */}
        <button
          onClick={() => go('create')}
          className="tc-btn-primary w-full py-2.5 px-4 mb-2.5 flex items-center justify-center gap-2 text-sm font-bold shadow-lg"
        >
          <Plus className="w-4 h-4 stroke-[2.75]" />
          <span>{t('create', 'Create')}</span>
        </button>

        <nav className="space-y-4 flex-1">
          {(['main', 'discover', 'studio'] as const).map((group) => {
            const list = visibleItems.filter((i) => i.group === group);
            if (list.length === 0) return null;
            return (
              <div key={group} className="space-y-0.5">
                <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-[var(--tc-muted)]">
                  {group === 'main' ? 'Menu' : group === 'discover' ? 'Discover' : 'Space'}
                </div>
                {list.map((item) => {
                  const Icon = item.icon;
                  const active = activeSection === item.id;
                  const label = settings.moduleLabels?.[item.id] || (item.labelKey ? t(item.labelKey, item.label) : item.label);
                  const badge =
                    item.id === 'notifications'
                      ? unreadNotifications
                      : item.id === 'messages'
                      ? unreadMessages
                      : 0;
                  return (
                    <button
                      key={item.id}
                      onClick={() => go(item.id)}
                      className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[var(--tc-accent-soft)] text-[var(--tc-accent)] font-semibold'
                          : 'text-[var(--tc-muted)] hover:text-[var(--tc-ink)] hover:bg-[var(--tc-surface-muted)]'
                      }`}
                    >
                      <Icon className="w-[18px] h-[18px] shrink-0" />
                      <span className="flex-1 text-left truncate">{label}</span>
                      {badge > 0 && (
                        <span className="min-w-[20px] h-[20px] px-1.5 rounded-full bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] text-[10px] font-extrabold flex items-center justify-center">
                          {badge > 99 ? '99+' : badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}

          {isAdmin && (
            <div className="pt-2 border-t border-[var(--tc-border)]">
              <button
                onClick={() => go('admin')}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-colors ${
                  activeSection === 'admin'
                    ? 'bg-[var(--tc-accent-soft)] text-[var(--tc-accent)] font-semibold'
                    : 'text-[var(--tc-muted)] hover:text-[var(--tc-ink)] hover:bg-[var(--tc-surface-muted)]'
                }`}
              >
                <Shield className="w-[18px] h-[18px] shrink-0" />
                <span>Admin Centre</span>
              </button>
            </div>
          )}
        </nav>

        {/* Bottom Profile, Share, Lock & Sign Out */}
        <div className="pt-3 mt-3 border-t border-[var(--tc-border)] space-y-2">
          <div className="flex items-center gap-1.5 px-1">
            <button
              type="button"
              onClick={() => setShareAppModalOpen(true)}
              className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[var(--tc-surface-muted)] hover:border-[var(--tc-accent)] border border-[var(--tc-border)] text-[11px] font-bold text-[var(--tc-ink)] transition"
              title="Share teenConn with friends"
            >
              <Share2 className="w-3.5 h-3.5 text-[var(--tc-accent)]" />
              <span>Share App</span>
            </button>
            <button
              type="button"
              onClick={lockApp}
              className="p-1.5 rounded-xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] text-[var(--tc-muted)] hover:text-[var(--tc-accent)] hover:border-[var(--tc-accent)] transition"
              title="Lock app (require password)"
              aria-label="Lock app"
            >
              <Lock className="w-3.5 h-3.5" />
            </button>
          </div>
          {profile && (
            <div className="flex items-center gap-2.5 px-2 py-1.5">
              <button onClick={() => go('profile')} className="flex items-center gap-2.5 flex-1 min-w-0 text-left">
                <Avatar name={profile.displayName} photoUrl={profile.photoUrl} vibeScore={profile.vibeScore} size={34} />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold truncate">{profile.displayName}</div>
                  <div className="text-[11px] text-[var(--tc-muted)] truncate">@{profile.username}</div>
                </div>
              </button>
              <button
                onClick={() => setConfirmSignOut(true)}
                className="p-1.5 rounded-lg text-[var(--tc-muted)] hover:text-red-400 hover:bg-red-500/10"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Column: Fixed Top Bar + Independently Scrollable Content */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 h-dvh overflow-hidden">
        {settings.announcementBanner && (
          <div className="shrink-0 bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] px-4 py-1.5 text-xs font-semibold text-center">
            {settings.announcementBanner}
          </div>
        )}

        {/* Fixed Top Header Bar (stays pinned while content scrolls) */}
        <header className="shrink-0 z-30 h-14 px-3 sm:px-6 flex items-center justify-between bg-[var(--tc-canvas)]/98 border-b border-[var(--tc-border)]">
          <button onClick={() => go('home')} className="md:hidden focus:outline-none">
            <BrandLogo size={28} appName={settings.appName || 'teenConn'} logoUrl={settings.logoUrl} />
          </button>

          <div className="hidden md:flex items-center gap-2 text-xs text-[var(--tc-muted)]">
            <span className="font-display font-bold text-sm text-[var(--tc-ink)] capitalize">
              {activeSection === 'notifications'
                ? t('activity', 'Activity')
                : activeSection === 'faceoff'
                ? 'Face-Off'
                : activeSection === 'askvox'
                ? 'Ask Vox'
                : activeSection}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {isAdmin && (
              <button
                type="button"
                onClick={() => go('admin')}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-extrabold transition ${
                  activeSection === 'admin'
                    ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] border-[var(--tc-accent)]'
                    : 'bg-[var(--tc-accent-soft)] text-[var(--tc-accent)] border-[var(--tc-accent)]/50 hover:bg-[var(--tc-accent)] hover:text-[var(--tc-accent-ink)]'
                }`}
                aria-label="Open Admin Centre"
                title="Open Admin Centre"
              >
                <Shield className="w-4 h-4 shrink-0" />
                <span>Admin</span>
              </button>
            )}
            <button
              onClick={() => setSearchOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--tc-surface)] border border-[var(--tc-border)] hover:border-[var(--tc-accent)] text-xs text-[var(--tc-muted)] hover:text-[var(--tc-ink)]"
              aria-label="Search"
            >
              <Search className="w-4 h-4 text-[var(--tc-accent)]" />
              <span className="hidden sm:inline">{t('search', 'Search')}</span>
            </button>

            <button
              onClick={() => go('notifications')}
              className="relative p-2 rounded-xl hover:bg-[var(--tc-surface-muted)] text-[var(--tc-ink)]"
              aria-label="Activity & Notifications"
              title="Activity"
            >
              <Bell className="w-5 h-5" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] text-[10px] font-extrabold flex items-center justify-center">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </button>

            <button
              onClick={() => go('profile')}
              className={`hidden md:flex items-center justify-center p-1 rounded-full border transition ${
                activeSection === 'profile'
                  ? 'border-[var(--tc-accent)] ring-2 ring-[var(--tc-accent)]/30'
                  : 'border-transparent hover:border-[var(--tc-accent)]/60'
              }`}
              aria-label="Profile"
              title="Profile"
            >
              {profile ? (
                <Avatar name={profile.displayName} photoUrl={profile.photoUrl} size={30} />
              ) : (
                <User className="w-5 h-5 text-[var(--tc-ink)]" />
              )}
            </button>

            <button
              onClick={() => setDrawerOpen(true)}
              className="md:hidden p-2 rounded-xl hover:bg-[var(--tc-surface-muted)] text-[var(--tc-ink)]"
              aria-label="More menu"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* ONLY this area scrolls up and down! */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden tc-scroll-smooth flex flex-col pb-20 md:pb-0">
          <main className="flex-1 w-full max-w-5xl mx-auto px-3 sm:px-6 pt-4 pb-6">
            {children}
          </main>
          <LanguageFooter />
        </div>
      </div>

      {/* Fixed Mobile Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 px-2 flex items-center justify-around bg-[var(--tc-canvas)]/98 border-t border-[var(--tc-border)]">
        <button
          onClick={() => go('home')}
          className={`flex flex-col items-center justify-center gap-0.5 px-3 py-1.5 ${
            activeSection === 'home' ? 'text-[var(--tc-accent)]' : 'text-[var(--tc-muted)]'
          }`}
        >
          <Home className="w-5 h-5" />
          <span className="text-[10px] font-medium">{t('home', 'Home')}</span>
        </button>

        <button
          onClick={() => go('friends')}
          className={`flex flex-col items-center justify-center gap-0.5 px-3 py-1.5 ${
            activeSection === 'friends' ? 'text-[var(--tc-accent)]' : 'text-[var(--tc-muted)]'
          }`}
        >
          <Users className="w-5 h-5" />
          <span className="text-[10px] font-medium">{t('friends', 'Friends')}</span>
        </button>

        <button
          onClick={() => go('create')}
          className="w-12 h-9 rounded-xl bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] flex items-center justify-center shadow-lg active:scale-95 transition-transform"
          aria-label="Create post or Daily Drop"
        >
          <Plus className="w-6 h-6 stroke-[2.75]" />
        </button>

        <button
          onClick={() => go('messages')}
          className={`relative flex flex-col items-center justify-center gap-0.5 px-3 py-1.5 ${
            activeSection === 'messages' ? 'text-[var(--tc-accent)]' : 'text-[var(--tc-muted)]'
          }`}
        >
          <MessageCircle className="w-5 h-5" />
          {unreadMessages > 0 && (
            <span className="absolute top-0.5 right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] text-[9px] font-extrabold flex items-center justify-center">
              {unreadMessages > 9 ? '9+' : unreadMessages}
            </span>
          )}
          <span className="text-[10px] font-medium">{t('messages', 'Inbox')}</span>
        </button>

        <button
          onClick={() => go('profile')}
          className={`flex flex-col items-center justify-center gap-0.5 px-3 py-1.5 ${
            activeSection === 'profile' ? 'text-[var(--tc-accent)]' : 'text-[var(--tc-muted)]'
          }`}
        >
          <User className="w-5 h-5" />
          <span className="text-[10px] font-medium">{t('profile', 'Profile')}</span>
        </button>
      </nav>

      {/* Mobile "More" Drawer */}
      {drawerOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div className="flex-1 bg-black/60 backdrop-blur-sm" onClick={() => setDrawerOpen(false)} />
          <div className="w-72 bg-[var(--tc-surface)] border-l border-[var(--tc-border)] h-full overflow-y-auto p-4 flex flex-col">
            <div className="flex items-center justify-between mb-5">
              <BrandLogo size={28} appName={settings.appName || 'teenConn'} logoUrl={settings.logoUrl} />
              <button
                onClick={() => setDrawerOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[var(--tc-surface-muted)]"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1 flex-1">
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const badge =
                  item.id === 'notifications'
                    ? unreadNotifications
                    : item.id === 'messages'
                    ? unreadMessages
                    : 0;
                return (
                  <button
                    key={item.id}
                    onClick={() => go(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium ${
                      activeSection === item.id
                        ? 'bg-[var(--tc-accent-soft)] text-[var(--tc-accent)]'
                        : 'text-[var(--tc-muted)] hover:bg-[var(--tc-surface-muted)] hover:text-[var(--tc-ink)]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="flex-1 text-left">
                      {settings.moduleLabels?.[item.id] || (item.labelKey ? t(item.labelKey, item.label) : item.label)}
                    </span>
                    {badge > 0 && (
                      <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] text-[10px] font-bold flex items-center justify-center">
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}

              {isAdmin && (
                <button
                  onClick={() => go('admin')}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-[var(--tc-accent)] hover:bg-[var(--tc-surface-muted)]"
                >
                  <Shield className="w-4 h-4" />
                  <span>Admin Centre</span>
                </button>
              )}
            </div>

            <div className="pt-4 mt-4 border-t border-[var(--tc-border)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    setShareAppModalOpen(true);
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-[var(--tc-surface-muted)] text-[var(--tc-ink)]"
                >
                  <Share2 className="w-3.5 h-3.5 text-[var(--tc-accent)]" />
                  <span>Share</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    lockApp();
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-[var(--tc-surface-muted)] text-[var(--tc-muted)]"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Lock</span>
                </button>
              </div>
              <button
                onClick={() => {
                  setDrawerOpen(false);
                  setConfirmSignOut(true);
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-red-400 hover:bg-red-500/10"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />

      {/* Global Story Viewer (from Messages / Profile / Posts) */}
      {storyModalAuthorId && modalStories.length > 0 && (
        <StoryViewer
          stories={modalStories}
          startIndex={modalStartIdx}
          onClose={() => setStoryModalAuthorId(null)}
          onStoryUpdated={(updated) => setModalStories((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))}
          onStoryDeleted={(id) => {
            setModalStories((prev) => prev.filter((s) => s.id !== id));
            refreshActiveStoryAuthors();
          }}
        />
      )}

      {/* Sign Out Login Preference Dialog */}
      {confirmSignOut && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setConfirmSignOut(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-[var(--tc-border)] bg-[var(--tc-surface)] p-5 shadow-2xl space-y-4 tc-enter-scale"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h3 className="font-display text-base font-extrabold text-[var(--tc-ink)]">
                How would you like to log in next time?
              </h3>
              <p className="text-xs text-[var(--tc-muted)] leading-relaxed">
                Choose whether to keep a secure trusted session on this device or require your password next time you sign in.
              </p>
            </div>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  setConfirmSignOut(false);
                  signOut('remember');
                }}
                className="w-full text-left rounded-2xl border border-[var(--tc-accent)]/45 bg-[var(--tc-accent-soft)] p-3.5 hover:brightness-105 transition"
              >
                <div className="text-xs font-extrabold text-[var(--tc-accent)]">Use my saved login</div>
                <div className="text-[11px] text-zinc-300 mt-0.5">
                  Return with one tap on this trusted device while your session remains valid.
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmSignOut(false);
                  signOut('require-password');
                }}
                className="w-full text-left rounded-2xl border border-red-500/35 bg-red-500/10 p-3.5 hover:bg-red-500/15 transition"
              >
                <div className="text-xs font-extrabold text-red-400">Require my password</div>
                <div className="text-[11px] text-zinc-300 mt-0.5">
                  End this session now and enter your username and password next time.
                </div>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setConfirmSignOut(false)}
              className="w-full py-2 rounded-full text-xs font-bold text-[var(--tc-muted)] hover:bg-[var(--tc-surface-muted)]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Offline Mode, Sync Queue & Update Available Banner */}
      <PWAStatusBanner />
    </div>
  );
}
