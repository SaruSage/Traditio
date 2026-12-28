import { useState } from 'react';
import { logActivity } from '../utils/adminStore';
import {
  createPoliticalParty,
  deletePoliticalParty,
  findUserParty,
  formatNR,
  isPartyPresident,
  joinPoliticalParty,
  leavePoliticalParty,
  loadParties,
  normalizeNR,
  togglePartyAdminBlock,
  transferPartyPresidency,
  type PoliticalParty,
} from '../utils/partiesStore';

interface PoliticalPartiesScreenProps {
  currentUser?: {
    id: string;
    fullName: string;
    registrationNumber?: string;
  };
  isAdmin?: boolean;
  onExit: () => void;
}

const FLAG_PALETTES = [
  { main: '#16B5BE', shade: '#109C7F', pole: '#2259D8', star: '#FFD53D' },
  { main: '#2563EB', shade: '#1D4ED8', pole: '#1E3A8A', star: '#FDE047' },
  { main: '#10B981', shade: '#059669', pole: '#065F46', star: '#FEF08A' },
  { main: '#F59E0B', shade: '#D97706', pole: '#92400E', star: '#FFFFFF' },
  { main: '#7C3AED', shade: '#6D28D9', pole: '#4C1D95', star: '#FDE047' },
];

function HeaderFlagIcon() {
  return (
    <svg width="34" height="34" viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <path
        d="M14 23V8.5C14 8.5 18 7 21 8.5C24 10 27 8.5 27 8.5V18.5C27 18.5 24 20 21 18.5C18 17 14 18.5 14 18.5"
        fill="#1E3578"
        stroke="#1E3578"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <line x1="14" y1="8.5" x2="14" y2="27" stroke="#1E3578" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="6" y="25" width="24" height="5" rx="2.2" stroke="#1E3578" strokeWidth="2.2" />
    </svg>
  );
}

function UnaffiliatedCardIllustration() {
  return (
    <svg width="104" height="78" viewBox="0 0 116 86" fill="none" aria-hidden="true">
      <g transform="rotate(-6 58 43)">
        <rect x="10" y="10" width="96" height="64" rx="11" fill="#E8EEF6" />
        <path d="M10 21C10 14.9249 14.9249 10 21 10H95C101.075 10 106 14.9249 106 21V24H10V21Z" fill="#6395F8" />
        {/* Red ribbon under seal */}
        <path d="M32 52L27 65L35 61L39 65L38 52" fill="#EF5D60" />
        <path d="M40 52L45 65L37 61L33 65L34 52" fill="#E0484B" />
        {/* Yellow scalloped seal */}
        <circle cx="36" cy="44" r="13" fill="#FFD34E" />
        <circle cx="32" cy="42" r="1.4" fill="#9A6B12" />
        <circle cx="40" cy="42" r="1.4" fill="#9A6B12" />
        <path d="M32.5 46.5C33.8 48.2 38.2 48.2 39.5 46.5" stroke="#9A6B12" strokeWidth="1.6" strokeLinecap="round" />
        {/* Text placeholder lines */}
        <rect x="60" y="34" width="32" height="6" rx="3" fill="#BCC8DC" />
        <rect x="60" y="45" width="36" height="5" rx="2.5" fill="#CBD5E4" />
        <rect x="60" y="55" width="26" height="5" rx="2.5" fill="#CBD5E4" />
      </g>
    </svg>
  );
}

