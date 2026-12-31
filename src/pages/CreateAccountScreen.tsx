import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { NavUserIcon } from '../components/GuestNavIcons';
import { CustomSelect } from '../components/CustomSelect';
import {
  BIRTH_YEAR_OPTIONS,
  compressImageToDataUrl,
  DAY_OPTIONS,
  MONTH_OPTIONS,
  TRADITION_YEAR_OPTIONS,
} from '../utils/formHelpers';
import {
  AUTH_DURATION_MS,
  isMasterAdminCredentials,
  saveSession,
  type TraditioSession,
} from '../utils/sessionStorage';
import { loadManagedUsers, logActivity, syncSessionToRegistry } from '../utils/adminStore';
import { fetchCitizensFromFirestore } from '../services/traditioFirestore';

interface CreateAccountScreenProps {
  onBackToWelcome: () => void;
  onContinueWithoutLogin: () => void;
  onGoToLogin?: () => void;
  onAccountCreated: (session: TraditioSession) => void;
}

function ProfileCameraOutlineIcon() {
  return (
    <svg
      width="32"
      height="26"
      viewBox="0 0 36 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M5 8.5H10.2L12.5 5H23.5L25.8 8.5H31C32.6569 8.5 34 9.84315 34 11.5V23C34 24.6569 32.6569 26 31 26H5C3.34315 26 2 24.6569 2 23V11.5C2 9.84315 3.34315 8.5 5 8.5Z"
        stroke="#6E7EDA"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <circle cx="18" cy="17.2" r="5" stroke="#6E7EDA" strokeWidth="2.4" />
    </svg>
  );
}

