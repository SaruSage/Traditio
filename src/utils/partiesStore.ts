import { mutateAppStateDoc, saveAppStateDoc } from '../services/traditioFirestore';

export type CandidateRole = 'presidente' | 'parlamentar';

export interface PartyMember {
  id: string;
  userId?: string;
  fullName: string;
  registrationNumber: string; // xxx-xxx-x
  candidateRole?: CandidateRole | null;
  joinedAt: number;
}

export interface PoliticalParty {
  id: string;
  acronym: string; // Sigla do Partido
  name: string; // Nome do partido
  logoUrl?: string; // Logo personalizada (data URL)
  motto?: string; // Lema do partido
  statute?: string; // Estatuto do partido
  colorIndex: number;
  presidentNR: string; // Normalized NR of the current President
  presidentUserId?: string;
  members: PartyMember[];
  blockedByAdmin: boolean;
  createdByAdmin?: boolean;
  createdAt: number;
}

const PARTIES_STORAGE_KEY = 'traditio_political_parties_v1';
const ELECTIONS_ACTIVE_KEY = 'traditio_elections_active_v1';

export function isElectionsActive(): boolean {
  try {
    return window.localStorage.getItem(ELECTIONS_ACTIVE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setElectionsActive(active: boolean): void {
  try {
    window.localStorage.setItem(ELECTIONS_ACTIVE_KEY, active ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
  // Only update `electionsActive` (merge: true) so we NEVER overwrite parties created by other users!
  void saveAppStateDoc('parties', { electionsActive: active });
}

export function normalizeNR(value: string): string {
  return value.replace(/[^0-9]/g, '');
}

export function formatNR(value: string): string {
  const digits = normalizeNR(value).slice(0, 7);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6, 7)}`;
}

export function isValidNR(value: string): boolean {
  return normalizeNR(value).length === 7;
}

export function loadParties(): PoliticalParty[] {
  try {
    const raw = window.localStorage.getItem(PARTIES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveParties(
  parties: PoliticalParty[],
  cloudMutator?: (cloudParties: PoliticalParty[]) => PoliticalParty[],
): void {
  try {
    window.localStorage.setItem(PARTIES_STORAGE_KEY, JSON.stringify(parties));
  } catch {
    // Ignore storage quota errors
  }
  if (cloudMutator) {
    // Atomically merge against latest cloud parties without touching `electionsActive`
    void mutateAppStateDoc('parties', (current) => {
      const cloudItems = Array.isArray(current.items) ? (current.items as PoliticalParty[]) : [];
      return { items: cloudMutator(cloudItems) };
    }).then((ok) => {
      if (!ok) {
        void saveAppStateDoc('parties', { items: parties });
      }
    });
  } else {
    void saveAppStateDoc('parties', { items: parties });
  }
}

export function isMemberOfParty(
  party: PoliticalParty,
  userId?: string,
  nr?: string,
): boolean {
  const normNr = nr ? normalizeNR(nr) : '';
  return party.members.some(
    (m) =>
      (Boolean(userId) && m.userId === userId) ||
      (Boolean(normNr) && normalizeNR(m.registrationNumber) === normNr),
  );
}

export function isPartyPresident(
  party: PoliticalParty,
  userId?: string,
  nr?: string,
): boolean {
  const normNr = nr ? normalizeNR(nr) : '';
  if (userId && party.presidentUserId && party.presidentUserId === userId) return true;
  if (normNr && normalizeNR(party.presidentNR) === normNr) return true;
  return false;
}

export function findUserParty(
  parties: PoliticalParty[],
  userId?: string,
  nr?: string,
): PoliticalParty | null {
  return parties.find((p) => isMemberOfParty(p, userId, nr)) ?? null;
}

export function isPartyBelowMinMembers(party: PoliticalParty): boolean {
  if (party.createdByAdmin) return false;
  return party.members.length < 2;
}

export function isPartyLegallyActive(party: PoliticalParty): boolean {
  return !isPartyBelowMinMembers(party) && !party.blockedByAdmin;
}

export function createPoliticalParty(input: {
  acronym: string;
  name: string;
  creatorUserId?: string;
  isAdmin?: boolean;
  founders: { fullName: string; registrationNumber: string; userId?: string }[];
}): { ok: true; party: PoliticalParty; parties: PoliticalParty[] } | { ok: false; error: string } {
  const acronym = input.acronym.trim().toUpperCase();
  const name = input.name.trim();

  if (!acronym) {
    return { ok: false, error: 'Informe a sigla do partido.' };
  }
  if (!name) {
    return { ok: false, error: 'Informe o nome do partido.' };
  }

  const effectiveFounders = input.isAdmin
    ? input.founders.filter(
        (f, idx) => idx === 0 || Boolean(f.fullName.trim() || normalizeNR(f.registrationNumber)),
      )
    : input.founders;

  if (!input.isAdmin && effectiveFounders.length !== 2) {
    return { ok: false, error: 'São necessários 2 fundadores (você + 1 pessoa).' };
  }
  if (effectiveFounders.length < 1) {
    return { ok: false, error: 'Informe ao menos o fundador principal.' };
  }

  const existing = loadParties();
  if (existing.some((p) => p.acronym.toUpperCase() === acronym)) {
    return { ok: false, error: `Já existe um partido com a sigla "${acronym}".` };
  }

  const seenNRs = new Set<string>();
  const now = Date.now();
  const members: PartyMember[] = [];

  for (let i = 0; i < effectiveFounders.length; i += 1) {
    const f = effectiveFounders[i];
    const fullName = f.fullName.trim();
    const normNr = normalizeNR(f.registrationNumber);

    if (!fullName) {
      return { ok: false, error: `Informe o nome completo do fundador ${i + 1}.` };
    }
    if (normNr.length !== 7) {
      return {
        ok: false,
        error: `O Número de Registro (NR) do fundador ${i + 1} deve ter 7 dígitos (xxx-xxx-x).`,
      };
    }
    if (seenNRs.has(normNr)) {
      return { ok: false, error: 'Os Números de Registro (NR) devem ser diferentes.' };
    }
    seenNRs.add(normNr);

    const alreadyIn = findUserParty(existing, f.userId, normNr);
    if (alreadyIn) {
      return {
        ok: false,
        error: `${fullName} (NR ${formatNR(normNr)}) já está filiado ao partido ${alreadyIn.acronym}. É preciso sair dele antes.`,
      };
    }

    members.push({
      id: `member-${now}-${i}`,
      userId: f.userId,
      fullName,
      registrationNumber: formatNR(normNr),
      joinedAt: now,
    });
  }

  const party: PoliticalParty = {
    id: `party-${now}-${Math.random().toString(36).slice(2, 6)}`,
    acronym,
    name,
    colorIndex: existing.length % 10,
    presidentNR: members[0].registrationNumber,
    presidentUserId: input.creatorUserId || members[0].userId,
    members,
    blockedByAdmin: false,
    createdByAdmin: Boolean(input.isAdmin),
    createdAt: now,
  };

  const next = [party, ...existing];
  saveParties(next, (cloud) => [party, ...cloud.filter((p) => p && p.id !== party.id)]);
  return { ok: true, party, parties: next };
}

export function joinPoliticalParty(
  partyId: string,
  member: { userId?: string; fullName: string; registrationNumber: string },
): { ok: true; parties: PoliticalParty[] } | { ok: false; error: string } {
  const existing = loadParties();
  const normNr = normalizeNR(member.registrationNumber);
  if (!member.fullName.trim()) {
    return { ok: false, error: 'Informe seu nome completo para se filiar.' };
  }
  if (normNr.length !== 7) {
    return {
      ok: false,
      error: 'É necessário possuir um Número de Registro (NR) válido de 7 dígitos para se filiar.',
    };
  }

  const currentParty = findUserParty(existing, member.userId, normNr);
  if (currentParty) {
    return {
      ok: false,
      error: `Você já está filiado ao partido ${currentParty.acronym}. Saia dele antes de entrar em outro.`,
    };
  }

  const target = existing.find((p) => p.id === partyId);
  if (!target) {
    return { ok: false, error: 'Partido não encontrado.' };
  }

  const newMember: PartyMember = {
    id: `member-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    userId: member.userId,
    fullName: member.fullName.trim(),
    registrationNumber: formatNR(normNr),
    joinedAt: Date.now(),
  };

  const applyJoin = (list: PoliticalParty[]) =>
    list.map((p) =>
      p.id === partyId
        ? {
            ...p,
            members: p.members.some((m) => normalizeNR(m.registrationNumber) === normNr)
              ? p.members
              : [...p.members, newMember],
            // If party somehow had no president, assign new member
            presidentNR: p.members.length === 0 ? newMember.registrationNumber : p.presidentNR,
            presidentUserId: p.members.length === 0 ? newMember.userId : p.presidentUserId,
          }
        : p,
    );
  const next = applyJoin(existing);
  saveParties(next, applyJoin);
  return { ok: true, parties: next };
}

export function leavePoliticalParty(
  partyId: string,
  userId?: string,
  nr?: string,
): PoliticalParty[] {
  const existing = loadParties();
  const normNr = nr ? normalizeNR(nr) : '';
  const applyLeave = (list: PoliticalParty[]) =>
    list.map((p) => {
      if (p.id !== partyId) return p;
      const remaining = p.members.filter(
        (m) =>
          !(
            (Boolean(userId) && m.userId === userId) ||
            (Boolean(normNr) && normalizeNR(m.registrationNumber) === normNr)
          ),
      );
      const wasPresident = isPartyPresident(p, userId, nr);
      const nextPres = wasPresident && remaining.length > 0 ? remaining[0] : null;
      return {
        ...p,
        members: remaining,
        presidentNR: nextPres ? nextPres.registrationNumber : p.presidentNR,
        presidentUserId: nextPres ? nextPres.userId : wasPresident ? undefined : p.presidentUserId,
      };
    });
  const next = applyLeave(existing);
  saveParties(next, applyLeave);
  return next;
}

export function transferPartyPresidency(
  partyId: string,
  newPresidentMemberId: string,
): PoliticalParty[] {
  const existing = loadParties();
  const applyTransfer = (list: PoliticalParty[]) =>
    list.map((p) => {
      if (p.id !== partyId) return p;
      const target = p.members.find((m) => m.id === newPresidentMemberId);
      if (!target) return p;
      return {
        ...p,
        presidentNR: target.registrationNumber,
        presidentUserId: target.userId,
      };
    });
  const next = applyTransfer(existing);
  saveParties(next, applyTransfer);
  return next;
}

export function deletePoliticalParty(partyId: string): PoliticalParty[] {
  const applyDelete = (list: PoliticalParty[]) => list.filter((p) => p.id !== partyId);
  const next = applyDelete(loadParties());
  saveParties(next, applyDelete);
  return next;
}

export function togglePartyAdminBlock(partyId: string): PoliticalParty[] {
  const existing = loadParties();
  const applyToggle = (list: PoliticalParty[]) =>
    list.map((p) => (p.id === partyId ? { ...p, blockedByAdmin: !p.blockedByAdmin } : p));
  const next = applyToggle(existing);
  saveParties(next, applyToggle);
  return next;
}

export function updatePartyDetails(
  partyId: string,
  updates: {
    acronym?: string;
    name?: string;
    logoUrl?: string | null;
    colorIndex?: number;
    motto?: string;
    statute?: string;
  },
): { ok: true; parties: PoliticalParty[] } | { ok: false; error: string } {
  const existing = loadParties();
  const nextAcronym = updates.acronym !== undefined ? updates.acronym.trim().toUpperCase() : undefined;
  const nextName = updates.name !== undefined ? updates.name.trim() : undefined;

  if (nextAcronym !== undefined && !nextAcronym) {
    return { ok: false, error: 'A sigla do partido não pode ficar vazia.' };
  }
  if (nextName !== undefined && !nextName) {
    return { ok: false, error: 'O nome do partido não pode ficar vazio.' };
  }
  if (
    nextAcronym &&
    existing.some((p) => p.id !== partyId && p.acronym.toUpperCase() === nextAcronym)
  ) {
    return { ok: false, error: `Já existe outro partido com a sigla "${nextAcronym}".` };
  }

  const applyUpdate = (list: PoliticalParty[]) =>
    list.map((p) => {
      if (p.id !== partyId) return p;
      return {
        ...p,
        acronym: nextAcronym ?? p.acronym,
        name: nextName ?? p.name,
        logoUrl:
          updates.logoUrl === null
            ? undefined
            : updates.logoUrl !== undefined
              ? updates.logoUrl
              : p.logoUrl,
        colorIndex:
          typeof updates.colorIndex === 'number' ? updates.colorIndex : p.colorIndex,
        motto: updates.motto !== undefined ? updates.motto.trim() : p.motto,
        statute: updates.statute !== undefined ? updates.statute.trim() : p.statute,
      };
    });
  const next = applyUpdate(existing);
  saveParties(next, applyUpdate);
  return { ok: true, parties: next };
}

export function removePartyMember(partyId: string, memberId: string): PoliticalParty[] {
  const existing = loadParties();
  const applyRemove = (list: PoliticalParty[]) =>
    list.map((p) => {
      if (p.id !== partyId) return p;
      const target = p.members.find((m) => m.id === memberId);
      if (!target) return p;
      const isTargetPres =
        normalizeNR(target.registrationNumber) === normalizeNR(p.presidentNR) ||
        (Boolean(target.userId) && target.userId === p.presidentUserId);
      if (isTargetPres) return p; // President cannot remove themselves here
      return {
        ...p,
        members: p.members.filter((m) => m.id !== memberId),
      };
    });
  const next = applyRemove(existing);
  saveParties(next, applyRemove);
  return next;
}

export function setMemberCandidateRole(
  partyId: string,
  memberId: string,
  role: CandidateRole | null,
): { ok: true; parties: PoliticalParty[] } | { ok: false; error: string } {
  if (isElectionsActive()) {
    return {
      ok: false,
      error: 'As eleições já começaram. Não é mais possível alterar os candidatos.',
    };
  }

  const existing = loadParties();
  const party = existing.find((p) => p.id === partyId);
  if (!party) {
    return { ok: false, error: 'Partido não encontrado.' };
  }

  if (role === 'presidente') {
    const currentPresCand = party.members.find(
      (m) => m.id !== memberId && m.candidateRole === 'presidente',
    );
    if (currentPresCand) {
      return {
        ok: false,
        error: `Apenas 1 pessoa pode concorrer a Presidente (${currentPresCand.fullName} já está selecionado). Remova a candidatura dele primeiro.`,
      };
    }
  }

  if (role === 'parlamentar') {
    const currentParlCount = party.members.filter(
      (m) => m.id !== memberId && m.candidateRole === 'parlamentar',
    ).length;
    if (currentParlCount >= 3) {
      return {
        ok: false,
        error: 'O limite máximo é de 3 candidatos a Parlamentar por partido.',
      };
    }
  }

  const applyCandidate = (list: PoliticalParty[]) =>
    list.map((p) => {
      if (p.id !== partyId) return p;
      return {
        ...p,
        members: p.members.map((m) =>
          m.id === memberId ? { ...m, candidateRole: role } : m,
        ),
      };
    });
  const next = applyCandidate(existing);
  saveParties(next, applyCandidate);
  return { ok: true, parties: next };
}
