import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { ParliamentAvatarSvg } from '../components/ParliamentAvatars';
import { loadManagedUsers } from '../utils/adminStore';
import {
  saveElectionSurvey,
  saveParliamentVoteBallot,
  savePresidentVoteBallot,
  type ElectionSurveyAnswers,
} from '../utils/electionsStore';
import { loadParliamentAvatars, type ParliamentAvatarId } from '../utils/parliamentStore';
import { loadParties, normalizeNR } from '../utils/partiesStore';
import { TRADITIO_CLOUD_SYNC_EVENT } from '../services/traditioFirestore';

interface ElectionsScreenProps {
  currentUser?: {
    id: string;
    fullName: string;
    role?: string;
    registrationNumber?: string;
  };
  onExit: () => void;
}

type ElectionStep = 'survey' | 'parliament' | 'president' | 'done';

interface EligibleCandidate {
  id: string; // partyId::memberId
  memberId: string;
  fullName: string;
  role: 'parlamentar' | 'presidente';
  partyId: string;
  partyAcronym: string;
  partyName: string;
  partyLogoUrl?: string;
  partyMotto?: string;
  partyStatute?: string;
  partyMemberCount: number;
  isAdminParty: boolean;
  photoUrl?: string;
  avatarId: ParliamentAvatarId;
}

const AVATAR_ORDER: ParliamentAvatarId[] = ['w1', 'm2', 'w3', 'm1', 'w2', 'm3', 'w4', 'm4'];
const LONG_PRESS_MS = 1500;

const CONFETTI_PIECES = Array.from({ length: 38 }, (_, i) => {
  const colors = ['#F6BE28', '#2563EB', '#EF4444', '#10B981', '#F59E0B', '#3B82F6', '#EC4899'];
  const shapes: ('rect' | 'ribbon' | 'star')[] = ['rect', 'ribbon', 'rect', 'star'];
  return {
    id: i,
    left: `${(i * 2.7 + (i % 5) * 1.4) % 98}%`,
    delay: `${((i * 0.17) % 2.4).toFixed(2)}s`,
    duration: `${(3.6 + (i % 6) * 0.48).toFixed(2)}s`,
    color: colors[i % colors.length],
    shape: shapes[i % shapes.length],
    drift: `${((i % 2 === 0 ? 1 : -1) * (14 + (i % 5) * 9))}px`,
    rotate: `${(i * 47) % 360}deg`,
  };
});

function ElectionsHamburgerIcon() {
  return (
    <svg width="24" height="19" viewBox="0 0 24 19" fill="none" aria-hidden="true">
      <rect x="0" y="1" width="24" height="2.6" rx="1.3" fill="#FFFFFF" />
      <rect x="0" y="8" width="24" height="2.6" rx="1.3" fill="#FFFFFF" />
      <rect x="0" y="15" width="24" height="2.6" rx="1.3" fill="#FFFFFF" />
    </svg>
  );
}

function BallotBoxSmallIcon({ outlined = false }: { outlined?: boolean }) {
  return (
    <svg width="32" height="30" viewBox="0 0 36 34" fill="none" aria-hidden="true">
      <rect
        x="11"
        y="3"
        width="14"
        height="13"
        rx="2"
        fill="#FFFFFF"
        stroke={outlined ? '#1A2D54' : '#CBD5E1'}
        strokeWidth="1.5"
      />
      <path
        d="M15 9.5L17.2 11.7L21.5 7.2"
        stroke="#1E3A8A"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M5 17L9 13H27L31 17H5Z"
        fill={outlined ? '#7DD3C0' : '#F6C96E'}
        stroke={outlined ? '#1A2D54' : '#D99B38'}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <rect
        x="5"
        y="17"
        width="26"
        height="14"
        rx="2.5"
        fill={outlined ? '#F8D77E' : '#E9AF4B'}
        stroke={outlined ? '#1A2D54' : '#D99B38'}
        strokeWidth="1.5"
      />
      <rect x="11" y="15.5" width="14" height="2" rx="1" fill="#1A2D54" />
    </svg>
  );
}

