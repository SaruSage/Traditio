import { useEffect, useState } from 'react';
import { WelcomeScreen } from './pages/WelcomeScreen';
import { CreateAccountScreen } from './pages/CreateAccountScreen';
import { LoginScreen } from './pages/LoginScreen';
import { GuestHomeScreen } from './pages/GuestHomeScreen';
import { ALL_APP_IDS, type AppId } from './components/TraditioApps';
import {
  clearSession,
  isAdminSession,
  isSessionUnlocked,
  loadSession,
  lockSession,
  updateSessionProfile,
  updateSessionQuickApps,
  type ProfileUpdates,
  type TraditioSession,
} from './utils/sessionStorage';
import { loadManagedUsers, syncSessionToRegistry } from './utils/adminStore';
import { startTraditioFirestoreSync } from './services/traditioFirestore';
import { setSystemThemeColor, TRADITIO_BLUE } from './utils/systemThemeColor';

type Screen = 'welcome' | 'create-account' | 'login' | 'guest-home' | 'user-home';

const GUEST_QUICK_APPS: AppId[] = ['perfil', 'consultatio', 'mapas', 'tradutor'];
const GUEST_AVAILABLE_APPS: AppId[] = [
  'perfil',
  'consultatio',
  'mapas',
  'tradutor',
  'documentacao',
];
const USER_QUICK_APPS: AppId[] = ['perfil', 'banco', 'mapas', 'nutium'];

export function App() {
  const [session, setSession] = useState<TraditioSession | null>(() => {
    const loaded = loadSession();
    if (loaded) {
      syncSessionToRegistry(loaded);
    }
    return loaded;
  });
  const [screen, setScreen] = useState<Screen>(() => {
    const existing = loadSession();
    if (existing && isSessionUnlocked(existing)) {
      return 'user-home';
    }
    return 'welcome';
  });

  useEffect(() => {
    if (screen === 'welcome' || screen === 'create-account' || screen === 'login') {
      setSystemThemeColor(TRADITIO_BLUE);
    }
  }, [screen]);

  useEffect(() => {
    return startTraditioFirestoreSync(() => {
      setSession(loadSession());
    });
  }, []);

  function handleAccountCreated(newSession: TraditioSession) {
    setSession(newSession);
    setScreen('user-home');
  }

  function handleLoginSuccess(unlockedSession: TraditioSession) {
    setSession(unlockedSession);
    setScreen('user-home');
  }

  function handleExitFromUserHome() {
    clearSession();
    setSession(null);
    setScreen('welcome');
  }

  function handleCloseAppKeepLoggedIn() {
    const locked = lockSession();
    setSession(locked);
    window.close();
    setScreen('welcome');
  }

  function handleQuickAppsSaved(apps: AppId[]) {
    updateSessionQuickApps(apps);
    setSession((prev) => (prev ? { ...prev, quickApps: apps } : prev));
  }

  function handleProfileUpdated(updates: ProfileUpdates) {
    const updated = updateSessionProfile(updates);
    syncSessionToRegistry(updated);
    setSession(updated);
  }

  function handleSessionSynced() {
    setSession(loadSession());
  }

  return (
    <div className="app-shell">
      {screen === 'welcome' && (
        <WelcomeScreen
          isReturningUser={Boolean(session)}
          onEnterLogin={() => {
            if (session && isSessionUnlocked(session)) {
              setScreen('user-home');
            } else {
              const hasAnyAccount = Boolean(session) || loadManagedUsers().length > 0;
              setScreen(hasAnyAccount ? 'login' : 'create-account');
            }
          }}
          onEnterWithoutLogin={() => setScreen('guest-home')}
        />
      )}
      {screen === 'create-account' && (
        <CreateAccountScreen
          onBackToWelcome={() => setScreen('welcome')}
          onContinueWithoutLogin={() => setScreen('guest-home')}
          onGoToLogin={() => setScreen('login')}
          onAccountCreated={handleAccountCreated}
        />
      )}
      {screen === 'login' && (
        <LoginScreen
          registeredSession={session}
          onBackToWelcome={() => setScreen('welcome')}
          onContinueWithoutLogin={() => setScreen('guest-home')}
          onGoToCreateAccount={() => setScreen('create-account')}
          onLoginSuccess={handleLoginSuccess}
        />
      )}
      {screen === 'guest-home' && (
        <GuestHomeScreen
          key="guest"
          initialQuickApps={GUEST_QUICK_APPS}
          availableApps={GUEST_AVAILABLE_APPS}
          userProfile={undefined}
          onBackToWelcome={() => setScreen('welcome')}
        />
      )}
      {screen === 'user-home' && (() => {
        const isAdm = isAdminSession(session);
        const hasFullDocs = Boolean(session?.registrationNumber?.trim());
        const canAccessResPublica = hasFullDocs || isAdm;
        const allowedApps = canAccessResPublica
          ? ALL_APP_IDS
          : ALL_APP_IDS.filter((id) => id !== 'respublica');
        const rawQuick =
          session?.quickApps && session.quickApps.length === 4
            ? session.quickApps
            : USER_QUICK_APPS;
        const safeQuick = canAccessResPublica
          ? rawQuick
          : rawQuick.map((id) => (id === 'respublica' ? 'documentacao' : id));
        return (
        <GuestHomeScreen
          key="user"
          initialQuickApps={safeQuick}
          availableApps={allowedApps}
          userName={session?.fullName}
          userProfile={
            session
              ? {
                  fullName: session.fullName,
                  birthDate: session.birthDate,
                  firstTraditionYear: session.firstTraditionYear,
                  photoUrl: session.photoUrl,
                  phoneNumber: session.phoneNumber,
                  registrationNumber: session.registrationNumber,
                  citizenshipYear: session.citizenshipYear,
                  politicalPermission: session.politicalPermission,
                  role: session.role,
                }
              : undefined
          }
          isAdmin={isAdm}
          restrictedApps={session?.restrictedApps}
          bankFrozen={session?.bankFrozen}
          bankBalance={session?.bankBalance}
          nutiumSuspended={session?.nutiumSuspended}
          nutiumChatSuspended={session?.nutiumChatSuspended}
          nutiumPostingSuspended={session?.nutiumPostingSuspended}
          onSessionSynced={handleSessionSynced}
          onProfileUpdated={handleProfileUpdated}
          onQuickAppsSaved={handleQuickAppsSaved}
          onBackToWelcome={handleExitFromUserHome}
          onExitKeepLoggedIn={handleCloseAppKeepLoggedIn}
        />
        );
      })()}
    </div>
  );
}

export default App;
