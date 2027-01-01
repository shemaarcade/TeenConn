import React, { useEffect, useState } from 'react';
import {
  Settings as SettingsIcon,
  CalendarDays,
  BarChart3,
  Shield,
  User,
  Lock,
  Check,
  Download,
  Bell,
  Megaphone,
  HelpCircle,
  Share2,
  AlertTriangle,
  KeyRound,
  LogOut,
  CreditCard,
  Smartphone,
  Plus,
  X,
  Upload,
  Image as ImageIcon,
  Film,
  Send,
  ChevronDown,
  ChevronUp,
  Copy,
} from 'lucide-react';
import { SECURITY_QUESTIONS } from '../lib/securityQuestions';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { uploadMediaFile } from '../lib/utils';
import { invalidateSponsoredAdsCache } from '../hooks/useSponsoredAds';
import { CalendarPage } from './CalendarPage';
import { CreatorStudioPage } from './CreatorStudioPage';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { ConfirmModal } from '../components/ConfirmModal';
import { Avatar } from '../components/Avatar';
import type { AdOrderItem, HelpQuestionItem, SessionItem, UserProfile } from '../types';
import { formatRelativeTime } from '../lib/utils';

type SettingsTab =
  | 'account'
  | 'notifications'
  | 'privacy'
  | 'ads'
  | 'install'
  | 'calendar'
  | 'studio'
  | 'help';

const DEFAULT_NOTIF_PREFS = {
  likes: true,
  comments: true,
  mentions: true,
  messages: true,
  birthdays: true,
  news: true,
};

const HELP_FAQS: Array<{ q: string; a: string; keywords: string[] }> = [
  {
    q: 'How do I install teenConn directly on my computer or phone?',
    a: 'Click "Install App" in the footer or Settings → Install / Share and choose Phone or PC. On Phone, Android users can install teenConn right away via Chrome/Edge/Samsung Internet (or download the Android APK build config JSON to package a signed .apk with PWABuilder or Bubblewrap), while iPhone/iPad users follow Safari Share → Add to Home Screen. On PC (Windows/Mac/Linux), Chrome or Edge installs teenConn as a standalone desktop window with a Start Menu or Dock icon.',
    keywords: ['install', 'download', 'apk', 'android', 'app', 'device', 'pc', 'windows', 'desktop', 'phone', 'pwa', 'home screen', 'ios'],
  },
  {
    q: 'How do Free Ads and Paid Ads work?',
    a: 'Every account gets 3 free ads that go live right away. Beside "Launch Free Ad", you can also tap "Purchase Paid Ad" at any time to pay 1,000 FRW per ad via MTN Mobile Money (dial *182*1*1*0796320983#) or Airtel Money (0724128689) without using up your remaining free ads. Paid ads go live once verified by an admin.',
    keywords: ['ad', 'ads', 'free', 'paid', 'pay', 'purchase', 'buy', 'momo', 'airtel', 'money', 'price', 'rwf'],
  },
  {
    q: 'Can I upload an image or video in my ad?',
    a: 'Yes! In Settings → Ads & Pay, use the "Upload Image or Video" button to attach a photo or short video clip to your campaign. Active sponsored ads appear naturally while members scroll Reels, view Profiles, and browse Daily Drops.',
    keywords: ['upload', 'video', 'image', 'photo', 'media', 'ad', 'sponsored', 'reels', 'story', 'profile'],
  },
  {
    q: 'How do Daily Drops (Stories) with text, animations, and lyrics work?',
    a: 'Open Create → Daily Drop. You can choose a photo, video, or a pure colored background card. Drag text overlays anywhere on the screen, resize with the numeric font size slider, pick an animation, tag friends with @username, and include lyrics when you attach a song. Ended Daily Drops move into your private Memories Vault.',
    keywords: ['story', 'stories', 'daily drop', 'lyrics', 'song', 'music', 'animation', 'text', 'mention', 'memories'],
  },
  {
    q: 'Why don’t reposts show up in my main Posts feed?',
    a: 'When you repost a post or Reel, it stays cleanly organized inside your Reposts view instead of cluttering the main feed. You can create a dedicated Reel anytime using the + button in Reels.',
    keywords: ['repost', 'reposts', 'feed', 'reel', 'reels', 'create'],
  },
  {
    q: 'How do I edit or delete a Face-Off or see who voted?',
    a: 'On any Face-Off you created, use the Edit icon to update the question or options, Delete to remove it, and Voters to view who picked Option A or Option B.',
    keywords: ['faceoff', 'face-off', 'poll', 'vote', 'voters', 'edit', 'delete'],
  },
  {
    q: 'How do voice notes, voice calls, and video calls use my mic and camera?',
    a: 'When you tap the mic or call icon, your browser asks once for microphone/camera permission. Allow it in the browser address bar if blocked. Inside Live Rooms you can toggle your camera on or off anytime (falling back to your profile photo).',
    keywords: ['voice', 'audio', 'mic', 'microphone', 'call', 'video', 'camera', 'permission'],
  },
  {
    q: 'How do I block, restrict, or hide words from my feed?',
    a: 'Go to Settings → Privacy. You can switch your account to Private, control who can @mention you, turn message requests on or off, add comma-separated hidden words, and block or restrict specific accounts.',
    keywords: ['privacy', 'private', 'block', 'restrict', 'hide', 'words', 'mention', 'safety', 'spam'],
  },
  {
    q: 'What is Birthday Mode?',
    a: 'Set your birthday inside Settings → Account. On your birthday, teenConn adds a special birthday hat badge on your profile avatar and celebrates with your friends.',
    keywords: ['birthday', 'hat', 'mode', 'date', 'gift'],
  },
  {
    q: 'How does Ask Vox AI work?',
    a: 'Ask Vox answers questions quickly with optional live web search, related images, and voice dictation. Your previous conversations are saved in Ask Vox History so you can revisit them anytime.',
    keywords: ['vox', 'ai', 'search', 'images', 'history', 'voice'],
  },
  {
    q: 'What is the difference between Deactivate and Permanently Delete?',
    a: 'Temporary Deactivate hides your profile safely until you sign back in — all your posts, Daily Drops, and messages are preserved. Permanent Delete irreversibly removes your account and data after confirming your password.',
    keywords: ['deactivate', 'delete', 'account', 'password', 'remove', 'saved'],
  },
];

