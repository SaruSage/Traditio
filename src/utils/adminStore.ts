import type { AppId } from '../components/TraditioApps';
import {
  computeTraditioPhone,
  generateUniqueRegistrationNumber,
  loadSession,
  saveSession,
  type TraditioSession,
} from './sessionStorage';
import {
  deleteCitizenFromFirestore,
  getDeletedCitizenIds,
  mutateAppStateDoc,
  patchCitizenInFirestore,
  saveAppStateDoc,
  saveCitizenToFirestore,
} from '../services/traditioFirestore';

export type DocRequestStatus =
  | 'Em análise'
  | 'Atendida (concedida)'
  | 'Atendida (Não consedida em totalidade)'
  | 'Rejeitada';

export type ProposedChangeField = 'fullName' | 'birthDate' | 'photoUrl';

export interface ProposedDataChanges {
  fullName?: string;
  birthDate?: string;
  photoUrl?: string;
}

export interface DocChangeRequest {
  id: string;
  userId: string;
  userName: string;
  protocol: string; // XXXAXX
  description: string;
  status: DocRequestStatus;
  createdAt: number;
  proposedChanges?: ProposedDataChanges;
  approvedFields?: ProposedChangeField[];
}

export interface BankStatementEntry {
  id: string;
  type: 'sent' | 'received';
  amount: number;
  counterparty: string;
  createdAt: string;
}

export interface ManagedUser {
  id: string;
  fullName: string;
  nutiumUsername: string;
  nutiumPhotoUrl?: string;
  birthDate: string; // YYYY-MM-DD
  firstTraditionYear: string;
  pin: string;
  photoUrl?: string;
  phoneNumber?: string;
  registrationNumber?: string;
  citizenshipYear?: string;
  politicalPermission: boolean;
  role: string; // Cargo ocupado
  isAdmin: boolean;
  restrictedApps: AppId[];
  bankFrozen: boolean;
  bankBalance: number;
  bankTransactions?: BankStatementEntry[];
  nutiumSuspended: boolean;
  nutiumChatSuspended: boolean;
  nutiumPostingSuspended: boolean;
  nutiumFollowingIds?: string[];
  snakeBestScore?: number;
  snakeBestApples?: number;
  pongHighScore?: number;
  createdAt: number;
  updatedAt?: number;
}

export interface ActivityLogEntry {
  id: string;
  timestamp: number;
  actorName: string;
  category: 'auth' | 'docs' | 'banco' | 'nutium' | 'adm';
  summary: string;
}

const USERS_REGISTRY_KEY = 'traditio_users_registry_v1';
export const DOC_REQUESTS_STORAGE_KEY = 'traditio_doc_requests_v1';
const ACTIVITY_LOG_KEY = 'traditio_activity_log_v1';
const BANK_BALANCE_KEY = 'traditio_bank_balance_v1';

export function buildDefaultNutiumUsername(fullName: string, birthDate?: string): string {
  const firstRaw = (fullName || '').trim().split(/\s+/)[0] ?? 'Usuario';
  const firstClean = firstRaw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '');
  let day = '';
  if (birthDate) {
    const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthDate.trim());
    const brMatch = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(birthDate.trim());
    if (isoMatch) day = isoMatch[3];
    else if (brMatch) day = brMatch[1];
  }
  const base = (firstClean || 'Usuario').slice(0, day ? 12 : 14);
  return `${base}${day}` || 'Usuario';
}

/**
 * Resolves the Nutium handle for a citizen:
 * - Uses their custom `nutiumUsername` when explicitly changed.
 * - Upgrades legacy auto-generated handles (first-name-only or 10-char truncated full name)
 *   to the standard `FirstName + BirthDay` format (e.g., `Samuel31`, `Rebekah24`).
 */
