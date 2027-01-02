import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { NavUserIcon } from '../components/GuestNavIcons';
import { CustomSelect } from '../components/CustomSelect';
import {
  BIRTH_YEAR_OPTIONS,
  compressImageToDataUrl,
  DAY_OPTIONS,
  formatBirthDateDisplay,
  MONTH_OPTIONS,
  splitIsoDate,
  TRADITION_YEAR_OPTIONS,
} from '../utils/formHelpers';
import {
  computeTraditioPhone,
  generateUniqueRegistrationNumber,
  loadSession,
  type ProfileUpdates,
} from '../utils/sessionStorage';
import {
  loadAllDocRequests,
  logActivity,
  submitDocRequest,
  type DocChangeRequest,
  type DocRequestStatus,
} from '../utils/adminStore';
import { TRADITIO_CLOUD_SYNC_EVENT } from '../services/traditioFirestore';
import type { ProfileData } from './ProfileScreen';

const DOC_REQUEST_MAX_CHARS = 600;

function getStatusBadgeClass(status: DocRequestStatus): string {
  switch (status) {
    case 'Atendida (concedida)':
      return 'docs-protocol-badge--granted';
    case 'Atendida (Não consedida em totalidade)':
      return 'docs-protocol-badge--partial';
    case 'Rejeitada':
      return 'docs-protocol-badge--rejected';
    default:
      return 'docs-protocol-badge--pending';
  }
}

function generateProtocolCode(): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const part1 = String(Math.floor(Math.random() * 1000)).padStart(3, '0');
  const letter = letters[Math.floor(Math.random() * letters.length)];
  const part2 = String(Math.floor(Math.random() * 100)).padStart(2, '0');
  return `${part1}${letter}${part2}`;
}

interface DocumentationScreenProps {
  profile: ProfileData;
  onUpdateProfile: (updates: ProfileUpdates) => void;
  onClose: () => void;
  onCompleteToProfile: () => void;
}

function DocsEmblemBadge() {
  return (
    <div className="docs-emblem-badge" aria-hidden="true">
      <svg
        width="66"
        height="48"
        viewBox="0 0 80 60"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <circle cx="40" cy="30" r="8.6" fill="#FFDF00" />
        <polygon points="40,7 43.8,14 40,21 36.2,14" fill="#FFDF00" />
        <polygon points="63,30 56,33.8 49,30 56,26.2" fill="#FFDF00" />
        <polygon points="40,53 43.8,46 40,39 36.2,46" fill="#FFDF00" />
        <polygon points="17,30 24,33.8 31,30 24,26.2" fill="#FFDF00" />
        <polygon
          points="40,13 41.9,17 40,21 38.1,17"
          fill="#FFDF00"
          transform="rotate(45 40 30)"
        />
        <polygon
          points="40,13 41.9,17 40,21 38.1,17"
          fill="#FFDF00"
          transform="rotate(135 40 30)"
        />
        <polygon
          points="40,13 41.9,17 40,21 38.1,17"
          fill="#FFDF00"
          transform="rotate(225 40 30)"
        />
        <polygon
          points="40,13 41.9,17 40,21 38.1,17"
          fill="#FFDF00"
          transform="rotate(315 40 30)"
        />
        <polygon
          points="0,-3.6 1,-1.1 3.6,-1.1 1.4,0.4 2.2,2.9 0,1.4 -2.2,2.9 -1.4,0.4 -3.6,-1.1 -1,-1.1"
          fill="#FFFFFF"
          transform="translate(70, 12)"
        />
        <polygon
          points="0,-3.6 1,-1.1 3.6,-1.1 1.4,0.4 2.2,2.9 0,1.4 -2.2,2.9 -1.4,0.4 -3.6,-1.1 -1,-1.1"
          fill="#FFFFFF"
          transform="translate(10, 48)"
        />
      </svg>
    </div>
  );
}