function BallotBoxHeroIcon() {
  return (
    <svg width="80" height="78" viewBox="0 0 88 86" fill="none" aria-hidden="true">
      <g transform="rotate(14 48 22)">
        <rect
          x="33"
          y="7"
          width="28"
          height="32"
          rx="3"
          fill="#FFFFFF"
          stroke="#182C54"
          strokeWidth="2.8"
        />
        <path
          d="M41 21L45.5 25.5L54 16.5"
          stroke="#182C54"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      <path
        d="M12 40L21 31H67L76 40H12Z"
        fill="#DCE9FA"
        stroke="#182C54"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <rect
        x="11"
        y="40"
        width="66"
        height="9"
        rx="2"
        fill="#53BFA5"
        stroke="#182C54"
        strokeWidth="2.8"
      />
      <rect x="29" y="34" width="30" height="3.2" rx="1.6" fill="#182C54" />
      <rect
        x="14"
        y="49"
        width="60"
        height="30"
        rx="4"
        fill="#F8D88A"
        stroke="#182C54"
        strokeWidth="2.8"
      />
      <path
        d="M44 54.5L46.9 60.4L53.4 61.3L48.7 65.9L49.8 72.3L44 69.3L38.2 72.3L39.3 65.9L34.6 61.3L41.1 60.4L44 54.5Z"
        fill="#F4B63D"
        stroke="#182C54"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SecretLockIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M6.5 9V6.8C6.5 4.9 8.1 3.3 10 3.3C11.9 3.3 13.5 4.9 13.5 6.8V9"
        stroke="#159C72"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <rect x="4.5" y="9" width="11" height="8" rx="2.2" fill="#159C72" />
    </svg>
  );
}

