import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  downloadNewYearOfficialPdf,
  isMemorialClosed,
  loadMemorialPhotos,
  MEMORIAL_UPDATED_EVENT,
  triggerDataUrlDownload,
  type MemorialPhoto,
} from '../utils/memorialStore';

interface MemorialHubProps {
  isLoggedIn: boolean;
  isAdmin: boolean;
  authorName?: string;
  onOpenNutium: () => void;
  onOpenNutiumWithPhotos?: (photos: string[]) => void;
  onOpenAdminMemorial?: () => void;
}

function compressMemorialPhoto(
  file: File,
  maxDim = 1080,
  initialQuality = 0.75,
  maxChars = 240_000,
): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve(null);
    reader.onload = () => {
      const rawUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawUrl) {
        resolve(null);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(rawUrl.length <= maxChars ? rawUrl : null);
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        let q = initialQuality;
        let out = canvas.toDataURL('image/jpeg', q);
        while (out.length > maxChars && q > 0.35) {
          q -= 0.1;
          out = canvas.toDataURL('image/jpeg', q);
        }
        resolve(out);
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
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

function CutePlusIcon() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      className="memorial-tile-plus-svg"
      aria-hidden="true"
    >
      <path
        d="M12 4.5V19.5M4.5 12H19.5"
        stroke="#1B3261"
        strokeWidth="3.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function MemorialHub({
  isLoggedIn,
  isAdmin,
  authorName,
  onOpenNutium,
  onOpenNutiumWithPhotos,
  onOpenAdminMemorial,
}: MemorialHubProps) {
  const [closed, setClosed] = useState<boolean>(() => isMemorialClosed());
  const [photos, setPhotos] = useState<MemorialPhoto[]>([]);
  const [isGalleryOpen, setIsGalleryOpen] = useState(false);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  function handlePhotosPicked(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []).slice(0, 3);
    event.target.value = '';
    if (files.length === 0) return;

    void Promise.all(files.map((f) => compressMemorialPhoto(f))).then((results) => {
      const valid = results.filter((d): d is string => Boolean(d));
      if (valid.length === 0) return;
      if (onOpenNutiumWithPhotos) {
        onOpenNutiumWithPhotos(valid);
      } else {
        onOpenNutium();
      }
    });
  }

  useEffect(() => {
    const refresh = () => {
      setClosed(isMemorialClosed());
      void loadMemorialPhotos().then(setPhotos);
    };
    refresh();
    window.addEventListener(MEMORIAL_UPDATED_EVENT, refresh);
    window.addEventListener('traditio-nutium-updated', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(MEMORIAL_UPDATED_EVENT, refresh);
      window.removeEventListener('traditio-nutium-updated', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  function handleDownloadAllPhotos() {
    photos.forEach((photo, idx) => {
      window.setTimeout(() => {
        triggerDataUrlDownload(photo.dataUrl, `traditio-memoria-${idx + 1}.jpg`);
      }, idx * 220);
    });
    window.setTimeout(() => {
      void downloadNewYearOfficialPdf(authorName);
    }, photos.length * 220 + 180);
  }

  function handleDownloadNewYearCard() {
    void downloadNewYearOfficialPdf(authorName);
  }

  return (
    <div className="memorial-hub" aria-label="Memorial da Tradição">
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
                Baixar Comunicado Oficial (PDF A4)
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
              <p className="memorial-empty-text">Nenhuma foto selecionada para este memorial.</p>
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
                      <button
                        type="button"
                        className="memorial-photo-dl-btn"
                        onClick={() =>
                          triggerDataUrlDownload(photo.dataUrl, `traditio-memoria-${idx + 1}.jpg`)
                        }
                      >
                        Baixar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Content Directly on the Home Screen (No Modal Box Background) */}
      {!closed ? (
        <section className="memorial-plain">
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="memorial-hidden-input"
            onChange={handlePhotosPicked}
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            multiple
            className="memorial-hidden-input"
            onChange={handlePhotosPicked}
          />
          <h2 className="memorial-title">Vamos criar Memórias</h2>
          <p className="memorial-desc">
            Compartilhe fotos dos momentos da tradição com todos os participantes!
          </p>

          <div className="memorial-tiles">
            <button
              type="button"
              className="memorial-tile memorial-tile--camera"
              onClick={() => {
                if (isLoggedIn) {
                  cameraInputRef.current?.click();
                } else {
                  onOpenNutium();
                }
              }}
            >
              <TakePhotoTileIcon />
              <span className="memorial-tile-label">
                Tirar
                <br />
                Foto
              </span>
              <CutePlusIcon />
            </button>

            <button
              type="button"
              className="memorial-tile memorial-tile--upload"
              onClick={() => {
                if (isLoggedIn) {
                  galleryInputRef.current?.click();
                } else {
                  onOpenNutium();
                }
              }}
            >
              <UploadPhotosTileIcon />
              <span className="memorial-tile-label">
                Subir
                <br />
                Fotos
              </span>
              <CutePlusIcon />
            </button>
          </div>

          {photos.length > 0 && (
            <p className="memorial-counter">
              {photos.length} {photos.length === 1 ? 'foto registrada' : 'fotos registradas'} no
              memorial
            </p>
          )}
        </section>
      ) : (
        <section className="memorial-plain">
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
                Baixar Comunicado de Ano Novo (PDF A4)
              </button>
            </div>
          ) : (
            <p className="memorial-login-hint">
              Faça login na sua conta Traditio para baixar as fotos do memorial e o cartão de Feliz
              Ano Novo.
            </p>
          )}

          {isAdmin && onOpenAdminMemorial && (
            <button
              type="button"
              className="memorial-admin-btn memorial-admin-btn--reopen"
              onClick={onOpenAdminMemorial}
            >
              Gerenciar Memorial (ADM)
            </button>
          )}
        </section>
      )}
    </div>
  );
}
