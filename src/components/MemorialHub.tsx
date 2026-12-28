import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { logActivity } from '../utils/adminStore';
import {
  addMemorialPhoto,
  compressImageFileToDataUrl,
  deleteMemorialPhoto,
  generateNewYearCardDataUrl,
  isMemorialClosed,
  loadMemorialPhotos,
  setMemorialClosed,
  triggerDataUrlDownload,
  type MemorialPhoto,
} from '../utils/memorialStore';

interface MemorialHubProps {
  isLoggedIn: boolean;
  isAdmin: boolean;
  authorName?: string;
}

function MemorialCameraBadgeIcon() {
  return (
    <svg width="20" height="17" viewBox="0 0 24 20" fill="none" aria-hidden="true">
      <path
        d="M8.5 2L6.8 4.4H3.5C2.1 4.4 1 5.5 1 6.9V16.5C1 17.9 2.1 19 3.5 19H20.5C21.9 19 23 17.9 23 16.5V6.9C23 5.5 21.9 4.4 20.5 4.4H17.2L15.5 2H8.5Z"
        fill="#F6BE28"
      />
      <circle cx="12" cy="11.5" r="3.7" fill="#0A1B47" />
      <circle cx="18.5" cy="7.5" r="1.1" fill="#0A1B47" />
    </svg>
  );
}

function TakePhotoTileIcon() {
  return (
    <svg width="42" height="36" viewBox="0 0 46 40" fill="none" aria-hidden="true">
      <path
        d="M15 4L12.5 8.5H6C3.8 8.5 2 10.3 2 12.5V33C2 35.2 3.8 37 6 37H40C42.2 37 44 35.2 44 33V12.5C44 10.3 42.2 8.5 40 8.5H33.5L31 4H15Z"
        fill="#FDE8C8"
        stroke="#13254A"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <rect x="2" y="16" width="42" height="14" fill="#77B9B2" stroke="#13254A" strokeWidth="2.2" />
      <circle cx="23" cy="23" r="8.2" fill="#FFFFFF" stroke="#13254A" strokeWidth="2.4" />
      <circle cx="23" cy="23" r="4.5" fill="#77B9B2" stroke="#13254A" strokeWidth="2" />
      <circle cx="36" cy="12.5" r="2" fill="#13254A" />
    </svg>
  );
}

