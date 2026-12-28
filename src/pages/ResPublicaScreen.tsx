import { useRef, useState } from 'react';
import {
  createParliamentBill,
  deleteParliamentBill,
  isParliamentMemberRole,
  isPrimeMinisterRole,
  loadParliamentBills,
  type ParliamentBill,
} from '../utils/parliamentStore';
import { loadManagedUsers, logActivity } from '../utils/adminStore';
import { ParliamentPlenaryScreen } from './ParliamentPlenaryScreen';
import { PoliticalPartiesScreen } from './PoliticalPartiesScreen';

interface ResPublicaScreenProps {
  currentUser?: {
    id: string;
    fullName: string;
    role?: string;
    registrationNumber?: string;
  };
  isAdmin?: boolean;
  onClose: () => void;
}

type ResPublicaSection = 'parlamento' | 'eleicoes' | 'resultados' | 'filiacao';
type ParlamentoSubSection = 'acessar' | 'historico' | 'pautas' | 'sugerir';

const RES_PUBLICA_ITEMS: {
  id: ResPublicaSection;
  label: string;
  imageSrc: string;
}[] = [
  { id: 'parlamento', label: 'Parlamento', imageSrc: '/respublica/parlamento.png' },
  { id: 'eleicoes', label: 'Eleições', imageSrc: '/respublica/eleicoes.png' },
  { id: 'resultados', label: 'Resultados', imageSrc: '/respublica/resultados.png' },
  { id: 'filiacao', label: 'Filiação', imageSrc: '/respublica/filiacao.png' },
];

const BILL_MAX_CHARS = 600;

function ParlTitleBuildingIcon() {
  return (
    <svg width="34" height="32" viewBox="0 0 36 34" fill="none" aria-hidden="true">
      <path d="M18 3V8" stroke="#1D2E4A" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M18 3.5H23.5L22 6H18" fill="#6E7EDA" stroke="#1D2E4A" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M6 15L18 8.5L30 15H6Z" fill="#DCE6F5" stroke="#1D2E4A" strokeWidth="1.7" strokeLinejoin="round" />
      <rect x="8" y="15" width="20" height="12" fill="#FFFFFF" stroke="#1D2E4A" strokeWidth="1.7" />
      <line x1="12" y1="15" x2="12" y2="27" stroke="#1D2E4A" strokeWidth="1.6" />
      <line x1="16" y1="15" x2="16" y2="27" stroke="#1D2E4A" strokeWidth="1.6" />
      <line x1="20" y1="15" x2="20" y2="27" stroke="#1D2E4A" strokeWidth="1.6" />
      <line x1="24" y1="15" x2="24" y2="27" stroke="#1D2E4A" strokeWidth="1.6" />
      <rect x="5" y="27" width="26" height="3.2" rx="1" fill="#DCE6F5" stroke="#1D2E4A" strokeWidth="1.6" />
    </svg>
  );
}