export function DocumentationScreen({
  profile,
  onUpdateProfile,
  onClose,
  onCompleteToProfile,
}: DocumentationScreenProps) {
  const isAlreadyCompleted = Boolean(
    profile.fullName?.trim() &&
      profile.birthDate?.trim() &&
      profile.firstTraditionYear?.trim() &&
      profile.photoUrl &&
      profile.phoneNumber?.trim() &&
      profile.registrationNumber?.trim() &&
      profile.politicalPermission,
  );
  const initialParts = splitIsoDate(profile.birthDate);
  const [step, setStep] = useState<'form' | 'terms' | 'official' | 'official-edit' | 'new-request'>(
    isAlreadyCompleted ? 'official' : 'form',
  );
  const [fullName, setFullName] = useState(profile.fullName || '');
  const [birthDay, setBirthDay] = useState(initialParts.day);
  const [birthMonth, setBirthMonth] = useState(initialParts.month);
  const [birthYear, setBirthYear] = useState(initialParts.year);
  const [firstTraditionYear, setFirstTraditionYear] = useState(profile.firstTraditionYear || '');
  const [photoUrl, setPhotoUrl] = useState<string | undefined>(profile.photoUrl);
  const [phoneNumber, setPhoneNumber] = useState(profile.phoneNumber || '');
  const [agreedTerms, setAgreedTerms] = useState<boolean>(Boolean(profile.politicalPermission));
  const [generatedNR, setGeneratedNR] = useState<string>(profile.registrationNumber || '');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Official data change requests (Solicitações)
  const [requests, setRequests] = useState<DocChangeRequest[]>(() => loadAllDocRequests());
  const [editDraftName, setEditDraftName] = useState(profile.fullName || '');
  const [editDraftBirthDate, setEditDraftBirthDate] = useState(profile.birthDate || '');
  const [editDraftPhoto, setEditDraftPhoto] = useState<string | undefined>(profile.photoUrl);
  const [editSubmitError, setEditSubmitError] = useState<string | null>(null);
  const [customRequestText, setCustomRequestText] = useState('');
  const [customRequestError, setCustomRequestError] = useState<string | null>(null);

  // Photo picker & live camera modal
  const [isPhotoModalOpen, setIsPhotoModalOpen] = useState(false);
  const [isLiveCameraOpen, setIsLiveCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const galleryInputRef = useRef<HTMLInputElement>(null);
  const fallbackCameraInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  function stopCameraStream() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsLiveCameraOpen(false);
  }

  useEffect(() => {
    const handleCloudSync = () => {
      setRequests(loadAllDocRequests());
    };
    window.addEventListener(TRADITIO_CLOUD_SYNC_EVENT, handleCloudSync);
    return () => {
      window.removeEventListener(TRADITIO_CLOUD_SYNC_EVENT, handleCloudSync);
    };
  }, []);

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

  function commitLiveUpdate(next: {
    fullName?: string;
    day?: string;
    month?: string;
    year?: string;
    firstTraditionYear?: string;
    photoUrl?: string;
    phoneNumber?: string;
  }) {
    const resolvedName = next.fullName !== undefined ? next.fullName : fullName;
    const d = next.day !== undefined ? next.day : birthDay;
    const m = next.month !== undefined ? next.month : birthMonth;
    const y = next.year !== undefined ? next.year : birthYear;
    const resolvedFirstYear =
      next.firstTraditionYear !== undefined ? next.firstTraditionYear : firstTraditionYear;
    const isoDate = y && m && d ? `${y}-${m}-${d}` : '';

    let resolvedPhone = next.phoneNumber !== undefined ? next.phoneNumber : phoneNumber;
    if (next.phoneNumber === undefined && resolvedPhone && isoDate) {
      resolvedPhone = computeTraditioPhone(isoDate) || resolvedPhone;
      setPhoneNumber(resolvedPhone);
    }

    onUpdateProfile({
      fullName: resolvedName,
      birthDate: isoDate || undefined,
      firstTraditionYear: resolvedFirstYear,
      photoUrl: next.photoUrl !== undefined ? next.photoUrl : photoUrl,
      phoneNumber: resolvedPhone || undefined,
    });
  }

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
    const outSize = step === 'official-edit' ? 240 : 480;
    canvas.width = outSize;
    canvas.height = outSize;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, sx, sy, size, size, 0, 0, outSize, outSize);
      const dataUrl = canvas.toDataURL('image/jpeg', step === 'official-edit' ? 0.72 : 0.82);
      if (step === 'official-edit') {
        setEditDraftPhoto(dataUrl);
        setEditSubmitError(null);
      } else {
        setPhotoUrl(dataUrl);
        commitLiveUpdate({ photoUrl: dataUrl });
      }
    }
    stopCameraStream();
    setIsPhotoModalOpen(false);
  }

  function handleFileSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    void compressImageToDataUrl(file, step === 'official-edit' ? 240 : 480).then((dataUrl) => {
      if (dataUrl) {
        if (step === 'official-edit') {
          setEditDraftPhoto(dataUrl);
          setEditSubmitError(null);
        } else {
          setPhotoUrl(dataUrl);
          commitLiveUpdate({ photoUrl: dataUrl });
        }
        stopCameraStream();
        setIsPhotoModalOpen(false);
      }
    });
  }

  function handleClosePhotoModal() {
    stopCameraStream();
    setCameraError(null);
    setIsPhotoModalOpen(false);
  }

  function handleNameChange(value: string) {
    setFullName(value);
    setStatusMessage(null);
    commitLiveUpdate({ fullName: value });
  }

  function handleBirthPartChange(part: 'day' | 'month' | 'year', value: string) {
    if (part === 'day') setBirthDay(value);
    if (part === 'month') setBirthMonth(value);
    if (part === 'year') setBirthYear(value);
    setStatusMessage(null);
    commitLiveUpdate({ [part]: value });
  }

  function handleFirstYearChange(value: string) {
    setFirstTraditionYear(value);
    setStatusMessage(null);
    commitLiveUpdate({ firstTraditionYear: value });
  }

  function handleGeneratePhone() {
    if (!birthDay || !birthMonth || !birthYear) {
      setStatusMessage('Selecione sua data de nascimento completa para gerar o número.');
      return;
    }
    const isoDate = `${birthYear}-${birthMonth}-${birthDay}`;
    const generated = computeTraditioPhone(isoDate);
    if (!generated) return;
    setPhoneNumber(generated);
    setStatusMessage(null);
    commitLiveUpdate({ phoneNumber: generated });
  }

  function handleContinue() {
    if (!fullName.trim()) {
      setStatusMessage('Informe seu nome completo.');
      return;
    }
    if (!birthDay || !birthMonth || !birthYear) {
      setStatusMessage('Selecione sua data de nascimento completa.');
      return;
    }
    if (!firstTraditionYear) {
      setStatusMessage('Selecione o primeiro ano em que participou da Tradição.');
      return;
    }
    if (!photoUrl) {
      setStatusMessage('É obrigatório adicionar uma foto de perfil no documento.');
      return;
    }
    if (!phoneNumber) {
      setStatusMessage('Clique em "Gerar número de telefone" antes de seguir.');
      return;
    }
    setStatusMessage(null);
    setStep('terms');
  }

  function handleOpenOfficialEdit() {
    setEditDraftName(profile.fullName || '');
    setEditDraftBirthDate(profile.birthDate || '');
    setEditDraftPhoto(profile.photoUrl);
    setEditSubmitError(null);
    setStep('official-edit');
  }

  function handleSubmitOfficialEdit() {
    const changes: string[] = [];
    const trimmedName = editDraftName.trim();
    if (!trimmedName) {
      setEditSubmitError('O nome completo não pode ficar vazio.');
      return;
    }
    if (trimmedName !== (profile.fullName || '').trim()) {
      changes.push(`Nome completo: "${profile.fullName || '—'}" → "${trimmedName}"`);
    }
    if (editDraftBirthDate && editDraftBirthDate !== (profile.birthDate || '')) {
      const nextPhone = computeTraditioPhone(editDraftBirthDate);
      changes.push(
        `Data de nascimento: ${formatBirthDateDisplay(profile.birthDate)} → ${formatBirthDateDisplay(editDraftBirthDate)}` +
          (nextPhone ? ` (Telefone: ${nextPhone})` : ''),
      );
    }
    if (editDraftPhoto && editDraftPhoto !== profile.photoUrl) {
      changes.push('Nova Foto de Perfil/Registro enviada para validação');
    }

    if (changes.length === 0) {
      setEditSubmitError('Altere ao menos um dado antes de submeter mudanças.');
      return;
    }

    const active = loadSession();
    const newReq: DocChangeRequest = {
      id: `req-${Date.now()}`,
      userId: active?.userId || `user-${active?.createdAt || 0}`,
      userName: profile.fullName || active?.fullName || 'Usuário',
      protocol: generateProtocolCode(),
      description: `Alteração de dados oficiais — ${changes.join('; ')}.`,
      status: 'Em análise',
      createdAt: Date.now(),
      proposedChanges: {
        ...(trimmedName !== (profile.fullName || '').trim() ? { fullName: trimmedName } : {}),
        ...(editDraftBirthDate && editDraftBirthDate !== (profile.birthDate || '')
          ? { birthDate: editDraftBirthDate }
          : {}),
        ...(editDraftPhoto && editDraftPhoto !== profile.photoUrl
          ? { photoUrl: editDraftPhoto }
          : {}),
      },
    };
    const next = submitDocRequest(newReq);
    setRequests(next);
    logActivity(
      newReq.userName,
      'docs',
      `Abriu solicitação de edição de dados (${newReq.protocol}).`,
    );
    setEditSubmitError(null);
    setStep('official');
  }

  function handleSubmitCustomRequest() {
    const trimmed = customRequestText.trim();
    if (!trimmed) {
      setCustomRequestError('Escreva sua solicitação antes de submeter.');
      return;
    }
    const active = loadSession();
    const newReq: DocChangeRequest = {
      id: `req-${Date.now()}`,
      userId: active?.userId || `user-${active?.createdAt || 0}`,
      userName: profile.fullName || active?.fullName || 'Usuário',
      protocol: generateProtocolCode(),
      description: trimmed,
      status: 'Em análise',
      createdAt: Date.now(),
    };
    const next = submitDocRequest(newReq);
    setRequests(next);
    logActivity(newReq.userName, 'docs', `Abriu solicitação (${newReq.protocol}).`);
    setCustomRequestText('');
    setCustomRequestError(null);
    setStep('official');
  }

  function handleToggleAgreeTerms() {
    const nextAgreed = !agreedTerms;
    setAgreedTerms(nextAgreed);
    if (nextAgreed && !generatedNR) {
      const nr = profile.registrationNumber || generateUniqueRegistrationNumber();
      setGeneratedNR(nr);
    }
  }

  function handleSaveTerms() {
    if (!agreedTerms) {
      onClose();
      return;
    }
    const finalNR = generatedNR || profile.registrationNumber || generateUniqueRegistrationNumber();
    setGeneratedNR(finalNR);
    const isoDate = birthYear && birthMonth && birthDay ? `${birthYear}-${birthMonth}-${birthDay}` : undefined;
    onUpdateProfile({
      fullName: fullName.trim(),
      birthDate: isoDate,
      firstTraditionYear,
      photoUrl,
      phoneNumber: phoneNumber || undefined,
      registrationNumber: finalNR,
      politicalPermission: true,
    });
    onCompleteToProfile();
  }

  const previewName = fullName.trim() || 'Fulano de Tal';
  const previewBirthDate =
    birthDay && birthMonth && birthYear ? `${birthDay}/${birthMonth}/${birthYear}` : '—';
  const previewFirstYear = firstTraditionYear || '—';

  if (step === 'official-edit') {
    const previewEditPhone = editDraftBirthDate
      ? computeTraditioPhone(editDraftBirthDate) || profile.phoneNumber || '31 222-222'
      : profile.phoneNumber || '31 222-222';

    return (
      <main className="docs-screen" aria-label="Editar dados oficiais">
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

        {isPhotoModalOpen && (
          <div
            className="signup-photo-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Alterar foto de perfil/registro"
          >
            <div className="signup-photo-modal">
              <h2 className="signup-photo-modal-title">Foto de Perfil/Registro</h2>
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

        <header className="docs-header">
          <span className="docs-header-spacer" aria-hidden="true" />
          <DocsEmblemBadge />
          <button
            type="button"
            className="docs-back-triangle-btn"
            onClick={() => setStep('official')}
            aria-label="Voltar para seus dados oficiais"
          >
            <svg
              width="28"
              height="32"
              viewBox="0 0 28 32"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <path
                d="M2.6 13.7C0.8 14.7 0.8 17.3 2.6 18.3L22.5 29.8C24.3 30.8 26.5 29.5 26.5 27.5V4.5C26.5 2.5 24.3 1.2 22.5 2.2L2.6 13.7Z"
                fill="#D4D4D4"
              />
            </svg>
          </button>
        </header>

        <div className="docs-body docs-official-body">
          <h1 className="docs-title">
            DOCUMENTAÇÃO
            <br />
            DE TRADITIO
          </h1>

          <h2 className="docs-official-heading">Seus dados oficiais:</h2>

          <div className="docs-official-list">
            <label className="docs-official-edit-row">
              <span className="docs-official-label">Nome completo:</span>
              <input
                type="text"
                className="docs-official-inline-input"
                value={editDraftName}
                onChange={(e) => {
                  setEditDraftName(e.target.value);
                  if (editSubmitError) setEditSubmitError(null);
                }}
                maxLength={80}
              />
            </label>

            <label className="docs-official-edit-row">
              <span className="docs-official-label">Data de nascimento:</span>
              <input
                type="date"
                className="docs-official-inline-input"
                value={editDraftBirthDate}
                onChange={(e) => {
                  setEditDraftBirthDate(e.target.value);
                  if (editSubmitError) setEditSubmitError(null);
                }}
              />
            </label>

            <p className="docs-official-row">
              <span className="docs-official-label">Número de Registro (NR):</span>{' '}
              <span className="docs-official-value">
                {profile.registrationNumber || 'xxx-xxx-x'}
              </span>
            </p>
            <p className="docs-official-row">
              <span className="docs-official-label">Número de Telefone:</span>{' '}
              <span className="docs-official-value">{previewEditPhone}</span>
            </p>
            <p className="docs-official-row">
              <span className="docs-official-label">Permissão Política:</span>{' '}
              <span className="docs-official-value">
                {profile.politicalPermission ? 'Permitida' : 'Não permitido(a)'}
              </span>
            </p>
          </div>

          <button
            type="button"
            className="docs-official-photo-card docs-official-photo-card--btn"
            onClick={() => setIsPhotoModalOpen(true)}
            aria-label="Alterar Foto de Perfil/Registro"
          >
            <div className="docs-official-photo-box" aria-hidden="true">
              {editDraftPhoto ? (
                <img src={editDraftPhoto} alt="" className="docs-preview-photo-img" />
              ) : (
                <NavUserIcon />
              )}
            </div>
            <span className="docs-official-photo-label">Foto de Perfil/Registro</span>
          </button>

          {editSubmitError && (
            <p className="docs-status-msg" role="status">
              {editSubmitError}
            </p>
          )}

          <div className="docs-official-edit-block">
            <button
              type="button"
              className="docs-submit-changes-link"
              onClick={handleSubmitOfficialEdit}
            >
              SUBMETER MUDANÇAS
            </button>
            <p className="docs-official-disclaimer">
              • A edição de dados é feita mediante uma submissão posterior para validação. Caso
              aceita, os dados são automaticamente mudados. Caso rejeitada, procure o Presidente
              para mais informações.
            </p>
          </div>
        </div>
      </main>
    );
  }

  if (step === 'new-request') {
    return (
      <main className="docs-screen" aria-label="Nova solicitação de documentação">
        <header className="docs-header">
          <span className="docs-header-spacer" aria-hidden="true" />
          <DocsEmblemBadge />
          <button
            type="button"
            className="docs-back-triangle-btn"
            onClick={() => {
              setCustomRequestError(null);
              setStep('official');
            }}
            aria-label="Voltar para seus dados oficiais"
          >
            <svg
              width="28"
              height="32"
              viewBox="0 0 28 32"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <path
                d="M2.6 13.7C0.8 14.7 0.8 17.3 2.6 18.3L22.5 29.8C24.3 30.8 26.5 29.5 26.5 27.5V4.5C26.5 2.5 24.3 1.2 22.5 2.2L2.6 13.7Z"
                fill="#D4D4D4"
              />
            </svg>
          </button>
        </header>

        <div className="docs-body docs-new-req-body">
          <h1 className="docs-title">
            DOCUMENTAÇÃO
            <br />
            DE TRADITIO
          </h1>

          <label htmlFor="docs-custom-request" className="docs-new-req-heading">
            Descreva sua solicitação:
          </label>

          <div className="docs-new-req-box">
            <textarea
              id="docs-custom-request"
              className="docs-new-req-textarea"
              maxLength={DOC_REQUEST_MAX_CHARS}
              value={customRequestText}
              onChange={(e) => {
                setCustomRequestText(e.target.value.slice(0, DOC_REQUEST_MAX_CHARS));
                if (customRequestError) setCustomRequestError(null);
              }}
              placeholder="Escreva aqui sua solicitação..."
            />
            <span className="docs-new-req-counter">
              {customRequestText.length}/{DOC_REQUEST_MAX_CHARS} caracteres
            </span>
          </div>

          {customRequestError && (
            <p className="docs-status-msg" role="status">
              {customRequestError}
            </p>
          )}

          <button
            type="button"
            className="docs-continue-btn"
            onClick={handleSubmitCustomRequest}
          >
            SUBMETER A ANÁLISE
          </button>
        </div>
      </main>
    );
  }

  if (step === 'official') {
    return (
      <main className="docs-screen" aria-label="Seus dados oficiais de Traditio">
        <header className="docs-header">
          <span className="docs-header-spacer" aria-hidden="true" />
          <DocsEmblemBadge />
          <button
            type="button"
            className="docs-back-triangle-btn"
            onClick={onClose}
            aria-label="Voltar para a tela principal do Traditio"
          >
            <svg
              width="28"
              height="32"
              viewBox="0 0 28 32"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <path
                d="M2.6 13.7C0.8 14.7 0.8 17.3 2.6 18.3L22.5 29.8C24.3 30.8 26.5 29.5 26.5 27.5V4.5C26.5 2.5 24.3 1.2 22.5 2.2L2.6 13.7Z"
                fill="#D4D4D4"
              />
            </svg>
          </button>
        </header>

        <div className="docs-body docs-official-body">
          <h1 className="docs-title">
            DOCUMENTAÇÃO
            <br />
            DE TRADITIO
          </h1>

          <h2 className="docs-official-heading">Seus dados oficiais:</h2>

          <div className="docs-official-list">
            <p className="docs-official-row">
              <span className="docs-official-label">Nome completo:</span>{' '}
              <span className="docs-official-value">{profile.fullName || 'Fulano de Tal'}</span>
            </p>
            <p className="docs-official-row">
              <span className="docs-official-label">Data de nascimento:</span>{' '}
              <span className="docs-official-value">
                {formatBirthDateDisplay(profile.birthDate)}
              </span>
            </p>
            <p className="docs-official-row">
              <span className="docs-official-label">Número de Registro (NR):</span>{' '}
              <span className="docs-official-value">
                {profile.registrationNumber || 'xxx-xxx-x'}
              </span>
            </p>
            <p className="docs-official-row">
              <span className="docs-official-label">Número de Telefone:</span>{' '}
              <span className="docs-official-value">{profile.phoneNumber || '31 222-222'}</span>
            </p>
            <p className="docs-official-row">
              <span className="docs-official-label">Permissão Política:</span>{' '}
              <span className="docs-official-value">
                {profile.politicalPermission ? 'Permitida' : 'Não permitido(a)'}
              </span>
            </p>
          </div>

          <div className="docs-official-photo-card">
            <div className="docs-official-photo-box" aria-hidden="true">
              {profile.photoUrl ? (
                <img src={profile.photoUrl} alt="" className="docs-preview-photo-img" />
              ) : (
                <NavUserIcon />
              )}
            </div>
            <span className="docs-official-photo-label">Foto de Perfil/Registro</span>
          </div>

          <div className="docs-official-edit-block">
            <button
              type="button"
              className="docs-official-edit-link"
              onClick={handleOpenOfficialEdit}
            >
              Editar dados
            </button>
            <p className="docs-official-disclaimer">
              • A edição de dados é feita mediante uma submissão posterior para validação. Caso
              aceita, os dados são automaticamente mudados. Caso rejeitada, procure o Presidente
              para mais informações.
            </p>
          </div>

          <div className="docs-requests-bar">
            <span className="docs-requests-bar-spacer" aria-hidden="true" />
            <span className="docs-requests-bar-title">Solicitações</span>
            <button
              type="button"
              className="docs-requests-add-btn"
              onClick={() => {
                setCustomRequestText('');
                setCustomRequestError(null);
                setStep('new-request');
              }}
              aria-label="Nova solicitação"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M12 4V20M4 12H20"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>

          {requests.length > 0 && (
            <div className="docs-protocol-list">
              {requests.map((req) => (
                <div key={req.id} className="docs-protocol-card">
                  <div className="docs-protocol-head">
                    <p className="docs-protocol-line">
                      <span className="docs-protocol-label">Protocolo – </span>
                      <span className="docs-protocol-code">{req.protocol}</span>
                    </p>
                    <span
                      className={`docs-protocol-badge ${getStatusBadgeClass(req.status)}`}
                    >
                      {req.status}
                    </span>
                  </div>
                  <p className="docs-protocol-label">Descrição</p>
                  <p className="docs-protocol-desc">{req.description}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    );
  }

  if (step === 'terms') {
    return (
      <main className="docs-screen" aria-label="Termos da Documentação de Traditio">
        <header className="docs-header">
          <span className="docs-header-spacer" aria-hidden="true" />
          <DocsEmblemBadge />
          <button
            type="button"
            className="docs-back-triangle-btn"
            onClick={() => setStep('form')}
            aria-label="Voltar para os dados da documentação"
          >
            <svg
              width="28"
              height="32"
              viewBox="0 0 28 32"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <path
                d="M2.6 13.7C0.8 14.7 0.8 17.3 2.6 18.3L22.5 29.8C24.3 30.8 26.5 29.5 26.5 27.5V4.5C26.5 2.5 24.3 1.2 22.5 2.2L2.6 13.7Z"
                fill="#D4D4D4"
              />
            </svg>
          </button>
        </header>

        <div className="docs-body docs-terms-body">
          <h1 className="docs-title">
            DOCUMENTAÇÃO
            <br />
            DE TRADITIO
          </h1>

          <p className="docs-terms-text">
            Você concorda em levar a sério suas obrigações dentro dos propósitos da Tradição?
            Entende que não existe exigência direta de sua participação em todas as edições da
            Tradição, mas a não participação implica em penalidades? Entende que a ocupação de
            cargos políticos e direitos de uso da plataforma são regulados pelo Presidente
            Vitalício? Você entende que caso compartilhe coisas ofensivas ou explícitas poderá
            perder acesso a certas funcionalidades dentro da plataforma? Entende que a segurança
            de seus dados é de sua inteira responsabilidade? Entende que o Presidente Vitalício é o
            detentor da palavra final em qualquer tratamento relacionado à Tradição? Concorda em se
            esforçar para participar ativamente, dentro de seus limites, dos costumes da tradição?
            Concorda em jamais tentar dar um golpe de estado no governo de Traditio? Concorda em
            ser sincero a todo momento?
          </p>

          <button
            type="button"
            className="docs-agree-btn"
            role="radio"
            aria-checked={agreedTerms}
            onClick={handleToggleAgreeTerms}
          >
            <span
              className={`docs-agree-circle ${agreedTerms ? 'docs-agree-circle--checked' : ''}`}
              aria-hidden="true"
            />
            <span className="docs-agree-label">Sim</span>
          </button>

          <div className="docs-preview-card" aria-label="Resumo do registro">
            <div className="docs-preview-photo" aria-hidden="true">
              {photoUrl ? (
                <img src={photoUrl} alt="Foto do documento" className="docs-preview-photo-img" />
              ) : (
                <span className="docs-preview-plus">+</span>
              )}
            </div>

            <div className="docs-preview-fields">
              <div className="docs-preview-field">
                <span className="docs-preview-label">Número de Registro (NR)</span>
                <span className="docs-preview-value">
                  {agreedTerms && generatedNR ? generatedNR : 'xxx-xxx-x'}
                </span>
              </div>
              <div className="docs-preview-field">
                <span className="docs-preview-label">Habilitação Política</span>
                <span className="docs-preview-value">
                  {agreedTerms ? 'Permitida' : 'Não permitido(a)'}
                </span>
              </div>
            </div>
          </div>

          <button type="button" className="docs-continue-btn" onClick={handleSaveTerms}>
            SALVAR
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="docs-screen" aria-label="Documentação de Traditio">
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

      {/* Document Photo Modal */}
      {isPhotoModalOpen && (
        <div
          className="signup-photo-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Selecionar foto do documento"
        >
          <div className="signup-photo-modal">
            <h2 className="signup-photo-modal-title">Foto do documento</h2>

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
                      commitLiveUpdate({ photoUrl: '' });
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

      {/* Top Bar: Centered Traditio Badge + Right Gray Back Triangle */}
      <header className="docs-header">
        <span className="docs-header-spacer" aria-hidden="true" />
        <DocsEmblemBadge />
        <button
          type="button"
          className="docs-back-triangle-btn"
          onClick={onClose}
          aria-label="Voltar para a tela principal do Traditio"
        >
          <svg
            width="28"
            height="32"
            viewBox="0 0 28 32"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <path
              d="M2.6 13.7C0.8 14.7 0.8 17.3 2.6 18.3L22.5 29.8C24.3 30.8 26.5 29.5 26.5 27.5V4.5C26.5 2.5 24.3 1.2 22.5 2.2L2.6 13.7Z"
              fill="#D4D4D4"
            />
          </svg>
        </button>
      </header>

      <div className="docs-body">
        <h1 className="docs-title">
          DOCUMENTAÇÃO
          <br />
          DE TRADITIO
        </h1>

        <p className="docs-subtitle">
          Você não tem cidadania de Traditio. Para solicitar o documento, informe:
        </p>

        <div className="docs-form">
          {/* Full Name */}
          <div className="signup-field">
            <label htmlFor="docs-full-name" className="signup-label">
              Nome completo:
            </label>
            <input
              id="docs-full-name"
              type="text"
              className="signup-input"
              value={fullName}
              onChange={(e) => handleNameChange(e.target.value)}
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
                  onChange={(val) => handleBirthPartChange('day', val)}
                />
              </div>

              <div className="signup-select-wrap">
                <CustomSelect
                  ariaLabel="Mês de nascimento"
                  placeholder="MÊS"
                  value={birthMonth}
                  options={MONTH_OPTIONS}
                  onChange={(val) => handleBirthPartChange('month', val)}
                />
              </div>

              <div className="signup-select-wrap">
                <CustomSelect
                  ariaLabel="Ano de nascimento"
                  placeholder="ANO"
                  value={birthYear}
                  options={BIRTH_YEAR_OPTIONS}
                  align="right"
                  onChange={(val) => handleBirthPartChange('year', val)}
                />
              </div>
            </div>
          </div>

          {/* First Tradition Year */}
          <div className="signup-field">
            <label htmlFor="docs-tradition-year" className="signup-label">
              Qual foi o primeiro ano em que você participou da Tradição?
            </label>
            <div className="signup-select-wrap signup-select-wrap--single">
              <CustomSelect
                id="docs-tradition-year"
                ariaLabel="Primeiro ano na Tradição"
                placeholder="ANO"
                value={firstTraditionYear}
                options={TRADITION_YEAR_OPTIONS}
                onChange={(val) => handleFirstYearChange(val)}
              />
            </div>
          </div>

          {/* Live Document Preview Card */}
          <div className="docs-preview-card" aria-label="Pré-visualização do documento">
            <button
              type="button"
              className="docs-preview-photo docs-preview-photo--btn"
              onClick={() => setIsPhotoModalOpen(true)}
              aria-label={photoUrl ? 'Alterar foto do documento' : 'Adicionar foto do documento'}
            >
              {photoUrl ? (
                <img src={photoUrl} alt="Foto do documento" className="docs-preview-photo-img" />
              ) : (
                <span className="docs-preview-plus" aria-hidden="true">
                  +
                </span>
              )}
            </button>

            <div className="docs-preview-fields">
              <div className="docs-preview-field">
                <span className="docs-preview-label">Nome completo:</span>
                <span className="docs-preview-value">{previewName}</span>
              </div>
              <div className="docs-preview-field">
                <span className="docs-preview-label">Data de nascimento:</span>
                <span className="docs-preview-value">{previewBirthDate}</span>
              </div>
              <div className="docs-preview-field">
                <span className="docs-preview-label">Primeiro ano de participação:</span>
                <span className="docs-preview-value">{previewFirstYear}</span>
              </div>
            </div>
          </div>

          {/* Phone Number Row */}
          <div className="docs-phone-row">
            <span className="docs-phone-label">Número de telefone:</span>
            {phoneNumber ? (
              <span className="docs-phone-generated">{phoneNumber}</span>
            ) : (
              <button
                type="button"
                className="docs-phone-gen-btn"
                onClick={handleGeneratePhone}
              >
                Gerar número de telefone
              </button>
            )}
          </div>

          {statusMessage && (
            <p className="docs-status-msg" role="status">
              {statusMessage}
            </p>
          )}

          <p className="docs-footnote">
            *A partir dessa sessão, você terá que concordar com os termos para ter sua cidadania e
            Número de Registro (NR) liberados&gt;
          </p>
        </div>

        <button type="button" className="docs-continue-btn" onClick={handleContinue}>
          SEGUIR
        </button>
      </div>
    </main>
  );
}