function UploadPhotosTileIcon() {
  return (
    <svg width="40" height="36" viewBox="0 0 44 40" fill="none" aria-hidden="true">
      <rect
        x="3"
        y="4"
        width="38"
        height="32"
        rx="6"
        fill="#FFF5DB"
        stroke="#13254A"
        strokeWidth="2.4"
      />
      <circle cx="13.5" cy="13.5" r="3.6" fill="#F8BE2C" stroke="#13254A" strokeWidth="2" />
      <path
        d="M4.5 32.5L15 21.5L22.5 28L30.5 19L39.5 31.5V33C39.5 34.4 38.4 35.5 37 35.5H7C5.6 35.5 4.5 34.4 4.5 33V32.5Z"
        fill="#F8BE2C"
        stroke="#13254A"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function MemorialHub({ isLoggedIn, isAdmin, authorName }: MemorialHubProps) {
  const [closed, setClosed] = useState<boolean>(() => isMemorialClosed());
  const [photos, setPhotos] = useState<MemorialPhoto[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isGalleryOpen, setIsGalleryOpen] = useState(false);

  // Live camera capture modal state
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void loadMemorialPhotos().then(setPhotos);
    const onStorage = () => {
      setClosed(isMemorialClosed());
      void loadMemorialPhotos().then(setPhotos);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 3200);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  function stopCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }

  useEffect(() => {
    if (!isCameraOpen) {
      stopCamera();
      return;
    }
    let cancelled = false;
    setCameraError(null);

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Câmera não disponível neste navegador. Use o botão abaixo para enviar.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
      } catch {
        if (!cancelled) {
          setCameraError(
            'Não foi possível abrir a câmera. Permita o acesso ou use o botão abaixo.',
          );
        }
      }
    }

    void start();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [isCameraOpen]);

  async function handleCaptureFromCamera() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    const saved = await addMemorialPhoto({
      dataUrl,
      authorName: authorName || 'Visitante',
    });
    setPhotos((prev) => [saved, ...prev]);
    stopCamera();
    setIsCameraOpen(false);
    setFeedback('Foto adicionada ao memorial com sucesso!');
  }

  async function handleFilesSelected(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;

    let added = 0;
    const newItems: MemorialPhoto[] = [];
    for (const file of files) {
      if (!file.type.startsWith('image/')) continue;
      try {
        const dataUrl = await compressImageFileToDataUrl(file);
        const saved = await addMemorialPhoto({
          dataUrl,
          authorName: authorName || 'Visitante',
        });
        newItems.push(saved);
        added += 1;
      } catch {
        // Ignore invalid image file
      }
    }

    if (added > 0) {
      setPhotos((prev) => [...newItems, ...prev]);
      setFeedback(
        added === 1
          ? '1 foto adicionada ao memorial!'
          : `${added} fotos adicionadas ao memorial!`,
      );
      if (isCameraOpen) {
        stopCamera();
        setIsCameraOpen(false);
      }
    }
  }

  function handleToggleMemorialClosed(nextClosed: boolean) {
    if (!isAdmin) return;
    setMemorialClosed(nextClosed);
    setClosed(nextClosed);
    logActivity(
      authorName || 'ADM Nacional',
      'adm',
      nextClosed
        ? `Encerrou o Memorial da Tradição (${photos.length} fotos disponíveis para download).`
        : 'Reabriu o Memorial da Tradição para novas fotos.',
    );
  }

  function handleDownloadAllPhotos() {
    photos.forEach((photo, idx) => {
      window.setTimeout(() => {
        triggerDataUrlDownload(photo.dataUrl, `traditio-memoria-${idx + 1}.jpg`);
      }, idx * 220);
    });
    const cardUrl = generateNewYearCardDataUrl(authorName);
    if (cardUrl) {
      window.setTimeout(() => {
        triggerDataUrlDownload(cardUrl, 'traditio-feliz-ano-novo.png');
      }, photos.length * 220 + 180);
    }
  }

  function handleDownloadNewYearCard() {
    const cardUrl = generateNewYearCardDataUrl(authorName);
    if (cardUrl) {
      triggerDataUrlDownload(cardUrl, 'traditio-feliz-ano-novo.png');
    }
  }

  async function handleDeletePhoto(photoId: string) {
    if (!isAdmin) return;
    await deleteMemorialPhoto(photoId);
    setPhotos((prev) => prev.filter((p) => p.id !== photoId));
  }

  return (
    <div className="memorial-hub" aria-label="Memorial da Tradição">
      {/* Hidden file inputs */}
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/*"
        multiple
        className="memorial-hidden-input"
        onChange={handleFilesSelected}
      />
      <input
        ref={nativeCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="memorial-hidden-input"
        onChange={handleFilesSelected}
      />

      {/* Live Camera Capture Modal */}
      {isCameraOpen && (
        <div
          className="memorial-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Tirar foto para o memorial"
          onClick={() => setIsCameraOpen(false)}
        >
          <div className="memorial-modal" onClick={(e) => e.stopPropagation()}>
            <div className="memorial-modal-head">
              <span className="memorial-modal-title">TIRAR FOTO</span>
              <button
                type="button"
                className="memorial-modal-close"
                onClick={() => setIsCameraOpen(false)}
                aria-label="Fechar câmera"
              >
                ×
              </button>
            </div>

            <div className="memorial-camera-box">
              <video
                ref={videoRef}
                className="memorial-camera-video"
                playsInline
                muted
                autoPlay
              />
            </div>

            {cameraError && <p className="memorial-error-text">{cameraError}</p>}

            <div className="memorial-camera-actions">
              {!cameraError && (
                <button
                  type="button"
                  className="memorial-primary-btn"
                  onClick={handleCaptureFromCamera}
                >
                  Capturar Foto
                </button>
              )}
              <button
                type="button"
                className="memorial-secondary-btn"
                onClick={() => nativeCameraInputRef.current?.click()}
              >
                Usar câmera / galeria do aparelho
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Closed Memorial Gallery & Download Modal (Logged-in users) */}
      {isGalleryOpen && closed && isLoggedIn && (
        <div
          className="memorial-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Galeria do Memorial da Tradição"
          onClick={() => setIsGalleryOpen(false)}
        >
          <div
            className="memorial-modal memorial-modal--gallery"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="memorial-modal-head">
              <span className="memorial-modal-title">MEMORIAL DA TRADIÇÃO ({photos.length})</span>
              <button
                type="button"
                className="memorial-modal-close"
                onClick={() => setIsGalleryOpen(false)}
                aria-label="Fechar galeria"
              >
                ×
              </button>
            </div>

            <div className="memorial-gallery-actions">
              <button
                type="button"
                className="memorial-primary-btn"
                onClick={handleDownloadNewYearCard}
              >
                Baixar Cartão de Feliz Ano Novo
              </button>
              {photos.length > 0 && (
                <button
                  type="button"
                  className="memorial-secondary-btn"
                  onClick={handleDownloadAllPhotos}
                >
                  Baixar todas as fotos ({photos.length})
                </button>
              )}
            </div>

            {photos.length === 0 ? (
              <p className="memorial-empty-text">Nenhuma foto foi enviada neste memorial.</p>
            ) : (
              <div className="memorial-gallery-grid">
                {photos.map((photo, idx) => (
                  <div key={photo.id} className="memorial-photo-card">
                    <img
                      src={photo.dataUrl}
                      alt={`Memória ${idx + 1} por ${photo.authorName}`}
                      className="memorial-photo-img"
                    />
                    <div className="memorial-photo-bar">
                      <span className="memorial-photo-author">{photo.authorName}</span>
                      <div className="memorial-photo-btns">
                        <button
                          type="button"
                          className="memorial-photo-dl-btn"
                          onClick={() =>
                            triggerDataUrlDownload(photo.dataUrl, `traditio-memoria-${idx + 1}.jpg`)
                          }
                        >
                          Baixar
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            className="memorial-photo-del-btn"
                            onClick={() => handleDeletePhoto(photo.id)}
                            aria-label="Remover foto"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Centered Control Hub */}
      {!closed ? (
        <section className="memorial-card">
          <h2 className="memorial-title">Vamos criar Memórias</h2>
          <p className="memorial-subtitle">
            <MemorialCameraBadgeIcon />
            <span>Galeria Compartilhada do Projeto</span>
          </p>
          <p className="memorial-desc">
            Compartilhe fotos dos momentos do projeto com todos os participantes!
          </p>

          <div className="memorial-tiles">
            <button
              type="button"
              className="memorial-tile memorial-tile--camera"
              onClick={() => setIsCameraOpen(true)}
            >
              <TakePhotoTileIcon />
              <span className="memorial-tile-label">
                Tirar
                <br />
                Foto
              </span>
              <span className="memorial-tile-plus" aria-hidden="true">
                +
              </span>
            </button>

            <button
              type="button"
              className="memorial-tile memorial-tile--upload"
              onClick={() => uploadInputRef.current?.click()}
            >
              <UploadPhotosTileIcon />
              <span className="memorial-tile-label">
                Subir
                <br />
                Fotos
              </span>
              <span className="memorial-tile-plus" aria-hidden="true">
                +
              </span>
            </button>
          </div>

          {photos.length > 0 && (
            <p className="memorial-counter">
              {photos.length} {photos.length === 1 ? 'foto registrada' : 'fotos registradas'} no
              memorial
            </p>
          )}

          {feedback && (
            <p className="memorial-feedback" role="status">
              {feedback}
            </p>
          )}

          {isAdmin && (
            <button
              type="button"
              className="memorial-admin-btn"
              onClick={() => handleToggleMemorialClosed(true)}
            >
              Encerrar Memorial (Liberar Download)
            </button>
          )}
        </section>
      ) : (
        <section className="memorial-card memorial-card--closed">
          <span className="memorial-newyear-badge">✨ FELIZ ANO NOVO • TRADITIO ✨</span>
          <h2 className="memorial-title memorial-title--closed">Obrigado por participar!</h2>
          <p className="memorial-desc">
            O memorial da Tradição foi encerrado! Desejamos um Feliz Ano Novo repleto de alegria,
            união e novas conquistas. Muito obrigado por fazer parte desta história conosco!
          </p>

          {isLoggedIn ? (
            <div className="memorial-closed-actions">
              <button
                type="button"
                className="memorial-primary-btn"
                onClick={() => setIsGalleryOpen(true)}
              >
                Ver e Baixar Fotos ({photos.length})
              </button>
              <button
                type="button"
                className="memorial-secondary-btn"
                onClick={handleDownloadNewYearCard}
              >
                Baixar Mensagem de Feliz Ano Novo
              </button>
            </div>
          ) : (
            <p className="memorial-login-hint">
              Faça login na sua conta Traditio para baixar as fotos do memorial e o cartão de Feliz
              Ano Novo.
            </p>
          )}

          {isAdmin && (
            <button
              type="button"
              className="memorial-admin-btn memorial-admin-btn--reopen"
              onClick={() => handleToggleMemorialClosed(false)}
            >
              Reabrir Memorial (ADM)
            </button>
          )}
        </section>
      )}
    </div>
  );
}