export function resolveNutiumHandle(user: {
  fullName: string;
  birthDate?: string;
  nutiumUsername?: string;
}): string {
  const defaultHandle = buildDefaultNutiumUsername(user.fullName, user.birthDate);
  const raw = (user.nutiumUsername || '').trim();
  if (!raw) return defaultHandle;

  const firstOnly = (user.fullName || '')
    .trim()
    .split(/\s+/)[0]
    ?.normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '') || '';
  const legacyTrunc10 = (user.fullName || '').replace(/\s+/g, '').slice(0, 10);

  if (
    raw.toLowerCase() === firstOnly.toLowerCase() ||
    raw.toLowerCase() === legacyTrunc10.toLowerCase()
  ) {
    return defaultHandle;
  }

  return raw;
}

function sanitizeHandle(name: string, birthDate?: string): string {
  return buildDefaultNutiumUsername(name, birthDate);
}

function readLegacyBankBalance(): number {
  try {
    const raw = window.localStorage.getItem(BANK_BALANCE_KEY);
    if (!raw) return 0;
    const parsed = Number.parseFloat(raw);
    return Number.isNaN(parsed) ? 0 : parsed;
  } catch {
    return 0;
  }
}

export function loadManagedUsers(): ManagedUser[] {
  let users: ManagedUser[] = [];
  try {
    const raw = window.localStorage.getItem(USERS_REGISTRY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        users = parsed;
      }
    }
  } catch {
    users = [];
  }

  // Filter out permanently deleted citizens (tombstones)
  const deletedSet = getDeletedCitizenIds();
  if (deletedSet.size > 0) {
    users = users.filter((u) => u && !deletedSet.has(u.id));
  }

  // Ensure the active Traditio session user exists in the registry without clobbering newer cloud fields
  const activeSession = loadSession();
  if (activeSession) {
    const id = activeSession.userId || `user-${activeSession.createdAt}`;
    if (deletedSet.has(id)) {
      return users;
    }
    const idx = users.findIndex((u) => u.id === id);
    if (idx < 0) {
      const syncedUser: ManagedUser = {
        id,
        fullName: activeSession.fullName,
        nutiumUsername: sanitizeHandle(activeSession.fullName, activeSession.birthDate),
        birthDate: activeSession.birthDate,
        firstTraditionYear: activeSession.firstTraditionYear,
        pin: activeSession.pin || '',
        photoUrl: activeSession.photoUrl,
        phoneNumber: activeSession.phoneNumber,
        registrationNumber: activeSession.registrationNumber,
        citizenshipYear: activeSession.citizenshipYear,
        politicalPermission: Boolean(activeSession.politicalPermission),
        role: activeSession.role ?? 'Nenhum declarado',
        isAdmin: Boolean(activeSession.isAdmin),
        restrictedApps: activeSession.restrictedApps ?? [],
        bankFrozen: Boolean(activeSession.bankFrozen),
        bankBalance:
          typeof activeSession.bankBalance === 'number'
            ? activeSession.bankBalance
            : readLegacyBankBalance(),
        bankTransactions: [],
        nutiumSuspended: Boolean(activeSession.nutiumSuspended),
        nutiumChatSuspended: Boolean(activeSession.nutiumChatSuspended),
        nutiumPostingSuspended: Boolean(activeSession.nutiumPostingSuspended),
        nutiumFollowingIds: [],
        createdAt: activeSession.createdAt,
        updatedAt: 0,
      };
      users = [syncedUser, ...users];
      saveManagedUsers(users);
    }
  }

  return users;
}

export function saveManagedUsers(users: ManagedUser[]): void {
  const payload = JSON.stringify(users);
  try {
    window.localStorage.setItem(USERS_REGISTRY_KEY, payload);
  } catch {
    try {
      window.localStorage.removeItem('traditio_nutium_posts_v1');
      window.localStorage.removeItem('traditio_nutium_stories_v1');
      window.localStorage.setItem(USERS_REGISTRY_KEY, payload);
    } catch {
      try {
        const activeId = loadSession()?.userId;
        const compacted = users.map((u) =>
          u.id === activeId
            ? u
            : {
                ...u,
                photoUrl: u.photoUrl && u.photoUrl.length > 40_000 ? undefined : u.photoUrl,
                nutiumPhotoUrl: undefined,
              },
        );
        window.localStorage.setItem(USERS_REGISTRY_KEY, JSON.stringify(compacted));
      } catch {
        // Ignore persistent storage quota errors
      }
    }
  }
}