export function CreateAccountScreen({
  onBackToWelcome,
  onGoToLogin,
  onAccountCreated,
}: CreateAccountScreenProps) {
  const [fullName, setFullName] = useState('');
  const [birthDay, setBirthDay] = useState('');
  const [birthMonth, setBirthMonth] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [firstTraditionYear, setFirstTraditionYear] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string | undefined>(undefined);
  const [isPhotoModalOpen, setIsPhotoModalOpen] = useState(false);
  const [isLiveCameraOpen, setIsLiveCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  const galleryInputRef = useRef<HTMLInputElement>(null);
  const fallbackCameraInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const screenRef = useRef<HTMLElement | null>(null);
  const sheetRef = useRef<HTMLElement | null>(null);

  function scrollToTopPreview() {
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      document.documentElement.scrollTo?.({ top: 0, behavior: 'smooth' });
      screenRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      sheetRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  function stopCameraStream() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsLiveCameraOpen(false);
  }

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (isLiveCameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => {});
    }
  }, [isLiveCameraOpen]);

  async function handleOpenLiveCamera() {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      fallbackCameraInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } },
        audio: false,
      });
      streamRef.current = stream;
      setIsLiveCameraOpen(true);
    } catch {
      setCameraError(
        'Não foi possível abrir a câmera ao vivo. Você pode usar a câmera do sistema ou escolher da galeria.',
      );
      fallbackCameraInputRef.current?.click();
    }
  }

  function handleCaptureLivePhoto() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const size = Math.min(video.videoWidth, video.videoHeight);
    const sx = (video.videoWidth - size) / 2;
    const sy = (video.videoHeight - size) / 2;

    const canvas = document.createElement('canvas');
    const outSize = 480;
    canvas.width = outSize;
    canvas.height = outSize;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, sx, sy, size, size, 0, 0, outSize, outSize);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      setPhotoUrl(dataUrl);
      scrollToTopPreview();
    }
    stopCameraStream();
    setIsPhotoModalOpen(false);
  }

  function handleFileSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    void compressImageToDataUrl(file, 480).then((dataUrl) => {
      if (dataUrl) {
        setPhotoUrl(dataUrl);
        stopCameraStream();
        setIsPhotoModalOpen(false);
        scrollToTopPreview();
      }
    });
  }

  function handleClosePhotoModal() {
    stopCameraStream();
    setCameraError(null);
    setIsPhotoModalOpen(false);
  }

  function handlePinChange(value: string, setter: (next: string) => void) {
    setter(value.replace(/\D/g, '').slice(0, 4));
    if (feedback) setFeedback(null);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (isSubmittingRef.current) return;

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
    if (!photoUrl) {
      setFeedback({ type: 'error', text: 'Adicione uma foto de perfil para criar sua conta.' });
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setFeedback(null);

    try {
      await fetchCitizensFromFirestore(false);
      const normalize = (v: string) =>
        v
          .trim()
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
      const enteredNorm = normalize(fullName);
      const enteredBirth = `${birthYear}-${birthMonth}-${birthDay}`;
      const existingDuplicate = loadManagedUsers().find(
        (u) =>
          normalize(u.fullName) === enteredNorm &&
          (u.birthDate === enteredBirth || (u.pin && u.pin === pin)),
      );
      if (existingDuplicate) {
        setFeedback({
          type: 'error',
          text: 'Já existe uma conta cadastrada com estes dados. Use a tela de login para entrar.',
        });
        return;
      }

      const now = Date.now();
      const isAdm = isMasterAdminCredentials(fullName, pin);
      const newSession: TraditioSession = {
        userId: `user-${now}`,
        fullName: fullName.trim(),
        birthDate: enteredBirth,
        firstTraditionYear,
        pin,
        photoUrl,
        isAdmin: isAdm,
        role: isAdm ? 'Primeiro Ministro' : 'Nenhum declarado',
        authExpiresAt: now + AUTH_DURATION_MS,
        createdAt: now,
      };
      saveSession(newSession);
      syncSessionToRegistry(newSession);
      logActivity(newSession.fullName, 'auth', 'Criou conta no Traditio.');
      onAccountCreated(newSession);
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <main ref={screenRef} className="signup-screen">
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={handleFileSelected}
      />
      <input
        ref={fallbackCameraInputRef}
        type="file"
        accept="image/*"
        capture="user"
        hidden
        onChange={handleFileSelected}
      />

      {/* Profile Photo Modal */}
      {isPhotoModalOpen && (
        <div
          className="signup-photo-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Selecionar foto de perfil"
        >
          <div className="signup-photo-modal">
            <h2 className="signup-photo-modal-title">Foto de perfil</h2>

            <p className="signup-photo-warning">
              Aviso: utilize uma foto sua. Se a foto não for reconhecida como sendo de você
              mesmo(a), uma revisão poderá retirar sua foto.
            </p>

            {isLiveCameraOpen ? (
              <div className="signup-camera-wrap">
                <video
                  ref={videoRef}
                  className="signup-camera-video"
                  autoPlay
                  playsInline
                  muted
                />
                <div className="signup-photo-modal-actions">
                  <button
                    type="button"
                    className="signup-photo-action-btn signup-photo-action-btn--primary"
                    onClick={handleCaptureLivePhoto}
                  >
                    Capturar foto
                  </button>
                  <button
                    type="button"
                    className="signup-photo-action-btn"
                    onClick={stopCameraStream}
                  >
                    Cancelar câmera
                  </button>
                </div>
              </div>
            ) : (
              <div className="signup-photo-modal-actions">
                <button
                  type="button"
                  className="signup-photo-action-btn signup-photo-action-btn--primary"
                  onClick={() => void handleOpenLiveCamera()}
                >
                  Tirar foto ao vivo
                </button>
                <button
                  type="button"
                  className="signup-photo-action-btn"
                  onClick={() => galleryInputRef.current?.click()}
                >
                  Escolher da galeria
                </button>
                {photoUrl && (
                  <button
                    type="button"
                    className="signup-photo-action-btn signup-photo-action-btn--danger"
                    onClick={() => {
                      setPhotoUrl(undefined);
                      handleClosePhotoModal();
                    }}
                  >
                    Remover foto atual
                  </button>
                )}
              </div>
            )}

            {cameraError && <p className="signup-photo-error">{cameraError}</p>}

            <button
              type="button"
              className="signup-photo-close-link"
              onClick={handleClosePhotoModal}
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      {/* Top Header — clicar em qualquer ponto da faixa azul superior retorna para a tela de login */}
      <header
        className="guest-header signup-header"
        onClick={onGoToLogin ?? onBackToWelcome}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            (onGoToLogin ?? onBackToWelcome)();
          }
        }}
        aria-label="Voltar para a tela de login"
        style={{ cursor: 'pointer' }}
      >
        <span className="guest-brand">TRADITIO</span>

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
      <section ref={sheetRef} className="signup-sheet">
        <div className="signup-title-row">
          <button
            type="button"
            className="signup-avatar-circle signup-avatar-circle--btn"
            onClick={() => setIsPhotoModalOpen(true)}
            aria-label="Selecionar ou tirar foto de perfil"
          >
            {photoUrl ? (
              <img src={photoUrl} alt="Prévia da foto de perfil" className="signup-avatar-img" />
            ) : (
              <NavUserIcon />
            )}
          </button>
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
              className="signup-photo-trigger"
              onClick={() => setIsPhotoModalOpen(true)}
            >
              <span>FOTO</span>
              <ProfileCameraOutlineIcon />
              <span>PERFIL</span>
            </button>

            <button type="submit" className="signup-submit-btn" disabled={isSubmitting}>
              {isSubmitting ? 'CADASTRANDO...' : 'CADASTRAR E ENTRAR'}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
