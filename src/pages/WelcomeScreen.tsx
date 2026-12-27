import { useEffect, useState } from 'react';
import { TraditioEmblem } from '../components/TraditioEmblem';
import { LanguageSelector } from '../components/LanguageSelector';
import type { LanguageCode } from '../components/FlagIcons';

const WELCOME_LINES = [
  'SEJA BEM-VINDO(A)!',
  'SEJA BEM-VINDO(A)!',
  'WELCOME!',
  '¡BIENVENIDO(A)!',
  'BIENVENUE!',
];

const UI_COPY: Record<
  LanguageCode,
  {
    login: string;
    guest: string;
    loginFeedback: string;
    guestFeedback: string;
  }
> = {
  pt: {
    login: 'ENTRAR',
    guest: 'ENTRAR SEM LOGIN',
    loginFeedback: 'TELA DE LOGIN EM BREVE',
    guestFeedback: 'ACESSO VISITANTE EM BREVE',
  },
  en: {
    login: 'SIGN IN',
    guest: 'ENTER WITHOUT LOGIN',
    loginFeedback: 'LOGIN SCREEN COMING SOON',
    guestFeedback: 'GUEST ACCESS COMING SOON',
  },
  es: {
    login: 'ENTRAR',
    guest: 'ENTRAR SIN LOGIN',
    loginFeedback: 'PANTALLA DE LOGIN PRÓXIMAMENTE',
    guestFeedback: 'ACCESO INVITADO PRÓXIMAMENTE',
  },
  fr: {
    login: 'SE CONNECTER',
    guest: 'ENTRER SANS CONNEXION',
    loginFeedback: 'ÉCRAN DE CONNEXION BIENTÔT',
    guestFeedback: 'ACCÈS INVITÉ BIENTÔT',
  },
};

interface WelcomeScreenProps {
  onEnterLogin: () => void;
  onEnterWithoutLogin: () => void;
  isReturningUser?: boolean;
}

export function WelcomeScreen({
  onEnterLogin,
  onEnterWithoutLogin,
  isReturningUser = false,
}: WelcomeScreenProps) {
  const [language, setLanguage] = useState<LanguageCode>('pt');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 2200);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const copy = UI_COPY[language];

  return (
    <main className="welcome-screen">
      {toastMessage && (
        <div className="welcome-toast" role="status" aria-live="polite">
          {toastMessage}
        </div>
      )}

      <h1 className="welcome-title">TRADITIO</h1>

      <TraditioEmblem />

      <section className="welcome-greetings" aria-label="Saudações de boas-vindas">
        {WELCOME_LINES.map((line, index) => (
          <p key={index} className="welcome-greeting-line">
            {line}
          </p>
        ))}
      </section>

      <div className="welcome-actions-group">
        <button
          type="button"
          className="welcome-btn welcome-btn--primary"
          onClick={onEnterLogin}
        >
          {copy.login}
        </button>

        {!isReturningUser && (
          <button
            type="button"
            className="welcome-btn"
            onClick={onEnterWithoutLogin}
          >
            {copy.guest}
          </button>
        )}

        <LanguageSelector value={language} onChange={setLanguage} />
      </div>
    </main>
  );
}
