import { useEffect, useRef, useState } from 'react';
import {
  PARLIAMENT_AVATAR_OPTIONS,
  ParliamentAvatarSvg,
} from '../components/ParliamentAvatars';
import { loadManagedUsers, logActivity, type ManagedUser } from '../utils/adminStore';
import { TRADITIO_CLOUD_SYNC_EVENT } from '../services/traditioFirestore';
import {
  createParliamentBill,
  isParliamentMemberRole,
  isPrimeMinisterRole,
  loadAllParliamentPriorities,
  loadParliamentAvatars,
  loadParliamentBills,
  loadUserPriorityBillIds,
  saveParliamentAvatar,
  saveUserPriorityBillIds,
  updateParliamentBill,
  type ParliamentAvatarId,
  type ParliamentBill,
  type ParliamentVoteRecord,
  type VoteChoice,
} from '../utils/parliamentStore';

interface ParliamentPlenaryScreenProps {
  currentUserId: string;
  currentUserName: string;
  currentUserRole?: string;
  isAdmin?: boolean;
  initialBillId?: string | null;
  onExit: () => void;
}

const DOUBLE_TAP_MS = 350;
const BILL_MAX_CHARS = 600;

function PlenaryCrestSvg() {
  return (
    <svg width="78" height="62" viewBox="0 0 88 70" fill="none" aria-hidden="true">
      <path d="M25 58C14 50 11 35 19 20" stroke="#D4B46A" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M63 58C74 50 77 35 69 20" stroke="#D4B46A" strokeWidth="2.4" strokeLinecap="round" />
      <ellipse cx="14" cy="36" rx="4.5" ry="2.2" transform="rotate(-25 14 36)" fill="#D4B46A" />
      <ellipse cx="16" cy="45" rx="4.5" ry="2.2" transform="rotate(-45 16 45)" fill="#D4B46A" />
      <ellipse cx="15" cy="27" rx="4.2" ry="2" transform="rotate(-10 15 27)" fill="#D4B46A" />
      <ellipse cx="22" cy="53" rx="4.2" ry="2" transform="rotate(-65 22 53)" fill="#D4B46A" />
      <ellipse cx="74" cy="36" rx="4.5" ry="2.2" transform="rotate(25 74 36)" fill="#D4B46A" />
      <ellipse cx="72" cy="45" rx="4.5" ry="2.2" transform="rotate(45 72 45)" fill="#D4B46A" />
      <ellipse cx="73" cy="27" rx="4.2" ry="2" transform="rotate(10 73 27)" fill="#D4B46A" />
      <ellipse cx="66" cy="53" rx="4.2" ry="2" transform="rotate(65 66 53)" fill="#D4B46A" />
      <line x1="44" y1="10" x2="44" y2="17" stroke="#E5C87B" strokeWidth="2" strokeLinecap="round" />
      <path d="M33 32C33 23 38 18 44 18C50 18 55 23 55 32H33Z" fill="#D4B46A" />
      <rect x="30" y="32" width="28" height="4" rx="1" fill="#E5C87B" />
      <rect x="27" y="36" width="34" height="14" fill="#C6A358" />
      <line x1="33" y1="36" x2="33" y2="50" stroke="#132245" strokeWidth="2" />
      <line x1="39" y1="36" x2="39" y2="50" stroke="#132245" strokeWidth="2" />
      <line x1="44" y1="36" x2="44" y2="50" stroke="#132245" strokeWidth="2" />
      <line x1="49" y1="36" x2="49" y2="50" stroke="#132245" strokeWidth="2" />
      <line x1="55" y1="36" x2="55" y2="50" stroke="#132245" strokeWidth="2" />
      <rect x="24" y="50" width="40" height="4" rx="1.5" fill="#E5C87B" />
    </svg>
  );
}

interface PlenarySeat {
  id: string;
  fullName: string;
  roleTitle: 'Primeiro Ministro' | 'Parlamentar';
  isPrimeMinister: boolean;
  isSimulated?: boolean;
}