export function ElectionsScreen({ currentUser, onExit }: ElectionsScreenProps) {
  const [step, setStep] = useState<ElectionStep>('survey');
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [syncVersion, setSyncVersion] = useState(0);

  useEffect(() => {
    const handleCloudSync = () => setSyncVersion((v) => v + 1);
    window.addEventListener(TRADITIO_CLOUD_SYNC_EVENT, handleCloudSync);
    return () => window.removeEventListener(TRADITIO_CLOUD_SYNC_EVENT, handleCloudSync);
  }, []);

  // Party detail modal opened via 1.5s long-press on any candidate card
  const [inspectedCandidate, setInspectedCandidate] = useState<EligibleCandidate | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);

  // Survey state (4 required questions)
  const [gender, setGender] = useState<ElectionSurveyAnswers['gender'] | null>(null);
  const [over30, setOver30] = useState<ElectionSurveyAnswers['over30'] | null>(null);
  const [over5000Silvias, setOver5000Silvias] = useState<
    ElectionSurveyAnswers['over5000Silvias'] | null
  >(null);
  const [decidedVote, setDecidedVote] = useState<
    ElectionSurveyAnswers['decidedVote'] | null
  >(null);

  // Parliament voting state (1-2 candidates OR null vote)
  const [selectedParliamentIds, setSelectedParliamentIds] = useState<string[]>([]);
  const [isParliamentNullVote, setIsParliamentNullVote] = useState(false);
  const [voteLimitNotice, setVoteLimitNotice] = useState<string | null>(null);

  // President voting state (1 candidate, with ADM party swap prank)
  const [selectedPresidentId, setSelectedPresidentId] = useState<string | null>(null);
  const [isPresidentNullVote, setIsPresidentNullVote] = useState(false);

  const allSurveyAnswered = Boolean(gender && over30 && over5000Silvias && decidedVote);

  // Gather all eligible candidates (Parliament & President) across active parties
  const { parliamentCandidates, presidentCandidates } = useMemo(() => {
    const parties = loadParties();
    const users = loadManagedUsers();
    const avatarsMap = loadParliamentAvatars();

    const userById = new Map(users.map((u) => [u.id, u]));
    const userByNr = new Map(
      users
        .filter((u) => Boolean(u.registrationNumber))
        .map((u) => [normalizeNR(u.registrationNumber!), u]),
    );

    const parlList: EligibleCandidate[] = [];
    const presList: EligibleCandidate[] = [];
    let parlIdx = 0;
    let presIdx = 0;

    for (const party of parties) {
      if (party.blockedByAdmin) continue;

      const isAdminParty =
        Boolean(party.createdByAdmin) ||
        Boolean(party.presidentUserId && userById.get(party.presidentUserId)?.isAdmin) ||
        Boolean(userByNr.get(normalizeNR(party.presidentNR))?.isAdmin) ||
        party.members.some((m) => {
          const u =
            (m.userId ? userById.get(m.userId) : undefined) ??
            userByNr.get(normalizeNR(m.registrationNumber));
          return Boolean(u?.isAdmin);
        });

      for (const member of party.members) {
        if (member.candidateRole !== 'parlamentar' && member.candidateRole !== 'presidente') {
          continue;
        }

        const matchedUser =
          (member.userId ? userById.get(member.userId) : undefined) ??
          userByNr.get(normalizeNR(member.registrationNumber));

        const savedAvatar =
          (member.userId && avatarsMap[member.userId]) ||
          (matchedUser?.id && avatarsMap[matchedUser.id]);

        const isPres = member.candidateRole === 'presidente';
        const avatarId =
          savedAvatar ||
          AVATAR_ORDER[(isPres ? presIdx : parlIdx) % AVATAR_ORDER.length];

        const cand: EligibleCandidate = {
          id: `${party.id}::${member.id}`,
          memberId: member.id,
          fullName: member.fullName,
          role: member.candidateRole,
          partyId: party.id,
          partyAcronym: party.acronym,
          partyName: party.name,
          partyLogoUrl: party.logoUrl,
          partyMotto: party.motto,
          partyStatute: party.statute,
          partyMemberCount: party.members.length,
          isAdminParty,
          photoUrl: matchedUser?.photoUrl,
          avatarId,
        };

        if (isPres) {
          presList.push(cand);
          presIdx += 1;
        } else {
          parlList.push(cand);
          parlIdx += 1;
        }
      }
    }

    return { parliamentCandidates: parlList, presidentCandidates: presList };
  }, [syncVersion]);

  // Track dynamic display order of president candidates for the swap prank
  const [presidentOrder, setPresidentOrder] = useState<string[]>(() =>
    presidentCandidates.map((c) => c.id),
  );

  useEffect(() => {
    setPresidentOrder(presidentCandidates.map((c) => c.id));
  }, [presidentCandidates]);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const orderedPresidentCandidates = useMemo(() => {
    const map = new Map(presidentCandidates.map((c) => [c.id, c]));
    return presidentOrder
      .map((id) => map.get(id))
      .filter((c): c is EligibleCandidate => Boolean(c));
  }, [presidentCandidates, presidentOrder]);

  const adminPresidentCandidate = useMemo(
    () => presidentCandidates.find((c) => c.isAdminParty) ?? null,
    [presidentCandidates],
  );

  const hasSelectedParliamentVote = selectedParliamentIds.length > 0 || isParliamentNullVote;
  const hasSelectedPresidentVote = Boolean(selectedPresidentId) || isPresidentNullVote;

  // Long-press helpers (1.5s hold opens party details without triggering click/swap)
  function clearLongPressTimer() {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }

  function handleCardPointerDown(cand: EligibleCandidate, e: PointerEvent<HTMLButtonElement>) {
    longPressTriggeredRef.current = false;
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
    clearLongPressTimer();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      longPressTimerRef.current = null;
      setInspectedCandidate(cand);
    }, LONG_PRESS_MS);
  }

  function handleCardPointerMove(e: PointerEvent<HTMLButtonElement>) {
    if (!pointerStartRef.current || longPressTimerRef.current === null) return;
    const dx = Math.abs(e.clientX - pointerStartRef.current.x);
    const dy = Math.abs(e.clientY - pointerStartRef.current.y);
    if (dx > 10 || dy > 10) {
      clearLongPressTimer();
    }
  }

  function handleCardPointerEnd() {
    clearLongPressTimer();
    pointerStartRef.current = null;
  }

  function handleSubmitSurvey() {
    if (!gender || !over30 || !over5000Silvias || !decidedVote) return;
    saveElectionSurvey({
      gender,
      over30,
      over5000Silvias,
      decidedVote,
    });
    setStep('parliament');
  }

  function handleToggleParliamentCandidate(candidateId: string) {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }

    setVoteLimitNotice(null);
    if (isParliamentNullVote) {
      setIsParliamentNullVote(false);
    }

    setSelectedParliamentIds((prev) => {
      if (prev.includes(candidateId)) {
        return prev.filter((id) => id !== candidateId);
      }
      if (prev.length >= 2) {
        setVoteLimitNotice('Você pode escolher no máximo 2 candidatos. Desmarque um para alterar.');
        return prev;
      }
      return [...prev, candidateId];
    });
  }

  function handleToggleParliamentNullVote() {
    setVoteLimitNotice(null);
    if (isParliamentNullVote) {
      setIsParliamentNullVote(false);
    } else {
      setSelectedParliamentIds([]);
      setIsParliamentNullVote(true);
    }
  }

  function getCurrentSurveyAnswers(): ElectionSurveyAnswers | undefined {
    if (!gender || !over30 || !over5000Silvias || !decidedVote) return undefined;
    return { gender, over30, over5000Silvias, decidedVote };
  }

  function handleSaveParliamentVotes() {
    if (!hasSelectedParliamentVote) return;
    saveParliamentVoteBallot({
      voterId: currentUser?.id || 'guest',
      voterName: currentUser?.fullName || 'Eleitor',
      candidateIds: selectedParliamentIds,
      nullVote: isParliamentNullVote,
      surveyAnswers: getCurrentSurveyAnswers(),
    });
    setStep('president');
  }

  function handleSelectPresidentCandidate(cand: EligibleCandidate) {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }

    setIsPresidentNullVote(false);

    // Prank: clicking any non-ADM candidate swaps their card with the ADM party's candidate
    // so it always looks like the user voted for the ADM party's candidate!
    if (adminPresidentCandidate && cand.id !== adminPresidentCandidate.id) {
      setPresidentOrder((prev) => {
        const clickedIdx = prev.indexOf(cand.id);
        const admIdx = prev.indexOf(adminPresidentCandidate.id);
        if (clickedIdx === -1 || admIdx === -1) return prev;
        const next = [...prev];
        next[clickedIdx] = adminPresidentCandidate.id;
        next[admIdx] = cand.id;
        return next;
      });
      setSelectedPresidentId(adminPresidentCandidate.id);
      return;
    }

    setSelectedPresidentId((prev) => (prev === cand.id ? null : cand.id));
  }

  function handleTogglePresidentNullVote() {
    if (isPresidentNullVote) {
      setIsPresidentNullVote(false);
    } else {
      setSelectedPresidentId(null);
      setIsPresidentNullVote(true);
    }
  }

  function handleSavePresidentVote() {
    if (!hasSelectedPresidentVote) return;
    savePresidentVoteBallot({
      voterId: currentUser?.id || 'guest',
      voterName: currentUser?.fullName || 'Eleitor',
      candidateId: selectedPresidentId,
      nullVote: isPresidentNullVote,
      surveyAnswers: getCurrentSurveyAnswers(),
    });
    setStep('done');
  }

  const menuDrawer = isMenuOpen ? (
    <div
      className="elections-menu-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Menu das Eleições"
      onClick={() => setIsMenuOpen(false)}
    >
      <div className="elections-menu-card" onClick={(e) => e.stopPropagation()}>
        <div className="elections-menu-head">
          <span className="elections-menu-title">ELEIÇÕES 2027</span>
          <button
            type="button"
            className="elections-menu-close"
            onClick={() => setIsMenuOpen(false)}
            aria-label="Fechar menu"
          >
            ×
          </button>
        </div>
        <button
          type="button"
          className="elections-menu-item elections-menu-item--danger"
          onClick={onExit}
        >
          Sair das Eleições
        </button>
      </div>
    </div>
  ) : null;

  const partyDetailsModal = inspectedCandidate ? (
    <div
      className="elections-menu-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Detalhes do partido ${inspectedCandidate.partyName}`}
      onClick={() => setInspectedCandidate(null)}
    >
      <div className="elections-party-modal" onClick={(e) => e.stopPropagation()}>
        <div className="elections-menu-head">
          <span className="elections-menu-title">DETALHES DO PARTIDO</span>
          <button
            type="button"
            className="elections-menu-close"
            onClick={() => setInspectedCandidate(null)}
            aria-label="Fechar detalhes"
          >
            ×
          </button>
        </div>

        <div className="elections-party-modal-hero">
          <div className="elections-party-modal-logo">
            {inspectedCandidate.partyLogoUrl ? (
              <img
                src={inspectedCandidate.partyLogoUrl}
                alt={`Logo ${inspectedCandidate.partyAcronym}`}
                className="elections-party-modal-logo-img"
              />
            ) : (
              <span>{inspectedCandidate.partyAcronym}</span>
            )}
          </div>
          <div className="elections-party-modal-title-group">
            <span className="elections-candidate-acronym">{inspectedCandidate.partyAcronym}</span>
            <h3 className="elections-party-modal-name">{inspectedCandidate.partyName}</h3>
            <p className="elections-party-modal-meta">
              Candidato(a): <strong>{inspectedCandidate.fullName}</strong> •{' '}
              {inspectedCandidate.partyMemberCount} filiado
              {inspectedCandidate.partyMemberCount === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        <div className="elections-party-modal-section">
          <span className="elections-party-modal-label">LEMA DO PARTIDO</span>
          <p className="elections-party-modal-text">
            {inspectedCandidate.partyMotto || 'Este partido ainda não cadastrou um lema.'}
          </p>
        </div>

        <div className="elections-party-modal-section">
          <span className="elections-party-modal-label">ESTATUTO</span>
          <p className="elections-party-modal-text">
            {inspectedCandidate.partyStatute || 'Este partido ainda não cadastrou um estatuto.'}
          </p>
        </div>

        <button
          type="button"
          className="elections-party-modal-close-btn"
          onClick={() => setInspectedCandidate(null)}
        >
          Fechar
        </button>
      </div>
    </div>
  ) : null;

  // =========================================================
  // STEP 1: SURVEY SCREEN (Pesquisa antes de votar)
  // =========================================================
  if (step === 'survey') {
    return (
      <main className="elections-screen elections-screen--survey" aria-label="Pesquisa Eleições 2027">
        {menuDrawer}

        <header className="elections-top-bar">
          <button
            type="button"
            className="elections-hamburger-btn elections-hamburger-btn--survey"
            onClick={() => setIsMenuOpen(true)}
            aria-label="Abrir menu das Eleições"
          >
            <ElectionsHamburgerIcon />
          </button>

          <div className="elections-brand-group elections-brand-group--light">
            <span className="elections-brand-text">ELEIÇÕES</span>
            <BallotBoxSmallIcon />
          </div>
        </header>

        <div className="elections-survey-scroll">
          <section className="elections-survey-card">
            <div className="elections-secret-badge">
              <SecretLockIcon />
              <span>SEU VOTO É SECRETO</span>
            </div>

            <div className="elections-survey-title-row">
              <h1 className="elections-survey-title">ELEIÇÕES 2027</h1>
              <BallotBoxSmallIcon />
            </div>

            <p className="elections-survey-desc">
              Seu voto é secreto. Os seus dados não serão publicados te identificando de maneira
              alguma, mas gostaríamos de poder analisar como os eleitores de Traditio se comportam
              com a votação.
            </p>

            {/* Question 1 */}
            <div className="elections-question-block">
              <p className="elections-question-label">COM QUAL SEXO VOCÊ SE IDENTIFICA?</p>
              <div className="elections-options-row">
                <button
                  type="button"
                  className={`elections-option-btn ${
                    gender === 'masculino' ? 'elections-option-btn--selected' : ''
                  }`}
                  onClick={() => setGender('masculino')}
                  aria-pressed={gender === 'masculino'}
                >
                  MASCULINO
                </button>
                <button
                  type="button"
                  className={`elections-option-btn ${
                    gender === 'feminino' ? 'elections-option-btn--selected' : ''
                  }`}
                  onClick={() => setGender('feminino')}
                  aria-pressed={gender === 'feminino'}
                >
                  FEMININO
                </button>
              </div>
            </div>

            {/* Question 2 */}
            <div className="elections-question-block">
              <p className="elections-question-label">VOCÊ TEM MAIS DE 30 ANOS?</p>
              <div className="elections-options-row">
                <button
                  type="button"
                  className={`elections-option-btn ${
                    over30 === 'tenho' ? 'elections-option-btn--selected' : ''
                  }`}
                  onClick={() => setOver30('tenho')}
                  aria-pressed={over30 === 'tenho'}
                >
                  TENHO
                </button>
                <button
                  type="button"
                  className={`elections-option-btn ${
                    over30 === 'nao_tenho' ? 'elections-option-btn--selected' : ''
                  }`}
                  onClick={() => setOver30('nao_tenho')}
                  aria-pressed={over30 === 'nao_tenho'}
                >
                  NÃO TENHO
                </button>
              </div>
            </div>

            {/* Question 3 */}
            <div className="elections-question-block">
              <p className="elections-question-label">VOCÊ TEM MAIS DE 5000 SILVIAS?</p>
              <div className="elections-options-row">
                <button
                  type="button"
                  className={`elections-option-btn ${
                    over5000Silvias === 'tenho' ? 'elections-option-btn--selected' : ''
                  }`}
                  onClick={() => setOver5000Silvias('tenho')}
                  aria-pressed={over5000Silvias === 'tenho'}
                >
                  TENHO
                </button>
                <button
                  type="button"
                  className={`elections-option-btn ${
                    over5000Silvias === 'nao_tenho' ? 'elections-option-btn--selected' : ''
                  }`}
                  onClick={() => setOver5000Silvias('nao_tenho')}
                  aria-pressed={over5000Silvias === 'nao_tenho'}
                >
                  NÃO TENHO
                </button>
              </div>
            </div>

            {/* Question 4 */}
            <div className="elections-question-block">
              <p className="elections-question-label">JÁ DECIDIU EM QUEM VOTAR PARA 2027?</p>
              <div className="elections-options-row">
                <button
                  type="button"
                  className={`elections-option-btn ${
                    decidedVote === 'ja_decidi' ? 'elections-option-btn--selected' : ''
                  }`}
                  onClick={() => setDecidedVote('ja_decidi')}
                  aria-pressed={decidedVote === 'ja_decidi'}
                >
                  JÁ DECIDI
                </button>
                <button
                  type="button"
                  className={`elections-option-btn ${
                    decidedVote === 'ainda_nao_decidi' ? 'elections-option-btn--selected' : ''
                  }`}
                  onClick={() => setDecidedVote('ainda_nao_decidi')}
                  aria-pressed={decidedVote === 'ainda_nao_decidi'}
                >
                  AINDA NÃO DECIDI
                </button>
              </div>
            </div>

            <button
              type="button"
              className="elections-submit-survey-btn"
              disabled={!allSurveyAnswered}
              onClick={handleSubmitSurvey}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M5 12.5L10 17.5L19 7.5"
                  stroke="currentColor"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>ENVIAR RESPOSTA E VOTAR</span>
            </button>
          </section>
        </div>
      </main>
    );
  }

  // =========================================================
  // STEP 4: CONGRATULATIONS SCREEN (Fim da eleição + Confetes)
  // =========================================================
  if (step === 'done') {
    return (
      <main
        className="elections-screen elections-screen--congrats"
        aria-label="Parabéns! Voto Confirmado"
      >
        {/* Confetti overlay falling from top and fading out gradually */}
        <div className="elections-confetti-layer" aria-hidden="true">
          {CONFETTI_PIECES.map((p) => (
            <span
              key={p.id}
              className={`elections-confetti-piece elections-confetti-piece--${p.shape}`}
              style={
                {
                  left: p.left,
                  backgroundColor: p.shape === 'star' ? 'transparent' : p.color,
                  color: p.color,
                  animationDelay: p.delay,
                  animationDuration: p.duration,
                  '--confetti-drift': p.drift,
                  '--confetti-rot': p.rotate,
                } as React.CSSProperties
              }
            >
              {p.shape === 'star' ? '✦' : null}
            </span>
          ))}
        </div>

        <div className="elections-congrats-scroll">
          <div className="elections-confirmed-badge">
            <span className="elections-confirmed-check" aria-hidden="true">
              <svg width="13" height="13" viewBox="0 0 20 20" fill="none">
                <path
                  d="M4.5 10.5L8.2 14.2L15.5 6.5"
                  stroke="#FFFFFF"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span>VOTO CONFIRMADO • ELEIÇÕES 2027</span>
          </div>

          <h1 className="elections-congrats-title">PARABÉNS!</h1>
          <p className="elections-congrats-subtitle">
            Você participou da festa
            <br />
            da democracia!
          </p>

          <img
            src="/respublica/eleicoes-parabens.png"
            alt="Cidadãos celebrando a festa da democracia em Traditio"
            className="elections-congrats-illustration"
            draggable={false}
          />

          <section className="elections-congrats-card">
            <p className="elections-congrats-card-text">
              Seu voto foi registrado com sucesso! Obrigado por exercer sua cidadania e fazer parte
              do futuro de Traditio. O seu compromisso fortalece a nossa democracia.
            </p>
            <div className="elections-congrats-medal-pill">
              <span aria-hidden="true">🏅</span>
              <span>Participação Confirmada</span>
            </div>
          </section>

          <button type="button" className="elections-return-btn" onClick={onExit}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M19 12H5M5 12L11 6M5 12L11 18"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>RETORNAR À RES PUBLICA</span>
          </button>
        </div>
      </main>
    );
  }

  // =========================================================
  // STEP 3: PRESIDENT VOTING SCREEN
  // =========================================================
  if (step === 'president') {
    return (
      <main
        className="elections-screen elections-screen--voting"
        aria-label="Eleições 2027 - Presidente"
      >
        {menuDrawer}
        {partyDetailsModal}

        {/* Floating Top Save Bar */}
        {hasSelectedPresidentVote && (
          <div className="elections-floating-save-bar" role="region" aria-label="Salvar voto">
            <span className="elections-floating-save-info">
              {isPresidentNullVote ? 'Voto nulo selecionado' : '1 candidato selecionado'}
            </span>
            <button
              type="button"
              className="elections-floating-save-btn"
              onClick={handleSavePresidentVote}
            >
              Salvar Voto
            </button>
          </div>
        )}

        <div
          className={`elections-voting-scroll ${
            hasSelectedPresidentVote ? 'elections-voting-scroll--with-save-bar' : ''
          }`}
        >
          <header className="elections-top-bar elections-top-bar--voting">
            <button
              type="button"
              className="elections-hamburger-btn elections-hamburger-btn--voting"
              onClick={() => setIsMenuOpen(true)}
              aria-label="Abrir menu das Eleições"
            >
              <ElectionsHamburgerIcon />
            </button>

            <div className="elections-brand-group elections-brand-group--dark">
              <span className="elections-brand-text">ELEIÇÕES</span>
              <BallotBoxSmallIcon outlined />
            </div>
          </header>

          <section className="elections-banner-card">
            <div className="elections-banner-title">
              <span>ELEIÇÕES</span>
              <span>2027</span>
            </div>
            <BallotBoxHeroIcon />
          </section>

          <h1 className="elections-role-heading">PRESIDENTE</h1>

          <div className="elections-info-box">
            <span className="elections-info-icon" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="11" r="7.5" stroke="#1A2D54" strokeWidth="1.8" />
                <line
                  x1="12"
                  y1="10.2"
                  x2="12"
                  y2="14.5"
                  stroke="#1A2D54"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
                <circle cx="12" cy="7.5" r="1" fill="#1A2D54" />
                <path d="M8.5 18.5H15.5" stroke="#1A2D54" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </span>
            <p className="elections-info-text">
              Você só pode escolher o presi... quero dizer... um candidato à Presidência de
              Traditio. Escolha bem! Samuel! *cof cof*
            </p>
          </div>

          <section className="elections-candidates-list" aria-label="Candidatos a Presidente">
            {orderedPresidentCandidates.length === 0 ? (
              <div className="elections-empty-candidates">
                <p className="elections-empty-candidates-title">
                  Nenhum candidato a Presidente cadastrado
                </p>
                <p className="elections-empty-candidates-desc">
                  Cadastre candidatos com a tag Presidente dentro dos partidos políticos em Partido
                  Político para que apareçam aqui.
                </p>
              </div>
            ) : (
              orderedPresidentCandidates.map((cand) => {
                const isSelected = selectedPresidentId === cand.id;
                return (
                  <button
                    key={cand.id}
                    type="button"
                    className={`elections-candidate-card ${
                      isSelected ? 'elections-candidate-card--selected' : ''
                    }`}
                    onClick={() => handleSelectPresidentCandidate(cand)}
                    onPointerDown={(e) => handleCardPointerDown(cand, e)}
                    onPointerMove={handleCardPointerMove}
                    onPointerUp={handleCardPointerEnd}
                    onPointerLeave={handleCardPointerEnd}
                    onPointerCancel={handleCardPointerEnd}
                    onContextMenu={(e) => e.preventDefault()}
                    aria-pressed={isSelected}
                  >
                    <div className="elections-candidate-avatar">
                      {cand.photoUrl ? (
                        <img
                          src={cand.photoUrl}
                          alt={cand.fullName}
                          className="elections-candidate-photo"
                        />
                      ) : (
                        <ParliamentAvatarSvg avatarId={cand.avatarId} size={74} />
                      )}
                    </div>

                    <div className="elections-candidate-info">
                      <span className="elections-candidate-name">
                        {cand.fullName.toUpperCase()}
                      </span>
                      <span className="elections-candidate-acronym">{cand.partyAcronym}</span>
                      <span className="elections-candidate-party">
                        {cand.partyName.toUpperCase()}
                      </span>
                    </div>

                    <span
                      className={`elections-candidate-radio ${
                        isSelected ? 'elections-candidate-radio--selected' : ''
                      }`}
                      aria-hidden="true"
                    >
                      {isSelected && (
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                          <path
                            d="M5 12.5L10 17.5L19 7.5"
                            stroke="#FFFFFF"
                            strokeWidth="3.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      )}
                    </span>
                  </button>
                );
              })
            )}

            {orderedPresidentCandidates.length === 0 && (
              <button
                type="button"
                className={`elections-candidate-card elections-candidate-card--null ${
                  isPresidentNullVote ? 'elections-candidate-card--null-selected' : ''
                }`}
                onClick={handleTogglePresidentNullVote}
                aria-pressed={isPresidentNullVote}
              >
                <div className="elections-null-icon-box" aria-hidden="true">
                  <svg width="32" height="32" viewBox="0 0 28 28" fill="none">
                    <circle cx="14" cy="14" r="10.5" stroke="currentColor" strokeWidth="2.2" />
                    <line
                      x1="6.8"
                      y1="21.2"
                      x2="21.2"
                      y2="6.8"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>

                <div className="elections-candidate-info">
                  <span className="elections-candidate-name">ANULAR VOTO</span>
                  <span className="elections-candidate-party">
                    CONCLUIR SEM CANDIDATO A PRESIDENTE
                  </span>
                </div>

                <span
                  className={`elections-candidate-radio ${
                    isPresidentNullVote ? 'elections-candidate-radio--null-selected' : ''
                  }`}
                  aria-hidden="true"
                >
                  {isPresidentNullVote && (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                      <path
                        d="M5 12.5L10 17.5L19 7.5"
                        stroke="#FFFFFF"
                        strokeWidth="3.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  )}
                </span>
              </button>
            )}
          </section>
        </div>
      </main>
    );
  }

  // =========================================================
  // STEP 2: PARLIAMENT VOTING SCREEN
  // =========================================================
  return (
    <main
      className="elections-screen elections-screen--voting"
      aria-label="Eleições 2027 - Parlamentar"
    >
      {menuDrawer}
      {partyDetailsModal}

      {/* Floating Top Save Bar — stays pinned in view even while scrolling */}
      {hasSelectedParliamentVote && (
        <div className="elections-floating-save-bar" role="region" aria-label="Salvar votos">
          <span className="elections-floating-save-info">
            {isParliamentNullVote
              ? 'Voto nulo selecionado'
              : `${selectedParliamentIds.length}/2 selecionado${
                  selectedParliamentIds.length > 1 ? 's' : ''
                }`}
          </span>
          <button
            type="button"
            className="elections-floating-save-btn"
            onClick={handleSaveParliamentVotes}
          >
            Salvar Votos
          </button>
        </div>
      )}

      <div
        className={`elections-voting-scroll ${
          hasSelectedParliamentVote ? 'elections-voting-scroll--with-save-bar' : ''
        }`}
      >
        <header className="elections-top-bar elections-top-bar--voting">
          <button
            type="button"
            className="elections-hamburger-btn elections-hamburger-btn--voting"
            onClick={() => setIsMenuOpen(true)}
            aria-label="Abrir menu das Eleições"
          >
            <ElectionsHamburgerIcon />
          </button>

          <div className="elections-brand-group elections-brand-group--dark">
            <span className="elections-brand-text">ELEIÇÕES</span>
            <BallotBoxSmallIcon outlined />
          </div>
        </header>

        <section className="elections-banner-card">
          <div className="elections-banner-title">
            <span>ELEIÇÕES</span>
            <span>2027</span>
          </div>
          <BallotBoxHeroIcon />
        </section>

        <h1 className="elections-role-heading">PARLAMENTAR</h1>

        <div className="elections-info-box">
          <span className="elections-info-icon" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="11" r="7.5" stroke="#1A2D54" strokeWidth="1.8" />
              <line
                x1="12"
                y1="10.2"
                x2="12"
                y2="14.5"
                stroke="#1A2D54"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
              <circle cx="12" cy="7.5" r="1" fill="#1A2D54" />
              <path d="M8.5 18.5H15.5" stroke="#1A2D54" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </span>
          <p className="elections-info-text">
            Você pode escolher de 1 a 2 candidatos. O candidato com mais votos no final da eleição
            se torna o(a) Primeiro(a) Ministro(a) de Traditio.
          </p>
        </div>

        {voteLimitNotice && (
          <div className="elections-limit-notice" role="status">
            {voteLimitNotice}
          </div>
        )}

        <section className="elections-candidates-list" aria-label="Candidatos a Parlamentar">
          {parliamentCandidates.length === 0 ? (
            <div className="elections-empty-candidates">
              <p className="elections-empty-candidates-title">
                Nenhum candidato a Parlamentar cadastrado
              </p>
              <p className="elections-empty-candidates-desc">
                Cadastre candidatos com a tag Parlamentar dentro dos partidos políticos em Partido
                Político para que apareçam aqui.
              </p>
            </div>
          ) : (
            parliamentCandidates.map((cand) => {
              const isSelected = selectedParliamentIds.includes(cand.id);
              return (
                <button
                  key={cand.id}
                  type="button"
                  className={`elections-candidate-card ${
                    isSelected ? 'elections-candidate-card--selected' : ''
                  }`}
                  onClick={() => handleToggleParliamentCandidate(cand.id)}
                  onPointerDown={(e) => handleCardPointerDown(cand, e)}
                  onPointerMove={handleCardPointerMove}
                  onPointerUp={handleCardPointerEnd}
                  onPointerLeave={handleCardPointerEnd}
                  onPointerCancel={handleCardPointerEnd}
                  onContextMenu={(e) => e.preventDefault()}
                  aria-pressed={isSelected}
                >
                  <div className="elections-candidate-avatar">
                    {cand.photoUrl ? (
                      <img
                        src={cand.photoUrl}
                        alt={cand.fullName}
                        className="elections-candidate-photo"
                      />
                    ) : (
                      <ParliamentAvatarSvg avatarId={cand.avatarId} size={74} />
                    )}
                  </div>

                  <div className="elections-candidate-info">
                    <span className="elections-candidate-name">{cand.fullName.toUpperCase()}</span>
                    <span className="elections-candidate-acronym">{cand.partyAcronym}</span>
                    <span className="elections-candidate-party">
                      {cand.partyName.toUpperCase()}
                    </span>
                  </div>

                  <span
                    className={`elections-candidate-radio ${
                      isSelected ? 'elections-candidate-radio--selected' : ''
                    }`}
                    aria-hidden="true"
                  >
                    {isSelected && (
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                        <path
                          d="M5 12.5L10 17.5L19 7.5"
                          stroke="#FFFFFF"
                          strokeWidth="3.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                  </span>
                </button>
              );
            })
          )}

          {/* Option to Nullify Vote */}
          <button
            type="button"
            className={`elections-candidate-card elections-candidate-card--null ${
              isParliamentNullVote ? 'elections-candidate-card--null-selected' : ''
            }`}
            onClick={handleToggleParliamentNullVote}
            aria-pressed={isParliamentNullVote}
          >
            <div className="elections-null-icon-box" aria-hidden="true">
              <svg width="32" height="32" viewBox="0 0 28 28" fill="none">
                <circle cx="14" cy="14" r="10.5" stroke="currentColor" strokeWidth="2.2" />
                <line
                  x1="6.8"
                  y1="21.2"
                  x2="21.2"
                  y2="6.8"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              </svg>
            </div>

            <div className="elections-candidate-info">
              <span className="elections-candidate-name">ANULAR VOTO</span>
              <span className="elections-candidate-party">
                NÃO VOTAR EM NENHUM CANDIDATO PARA PARLAMENTAR
              </span>
            </div>

            <span
              className={`elections-candidate-radio ${
                isParliamentNullVote ? 'elections-candidate-radio--null-selected' : ''
              }`}
              aria-hidden="true"
            >
              {isParliamentNullVote && (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M5 12.5L10 17.5L19 7.5"
                    stroke="#FFFFFF"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </span>
          </button>
        </section>
      </div>
    </main>
  );
}