function findMatchingFaq(question: string): (typeof HELP_FAQS)[number] | null {
  const q = question.toLowerCase().trim();
  if (!q) return null;
  let best: (typeof HELP_FAQS)[number] | null = null;
  let bestScore = 0;
  for (const faq of HELP_FAQS) {
    let score = 0;
    for (const kw of faq.keywords) {
      if (q.includes(kw)) score += kw.includes(' ') ? 3 : 2;
    }
    const words = q.split(/\s+/).filter((w) => w.length > 3);
    for (const w of words) {
      if (faq.q.toLowerCase().includes(w)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = faq;
    }
  }
  return bestScore >= 2 ? best : null;
}

export function SettingsPage() {
  const {
    user,
    currentSession,
    refreshProfile,
    showToast,
    setActiveSection,
    signOut,
    lockApp,
    setShareAppModalOpen,
  } = useApp();
  const [tab, setTab] = useState<SettingsTab>('account');
  const [saving, setSaving] = useState(false);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [sessionPolicy, setSessionPolicy] = useState<{ inactivityHours: number; rememberMeDays: number }>({
    inactivityHours: 5,
    rememberMeDays: 14,
  });
  const [loadingSessions, setLoadingSessions] = useState(false);

  // Account Details
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [birthDate, setBirthDate] = useState(user?.birthDate || '');
  const [link, setLink] = useState(user?.link || '');
  const [bio, setBio] = useState(user?.bio || '');

  // Change Password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPw, setChangingPw] = useState(false);

  // Security Question (Password Recovery)
  const [secCurrentPassword, setSecCurrentPassword] = useState('');
  const [secQuestion, setSecQuestion] = useState<string>(user?.securityQuestion || SECURITY_QUESTIONS[0]);
  const [secAnswer, setSecAnswer] = useState('');
  const [savingSec, setSavingSec] = useState(false);

  // Privacy
  const [isPrivate, setIsPrivate] = useState(Boolean(user?.isPrivate));
  const [allowMentions, setAllowMentions] = useState<'everyone' | 'following' | 'none'>(
    user?.allowMentions || 'everyone'
  );
  const [allowMessageRequests, setAllowMessageRequests] = useState(user?.allowMessageRequests !== false);
  const [showActiveStatus, setShowActiveStatus] = useState<'everyone' | 'friends' | 'nobody'>(
    user?.showActiveStatus || 'everyone'
  );
  const [showReadReceipts, setShowReadReceipts] = useState<'everyone' | 'friends' | 'nobody'>(
    user?.showReadReceipts || 'everyone'
  );
  const [showTypingIndicator, setShowTypingIndicator] = useState<'everyone' | 'friends' | 'nobody'>(
    user?.showTypingIndicator || 'everyone'
  );
  const [hiddenWordsInput, setHiddenWordsInput] = useState((user?.hiddenWords || []).join(', '));
  const [storyArchiveEnabled, setStoryArchiveEnabled] = useState(user?.storyArchiveEnabled !== false);
  const [personalizationEnabled, setPersonalizationEnabled] = useState(user?.personalizationEnabled !== false);
  const [resettingPersonalization, setResettingPersonalization] = useState(false);
  const [blockedIds, setBlockedIds] = useState<string[]>(user?.blockedIds || []);
  const [restrictedIds, setRestrictedIds] = useState<string[]>(user?.restrictedIds || []);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);

  const loadSessions = async () => {
    setLoadingSessions(true);
    try {
      const res = await apiFetch<{
        sessions: SessionItem[];
        policy?: { inactivityHours: number; rememberMeDays: number };
      }>('/api/auth/sessions');
      setSessions(res.sessions || []);
      if (res.policy) setSessionPolicy(res.policy);
    } catch {
      // ignore
    } finally {
      setLoadingSessions(false);
    }
  };

  useEffect(() => {
    if (tab === 'account') {
      loadSessions();
    }
  }, [tab]);

  // Notifications
  const [notifPrefs, setNotifPrefs] = useState({
    ...DEFAULT_NOTIF_PREFS,
    ...(user?.notificationPrefs || {}),
  });

  // Ads & Payments
  const [ads, setAds] = useState<AdOrderItem[]>([]);
  const [freeAdsUsed, setFreeAdsUsed] = useState(user?.freeAdsUsed || 0);
  const [freeAdsLimit, setFreeAdsLimit] = useState(3);
  const [adTitle, setAdTitle] = useState('');
  const [adBody, setAdBody] = useState('');
  const [adTargetUrl, setAdTargetUrl] = useState('');
  const [adMediaUrl, setAdMediaUrl] = useState('');
  const [adMediaType, setAdMediaType] = useState<'none' | 'image' | 'video'>('none');
  const [uploadingAdMedia, setUploadingAdMedia] = useState(false);
  const [payWithoutFree, setPayWithoutFree] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'momo' | 'airtel'>('momo');
  const [paymentRef, setPaymentRef] = useState('');
  const [submittingAd, setSubmittingAd] = useState(false);

  // Help Center Q&A
  const [helpQuery, setHelpQuery] = useState('');
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [helpAnswer, setHelpAnswer] = useState<string | null>(null);
  const [helpHistory, setHelpHistory] = useState<HelpQuestionItem[]>([]);
  const [submittingQuestion, setSubmittingQuestion] = useState(false);

  // Deactivate / Delete modals
  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (tab === 'privacy' && allUsers.length === 0) {
      apiFetch<{ users: UserProfile[] }>('/api/users')
        .then((res) => setAllUsers((res.users || []).filter((u) => u.uid !== user?.uid)))
        .catch(() => {});
    }
    if (tab === 'ads') {
      apiFetch<{ ads: AdOrderItem[]; freeAdsUsed: number; freeAdsLimit: number }>('/api/ads')
        .then((res) => {
          setAds(res.ads || []);
          setFreeAdsUsed(res.freeAdsUsed || 0);
          setFreeAdsLimit(res.freeAdsLimit || 3);
        })
        .catch(() => {});
    }
    if (tab === 'help') {
      apiFetch<{ questions: HelpQuestionItem[] }>('/api/help/questions')
        .then((res) => setHelpHistory(res.questions || []))
        .catch(() => {});
    }
  }, [tab, allUsers.length, user?.uid]);

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ displayName, email, phone, birthDate, link, bio }),
      });
      await refreshProfile();
      showToast('Account details updated!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not update account.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      showToast('New password must be at least 6 characters.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast('Passwords do not match.', 'error');
      return;
    }
    setChangingPw(true);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast('Password changed successfully!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not change password.', 'error');
    } finally {
      setChangingPw(false);
    }
  };

  const handleSaveSecurityQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!secCurrentPassword) {
      showToast('Enter your current password to update your security question.', 'error');
      return;
    }
    if (secAnswer.trim().length < 2) {
      showToast('Security answer must be at least 2 characters.', 'error');
      return;
    }
    setSavingSec(true);
    try {
      await apiFetch('/api/auth/security-question', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: secCurrentPassword,
          securityQuestion: secQuestion,
          securityAnswer: secAnswer.trim(),
        }),
      });
      setSecCurrentPassword('');
      setSecAnswer('');
      await refreshProfile();
      showToast('Security question saved for password recovery!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not save security question.', 'error');
    } finally {
      setSavingSec(false);
    }
  };

  const handleSaveNotifPrefs = async () => {
    setSaving(true);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ notificationPrefs: notifPrefs }),
      });
      await refreshProfile();
      showToast('Notification preferences saved!', 'success');
    } catch {
      showToast('Could not save preferences.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePrivacySave = async () => {
    setSaving(true);
    try {
      const hiddenWords = hiddenWordsInput
        .split(/[,\n]+/)
        .map((w) => w.trim().toLowerCase())
        .filter(Boolean);
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          isPrivate,
          allowMentions,
          allowMessageRequests,
          showActiveStatus,
          showReadReceipts,
          showTypingIndicator,
          storyArchiveEnabled,
          personalizationEnabled,
          hiddenWords,
          blockedIds,
          restrictedIds,
        }),
      });
      await refreshProfile();
      showToast('Privacy settings saved!', 'success');
    } catch {
      showToast('Could not update privacy settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPersonalization = async () => {
    setResettingPersonalization(true);
    try {
      await apiFetch('/api/auth/personalization/reset', { method: 'POST' });
      showToast('Recommendation history cleared.', 'success');
    } catch {
      showToast('Could not reset recommendations.', 'error');
    } finally {
      setResettingPersonalization(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    try {
      const res = await apiFetch<{ ok: boolean; signedOutCurrent?: boolean }>(`/api/auth/sessions/${sessionId}`, {
        method: 'DELETE',
      });
      if (res.signedOutCurrent) {
        await signOut();
        return;
      }
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      showToast('Device signed out.', 'success');
    } catch {
      showToast('Could not revoke session.', 'error');
    }
  };

  const handleRevokeOtherSessions = async () => {
    try {
      const res = await apiFetch<{ revokedCount: number }>('/api/auth/sessions/revoke-others', {
        method: 'POST',
      });
      await loadSessions();
      showToast(
        res.revokedCount > 0
          ? `Signed out ${res.revokedCount} other ${res.revokedCount === 1 ? 'device' : 'devices'}.`
          : 'No other active devices found.',
        'success'
      );
    } catch {
      showToast('Could not sign out other devices.', 'error');
    }
  };

  const handleToggleRequirePasswordNext = async (nextVal: boolean) => {
    try {
      await apiFetch('/api/auth/session-preferences', {
        method: 'PATCH',
        body: JSON.stringify({ requirePasswordNextTime: nextVal, rememberMe: !nextVal }),
      });
      await Promise.all([refreshProfile(), loadSessions()]);
      showToast(
        nextVal
          ? 'Password will be required next time you reopen teenConn.'
          : 'Stay signed in enabled for this device.',
        'success'
      );
    } catch {
      showToast('Could not update session preference.', 'error');
    }
  };

  const handleShareApp = () => {
    setShareAppModalOpen(true);
  };

  const handleAdMediaUpload = async (file: File) => {
    setUploadingAdMedia(true);
    try {
      const res = await uploadMediaFile(file);
      const isVid = file.type.startsWith('video/') || res.mediaType === 'video';
      setAdMediaUrl(res.url);
      setAdMediaType(isVid ? 'video' : 'image');
      showToast(isVid ? 'Ad video uploaded!' : 'Ad image uploaded!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not upload ad media.', 'error');
    } finally {
      setUploadingAdMedia(false);
    }
  };

  const handleCreateAd = async (e: React.FormEvent, forcePaid = false) => {
    e.preventDefault();
    const skipFree = forcePaid || payWithoutFree;
    const isFree = !skipFree && freeAdsUsed < freeAdsLimit;
    if (!adTitle.trim() || !adBody.trim()) {
      showToast('Enter an ad headline and description.', 'error');
      return;
    }
    if (!isFree && !paymentRef.trim()) {
      showToast(`Enter your ${paymentMethod === 'momo' ? 'MoMo' : 'Airtel Money'} transaction reference ID.`, 'error');
      return;
    }
    setSubmittingAd(true);
    try {
      const res = await apiFetch<{ ad: AdOrderItem; freeAdsUsed: number }>('/api/ads', {
        method: 'POST',
        body: JSON.stringify({
          title: adTitle.trim(),
          body: adBody.trim(),
          targetUrl: adTargetUrl.trim(),
          mediaUrl: adMediaUrl || undefined,
          mediaType: adMediaUrl ? adMediaType : 'none',
          skipFree: !isFree,
          paymentMethod: isFree ? 'free' : paymentMethod,
          paymentRef: isFree ? undefined : paymentRef.trim(),
          amountRwf: isFree ? 0 : 1000,
        }),
      });
      setAds((prev) => [res.ad, ...prev]);
      setFreeAdsUsed(res.freeAdsUsed);
      setAdTitle('');
      setAdBody('');
      setAdTargetUrl('');
      setAdMediaUrl('');
      setAdMediaType('none');
      setPaymentRef('');
      setPayWithoutFree(false);
      invalidateSponsoredAdsCache();
      showToast(
        isFree
          ? `Free ad launched! (${Math.max(0, freeAdsLimit - res.freeAdsUsed)} free left)`
          : 'Paid ad submitted for review! Your free ads were kept safe.',
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Could not submit ad.', 'error');
    } finally {
      setSubmittingAd(false);
    }
  };

  const handleAskHelpQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = helpQuery.trim();
    if (q.length < 4) {
      showToast('Type a quick question first.', 'info');
      return;
    }
    const matched = findMatchingFaq(q);
    setSubmittingQuestion(true);
    try {
      const res = await apiFetch<{ item: HelpQuestionItem }>('/api/help/questions', {
        method: 'POST',
        body: JSON.stringify({
          question: q,
          autoAnswer: matched ? matched.a : undefined,
        }),
      });
      setHelpHistory((prev) => [res.item, ...prev]);
      setHelpAnswer(
        matched
          ? matched.a
          : 'Thanks for asking! We saved your question for our support team and it will appear below.'
      );
      setHelpQuery('');
      showToast(matched ? 'Instant answer found!' : 'Question submitted to Help Center!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not send question.', 'error');
    } finally {
      setSubmittingQuestion(false);
    }
  };

  const handleDeactivate = async () => {
    setDeactivateOpen(false);
    try {
      await apiFetch('/api/auth/deactivate', { method: 'POST' });
      showToast('Your account has been temporarily deactivated. Sign back in anytime to reactivate.', 'info');
      await signOut();
    } catch (err: any) {
      showToast(err?.message || 'Could not deactivate account.', 'error');
    }
  };

  const handlePermanentDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deletePassword) {
      showToast('Enter your password to confirm deletion.', 'error');
      return;
    }
    setDeleting(true);
    try {
      await apiFetch('/api/auth/account', {
        method: 'DELETE',
        body: JSON.stringify({ password: deletePassword }),
      });
      setDeleteOpen(false);
      showToast('Your account has been permanently deleted.', 'info');
      await signOut();
    } catch (err: any) {
      showToast(err?.message || 'Could not delete account.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const toggleId = (list: string[], setList: (v: string[]) => void, uid: string) => {
    setList(list.includes(uid) ? list.filter((x) => x !== uid) : [...list, uid]);
  };

  const freeLeft = Math.max(0, freeAdsLimit - freeAdsUsed);

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'account', label: 'Account', icon: User },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'privacy', label: 'Privacy', icon: Lock },
    { id: 'ads', label: 'Ads & Pay', icon: Megaphone },
    { id: 'install', label: 'Install / Share', icon: Download },
    { id: 'calendar', label: 'Calendar', icon: CalendarDays },
    { id: 'studio', label: 'Studio', icon: BarChart3 },
    { id: 'help', label: 'Help Center', icon: HelpCircle },
  ];

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <div className="flex items-center gap-2 text-[var(--tc-accent)] text-xs font-bold uppercase tracking-wider">
            <SettingsIcon className="w-4 h-4" /> Settings Hub
          </div>
          <h1 className="font-display text-2xl font-extrabold">Settings &amp; Tools</h1>
          <p className="text-xs text-[var(--tc-muted)]">
            Manage your account, password, privacy, ads, notifications, install &amp; safety controls.
          </p>
        </div>
        <button
          type="button"
          onClick={handleShareApp}
          className="tc-btn-ghost px-3.5 py-2 text-xs font-bold flex items-center gap-1.5"
        >
          <Share2 className="w-4 h-4 text-[var(--tc-accent)]" /> Share teenConn
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar border-b border-[var(--tc-border)] pb-2">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`shrink-0 flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                active
                  ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                  : 'bg-[var(--tc-surface)] text-[var(--tc-muted)] hover:text-[var(--tc-ink)] border border-[var(--tc-border)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* ACCOUNT TAB */}
      {tab === 'account' && (
        <div className="space-y-4">
          {/* Profile Status Summary */}
          <div className="tc-card p-5 flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3">
              <Avatar name={user?.displayName || 'User'} photoUrl={user?.photoUrl} size={48} ring showBirthdayHat={Boolean(user?.isBirthday)} />
              <div>
                <h2 className="font-display font-bold text-base">{user?.displayName}</h2>
                <p className="text-xs text-[var(--tc-muted)]">
                  @{user?.username} · Status:{' '}
                  <span className="text-[var(--tc-accent)] font-bold capitalize">{user?.status || 'active'}</span>
                  {user?.isVerified ? ' · Verified' : ''}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setActiveSection('profile')}
                className="tc-btn-ghost px-3.5 py-2 text-xs font-bold"
              >
                Open Profile
              </button>
              <button
                onClick={() => void signOut('require-password')}
                className="tc-btn-primary px-3.5 py-2 text-xs font-bold flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" /> Switch Account
              </button>
            </div>
          </div>

          {/* Edit Account Details */}
          <form onSubmit={handleSaveAccount} className="tc-card p-5 space-y-3">
            <h3 className="font-display font-bold text-sm">Edit Account Details</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-[var(--tc-muted)] mb-1">Display Name</label>
                <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="tc-input w-full px-3 py-2 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--tc-muted)] mb-1">Email</label>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="tc-input w-full px-3 py-2 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--tc-muted)] mb-1">Phone</label>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} className="tc-input w-full px-3 py-2 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--tc-muted)] mb-1">Birthday (unlocks Birthday Mode)</label>
                <input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} className="tc-input w-full px-3 py-2 text-xs" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-[var(--tc-muted)] mb-1">Website / Link</label>
                <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://..." className="tc-input w-full px-3 py-2 text-xs" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-[var(--tc-muted)] mb-1">Bio</label>
                <textarea rows={2} value={bio} onChange={(e) => setBio(e.target.value)} className="tc-input w-full px-3 py-2 text-xs resize-none" />
              </div>
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={saving} className="tc-btn-primary px-5 py-2 text-xs font-bold flex items-center gap-1.5">
                <Check className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Account Details'}
              </button>
            </div>
          </form>

          {/* Change Password */}
          <form onSubmit={handleChangePassword} className="tc-card p-5 space-y-3">
            <h3 className="font-display font-bold text-sm flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 text-[var(--tc-accent)]" /> Change Password
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Current password"
                className="tc-input px-3 py-2 text-xs"
                required
              />
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (6+ chars)"
                className="tc-input px-3 py-2 text-xs"
                required
              />
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm new password"
                className="tc-input px-3 py-2 text-xs"
                required
              />
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={changingPw} className="tc-btn-primary px-5 py-2 text-xs font-bold">
                {changingPw ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </form>

          {/* Security Question for Password Recovery */}
          <form onSubmit={handleSaveSecurityQuestion} className="tc-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="font-display font-bold text-sm flex items-center gap-1.5">
                <Shield className="w-4 h-4 text-[var(--tc-accent)]" /> Security Question
              </h3>
              <span
                className={`text-[11px] font-bold ${
                  user?.hasSecurityQuestion ? 'text-[var(--tc-accent)]' : 'text-amber-400'
                }`}
              >
                {user?.hasSecurityQuestion ? 'Configured' : 'Not set yet'}
              </span>
            </div>
            <p className="text-xs text-[var(--tc-muted)]">
              Used to recover your password without email verification codes. Your answer is stored securely as a salted hash and is never shown back.
            </p>
            <div className="space-y-2.5">
              <select
                value={secQuestion}
                onChange={(e) => setSecQuestion(e.target.value)}
                className="tc-input w-full px-3 py-2 text-xs bg-[#181d16]"
                required
              >
                {SECURITY_QUESTIONS.map((q) => (
                  <option key={q} value={q}>
                    {q}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={secAnswer}
                  onChange={(e) => setSecAnswer(e.target.value)}
                  placeholder="New security answer"
                  className="tc-input px-3 py-2 text-xs"
                  autoComplete="off"
                  required
                />
                <input
                  type="password"
                  value={secCurrentPassword}
                  onChange={(e) => setSecCurrentPassword(e.target.value)}
                  placeholder="Confirm with current password"
                  className="tc-input px-3 py-2 text-xs"
                  autoComplete="current-password"
                  required
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={savingSec} className="tc-btn-primary px-5 py-2 text-xs font-bold">
                {savingSec ? 'Saving...' : 'Save Security Question'}
              </button>
            </div>
          </form>

          {/* Active Sessions & Logged-in Devices */}
          <div className="tc-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-display font-bold text-sm flex items-center gap-1.5">
                  <Smartphone className="w-4 h-4 text-[var(--tc-accent)]" /> Active Sessions &amp; Devices
                </h3>
                <p className="text-[11px] text-[var(--tc-muted)] mt-0.5">
                  Stay signed in lasts up to {sessionPolicy.rememberMeDays} days (or {sessionPolicy.inactivityHours}h inactivity when not remembered).
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={lockApp}
                  className="tc-btn-ghost px-3 py-1.5 text-xs font-bold border border-[var(--tc-accent)]/40 text-[var(--tc-accent)] flex items-center gap-1.5"
                >
                  <Lock className="w-3.5 h-3.5" /> Lock App
                </button>
                {sessions.length > 1 && (
                  <button
                    type="button"
                    onClick={handleRevokeOtherSessions}
                    className="tc-btn-ghost px-3 py-1.5 text-xs font-bold text-amber-300 border border-amber-500/35"
                  >
                    Sign Out Others
                  </button>
                )}
              </div>
            </div>

            <label className="flex items-start justify-between gap-3 p-3 rounded-xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] cursor-pointer">
              <div>
                <div className="text-xs font-bold">Require password next time</div>
                <div className="text-[11px] text-[var(--tc-muted)]">
                  When enabled, closing this browser/app ends persistent login and asks for your password next time.
                </div>
              </div>
              <input
                type="checkbox"
                checked={Boolean(currentSession?.requirePasswordNextTime)}
                onChange={(e) => handleToggleRequirePasswordNext(e.target.checked)}
                className="w-4 h-4 accent-[var(--tc-accent)] mt-0.5"
              />
            </label>

            <div className="space-y-2">
              {loadingSessions ? (
                <div className="text-xs text-[var(--tc-muted)] py-3">Loading active devices...</div>
              ) : sessions.length === 0 ? (
                <div className="text-xs text-[var(--tc-muted)] py-3">Only this current browser session is active.</div>
              ) : (
                sessions.map((s) => (
                  <div
                    key={s.id}
                    className="p-3 rounded-xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold flex items-center gap-2 flex-wrap">
                        <span>{s.deviceLabel}</span>
                        {s.isCurrent && (
                          <span className="text-[10px] font-extrabold text-[var(--tc-accent)] uppercase">
                            This device
                          </span>
                        )}
                        {s.locked && (
                          <span className="text-[10px] font-extrabold text-amber-300 uppercase">Locked</span>
                        )}
                      </div>
                      <div className="text-[10px] text-[var(--tc-muted)] mt-0.5">
                        Last active {formatRelativeTime(s.lastActiveAt)} ·{' '}
                        {s.requirePasswordNextTime
                          ? 'Password required next open'
                          : s.rememberMe
                          ? 'Persistent login enabled'
                          : `${s.inactivityHours}h inactivity limit`}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRevokeSession(s.id)}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold border border-red-500/35 text-red-400 hover:bg-red-500/10 shrink-0"
                    >
                      Sign Out
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Danger Zone: Deactivate / Delete */}
          <div className="tc-card p-5 space-y-3 border border-red-500/30">
            <h3 className="font-display font-bold text-sm text-red-400 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4" /> Deactivate or Delete Account
            </h3>
            <p className="text-xs text-[var(--tc-muted)]">
              <strong>Temporary Deactivate</strong> hides your account until you sign back in — all your posts, stories, and messages are kept safely.{' '}
              <strong>Permanent Delete</strong> irreversibly removes your account, posts, stories, moods, Face-Offs, and follow connections.
            </p>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => setDeactivateOpen(true)}
                className="px-4 py-2 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-300 text-xs font-bold hover:bg-amber-500/20"
              >
                Temporarily Deactivate
              </button>
              <button
                type="button"
                onClick={() => setDeleteOpen(true)}
                className="px-4 py-2 rounded-xl border border-red-500/40 bg-red-500/15 text-red-400 text-xs font-bold hover:bg-red-500/25"
              >
                Permanently Delete Account
              </button>
            </div>
          </div>
        </div>
      )}

      {/* NOTIFICATIONS TAB */}
      {tab === 'notifications' && (
        <div className="tc-card p-5 space-y-3">
          <h2 className="font-display font-bold text-base">Notification Preferences</h2>
          {(
            [
              ['likes', 'Likes & reactions', 'Get notified when someone likes your posts, Reels, or moods.'],
              ['comments', 'Comments & replies', 'Alerts for new comments and replies on your content.'],
              ['mentions', 'Mentions', 'When someone tags you using @username.'],
              ['messages', 'Direct messages', 'Unread chat alerts from friends and groups.'],
              ['birthdays', 'Birthdays', 'Celebrate friends on their birthday.'],
              ['news', 'Trending & news updates', 'Highlights from verified news, TV & radio accounts.'],
            ] as const
          ).map(([key, title, desc]) => (
            <label
              key={key}
              className="flex items-start justify-between gap-4 p-3.5 rounded-2xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] cursor-pointer"
            >
              <div>
                <div className="text-xs font-bold">{title}</div>
                <div className="text-[11px] text-[var(--tc-muted)]">{desc}</div>
              </div>
              <input
                type="checkbox"
                checked={Boolean(notifPrefs[key])}
                onChange={(e) => setNotifPrefs({ ...notifPrefs, [key]: e.target.checked })}
                className="w-4 h-4 accent-[var(--tc-accent)] mt-0.5"
              />
            </label>
          ))}
          <div className="flex justify-end pt-1">
            <button onClick={handleSaveNotifPrefs} disabled={saving} className="tc-btn-primary px-5 py-2 text-xs font-bold">
              {saving ? 'Saving...' : 'Save Preferences'}
            </button>
          </div>
        </div>
      )}

      {/* PRIVACY TAB */}
      {tab === 'privacy' && (
        <div className="tc-card p-5 space-y-4">
          <h2 className="font-display font-bold text-base">Privacy &amp; Safety Controls</h2>

          <label className="flex items-start justify-between gap-4 p-4 rounded-2xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] cursor-pointer">
            <div>
              <div className="text-sm font-bold">Private account</div>
              <p className="text-xs text-[var(--tc-muted)] mt-0.5">
                Only approved followers can see your full profile activity.
              </p>
            </div>
            <input
              type="checkbox"
              checked={isPrivate}
              onChange={(e) => setIsPrivate(e.target.checked)}
              className="w-5 h-5 accent-[var(--tc-accent)] mt-0.5"
            />
          </label>

          <label className="flex items-start justify-between gap-4 p-4 rounded-2xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] cursor-pointer">
            <div>
              <div className="text-sm font-bold">Allow message requests</div>
              <p className="text-xs text-[var(--tc-muted)] mt-0.5">
                Allow accounts you don&apos;t follow yet to send you a message request.
              </p>
            </div>
            <input
              type="checkbox"
              checked={allowMessageRequests}
              onChange={(e) => setAllowMessageRequests(e.target.checked)}
              className="w-5 h-5 accent-[var(--tc-accent)] mt-0.5"
            />
          </label>

          <label className="flex items-start justify-between gap-4 p-4 rounded-2xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] cursor-pointer">
            <div>
              <div className="text-sm font-bold">Auto-archive expired stories</div>
              <p className="text-xs text-[var(--tc-muted)] mt-0.5">
                Stories expire from public view after 24 hours and stay safely saved in your private Story Archive.
              </p>
            </div>
            <input
              type="checkbox"
              checked={storyArchiveEnabled}
              onChange={(e) => setStoryArchiveEnabled(e.target.checked)}
              className="w-5 h-5 accent-[var(--tc-accent)] mt-0.5"
            />
          </label>

          <div className="p-4 rounded-2xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] space-y-2.5">
            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-bold">Personalized feed recommendations</div>
                <p className="text-xs text-[var(--tc-muted)] mt-0.5">
                  Ranks your For You feed using your likes, comments, saves, follows, and interests. Private messages are never analyzed.
                </p>
              </div>
              <input
                type="checkbox"
                checked={personalizationEnabled}
                onChange={(e) => setPersonalizationEnabled(e.target.checked)}
                className="w-5 h-5 accent-[var(--tc-accent)] mt-0.5"
              />
            </label>
            <button
              type="button"
              onClick={handleResetPersonalization}
              disabled={resettingPersonalization}
              className="text-xs font-bold text-[var(--tc-accent)] hover:underline disabled:opacity-60"
            >
              {resettingPersonalization ? 'Clearing...' : 'Reset recommendation history'}
            </button>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold">Who can mention you (@username)</label>
            <select
              value={allowMentions}
              onChange={(e) => setAllowMentions(e.target.value as any)}
              className="tc-input w-full px-3 py-2 text-xs"
            >
              <option value="everyone">Everyone</option>
              <option value="following">People I follow</option>
              <option value="none">No one</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)]">
            <div className="space-y-1.5">
              <label className="text-xs font-bold">Who can see Active status</label>
              <select
                value={showActiveStatus}
                onChange={(e) => setShowActiveStatus(e.target.value as 'everyone' | 'friends' | 'nobody')}
                className="tc-input w-full px-3 py-2 text-xs"
              >
                <option value="everyone">Everyone (Default)</option>
                <option value="friends">Mutual friends</option>
                <option value="nobody">Nobody</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold">Who can see Seen receipts</label>
              <select
                value={showReadReceipts}
                onChange={(e) => setShowReadReceipts(e.target.value as 'everyone' | 'friends' | 'nobody')}
                className="tc-input w-full px-3 py-2 text-xs"
              >
                <option value="everyone">Everyone (Default)</option>
                <option value="friends">Mutual friends</option>
                <option value="nobody">Nobody</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold">Who can see Typing</label>
              <select
                value={showTypingIndicator}
                onChange={(e) => setShowTypingIndicator(e.target.value as 'everyone' | 'friends' | 'nobody')}
                className="tc-input w-full px-3 py-2 text-xs"
              >
                <option value="everyone">Everyone (Default)</option>
                <option value="friends">Mutual friends</option>
                <option value="nobody">Nobody</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold">Hidden words (comma-separated)</label>
            <textarea
              value={hiddenWordsInput}
              onChange={(e) => setHiddenWordsInput(e.target.value)}
              rows={2}
              placeholder="spam, spoiler, toxic..."
              className="tc-input w-full px-3 py-2 text-xs resize-none"
            />
          </div>

          {/* Blocked & Restricted Accounts */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[var(--tc-border)]">
            <div className="space-y-2">
              <div className="text-xs font-bold">Blocked Accounts ({blockedIds.length})</div>
              <div className="max-h-40 overflow-y-auto space-y-1.5">
                {allUsers.map((u) => {
                  const isBlocked = blockedIds.includes(u.uid);
                  return (
                    <div key={u.uid} className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[var(--tc-surface-muted)] text-xs">
                      <span className="truncate font-semibold">@{u.username}</span>
                      <button
                        type="button"
                        onClick={() => toggleId(blockedIds, setBlockedIds, u.uid)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold ${
                          isBlocked ? 'bg-red-500/20 text-red-400' : 'border border-[var(--tc-border)]'
                        }`}
                      >
                        {isBlocked ? 'Blocked' : 'Block'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold">Restricted Accounts ({restrictedIds.length})</div>
              <div className="max-h-40 overflow-y-auto space-y-1.5">
                {allUsers.map((u) => {
                  const isRestricted = restrictedIds.includes(u.uid);
                  return (
                    <div key={u.uid} className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[var(--tc-surface-muted)] text-xs">
                      <span className="truncate font-semibold">@{u.username}</span>
                      <button
                        type="button"
                        onClick={() => toggleId(restrictedIds, setRestrictedIds, u.uid)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold ${
                          isRestricted ? 'bg-amber-500/20 text-amber-300' : 'border border-[var(--tc-border)]'
                        }`}
                      >
                        {isRestricted ? 'Restricted' : 'Restrict'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              onClick={handlePrivacySave}
              disabled={saving}
              className="tc-btn-primary px-5 py-2 text-xs font-bold flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Privacy'}
            </button>
          </div>
        </div>
      )}

      {/* ADS & PAYMENTS TAB */}
      {tab === 'ads' && (
        <div className="space-y-4">
          <div className="tc-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h2 className="font-display font-bold text-base flex items-center gap-2">
                  <Megaphone className="w-4 h-4 text-[var(--tc-accent)]" /> Promote with teenConn Ads
                </h2>
                <p className="text-xs text-[var(--tc-muted)]">
                  Upload an <strong>image or video ad</strong> to reach people scrolling Reels, Profiles, and Daily Drops. Every account gets <strong>3 FREE ads</strong>, or purchase a paid ad anytime without using your free ads.
                </p>
              </div>
              <span className="px-3 py-1 rounded-full bg-[var(--tc-accent-soft)] text-[var(--tc-accent)] text-xs font-extrabold">
                {freeLeft} / {freeAdsLimit} Free Left
              </span>
            </div>

            <form
              onSubmit={(e) => handleCreateAd(e, freeLeft === 0 || payWithoutFree)}
              className="space-y-3 pt-2 border-t border-[var(--tc-border)]"
            >
              <input
                type="text"
                value={adTitle}
                onChange={(e) => setAdTitle(e.target.value)}
                placeholder="Ad headline..."
                className="tc-input w-full px-3 py-2 text-xs"
                required
              />
              <textarea
                value={adBody}
                onChange={(e) => setAdBody(e.target.value)}
                rows={2}
                placeholder="Describe your product, event, music, or page..."
                className="tc-input w-full px-3 py-2 text-xs resize-none"
                required
              />
              <input
                type="url"
                value={adTargetUrl}
                onChange={(e) => setAdTargetUrl(e.target.value)}
                placeholder="Target link (optional, https://...)"
                className="tc-input w-full px-3 py-2 text-xs"
              />

              {/* Image / Video Ad Upload */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-dashed border-[var(--tc-accent)]/50 bg-[var(--tc-surface-muted)] hover:border-[var(--tc-accent)] text-xs font-bold text-[var(--tc-accent)] cursor-pointer transition">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingAdMedia ? 'Uploading...' : adMediaUrl ? 'Replace Image / Video' : 'Upload Image or Video Ad'}</span>
                    <input
                      type="file"
                      accept="image/*,video/*"
                      className="hidden"
                      disabled={uploadingAdMedia}
                      onChange={(e) => e.target.files?.[0] && handleAdMediaUpload(e.target.files[0])}
                    />
                  </label>
                  <div className="flex items-center gap-3 text-[11px] text-[var(--tc-muted)]">
                    <span className="inline-flex items-center gap-1"><ImageIcon className="w-3.5 h-3.5" /> Photo</span>
                    <span className="inline-flex items-center gap-1"><Film className="w-3.5 h-3.5" /> Video</span>
                  </div>
                </div>

                {adMediaUrl && (
                  <div className="relative rounded-2xl overflow-hidden border border-[var(--tc-border)] bg-black max-h-64 flex items-center justify-center">
                    {adMediaType === 'video' ? (
                      <video src={adMediaUrl} controls muted className="w-full max-h-64 object-contain" />
                    ) : (
                      <img src={adMediaUrl} alt="Ad preview" className="w-full max-h-64 object-contain" />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setAdMediaUrl('');
                        setAdMediaType('none');
                      }}
                      className="absolute top-2 right-2 p-1.5 rounded-full bg-black/75 text-white hover:bg-red-500/80 transition"
                      aria-label="Remove ad media"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {(freeLeft === 0 || payWithoutFree) && (
                <div className="p-4 rounded-2xl bg-[var(--tc-surface-muted)] border border-[var(--tc-accent)]/35 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="text-xs font-bold text-[var(--tc-accent)]">
                      {freeLeft > 0
                        ? 'Purchase Paid Ad — 1,000 FRW per ad (keeps your free ads untouched!)'
                        : 'Payment Plan: 1,000 FRW per ad'}
                    </div>
                    {freeLeft > 0 && (
                      <button
                        type="button"
                        onClick={() => setPayWithoutFree(false)}
                        className="text-[11px] font-bold text-[var(--tc-muted)] hover:text-[var(--tc-ink)]"
                      >
                        Cancel Paid Option
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setPaymentMethod('momo')}
                      onKeyDown={(e) => e.key === 'Enter' && setPaymentMethod('momo')}
                      className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                        paymentMethod === 'momo'
                          ? 'border-[var(--tc-accent)] bg-[var(--tc-accent-soft)]'
                          : 'border-[var(--tc-border)] bg-[var(--tc-surface)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-extrabold flex items-center gap-1.5">
                          <Smartphone className="w-3.5 h-3.5 text-[var(--tc-accent)]" /> MTN Mobile Money
                        </div>
                        <span className="text-[10px] font-extrabold text-[var(--tc-accent)]">1,000 FRW</span>
                      </div>
                      <div className="text-xs font-mono font-bold mt-1.5">0796320983</div>
                      <div className="mt-2 flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-black/30 border border-[var(--tc-border)]">
                        <span className="text-[11px] font-mono text-[var(--tc-accent)] font-bold truncate">
                          *182*1*1*0796320983#
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigator.clipboard?.writeText('*182*1*1*0796320983#');
                            showToast('MTN USSD code copied!', 'success');
                          }}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] text-[10px] font-extrabold shrink-0"
                        >
                          <Copy className="w-2.5 h-2.5" /> Copy
                        </button>
                      </div>
                    </div>

                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setPaymentMethod('airtel')}
                      onKeyDown={(e) => e.key === 'Enter' && setPaymentMethod('airtel')}
                      className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                        paymentMethod === 'airtel'
                          ? 'border-[var(--tc-accent)] bg-[var(--tc-accent-soft)]'
                          : 'border-[var(--tc-border)] bg-[var(--tc-surface)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-extrabold flex items-center gap-1.5">
                          <Smartphone className="w-3.5 h-3.5 text-red-400" /> Airtel Money
                        </div>
                        <span className="text-[10px] font-extrabold text-[var(--tc-accent)]">1,000 FRW</span>
                      </div>
                      <div className="text-xs font-mono font-bold mt-1.5">0724128689</div>
                      <div className="mt-2 flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-black/30 border border-[var(--tc-border)]">
                        <span className="text-[11px] font-mono text-[var(--tc-ink)] font-bold truncate">
                          Send to 0724128689
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigator.clipboard?.writeText('0724128689');
                            showToast('Airtel Money number copied!', 'success');
                          }}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] text-[10px] font-bold shrink-0"
                        >
                          <Copy className="w-2.5 h-2.5" /> Copy
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 text-[11px] text-[var(--tc-muted)]">
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>Credit card payments — coming soon</span>
                  </div>

                  <input
                    type="text"
                    value={paymentRef}
                    onChange={(e) => setPaymentRef(e.target.value)}
                    placeholder={`Enter ${paymentMethod === 'momo' ? 'MoMo' : 'Airtel Money'} transaction reference ID`}
                    className="tc-input w-full px-3 py-2 text-xs"
                    required
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                {freeLeft > 0 && !payWithoutFree ? (
                  <>
                    <button
                      type="button"
                      disabled={submittingAd || uploadingAdMedia}
                      onClick={(e) => handleCreateAd(e, false)}
                      className="tc-btn-primary px-5 py-2.5 text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-60"
                    >
                      <Plus className="w-4 h-4" />
                      {submittingAd ? 'Submitting...' : 'Launch Free Ad'}
                    </button>
                    <button
                      type="button"
                      disabled={submittingAd || uploadingAdMedia}
                      onClick={() => setPayWithoutFree(true)}
                      className="px-4 py-2.5 rounded-xl border border-[var(--tc-accent)]/50 bg-[var(--tc-surface-muted)] hover:bg-[var(--tc-accent-soft)] text-[var(--tc-accent)] text-xs font-extrabold flex items-center gap-1.5 transition"
                    >
                      <CreditCard className="w-4 h-4" />
                      Purchase Paid Ad
                    </button>
                  </>
                ) : (
                  <button
                    type="submit"
                    disabled={submittingAd || uploadingAdMedia}
                    className="tc-btn-primary px-5 py-2.5 text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-60"
                  >
                    <CreditCard className="w-4 h-4" />
                    {submittingAd
                      ? 'Submitting...'
                      : freeLeft > 0
                      ? 'Submit Paid Ad (Keep Free Ad)'
                      : 'Submit Paid Ad for Review'}
                  </button>
                )}
              </div>
            </form>
          </div>

          {ads.length > 0 && (
            <div className="tc-card p-5 space-y-2.5">
              <h3 className="font-display font-bold text-sm">Your Ad Campaigns</h3>
              {ads.map((a) => (
                <div key={a.id} className="p-3 rounded-xl bg-[var(--tc-surface-muted)] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {a.mediaUrl && (
                      <div className="w-12 h-12 rounded-lg overflow-hidden border border-[var(--tc-border)] bg-black shrink-0">
                        {a.mediaType === 'video' || /\.(mp4|webm|mov|m4v|ogg)(\?|$)/i.test(a.mediaUrl) ? (
                          <video src={a.mediaUrl} className="w-full h-full object-cover" muted playsInline />
                        ) : (
                          <img src={a.mediaUrl} alt={a.title} className="w-full h-full object-cover" />
                        )}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">{a.title}</div>
                      <div className="text-[11px] text-[var(--tc-muted)] truncate">
                        {a.paymentMethod === 'free'
                          ? 'Free campaign'
                          : `${a.paymentMethod.toUpperCase()} (${a.paymentNumber}) · Ref: ${a.paymentRef}`}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase shrink-0 ${
                      a.status === 'active'
                        ? 'bg-[var(--tc-accent-soft)] text-[var(--tc-accent)]'
                        : a.status === 'rejected'
                        ? 'bg-red-500/20 text-red-400'
                        : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {a.status.replace('_', ' ')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'install' && (
        <div className="space-y-4">
          <PWAInstallButton variant="card" />
          <div className="tc-card p-5 flex items-center justify-between gap-4 flex-wrap">
            <div>
              <h3 className="font-display font-bold text-sm">Share teenConn with friends</h3>
              <p className="text-xs text-[var(--tc-muted)]">Invite your crew directly via your device share menu or copy the link.</p>
            </div>
            <button onClick={handleShareApp} className="tc-btn-primary px-4 py-2 text-xs font-bold flex items-center gap-1.5">
              <Share2 className="w-4 h-4" /> Share App
            </button>
          </div>
        </div>
      )}

      {tab === 'calendar' && <CalendarPage />}

      {tab === 'studio' && <CreatorStudioPage />}

      {tab === 'help' && (
        <div className="space-y-4">
          <div className="tc-card p-5 space-y-4">
            <div>
              <h2 className="font-display font-bold text-base flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-[var(--tc-accent)]" /> Help Center
              </h2>
              <p className="text-xs text-[var(--tc-muted)] mt-0.5">
                Ask any question below for an instant answer, or browse the most common teenConn questions.
              </p>
            </div>

            <form onSubmit={handleAskHelpQuestion} className="flex items-center gap-2">
              <input
                type="text"
                value={helpQuery}
                onChange={(e) => {
                  setHelpQuery(e.target.value);
                  setHelpAnswer(null);
                }}
                placeholder="Ask a question (e.g. how to install on PC, upload video ad, privacy...)"
                className="tc-input flex-1 px-3.5 py-2.5 text-xs"
              />
              <button
                type="submit"
                disabled={submittingQuestion || helpQuery.trim().length < 4}
                className="tc-btn-primary px-4 py-2.5 text-xs font-extrabold flex items-center gap-1.5 shrink-0 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                {submittingQuestion ? 'Sending...' : 'Ask'}
              </button>
            </form>

            {helpAnswer && (
              <div className="p-3.5 rounded-2xl bg-[var(--tc-accent-soft)] border border-[var(--tc-accent)]/40 text-xs space-y-1">
                <div className="font-extrabold text-[var(--tc-accent)]">Answer</div>
                <p className="text-[var(--tc-ink)] leading-relaxed">{helpAnswer}</p>
              </div>
            )}

            <div className="space-y-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--tc-muted)]">
                Likely Questions
              </div>
              {HELP_FAQS.filter((faq) => {
                const q = helpQuery.trim().toLowerCase();
                if (!q) return true;
                return (
                  faq.q.toLowerCase().includes(q) ||
                  faq.a.toLowerCase().includes(q) ||
                  faq.keywords.some((k) => k.includes(q) || q.includes(k))
                );
              }).map((faq, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div
                    key={faq.q}
                    className="rounded-2xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                      className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left text-xs font-bold hover:text-[var(--tc-accent)] transition"
                    >
                      <span>{faq.q}</span>
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 shrink-0 text-[var(--tc-accent)]" />
                      ) : (
                        <ChevronDown className="w-4 h-4 shrink-0 text-[var(--tc-muted)]" />
                      )}
                    </button>
                    {isOpen && (
                      <div className="px-4 pb-3.5 text-xs text-[var(--tc-muted)] leading-relaxed border-t border-[var(--tc-border)] pt-2.5">
                        {faq.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="p-3.5 rounded-2xl bg-[var(--tc-surface-muted)] flex items-center gap-2 text-xs">
              <Shield className="w-4 h-4 text-[var(--tc-accent)] shrink-0" />
              <span>teenConn operates strictly in signature Lime Dark Mode across every mobile and desktop screen.</span>
            </div>
          </div>

          {helpHistory.length > 0 && (
            <div className="tc-card p-5 space-y-2.5">
              <h3 className="font-display font-bold text-sm">Your Submitted Questions</h3>
              {helpHistory.map((item) => (
                <div key={item.id} className="p-3 rounded-xl bg-[var(--tc-surface-muted)] space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold">{item.question}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase shrink-0 ${
                        item.status === 'answered'
                          ? 'bg-[var(--tc-accent-soft)] text-[var(--tc-accent)]'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>
                  {item.answer && (
                    <p className="text-[11px] text-[var(--tc-muted)] leading-relaxed">{item.answer}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        open={deactivateOpen}
        title="Temporarily deactivate your account?"
        description="Your profile will be hidden until you log back in. Your posts, stories, and messages will be preserved."
        confirmLabel="Deactivate Account"
        onConfirm={handleDeactivate}
        onCancel={() => setDeactivateOpen(false)}
      />

      {deleteOpen && (
        <div
          className="fixed inset-0 z-[95] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setDeleteOpen(false)}
        >
          <form
            onSubmit={handlePermanentDelete}
            onClick={(e) => e.stopPropagation()}
            className="tc-card w-full max-w-sm p-5 space-y-3 border border-red-500/40 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-red-400">Permanent Account Deletion</h3>
              <button type="button" onClick={() => setDeleteOpen(false)} className="p-1 rounded-lg hover:bg-[var(--tc-surface-muted)]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--tc-muted)]">
              This permanently erases your account, posts, Daily Drops, moods, Face-Offs, and follow graph. This cannot be undone.
            </p>
            <input
              type="password"
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              placeholder="Enter your password to confirm"
              className="tc-input w-full px-3 py-2 text-xs"
              required
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteOpen(false)} className="tc-btn-ghost px-4 py-2 text-xs font-bold">
                Cancel
              </button>
              <button
                type="submit"
                disabled={deleting}
                className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-500 disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Delete Forever'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