export function ParliamentPlenaryScreen({
  currentUserId,
  currentUserName,
  currentUserRole,
  isAdmin = false,
  initialBillId = null,
  onExit,
}: ParliamentPlenaryScreenProps) {
  const isActualParliamentMember = isParliamentMemberRole(currentUserRole);
  const isActualPM = isPrimeMinisterRole(currentUserRole);
  // ADM can see and perform all Prime Minister actions without occupying the PM seat/role
  const isPM = isActualPM || isAdmin;

  const [bills, setBills] = useState<ParliamentBill[]>(() => loadParliamentBills());
  const [selectedBillId, setSelectedBillId] = useState<string | null>(() => {
    const all = loadParliamentBills();
    if (initialBillId && all.some((b) => b.id === initialBillId)) return initialBillId;
    const voting = all.find((b) => b.status === 'voting');
    return voting?.id ?? null;
  });

  const [avatars, setAvatars] = useState<Record<string, ParliamentAvatarId>>(() =>
    loadParliamentAvatars(),
  );
  const [myPriorities, setMyPriorities] = useState<string[]>(() =>
    loadUserPriorityBillIds(currentUserId),
  );
  const [allPriorities, setAllPriorities] = useState<Record<string, string[]>>(() =>
    loadAllParliamentPriorities(),
  );
  const [, setCloudTick] = useState(0);

  // Keep plenary bills, votes, avatars, priorities and parliament roster live-synced with Cloud Firestore
  useEffect(() => {
    const handleCloudSync = () => {
      const latestBills = loadParliamentBills();
      setBills(latestBills);
      setAvatars(loadParliamentAvatars());
      setMyPriorities(loadUserPriorityBillIds(currentUserId));
      setAllPriorities(loadAllParliamentPriorities());
      setSelectedBillId((prev) => {
        if (prev && latestBills.some((b) => b.id === prev)) return prev;
        const activeVoting = latestBills.find((b) => b.status === 'voting');
        return activeVoting?.id ?? prev;
      });
      setCloudTick((n) => n + 1);
    };
    window.addEventListener(TRADITIO_CLOUD_SYNC_EVENT, handleCloudSync);
    return () => {
      window.removeEventListener(TRADITIO_CLOUD_SYNC_EVENT, handleCloudSync);
    };
  }, [currentUserId]);

  // Modals & sheets
  const [isBillModalOpen, setIsBillModalOpen] = useState(false);
  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isAgendaSheetOpen, setIsAgendaSheetOpen] = useState(false);
  const [agendaTab, setAgendaTab] = useState<'priorities' | 'all' | 'members'>('priorities');
  const [isCreateBillOpen, setIsCreateBillOpen] = useState(false);

  // Create bill form
  const [newBillTitle, setNewBillTitle] = useState('');
  const [newBillDesc, setNewBillDesc] = useState('');
  const [newBillError, setNewBillError] = useState<string | null>(null);

  // Drag-and-drop state for priority list
  const [draggedBillId, setDraggedBillId] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [pendingMyVote, setPendingMyVote] = useState<VoteChoice | null>(null);
  const lastBillTapRef = useRef<number>(0);

  // Build the 3-seat plenary roster (1 Prime Minister + 2 Parliamentarians)
  const registeredParliament: ManagedUser[] = loadManagedUsers()
    .filter((u) => isParliamentMemberRole(u.role))
    .sort((a, b) => (isPrimeMinisterRole(a.role) ? 0 : 1) - (isPrimeMinisterRole(b.role) ? 0 : 1));

  const seats: PlenarySeat[] = registeredParliament.slice(0, 3).map((u) => ({
    id: u.id,
    fullName: u.fullName,
    roleTitle: isPrimeMinisterRole(u.role) ? 'Primeiro Ministro' : 'Parlamentar',
    isPrimeMinister: isPrimeMinisterRole(u.role),
  }));

  if (isActualParliamentMember && !seats.some((s) => s.id === currentUserId)) {
    seats.unshift({
      id: currentUserId,
      fullName: currentUserName,
      roleTitle: isActualPM ? 'Primeiro Ministro' : 'Parlamentar',
      isPrimeMinister: isActualPM,
    });
  }

  // Ensure 3 parliamentary seats exist so quorum & voting rules (3 members) can be conferred live
  let simCount = 1;
  while (seats.length < 3) {
    seats.push({
      id: `sim-parl-${simCount}`,
      fullName: `Parlamentar ${simCount}`,
      roleTitle: 'Parlamentar',
      isPrimeMinister: false,
      isSimulated: true,
    });
    simCount += 1;
  }

  // Track which of the 3 seats are currently present in the plenary
  const [presentIds, setPresentIds] = useState<string[]>(() => seats.map((s) => s.id));

  const activeBill = bills.find((b) => b.id === selectedBillId) ?? null;
  const openBills = bills.filter((b) => b.status === 'pending' || b.status === 'voting');

  const presentCount = seats.filter((s) => presentIds.includes(s.id)).length;
  const otherSeats = seats.filter((s) => !s.isPrimeMinister);
  const otherPresentCount = otherSeats.filter((s) => presentIds.includes(s.id)).length;
  const hasFullQuorum = presentCount === 3;

  // Reset pending vote choice when switching active bill
  useEffect(() => {
    setPendingMyVote(null);
  }, [selectedBillId]);

  // Auto-end voting if both non-PM parliamentarians leave
  useEffect(() => {
    if (activeBill && activeBill.status === 'voting' && otherPresentCount === 0) {
      const nextBills = updateParliamentBill(activeBill.id, (b) => ({
        ...b,
        status: 'pending',
      }));
      setBills(nextBills);
      setSessionNotice('Votação encerrada automaticamente: os dois parlamentares saíram da sessão.');
    }
  }, [activeBill, otherPresentCount]);

  const yesCount = activeBill
    ? seats.filter((m) => activeBill.votes[m.id] === 'yes').length
    : 0;
  const noCount = activeBill
    ? seats.filter((m) => activeBill.votes[m.id] === 'no').length
    : 0;
  const bothOtherVotedYes = Boolean(
    activeBill &&
      otherSeats.length === 2 &&
      otherSeats.every((s) => activeBill.votes[s.id] === 'yes'),
  );

  const isApprovedByJustice = activeBill?.status === 'approved_by_justice';
  const isApproved = Boolean(
    activeBill && !activeBill.vetoed && hasFullQuorum && yesCount >= 2,
  );
  const isRejected = Boolean(
    activeBill && (activeBill.status === 'rejected' || (!activeBill.vetoed && hasFullQuorum && noCount >= 2)),
  );

  const resultSummaryText = !activeBill
    ? 'Nenhuma votação ativa'
    : isApprovedByJustice
      ? 'Aprovado pela Justiça'
      : activeBill.vetoed
        ? 'Vetado (Petição à Justiça)'
        : !hasFullQuorum
          ? `Quórum inválido (${presentCount}/3)`
          : isApproved
            ? `Aprovado (${yesCount}/3)`
            : isRejected
              ? `Rejeitado (${yesCount}/3)`
              : `Em votação (${yesCount}/3)`;

  const resultPillText = !activeBill
    ? 'AGUARDANDO PAUTA'
    : isApprovedByJustice
      ? '✓ APROVADO PELA JUSTIÇA'
      : activeBill.vetoed
        ? 'PETIÇÃO À JUSTIÇA'
        : !hasFullQuorum
          ? `QUÓRUM ${presentCount}/3`
          : isApproved
            ? `✓ APROVADO (${yesCount}/3)`
            : isRejected
              ? `× REJEITADO (${yesCount}/3)`
              : `VOTAÇÃO (${yesCount}/3)`;

  function showNotice(msg: string) {
    setSessionNotice(msg);
    window.setTimeout(() => setSessionNotice(null), 3600);
  }

  function handleBillCardTap() {
    const now = Date.now();
    if (now - lastBillTapRef.current <= DOUBLE_TAP_MS) {
      lastBillTapRef.current = 0;
      if (activeBill) setIsBillModalOpen(true);
      return;
    }
    lastBillTapRef.current = now;
  }

  function handleConfirmMyVote(seat: PlenarySeat) {
    if (!activeBill || activeBill.status !== 'voting') return;
    if (seat.id !== currentUserId) return;
    if (!pendingMyVote) return;
    if (!hasFullQuorum) {
      showNotice('Votação só é válida com os 3 parlamentares presentes.');
      return;
    }

    const chosen = pendingMyVote;
    const nextBills = updateParliamentBill(activeBill.id, (b) => ({
      ...b,
      votes: { ...b.votes, [seat.id]: chosen },
      voteRecords: {
        ...(b.voteRecords ?? {}),
        [seat.id]: {
          name: seat.fullName,
          role: seat.roleTitle,
          vote: chosen,
        },
      },
    }));
    setBills(nextBills);
    setPendingMyVote(null);
    showNotice(
      chosen === 'yes' ? 'Voto "Aprovar" confirmado!' : 'Voto "Reprovar" confirmado!',
    );
  }

  function handleToggleSeatPresence(seatId: string) {
    if (seatId === currentUserId) return;
    setPresentIds((prev) =>
      prev.includes(seatId) ? prev.filter((id) => id !== seatId) : [...prev, seatId],
    );
  }

  function handleStartVoting(billId: string) {
    if (!isPM) {
      showNotice('Somente o Primeiro Ministro pode iniciar uma votação.');
      return;
    }
    if (!hasFullQuorum) {
      showNotice('Os 3 parlamentares precisam estar presentes para iniciar uma votação válida.');
      return;
    }
    const nextBills = updateParliamentBill(billId, (b) => ({
      ...b,
      status: 'voting',
      vetoed: false,
      vetoPetitionPending: false,
    }));
    setBills(nextBills);
    setSelectedBillId(billId);
    setIsAgendaSheetOpen(false);
    logActivity(currentUserName, 'adm', `Iniciou votação plenária da pauta ${billId}.`);
  }

  function handleRejectBill(billId: string) {
    if (!isPM) return;
    const nextBills = updateParliamentBill(billId, (b) => ({
      ...b,
      status: 'rejected',
      closedAt: Date.now(),
    }));
    setBills(nextBills);
    if (selectedBillId === billId) {
      setSelectedBillId(null);
    }
    showNotice('Pauta rejeitada pelo Primeiro Ministro e movida ao Histórico.');
  }

  function handleVetoWithJusticePetition() {
    if (!isPM || !activeBill || !bothOtherVotedYes) return;
    const nextBills = updateParliamentBill(activeBill.id, (b) => ({
      ...b,
      vetoed: true,
      vetoPetitionPending: true,
    }));
    setBills(nextBills);
    logActivity(
      currentUserName,
      'adm',
      `Vetou a pauta ${activeBill.code} (${activeBill.title}) e gerou petição à Justiça.`,
    );
    showNotice('Veto aplicado! Petição à Justiça gerada para decisão final.');
  }

  function handleJusticeApprove() {
    if (!activeBill || !activeBill.vetoPetitionPending) return;
    const nextBills = updateParliamentBill(activeBill.id, (b) => ({
      ...b,
      status: 'approved_by_justice',
      vetoed: false,
      vetoPetitionPending: false,
      closedAt: Date.now(),
    }));
    setBills(nextBills);
    logActivity(
      'Justiça de Traditio',
      'adm',
      `Pauta ${activeBill.code} (${activeBill.title}) marcada como Aprovado pela Justiça.`,
    );
    showNotice('Decisão registrada: Aprovado pela Justiça.');
  }

  function handleConcludeVote() {
    if (!isPM || !activeBill || !hasFullQuorum) return;
    if (activeBill.vetoPetitionPending) {
      showNotice('Esta pauta possui petição à Justiça pendente.');
      return;
    }
    const finalStatus: ParliamentBill['status'] = yesCount >= 2 ? 'approved' : 'rejected';
    const nextBills = updateParliamentBill(activeBill.id, (b) => {
      const mergedRecords: Record<string, ParliamentVoteRecord> = { ...(b.voteRecords ?? {}) };
      for (const s of seats) {
        const v = b.votes[s.id];
        if (v && !mergedRecords[s.id]) {
          mergedRecords[s.id] = { name: s.fullName, role: s.roleTitle, vote: v };
        }
      }
      return {
        ...b,
        status: finalStatus,
        voteRecords: mergedRecords,
        closedAt: Date.now(),
      };
    });
    setBills(nextBills);
    setSelectedBillId(null);
    showNotice(
      `Votação encerrada: ${finalStatus === 'approved' ? 'Aprovada' : 'Rejeitada'} e enviada ao Histórico.`,
    );
  }

  function handleAddToPriorities(billId: string) {
    if (myPriorities.includes(billId)) return;
    const next = [...myPriorities, billId];
    setMyPriorities(next);
    saveUserPriorityBillIds(currentUserId, next);
    setAllPriorities(loadAllParliamentPriorities());
  }

  function handleRemoveFromPriorities(billId: string) {
    const next = myPriorities.filter((id) => id !== billId);
    setMyPriorities(next);
    saveUserPriorityBillIds(currentUserId, next);
    setAllPriorities(loadAllParliamentPriorities());
  }

  function movePriority(fromIndex: number, toIndex: number) {
    if (toIndex < 0 || toIndex >= myPriorities.length || fromIndex === toIndex) return;
    const next = [...myPriorities];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    setMyPriorities(next);
    saveUserPriorityBillIds(currentUserId, next);
    setAllPriorities(loadAllParliamentPriorities());
  }

  function handleCreateBillFromPlenary() {
    if (!newBillTitle.trim()) {
      setNewBillError('Informe um título para a pauta.');
      return;
    }
    if (!newBillDesc.trim()) {
      setNewBillError('Descreva o texto da pauta.');
      return;
    }
    const created = createParliamentBill({
      title: newBillTitle,
      description: newBillDesc,
      authorId: currentUserId,
      authorName: currentUserName,
      isAuthorParliamentarian: true,
    });
    const nextBills = loadParliamentBills();
    setBills(nextBills);
    const nextPrio = [created.id, ...myPriorities];
    setMyPriorities(nextPrio);
    saveUserPriorityBillIds(currentUserId, nextPrio);
    setAllPriorities(loadAllParliamentPriorities());
    setNewBillTitle('');
    setNewBillDesc('');
    setNewBillError(null);
    setIsCreateBillOpen(false);
    showNotice(`Pauta ${created.code} criada e adicionada às suas prioridades.`);
  }

  function handleSelectAvatar(avatarId: ParliamentAvatarId) {
    saveParliamentAvatar(currentUserId, avatarId);
    setAvatars((prev) => ({ ...prev, [currentUserId]: avatarId }));
    setIsAvatarModalOpen(false);
  }

  const defaultAvatarForIndex = (idx: number): ParliamentAvatarId => {
    const order: ParliamentAvatarId[] = ['m1', 'm2', 'w1', 'm3', 'w2', 'm4', 'w3', 'w4'];
    return order[idx % order.length];
  };

  const myPriorityBills = myPriorities
    .map((id) => openBills.find((b) => b.id === id))
    .filter((b): b is ParliamentBill => Boolean(b));

  return (
    <main className="plenary-screen" aria-label="Plenária do Parlamento de Traditio">
      {/* Full Bill Text Modal (opened by double-clicking Pauta card) */}
      {isBillModalOpen && activeBill && (
        <div
          className="plenary-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Texto completo da pauta"
          onClick={() => setIsBillModalOpen(false)}
        >
          <div className="plenary-modal" onClick={(e) => e.stopPropagation()}>
            <div className="plenary-modal-head">
              <span className="plenary-modal-code">{activeBill.code}</span>
              <button
                type="button"
                className="plenary-modal-close"
                onClick={() => setIsBillModalOpen(false)}
                aria-label="Fechar pauta"
              >
                ×
              </button>
            </div>
            <h2 className="plenary-modal-title">{activeBill.title}</h2>
            <p className="plenary-modal-author">
              Autor:{' '}
              <strong>
                {activeBill.isAuthorParliamentarian ? activeBill.authorName : 'Anônimo'}
              </strong>
            </p>
            <p className="plenary-modal-text">{activeBill.description}</p>
          </div>
        </div>
      )}

      {/* Avatar Picker Modal (4 Men / 4 Women) */}
      {isAvatarModalOpen && (
        <div
          className="plenary-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Escolher avatar parlamentar"
          onClick={() => setIsAvatarModalOpen(false)}
        >
          <div className="plenary-modal" onClick={(e) => e.stopPropagation()}>
            <div className="plenary-modal-head">
              <span className="plenary-modal-code">ESCOLHA SEU AVATAR</span>
              <button
                type="button"
                className="plenary-modal-close"
                onClick={() => setIsAvatarModalOpen(false)}
                aria-label="Fechar"
              >
                ×
              </button>
            </div>

            <p className="plenary-avatar-group-label">Homens</p>
            <div className="plenary-avatar-grid">
              {PARLIAMENT_AVATAR_OPTIONS.filter((o) => o.gender === 'homem').map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`plenary-avatar-option ${
                    avatars[currentUserId] === opt.id ? 'plenary-avatar-option--active' : ''
                  }`}
                  onClick={() => handleSelectAvatar(opt.id)}
                >
                  <ParliamentAvatarSvg avatarId={opt.id} size={58} />
                </button>
              ))}
            </div>

            <p className="plenary-avatar-group-label">Mulheres</p>
            <div className="plenary-avatar-grid">
              {PARLIAMENT_AVATAR_OPTIONS.filter((o) => o.gender === 'mulher').map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`plenary-avatar-option ${
                    avatars[currentUserId] === opt.id ? 'plenary-avatar-option--active' : ''
                  }`}
                  onClick={() => handleSelectAvatar(opt.id)}
                >
                  <ParliamentAvatarSvg avatarId={opt.id} size={58} />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Conferir Lista de Pautas Modal (Prioridades arrastáveis + Lista Completa + Pautas dos Parlamentares) */}
      {isAgendaSheetOpen && (
        <div
          className="plenary-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Conferir lista de pautas"
          onClick={() => setIsAgendaSheetOpen(false)}
        >
          <div className="plenary-modal plenary-agenda-modal" onClick={(e) => e.stopPropagation()}>
            <div className="plenary-modal-head">
              <span className="plenary-modal-code">LISTA DE PAUTAS</span>
              <button
                type="button"
                className="plenary-modal-close"
                onClick={() => setIsAgendaSheetOpen(false)}
                aria-label="Fechar"
              >
                ×
              </button>
            </div>

            <div className="plenary-agenda-tabs">
              <button
                type="button"
                className={`plenary-agenda-tab ${agendaTab === 'priorities' ? 'plenary-agenda-tab--active' : ''}`}
                onClick={() => setAgendaTab('priorities')}
              >
                Prioridades ({myPriorityBills.length})
              </button>
              <button
                type="button"
                className={`plenary-agenda-tab ${agendaTab === 'all' ? 'plenary-agenda-tab--active' : ''}`}
                onClick={() => setAgendaTab('all')}
              >
                Conferir Pautas ({openBills.length})
              </button>
              {isPM && (
                <button
                  type="button"
                  className={`plenary-agenda-tab ${agendaTab === 'members' ? 'plenary-agenda-tab--active' : ''}`}
                  onClick={() => setAgendaTab('members')}
                >
                  Parlamentares
                </button>
              )}
            </div>

            {agendaTab === 'priorities' && (
              <div className="plenary-priority-list">
                <p className="plenary-priority-hint">
                  Arraste os cards para cima/baixo (ou use ↑/↓) para definir sua ordem de prioridade:
                </p>
                {myPriorityBills.length === 0 ? (
                  <p className="plenary-modal-text">
                    Sua lista de prioridades está vazia. Abra &ldquo;Conferir Pautas&rdquo; para
                    trazer pautas ou crie uma nova.
                  </p>
                ) : (
                  myPriorityBills.map((bill, idx) => (
                    <div
                      key={bill.id}
                      className={`plenary-priority-card ${
                        draggedBillId === bill.id ? 'plenary-priority-card--dragging' : ''
                      }`}
                      draggable
                      onDragStart={() => setDraggedBillId(bill.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (!draggedBillId || draggedBillId === bill.id) return;
                        const fromIdx = myPriorities.indexOf(draggedBillId);
                        const toIdx = myPriorities.indexOf(bill.id);
                        if (fromIdx >= 0 && toIdx >= 0) movePriority(fromIdx, toIdx);
                        setDraggedBillId(null);
                      }}
                      onDragEnd={() => setDraggedBillId(null)}
                    >
                      <div className="plenary-priority-top">
                        <span className="plenary-priority-rank">#{idx + 1}</span>
                        <span className="plenary-bill-picker-code">{bill.code}</span>
                        <div className="plenary-priority-order-btns">
                          <button
                            type="button"
                            className="plenary-mini-btn"
                            onClick={() => movePriority(idx, idx - 1)}
                            disabled={idx === 0}
                            aria-label="Mover para cima"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="plenary-mini-btn"
                            onClick={() => movePriority(idx, idx + 1)}
                            disabled={idx === myPriorityBills.length - 1}
                            aria-label="Mover para baixo"
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            className="plenary-mini-btn plenary-mini-btn--danger"
                            onClick={() => handleRemoveFromPriorities(bill.id)}
                            aria-label="Remover da prioridade"
                          >
                            ×
                          </button>
                        </div>
                      </div>
                      <p className="plenary-bill-picker-title">{bill.title}</p>
                      {isPM && (
                        <div className="plenary-pm-bill-actions">
                          <button
                            type="button"
                            className="plenary-pm-start-btn"
                            onClick={() => handleStartVoting(bill.id)}
                          >
                            Iniciar votação
                          </button>
                          <button
                            type="button"
                            className="plenary-pm-reject-btn"
                            onClick={() => handleRejectBill(bill.id)}
                          >
                            Rejeitar pauta
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {agendaTab === 'all' && (
              <div className="plenary-bill-picker-list">
                {openBills.length === 0 ? (
                  <p className="plenary-modal-text">Nenhuma pauta aguardando votação.</p>
                ) : (
                  openBills.map((bill) => {
                    const inPrio = myPriorities.includes(bill.id);
                    return (
                      <div key={bill.id} className="plenary-bill-picker-item">
                        <div className="plenary-priority-top">
                          <span className="plenary-bill-picker-code">{bill.code}</span>
                          <span className="plenary-modal-author">
                            {bill.isAuthorParliamentarian ? bill.authorName : 'Anônimo'}
                          </span>
                        </div>
                        <p className="plenary-bill-picker-title">{bill.title}</p>
                        <div className="plenary-pm-bill-actions">
                          <button
                            type="button"
                            className="plenary-pm-start-btn"
                            onClick={() => handleAddToPriorities(bill.id)}
                            disabled={inPrio}
                          >
                            {inPrio ? 'Na prioridade ✓' : '+ Trazer para prioridades'}
                          </button>
                          {isPM && (
                            <>
                              <button
                                type="button"
                                className="plenary-pm-start-btn"
                                onClick={() => handleStartVoting(bill.id)}
                              >
                                Votar agora
                              </button>
                              <button
                                type="button"
                                className="plenary-pm-reject-btn"
                                onClick={() => handleRejectBill(bill.id)}
                              >
                                Rejeitar
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {agendaTab === 'members' && isPM && (
              <div className="plenary-bill-picker-list">
                <p className="plenary-priority-hint">
                  Pautas priorizadas pelos parlamentares (somente o Primeiro Ministro escolhe qual vai
                  a votação):
                </p>
                {seats
                  .filter((s) => !s.isPrimeMinister)
                  .map((member) => {
                    const memberPrioIds = allPriorities[member.id] ?? [];
                    const memberBills = memberPrioIds
                      .map((id) => openBills.find((b) => b.id === id))
                      .filter((b): b is ParliamentBill => Boolean(b));
                    const authoredBills = openBills.filter(
                      (b) => b.authorId === member.id && !memberPrioIds.includes(b.id),
                    );
                    const combined = [...memberBills, ...authoredBills];

                    return (
                      <div key={member.id} className="plenary-bill-picker-item">
                        <p className="plenary-bill-picker-title">{member.fullName}</p>
                        {combined.length === 0 ? (
                          <p className="plenary-modal-author">Sem pautas priorizadas ainda.</p>
                        ) : (
                          combined.map((bill) => (
                            <div key={bill.id} className="plenary-member-bill-row">
                              <span>
                                <strong>{bill.code}</strong> — {bill.title}
                              </span>
                              <div className="plenary-pm-bill-actions">
                                <button
                                  type="button"
                                  className="plenary-pm-start-btn"
                                  onClick={() => handleStartVoting(bill.id)}
                                >
                                  Iniciar votação
                                </button>
                                <button
                                  type="button"
                                  className="plenary-pm-reject-btn"
                                  onClick={() => handleRejectBill(bill.id)}
                                >
                                  Rejeitar
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Criar Pauta Modal */}
      {isCreateBillOpen && (
        <div
          className="plenary-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Criar pauta parlamentar"
          onClick={() => setIsCreateBillOpen(false)}
        >
          <div className="plenary-modal" onClick={(e) => e.stopPropagation()}>
            <div className="plenary-modal-head">
              <span className="plenary-modal-code">CRIAR PAUTA</span>
              <button
                type="button"
                className="plenary-modal-close"
                onClick={() => setIsCreateBillOpen(false)}
                aria-label="Fechar"
              >
                ×
              </button>
            </div>
            <input
              type="text"
              className="parlamento-form-input"
              maxLength={90}
              value={newBillTitle}
              onChange={(e) => {
                setNewBillTitle(e.target.value);
                if (newBillError) setNewBillError(null);
              }}
              placeholder="Nome / Título da Pauta"
            />
            <textarea
              className="parlamento-form-textarea"
              maxLength={BILL_MAX_CHARS}
              value={newBillDesc}
              onChange={(e) => {
                setNewBillDesc(e.target.value.slice(0, BILL_MAX_CHARS));
                if (newBillError) setNewBillError(null);
              }}
              placeholder="Texto completo da pauta (até 600 caracteres)..."
            />
            <span className="parlamento-char-counter">
              {newBillDesc.length}/{BILL_MAX_CHARS} caracteres
            </span>
            {newBillError && <p className="signup-photo-error">{newBillError}</p>}
            <button
              type="button"
              className="plenary-menu-action plenary-menu-action--primary"
              onClick={handleCreateBillFromPlenary}
            >
              Salvar Pauta
            </button>
          </div>
        </div>
      )}

      {/* Bottom Hamburger Menu (EXACT 3 OPTIONS: Conferir lista de pautas, Criar pauta, Sair) */}
      {isMenuOpen && (
        <div
          className="plenary-modal-backdrop plenary-menu-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Menu da Plenária"
          onClick={() => setIsMenuOpen(false)}
        >
          <div className="plenary-modal plenary-menu-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="plenary-menu-header">
              <div className="plenary-menu-header-text">
                <span className="plenary-menu-eyebrow">SESSÃO LEGISLATIVA</span>
                <h2 className="plenary-menu-title">PLENÁRIA</h2>
              </div>
              <button
                type="button"
                className="plenary-menu-close"
                onClick={() => setIsMenuOpen(false)}
                aria-label="Fechar menu"
              >
                ×
              </button>
            </div>

            <div className="plenary-menu-body">
              <button
                type="button"
                className="plenary-menu-btn"
                onClick={() => {
                  setIsMenuOpen(false);
                  setAgendaTab('priorities');
                  setIsAgendaSheetOpen(true);
                }}
              >
                <span className="plenary-menu-btn-icon" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 20 20" fill="none">
                    <rect x="3" y="2.5" width="14" height="15" rx="2" stroke="currentColor" strokeWidth="1.6" />
                    <line x1="6.5" y1="7" x2="13.5" y2="7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                    <line x1="6.5" y1="10.5" x2="13.5" y2="10.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                    <line x1="6.5" y1="14" x2="10.5" y2="14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                </span>
                <span className="plenary-menu-btn-label">Conferir lista de pautas</span>
                <span className="plenary-menu-btn-chevron" aria-hidden="true">›</span>
              </button>

              <button
                type="button"
                className="plenary-menu-btn"
                onClick={() => {
                  setIsMenuOpen(false);
                  setIsCreateBillOpen(true);
                }}
              >
                <span className="plenary-menu-btn-icon" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 20 20" fill="none">
                    <path d="M10 4.5V15.5M4.5 10H15.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                  </svg>
                </span>
                <span className="plenary-menu-btn-label">Criar pauta</span>
                <span className="plenary-menu-btn-chevron" aria-hidden="true">›</span>
              </button>

              <div className="plenary-menu-divider" aria-hidden="true" />

              <button
                type="button"
                className="plenary-menu-btn plenary-menu-btn--exit"
                onClick={onExit}
              >
                <span className="plenary-menu-btn-icon" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 20 20" fill="none">
                    <path
                      d="M8 3.5H5.5C4.4 3.5 3.5 4.4 3.5 5.5V14.5C3.5 15.6 4.4 16.5 5.5 16.5H8"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                    />
                    <path
                      d="M12.5 6.5L16 10L12.5 13.5M15.5 10H8"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                <span className="plenary-menu-btn-label">Sair</span>
                <span className="plenary-menu-btn-chevron" aria-hidden="true">›</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Classical Header */}
      <header className="plenary-header">
        <PlenaryCrestSvg />
        <h1 className="plenary-title">PARLAMENTO DE TRADITIO</h1>
        <p className="plenary-subtitle">SESSÃO DE DISCUSSÃO E VOTAÇÃO • PLENÁRIA</p>
      </header>

      {sessionNotice && (
        <div className="plenary-notice-bar" role="status">
          {sessionNotice}
        </div>
      )}

      <div className="plenary-body">
        {/* Card 1: STATUS DA VOTAÇÃO */}
        <section className="plenary-status-card" aria-label="Status da Votação">
          <div className="plenary-status-tab">STATUS DA VOTAÇÃO</div>
          <div className="plenary-status-grid">
            <div className="plenary-status-col">
              <span className="plenary-status-label">Resultado :</span>
              <span className="plenary-status-value">{resultSummaryText}</span>
              <span
                className={`plenary-status-pill ${
                  isApprovedByJustice || isApproved
                    ? 'plenary-status-pill--green'
                    : isRejected || activeBill?.vetoed
                      ? 'plenary-status-pill--red'
                      : 'plenary-status-pill--blue'
                }`}
              >
                {resultPillText}
              </span>
            </div>

            <div className="plenary-status-divider" aria-hidden="true" />

            <div className="plenary-status-col">
              <span className="plenary-status-label">Vetação :</span>
              <span className="plenary-status-value">
                {activeBill?.vetoed ? 'Vetado' : 'Não vetado'}
              </span>
              <span
                className={`plenary-status-pill ${
                  activeBill?.vetoed ? 'plenary-status-pill--red' : 'plenary-status-pill--blue'
                }`}
              >
                {activeBill?.vetoed ? 'VETADO' : 'NÃO VETADO'}
              </span>
            </div>
          </div>

          {/* Prime Minister Controls inside Voting Status when a bill is active */}
          {isPM && activeBill && activeBill.status === 'voting' && (
            <div className="plenary-pm-status-bar">
              {bothOtherVotedYes && !activeBill.vetoed && (
                <button
                  type="button"
                  className="plenary-pm-reject-btn"
                  onClick={handleVetoWithJusticePetition}
                >
                  Vetar (Gerar Petição à Justiça)
                </button>
              )}
              {activeBill.vetoPetitionPending && (
                <button
                  type="button"
                  className="plenary-pm-justice-btn"
                  onClick={handleJusticeApprove}
                >
                  Decisão da Justiça: Aprovar
                </button>
              )}
              {!activeBill.vetoPetitionPending && hasFullQuorum && (
                <button
                  type="button"
                  className="plenary-pm-start-btn"
                  onClick={handleConcludeVote}
                >
                  Encerrar votação
                </button>
              )}
            </div>
          )}
        </section>

        {/* Card 2: PAUTA DE DISCUSSÃO (double-click to open full text) */}
        <section
          className="plenary-bill-card"
          onClick={handleBillCardTap}
          onDoubleClick={() => {
            if (activeBill) setIsBillModalOpen(true);
          }}
          role="button"
          tabIndex={0}
          aria-label="Pauta de Discussão (clique duas vezes para ler o texto completo)"
        >
          <div className="plenary-bill-seal" aria-hidden="true">
            <span className="plenary-bill-seal-ribbon" />
            <span className="plenary-bill-seal-circle" />
          </div>

          <div className="plenary-bill-header">
            <span className="plenary-bill-icon" aria-hidden="true">
              <svg width="16" height="18" viewBox="0 0 18 20" fill="none">
                <rect x="2" y="3" width="14" height="15" rx="2" fill="#C7AE6A" />
                <rect x="6" y="1" width="6" height="3.5" rx="1" fill="#8C7338" />
                <line x1="5" y1="8.5" x2="13" y2="8.5" stroke="#FFFFFF" strokeWidth="1.5" />
                <line x1="5" y1="12" x2="13" y2="12" stroke="#FFFFFF" strokeWidth="1.5" />
                <line x1="5" y1="15" x2="10" y2="15" stroke="#FFFFFF" strokeWidth="1.5" />
              </svg>
            </span>
            <span className="plenary-bill-heading">PAUTA DE DISCUSSÃO</span>
            {activeBill && <span className="plenary-bill-code">{activeBill.code}</span>}
          </div>

          <div className="plenary-bill-content">
            <p className="plenary-bill-label">Pauta:</p>
            <p className="plenary-bill-title">
              {activeBill
                ? activeBill.title
                : isPM
                  ? 'Abra o menu ☰ → "Conferir lista de pautas" para iniciar uma votação.'
                  : 'Aguardando o Primeiro Ministro iniciar a votação.'}
            </p>
            {activeBill && (
              <p className="plenary-bill-hint">Clique 2× para ler o texto completo</p>
            )}
          </div>
        </section>

        {/* 3 Parliamentary Seat Cards */}
        <section className="plenary-members-list" aria-label="Parlamentares em sessão">
          {seats.map((seat, idx) => {
            const isMe = seat.id === currentUserId;
            const isPresent = presentIds.includes(seat.id);
            const avatarId = avatars[seat.id] ?? defaultAvatarForIndex(idx);
            const vote = activeBill?.votes[seat.id];
            const isAuthor = activeBill && activeBill.authorId === seat.id;
            const showMyVoteControls = Boolean(
              isMe && activeBill && activeBill.status === 'voting' && hasFullQuorum && isPresent,
            );

            return (
              <div key={seat.id} className="plenary-member-slot">
                <article
                  className={`plenary-member-card ${!isPresent ? 'plenary-member-card--absent' : ''}`}
                >
                  <button
                    type="button"
                    className={`plenary-member-avatar-btn ${
                      isMe ? 'plenary-member-avatar-btn--editable' : ''
                    }`}
                    onClick={() => {
                      if (isMe) setIsAvatarModalOpen(true);
                    }}
                    aria-label={isMe ? 'Trocar seu avatar parlamentar' : seat.fullName}
                    title={
                      isMe ? 'Toque para escolher seu avatar (4 Homens / 4 Mulheres)' : undefined
                    }
                  >
                    <ParliamentAvatarSvg avatarId={avatarId} size={66} />
                  </button>

                  <div className="plenary-member-info">
                    <p className="plenary-member-role">{seat.roleTitle}</p>
                    <p className="plenary-member-name">{seat.fullName}</p>
                    <div className="plenary-member-status-row">
                      <span className="plenary-member-status">
                        {!isPresent
                          ? 'Ausente'
                          : isAuthor
                            ? 'Propondo a Pauta'
                            : 'Votando'}
                      </span>
                      {!isMe && isPM && (
                        <button
                          type="button"
                          className="plenary-presence-btn"
                          onClick={() => handleToggleSeatPresence(seat.id)}
                        >
                          {isPresent ? 'Marcar saída' : 'Retornar'}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="plenary-vote-col">
                    <span className="plenary-vote-label">Voto</span>
                    <div
                      className={`plenary-vote-circle ${
                        vote === 'yes'
                          ? 'plenary-vote-circle--yes'
                          : vote === 'no'
                            ? 'plenary-vote-circle--no'
                            : 'plenary-vote-circle--pending'
                      }`}
                      role="img"
                      aria-label={
                        vote === 'yes'
                          ? `Voto de ${seat.fullName}: Aprovado`
                          : vote === 'no'
                            ? `Voto de ${seat.fullName}: Reprovado`
                            : `Voto de ${seat.fullName}: Pendente`
                      }
                    >
                      {vote === 'yes' ? (
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <path
                            d="M5 12.5L10 17.5L19 7.5"
                            stroke="#FFFFFF"
                            strokeWidth="3.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      ) : vote === 'no' ? (
                        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <path
                            d="M6 6L18 18M18 6L6 18"
                            stroke="#FFFFFF"
                            strokeWidth="3.5"
                            strokeLinecap="round"
                          />
                        </svg>
                      ) : (
                        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                          <circle cx="5" cy="5" r="3.5" fill="#FFFFFF" />
                        </svg>
                      )}
                    </div>
                  </div>
                </article>

                {showMyVoteControls && (
                  <div className="plenary-my-vote-tray" aria-label="Registrar seu voto">
                    <div className="plenary-my-vote-choices">
                      <button
                        type="button"
                        className={`plenary-vote-choice-btn plenary-vote-choice-btn--approve ${
                          pendingMyVote === 'yes' ? 'plenary-vote-choice-btn--selected' : ''
                        }`}
                        onClick={() => setPendingMyVote('yes')}
                      >
                        Aprovar
                      </button>
                      <button
                        type="button"
                        className={`plenary-vote-choice-btn plenary-vote-choice-btn--reject ${
                          pendingMyVote === 'no' ? 'plenary-vote-choice-btn--selected' : ''
                        }`}
                        onClick={() => setPendingMyVote('no')}
                      >
                        Reprovar
                      </button>
                    </div>
                    <button
                      type="button"
                      className="plenary-vote-confirm-btn"
                      disabled={!pendingMyVote}
                      onClick={() => handleConfirmMyVote(seat)}
                    >
                      Confirmar
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      </div>

      {/* Bottom Gold-Bordered Hamburger Menu Button */}
      <footer className="plenary-footer">
        <button
          type="button"
          className="plenary-hamburger-btn"
          onClick={() => setIsMenuOpen(true)}
          aria-label="Abrir menu da Plenária"
        >
          <svg
            width="26"
            height="21"
            viewBox="0 0 26 21"
            fill="none"
            aria-hidden="true"
            className="plenary-hamburger-svg"
          >
            <rect x="0" y="2" width="26" height="3" rx="1.5" fill="#d4b46a" />
            <rect x="0" y="9" width="26" height="3" rx="1.5" fill="#d4b46a" />
            <rect x="0" y="16" width="26" height="3" rx="1.5" fill="#d4b46a" />
          </svg>
        </button>
      </footer>
    </main>
  );
}