export function syncSessionToRegistry(session: TraditioSession): ManagedUser {
  const users = loadManagedUsers();
  const id = session.userId || `user-${session.createdAt}`;
  const idx = users.findIndex((u) => u.id === id);
  const nextUser: ManagedUser = {
    id,
    fullName: session.fullName,
    nutiumUsername:
      users[idx]?.nutiumUsername || sanitizeHandle(session.fullName, session.birthDate),
    nutiumPhotoUrl: users[idx]?.nutiumPhotoUrl,
    birthDate: session.birthDate,
    firstTraditionYear: session.firstTraditionYear,
    pin: session.pin || users[idx]?.pin || '',
    photoUrl: session.photoUrl,
    phoneNumber: session.phoneNumber,
    registrationNumber: session.registrationNumber,
    citizenshipYear: session.citizenshipYear,
    politicalPermission: Boolean(session.politicalPermission),
    role: session.role ?? users[idx]?.role ?? 'Nenhum declarado',
    isAdmin: Boolean(session.isAdmin),
    restrictedApps: session.restrictedApps ?? [],
    bankFrozen: Boolean(session.bankFrozen),
    bankBalance:
      typeof session.bankBalance === 'number'
        ? session.bankBalance
        : (users[idx]?.bankBalance ?? readLegacyBankBalance()),
    bankTransactions: Array.isArray(users[idx]?.bankTransactions)
      ? users[idx]?.bankTransactions
      : [],
    nutiumSuspended: Boolean(session.nutiumSuspended),
    nutiumChatSuspended: Boolean(session.nutiumChatSuspended),
    nutiumPostingSuspended: Boolean(session.nutiumPostingSuspended),
    nutiumFollowingIds: Array.isArray(users[idx]?.nutiumFollowingIds)
      ? users[idx]?.nutiumFollowingIds
      : [],
    snakeBestScore: users[idx]?.snakeBestScore,
    snakeBestApples: users[idx]?.snakeBestApples,
    pongHighScore: users[idx]?.pongHighScore,
    createdAt: session.createdAt,
    updatedAt: Date.now(),
  };

  if (idx >= 0) {
    users[idx] = nextUser;
  } else {
    users.unshift(nextUser);
  }
  saveManagedUsers(users);
  void saveCitizenToFirestore(nextUser);
  return nextUser;
}

