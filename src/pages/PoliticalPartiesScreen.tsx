import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { NavUserIcon } from '../components/GuestNavIcons';
import { loadManagedUsers, logActivity, type ManagedUser } from '../utils/adminStore';
import { TRADITIO_CLOUD_SYNC_EVENT } from '../services/traditioFirestore';
import {
  createPoliticalParty,
  deletePoliticalParty,
  findUserParty,
  formatNR,
  isElectionsActive,
  isPartyBelowMinMembers,
  isPartyPresident,
  joinPoliticalParty,
  leavePoliticalParty,
  loadParties,
  normalizeNR,
  removePartyMember,
  setMemberCandidateRole,
  togglePartyAdminBlock,
  transferPartyPresidency,
  updatePartyDetails,
  type CandidateRole,
  type PartyMember,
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

type PartyFlagSymbol =
  | 'star'
  | 'sun'
  | 'crown'
  | 'scale'
  | 'shield'
  | 'flame'
  | 'leaf'
  | 'gear'
  | 'compass'
  | 'heart';

const PARTY_FLAG_PRESETS: {
  name: string;
  main: string;
  shade: string;
  pole: string;
  symbolColor: string;
  symbol: PartyFlagSymbol;
}[] = [
  { name: 'Estrela', main: '#16B5BE', shade: '#0E929B', pole: '#1D4ED8', symbolColor: '#FFD53D', symbol: 'star' },
  { name: 'Sol', main: '#2563EB', shade: '#1D4ED8', pole: '#1E3A8A', symbolColor: '#FDE047', symbol: 'sun' },
  { name: 'Coroa', main: '#DC2626', shade: '#B91C1C', pole: '#7F1D1D', symbolColor: '#FDE047', symbol: 'crown' },
  { name: 'Balança', main: '#10B981', shade: '#059669', pole: '#065F46', symbolColor: '#FFFFFF', symbol: 'scale' },
  { name: 'Escudo', main: '#F59E0B', shade: '#D97706', pole: '#92400E', symbolColor: '#FFFFFF', symbol: 'shield' },
  { name: 'Chama', main: '#7C3AED', shade: '#6D28D9', pole: '#4C1D95', symbolColor: '#FDE047', symbol: 'flame' },
  { name: 'Folha', main: '#65A30D', shade: '#4D7C0F', pole: '#365314', symbolColor: '#FEF9C3', symbol: 'leaf' },
  { name: 'Engrenagem', main: '#EA580C', shade: '#C2410C', pole: '#7C2D12', symbolColor: '#FFFFFF', symbol: 'gear' },
  { name: 'Bússola', main: '#1E3A8A', shade: '#172554', pole: '#0F172A', symbolColor: '#38BDF8', symbol: 'compass' },
  { name: 'Coração', main: '#DB2777', shade: '#BE185D', pole: '#831843', symbolColor: '#FFF1F2', symbol: 'heart' },
];

function compressLogoImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler a imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Imagem inválida.'));
      img.onload = () => {
        const maxSide = 256;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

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
        <path
          d="M10 21C10 14.9249 14.9249 10 21 10H95C101.075 10 106 14.9249 106 21V24H10V21Z"
          fill="#6395F8"
        />
        <path d="M32 52L27 65L35 61L39 65L38 52" fill="#EF5D60" />
        <path d="M40 52L45 65L37 61L33 65L34 52" fill="#E0484B" />
        <circle cx="36" cy="44" r="13" fill="#FFD34E" />
        <circle cx="32" cy="42" r="1.4" fill="#9A6B12" />
        <circle cx="40" cy="42" r="1.4" fill="#9A6B12" />
        <path
          d="M32.5 46.5C33.8 48.2 38.2 48.2 39.5 46.5"
          stroke="#9A6B12"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <rect x="60" y="34" width="32" height="6" rx="3" fill="#BCC8DC" />
        <rect x="60" y="45" width="36" height="5" rx="2.5" fill="#CBD5E4" />
        <rect x="60" y="55" width="26" height="5" rx="2.5" fill="#CBD5E4" />
      </g>
    </svg>
  );
}

