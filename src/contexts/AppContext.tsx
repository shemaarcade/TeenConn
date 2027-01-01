import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, setAuthToken } from '../lib/api';
import { translateLabel } from '../lib/languages';
import type { CookieConsent, ImageEditState, MusicTrackInfo, NavSection, PlatformSettings, SessionItem, StoryItem, UserProfile } from '../types';
import { SongDetailsModal } from '../components/SongDetailsModal';

export interface StoryDraft {
  mediaUrl?: string;
  mediaType: 'none' | 'image' | 'video';
  caption?: string;
  imageEdit?: ImageEditState;
  music?: MusicTrackInfo | null;
  dailyDropTheme?: string;
}

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'info' | 'success' | 'error';
}

export interface SignupPayload {
  firstName: string;
  lastName: string;
  displayName?: string;
  username: string;
  email: string;
  phone: string;
  birthDate: string;
  password: string;
  confirmPassword: string;
  securityQuestion?: string;
  securityAnswer?: string;
  gender?: string;
  broadLocation?: string;
  bio?: string;
}

export interface OtpChallengeInfo {
  requiresOtp: true;
  purpose: 'signup' | 'login' | 'reset' | 'change_contact';
  challengeId: string;
  channel: 'email' | 'phone';
  maskedDestination: string;
  expiresInSec?: number;
  emailSent?: boolean;
  deliveryProvider?: string;
  messageId?: string;
  message: string;
}

const DEFAULT_SETTINGS: PlatformSettings = {
  appName: 'teenConn',
  tagline: 'Your crew, your vibe, your lime-lit space.',
  primaryColor: '#a3e635',
  secondaryColor: '#050605',
  radiusPreset: 'balanced',
  fontPreset: 'bricolage',
  maintenanceMode: false,
  announcementBanner: '',
  cookieNoticeText:
    'Essential cookies keep teenConn signed in and secure. Choose whether to accept optional preference cookies.',
  hiddenModules: [],
  moduleLabels: {},
  vibeRules: { post: 8, reel: 12, comment: 4, faceoff: 3, live: 10, mood: 4 },
};

export interface SavedDeviceAccount {
  uid: string;
  username: string;
  displayName: string;
  photoUrl?: string;
}

const COOKIE_KEY = 'tc_cookie_consent_v2';
const DARK_KEY = 'tc_dark_mode_v2';
const LANG_KEY = 'tc_lang_v1';
const SAVED_ACCOUNTS_KEY = 'tc_saved_accounts_v1';

