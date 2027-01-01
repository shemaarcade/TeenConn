/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { AppProvider, useApp } from './contexts/AppContext';
import { RealtimeProvider } from './contexts/RealtimeContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { WelcomeScreen } from './components/WelcomeScreen';
import { AppShell } from './components/AppShell';
import { ReportModal } from './components/ReportModal';

import { HomePage } from './pages/HomePage';
import { FriendsPage } from './pages/FriendsPage';
import { TrendingPage } from './pages/TrendingPage';
import { FaceOffPage } from './pages/FaceOffPage';
import { ReelsPage } from './pages/ReelsPage';
import { MoodsPage } from './pages/MoodsPage';
import { LivePage } from './pages/LivePage';
import { MessagesPage } from './pages/MessagesPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { CommunitiesPage } from './pages/CommunitiesPage';
import { MemoriesPage } from './pages/MemoriesPage';
import { CreatorStudioPage } from './pages/CreatorStudioPage';
import { CalendarPage } from './pages/CalendarPage';
import { AskVoxPage } from './pages/AskVoxPage';
import { CreatePage } from './pages/CreatePage';
import { ProfilePage } from './pages/ProfilePage';
import { SettingsPage } from './pages/SettingsPage';
import { AdminPage } from './pages/AdminPage';
import { GamesPage } from './pages/GamesPage';

import { useState } from 'react';
import { Lock, Eye, EyeOff } from 'lucide-react';
import { TCLoader } from './components/TCLoader';
import { OnboardingQuizModal } from './components/OnboardingQuizModal';
import { BirthdayModal } from './components/BirthdayModal';
import { ShareAppModal } from './components/ShareAppModal';
import { Avatar } from './components/Avatar';

function MainRouter() {
  const {
    authReady,
    user,
    isLocked,
    unlockApp,
    signOut,
    shareAppModalOpen,
    setShareAppModalOpen,
    activeSection,
    setActiveSection,
    settings,
    birthdayModalOpen,
    setBirthdayModalOpen,
    voxPending,
  } = useApp();
  const [unlockPassword, setUnlockPassword] = useState('');
  const [unlockErr, setUnlockErr] = useState('');
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [showUnlockPass, setShowUnlockPass] = useState(false);

  if (!authReady) {
    return (
      <TCLoader
        fullScreen
        size="lg"
        logoUrl={settings.logoUrl}
        label={`Starting ${settings.appName || 'teenConn'}`}
      />
    );
  }

  if (!user) {
    return <WelcomeScreen />;
  }

  if (isLocked) {
    const handleUnlock = async (e: React.FormEvent) => {
      e.preventDefault();
      setUnlockErr('');
      if (!unlockPassword) {
        setUnlockErr('Enter your password to unlock.');
        return;
      }
      setUnlockBusy(true);
      try {
        await unlockApp(unlockPassword);
        setUnlockPassword('');
      } catch (err: any) {
        setUnlockErr(err?.message || 'Incorrect password.');
      } finally {
        setUnlockBusy(false);
      }
    };
    return (
      <div className="min-h-screen bg-[#080a08] text-white flex items-center justify-center p-4">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-sm rounded-3xl bg-[#10130f] border border-[var(--tc-accent)]/45 p-6 space-y-4 shadow-2xl text-center"
        >
          <div className="w-12 h-12 rounded-2xl bg-[var(--tc-accent-soft)] text-[var(--tc-accent)] flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div className="flex flex-col items-center gap-2">
            <Avatar name={user.displayName} photoUrl={user.photoUrl} size={56} ring />
            <div>
              <div className="font-display font-extrabold text-base">{user.displayName}</div>
              <div className="text-xs text-zinc-400">@{user.username} · App locked</div>
            </div>
          </div>
          <p className="text-xs text-zinc-400">
            Enter your password to resume your session. Your account and active session stay safe.
          </p>
          {unlockErr && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {unlockErr}
            </div>
          )}
          <div className="relative text-left">
            <input
              autoFocus
              type={showUnlockPass ? 'text' : 'password'}
              value={unlockPassword}
              onChange={(e) => setUnlockPassword(e.target.value)}
              placeholder="Password"
              className="w-full rounded-xl bg-white/5 border border-white/15 px-4 py-2.5 pr-10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[var(--tc-accent)]"
            />
            <button
              type="button"
              onClick={() => setShowUnlockPass((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
              aria-label="Toggle password visibility"
            >
              {showUnlockPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <button
            type="submit"
            disabled={unlockBusy}
            className="w-full rounded-full py-2.5 text-sm font-extrabold bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] hover:brightness-95 disabled:opacity-60"
          >
            {unlockBusy ? 'Unlocking...' : 'Unlock App'}
          </button>
          <button
            type="button"
            onClick={() => void signOut('require-password')}
            className="w-full text-xs text-zinc-400 hover:text-white underline"
          >
            Sign out instead
          </button>
        </form>
      </div>
    );
  }

  const renderPage = () => {
    switch (activeSection) {
      case 'friends':
        return <FriendsPage />;
      case 'trending':
        return <TrendingPage />;
      case 'faceoff':
        return <FaceOffPage />;
      case 'reels':
        return <ReelsPage />;
      case 'moods':
        return <MoodsPage />;
      case 'live':
        return <LivePage />;
      case 'messages':
        return <MessagesPage />;
      case 'notifications':
        return <NotificationsPage />;
      case 'communities':
        return <CommunitiesPage />;
      case 'memories':
        return <MemoriesPage />;
      case 'studio':
        return <CreatorStudioPage />;
      case 'calendar':
        return <CalendarPage />;
      case 'askvox':
        return <AskVoxPage />;
      case 'create':
        return <CreatePage />;
      case 'profile':
        return <ProfilePage />;
      case 'games':
        return <GamesPage />;
      case 'settings':
        return <SettingsPage />;
      case 'admin':
        return <AdminPage />;
      case 'home':
      default:
        return <HomePage />;
    }
  };

  return (
    <AppShell>
      {renderPage()}
      <ReportModal />
      <OnboardingQuizModal
        open={!user.onboardingDone}
        onDone={() => {}}
      />
      <BirthdayModal
        open={birthdayModalOpen}
        onClose={() => setBirthdayModalOpen(false)}
      />
      <ShareAppModal
        open={shareAppModalOpen}
        onClose={() => setShareAppModalOpen(false)}
      />
      {voxPending && activeSection !== 'askvox' && (
        <button
          type="button"
          onClick={() => setActiveSection('askvox')}
          className="fixed bottom-20 left-4 md:bottom-6 md:left-64 z-[85] inline-flex items-center gap-2 rounded-full bg-[var(--tc-surface)] border border-[var(--tc-accent)]/60 px-3.5 py-2 text-[11px] font-bold text-[var(--tc-accent)] shadow-2xl"
        >
          <span className="w-2 h-2 rounded-full bg-[var(--tc-accent)] animate-pulse" />
          Ask Vox is searching... View
        </button>
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <RealtimeProvider>
          <MainRouter />
        </RealtimeProvider>
      </AppProvider>
    </ErrorBoundary>
  );
}