function ParlAccessIcon() {
  return (
    <svg width="44" height="44" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <rect x="17" y="4" width="14" height="8" rx="2.5" fill="#FFFFFF" stroke="#1D2E4A" strokeWidth="1.5" />
      <circle cx="21" cy="8" r="1" fill="#1D2E4A" />
      <circle cx="24" cy="8" r="1" fill="#1D2E4A" />
      <circle cx="27" cy="8" r="1" fill="#1D2E4A" />
      <rect x="7" y="10" width="11" height="7" rx="2" fill="#7AD4B6" stroke="#1D2E4A" strokeWidth="1.4" />
      <rect x="30" y="10" width="11" height="7" rx="2" fill="#F8C846" stroke="#1D2E4A" strokeWidth="1.4" />
      <ellipse cx="24" cy="31" rx="13" ry="6.5" fill="#7DA8E8" stroke="#1D2E4A" strokeWidth="1.6" />
      <circle cx="24" cy="21" r="3" fill="#F6C89F" stroke="#1D2E4A" strokeWidth="1.4" />
      <circle cx="11" cy="26" r="2.7" fill="#F6C89F" stroke="#1D2E4A" strokeWidth="1.4" />
      <circle cx="37" cy="26" r="2.7" fill="#D59A6F" stroke="#1D2E4A" strokeWidth="1.4" />
      <circle cx="15" cy="37" r="3" fill="#F6C89F" stroke="#1D2E4A" strokeWidth="1.4" />
      <circle cx="24" cy="39" r="3" fill="#E8B48A" stroke="#1D2E4A" strokeWidth="1.4" />
      <circle cx="33" cy="37" r="3" fill="#F6C89F" stroke="#1D2E4A" strokeWidth="1.4" />
      <path d="M10 43C10 40.5 12.2 39.5 15 39.5C17.8 39.5 20 40.5 20 43" fill="#DCE6F5" stroke="#1D2E4A" strokeWidth="1.4" />
      <path d="M19 44.5C19 42 21.2 41 24 41C26.8 41 29 42 29 44.5" fill="#F8D98C" stroke="#1D2E4A" strokeWidth="1.4" />
      <path d="M28 43C28 40.5 30.2 39.5 33 39.5C35.8 39.5 38 40.5 38 43" fill="#B5D8F6" stroke="#1D2E4A" strokeWidth="1.4" />
    </svg>
  );
}