export function updateManagedUser(
  userId: string,
  updates: Partial<ManagedUser> & {
    revokeCitizenship?: boolean;
    grantCitizenship?: boolean;
    skipCloudPatch?: boolean;
  },
): ManagedUser[] {
  const users = loadManagedUsers();
  const activeSession = loadSession();
  const nextUsers = users.map((user) => {
    if (user.id !== userId) return user;

    const { revokeCitizenship, grantCitizenship, skipCloudPatch, ...cleanUpdates } = updates;

    let nextNR = user.registrationNumber;
    let nextCitYear = user.citizenshipYear;
    let nextPolitical =
      cleanUpdates.politicalPermission !== undefined
        ? cleanUpdates.politicalPermission
        : user.politicalPermission;

    if (revokeCitizenship) {
      nextNR = undefined;
      nextCitYear = undefined;
      nextPolitical = false;
    } else if (grantCitizenship) {
      nextNR = user.registrationNumber || generateUniqueRegistrationNumber();
      nextCitYear = user.citizenshipYear || String(new Date().getFullYear());
      nextPolitical = true;
    }

    const nextBirthDate =
      cleanUpdates.birthDate !== undefined ? cleanUpdates.birthDate : user.birthDate;
    let nextPhone =
      cleanUpdates.phoneNumber !== undefined ? cleanUpdates.phoneNumber : user.phoneNumber;
    if (
      cleanUpdates.phoneNumber === undefined &&
      nextPhone &&
      cleanUpdates.birthDate &&
      nextBirthDate
    ) {
      nextPhone = computeTraditioPhone(nextBirthDate) || nextPhone;
    }

    const nextTransactions =
      cleanUpdates.bankTransactions !== undefined
        ? cleanUpdates.bankTransactions
        : (Array.isArray(user.bankTransactions) ? user.bankTransactions : []);

    const isSelfTarget = Boolean(
      activeSession &&
        (activeSession.userId === user.id || `user-${activeSession.createdAt}` === user.id),
    );
    // An ADM cannot revoke their own ADM privileges
    if (isSelfTarget && user.isAdmin && cleanUpdates.isAdmin === false) {
      cleanUpdates.isAdmin = true;
    }

    const updated: ManagedUser = {
      ...user,
      ...cleanUpdates,
      birthDate: nextBirthDate,
      phoneNumber: nextPhone,
      registrationNumber: nextNR,
      citizenshipYear: nextCitYear,
      politicalPermission: nextPolitical,
      bankTransactions: nextTransactions,
      updatedAt: Date.now(),
    };

    // Send ONLY the changed fields to Firestore (tiny payload, never hits 1MB limit or clobbers concurrent fields)
    const cloudPatch: Parameters<typeof patchCitizenInFirestore>[1] = {
      ...cleanUpdates,
      ...(revokeCitizenship
        ? {
            clearRegistrationNumber: true,
            clearCitizenshipYear: true,
            politicalPermission: false,
          }
        : {}),
      ...(grantCitizenship
        ? {
            registrationNumber: nextNR,
            citizenshipYear: nextCitYear,
            politicalPermission: true,
          }
        : {}),
      ...(cleanUpdates.phoneNumber !== undefined && !nextPhone?.trim()
        ? { clearPhoneNumber: true }
        : nextPhone !== user.phoneNumber && nextPhone
          ? { phoneNumber: nextPhone }
          : {}),
    };
    if (!skipCloudPatch) {
      void patchCitizenInFirestore(user.id, cloudPatch);
    }

    // If this user is the currently logged-in Traditio session, sync back immediately!
    if (activeSession && (activeSession.userId === user.id || `user-${activeSession.createdAt}` === user.id)) {
      saveSession({
        ...activeSession,
        userId: updated.id,
        fullName: updated.fullName,
        birthDate: updated.birthDate,
        firstTraditionYear: updated.firstTraditionYear,
        pin: updated.pin,
        photoUrl: updated.photoUrl,
        phoneNumber: updated.phoneNumber,
        registrationNumber: updated.registrationNumber,
        citizenshipYear: updated.citizenshipYear,
        politicalPermission: updated.politicalPermission,
        role: updated.role,
        isAdmin: updated.isAdmin,
        restrictedApps: updated.restrictedApps,
        bankFrozen: updated.bankFrozen,
        bankBalance: updated.bankBalance,
        nutiumSuspended: updated.nutiumSuspended,
        nutiumChatSuspended: updated.nutiumChatSuspended,
        nutiumPostingSuspended: updated.nutiumPostingSuspended,
      });
      if (typeof updated.bankBalance === 'number') {
        try {
          window.localStorage.setItem(BANK_BALANCE_KEY, String(updated.bankBalance));
        } catch {
          // Ignore
        }
      }
    }

    return updated;
  });

  saveManagedUsers(nextUsers);
  return nextUsers;
}

/**
 * Permanently deletes a citizen locally and in Cloud Firestore (with global tombstone),
 * forcing them to redo the entire registration process to access Traditio again.
 */
