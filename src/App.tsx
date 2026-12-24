import { useState } from 'react';
import { WelcomeScreen } from './pages/WelcomeScreen';
import { CreateAccountScreen } from './pages/CreateAccountScreen';
import { GuestHomeScreen } from './pages/GuestHomeScreen';
import { ALL_APP_IDS, type AppId } from './components/TraditioApps';
import {
  loadSession,
  updateSessionQuickApps,
  type TraditioSession,
} from './utils/sessionStorage';

type Screen = 'welcome' | 'create-account' | 'guest-home' | 'user-home';

const GUEST_QUICK_APPS: AppId[] = ['perfil', 'consultatio', 'mapas', 'tradutor'];
const GUEST_AVAILABLE_APPS: AppId[] = [
  'perfil',
  'consultatio',
  'mapas',
  'tradutor',
  'jogos',
  'documentacao',
];
const USER_QUICK_APPS: AppId[] = ['perfil', 'banco', 'mapas', 'nutium'];

export function App() {
  const [session, setSession] = useState<TraditioSession | null>(() => loadSession());
  const [screen, setScreen] = useState<Screen>(() =>
    loadSession() ? 'user-home' : 'welcome',
  );

  function handleAccountCreated(newSession: TraditioSession) {
    setSession(newSession);
    setScreen('user-home');
  }

  function handleQuickAppsSaved(apps: AppId[]) {
    updateSessionQuickApps(apps);
    setSession((prev) => (prev ? { ...prev, quickApps: apps } : prev));
  }

  return (
    <div className="app-shell">
      {screen === 'welcome' && (
        <WelcomeScreen
          onEnterLogin={() => setScreen('create-account')}
          onEnterWithoutLogin={() => setScreen('guest-home')}
        />
      )}
      {screen === 'create-account' && (
        <CreateAccountScreen
          onBackToWelcome={() => setScreen('welcome')}
          onContinueWithoutLogin={() => setScreen('guest-home')}
          onAccountCreated={handleAccountCreated}
        />
      )}
      {screen === 'guest-home' && (
        <GuestHomeScreen
          key="guest"
          initialQuickApps={GUEST_QUICK_APPS}
          availableApps={GUEST_AVAILABLE_APPS}
          onBackToWelcome={() => setScreen('welcome')}
        />
      )}
      {screen === 'user-home' && (
        <GuestHomeScreen
          key="user"
          initialQuickApps={
            session?.quickApps && session.quickApps.length === 4
              ? session.quickApps
              : USER_QUICK_APPS
          }
          availableApps={ALL_APP_IDS}
          userName={session?.fullName}
          onQuickAppsSaved={handleQuickAppsSaved}
          onBackToWelcome={() => setScreen('welcome')}
        />
      )}
    </div>
  );
}

export default App;