function PartyFlagIllustration({ colorIndex = 0 }: { colorIndex?: number }) {
  const palette = FLAG_PALETTES[colorIndex % FLAG_PALETTES.length];
  return (
    <svg width="64" height="64" viewBox="0 0 72 72" fill="none" aria-hidden="true">
      {/* Flag main body */}
      <path
        d="M17 16C26 11 35 12 44 16C48 18 53 18 57 16L62 43C57 46 51 46 46 44C38 40 29 41 22 45L17 16Z"
        fill={palette.main}
      />
      {/* Right wave shadow */}
      <path
        d="M44 16C48 18 53 18 57 16L62 43C57 46 51 46 46 44L44 16Z"
        fill={palette.shade}
      />
      {/* Star */}
      <path
        d="M36 20L38.7 25.5L44.8 26.3L40.3 30.6L41.4 36.6L36 33.7L30.6 36.6L31.7 30.6L27.2 26.3L33.3 25.5L36 20Z"
        fill={palette.star}
      />
      {/* Flag pole */}
      <line
        x1="15"
        y1="14"
        x2="25"
        y2="60"
        stroke={palette.pole}
        strokeWidth="4.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ExitArrowIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M14 7V5.5C14 4.4 13.1 3.5 12 3.5H6.5C5.4 3.5 4.5 4.4 4.5 5.5V18.5C4.5 19.6 5.4 20.5 6.5 20.5H12C13.1 20.5 14 19.6 14 18.5V17"
        stroke="#1A2D6D"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M10 12H19.5M19.5 12L16.2 8.7M19.5 12L16.2 15.3"
        stroke="#1A2D6D"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PoliticalPartiesScreen({
  currentUser,
  isAdmin = false,
  onExit,
}: PoliticalPartiesScreenProps) {
  const [parties, setParties] = useState<PoliticalParty[]>(() => loadParties());
  const [selectedPartyId, setSelectedPartyId] = useState<string | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Create party form state (3 founders: creator + 2 others)
  const [acronym, setAcronym] = useState('');
  const [partyName, setPartyName] = useState('');
  const [founder1Name, setFounder1Name] = useState(currentUser?.fullName || '');
  const [founder1NR, setFounder1NR] = useState(currentUser?.registrationNumber || '');
  const [founder2Name, setFounder2Name] = useState('');
  const [founder2NR, setFounder2NR] = useState('');
  const [founder3Name, setFounder3Name] = useState('');
  const [founder3NR, setFounder3NR] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  // Join party fallback NR input (in case user hasn't generated NR yet)
  const [joinNRInput, setJoinNRInput] = useState(currentUser?.registrationNumber || '');
  const [detailError, setDetailError] = useState<string | null>(null);

  // Presidency transfer & delete confirmation inside detail modal
  const [transferTargetId, setTransferTargetId] = useState<string>('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const userId = currentUser?.id;
  const userNR = currentUser?.registrationNumber;
  const myParty = findUserParty(parties, userId, userNR);
  const selectedParty = parties.find((p) => p.id === selectedPartyId) ?? null;

  function showToast(msg: string) {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 3500);
  }

  function openCreateModal() {
    if (myParty) {
      showToast(
        `Você já está filiado ao partido ${myParty.acronym}. Saia dele antes de criar um novo partido.`,
      );
      return;
    }
    setFounder1Name(currentUser?.fullName || '');
    setFounder1NR(currentUser?.registrationNumber || '');
    setFounder2Name('');
    setFounder2NR('');
    setFounder3Name('');
    setFounder3NR('');
    setAcronym('');
    setPartyName('');
    setCreateError(null);
    setIsCreateOpen(true);
  }

  function handleCreateParty() {
    const result = createPoliticalParty({
      acronym,
      name: partyName,
      creatorUserId: userId,
      founders: [
        { fullName: founder1Name, registrationNumber: founder1NR, userId },
        { fullName: founder2Name, registrationNumber: founder2NR },
        { fullName: founder3Name, registrationNumber: founder3NR },
      ],
    });
    if (!result.ok) {
      setCreateError(result.error);
      return;
    }
    setParties(result.parties);
    setIsCreateOpen(false);
    logActivity(
      currentUser?.fullName || 'Usuário',
      'adm',
      `Criou o partido político ${result.party.acronym} (${result.party.name}).`,
    );
    showToast(`Partido ${result.party.acronym} criado! Você é o Presidente do Partido.`);
  }

  function handleJoinParty(party: PoliticalParty) {
    setDetailError(null);
    const nrToUse = userNR || joinNRInput;
    const result = joinPoliticalParty(party.id, {
      userId,
      fullName: currentUser?.fullName || 'Cidadão',
      registrationNumber: nrToUse,
    });
    if (!result.ok) {
      setDetailError(result.error);
      return;
    }
    setParties(result.parties);
    logActivity(
      currentUser?.fullName || 'Usuário',
      'adm',
      `Filiou-se ao partido ${party.acronym} (${party.name}).`,
    );
    showToast(`Você agora está filiado ao partido ${party.acronym}.`);
  }

  function handleLeaveParty(party: PoliticalParty) {
    const next = leavePoliticalParty(party.id, userId, userNR);
    setParties(next);
    setDetailError(null);
    logActivity(
      currentUser?.fullName || 'Usuário',
      'adm',
      `Desfiliou-se do partido ${party.acronym} (${party.name}).`,
    );
    showToast(`Você saiu do partido ${party.acronym}.`);
  }

  function handleTransferPresidency(party: PoliticalParty) {
    if (!transferTargetId) return;
    const targetMember = party.members.find((m) => m.id === transferTargetId);
    const next = transferPartyPresidency(party.id, transferTargetId);
    setParties(next);
    setTransferTargetId('');
    logActivity(
      currentUser?.fullName || 'Presidente',
      'adm',
      `Transferiu a presidência do partido ${party.acronym} para ${targetMember?.fullName || 'outro membro'}.`,
    );
    showToast(`Presidência transferida para ${targetMember?.fullName || 'outro membro'}.`);
  }

  function handleDeleteParty(party: PoliticalParty) {
    const next = deletePoliticalParty(party.id);
    setParties(next);
    setSelectedPartyId(null);
    setConfirmDelete(false);
    logActivity(
      currentUser?.fullName || (isAdmin ? 'ADM Nacional' : 'Presidente'),
      'adm',
      `Deletou o partido ${party.acronym} (${party.name}). Todos os membros ficaram sem filiação.`,
    );
    showToast(`Partido ${party.acronym} deletado. Todos os filiados estão agora sem filiação.`);
  }

  function handleToggleAdminBlock(party: PoliticalParty) {
    if (!isAdmin) return;
    const next = togglePartyAdminBlock(party.id);
    setParties(next);
    const willBeBlocked = !party.blockedByAdmin;
    logActivity(
      currentUser?.fullName || 'ADM Nacional',
      'adm',
      `${willBeBlocked ? 'Bloqueou' : 'Desbloqueou'} o partido ${party.acronym} (${party.name}).`,
    );
    showToast(
      willBeBlocked
        ? `Partido ${party.acronym} bloqueado. Nenhum membro está elegível.`
        : `Partido ${party.acronym} desbloqueado.`,
    );
  }

  return (
    <main className="partidos-screen" aria-label="Partidos Políticos de Traditio">
      {/* Create Party Modal */}
      {isCreateOpen && (
        <div
          className="plenary-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Criar novo partido político"
          onClick={() => setIsCreateOpen(false)}
        >
          <div
            className="plenary-modal partidos-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="plenary-modal-head">
              <span className="plenary-modal-code">NOVO PARTIDO POLÍTICO</span>
              <button
                type="button"
                className="plenary-modal-close"
                onClick={() => setIsCreateOpen(false)}
                aria-label="Fechar"
              >
                ×
              </button>
            </div>
            <p className="partidos-modal-sub">
              Para fundar um partido são necessários <strong>3 fundadores</strong> (você + 2
              pessoas) com nome completo e Número de Registro (NR).
            </p>

            <div className="partidos-form-row">
              <label className="partidos-field partidos-field--sm">
                <span>Sigla</span>
                <input
                  type="text"
                  maxLength={10}
                  value={acronym}
                  onChange={(e) => {
                    setAcronym(e.target.value.toUpperCase());
                    setCreateError(null);
                  }}
                  placeholder="Ex: PTR"
                />
              </label>
              <label className="partidos-field">
                <span>Nome do Partido</span>
                <input
                  type="text"
                  maxLength={60}
                  value={partyName}
                  onChange={(e) => {
                    setPartyName(e.target.value);
                    setCreateError(null);
                  }}
                  placeholder="Ex: Partido Tradicionalista"
                />
              </label>
            </div>

            <div className="partidos-founder-box">
              <p className="partidos-founder-title">1º Fundador (Presidente inicial)</p>
              <input
                type="text"
                value={founder1Name}
                onChange={(e) => {
                  setFounder1Name(e.target.value);
                  setCreateError(null);
                }}
                placeholder="Nome completo"
              />
              <input
                type="text"
                value={founder1NR}
                onChange={(e) => {
                  setFounder1NR(formatNR(e.target.value));
                  setCreateError(null);
                }}
                placeholder="NR (xxx-xxx-x)"
                maxLength={9}
              />
            </div>

            <div className="partidos-founder-box">
              <p className="partidos-founder-title">2º Fundador</p>
              <input
                type="text"
                value={founder2Name}
                onChange={(e) => {
                  setFounder2Name(e.target.value);
                  setCreateError(null);
                }}
                placeholder="Nome completo"
              />
              <input
                type="text"
                value={founder2NR}
                onChange={(e) => {
                  setFounder2NR(formatNR(e.target.value));
                  setCreateError(null);
                }}
                placeholder="NR (xxx-xxx-x)"
                maxLength={9}
              />
            </div>

            <div className="partidos-founder-box">
              <p className="partidos-founder-title">3º Fundador</p>
              <input
                type="text"
                value={founder3Name}
                onChange={(e) => {
                  setFounder3Name(e.target.value);
                  setCreateError(null);
                }}
                placeholder="Nome completo"
              />
              <input
                type="text"
                value={founder3NR}
                onChange={(e) => {
                  setFounder3NR(formatNR(e.target.value));
                  setCreateError(null);
                }}
                placeholder="NR (xxx-xxx-x)"
                maxLength={9}
              />
            </div>

            {createError && (
              <p className="partidos-error" role="alert">
                {createError}
              </p>
            )}

            <button
              type="button"
              className="partidos-primary-btn"
              onClick={handleCreateParty}
            >
              Criar Partido
            </button>
          </div>
        </div>
      )}

      {/* Party Detail Modal */}
      {selectedParty && (
        <div
          className="plenary-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Detalhes do partido ${selectedParty.acronym}`}
          onClick={() => {
            setSelectedPartyId(null);
            setConfirmDelete(false);
            setDetailError(null);
            setTransferTargetId('');
          }}
        >
          <div
            className="plenary-modal partidos-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="plenary-modal-head">
              <span className="plenary-modal-code">{selectedParty.acronym}</span>
              <button
                type="button"
                className="plenary-modal-close"
                onClick={() => {
                  setSelectedPartyId(null);
                  setConfirmDelete(false);
                  setDetailError(null);
                  setTransferTargetId('');
                }}
                aria-label="Fechar"
              >
                ×
              </button>
            </div>

            <div className="partidos-detail-hero">
              <div className="partidos-flag-box">
                <PartyFlagIllustration colorIndex={selectedParty.colorIndex} />
              </div>
              <div className="partidos-detail-meta">
                <h2 className="partidos-detail-acronym">{selectedParty.acronym}</h2>
                <p className="partidos-detail-name">{selectedParty.name}</p>
                <span className="partidos-member-count">
                  {selectedParty.members.length}{' '}
                  {selectedParty.members.length === 1 ? 'filiado' : 'filiados'}
                </span>
              </div>
            </div>

            {selectedParty.blockedByAdmin && (
              <div className="partidos-alert partidos-alert--danger" role="alert">
                <strong>Partido bloqueado pelo ADM Nacional.</strong> Nenhum membro deste partido
                está elegível para concorrer em eleições.
              </div>
            )}

            {selectedParty.members.length < 2 && (
              <div className="partidos-alert partidos-alert--warn" role="alert">
                <strong>Partido legalmente inativo:</strong> possui menos de 2 filiados e deixou de
                existir legalmente. Ninguém pode concorrer por ele a menos que mais filiados
                entrem.
              </div>
            )}

            <div className="partidos-members-section">
              <h3 className="partidos-members-heading">Filiados</h3>
              {selectedParty.members.length === 0 ? (
                <p className="partidos-empty-text">Nenhum filiado no momento.</p>
              ) : (
                selectedParty.members.map((m) => {
                  const isPres =
                    normalizeNR(m.registrationNumber) ===
                      normalizeNR(selectedParty.presidentNR) ||
                    (Boolean(m.userId) && m.userId === selectedParty.presidentUserId);
                  return (
                    <div key={m.id} className="partidos-member-row">
                      <div>
                        <p className="partidos-member-name">{m.fullName}</p>
                        <p className="partidos-member-nr">NR: {m.registrationNumber}</p>
                      </div>
                      {isPres && <span className="partidos-pres-badge">Presidente</span>}
                    </div>
                  );
                })
              )}
            </div>

            {detailError && (
              <p className="partidos-error" role="alert">
                {detailError}
              </p>
            )}

            {/* Membership actions */}
            {myParty?.id === selectedParty.id ? (
              <button
                type="button"
                className="partidos-outline-btn"
                onClick={() => handleLeaveParty(selectedParty)}
              >
                Sair do partido
              </button>
            ) : myParty ? (
              <p className="partidos-info-note">
                Você já está filiado ao partido <strong>{myParty.acronym}</strong>. Saia dele
                primeiro para poder se filiar a este partido.
              </p>
            ) : (
              <div className="partidos-join-box">
                {!userNR && (
                  <input
                    type="text"
                    className="partidos-join-input"
                    value={joinNRInput}
                    onChange={(e) => {
                      setJoinNRInput(formatNR(e.target.value));
                      setDetailError(null);
                    }}
                    placeholder="Seu Número de Registro (xxx-xxx-x)"
                    maxLength={9}
                  />
                )}
                <button
                  type="button"
                  className="partidos-primary-btn"
                  onClick={() => handleJoinParty(selectedParty)}
                >
                  Filiar-se a este partido
                </button>
              </div>
            )}

            {/* President Controls */}
            {isPartyPresident(selectedParty, userId, userNR) && (
              <div className="partidos-control-box">
                <p className="partidos-control-title">Controles do Presidente</p>
                {selectedParty.members.length > 1 && (
                  <div className="partidos-transfer-row">
                    <select
                      className="partidos-select"
                      value={transferTargetId}
                      onChange={(e) => setTransferTargetId(e.target.value)}
                      aria-label="Escolher novo presidente"
                    >
                      <option value="">Transferir presidência para...</option>
                      {selectedParty.members
                        .filter(
                          (m) =>
                            !(
                              normalizeNR(m.registrationNumber) ===
                                normalizeNR(selectedParty.presidentNR) ||
                              (Boolean(m.userId) && m.userId === selectedParty.presidentUserId)
                            ),
                        )
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.fullName} ({m.registrationNumber})
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      className="partidos-small-btn"
                      disabled={!transferTargetId}
                      onClick={() => handleTransferPresidency(selectedParty)}
                    >
                      Passar cargo
                    </button>
                  </div>
                )}

                {!confirmDelete ? (
                  <button
                    type="button"
                    className="partidos-danger-btn"
                    onClick={() => setConfirmDelete(true)}
                  >
                    Deletar Partido
                  </button>
                ) : (
                  <div className="partidos-confirm-delete">
                    <p>Todos os membros ficarão sem filiação. Confirmar exclusão?</p>
                    <div className="partidos-confirm-actions">
                      <button
                        type="button"
                        className="partidos-danger-btn"
                        onClick={() => handleDeleteParty(selectedParty)}
                      >
                        Sim, deletar
                      </button>
                      <button
                        type="button"
                        className="partidos-outline-btn"
                        onClick={() => setConfirmDelete(false)}
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ADM Nacional Controls */}
            {isAdmin && (
              <div className="partidos-control-box partidos-control-box--adm">
                <p className="partidos-control-title">Controles do ADM Nacional</p>
                <button
                  type="button"
                  className={
                    selectedParty.blockedByAdmin ? 'partidos-primary-btn' : 'partidos-warn-btn'
                  }
                  onClick={() => handleToggleAdminBlock(selectedParty)}
                >
                  {selectedParty.blockedByAdmin ? 'Desbloquear Partido' : 'Bloquear Partido'}
                </button>
                {!isPartyPresident(selectedParty, userId, userNR) && (
                  <button
                    type="button"
                    className="partidos-danger-btn"
                    onClick={() => handleDeleteParty(selectedParty)}
                  >
                    Deletar Partido (ADM)
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Top Header matching mockup */}
      <header className="partidos-header">
        <HeaderFlagIcon />
        <h1 className="partidos-header-title">Partidos</h1>
      </header>

      {feedback && (
        <div className="partidos-toast" role="status">
          {feedback}
        </div>
      )}

      <div className="partidos-body">
        {/* Section 1: Filiado */}
        <section className="partidos-section" aria-label="Sua filiação partidária">
          <h2 className="partidos-section-heading">Filiado</h2>
          {!myParty ? (
            <div className="partidos-affiliated-empty">
              <UnaffiliatedCardIllustration />
              <p className="partidos-affiliated-empty-text">
                Não filiado a nenhum
                <br />
                partido ainda
              </p>
            </div>
          ) : (
            <button
              type="button"
              className="partidos-card partidos-card--mine"
              onClick={() => setSelectedPartyId(myParty.id)}
            >
              <div className="partidos-flag-box">
                <PartyFlagIllustration colorIndex={myParty.colorIndex} />
              </div>
              <div className="partidos-card-text">
                <div className="partidos-card-title-row">
                  <span className="partidos-card-acronym">{myParty.acronym}</span>
                  {isPartyPresident(myParty, userId, userNR) && (
                    <span className="partidos-pres-badge">Presidente</span>
                  )}
                </div>
                <span className="partidos-card-name">{myParty.name}</span>
                {myParty.blockedByAdmin ? (
                  <span className="partidos-status-chip partidos-status-chip--red">
                    Bloqueado — Inelegível
                  </span>
                ) : myParty.members.length < 2 ? (
                  <span className="partidos-status-chip partidos-status-chip--warn">
                    Menos de 2 filiados — Inativo
                  </span>
                ) : (
                  <span className="partidos-status-chip partidos-status-chip--green">
                    Regular ({myParty.members.length} filiados)
                  </span>
                )}
              </div>
              <span className="partidos-card-chevron" aria-hidden="true">
                ›
              </span>
            </button>
          )}
        </section>

        {/* Section 2: Partidos */}
        <section className="partidos-section partidos-section--list" aria-label="Lista de partidos">
          <h2 className="partidos-section-heading">Partidos</h2>
          <div className="partidos-list">
            {parties.length === 0 ? (
              <div className="partidos-list-empty">
                Nenhum partido registrado ainda. Toque no botão <strong>+</strong> abaixo para
                fundar o primeiro partido.
              </div>
            ) : (
              parties.map((party) => (
                <button
                  key={party.id}
                  type="button"
                  className="partidos-card"
                  onClick={() => setSelectedPartyId(party.id)}
                >
                  <div className="partidos-flag-box">
                    <PartyFlagIllustration colorIndex={party.colorIndex} />
                  </div>
                  <div className="partidos-card-text">
                    <span className="partidos-card-acronym">{party.acronym}</span>
                    <span className="partidos-card-name">{party.name}</span>
                    {party.blockedByAdmin && (
                      <span className="partidos-status-chip partidos-status-chip--red">
                        Bloqueado pelo ADM
                      </span>
                    )}
                    {!party.blockedByAdmin && party.members.length < 2 && (
                      <span className="partidos-status-chip partidos-status-chip--warn">
                        Inativo (&lt; 2 filiados)
                      </span>
                    )}
                  </div>
                  <span className="partidos-card-chevron" aria-hidden="true">
                    ›
                  </span>
                </button>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Bottom Actions: Teal + button & Sair button */}
      <footer className="partidos-footer">
        <button
          type="button"
          className="partidos-add-btn"
          onClick={openCreateModal}
          aria-label="Criar novo partido político"
        >
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <path
              d="M14 5V23M5 14H23"
              stroke="#FFFFFF"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          </svg>
        </button>

        <button type="button" className="partidos-exit-btn" onClick={onExit}>
          <ExitArrowIcon />
          <span>Sair</span>
        </button>
      </footer>
    </main>
  );
}