export function deleteManagedUserPermanently(userId: string): {
  users: ManagedUser[];
  cloudPromise: Promise<{ ok: boolean; error?: string }>;
} {
  const users = loadManagedUsers();
  const nextUsers = users.filter((u) => u.id !== userId);
  saveManagedUsers(nextUsers);

  const activeSession = loadSession();
  if (
    activeSession &&
    (activeSession.userId === userId || `user-${activeSession.createdAt}` === userId)
  ) {
    try {
      window.localStorage.removeItem('traditio_active_session_v1');
      window.localStorage.removeItem(BANK_BALANCE_KEY);
    } catch {
      // Ignore
    }
  }

  // Clean up orphaned doc requests belonging to the deleted citizen locally and in Firestore
  const allReqs = loadAllDocRequests();
  const remainingReqs = allReqs.filter((r) => r.userId !== userId);
  if (remainingReqs.length !== allReqs.length) {
    try {
      window.localStorage.setItem(DOC_REQUESTS_STORAGE_KEY, JSON.stringify(remainingReqs));
    } catch {
      // Ignore
    }
    void mutateAppStateDoc('doc_requests', (current) => {
      const cloudItems = Array.isArray(current.items) ? (current.items as DocChangeRequest[]) : [];
      return { items: cloudItems.filter((r) => r?.userId !== userId) };
    });
  }

  // Clean up deleted user from global Nutium follow graph
  void mutateAppStateDoc('nutium_follows', (current) => {
    const rawMap =
      current.map && typeof current.map === 'object'
        ? (current.map as Record<string, unknown>)
        : {};
    const nextMap: Record<string, string[]> = {};
    for (const [followerId, list] of Object.entries(rawMap)) {
      if (followerId === userId) continue;
      if (Array.isArray(list)) {
        nextMap[followerId] = list.filter(
          (id): id is string => typeof id === 'string' && id !== userId,
        );
      }
    }
    return { map: nextMap };
  });

  const cloudPromise = deleteCitizenFromFirestore(userId);
  return { users: nextUsers, cloudPromise };
}

export function createManagedUser(input: {
  fullName: string;
  nutiumUsername?: string;
  birthDate?: string;
  pin?: string;
  role?: string;
}): ManagedUser {
  const users = loadManagedUsers();
  const now = Date.now();
  const birthDate = input.birthDate || '2000-01-01';
  const created: ManagedUser = {
    id: `user-${now}`,
    fullName: input.fullName.trim(),
    nutiumUsername: input.nutiumUsername
      ? input.nutiumUsername.trim()
      : sanitizeHandle(input.fullName, input.birthDate),
    birthDate,
    firstTraditionYear: String(new Date().getFullYear()),
    pin: (input.pin || '0000').replace(/\D/g, '').slice(0, 4).padStart(4, '0'),
    phoneNumber: computeTraditioPhone(birthDate),
    politicalPermission: false,
    role: input.role?.trim() || 'Nenhum declarado',
    isAdmin: false,
    restrictedApps: [],
    bankFrozen: false,
    bankBalance: 0,
    nutiumSuspended: false,
    nutiumChatSuspended: false,
    nutiumPostingSuspended: false,
    createdAt: now,
    updatedAt: now,
  };
  saveManagedUsers([created, ...users]);
  void saveCitizenToFirestore(created);
  logActivity('ADM Nacional', 'adm', `Criou conta Nutium/Traditio para ${created.fullName} (@${created.nutiumUsername}).`);
  return created;
}