interface AppContextValue {
  authReady: boolean;
  user: UserProfile | null;
  profile: UserProfile | null;
  currentSession: SessionItem | null;
  isLocked: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  activeSection: NavSection;
  setActiveSection: (s: NavSection) => void;
  activeProfileUid: string | null;
  setActiveProfileUid: (uid: string | null) => void;
  openUserProfile: (uid: string) => void;
  activeConversationId: string | null;
  setActiveConversationId: (id: string | null) => void;
  openDirectMessage: (target: { uid: string; displayName: string }) => Promise<void>;
  storyDraft: StoryDraft | null;
  setStoryDraft: (d: StoryDraft | null) => void;
  openCreateStoryWithDraft: (draft: StoryDraft) => void;
  activeStoryAuthorIds: Set<string>;
  openStoryModalForUser: (uid: string) => void;
  storyModalAuthorId: string | null;
  setStoryModalAuthorId: (uid: string | null) => void;
  refreshActiveStoryAuthors: () => Promise<void>;
  settings: PlatformSettings;
  refreshSettings: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  signUp: (payload: SignupPayload) => Promise<OtpChallengeInfo | void>;
  logIn: (
    identifier: string,
    password: string,
    opts?: { rememberMe?: boolean; requirePasswordNextTime?: boolean }
  ) => Promise<OtpChallengeInfo | void>;
  verifyOtpCode: (challengeId: string, code: string) => Promise<void>;
  signOut: (mode?: 'remember' | 'require-password') => Promise<void>;
  savedLogin: SavedDeviceAccount | null;
  resumeSavedLogin: () => Promise<void>;
  lockApp: () => Promise<void>;
  unlockApp: (password: string) => Promise<void>;
  shareAppModalOpen: boolean;
  setShareAppModalOpen: (v: boolean) => void;
  darkMode: boolean;
  toggleDarkMode: () => void;
  language: string;
  setLanguage: (code: string) => void;
  t: (key: string, fallback?: string) => string;
  globalMuted: boolean;
  setGlobalMuted: React.Dispatch<React.SetStateAction<boolean>>;
  unreadNotifications: number;
  setUnreadNotifications: React.Dispatch<React.SetStateAction<number>>;
  unreadMessages: number;
  setUnreadMessages: React.Dispatch<React.SetStateAction<number>>;
  refreshUnreadCount: () => Promise<void>;
  cookieConsent: CookieConsent | null;
  showCookieSettings: boolean;
  setShowCookieSettings: (v: boolean) => void;
  saveCookieConsent: (prefs: { functional: boolean; analytics: boolean; personalization: boolean }) => void;
  toasts: ToastMessage[];
  showToast: (text: string, tone?: 'info' | 'success' | 'error') => void;
  reportTarget: { type: 'post' | 'reel' | 'story' | 'faceoff' | 'user' | 'comment' | 'live'; id: string } | null;
  setReportTarget: (t: { type: 'post' | 'reel' | 'story' | 'faceoff' | 'user' | 'comment' | 'live'; id: string } | null) => void;
  savedAccounts: SavedDeviceAccount[];
  removeSavedAccount: (uid: string) => void;
  createMode: 'post' | 'story' | 'reel';
  setCreateMode: (m: 'post' | 'story' | 'reel') => void;
  openCreateMode: (m: 'post' | 'story' | 'reel') => void;
  birthdayModalOpen: boolean;
  setBirthdayModalOpen: (v: boolean) => void;
  voxPending: boolean;
  setVoxPending: (v: boolean) => void;
  rewardShareApp: () => Promise<number>;
  isStoryOpen: boolean;
  registerStoryViewer: () => () => void;
  pauseAllMedia: (exceptId?: string) => void;
  musicDraft: MusicTrackInfo | null;
  setMusicDraft: (t: MusicTrackInfo | null) => void;
  openCreateWithMusic: (mode: 'post' | 'story' | 'reel', track: MusicTrackInfo) => void;
  openSongDetails: (track: MusicTrackInfo, onNavigateAway?: () => void) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [currentSession, setCurrentSession] = useState<SessionItem | null>(null);
  const [isLocked, setIsLocked] = useState(false);
  const [shareAppModalOpen, setShareAppModalOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<NavSection>('home');
  const [activeProfileUid, setActiveProfileUid] = useState<string | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [storyDraft, setStoryDraft] = useState<StoryDraft | null>(null);
  const [storyModalAuthorId, setStoryModalAuthorId] = useState<string | null>(null);
  const [activeStoryAuthorIds, setActiveStoryAuthorIds] = useState<Set<string>>(new Set());
  const [settings, setSettings] = useState<PlatformSettings>(DEFAULT_SETTINGS);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  // Posts, videos & music start MUTED whenever the app opens until the user unmutes
  const [globalMuted, setGlobalMuted] = useState(true);
  const [showCookieSettings, setShowCookieSettings] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [reportTarget, setReportTarget] = useState<{
    type: 'post' | 'reel' | 'story' | 'faceoff' | 'user' | 'comment' | 'live';
    id: string;
  } | null>(null);
  const [createMode, setCreateMode] = useState<'post' | 'story' | 'reel'>('post');
  const [birthdayModalOpen, setBirthdayModalOpen] = useState(false);
  const [voxPending, setVoxPending] = useState(false);
  const [musicDraft, setMusicDraft] = useState<MusicTrackInfo | null>(null);
  const [songModalState, setSongModalState] = useState<{
    track: MusicTrackInfo;
    onNavigateAway?: () => void;
  } | null>(null);
  const [storyViewerCount, setStoryViewerCount] = useState(0);
  const isStoryOpen = storyViewerCount > 0;

  const pauseAllMedia = useCallback((exceptId?: string) => {
    try {
      window.dispatchEvent(new CustomEvent('tc-pause-media', { detail: { exceptId: exceptId || '' } }));
    } catch {
      // ignore
    }
  }, []);

  const registerStoryViewer = useCallback(() => {
    setStoryViewerCount((c) => c + 1);
    return () => {
      setStoryViewerCount((c) => Math.max(0, c - 1));
    };
  }, []);

  // Pause & quiet all playing media whenever switching app sections (tabs)
  useEffect(() => {
    pauseAllMedia();
    setGlobalMuted(true);
  }, [activeSection, pauseAllMedia]);

  // Pause all background post/reel videos & music immediately when a Story Viewer opens
  useEffect(() => {
    if (isStoryOpen) {
      pauseAllMedia('story-viewer');
    }
  }, [isStoryOpen, pauseAllMedia]);

  // Pause & mute when switching away to another browser tab/window
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        pauseAllMedia();
        setGlobalMuted(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [pauseAllMedia]);
  const [savedLogin, setSavedLogin] = useState<SavedDeviceAccount | null>(null);
  const [savedAccounts, setSavedAccounts] = useState<SavedDeviceAccount[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_ACCOUNTS_KEY);
      return raw ? (JSON.parse(raw) as SavedDeviceAccount[]) : [];
    } catch {
      return [];
    }
  });

  const rememberAccount = useCallback((u: UserProfile) => {
    const entry: SavedDeviceAccount = {
      uid: u.uid,
      username: u.username,
      displayName: u.displayName,
      photoUrl: u.photoUrl || '',
    };
    setSavedAccounts((prev) => {
      const next = [entry, ...prev.filter((a) => a.uid !== u.uid)].slice(0, 6);
      try {
        localStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const removeSavedAccount = useCallback((uid: string) => {
    setSavedAccounts((prev) => {
      const next = prev.filter((a) => a.uid !== uid);
      try {
        localStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const darkMode = true;

  const [language, setLanguageState] = useState<string>(() => {
    try {
      return localStorage.getItem(LANG_KEY) || 'en';
    } catch {
      return 'en';
    }
  });

  const [cookieConsent, setCookieConsent] = useState<CookieConsent | null>(() => {
    try {
      const raw = localStorage.getItem(COOKIE_KEY);
      return raw ? (JSON.parse(raw) as CookieConsent) : null;
    } catch {
      return null;
    }
  });

  const setLanguage = (code: string) => {
    setLanguageState(code);
    try {
      localStorage.setItem(LANG_KEY, code);
    } catch {
      // ignore
    }
  };

  const t = useCallback((key: string, fallback?: string) => translateLabel(language, key, fallback), [language]);

  const showToast = useCallback((text: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  useEffect(() => {
    document.documentElement.classList.add('dark');
    try {
      localStorage.setItem(DARK_KEY, '1');
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const accent = settings.primaryColor || '#a3e635';
    root.style.setProperty('--tc-accent', accent);
    document.title = `${settings.appName || 'teenConn'} — Connect, Share, Vibe`;
    const radiusMap = { crisp: '0.5rem', balanced: '1rem', soft: '1.5rem' };
    root.style.setProperty('--tc-radius', radiusMap[settings.radiusPreset || 'balanced']);
    if (settings.iconUrl) {
      let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (link) link.href = settings.iconUrl;
    }
  }, [settings]);

  const refreshSettings = useCallback(async () => {
    try {
      const data = await apiFetch<{ settings: PlatformSettings }>('/api/settings');
      if (data?.settings?.appName) setSettings({ ...DEFAULT_SETTINGS, ...data.settings });
    } catch {
      // keep defaults
    }
  }, []);

  const refreshUnreadCount = useCallback(async () => {
    if (!user) {
      setUnreadNotifications(0);
      setUnreadMessages(0);
      return;
    }
    try {
      const [notifRes, msgRes] = await Promise.all([
        apiFetch<{ notifications: Array<{ isRead: boolean }> }>('/api/notifications').catch(() => ({ notifications: [] })),
        apiFetch<{ unreadCount: number }>('/api/conversations/unread-count').catch(() => ({ unreadCount: 0 })),
      ]);
      setUnreadNotifications((notifRes.notifications || []).filter((i) => !i.isRead).length);
      setUnreadMessages(msgRes.unreadCount || 0);
    } catch {
      // ignore
    }
  }, [user]);

  const refreshProfile = useCallback(async () => {
    try {
      const data = await apiFetch<{
        user: UserProfile | null;
        token?: string;
        locked?: boolean;
        savedLogin?: SavedDeviceAccount | null;
        session?: SessionItem | null;
      }>('/api/auth/me');
      if (data.token) setAuthToken(data.token);
      setCurrentSession(data.session || null);
      setSavedLogin(data.savedLogin || null);
      setIsLocked(Boolean(data.locked && data.user));
      setUser(data.user || null);
    } catch {
      setUser(null);
      setSavedLogin(null);
      setCurrentSession(null);
      setIsLocked(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      await Promise.all([refreshSettings(), refreshProfile()]);
      if (active) setAuthReady(true);
    })();
    return () => {
      active = false;
    };
  }, [refreshSettings, refreshProfile]);

  const refreshActiveStoryAuthors = useCallback(async () => {
    if (!user) {
      setActiveStoryAuthorIds(new Set());
      return;
    }
    try {
      const res = await apiFetch<{ stories: StoryItem[] }>('/api/stories');
      setActiveStoryAuthorIds(new Set((res.stories || []).map((s) => s.authorId)));
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    if (!user || isLocked) return;
    refreshUnreadCount();
    refreshActiveStoryAuthors();
    const timer = setInterval(() => {
      refreshUnreadCount();
      refreshActiveStoryAuthors();
    }, 12000);
    return () => clearInterval(timer);
  }, [user, isLocked, refreshUnreadCount, refreshActiveStoryAuthors]);

  const completeSignedInSession = (data: {
    user: UserProfile;
    token: string;
    session?: SessionItem | null;
    isNewAccount?: boolean;
  }) => {
    setAuthToken(data.token);
    setUser(data.user);
    setSavedLogin(null);
    setCurrentSession(data.session || null);
    setIsLocked(false);
    rememberAccount(data.user);
    setActiveSection('home');
    if (data.user.isBirthday && !data.isNewAccount) setBirthdayModalOpen(true);
    showToast(
      data.isNewAccount
        ? `Welcome to teenConn, ${data.user.displayName}!`
        : `Welcome back, @${data.user.username}!`,
      'success'
    );
  };

  const signUp = async (payload: SignupPayload): Promise<OtpChallengeInfo | void> => {
    const data = await apiFetch<OtpChallengeInfo | { user: UserProfile; token: string; session?: SessionItem | null }>(
      '/api/auth/signup',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    if ('requiresOtp' in data) {
      return data;
    }
    completeSignedInSession({ ...data, isNewAccount: true });
  };

  const logIn = async (
    identifier: string,
    password: string,
    opts?: { rememberMe?: boolean; requirePasswordNextTime?: boolean }
  ): Promise<OtpChallengeInfo | void> => {
    const data = await apiFetch<OtpChallengeInfo | { user: UserProfile; token: string; session?: SessionItem | null }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({
          identifier,
          password,
          rememberMe: opts?.rememberMe !== false,
          requirePasswordNextTime: Boolean(opts?.requirePasswordNextTime),
        }),
      }
    );
    if ('requiresOtp' in data) {
      return data;
    }
    completeSignedInSession(data);
  };

  const verifyOtpCode = async (challengeId: string, code: string) => {
    const data = await apiFetch<{ user: UserProfile; token: string; isNewAccount?: boolean }>('/api/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ challengeId, code }),
    });
    completeSignedInSession(data);
  };

  const lockApp = async () => {
    pauseAllMedia();
    try {
      const res = await apiFetch<{ locked: boolean; token?: string; session?: SessionItem | null }>('/api/auth/lock', {
        method: 'POST',
      });
      if (res.token) setAuthToken(res.token);
      if (res.session) setCurrentSession(res.session);
      setIsLocked(true);
      showToast('App locked. Enter your password to unlock.', 'info');
    } catch (err: any) {
      showToast(err?.message || 'Could not lock app.', 'error');
    }
  };

  const unlockApp = async (password: string) => {
    const res = await apiFetch<{
      locked: boolean;
      token: string;
      user: UserProfile;
      session?: SessionItem | null;
    }>('/api/auth/unlock', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
    if (res.token) setAuthToken(res.token);
    setUser(res.user);
    setCurrentSession(res.session || null);
    setIsLocked(false);
    showToast('Welcome back — session unlocked.', 'success');
  };

  const resumeSavedLogin = async () => {
    const res = await apiFetch<{
      token: string;
      user: UserProfile;
      session?: SessionItem | null;
    }>('/api/auth/resume-saved', { method: 'POST' });
    completeSignedInSession(res);
  };

  const signOut = async (mode: 'remember' | 'require-password' = 'require-password') => {
    const keepTrustedDevice = mode === 'remember';
    const currentUser = user;
    if (currentUser) rememberAccount(currentUser);
    try {
      await apiFetch('/api/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ keepTrustedDevice }),
      });
    } catch {
      // ignore
    }
    setAuthToken(null);
    setUser(null);
    setCurrentSession(null);
    setIsLocked(false);
    if (keepTrustedDevice && currentUser) {
      setSavedLogin({
        uid: currentUser.uid,
        username: currentUser.username,
        displayName: currentUser.displayName,
        photoUrl: currentUser.photoUrl || '',
      });
    } else {
      setSavedLogin(null);
    }
    setActiveSection('home');
    setActiveProfileUid(null);
    setActiveConversationId(null);
    setUnreadNotifications(0);
    setUnreadMessages(0);
    showToast(
      keepTrustedDevice
        ? 'Signed out. Your saved login is ready for quick return on this device.'
        : 'Signed out. Your password will be required next time.',
      'info'
    );
  };

  const openDirectMessage = async (target: { uid: string; displayName: string }) => {
    if (!user || target.uid === user.uid) return;
    try {
      const res = await apiFetch<{ conversation: { id: string } }>('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({ memberIds: [target.uid], title: target.displayName }),
      });
      setActiveConversationId(res.conversation.id);
      setActiveSection('messages');
    } catch (err: any) {
      showToast(err?.message || 'Could not open message thread.', 'error');
    }
  };

  const toggleDarkMode = () => {
    // Locked to dark mode
  };

  const openCreateMode = (m: 'post' | 'story' | 'reel') => {
    setCreateMode(m);
    setActiveSection('create');
  };

  const openCreateStoryWithDraft = (draft: StoryDraft) => {
    setStoryDraft(draft);
    setCreateMode('story');
    setActiveSection('create');
  };

  const openCreateWithMusic = useCallback(
    (mode: 'post' | 'story' | 'reel', track: MusicTrackInfo) => {
      pauseAllMedia();
      setMusicDraft(track);
      setStoryDraft(null);
      setCreateMode(mode);
      setActiveSection('create');
    },
    [pauseAllMedia]
  );

  const openSongDetails = useCallback((track: MusicTrackInfo, onNavigateAway?: () => void) => {
    setSongModalState({ track, onNavigateAway });
  }, []);

  const openStoryModalForUser = (uid: string) => {
    setStoryModalAuthorId(uid);
  };

  useEffect(() => {
    if (!user?.isBirthday) return;
    const key = `tc_bday_seen_${user.uid}_${new Date().toISOString().slice(0, 10)}`;
    try {
      if (!localStorage.getItem(key)) {
        localStorage.setItem(key, '1');
        setBirthdayModalOpen(true);
      }
    } catch {
      setBirthdayModalOpen(true);
    }
  }, [user?.uid, user?.isBirthday]);

  const openUserProfile = (uid: string) => {
    setActiveProfileUid(uid);
    setActiveSection('profile');
  };

  const saveCookieConsent = (prefs: { functional: boolean; analytics: boolean; personalization: boolean }) => {
    const payload: CookieConsent = {
      essential: true,
      ...prefs,
      updatedAt: new Date().toISOString(),
    };
    setCookieConsent(payload);
    setShowCookieSettings(false);
    try {
      localStorage.setItem(COOKIE_KEY, JSON.stringify(payload));
    } catch {
      // ignore
    }
    showToast('Cookie preferences saved.', 'success');
  };

  const rewardShareApp = useCallback(async (): Promise<number> => {
    if (!user) return 0;
    try {
      const res = await apiFetch<{ awarded: number; vibeScore: number }>('/api/vibe/share-app', {
        method: 'POST',
      });
      if (res.awarded > 0) {
        setUser((prev) => (prev ? { ...prev, vibeScore: res.vibeScore } : prev));
        showToast(`+${res.awarded} vibeScore for sharing teenConn!`, 'success');
      }
      return res.awarded || 0;
    } catch {
      return 0;
    }
  }, [user, showToast]);

  const isSuperAdmin = user?.role === 'super_admin';
  const isAdmin =
    isSuperAdmin || user?.role === 'admin' || user?.role === 'moderator' || user?.role === 'support';

  return (
    <AppContext.Provider
      value={{
        authReady,
        user,
        profile: user,
        currentSession,
        isLocked,
        isAdmin,
        isSuperAdmin,
        activeSection,
        setActiveSection,
        activeProfileUid,
        setActiveProfileUid,
        openUserProfile,
        activeConversationId,
        setActiveConversationId,
        openDirectMessage,
        storyDraft,
        setStoryDraft,
        openCreateStoryWithDraft,
        activeStoryAuthorIds,
        openStoryModalForUser,
        storyModalAuthorId,
        setStoryModalAuthorId,
        refreshActiveStoryAuthors,
        settings,
        refreshSettings,
        refreshProfile,
        signUp,
        logIn,
        verifyOtpCode,
        signOut,
        savedLogin,
        resumeSavedLogin,
        lockApp,
        unlockApp,
        shareAppModalOpen,
        setShareAppModalOpen,
        darkMode,
        toggleDarkMode,
        language,
        setLanguage,
        t,
        globalMuted,
        setGlobalMuted,
        unreadNotifications,
        setUnreadNotifications,
        unreadMessages,
        setUnreadMessages,
        refreshUnreadCount,
        cookieConsent,
        showCookieSettings,
        setShowCookieSettings,
        saveCookieConsent,
        toasts,
        showToast,
        reportTarget,
        setReportTarget,
        savedAccounts,
        removeSavedAccount,
        createMode,
        setCreateMode,
        openCreateMode,
        birthdayModalOpen,
        setBirthdayModalOpen,
        voxPending,
        setVoxPending,
        rewardShareApp,
        isStoryOpen,
        registerStoryViewer,
        pauseAllMedia,
        musicDraft,
        setMusicDraft,
        openCreateWithMusic,
        openSongDetails,
      }}
    >
      {children}
      <SongDetailsModal
        track={songModalState?.track || null}
        onClose={() => setSongModalState(null)}
        onUseTrack={(mode, track) => {
          const cb = songModalState?.onNavigateAway;
          setSongModalState(null);
          cb?.();
          openCreateWithMusic(mode, track);
        }}
      />
      <div className="fixed top-4 right-4 z-[95] flex flex-col gap-2 pointer-events-none max-w-xs w-full px-2 sm:px-0">
        {toasts.map((item) => (
          <div
            key={item.id}
            className={`pointer-events-auto rounded-xl px-4 py-2.5 text-xs font-medium shadow-xl border backdrop-blur-md transition-all ${
              item.tone === 'error'
                ? 'bg-red-950/90 border-red-500/40 text-red-100'
                : item.tone === 'success'
                ? 'bg-[#131d0a]/95 border-[var(--tc-accent)]/50 text-[var(--tc-accent)]'
                : 'bg-[var(--tc-surface)]/95 border-[var(--tc-border)] text-[var(--tc-ink)]'
            }`}
          >
            {item.text}
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