function ParlVotesIcon() {
  return (
    <svg width="42" height="42" viewBox="0 0 46 46" fill="none" aria-hidden="true">
      <rect x="16" y="6" width="13" height="12" rx="1.8" fill="#FFFFFF" stroke="#1D2E4A" strokeWidth="1.7" />
      <path d="M19.8 11.8L22 14L25.8 9.8" stroke="#1D2E4A" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10 18L13.5 14H31.5L35 18H10Z" fill="#C4DCF8" stroke="#1D2E4A" strokeWidth="1.7" strokeLinejoin="round" />
      <rect x="10" y="18" width="25" height="17" rx="2" fill="#9BC3F2" stroke="#1D2E4A" strokeWidth="1.7" />
      <path d="M18.5 26.5L21.5 29.5L27 23.5" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="29" y="25" width="11" height="14" rx="1.8" fill="#FFFFFF" stroke="#1D2E4A" strokeWidth="1.6" />
      <line x1="31.5" y1="29" x2="37.5" y2="29" stroke="#6E7EDA" strokeWidth="1.5" strokeLinecap="round" />
      <line x1="31.5" y1="32.5" x2="37.5" y2="32.5" stroke="#6E7EDA" strokeWidth="1.5" strokeLinecap="round" />
      <line x1="31.5" y1="36" x2="35.5" y2="36" stroke="#6E7EDA" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function ParlAgendaIcon() {
  return (
    <svg width="42" height="42" viewBox="0 0 46 46" fill="none" aria-hidden="true">
      <rect x="10" y="9" width="26" height="31" rx="3.5" fill="#9AD8CE" stroke="#1D2E4A" strokeWidth="1.7" />
      <rect x="13.5" y="13" width="19" height="23.5" rx="1.5" fill="#FFFFFF" stroke="#1D2E4A" strokeWidth="1.5" />
      <rect x="17.5" y="6.5" width="11" height="5.5" rx="2.5" fill="#DCE6F5" stroke="#1D2E4A" strokeWidth="1.6" />
      <circle cx="17.5" cy="19" r="1.7" fill="#F8C846" stroke="#1D2E4A" strokeWidth="1" />
      <line x1="21.5" y1="19" x2="29.5" y2="19" stroke="#8FA3BF" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M16 24.8L17.4 26.2L20 23.4" stroke="#1B9E77" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <line x1="21.5" y1="25" x2="29.5" y2="25" stroke="#8FA3BF" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="17.5" cy="31" r="1.7" fill="#F8C846" stroke="#1D2E4A" strokeWidth="1" />
      <line x1="21.5" y1="31" x2="29.5" y2="31" stroke="#8FA3BF" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function ParlSuggestIcon() {
  return (
    <svg width="42" height="42" viewBox="0 0 46 46" fill="none" aria-hidden="true">
      <path
        d="M8 14C8 11.8 9.8 10 12 10H31C33.2 10 35 11.8 35 14V28C35 30.2 33.2 32 31 32H19L12.5 37.5V32H12C9.8 32 8 30.2 8 28V14Z"
        fill="#FFF8DF"
        stroke="#1D2E4A"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <circle cx="21.5" cy="18.5" r="5.5" fill="#F8C846" stroke="#1D2E4A" strokeWidth="1.6" />
      <rect x="19" y="24" width="5" height="3.5" rx="1" fill="#DCE6F5" stroke="#1D2E4A" strokeWidth="1.5" />
      <line x1="21.5" y1="9.5" x2="21.5" y2="6.5" stroke="#E5A91F" strokeWidth="1.7" strokeLinecap="round" />
      <path
        d="M30 25L37.5 17.5L40.5 20.5L33 28L28.8 29.2L30 25Z"
        fill="#F6A25E"
        stroke="#1D2E4A"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ParlLogoutIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M14 7V5.5C14 4.4 13.1 3.5 12 3.5H6.5C5.4 3.5 4.5 4.4 4.5 5.5V18.5C4.5 19.6 5.4 20.5 6.5 20.5H12C13.1 20.5 14 19.6 14 18.5V17"
        stroke="#1D2E4A"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M10 12H19.5M19.5 12L16.2 8.7M19.5 12L16.2 15.3"
        stroke="#1D2E4A"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ResPublicaScreen({
  currentUser,
  isAdmin = false,
  onClose,
}: ResPublicaScreenProps) {
  const [activeSection, setActiveSection] = useState<ResPublicaSection | null>(null);
  const [parlamentoSub, setParlamentoSub] = useState<ParlamentoSubSection | null>(null);
  const [plenaryInitialBillId, setPlenaryInitialBillId] = useState<string | null>(null);
  const [bills, setBills] = useState<ParliamentBill[]>(() => loadParliamentBills());
  const [selectedHistoryBill, setSelectedHistoryBill] = useState<ParliamentBill | null>(null);
  const lastHistoryTapRef = useRef<{ id: string; time: number }>({ id: '', time: 0 });

  // Sugerir Pauta form state
  const [billTitle, setBillTitle] = useState('');
  const [billDesc, setBillDesc] = useState('');
  const [billFeedback, setBillFeedback] = useState<string | null>(null);

  const canAccessParliament = isParliamentMemberRole(currentUser?.role);

  function refreshBills() {
    setBills(loadParliamentBills());
  }

  function handleDeleteHistoryBill(bill: ParliamentBill) {
    if (!isAdmin) return;
    const next = deleteParliamentBill(bill.id);
    setBills(next);
    if (selectedHistoryBill?.id === bill.id) {
      setSelectedHistoryBill(null);
    }
    logActivity(
      currentUser?.fullName || 'ADM Nacional',
      'adm',
      `Apagou a pauta ${bill.code} (${bill.title}) do Histórico de Votações.`,
    );
  }

  function handleHistoryCardTap(bill: ParliamentBill) {
    const now = Date.now();
    if (lastHistoryTapRef.current.id === bill.id && now - lastHistoryTapRef.current.time <= 380) {
      lastHistoryTapRef.current = { id: '', time: 0 };
      setSelectedHistoryBill(bill);
      return;
    }
    lastHistoryTapRef.current = { id: bill.id, time: now };
  }

  function getIdentifiedVotes(bill: ParliamentBill): { id: string; name: string; role: string; vote: 'yes' | 'no' }[] {
    const users = loadManagedUsers();
    const userMap = new Map(users.map((u) => [u.id, u]));
    return Object.entries(bill.votes).map(([voterId, vote]) => {
      const saved = bill.voteRecords?.[voterId];
      if (saved) {
        return { id: voterId, name: saved.name, role: saved.role, vote };
      }
      const u = userMap.get(voterId);
      if (u) {
        return {
          id: voterId,
          name: u.fullName,
          role: isPrimeMinisterRole(u.role) ? 'Primeiro Ministro' : 'Parlamentar',
          vote,
        };
      }
      const fallbackName = voterId.startsWith('sim-parl-')
        ? `Parlamentar ${voterId.replace('sim-parl-', '')}`
        : 'Parlamentar';
      return { id: voterId, name: fallbackName, role: 'Parlamentar', vote };
    });
  }

  function handleSubmitBill() {
    if (!billTitle.trim()) {
      setBillFeedback('Informe um nome/título para a pauta.');
      return;
    }
    if (!billDesc.trim()) {
      setBillFeedback('Escreva o texto completo da pauta.');
      return;
    }
    const created = createParliamentBill({
      title: billTitle,
      description: billDesc,
      authorId: currentUser?.id || 'guest',
      authorName: currentUser?.fullName || 'Visitante',
      isAuthorParliamentarian: canAccessParliament,
    });
    logActivity(
      canAccessParliament ? currentUser?.fullName || 'Parlamentar' : 'Anônimo',
      'adm',
      `Sugeriu pauta ${created.code}: "${created.title}".`,
    );
    setBillTitle('');
    setBillDesc('');
    setBillFeedback(`Pauta ${created.code} registrada com sucesso e enviada para a fila!`);
    refreshBills();
  }

  // Full-screen Partidos Políticos (Filiação)
  if (activeSection === 'filiacao') {
    return (
      <PoliticalPartiesScreen
        currentUser={currentUser}
        isAdmin={isAdmin}
        onExit={() => setActiveSection(null)}
      />
    );
  }

  // Full-screen Sessão Plenária (only Parlamentar / Primeiro Ministro(a))
  if (activeSection === 'parlamento' && parlamentoSub === 'acessar' && canAccessParliament) {
    return (
      <ParliamentPlenaryScreen
        currentUserId={currentUser?.id || 'me'}
        currentUserName={currentUser?.fullName || 'Parlamentar'}
        currentUserRole={currentUser?.role}
        initialBillId={plenaryInitialBillId}
        onExit={() => {
          setPlenaryInitialBillId(null);
          setParlamentoSub(null);
          refreshBills();
        }}
      />
    );
  }

  if (activeSection === 'parlamento') {
    const historyBills = bills.filter(
      (b) =>
        b.status === 'approved' ||
        b.status === 'rejected' ||
        b.status === 'approved_by_justice',
    );
    const pendingBills = bills.filter((b) => b.status === 'pending' || b.status === 'voting');

    return (
      <main className="parlamento-screen" aria-label="Parlamento de Traditio">
        {!parlamentoSub && (
          <div className="parlamento-hero">
            <p className="parlamento-welcome">BEM-VINDO AO</p>
            <h1 className="parlamento-title">
              PARLAMENTO DE
              <span className="parlamento-title-line">
                TRADITIO <ParlTitleBuildingIcon />
              </span>
            </h1>
            <img
              src="/respublica/parlamento-hero.png"
              alt="Ilustração do Parlamento de Traditio"
              className="parlamento-hero-img"
              draggable={false}
            />
          </div>
        )}

        {parlamentoSub === 'historico' ? (
          <div className="parlamento-page-wrap">
            {selectedHistoryBill && (
              <div
                className="plenary-modal-backdrop"
                role="dialog"
                aria-modal="true"
                aria-label={`Detalhes da pauta ${selectedHistoryBill.code}`}
                onClick={() => setSelectedHistoryBill(null)}
              >
                <div className="plenary-modal" onClick={(e) => e.stopPropagation()}>
                  <div className="plenary-modal-head">
                    <span className="plenary-modal-code">{selectedHistoryBill.code}</span>
                    <button
                      type="button"
                      className="plenary-modal-close"
                      onClick={() => setSelectedHistoryBill(null)}
                      aria-label="Fechar"
                    >
                      ×
                    </button>
                  </div>
                  <h3 className="plenary-modal-title">{selectedHistoryBill.title}</h3>
                  <p className="plenary-modal-author">
                    Proposta por:{' '}
                    <strong>
                      {selectedHistoryBill.isAuthorParliamentarian
                        ? selectedHistoryBill.authorName
                        : 'Anônimo'}
                    </strong>
                  </p>
                  <p className="plenary-modal-text">{selectedHistoryBill.description}</p>

                  <div className="parlamento-history-votes">
                    <h4 className="parlamento-history-votes-heading">Votos dos Parlamentares</h4>
                    {getIdentifiedVotes(selectedHistoryBill).length === 0 ? (
                      <p className="parlamento-empty">Nenhum voto registrado nesta pauta.</p>
                    ) : (
                      getIdentifiedVotes(selectedHistoryBill).map((entry) => (
                        <div key={entry.id} className="parlamento-history-vote-row">
                          <div className="parlamento-history-vote-person">
                            <span className="parlamento-history-vote-name">{entry.name}</span>
                            <span className="parlamento-history-vote-role">{entry.role}</span>
                          </div>
                          <span
                            className={`parlamento-bill-badge ${
                              entry.vote === 'yes'
                                ? 'parlamento-bill-badge--green'
                                : 'parlamento-bill-badge--red'
                            }`}
                          >
                            {entry.vote === 'yes' ? 'Aprovou' : 'Reprovou'}
                          </span>
                        </div>
                      ))
                    )}
                  </div>

                  {isAdmin && (
                    <button
                      type="button"
                      className="plenary-menu-action plenary-menu-action--danger"
                      onClick={() => handleDeleteHistoryBill(selectedHistoryBill)}
                    >
                      Apagar pauta do histórico
                    </button>
                  )}
                </div>
              </div>
            )}

            <h2 className="parlamento-page-title">Histórico de Votações</h2>
            <div className="parlamento-cards-scroll">
              {historyBills.length === 0 ? (
                <p className="parlamento-empty">
                  Nenhuma votação parlamentar concluída ainda.
                </p>
              ) : (
                historyBills.map((b) => {
                  const voteEntries = Object.values(b.votes);
                  const yes = voteEntries.filter((v) => v === 'yes').length;
                  const total = voteEntries.length;
                  return (
                    <article
                      key={b.id}
                      className="parlamento-bill-item parlamento-bill-item--interactive"
                      onClick={() => handleHistoryCardTap(b)}
                      onDoubleClick={() => setSelectedHistoryBill(b)}
                      role="button"
                      tabIndex={0}
                      aria-label={`Pauta ${b.code} (clique duas vezes para ver texto completo e votos)`}
                    >
                      <div className="parlamento-bill-item-head">
                        <span className="parlamento-bill-item-code">{b.code}</span>
                        <span
                          className={`parlamento-bill-badge ${
                            b.status === 'approved_by_justice' || b.status === 'approved'
                              ? 'parlamento-bill-badge--green'
                              : 'parlamento-bill-badge--red'
                          }`}
                        >
                          {b.status === 'approved_by_justice'
                            ? 'Aprovado pela Justiça'
                            : b.vetoed
                              ? 'Vetada'
                              : b.status === 'approved'
                                ? `Aprovada (${yes}/${total})`
                                : `Rejeitada (${yes}/${total})`}
                        </span>
                      </div>
                      <h3 className="parlamento-bill-item-title">{b.title}</h3>
                      <p className="parlamento-bill-item-author">
                        Proposta por:{' '}
                        <strong>{b.isAuthorParliamentarian ? b.authorName : 'Anônimo'}</strong>
                      </p>
                      <p className="parlamento-bill-item-desc">{b.description}</p>
                      <div className="parlamento-history-footer">
                        <p className="parlamento-history-hint">
                          Clique 2× para ver o texto completo e os votos
                        </p>
                        {isAdmin && (
                          <button
                            type="button"
                            className="parlamento-delete-bill-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteHistoryBill(b);
                            }}
                            onDoubleClick={(e) => e.stopPropagation()}
                          >
                            Apagar
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })
              )}
            </div>
            <button
              type="button"
              className="parlamento-exit-btn"
              onClick={() => setParlamentoSub(null)}
            >
              <ParlLogoutIcon />
              <span>Voltar ao Parlamento</span>
            </button>
          </div>
        ) : parlamentoSub === 'pautas' ? (
          <div className="parlamento-page-wrap">
            <h2 className="parlamento-page-title">Conferir Pautas</h2>
            <div className="parlamento-cards-scroll">
              {pendingBills.length === 0 ? (
                <p className="parlamento-empty">
                  Nenhuma pauta aguardando votação no momento.
                </p>
              ) : (
                pendingBills.map((b) => (
                  <article key={b.id} className="parlamento-bill-item">
                    <div className="parlamento-bill-item-head">
                      <span className="parlamento-bill-item-code">{b.code}</span>
                      <span className="parlamento-bill-badge parlamento-bill-badge--blue">
                        {b.status === 'voting' ? 'Em votação' : 'Aguardando votação'}
                      </span>
                    </div>
                    <h3 className="parlamento-bill-item-title">{b.title}</h3>
                    <p className="parlamento-bill-item-author">
                      Autor:{' '}
                      <strong>{b.isAuthorParliamentarian ? b.authorName : 'Anônimo'}</strong>
                    </p>
                    <p className="parlamento-bill-item-desc">{b.description}</p>
                    {canAccessParliament && (
                      <button
                        type="button"
                        className="parlamento-open-plenary-btn"
                        onClick={() => {
                          setPlenaryInitialBillId(b.id);
                          setParlamentoSub('acessar');
                        }}
                      >
                        Abrir na Plenária
                      </button>
                    )}
                  </article>
                ))
              )}
            </div>
            <button
              type="button"
              className="parlamento-exit-btn"
              onClick={() => setParlamentoSub(null)}
            >
              <ParlLogoutIcon />
              <span>Voltar ao Parlamento</span>
            </button>
          </div>
        ) : parlamentoSub === 'sugerir' ? (
          <div className="parlamento-page-wrap">
            <h2 className="parlamento-page-title">Sugerir Pauta</h2>
            <div className="parlamento-suggest-form">
              <label className="parlamento-form-field">
                <span>Nome / Título da Pauta</span>
                <input
                  type="text"
                  className="parlamento-form-input"
                  maxLength={90}
                  value={billTitle}
                  onChange={(e) => {
                    setBillTitle(e.target.value);
                    if (billFeedback) setBillFeedback(null);
                  }}
                  placeholder="Ex: Reforma das Regras de Cidadania"
                />
              </label>

              <label className="parlamento-form-field parlamento-form-field--grow">
                <span>Texto da Pauta (até {BILL_MAX_CHARS} caracteres)</span>
                <textarea
                  className="parlamento-form-textarea"
                  maxLength={BILL_MAX_CHARS}
                  value={billDesc}
                  onChange={(e) => {
                    setBillDesc(e.target.value.slice(0, BILL_MAX_CHARS));
                    if (billFeedback) setBillFeedback(null);
                  }}
                  placeholder="Descreva sua proposta para votação no Parlamento..."
                />
                <span className="parlamento-char-counter">
                  {billDesc.length}/{BILL_MAX_CHARS} caracteres
                </span>
              </label>

              <p className="parlamento-privacy-note">
                {canAccessParliament
                  ? `Sua pauta será identificada com seu nome (${currentUser?.fullName}).`
                  : 'Sua pauta será registrada como Anônimo para votação dos parlamentares.'}
              </p>

              {billFeedback && (
                <p className="parlamento-feedback" role="status">
                  {billFeedback}
                </p>
              )}

              <button
                type="button"
                className="parlamento-submit-bill-btn"
                onClick={handleSubmitBill}
              >
                Enviar Pauta
              </button>
            </div>

            <button
              type="button"
              className="parlamento-exit-btn"
              onClick={() => {
                setBillFeedback(null);
                setParlamentoSub(null);
              }}
            >
              <ParlLogoutIcon />
              <span>Voltar ao Parlamento</span>
            </button>
          </div>
        ) : (
          <div className="parlamento-actions-wrap">
            <nav className="parlamento-btn-list" aria-label="Opções do Parlamento">
              {canAccessParliament && (
                <button
                  type="button"
                  className="parlamento-btn parlamento-btn--primary"
                  onClick={() => {
                    refreshBills();
                    setPlenaryInitialBillId(null);
                    setParlamentoSub('acessar');
                  }}
                >
                  <span className="parlamento-btn-icon">
                    <ParlAccessIcon />
                  </span>
                  <span className="parlamento-btn-label parlamento-btn-label--primary">
                    ACESSAR PARLAMENTO
                  </span>
                  <span className="parlamento-btn-arrow" aria-hidden="true">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                      <path
                        d="M5 12H19M19 12L13 6M19 12L13 18"
                        stroke="#FFFFFF"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                </button>
              )}

              <button
                type="button"
                className="parlamento-btn parlamento-btn--blue"
                onClick={() => {
                  refreshBills();
                  setParlamentoSub('historico');
                }}
              >
                <span className="parlamento-btn-icon">
                  <ParlVotesIcon />
                </span>
                <span className="parlamento-btn-label">Histórico de Votações</span>
                <span className="parlamento-btn-chevron" aria-hidden="true">
                  ›
                </span>
              </button>

              <button
                type="button"
                className="parlamento-btn parlamento-btn--mint"
                onClick={() => {
                  refreshBills();
                  setParlamentoSub('pautas');
                }}
              >
                <span className="parlamento-btn-icon">
                  <ParlAgendaIcon />
                </span>
                <span className="parlamento-btn-label">Conferir Pautas</span>
                <span className="parlamento-btn-chevron" aria-hidden="true">
                  ›
                </span>
              </button>

              <button
                type="button"
                className="parlamento-btn parlamento-btn--yellow"
                onClick={() => {
                  setBillFeedback(null);
                  setParlamentoSub('sugerir');
                }}
              >
                <span className="parlamento-btn-icon">
                  <ParlSuggestIcon />
                </span>
                <span className="parlamento-btn-label">Sugerir Pauta</span>
                <span className="parlamento-btn-chevron" aria-hidden="true">
                  ›
                </span>
              </button>
            </nav>

            <button
              type="button"
              className="parlamento-exit-btn"
              onClick={() => {
                setParlamentoSub(null);
                setActiveSection(null);
              }}
            >
              <ParlLogoutIcon />
              <span>Sair</span>
            </button>
          </div>
        )}
      </main>
    );
  }

  const activeItem = RES_PUBLICA_ITEMS.find((item) => item.id === activeSection) ?? null;

  return (
    <main className="respublica-screen" aria-label="Res Publica">
      {/* Top header area aligned with bg.png blue banner */}
      <div className="respublica-header-spacer" aria-hidden="true" />

      <div className="respublica-body">
        {activeItem ? (
          <div className="respublica-section-view">
            <h1 className="respublica-section-heading">{activeItem.label}</h1>
            <p className="respublica-section-placeholder">
              Esta seção de {activeItem.label} estará disponível em breve.
            </p>
            <button
              type="button"
              className="respublica-back-btn"
              onClick={() => setActiveSection(null)}
            >
              Voltar para Res Publica
            </button>
          </div>
        ) : (
          <nav className="respublica-menu" aria-label="Opções de Res Publica">
            {RES_PUBLICA_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="respublica-menu-btn"
                onClick={() => setActiveSection(item.id)}
                aria-label={item.label}
              >
                <img
                  src={item.imageSrc}
                  alt={item.label}
                  className="respublica-menu-btn-img"
                  draggable={false}
                />
              </button>
            ))}
          </nav>
        )}

        <button type="button" className="respublica-exit-btn" onClick={onClose}>
          SAIR
        </button>
      </div>
    </main>
  );
}