export function loadAllDocRequests(): DocChangeRequest[] {
  try {
    const raw = window.localStorage.getItem(DOC_REQUESTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const active = loadSession();
    return parsed.map((item: Partial<DocChangeRequest>) => ({
      id: typeof item.id === 'string' ? item.id : `req-${Date.now()}`,
      userId:
        typeof item.userId === 'string'
          ? item.userId
          : (active?.userId || `user-${active?.createdAt || 0}`),
      userName:
        typeof item.userName === 'string' ? item.userName : (active?.fullName || 'Usuário'),
      protocol: typeof item.protocol === 'string' ? item.protocol : '000A00',
      description: typeof item.description === 'string' ? item.description : '',
      status:
        item.status === 'Atendida (concedida)' ||
        item.status === 'Atendida (Não consedida em totalidade)' ||
        item.status === 'Rejeitada'
          ? item.status
          : 'Em análise',
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
      proposedChanges: item.proposedChanges,
      approvedFields: Array.isArray(item.approvedFields) ? item.approvedFields : undefined,
    }));
  } catch {
    return [];
  }
}

function sanitizeRequestsForCloud(requests: DocChangeRequest[]): DocChangeRequest[] {
  return requests.slice(0, 120).map((req) => {
    // Strip heavy base64 photos from already-resolved requests to stay well below Firestore's 1MB doc limit
    if (req.status !== 'Em análise' && req.proposedChanges?.photoUrl) {
      const { photoUrl: _omit, ...restChanges } = req.proposedChanges;
      return { ...req, proposedChanges: restChanges };
    }
    return req;
  });
}

export function saveAllDocRequests(requests: DocChangeRequest[]): void {
  const clean = sanitizeRequestsForCloud(requests);
  try {
    window.localStorage.setItem(DOC_REQUESTS_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors
  }
  void saveAppStateDoc('doc_requests', { items: clean });
}

export function submitDocRequest(newReq: DocChangeRequest): DocChangeRequest[] {
  const existing = loadAllDocRequests();
  const next = sanitizeRequestsForCloud([newReq, ...existing.filter((r) => r.id !== newReq.id)]);
  try {
    window.localStorage.setItem(DOC_REQUESTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  void mutateAppStateDoc('doc_requests', (current) => {
    const cloudItems = Array.isArray(current.items) ? (current.items as DocChangeRequest[]) : [];
    const merged = sanitizeRequestsForCloud([
      newReq,
      ...cloudItems.filter((r) => r && r.id !== newReq.id),
    ]);
    return { items: merged };
  }).then((ok) => {
    if (!ok) {
      void saveAppStateDoc('doc_requests', { items: next });
    }
  });
  return next;
}

export function resolveProposedChangesRequest(
  requestId: string,
  approvedFields: ProposedChangeField[],
): { requests: DocChangeRequest[]; status: DocRequestStatus } {
  const all = loadAllDocRequests();
  let resolvedStatus: DocRequestStatus = 'Rejeitada';
  let targetReq: DocChangeRequest | undefined;

  const updated = all.map((req) => {
    if (req.id !== requestId) return req;
    const pc = req.proposedChanges;
    const availableFields: ProposedChangeField[] = [];
    if (pc?.fullName) availableFields.push('fullName');
    if (pc?.birthDate) availableFields.push('birthDate');
    if (pc?.photoUrl) availableFields.push('photoUrl');

    const validApproved = approvedFields.filter((f) => availableFields.includes(f));
    if (validApproved.length === 0) {
      resolvedStatus = 'Rejeitada';
    } else if (validApproved.length >= availableFields.length) {
      resolvedStatus = 'Atendida (concedida)';
    } else {
      resolvedStatus = 'Atendida (Não consedida em totalidade)';
    }

    targetReq = {
      ...req,
      status: resolvedStatus,
      approvedFields: validApproved,
    };
    return targetReq;
  });

  const cleanLocal = sanitizeRequestsForCloud(updated);
  try {
    window.localStorage.setItem(DOC_REQUESTS_STORAGE_KEY, JSON.stringify(cleanLocal));
  } catch {
    // Ignore storage quota errors
  }
  if (targetReq) {
    const resolvedCopy = targetReq;
    void mutateAppStateDoc('doc_requests', (current) => {
      const cloudItems = Array.isArray(current.items) ? (current.items as DocChangeRequest[]) : [];
      const foundInCloud = cloudItems.some((r) => r && r.id === requestId);
      const nextCloud = foundInCloud
        ? cloudItems.map((r) => (r && r.id === requestId ? resolvedCopy : r))
        : [resolvedCopy, ...cloudItems];
      return { items: sanitizeRequestsForCloud(nextCloud) };
    });
  }

  if (targetReq && targetReq.proposedChanges && targetReq.approvedFields?.length) {
    const pc = targetReq.proposedChanges;
    const approved = new Set(targetReq.approvedFields);
    updateManagedUser(targetReq.userId, {
      ...(approved.has('fullName') && pc.fullName ? { fullName: pc.fullName } : {}),
      ...(approved.has('birthDate') && pc.birthDate ? { birthDate: pc.birthDate } : {}),
      ...(approved.has('photoUrl') && pc.photoUrl ? { photoUrl: pc.photoUrl } : {}),
    });
  }

  if (targetReq) {
    logActivity(
      'ADM Nacional',
      'docs',
      `Analisou protocolo ${targetReq.protocol} (${targetReq.userName}): "${resolvedStatus}".`,
    );
  }

  return { requests: cleanLocal, status: resolvedStatus };
}

export function updateDocRequestStatus(
  requestId: string,
  newStatus: DocRequestStatus,
): DocChangeRequest[] {
  const all = loadAllDocRequests();
  let targetReq: DocChangeRequest | undefined;

  const updated = all.map((req) => {
    if (req.id !== requestId) return req;
    targetReq = { ...req, status: newStatus };
    return targetReq;
  });

  const cleanLocal = sanitizeRequestsForCloud(updated);
  try {
    window.localStorage.setItem(DOC_REQUESTS_STORAGE_KEY, JSON.stringify(cleanLocal));
  } catch {
    // Ignore storage quota errors
  }

  if (targetReq) {
    const updatedCopy = targetReq;
    void mutateAppStateDoc('doc_requests', (current) => {
      const cloudItems = Array.isArray(current.items) ? (current.items as DocChangeRequest[]) : [];
      const foundInCloud = cloudItems.some((r) => r && r.id === requestId);
      const nextCloud = foundInCloud
        ? cloudItems.map((r) => (r && r.id === requestId ? updatedCopy : r))
        : [updatedCopy, ...cloudItems];
      return { items: sanitizeRequestsForCloud(nextCloud) };
    });

    // If approved ("Atendida (concedida)") and it carries proposed data changes, apply them automatically!
    if (newStatus === 'Atendida (concedida)' && targetReq.proposedChanges) {
      const pc = targetReq.proposedChanges;
      updateManagedUser(targetReq.userId, {
        ...(pc.fullName ? { fullName: pc.fullName } : {}),
        ...(pc.birthDate ? { birthDate: pc.birthDate } : {}),
        ...(pc.photoUrl ? { photoUrl: pc.photoUrl } : {}),
      });
    }
    logActivity(
      'ADM Nacional',
      'docs',
      `Alterou protocolo ${targetReq.protocol} (${targetReq.userName}) para "${newStatus}".`,
    );
  }

  return cleanLocal;
}

export function loadActivityLog(): ActivityLogEntry[] {
  try {
    const raw = window.localStorage.getItem(ACTIVITY_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function logActivity(
  actorName: string,
  category: ActivityLogEntry['category'],
  summary: string,
): void {
  try {
    const existing = loadActivityLog();
    const entry: ActivityLogEntry = {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      actorName,
      category,
      summary,
    };
    const next = [entry, ...existing].slice(0, 150);
    window.localStorage.setItem(ACTIVITY_LOG_KEY, JSON.stringify(next));
    void mutateAppStateDoc('activity_log', (current) => {
      const cloudItems = Array.isArray(current.items) ? (current.items as ActivityLogEntry[]) : [];
      return { items: [entry, ...cloudItems.filter((a) => a && a.id !== entry.id)].slice(0, 150) };
    });
  } catch {
    // Ignore storage quota errors
  }
}