function renderFlagSymbolSvg(symbol: PartyFlagSymbol, color: string) {
  switch (symbol) {
    case 'sun':
      return (
        <g>
          <circle cx="38" cy="29" r="4.6" fill={color} />
          <path
            d="M38 20.5V22.8M38 35.2V37.5M29.5 29H31.8M44.2 29H46.5M32 23L33.6 24.6M42.4 33.4L44 35M44 23L42.4 24.6M33.6 33.4L32 35"
            stroke={color}
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        </g>
      );
    case 'crown':
      return (
        <path
          d="M29.5 34.5L31 24.5L35 28.5L38 23L41 28.5L45 24.5L46.5 34.5H29.5Z"
          fill={color}
          strokeLinejoin="round"
        />
      );
    case 'scale':
      return (
        <g stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <line x1="38" y1="21.5" x2="38" y2="36" />
          <line x1="34" y1="36" x2="42" y2="36" />
          <line x1="31" y1="24.5" x2="45" y2="24.5" />
          <path d="M31 24.5L28.8 30.5H33.2L31 24.5Z" fill={color} />
          <path d="M45 24.5L42.8 30.5H47.2L45 24.5Z" fill={color} />
        </g>
      );
    case 'shield':
      return (
        <path
          d="M38 21.5L44.5 24.2V29.6C44.5 33.2 41.7 36 38 37.4C34.3 36 31.5 33.2 31.5 29.6V24.2L38 21.5Z"
          fill={color}
        />
      );
    case 'flame':
      return (
        <path
          d="M38.4 20.8C41.8 24.2 44 27.1 44 30.6C44 34.1 41.4 36.8 38 36.8C34.6 36.8 32 34.1 32 30.6C32 28.6 33 26.8 34.4 25.4C34.6 27 35.5 28 36.5 28.3C36 25.6 36.8 22.9 38.4 20.8Z"
          fill={color}
        />
      );
    case 'leaf':
      return (
        <g>
          <path
            d="M44.5 22.2C36.8 22.4 32 26.6 32.2 34.2C39.8 34.4 44.6 29.8 44.5 22.2Z"
            fill={color}
          />
          <path
            d="M31.5 35.5L41.5 25.5"
            stroke="#365314"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </g>
      );
    case 'gear':
      return (
        <g>
          <circle cx="38" cy="29" r="5.2" stroke={color} strokeWidth="2.8" fill="none" />
          <path
            d="M38 20.8V23M38 35V37.2M29.8 29H32M44 29H46.2M32.2 23.2L33.8 24.8M42.2 33.2L43.8 34.8M43.8 23.2L42.2 24.8M33.8 33.2L32.2 34.8"
            stroke={color}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </g>
      );
    case 'compass':
      return (
        <path
          d="M38 20.2L40.3 26.7L46.8 29L40.3 31.3L38 37.8L35.7 31.3L29.2 29L35.7 26.7L38 20.2Z"
          fill={color}
        />
      );
    case 'heart':
      return (
        <path
          d="M38 36.2L36.9 35.2C33 31.7 30.5 29.4 30.5 26.7C30.5 24.5 32.2 22.8 34.4 22.8C35.7 22.8 37 23.4 38 24.5C39 23.4 40.3 22.8 41.6 22.8C43.8 22.8 45.5 24.5 45.5 26.7C45.5 29.4 43 31.7 39.1 35.2L38 36.2Z"
          fill={color}
        />
      );
    case 'star':
    default:
      return (
        <path
          d="M37.5 20.5L40.1 25.8L46 26.6L41.7 30.7L42.7 36.5L37.5 33.7L32.3 36.5L33.3 30.7L29 26.6L34.9 25.8L37.5 20.5Z"
          fill={color}
        />
      );
  }
}

function PartyFlagIllustration({
  colorIndex = 0,
  showLogoText = false,
  size,
}: {
  colorIndex?: number;
  showLogoText?: boolean;
  size?: number;
}) {
  const safeIdx = ((colorIndex % PARTY_FLAG_PRESETS.length) + PARTY_FLAG_PRESETS.length) % PARTY_FLAG_PRESETS.length;
  const preset = PARTY_FLAG_PRESETS[safeIdx];
  const w = size ?? (showLogoText ? 58 : 64);
  const h = size ?? (showLogoText ? 54 : 64);
  return (
    <div className="partidos-flag-inner">
      <svg width={w} height={h} viewBox="0 0 72 72" fill="none" aria-hidden="true">
        <path
          d="M17 16C26 11 35 12 44 16C48 18 53 18 57 16L62 43C57 46 51 46 46 44C38 40 29 41 22 45L17 16Z"
          fill={preset.main}
        />
        <path
          d="M44 16C48 18 53 18 57 16L62 43C57 46 51 46 46 44L44 16Z"
          fill={preset.shade}
        />
        {renderFlagSymbolSvg(preset.symbol, preset.symbolColor)}
        <line
          x1="15"
          y1="14"
          x2="25"
          y2="60"
          stroke={preset.pole}
          strokeWidth="4.8"
          strokeLinecap="round"
        />
      </svg>
      {showLogoText && <span className="partidos-logo-word">LOGO</span>}
    </div>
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

function PresidentPersonIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="7.5" r="3.6" fill="#1E3578" />
      <path
        d="M5.5 20C5.5 16.4 8.2 14 12 14C15.8 14 18.5 16.4 18.5 20H5.5Z"
        fill="#1E3578"
      />
      <path d="M12 14L11 17.5L12 19L13 17.5L12 14Z" fill="#FFFFFF" />
    </svg>
  );
}

function MottoBubbleIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 4.5C7.3 4.5 3.5 7.7 3.5 11.7C3.5 13.7 4.4 15.5 6 16.8L4.8 20L8.6 18.4C9.6 18.7 10.8 18.9 12 18.9C16.7 18.9 20.5 15.7 20.5 11.7C20.5 7.7 16.7 4.5 12 4.5Z"
        fill="#1E3578"
      />
      <circle cx="8.8" cy="11.7" r="1.2" fill="#FFFFFF" />
      <circle cx="12" cy="11.7" r="1.2" fill="#FFFFFF" />
      <circle cx="15.2" cy="11.7" r="1.2" fill="#FFFFFF" />
    </svg>
  );
}

function StatuteScrollIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M7 5H17C18.1 5 19 5.9 19 7V17C19 18.1 18.1 19 17 19H7C5.9 19 5 18.1 5 17V9"
        stroke="#1E3578"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M5 9H8.5C9.3 9 10 8.3 10 7.5V5H6.5C5.7 5 5 5.7 5 6.5V9Z"
        stroke="#1E3578"
        strokeWidth="1.8"
      />
      <line x1="9" y1="12" x2="15.5" y2="12" stroke="#1E3578" strokeWidth="1.8" strokeLinecap="round" />
      <line x1="9" y1="15.5" x2="14" y2="15.5" stroke="#1E3578" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function BallotSelectIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="6.5" y="4" width="11" height="11" rx="2.2" fill="#FFFFFF" />
      <path
        d="M9.5 9.5L11.2 11.2L14.8 7.5"
        stroke="#2463EB"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M4 14.5H7.5V16.8C7.5 17.5 8 18 8.7 18H15.3C16 18 16.5 17.5 16.5 16.8V14.5H20V18.5C20 19.6 19.1 20.5 18 20.5H6C4.9 20.5 4 19.6 4 18.5V14.5Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

function resolveManagedUserForMember(
  member: PartyMember,
  managedUsers: ManagedUser[],
): ManagedUser | undefined {
  const normNr = normalizeNR(member.registrationNumber);
  return managedUsers.find(
    (u) =>
      (Boolean(member.userId) && u.id === member.userId) ||
      (Boolean(normNr) && Boolean(u.registrationNumber) && normalizeNR(u.registrationNumber!) === normNr),
  );
}

