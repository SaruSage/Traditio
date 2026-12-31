import { useEffect, useRef, useState } from 'react';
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
import { loadManagedUsers, syncSessionToRegistry, updateManagedUser } from './utils/adminStore';
import {
  startTraditioFirestoreSync,
  TRADITIO_CLOUD_SYNC_EVENT,
} from './services/traditioFirestore';
import { setSystemThemeColor, TRADITIO_BLUE } from './utils/systemThemeColor';

type Screen = 'welcome' | 'create-account' | 'login' | 'guest-home' | 'user-home';

const GUEST_QUICK_APPS: AppId[] = ['perfil', 'documentacao', 'mapas'];
const GUEST_AVAILABLE_APPS: AppId[] = [
  'perfil',
  'mapas',
  'documentacao',
];
const USER_QUICK_APPS: AppId[] = ['perfil', 'banco', 'mapas', 'nutium'];

export function App() {
  const [session, setSession] = useState<TraditioSession | null>(() => loadSession());
  const [screen, setScreen] = useState<Screen>(() => {
    const existing = loadSession();
    if (existing && isSessionUnlocked(existing)) {
      return 'user-home';
    }
    return 'welcome';
  });

  const screenRef = useRef<Screen>(screen);
  const guestBackHandlerRef = useRef<(() => boolean) | null>(null);
  const isPoppingHistoryRef = useRef(false);

  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);

  // Bridge browser Back button / mobile swipe-back gesture to step back one screen inside Traditio
  useEffect(() => {
    try {
      window.history.replaceState({ traditioScreen: screenRef.current }, '');
    } catch {
      // Ignore history API errors
    }

    const handlePopState = () => {
      if (guestBackHandlerRef.current && guestBackHandlerRef.current()) {
        return;
      }

      isPoppingHistoryRef.current = true;
      const cur = screenRef.current;
      if (cur === 'create-account') {
        setScreen('login');
      } else if (cur === 'login' || cur === 'guest-home') {
        setScreen('welcome');
      } else if (cur === 'user-home') {
        // Stay safely inside user-home instead of exiting the site abruptly
        try {
          window.history.pushState({ traditioScreen: 'user-home' }, '');
        } catch {}
      }
      window.setTimeout(() => {
        isPoppingHistoryRef.current = false;
      }, 60);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (isPoppingHistoryRef.current) return;
    if (screen !== 'welcome') {
      try {
        window.history.pushState({ traditioScreen: screen }, '');
      } catch {
        // Ignore history API errors
      }
    }
  }, [screen]);

  useEffect(() => {
    if (screen === 'welcome' || screen === 'create-account' || screen === 'login') {
      setSystemThemeColor(TRADITIO_BLUE);
    }
  }, [screen]);

  useEffect(() => {
    const handleSync = () => {
      const latest = loadSession();
      setSession(latest);
      // If the active user was permanently deleted by the ADM, kick them back to welcome immediately
      if (!latest && screenRef.current === 'user-home') {
        setScreen('welcome');
      }
    };
    window.addEventListener(TRADITIO_CLOUD_SYNC_EVENT, handleSync);
    const stopSync = startTraditioFirestoreSync(handleSync);
    return () => {
      window.removeEventListener(TRADITIO_CLOUD_SYNC_EVENT, handleSync);
      stopSync();
    };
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
    if (updated?.userId) {
      updateManagedUser(updated.userId, updates);
    } else if (updated) {
      syncSessionToRegistry(updated);
    }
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
          onBackToWelcome={() => setScreen('login')}
          registerBackHandler={(fn) => {
            guestBackHandlerRef.current = fn;
          }}
        />
      )}
      {screen === 'user-home' && (() => {
        const isAdm = isAdminSession(session);
        const hasFullDocs = Boolean(session?.registrationNumber?.trim());
        const canAccessResPublica =
          hasFullDocs || Boolean(session?.politicalPermission) || isAdm;
        const allowedApps = ALL_APP_IDS.filter((id) => {
          if (id === 'respublica' && !canAccessResPublica) return false;
          if ((id === 'consultatio' || id === 'tradutor') && !isAdm) return false;
          return true;
        });
        const allowedSet = new Set(allowedApps);
        const rawQuick =
          session?.quickApps && session.quickApps.length === 4
            ? session.quickApps
            : USER_QUICK_APPS;
        const usedQuick = new Set<AppId>();
        const safeQuick = rawQuick.map((id) => {
          if (allowedSet.has(id) && !usedQuick.has(id)) {
            usedQuick.add(id);
            return id;
          }
          const fallback =
            allowedApps.find((cand) => !usedQuick.has(cand) && !rawQuick.includes(cand)) ??
            allowedApps.find((cand) => !usedQuick.has(cand)) ??
            'documentacao';
          usedQuick.add(fallback);
          return fallback;
        });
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
          registerBackHandler={(fn) => {
            guestBackHandlerRef.current = fn;
          }}
        />
        );
      })()}
    </div>
  );
}

export default App;
