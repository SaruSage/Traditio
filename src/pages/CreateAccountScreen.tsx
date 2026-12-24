import { useState, type FormEvent } from 'react';
import { NavUserIcon } from '../components/GuestNavIcons';
import { CustomSelect } from '../components/CustomSelect';
import { saveSession, type TraditioSession } from '../utils/sessionStorage';

interface CreateAccountScreenProps {
  onBackToWelcome: () => void;
  onContinueWithoutLogin: () => void;
  onAccountCreated: (session: TraditioSession) => void;
}

const CURRENT_YEAR = new Date().getFullYear();
const DAY_OPTIONS = Array.from({ length: 31 }, (_, i) => {
  const day = String(i + 1).padStart(2, '0');
  return { value: day, label: day };
});
const MONTH_OPTIONS = [
  { value: '01', label: 'Jan' },
  { value: '02', label: 'Fev' },
  { value: '03', label: 'Mar' },
  { value: '04', label: 'Abr' },
  { value: '05', label: 'Mai' },
  { value: '06', label: 'Jun' },
  { value: '07', label: 'Jul' },
  { value: '08', label: 'Ago' },
  { value: '09', label: 'Set' },
  { value: '10', label: 'Out' },
  { value: '11', label: 'Nov' },
  { value: '12', label: 'Dez' },
];
const BIRTH_YEAR_OPTIONS = Array.from({ length: CURRENT_YEAR - 1919 }, (_, i) => {
  const year = String(CURRENT_YEAR - i);
  return { value: year, label: year };
});
const TRADITION_YEAR_OPTIONS = Array.from({ length: CURRENT_YEAR - 1949 }, (_, i) => {
  const year = String(CURRENT_YEAR - i);
  return { value: year, label: year };
});

export function CreateAccountScreen({
  onBackToWelcome,
  onContinueWithoutLogin,
  onAccountCreated,
}: CreateAccountScreenProps) {
  const [fullName, setFullName] = useState('');
  const [birthDay, setBirthDay] = useState('');
  const [birthMonth, setBirthMonth] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [firstTraditionYear, setFirstTraditionYear] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null,
  );

  function handlePinChange(value: string, setter: (next: string) => void) {
    setter(value.replace(/\D/g, '').slice(0, 4));
    if (feedback) setFeedback(null);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();

    if (!fullName.trim()) {
      setFeedback({ type: 'error', text: 'Preencha seu nome completo.' });
      return;
    }
    if (!birthDay || !birthMonth || !birthYear) {
      setFeedback({ type: 'error', text: 'Selecione sua data de nascimento completa.' });
      return;
    }
    if (!firstTraditionYear) {
      setFeedback({
        type: 'error',
        text: 'Selecione o primeiro ano em que participou da Tradição.',
      });
      return;
    }
    if (pin.length !== 4) {
      setFeedback({ type: 'error', text: 'A senha precisa ter exatamente 4 dígitos.' });
      return;
    }
    if (pin !== confirmPin) {
      setFeedback({ type: 'error', text: 'As senhas não coincidem.' });
      return;
    }

    setFeedback(null);
    const newSession: TraditioSession = {
      fullName: fullName.trim(),
      birthDate: `${birthYear}-${birthMonth}-${birthDay}`,
      firstTraditionYear,
      createdAt: Date.now(),
    };
    saveSession(newSession);
    onAccountCreated(newSession);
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
          <h1 className="signup-title">Crie sua conta</h1>
        </div>

        <form className="signup-form" onSubmit={handleSubmit} noValidate>
          <div className="signup-fields">
            {/* Full Name */}
            <div className="signup-field">
              <label htmlFor="full-name" className="signup-label">
                Seu nome completo:
              </label>
              <input
                id="full-name"
                type="text"
                className="signup-input"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  if (feedback) setFeedback(null);
                }}
                autoComplete="name"
              />
            </div>

            {/* Birth Date */}
            <div className="signup-field">
              <span className="signup-label">Selecione sua data de nascimento</span>
              <div className="signup-date-row">
                <div className="signup-select-wrap">
                  <CustomSelect
                    ariaLabel="Dia de nascimento"
                    placeholder="DIA"
                    value={birthDay}
                    options={DAY_OPTIONS}
                    onChange={(val) => {
                      setBirthDay(val);
                      if (feedback) setFeedback(null);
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
                      if (feedback) setFeedback(null);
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
                      if (feedback) setFeedback(null);
                    }}
                  />
                </div>
              </div>
            </div>

            {/* First Year in Tradition */}
            <div className="signup-field">
              <label htmlFor="tradition-year" className="signup-label">
                Qual foi o primeiro ano em que você participou da Tradição?
              </label>
              <div className="signup-select-wrap signup-select-wrap--single">
                <CustomSelect
                  id="tradition-year"
                  ariaLabel="Primeiro ano na Tradição"
                  placeholder="ANO"
                  value={firstTraditionYear}
                  options={TRADITION_YEAR_OPTIONS}
                  onChange={(val) => {
                    setFirstTraditionYear(val);
                    if (feedback) setFeedback(null);
                  }}
                />
              </div>
            </div>

            {/* 4-digit PIN */}
            <div className="signup-field">
              <label htmlFor="pin" className="signup-label">
                Crie uma senha de 4 dígitos
              </label>
              <input
                id="pin"
                type="password"
                inputMode="numeric"
                maxLength={4}
                className="signup-input"
                value={pin}
                onChange={(e) => handlePinChange(e.target.value, setPin)}
                autoComplete="new-password"
              />
            </div>

            {/* Confirm 4-digit PIN */}
            <div className="signup-field">
              <label htmlFor="confirm-pin" className="signup-label">
                Confirme essa senha
              </label>
              <input
                id="confirm-pin"
                type="password"
                inputMode="numeric"
                maxLength={4}
                className="signup-input"
                value={confirmPin}
                onChange={(e) => handlePinChange(e.target.value, setConfirmPin)}
                autoComplete="new-password"
              />
            </div>

            {/* Fixed-height slot prevents bottom buttons from ever shifting */}
            <div className="signup-feedback-slot" aria-live="polite">
              {feedback && (
                <p
                  className={`signup-feedback ${
                    feedback.type === 'error'
                      ? 'signup-feedback--error'
                      : 'signup-feedback--success'
                  }`}
                  role="status"
                >
                  {feedback.text}
                </p>
              )}
            </div>
          </div>

          <div className="signup-footer">
            <button
              type="button"
              className="signup-skip-link"
              onClick={onContinueWithoutLogin}
            >
              Seguir sem login
            </button>

            <button type="submit" className="signup-submit-btn">
              CRIAR CONTA
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
