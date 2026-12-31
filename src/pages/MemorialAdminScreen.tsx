import { useEffect, useState } from 'react';
import { logActivity } from '../utils/adminStore';
import { TRADITIO_CLOUD_SYNC_EVENT } from '../services/traditioFirestore';
import {
  deleteMemorialPhoto,
  isMemorialClosed,
  loadMemorialPhotos,
  MEMORIAL_UPDATED_EVENT,
  setMemorialClosed,
  type MemorialPhoto,
} from '../utils/memorialStore';

interface MemorialAdminScreenProps {
  adminName?: string;
  onClose: () => void;
}

type SourceFilter = 'all' | 'publicado' | 'destaque';

export function MemorialAdminScreen({ adminName, onClose }: MemorialAdminScreenProps) {
  const [photos, setPhotos] = useState<MemorialPhoto[]>([]);
  const [closed, setClosed] = useState<boolean>(() => isMemorialClosed());
  const [filter, setFilter] = useState<SourceFilter>('all');
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    const refresh = () => {
      setClosed(isMemorialClosed());
      void loadMemorialPhotos().then(setPhotos);
    };
    refresh();
    window.addEventListener(MEMORIAL_UPDATED_EVENT, refresh);
    window.addEventListener('traditio-nutium-updated', refresh);
    window.addEventListener(TRADITIO_CLOUD_SYNC_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(MEMORIAL_UPDATED_EVENT, refresh);
      window.removeEventListener('traditio-nutium-updated', refresh);
      window.removeEventListener(TRADITIO_CLOUD_SYNC_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  useEffect(() => {
    if (!feedback) return;
    const t = window.setTimeout(() => setFeedback(null), 3000);
    return () => window.clearTimeout(t);
  }, [feedback]);

  async function handleRemoveFromMemorial(photo: MemorialPhoto) {
    await deleteMemorialPhoto(photo.id);
    setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
    logActivity(
      adminName || 'ADM Nacional',
      'adm',
      `Removeu uma foto de ${photo.authorName} da curadoria do Memorial (mantida no Nutium).`,
    );
    setFeedback('Imagem removida do Memorial. Ela continua intacta no Nutium do usuário.');
  }

  function handleToggleDownloadRelease() {
    const nextClosed = !closed;
    setMemorialClosed(nextClosed);
    setClosed(nextClosed);
    logActivity(
      adminName || 'ADM Nacional',
      'adm',
      nextClosed
        ? `Liberou o download do Memorial da Tradição (${photos.length} fotos aprovadas).`
        : 'Reabriu o Memorial da Tradição para curadoria.',
    );
    setFeedback(
      nextClosed
        ? `Download liberado para usuários com login (${photos.length} fotos aprovadas)!`
        : 'Memorial reaberto. O download foi pausado até nova liberação.',
    );
  }

  const pubCount = photos.filter((p) => (p.source ?? 'publicado') === 'publicado').length;
  const destCount = photos.filter((p) => p.source === 'destaque').length;

  const visiblePhotos = photos.filter((p) => {
    if (filter === 'all') return true;
    if (filter === 'destaque') return p.source === 'destaque';
    return (p.source ?? 'publicado') === 'publicado';
  });

  return (
    <main className="memorial-adm-screen" aria-label="Curadoria do Memorial (ADM)">
      <header className="memorial-adm-header">
        <button
          type="button"
          className="memorial-adm-back-btn"
          onClick={onClose}
          aria-label="Voltar"
        >
          ← Voltar
        </button>
        <div className="memorial-adm-head-text">
          <h1 className="memorial-adm-title">MEMORIAL ADM</h1>
          <span
            className={`memorial-adm-status ${
              closed ? 'memorial-adm-status--released' : 'memorial-adm-status--open'
            }`}
          >
            {closed ? 'Download Liberado' : 'Em Curadoria'}
          </span>
        </div>
      </header>

      <div className="memorial-adm-body">
        <div className="memorial-adm-summary-card">
          <p className="memorial-adm-summary-text">
            Todas as fotos enviadas em <strong>Publicados</strong> e <strong>Destaques</strong> do
            Nutium aparecem aqui. Remover uma imagem daqui <strong>não</strong> a apaga do Nutium
            do usuário — apenas define o que ficará disponível para download.
          </p>

          <button
            type="button"
            className={`memorial-adm-release-btn ${
              closed ? 'memorial-adm-release-btn--reopen' : ''
            }`}
            onClick={handleToggleDownloadRelease}
          >
            {closed
              ? 'Pausar Download / Reabrir Memorial'
              : `Encerrar e Liberar Download (${photos.length})`}
          </button>
        </div>

        {feedback && (
          <div className="memorial-adm-feedback" role="status">
            {feedback}
          </div>
        )}

        <div className="memorial-adm-tabs" role="tablist" aria-label="Filtrar imagens do memorial">
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'all'}
            className={`memorial-adm-tab ${filter === 'all' ? 'memorial-adm-tab--active' : ''}`}
            onClick={() => setFilter('all')}
          >
            Todas ({photos.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'publicado'}
            className={`memorial-adm-tab ${
              filter === 'publicado' ? 'memorial-adm-tab--active' : ''
            }`}
            onClick={() => setFilter('publicado')}
          >
            Publicados ({pubCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'destaque'}
            className={`memorial-adm-tab ${
              filter === 'destaque' ? 'memorial-adm-tab--active' : ''
            }`}
            onClick={() => setFilter('destaque')}
          >
            Destaques ({destCount})
          </button>
        </div>

        {visiblePhotos.length === 0 ? (
          <div className="memorial-adm-empty">
            Nenhuma imagem encontrada nesta categoria ainda. As imagens postadas no Nutium em
            Publicados e Destaques aparecerão aqui automaticamente.
          </div>
        ) : (
          <div className="memorial-adm-grid">
            {visiblePhotos.map((photo, idx) => (
              <article key={photo.id} className="memorial-adm-card">
                <div className="memorial-adm-img-wrap">
                  <img
                    src={photo.dataUrl}
                    alt={`Imagem ${idx + 1} de ${photo.authorName}`}
                    className="memorial-adm-img"
                  />
                  <span className="memorial-adm-source-pill">
                    {photo.source === 'destaque' ? 'Destaque' : 'Publicado'}
                  </span>
                </div>

                <div className="memorial-adm-card-foot">
                  <div className="memorial-adm-meta">
                    <span className="memorial-adm-author">{photo.authorName}</span>
                    <span className="memorial-adm-date">
                      {new Date(photo.createdAt).toLocaleDateString('pt-BR')}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="memorial-adm-del-btn"
                    onClick={() => handleRemoveFromMemorial(photo)}
                  >
                    Excluir
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
