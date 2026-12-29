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

import { TCLoader } from './components/TCLoader';
import { OnboardingQuizModal } from './components/OnboardingQuizModal';
import { BirthdayModal } from './components/BirthdayModal';

function MainRouter() {
  const {
    authReady,
    user,
    activeSection,
    setActiveSection,
    settings,
    birthdayModalOpen,
    setBirthdayModalOpen,
    voxPending,
  } = useApp();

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
