import { useState, type FormEvent } from 'react';
import { NavUserIcon } from '../components/GuestNavIcons';
import { CustomSelect } from '../components/CustomSelect';
import {
  BIRTH_YEAR_OPTIONS,
  DAY_OPTIONS,
  MONTH_OPTIONS,
} from '../utils/formHelpers';
import {
  AUTH_DURATION_MS,
  isMasterAdminCredentials,
  loadSession,
  saveSession,
  unlockSession,
  type TraditioSession,
} from '../utils/sessionStorage';
import { loadManagedUsers, logActivity, syncSessionToRegistry } from '../utils/adminStore';
import { fetchCitizensFromFirestore } from '../services/traditioFirestore';

interface LoginScreenProps {
  registeredSession?: TraditioSession | null;
  onBackToWelcome: () => void;
  onContinueWithoutLogin: () => void;
  onGoToCreateAccount?: () => void;
  onLoginSuccess: (unlockedSession: TraditioSession) => void;
}

type AuthMethod = 'pin' | 'birthdate';

function normalizeText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function LoginScreen({
  registeredSession,
  onBackToWelcome,
  onContinueWithoutLogin,
  onGoToCreateAccount,
  onLoginSuccess,
}: LoginScreenProps) {
  const [firstName, setFirstName] = useState('');
  const [authMethod, setAuthMethod] = useState<AuthMethod>(
    registeredSession ? (registeredSession.pin ? 'pin' : 'birthdate') : 'pin',
  );
  const [pin, setPin] = useState('');
  const [birthDay, setBirthDay] = useState('');
  const [birthMonth, setBirthMonth] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (isSubmitting) return;

    const enteredName = normalizeText(firstName);
    if (!enteredName) {
      setErrorMsg('Informe seu primeiro nome.');
      return;
    }

    setIsSubmitting(true);
    try {
      // Pull the latest authoritative citizen records directly from Cloud Firestore before logging in
      await fetchCitizensFromFirestore();
    } finally {
      setIsSubmitting(false);
    }

    // Master ADM Nacional login (Samuel + 0731) works from any state
    if (authMethod === 'pin' && isMasterAdminCredentials(firstName, pin)) {
      const managedUsers = loadManagedUsers();
      const cloudSamuel =
        managedUsers.find(
          (u) =>
            normalizeText(u.fullName).split(/\s+/)[0] === 'samuel' &&
            Boolean(u.registrationNumber || u.photoUrl || (u.bankBalance ?? 0) > 0),
        ) ??
        managedUsers.find((u) => normalizeText(u.fullName).split(/\s+/)[0] === 'samuel');

      const existing = loadSession() ?? registeredSession ?? null;
      const now = Date.now();
      const adminSession: TraditioSession = cloudSamuel
        ? {
            userId: cloudSamuel.id,
            fullName: cloudSamuel.fullName,
            birthDate: cloudSamuel.birthDate,
            firstTraditionYear: cloudSamuel.firstTraditionYear,
            pin: '0731',
            photoUrl: cloudSamuel.photoUrl,
            phoneNumber: cloudSamuel.phoneNumber,
            registrationNumber: cloudSamuel.registrationNumber,
            citizenshipYear: cloudSamuel.citizenshipYear,
            politicalPermission: cloudSamuel.politicalPermission,
            role:
              cloudSamuel.role && cloudSamuel.role !== 'ADM Nacional'
                ? cloudSamuel.role
                : 'Primeiro Ministro',
            isAdmin: true,
            restrictedApps: cloudSamuel.restrictedApps,
            bankFrozen: cloudSamuel.bankFrozen,
            bankBalance: cloudSamuel.bankBalance,
            nutiumSuspended: cloudSamuel.nutiumSuspended,
            nutiumChatSuspended: cloudSamuel.nutiumChatSuspended,
            nutiumPostingSuspended: cloudSamuel.nutiumPostingSuspended,
            authExpiresAt: now + AUTH_DURATION_MS,
            createdAt: cloudSamuel.createdAt,
          }
        : existing && normalizeText(existing.fullName).split(/\s+/)[0] === 'samuel'
          ? {
              ...existing,
              pin: '0731',
              isAdmin: true,
              authExpiresAt: now + AUTH_DURATION_MS,
            }
          : {
              userId: 'adm-samuel',
              fullName: 'Samuel',
              birthDate: existing?.birthDate || '2003-08-19',
              firstTraditionYear: existing?.firstTraditionYear || String(new Date().getFullYear()),
              pin: '0731',
              photoUrl: existing?.photoUrl,
              phoneNumber: existing?.phoneNumber,
              registrationNumber: existing?.registrationNumber,
              citizenshipYear: existing?.citizenshipYear,
              politicalPermission: true,
              role:
                existing?.role && existing.role !== 'ADM Nacional'
                  ? existing.role
                  : 'Primeiro Ministro',
              isAdmin: true,
              authExpiresAt: now + AUTH_DURATION_MS,
              createdAt: now,
            };
      saveSession(adminSession);
      // Only push to Firestore if Samuel did not exist in the cloud yet (never overwrite existing cloud data on login!)
      if (!cloudSamuel) {
        syncSessionToRegistry(adminSession);
      }
      logActivity(adminSession.fullName, 'auth', 'Entrou como ADM Nacional.');
      setErrorMsg(null);
      onLoginSuccess(adminSession);
      return;
    }

    // Check against all managed users (freshly fetched from Firestore) + latest persisted session
    const latestSession = loadSession() ?? registeredSession ?? null;
    const managedUsers = loadManagedUsers();
    const nameMatches = managedUsers.filter((u) => {
      const full = normalizeText(u.fullName);
      const first = full.split(/\s+/)[0] ?? '';
      return enteredName === first || enteredName === full;
    });

    const enteredBirthDate =
      birthDay && birthMonth && birthYear ? `${birthYear}-${birthMonth}-${birthDay}` : '';

    // Prefer exact credential match (PIN or birthDate) if multiple citizens share a first name
    const matchedManaged =
      (authMethod === 'pin' && pin.length === 4
        ? nameMatches.find((u) => u.pin === pin)
        : authMethod === 'birthdate' && enteredBirthDate
          ? nameMatches.find((u) => u.birthDate === enteredBirthDate)
          : undefined) ??
      nameMatches.find((u) => Boolean(u.registrationNumber || (u.bankBalance ?? 0) > 0)) ??
      nameMatches[0];

    const targetFull = matchedManaged ? matchedManaged.fullName : (latestSession?.fullName ?? '');
    const targetPin = matchedManaged ? matchedManaged.pin : latestSession?.pin;
    const targetBirthDate = matchedManaged ? matchedManaged.birthDate : latestSession?.birthDate;

    const storedFull = normalizeText(targetFull);
    const storedFirst = storedFull.split(/\s+/)[0] ?? '';

    if (!storedFull || (enteredName !== storedFirst && enteredName !== storedFull)) {
      setErrorMsg('Primeiro nome não encontrado na base de dados.');
      return;
    }

    if (authMethod === 'pin') {
      if (pin.length !== 4) {
        setErrorMsg('Informe sua senha de 4 dígitos.');
        return;
      }
      if (!targetPin) {
        setErrorMsg(
          'Senha não cadastrada neste dispositivo. Use sua data de aniversário para entrar.',
        );
        return;
      }
      if (pin !== targetPin) {
        setErrorMsg('Senha incorreta. Tente novamente ou use sua data de aniversário.');
        return;
      }
    } else {
      if (!birthDay || !birthMonth || !birthYear) {
        setErrorMsg('Selecione sua data de aniversário completa.');
        return;
      }
      if (enteredBirthDate !== targetBirthDate) {
        setErrorMsg('Data de aniversário incorreta.');
        return;
      }
    }

    setErrorMsg(null);
    // ALWAYS hydrate session directly from the authoritative cloud citizen record (never stale local session)
    if (matchedManaged) {
      const hydrated: TraditioSession = {
        userId: matchedManaged.id,
        fullName: matchedManaged.fullName,
        birthDate: matchedManaged.birthDate,
        firstTraditionYear: matchedManaged.firstTraditionYear,
        pin: matchedManaged.pin,
        photoUrl: matchedManaged.photoUrl,
        phoneNumber: matchedManaged.phoneNumber,
        registrationNumber: matchedManaged.registrationNumber,
        citizenshipYear: matchedManaged.citizenshipYear,
        politicalPermission: matchedManaged.politicalPermission,
        role: matchedManaged.role,
        isAdmin: matchedManaged.isAdmin,
        restrictedApps: matchedManaged.restrictedApps,
        bankFrozen: matchedManaged.bankFrozen,
        bankBalance: matchedManaged.bankBalance,
        nutiumSuspended: matchedManaged.nutiumSuspended,
        nutiumChatSuspended: matchedManaged.nutiumChatSuspended,
        nutiumPostingSuspended: matchedManaged.nutiumPostingSuspended,
        quickApps:
          latestSession?.userId === matchedManaged.id ? latestSession.quickApps : undefined,
        authExpiresAt: Date.now() + AUTH_DURATION_MS,
        createdAt: matchedManaged.createdAt,
      };
      saveSession(hydrated);
      logActivity(hydrated.fullName, 'auth', 'Realizou login na plataforma.');
      onLoginSuccess(hydrated);
      return;
    }

    const unlocked = unlockSession();
    if (unlocked) {
      logActivity(unlocked.fullName, 'auth', 'Realizou login na plataforma.');
      onLoginSuccess(unlocked);
    }
  }

  return (
    <main className="signup-screen">
      {/* Top Header */}
      <header className="guest-header signup-header">
        <button
          type="button"
          className="guest-brand"
          onClick={onBackToWelcome}
          aria-label="Voltar para a tela inicial"
        >
          TRADITIO
        </button>

        <div className="guest-sun-btn" aria-hidden="true">
          <svg
            className="guest-sun-svg"
            viewBox="0 0 80 68"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <g>
              <circle cx="40" cy="34" r="9.2" fill="#FFDF00" />
              <polygon points="40,10 44,17 40,24 36,17" fill="#FFDF00" />
              <polygon points="64,34 57,38 50,34 57,30" fill="#FFDF00" />
              <polygon points="40,58 44,51 40,44 36,51" fill="#FFDF00" />
              <polygon points="16,34 23,38 30,34 23,30" fill="#FFDF00" />
              <polygon
                points="40,16 42,20 40,24 38,20"
                fill="#FFDF00"
                transform="rotate(45 40 34)"
              />
              <polygon
                points="40,16 42,20 40,24 38,20"
                fill="#FFDF00"
                transform="rotate(135 40 34)"
              />
              <polygon
                points="40,16 42,20 40,24 38,20"
                fill="#FFDF00"
                transform="rotate(225 40 34)"
              />
              <polygon
                points="40,16 42,20 40,24 38,20"
                fill="#FFDF00"
                transform="rotate(315 40 34)"
              />
            </g>
            <polygon
              points="0,-4 1.1,-1.3 4,-1.3 1.6,0.5 2.5,3.2 0,1.6 -2.5,3.2 -1.6,0.5 -4,-1.3 -1.1,-1.3"
              fill="#FFFFFF"
              transform="translate(71, 14)"
            />
            <polygon
              points="0,-4 1.1,-1.3 4,-1.3 1.6,0.5 2.5,3.2 0,1.6 -2.5,3.2 -1.6,0.5 -4,-1.3 -1.1,-1.3"
              fill="#FFFFFF"
              transform="translate(9, 53)"
            />
          </svg>
        </div>
      </header>

      {/* White Rounded Form Sheet */}
      <section className="signup-sheet">
        <div className="signup-title-row">
          <div className="signup-avatar-circle" aria-hidden="true">
            <NavUserIcon />
          </div>
          <h1 className="signup-title">Entrar na sua conta</h1>
        </div>

        <form className="signup-form" onSubmit={handleSubmit} noValidate>
          <div className="signup-fields">
            {/* First Name */}
            <div className="signup-field">
              <label htmlFor="login-first-name" className="signup-label">
                Seu primeiro nome:
              </label>
              <input
                id="login-first-name"
                type="text"
                className="signup-input"
                value={firstName}
                onChange={(e) => {
                  setFirstName(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                autoComplete="given-name"
              />
            </div>

            {/* Auth Method Toggle */}
            <div className="signup-field">
              <span className="signup-label">Confirmar com:</span>
              <div className="login-mode-toggle" role="tablist" aria-label="Método de confirmação">
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMethod === 'pin'}
                  className={`login-mode-btn ${
                    authMethod === 'pin' ? 'login-mode-btn--active' : ''
                  }`}
                  onClick={() => {
                    setAuthMethod('pin');
                    setErrorMsg(null);
                  }}
                >
                  Senha
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMethod === 'birthdate'}
                  className={`login-mode-btn ${
                    authMethod === 'birthdate' ? 'login-mode-btn--active' : ''
                  }`}
                  onClick={() => {
                    setAuthMethod('birthdate');
                    setErrorMsg(null);
                  }}
                >
                  Data de aniversário
                </button>
              </div>
            </div>

            {authMethod === 'pin' ? (
              <div className="signup-field">
                <label htmlFor="login-pin" className="signup-label">
                  Sua senha de 4 dígitos
                </label>
                <input
                  id="login-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  className="signup-input"
                  value={pin}
                  onChange={(e) => {
                    setPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                    if (errorMsg) setErrorMsg(null);
                  }}
                  autoComplete="current-password"
                />
              </div>
            ) : (
              <div className="signup-field">
                <span className="signup-label">Sua data de aniversário</span>
                <div className="signup-date-row">
                  <div className="signup-select-wrap">
                    <CustomSelect
                      ariaLabel="Dia de nascimento"
                      placeholder="DIA"
                      value={birthDay}
                      options={DAY_OPTIONS}
                      onChange={(val) => {
                        setBirthDay(val);
                        if (errorMsg) setErrorMsg(null);
                      }}
                    />
                  </div>

                  <div className="signup-select-wrap">
                    <CustomSelect
                      ariaLabel="Mês de nascimento"
                      placeholder="MÊS"
                      value={birthMonth}
                      options={MONTH_OPTIONS}
                      onChange={(val) => {
                        setBirthMonth(val);
                        if (errorMsg) setErrorMsg(null);
                      }}
                    />
                  </div>

                  <div className="signup-select-wrap">
                    <CustomSelect
                      ariaLabel="Ano de nascimento"
                      placeholder="ANO"
                      value={birthYear}
                      options={BIRTH_YEAR_OPTIONS}
                      align="right"
                      onChange={(val) => {
                        setBirthYear(val);
                        if (errorMsg) setErrorMsg(null);
                      }}
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="signup-feedback-slot" aria-live="polite">
              {errorMsg && (
                <p className="signup-feedback signup-feedback--error" role="status">
                  {errorMsg}
                </p>
              )}
            </div>
          </div>

          <div className="signup-footer">
            {onGoToCreateAccount && (
              <button
                type="button"
                className="signup-skip-link"
                style={{ fontWeight: 700, textDecoration: 'underline' }}
                onClick={onGoToCreateAccount}
              >
                Ainda não tem conta? Criar cadastro
              </button>
            )}

            <button
              type="button"
              className="signup-skip-link"
              onClick={onContinueWithoutLogin}
            >
              Entrar sem login
            </button>

            <button
              type="submit"
              className="signup-submit-btn"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'ENTRANDO...' : 'ENTRAR'}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