export function PoliticalPartiesScreen({
  currentUser,
  isAdmin = false,
  onExit,
}: PoliticalPartiesScreenProps) {
  const [parties, setParties] = useState<PoliticalParty[]>(() => loadParties());
  const [, setCloudTick] = useState(0);
  const [selectedPartyId, setSelectedPartyId] = useState<string | null>(null);

  // Live sync all parties (including those created by other users) from Cloud Firestore
  useEffect(() => {
    const handleCloudSync = () => {
      setParties(loadParties());
      setCloudTick((n) => n + 1);
    };
    window.addEventListener(TRADITIO_CLOUD_SYNC_EVENT, handleCloudSync);
    return () => {
      window.removeEventListener(TRADITIO_CLOUD_SYNC_EVENT, handleCloudSync);
    };
  }, []);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Create party form state (2 founders: creator + 1 other)
  const [acronym, setAcronym] = useState('');
  const [partyName, setPartyName] = useState('');
  const [founder1Name, setFounder1Name] = useState(currentUser?.fullName || '');
  const [founder1NR, setFounder1NR] = useState(currentUser?.registrationNumber || '');
  const [founder2Name, setFounder2Name] = useState('');
  const [founder2NR, setFounder2NR] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  // Detail view states
  const [joinNRInput, setJoinNRInput] = useState(currentUser?.registrationNumber || '');
  const [showJoinNRModal, setShowJoinNRModal] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // President "Gerenciar" modal states
  const [isManageOpen, setIsManageOpen] = useState(false);
  const [editAcronym, setEditAcronym] = useState('');
  const [editName, setEditName] = useState('');
  const [editMotto, setEditMotto] = useState('');
  const [editStatute, setEditStatute] = useState('');
  const [editLogoUrl, setEditLogoUrl] = useState<string | null | undefined>(undefined);
  const [editColorIndex, setEditColorIndex] = useState<number>(0);
  const [manageError, setManageError] = useState<string | null>(null);
  const [transferTargetId, setTransferTargetId] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  // President "Selecionar Candidatos" states
  const [isSelectingCandidates, setIsSelectingCandidates] = useState(false);
  const [candidateTargetMember, setCandidateTargetMember] = useState<PartyMember | null>(null);
  const [candidateError, setCandidateError] = useState<string | null>(null);

  const managedUsers = loadManagedUsers();
  const electionsRunning = isElectionsActive();
  const userId = currentUser?.id;
  const userNR = currentUser?.registrationNumber;
  const myParty = findUserParty(parties, userId, userNR);
  const selectedParty = parties.find((p) => p.id === selectedPartyId) ?? null;

  function showToast(msg: string) {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 3600);
  }

  function openPartyDetail(partyId: string) {
    setSelectedPartyId(partyId);
    setIsSelectingCandidates(false);
    setCandidateTargetMember(null);
    setCandidateError(null);
    setShowLeaveConfirm(false);
    setShowJoinNRModal(false);
    setDetailError(null);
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
    setAcronym('');
    setPartyName('');
    setCreateError(null);
    setIsCreateOpen(true);
  }

  function openManageModal(party: PoliticalParty) {
    setEditAcronym(party.acronym);
    setEditName(party.name);
    setEditMotto(party.motto || '');
    setEditStatute(party.statute || '');
    setEditLogoUrl(party.logoUrl);
    setEditColorIndex(party.colorIndex ?? 0);
    setManageError(null);
    setTransferTargetId('');
    setConfirmDelete(false);
    setIsManageOpen(true);
  }

  async function handleLogoFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressLogoImage(file);
      setEditLogoUrl(compressed);
      setManageError(null);
    } catch {
      setManageError('Não foi possível carregar a imagem selecionada.');
    }
    e.target.value = '';
  }

  function handleSaveManage(party: PoliticalParty) {
    const result = updatePartyDetails(party.id, {
      acronym: editAcronym,
      name: editName,
      motto: editMotto,
      statute: editStatute,
      logoUrl: editLogoUrl,
      colorIndex: editColorIndex,
    });
    if (!result.ok) {
      setManageError(result.error);
      return;
    }
    setParties(result.parties);
    setIsManageOpen(false);
    logActivity(
      currentUser?.fullName || 'Presidente',
      'adm',
      `Atualizou os dados do partido ${editAcronym.trim().toUpperCase()}.`,
    );
    showToast('Dados do partido atualizados com sucesso!');
  }

  function handleRemoveMemberFromParty(party: PoliticalParty, member: PartyMember) {
    const next = removePartyMember(party.id, member.id);
    setParties(next);
    logActivity(
      currentUser?.fullName || 'Presidente',
      'adm',
      `Removeu ${member.fullName} do partido ${party.acronym}.`,
    );
    showToast(`${member.fullName} foi removido(a) do partido.`);
  }

  function handleCreateParty() {
    const result = createPoliticalParty({
      acronym,
      name: partyName,
      creatorUserId: userId,
      isAdmin,
      founders: [
        { fullName: founder1Name, registrationNumber: founder1NR, userId },
        { fullName: founder2Name, registrationNumber: founder2NR },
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

  function handleJoinParty(party: PoliticalParty, nrOverride?: string) {
    setDetailError(null);
    const nrToUse = nrOverride ?? userNR ?? joinNRInput;
    if (!nrToUse || normalizeNR(nrToUse).length !== 7) {
      setShowJoinNRModal(true);
      return;
    }
    const result = joinPoliticalParty(party.id, {
      userId,
      fullName: currentUser?.fullName || 'Cidadão',
      registrationNumber: nrToUse,
    });
    if (!result.ok) {
      setDetailError(result.error);
      showToast(result.error);
      return;
    }
    setParties(result.parties);
    setShowJoinNRModal(false);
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
    setShowLeaveConfirm(false);
    setDetailError(null);
    logActivity(
      currentUser?.fullName || 'Usuário',
      'adm',
      `Desfiliou-se do partido ${party.acronym} (${party.name}).`,
    );
    showToast(`Você se desfiliou do partido ${party.acronym}.`);
  }

  function handleTransferPresidency(party: PoliticalParty) {
    if (!transferTargetId) return;
    const targetMember = party.members.find((m) => m.id === transferTargetId);
    const next = transferPartyPresidency(party.id, transferTargetId);
    setParties(next);
    setTransferTargetId('');
    setIsManageOpen(false);
    setIsSelectingCandidates(false);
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
    setIsManageOpen(false);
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

  function handleAssignCandidate(party: PoliticalParty, member: PartyMember, role: CandidateRole | null) {
    setCandidateError(null);

    if (role !== null) {
      if (party.blockedByAdmin) {
        setCandidateError('Este partido está bloqueado pelo ADM Nacional. Nenhum membro está elegível.');
        return;
      }
      const isExemptByAdmin = Boolean(party.createdByAdmin) || (isAdmin && isPartyPresident(party, userId, userNR));
      if (!isExemptByAdmin && isPartyBelowMinMembers(party)) {
        setCandidateError('O partido possui menos de 2 filiados e está legalmente inativo.');
        return;
      }
      const matchedUser = resolveManagedUserForMember(member, managedUsers);
      if (matchedUser && !matchedUser.politicalPermission) {
        setCandidateError(
          `${member.fullName} está com a Permissão Política bloqueada e não pode se candidatar nem votar, embora possa continuar no partido.`,
        );
        return;
      }
    }

    const result = setMemberCandidateRole(party.id, member.id, role);
    if (!result.ok) {
      setCandidateError(result.error);
      return;
    }
    setParties(result.parties);
    setCandidateTargetMember(null);
    logActivity(
      currentUser?.fullName || 'Presidente',
      'adm',
      role
        ? `Selecionou ${member.fullName} como Candidato a ${role === 'presidente' ? 'Presidente' : 'Parlamentar'} pelo partido ${party.acronym}.`
        : `Removeu a candidatura de ${member.fullName} no partido ${party.acronym}.`,
    );
    showToast(
      role
        ? `${member.fullName} definido como Candidato a ${role === 'presidente' ? 'Presidente' : 'Parlamentar'}.`
        : `Candidatura de ${member.fullName} removida.`,
    );
  }

  // =========================================================================
  // FULL-SCREEN PARTY DETAIL VIEW ("Seu Partido" — matching mockup)
  // =========================================================================
  if (selectedParty) {
    const isPres = isPartyPresident(selectedParty, userId, userNR);
    const isAffiliatedHere = myParty?.id === selectedParty.id;
    const presidentMember = selectedParty.members.find(
      (m) =>
        normalizeNR(m.registrationNumber) === normalizeNR(selectedParty.presidentNR) ||
        (Boolean(m.userId) && m.userId === selectedParty.presidentUserId),
    );

    const presidentCandidatesCount = selectedParty.members.filter(
      (m) => m.candidateRole === 'presidente',
    ).length;
    const parliamentCandidatesCount = selectedParty.members.filter(
      (m) => m.candidateRole === 'parlamentar',
    ).length;

    return (
      <main className="partidos-screen" aria-label={`Página do partido ${selectedParty.acronym}`}>
        {/* Confirm Disaffiliation Modal */}
        {showLeaveConfirm && (
          <div
            className="plenary-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Confirmar desfiliação"
            onClick={() => setShowLeaveConfirm(false)}
          >
            <div className="plenary-modal partidos-modal" onClick={(e) => e.stopPropagation()}>
              <h2 className="plenary-modal-title">Desfiliar-se do partido?</h2>
              <p className="partidos-modal-sub">
                Você está filiado ao partido <strong>{selectedParty.acronym}</strong>. Deseja se
                desfiliar?
              </p>
              <div className="partidos-confirm-actions">
                <button
                  type="button"
                  className="partidos-danger-btn"
                  onClick={() => handleLeaveParty(selectedParty)}
                >
                  Sim, desfiliar
                </button>
                <button
                  type="button"
                  className="partidos-outline-btn"
                  onClick={() => setShowLeaveConfirm(false)}
                >
                  Manter filiação
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Join NR Prompt Modal (if user doesn't have NR saved in session) */}
        {showJoinNRModal && (
          <div
            className="plenary-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Informar Número de Registro"
            onClick={() => setShowJoinNRModal(false)}
          >
            <div className="plenary-modal partidos-modal" onClick={(e) => e.stopPropagation()}>
              <div className="plenary-modal-head">
                <span className="plenary-modal-code">FILIAÇÃO</span>
                <button
                  type="button"
                  className="plenary-modal-close"
                  onClick={() => setShowJoinNRModal(false)}
                  aria-label="Fechar"
                >
                  ×
                </button>
              </div>
              <p className="partidos-modal-sub">
                Informe seu Número de Registro (NR) de 7 dígitos para se filiar ao partido{' '}
                <strong>{selectedParty.acronym}</strong>.
              </p>
              <input
                type="text"
                className="partidos-join-input"
                value={joinNRInput}
                onChange={(e) => {
                  setJoinNRInput(formatNR(e.target.value));
                  setDetailError(null);
                }}
                placeholder="NR (xxx-xxx-x)"
                maxLength={9}
              />
              {detailError && <p className="partidos-error">{detailError}</p>}
              <button
                type="button"
                className="partidos-primary-btn"
                onClick={() => handleJoinParty(selectedParty, joinNRInput)}
              >
                Confirmar Filiação
              </button>
            </div>
          </div>
        )}

        {/* President "Gerenciar" Modal */}
        {isManageOpen && isPres && (
          <div
            className="plenary-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Gerenciar Partido"
            onClick={() => setIsManageOpen(false)}
          >
            <div className="plenary-modal partidos-modal" onClick={(e) => e.stopPropagation()}>
              <div className="plenary-modal-head">
                <span className="plenary-modal-code">GERENCIAR PARTIDO</span>
                <button
                  type="button"
                  className="plenary-modal-close"
                  onClick={() => setIsManageOpen(false)}
                  aria-label="Fechar"
                >
                  ×
                </button>
              </div>

              {/* Logo & Flag Preset Picker */}
              <div className="partidos-manage-logo-row">
                <div className="partidos-flag-box partidos-flag-box--sm">
                  {editLogoUrl ? (
                    <img src={editLogoUrl} alt="Logo" className="partidos-logo-img" />
                  ) : (
                    <PartyFlagIllustration colorIndex={editColorIndex} />
                  )}
                </div>
                <div className="partidos-manage-logo-btns">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={handleLogoFileChange}
                  />
                  <button
                    type="button"
                    className="partidos-small-btn"
                    onClick={() => logoInputRef.current?.click()}
                  >
                    Enviar imagem própria
                  </button>
                  {editLogoUrl && (
                    <button
                      type="button"
                      className="partidos-outline-btn partidos-outline-btn--sm"
                      onClick={() => setEditLogoUrl(null)}
                    >
                      Usar bandeira selecionada
                    </button>
                  )}
                </div>
              </div>

              <div className="partidos-flag-picker-block">
                <span className="partidos-flag-picker-label">
                  Escolha a bandeira do partido (10 opções):
                </span>
                <div className="partidos-flag-picker-grid" role="radiogroup" aria-label="Bandeiras do partido">
                  {PARTY_FLAG_PRESETS.map((preset, idx) => {
                    const isActive = !editLogoUrl && editColorIndex === idx;
                    return (
                      <button
                        key={preset.name}
                        type="button"
                        role="radio"
                        aria-checked={isActive}
                        aria-label={`Bandeira ${preset.name}`}
                        title={preset.name}
                        className={`partidos-flag-picker-btn ${
                          isActive ? 'partidos-flag-picker-btn--active' : ''
                        }`}
                        onClick={() => {
                          setEditColorIndex(idx);
                          setEditLogoUrl(null);
                        }}
                      >
                        <PartyFlagIllustration colorIndex={idx} size={42} />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="partidos-form-row">
                <label className="partidos-field partidos-field--sm">
                  <span>Sigla</span>
                  <input
                    type="text"
                    maxLength={10}
                    value={editAcronym}
                    onChange={(e) => {
                      setEditAcronym(e.target.value.toUpperCase());
                      setManageError(null);
                    }}
                  />
                </label>
                <label className="partidos-field">
                  <span>Nome do Partido</span>
                  <input
                    type="text"
                    maxLength={60}
                    value={editName}
                    onChange={(e) => {
                      setEditName(e.target.value);
                      setManageError(null);
                    }}
                  />
                </label>
              </div>

              <label className="partidos-field">
                <span>Lema</span>
                <input
                  type="text"
                  maxLength={120}
                  value={editMotto}
                  onChange={(e) => setEditMotto(e.target.value)}
                  placeholder="Ex: Ordem, União e Progresso"
                />
              </label>

              <label className="partidos-field">
                <span>Estatuto</span>
                <textarea
                  className="partidos-textarea"
                  rows={4}
                  maxLength={1200}
                  value={editStatute}
                  onChange={(e) => setEditStatute(e.target.value)}
                  placeholder="Escreva o estatuto oficial do partido..."
                />
              </label>

              {manageError && <p className="partidos-error">{manageError}</p>}

              <button
                type="button"
                className="partidos-primary-btn"
                onClick={() => handleSaveManage(selectedParty)}
              >
                Salvar alterações
              </button>

              {/* Remove affiliated members */}
              <div className="partidos-control-box">
                <p className="partidos-control-title">Filiados ({selectedParty.members.length})</p>
                {selectedParty.members.map((m) => {
                  const isTargetPres =
                    normalizeNR(m.registrationNumber) === normalizeNR(selectedParty.presidentNR) ||
                    (Boolean(m.userId) && m.userId === selectedParty.presidentUserId);
                  return (
                    <div key={m.id} className="partidos-member-row">
                      <div>
                        <p className="partidos-member-name">{m.fullName}</p>
                        <p className="partidos-member-nr">NR: {m.registrationNumber}</p>
                      </div>
                      {isTargetPres ? (
                        <span className="partidos-pres-badge">Presidente</span>
                      ) : (
                        <button
                          type="button"
                          className="parlamento-delete-bill-btn"
                          onClick={() => handleRemoveMemberFromParty(selectedParty, m)}
                        >
                          Remover
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Transfer Presidency */}
              {selectedParty.members.length > 1 && (
                <div className="partidos-control-box">
                  <p className="partidos-control-title">Transferir Presidência</p>
                  <div className="partidos-transfer-row">
                    <select
                      className="partidos-select"
                      value={transferTargetId}
                      onChange={(e) => setTransferTargetId(e.target.value)}
                      aria-label="Escolher novo presidente"
                    >
                      <option value="">Selecionar filiado...</option>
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
                      Passar
                    </button>
                  </div>
                </div>
              )}

              {/* Delete Party */}
              <div className="partidos-control-box">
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
            </div>
          </div>
        )}

        {/* Candidate Role Selection Modal (President clicked a member card in selection mode) */}
        {candidateTargetMember && isPres && (
          <div
            className="plenary-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={`Selecionar candidatura para ${candidateTargetMember.fullName}`}
            onClick={() => {
              setCandidateTargetMember(null);
              setCandidateError(null);
            }}
          >
            <div className="plenary-modal partidos-modal" onClick={(e) => e.stopPropagation()}>
              <div className="plenary-modal-head">
                <span className="plenary-modal-code">SELECIONAR CANDIDATO</span>
                <button
                  type="button"
                  className="plenary-modal-close"
                  onClick={() => {
                    setCandidateTargetMember(null);
                    setCandidateError(null);
                  }}
                  aria-label="Fechar"
                >
                  ×
                </button>
              </div>
              <h3 className="plenary-modal-title">{candidateTargetMember.fullName}</h3>
              <p className="partidos-modal-sub">
                Presidente: <strong>{presidentCandidatesCount}/1</strong> • Parlamentar:{' '}
                <strong>{parliamentCandidatesCount}/3</strong>
              </p>

              {candidateError && (
                <p className="partidos-error" role="alert">
                  {candidateError}
                </p>
              )}

              <button
                type="button"
                className={`partidos-cand-option-btn ${
                  candidateTargetMember.candidateRole === 'presidente'
                    ? 'partidos-cand-option-btn--active'
                    : ''
                }`}
                onClick={() =>
                  handleAssignCandidate(selectedParty, candidateTargetMember, 'presidente')
                }
              >
                Candidato a Presidente (máx. 1)
              </button>

              <button
                type="button"
                className={`partidos-cand-option-btn ${
                  candidateTargetMember.candidateRole === 'parlamentar'
                    ? 'partidos-cand-option-btn--active'
                    : ''
                }`}
                onClick={() =>
                  handleAssignCandidate(selectedParty, candidateTargetMember, 'parlamentar')
                }
              >
                Candidato a Parlamentar (máx. 3)
              </button>

              {candidateTargetMember.candidateRole && (
                <button
                  type="button"
                  className="partidos-danger-btn"
                  onClick={() => handleAssignCandidate(selectedParty, candidateTargetMember, null)}
                >
                  Remover candidatura
                </button>
              )}
            </div>
          </div>
        )}

        {/* Top Bar: ← Voltar + Seu Partido */}
        <header className="partido-detail-header">
          <button
            type="button"
            className="partido-back-pill"
            onClick={() => {
              setSelectedPartyId(null);
              setIsSelectingCandidates(false);
            }}
          >
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path
                d="M15.5 10H4.5M4.5 10L9.2 5.3M4.5 10L9.2 14.7"
                stroke="#1E3578"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>Voltar</span>
          </button>
          <h1 className="partido-detail-page-title">
            {isAffiliatedHere ? 'Seu Partido' : 'Partido'}
          </h1>
        </header>

        {feedback && (
          <div className="partidos-toast" role="status">
            {feedback}
          </div>
        )}

        <div className="partidos-body partido-detail-body">
          {/* Card 1: Logo + Sigla + Nome */}
          <section className="partido-hero-card">
            <div className="partido-hero-logo-box">
              {selectedParty.logoUrl ? (
                <img
                  src={selectedParty.logoUrl}
                  alt={`Logo ${selectedParty.acronym}`}
                  className="partidos-logo-img"
                />
              ) : (
                <PartyFlagIllustration colorIndex={selectedParty.colorIndex} showLogoText />
              )}
            </div>
            <h2 className="partido-hero-acronym">{selectedParty.acronym}</h2>
            <p className="partido-hero-name">{selectedParty.name}</p>
          </section>

          {/* Action button directly below Hero Card: Gerenciar (President) OR Quero me Filiar / Filiado ao Partido */}
          {isPres ? (
            <button
              type="button"
              className="partido-action-pill partido-action-pill--manage"
              onClick={() => openManageModal(selectedParty)}
            >
              Gerenciar
            </button>
          ) : isAffiliatedHere ? (
            <button
              type="button"
              className="partido-action-pill partido-action-pill--affiliated"
              onClick={() => setShowLeaveConfirm(true)}
            >
              Filiado ao Partido
            </button>
          ) : (
            <button
              type="button"
              className="partido-action-pill partido-action-pill--join"
              onClick={() => handleJoinParty(selectedParty)}
            >
              Quero me Filiar
            </button>
          )}

          {selectedParty.blockedByAdmin && (
            <div className="partidos-alert partidos-alert--danger" role="alert">
              <strong>Partido bloqueado pelo ADM Nacional.</strong> Nenhum membro deste partido está
              elegível para concorrer.
            </div>
          )}

          {!(selectedParty.createdByAdmin || (isAdmin && isPres)) &&
            isPartyBelowMinMembers(selectedParty) && (
            <div className="partidos-alert partidos-alert--warn" role="alert">
              <strong>Menos de 2 filiados:</strong> este partido deixou de existir legalmente.
              Ninguém pode concorrer por ele a menos que mais filiados entrem.
            </div>
          )}

          {/* PRESIDENTE */}
          <div className="partido-info-block">
            <span className="partido-info-label">PRESIDENTE</span>
            <div className="partido-info-pill">
              <span className="partido-info-pill-icon">
                <PresidentPersonIcon />
              </span>
              <span className="partido-info-pill-text">
                {presidentMember?.fullName || 'Não definido'}
              </span>
            </div>
          </div>

          {/* LEMA */}
          <div className="partido-info-block">
            <span className="partido-info-label">LEMA</span>
            <div className="partido-info-pill">
              <span className="partido-info-pill-icon">
                <MottoBubbleIcon />
              </span>
              <span className="partido-info-pill-text">
                {selectedParty.motto || 'Sem lema declarado'}
              </span>
            </div>
          </div>

          {/* ESTATUTO */}
          <div className="partido-info-block">
            <span className="partido-info-label">ESTATUTO</span>
            <div className="partido-statute-card">
              <span className="partido-statute-icon">
                <StatuteScrollIcon />
              </span>
              <p className="partido-statute-text">
                {selectedParty.statute || 'Estatuto ainda não redigido pelo Presidente do Partido.'}
              </p>
            </div>
          </div>

          {/* Filiados */}
          <section className="partido-members-section" aria-label="Lista de filiados">
            <h3 className="partidos-section-heading">Filiados</h3>

            {isSelectingCandidates && isPres && (
              <div className="partido-select-banner">
                Toque em um filiado abaixo para selecionar como{' '}
                <strong>Candidato a Presidente</strong> ({presidentCandidatesCount}/1) ou{' '}
                <strong>Parlamentar</strong> ({parliamentCandidatesCount}/3).
              </div>
            )}

            <div className="partido-members-list">
              {selectedParty.members.map((m) => {
                const matchedUser = resolveManagedUserForMember(m, managedUsers);
                const photoUrl = matchedUser?.photoUrl;
                const isPoliticalBlocked = matchedUser ? !matchedUser.politicalPermission : false;
                const candLabel =
                  m.candidateRole === 'presidente'
                    ? 'Candidato a Presidente'
                    : m.candidateRole === 'parlamentar'
                      ? 'Candidato a Parlamentar'
                      : null;

                return (
                  <button
                    key={m.id}
                    type="button"
                    className={`partido-member-card ${
                      isSelectingCandidates && isPres ? 'partido-member-card--selectable' : ''
                    }`}
                    onClick={() => {
                      if (isSelectingCandidates && isPres) {
                        if (electionsRunning) {
                          showToast('Eleições em andamento: não é possível alterar candidatos.');
                          return;
                        }
                        setCandidateError(null);
                        setCandidateTargetMember(m);
                      }
                    }}
                  >
                    <div className="partido-member-avatar">
                      {photoUrl ? (
                        <img src={photoUrl} alt={m.fullName} className="partido-member-avatar-img" />
                      ) : (
                        <NavUserIcon />
                      )}
                    </div>

                    <div className="partido-member-text">
                      <span className="partido-member-name">{m.fullName}</span>
                      {candLabel && (
                        <span className="partido-candidate-tag">{candLabel}</span>
                      )}
                      {isPoliticalBlocked && (
                        <span className="partido-blocked-tag">Permissão Política bloqueada</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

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
              <button
                type="button"
                className="partidos-danger-btn"
                onClick={() => handleDeleteParty(selectedParty)}
              >
                Deletar Partido (ADM)
              </button>
            </div>
          )}
        </div>

        {/* Bottom Blue "Selecionar Candidatos" Button (for President) */}
        {isPres && (
          <footer className="partido-detail-footer">
            <button
              type="button"
              className={`partido-select-cand-btn ${
                isSelectingCandidates ? 'partido-select-cand-btn--done' : ''
              }`}
              disabled={electionsRunning}
              onClick={() => setIsSelectingCandidates((prev) => !prev)}
            >
              <BallotSelectIcon />
              <span>
                {electionsRunning
                  ? 'Eleições em andamento (Bloqueado)'
                  : isSelectingCandidates
                    ? 'Concluir Seleção'
                    : 'Selecionar Candidatos'}
              </span>
            </button>
          </footer>
        )}
      </main>
    );
  }

  // =========================================================================
  // MAIN PARTIES LIST VIEW ("Partidos")
  // =========================================================================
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
          <div className="plenary-modal partidos-modal" onClick={(e) => e.stopPropagation()}>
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
              {isAdmin ? (
                <>
                  <strong>Modo ADM:</strong> você pode criar o partido informando apenas os seus
                  dados (o segundo fundador é opcional).
                </>
              ) : (
                <>
                  Para fundar um partido são necessários <strong>2 fundadores</strong> (você + 1
                  pessoa) com nome completo e Número de Registro (NR).
                </>
              )}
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
              <p className="partidos-founder-title">
                2º Fundador {isAdmin ? '(opcional)' : ''}
              </p>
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

            {createError && (
              <p className="partidos-error" role="alert">
                {createError}
              </p>
            )}

            <button type="button" className="partidos-primary-btn" onClick={handleCreateParty}>
              Criar Partido
            </button>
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
              onClick={() => openPartyDetail(myParty.id)}
            >
              <div className="partidos-flag-box">
                {myParty.logoUrl ? (
                  <img src={myParty.logoUrl} alt="" className="partidos-logo-img" />
                ) : (
                  <PartyFlagIllustration colorIndex={myParty.colorIndex} />
                )}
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
                ) : !(myParty.createdByAdmin || (isAdmin && isPartyPresident(myParty, userId, userNR))) &&
                  isPartyBelowMinMembers(myParty) ? (
                  <span className="partidos-status-chip partidos-status-chip--warn">
                    Menos de 2 filiados — Inativo
                  </span>
                ) : (
                  <span className="partidos-status-chip partidos-status-chip--green">
                    Regular ({myParty.members.length}{' '}
                    {myParty.members.length === 1 ? 'filiado' : 'filiados'})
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
                  onClick={() => openPartyDetail(party.id)}
                >
                  <div className="partidos-flag-box">
                    {party.logoUrl ? (
                      <img src={party.logoUrl} alt="" className="partidos-logo-img" />
                    ) : (
                      <PartyFlagIllustration colorIndex={party.colorIndex} />
                    )}
                  </div>
                  <div className="partidos-card-text">
                    <span className="partidos-card-acronym">{party.acronym}</span>
                    <span className="partidos-card-name">{party.name}</span>
                    {party.blockedByAdmin && (
                      <span className="partidos-status-chip partidos-status-chip--red">
                        Bloqueado pelo ADM
                      </span>
                    )}
                    {!party.blockedByAdmin &&
                      !(party.createdByAdmin || (isAdmin && isPartyPresident(party, userId, userNR))) &&
                      isPartyBelowMinMembers(party) && (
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
