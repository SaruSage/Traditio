import {
  collection,
  deleteField,
  doc,
  getDocs,
  onSnapshot,
  runTransaction,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, ensureFirebaseAuth } from '../lib/firebase';

export const TRADITIO_CLOUD_SYNC_EVENT = 'traditio-cloud-synced';

export type CloudSyncStatus = 'idle' | 'syncing' | 'connected' | 'permission-denied' | 'error';

const SESSION_STORAGE_KEY = 'traditio_active_session_v1';
const USERS_REGISTRY_KEY = 'traditio_users_registry_v1';
const DOC_REQUESTS_STORAGE_KEY = 'traditio_doc_requests_v1';
const ACTIVITY_LOG_KEY = 'traditio_activity_log_v1';
const BANK_BALANCE_KEY = 'traditio_bank_balance_v1';
const USED_NR_STORAGE_KEY = 'traditio_used_nr_registry_v1';
const PARTIES_STORAGE_KEY = 'traditio_political_parties_v1';
const ELECTIONS_ACTIVE_KEY = 'traditio_elections_active_v1';
const ELECTIONS_CLOSED_KEY = 'traditio_elections_2027_closed_v1';
const SURVEY_STORAGE_KEY = 'traditio_elections_2027_survey_v1';
const PARLIAMENT_VOTES_STORAGE_KEY = 'traditio_elections_2027_parliament_votes_v1';
const PRESIDENT_VOTES_STORAGE_KEY = 'traditio_elections_2027_president_votes_v1';
const BILLS_STORAGE_KEY = 'traditio_parliament_bills_v1';
const AVATARS_STORAGE_KEY = 'traditio_parliament_avatars_v1';
const PRIORITIES_STORAGE_KEY = 'traditio_parliament_priorities_v1';
const MEMORIAL_CLOSED_KEY = 'traditio_memorial_closed_v1';
const MEMORIAL_EXCLUDED_KEY = 'traditio_memorial_excluded_ids_v1';
const DELETED_POSTS_STORAGE_KEY = 'traditio_nutium_deleted_posts_v1';
const DELETED_STORIES_STORAGE_KEY = 'traditio_nutium_deleted_stories_v1';
const NUTIUM_POSTS_STORAGE_KEY = 'traditio_nutium_posts_v1';
const NUTIUM_STORIES_STORAGE_KEY = 'traditio_nutium_stories_v1';
export const QUIZ_REPORTED_QUESTIONS_KEY = 'traditio_quiz_reported_questions_v1';

const MAX_PHOTO_DATA_URL_LEN = 250_000;

let currentSyncStatus: CloudSyncStatus = 'idle';
const statusListeners = new Set<(status: CloudSyncStatus) => void>();

export function getCloudSyncStatus(): CloudSyncStatus {
  return currentSyncStatus;
}

export function subscribeCloudSyncStatus(listener: (status: CloudSyncStatus) => void): () => void {
  statusListeners.add(listener);
  listener(currentSyncStatus);
  return () => {
    statusListeners.delete(listener);
  };
}

function setSyncStatus(next: CloudSyncStatus): void {
  if (currentSyncStatus === next) return;
  currentSyncStatus = next;
  statusListeners.forEach((fn) => fn(next));
}

function normalizeToken(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Recursively strips `undefined` values because Cloud Firestore rejects them.
 */
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function safeWriteLocalStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
    return;
  } catch {
    // Free space from heavy non-authoritative Nutium image caches and retry
    try {
      window.localStorage.removeItem(NUTIUM_POSTS_STORAGE_KEY);
      window.localStorage.removeItem(NUTIUM_STORIES_STORAGE_KEY);
      window.localStorage.setItem(key, value);
      return;
    } catch {
      // If writing the citizens registry still overflows 5MB localStorage quota,
      // trim large photos from non-active citizens so live state & balances ALWAYS save.
      if (key === USERS_REGISTRY_KEY) {
        try {
          const parsed = JSON.parse(value) as CitizenCloudRecord[];
          const active = safeReadLocalJson<Record<string, unknown> | null>(
            SESSION_STORAGE_KEY,
            null,
          );
          const activeId = typeof active?.userId === 'string' ? active.userId : '';
          const compacted = parsed.map((c) => {
            if (c.id === activeId) return c;
            return {
              ...c,
              photoUrl:
                c.photoUrl && c.photoUrl.length > 40_000 ? undefined : c.photoUrl,
              nutiumPhotoUrl: undefined,
            };
          });
          window.localStorage.setItem(key, JSON.stringify(compacted));
          return;
        } catch (err) {
          console.warn(`[Traditio Storage] Falha ao gravar cache local compacto (${key}):`, err);
        }
      } else {
        console.warn(`[Traditio Storage] Falha ao gravar cache local (${key}): cota excedida.`);
      }
    }
  }
}

function safeReadLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function handleFirestoreError(context: string, err: unknown): void {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
  if (code === 'permission-denied') {
    setSyncStatus('permission-denied');
    console.error(
      `[Traditio Firestore] Permissão negada em "${context}". Publique o arquivo firestore.rules no Firebase Console (Firestore Database → Rules).`,
      err,
    );
  } else {
    setSyncStatus('error');
    console.warn(`[Traditio Firestore] Erro em "${context}":`, err);
  }
}

export interface CitizenCloudRecord {
  id: string;
  fullName: string;
  nutiumUsername?: string;
  nutiumPhotoUrl?: string;
  birthDate: string;
  firstTraditionYear: string;
  pin?: string;
  photoUrl?: string;
  phoneNumber?: string;
  registrationNumber?: string;
  citizenshipYear?: string;
  politicalPermission?: boolean;
  role?: string;
  pmPrivilegeDisabled?: boolean;
  isAdmin?: boolean;
  restrictedApps?: string[];
  bankFrozen?: boolean;
  bankBalance?: number;
  bankTransactions?: Array<{
    id: string;
    type: 'sent' | 'received';
    amount: number;
    counterparty: string;
    createdAt: string;
  }>;
  nutiumSuspended?: boolean;
  nutiumChatSuspended?: boolean;
  nutiumPostingSuspended?: boolean;
  nutiumFollowingIds?: string[];
  snakeBestScore?: number;
  snakeBestApples?: number;
  pongHighScore?: number;
  createdAt: number;
  updatedAt?: number;
}

/**
 * Persists a citizen record permanently in Cloud Firestore (`citizens/{id}`)
 * with automatic retry so newly created accounts always appear for the ADM.
 */
export async function saveCitizenToFirestore(
  citizen: CitizenCloudRecord,
  attempt = 0,
): Promise<boolean> {
  if (!citizen?.id) return false;
  const user = await ensureFirebaseAuth();
  if (!user) {
    if (attempt < 2) {
      window.setTimeout(() => {
        void saveCitizenToFirestore(citizen, attempt + 1);
      }, 1500 * (attempt + 1));
    }
    return false;
  }

  try {
    const sanitized: CitizenCloudRecord = {
      ...citizen,
      photoUrl:
        citizen.photoUrl && citizen.photoUrl.length <= MAX_PHOTO_DATA_URL_LEN
          ? citizen.photoUrl
          : undefined,
      nutiumPhotoUrl:
        citizen.nutiumPhotoUrl && citizen.nutiumPhotoUrl.length <= MAX_PHOTO_DATA_URL_LEN
          ? citizen.nutiumPhotoUrl
          : undefined,
      updatedAt: Date.now(),
    };
    const payload: Record<string, unknown> = {
      ...stripUndefined(sanitized),
      registrationNumber: citizen.registrationNumber?.trim()
        ? citizen.registrationNumber.trim()
        : deleteField(),
      citizenshipYear: citizen.citizenshipYear?.trim()
        ? citizen.citizenshipYear.trim()
        : deleteField(),
      phoneNumber: citizen.phoneNumber?.trim()
        ? citizen.phoneNumber.trim()
        : deleteField(),
    };
    await setDoc(doc(db, 'citizens', citizen.id), payload, { merge: true });
    setSyncStatus('connected');
    return true;
  } catch (err) {
    handleFirestoreError(`citizens/${citizen.id}`, err);
    if (attempt < 2) {
      window.setTimeout(() => {
        void saveCitizenToFirestore(citizen, attempt + 1);
      }, 1500 * (attempt + 1));
    }
    return false;
  }
}

/**
 * Patches ONLY the specified fields on `citizens/{citizenId}` in Cloud Firestore
 * (tiny payload, never hits 1MB limit, never clobbers unrelated fields), with automatic retry.
 */
export async function patchCitizenInFirestore(
  citizenId: string,
  patch: Partial<CitizenCloudRecord> & {
    clearRegistrationNumber?: boolean;
    clearCitizenshipYear?: boolean;
    clearPhoneNumber?: boolean;
  },
  attempt = 0,
): Promise<boolean> {
  if (!citizenId) return false;
  const user = await ensureFirebaseAuth();
  if (!user) {
    if (attempt < 3) {
      window.setTimeout(() => {
        void patchCitizenInFirestore(citizenId, patch, attempt + 1);
      }, 1200 * (attempt + 1));
    }
    return false;
  }

  try {
    const {
      clearRegistrationNumber,
      clearCitizenshipYear,
      clearPhoneNumber,
      ...rest
    } = patch;

    const sanitized: Record<string, unknown> = stripUndefined({
      ...rest,
      ...(rest.photoUrl !== undefined
        ? {
            photoUrl:
              rest.photoUrl && rest.photoUrl.length <= MAX_PHOTO_DATA_URL_LEN
                ? rest.photoUrl
                : undefined,
          }
        : {}),
      ...(rest.nutiumPhotoUrl !== undefined
        ? {
            nutiumPhotoUrl:
              rest.nutiumPhotoUrl && rest.nutiumPhotoUrl.length <= MAX_PHOTO_DATA_URL_LEN
                ? rest.nutiumPhotoUrl
                : undefined,
          }
        : {}),
      updatedAt: Date.now(),
    });

    if (clearRegistrationNumber) {
      sanitized.registrationNumber = deleteField();
    }
    if (clearCitizenshipYear) {
      sanitized.citizenshipYear = deleteField();
    }
    if (clearPhoneNumber) {
      sanitized.phoneNumber = deleteField();
    }

    await setDoc(doc(db, 'citizens', citizenId), sanitized, { merge: true });
    setSyncStatus('connected');
    return true;
  } catch (err) {
    handleFirestoreError(`citizens/${citizenId} (patch)`, err);
    if (attempt < 3) {
      window.setTimeout(() => {
        void patchCitizenInFirestore(citizenId, patch, attempt + 1);
      }, 1200 * (attempt + 1));
    }
    return false;
  }
}

/**
 * Deterministically picks the single canonical citizen record when duplicate
 * documents exist for the same person across devices (e.g., `adm-samuel` vs `user-...`),
 * guaranteeing that PC and mobile ALWAYS converge onto the exact same Firestore document.
 */
export function pickCanonicalCitizen<T extends Partial<CitizenCloudRecord> & { id: string }>(
  candidates: T[],
): T | undefined {
  if (candidates.length === 0) return undefined;
  if (candidates.length === 1) return candidates[0];

  const score = (c: T): number => {
    let s = 0;
    if (c.registrationNumber?.trim()) s += 100;
    if ((c.bankTransactions?.length ?? 0) > 0) s += 40;
    if (typeof c.bankBalance === 'number' && c.bankBalance > 0) s += 20;
    if (c.photoUrl) s += 10;
    if (c.phoneNumber?.trim()) s += 5;
    if (c.isAdmin) s += 5;
    return s;
  };

  return [...candidates].sort((a, b) => {
    const scoreDiff = score(b) - score(a);
    if (scoreDiff !== 0) return scoreDiff;
    const updatedDiff = (b.updatedAt ?? 0) - (a.updatedAt ?? 0);
    if (updatedDiff !== 0) return updatedDiff;
    return a.id.localeCompare(b.id);
  })[0];
}

/**
 * Fetches the authoritative, up-to-date list of citizens directly from Cloud Firestore
 * (used on login and foreground resume so all devices always share the exact same live state).
 */
export async function fetchCitizensFromFirestore(): Promise<CitizenCloudRecord[] | null> {
  const user = await ensureFirebaseAuth();
  if (!user) return null;
  try {
    const snap = await getDocs(collection(db, 'citizens'));
    const cloudUsers: CitizenCloudRecord[] = snap.docs
      .map((d) => ({
        ...(d.data() as CitizenCloudRecord),
        id: d.id,
      }))
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
    safeWriteLocalStorage(USERS_REGISTRY_KEY, JSON.stringify(cloudUsers));
    reconcileActiveSessionWithCitizens(cloudUsers);
    window.dispatchEvent(new Event(TRADITIO_CLOUD_SYNC_EVENT));
    setSyncStatus('connected');
    return cloudUsers;
  } catch (err) {
    handleFirestoreError('citizens (fetch)', err);
    return null;
  }
}

/**
 * Persists a shared republic state document in Cloud Firestore (`app_state/{docId}`).
 */
export async function saveAppStateDoc(
  docId: string,
  payload: Record<string, unknown>,
): Promise<boolean> {
  const user = await ensureFirebaseAuth();
  if (!user) return false;

  try {
    const clean = stripUndefined({
      ...payload,
      updatedAt: Date.now(),
    });
    await setDoc(doc(db, 'app_state', docId), clean, { merge: true });
    setSyncStatus('connected');
    return true;
  } catch (err) {
    handleFirestoreError(`app_state/${docId}`, err);
    return false;
  }
}

/**
 * Atomically reads and updates a shared `app_state/{docId}` document inside a Firestore transaction,
 * preventing concurrent writes from different users from overwriting each other's data.
 */
export async function mutateAppStateDoc(
  docId: string,
  mutator: (current: Record<string, unknown>) => Record<string, unknown>,
): Promise<boolean> {
  const user = await ensureFirebaseAuth();
  if (!user) return false;

  const ref = doc(db, 'app_state', docId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const current = snap.exists() ? (snap.data() as Record<string, unknown>) : {};
      const next = stripUndefined({
        ...mutator(current),
        updatedAt: Date.now(),
      });
      tx.set(ref, next, { merge: true });
    });
    setSyncStatus('connected');
    return true;
  } catch (err) {
    handleFirestoreError(`app_state/${docId} (tx)`, err);
    return false;
  }
}

/**
 * Atomically applies a bank transfer between two citizens in Cloud Firestore so neither
 * sender nor recipient balances/statements can be overwritten by stale local caches.
 */
export async function applyBankTransferInFirestore(params: {
  senderId: string;
  targetId: string;
  amount: number;
  sentEntry: {
    id: string;
    type: 'sent' | 'received';
    amount: number;
    counterparty: string;
    createdAt: string;
  };
  receivedEntry: {
    id: string;
    type: 'sent' | 'received';
    amount: number;
    counterparty: string;
    createdAt: string;
  };
}): Promise<boolean> {
  const user = await ensureFirebaseAuth();
  if (!user) return false;

  const senderRef = doc(db, 'citizens', params.senderId);
  const targetRef = doc(db, 'citizens', params.targetId);
  const roundedAmount = Math.round(params.amount * 100) / 100;

  try {
    await runTransaction(db, async (tx) => {
      const senderSnap = await tx.get(senderRef);
      const targetSnap = await tx.get(targetRef);
      const now = Date.now();

      if (senderSnap.exists()) {
        const sData = senderSnap.data() as Partial<CitizenCloudRecord>;
        const prevBal = typeof sData.bankBalance === 'number' ? sData.bankBalance : 0;
        const prevTxs = Array.isArray(sData.bankTransactions) ? sData.bankTransactions : [];
        const hasEntry = prevTxs.some((t) => t.id === params.sentEntry.id);
        const nextBal = Math.max(0, Math.round((prevBal - roundedAmount) * 100) / 100);
        const nextTxs = hasEntry ? prevTxs : [params.sentEntry, ...prevTxs].slice(0, 200);
        tx.set(
          senderRef,
          stripUndefined({ bankBalance: nextBal, bankTransactions: nextTxs, updatedAt: now }),
          { merge: true },
        );
      }

      if (targetSnap.exists()) {
        const tData = targetSnap.data() as Partial<CitizenCloudRecord>;
        const prevBal = typeof tData.bankBalance === 'number' ? tData.bankBalance : 0;
        const prevTxs = Array.isArray(tData.bankTransactions) ? tData.bankTransactions : [];
        const hasEntry = prevTxs.some((t) => t.id === params.receivedEntry.id);
        const nextBal = Math.round((prevBal + roundedAmount) * 100) / 100;
        const nextTxs = hasEntry ? prevTxs : [params.receivedEntry, ...prevTxs].slice(0, 200);
        tx.set(
          targetRef,
          stripUndefined({ bankBalance: nextBal, bankTransactions: nextTxs, updatedAt: now }),
          { merge: true },
        );
      }
    });
    setSyncStatus('connected');
    return true;
  } catch (err) {
    handleFirestoreError(`citizens/transfer`, err);
    return false;
  }
}

/**
 * Atomically credits or debits a citizen's bank balance from a game (and appends the statement entry)
 * directly inside a Firestore transaction so concurrent transfers or stale local caches never lose it.
 */
export async function applyGameBankDeltaInFirestore(params: {
  citizenId: string;
  delta: number;
  entry?: {
    id: string;
    type: 'sent' | 'received';
    amount: number;
    counterparty: string;
    createdAt: string;
  };
}): Promise<boolean> {
  if (!params.citizenId) return false;
  const user = await ensureFirebaseAuth();
  if (!user) return false;

  const ref = doc(db, 'citizens', params.citizenId);
  const roundedDelta = Math.round(params.delta * 100) / 100;

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const data = snap.exists() ? (snap.data() as Partial<CitizenCloudRecord>) : {};
      const prevBal = typeof data.bankBalance === 'number' ? data.bankBalance : 0;
      const prevTxs = Array.isArray(data.bankTransactions) ? data.bankTransactions : [];
      const nextBal = Math.max(0, Math.round((prevBal + roundedDelta) * 100) / 100);
      const nextTxs =
        params.entry && !prevTxs.some((t) => t.id === params.entry!.id)
          ? [params.entry, ...prevTxs].slice(0, 200)
          : prevTxs;
      tx.set(
        ref,
        stripUndefined({
          bankBalance: nextBal,
          bankTransactions: nextTxs,
          updatedAt: Date.now(),
        }),
        { merge: true },
      );
    });
    setSyncStatus('connected');
    return true;
  } catch (err) {
    handleFirestoreError(`citizens/${params.citizenId} (game-bank)`, err);
    return false;
  }
}

/**
 * Atomically sets a citizen's bank balance (used by ADM Nacional) and appends the statement entry
 * inside a Firestore transaction so it always wins cleanly in the cloud.
 */
export async function setCitizenBankBalanceInFirestore(params: {
  citizenId: string;
  newBalance: number;
  entry?: {
    id: string;
    type: 'sent' | 'received';
    amount: number;
    counterparty: string;
    createdAt: string;
  };
}): Promise<boolean> {
  if (!params.citizenId) return false;
  const user = await ensureFirebaseAuth();
  if (!user) return false;

  const ref = doc(db, 'citizens', params.citizenId);
  const safeBalance = Math.max(0, Math.round(params.newBalance * 100) / 100);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const data = snap.exists() ? (snap.data() as Partial<CitizenCloudRecord>) : {};
      const prevTxs = Array.isArray(data.bankTransactions) ? data.bankTransactions : [];
      const nextTxs =
        params.entry && !prevTxs.some((t) => t.id === params.entry!.id)
          ? [params.entry, ...prevTxs].slice(0, 200)
          : prevTxs;
      tx.set(
        ref,
        stripUndefined({
          bankBalance: safeBalance,
          bankTransactions: nextTxs,
          updatedAt: Date.now(),
        }),
        { merge: true },
      );
    });
    setSyncStatus('connected');
    return true;
  } catch (err) {
    handleFirestoreError(`citizens/${params.citizenId} (adm-bank)`, err);
    return false;
  }
}

function mergeCitizenLists(
  localUsers: CitizenCloudRecord[],
  cloudUsers: CitizenCloudRecord[],
): { merged: CitizenCloudRecord[]; toPushUp: CitizenCloudRecord[] } {
  const byId = new Map<string, CitizenCloudRecord>();
  const toPushUp: CitizenCloudRecord[] = [];

  for (const cu of cloudUsers) {
    if (cu && typeof cu.id === 'string') {
      byId.set(cu.id, cu);
    }
  }

  for (const lu of localUsers) {
    if (!lu || typeof lu.id !== 'string') continue;
    const cloudMatch = byId.get(lu.id);
    if (!cloudMatch) {
      // Do not push a duplicate local-only record if the same citizen already exists in Firestore under another ID
      const luName = normalizeToken(lu.fullName || '');
      const duplicateInCloud = cloudUsers.some((cu) => {
        if (lu.registrationNumber && cu.registrationNumber === lu.registrationNumber) return true;
        const cuName = normalizeToken(cu.fullName || '');
        const cuFirst = cuName.split(/\s+/)[0] ?? '';
        if (lu.id === 'adm-samuel' && cuFirst === 'samuel') return true;
        if (luName && cuName === luName && lu.pin && cu.pin === lu.pin) return true;
        return false;
      });
      if (!duplicateInCloud) {
        byId.set(lu.id, lu);
        toPushUp.push(lu);
      }
    } else {
      // Cloud Firestore snapshot is ALWAYS authoritative (prevents device clock skew
      // from reverting ADM balance edits, transfers, or citizenship revocations).
      byId.set(lu.id, {
        ...lu,
        ...cloudMatch,
        registrationNumber: cloudMatch.registrationNumber,
        citizenshipYear: cloudMatch.citizenshipYear,
        phoneNumber: cloudMatch.phoneNumber,
        photoUrl: cloudMatch.photoUrl || lu.photoUrl,
        nutiumPhotoUrl: cloudMatch.nutiumPhotoUrl || lu.nutiumPhotoUrl,
      });
    }
  }

  const merged = Array.from(byId.values()).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  return { merged, toPushUp };
}

function reconcileActiveSessionWithCitizens(citizens: CitizenCloudRecord[]): boolean {
  const session = safeReadLocalJson<Record<string, unknown> | null>(SESSION_STORAGE_KEY, null);
  if (!session || typeof session.fullName !== 'string') return false;

  const sessionId = typeof session.userId === 'string' ? session.userId : '';
  const sessionNR =
    typeof session.registrationNumber === 'string' ? session.registrationNumber : '';
  const sessionNameNorm = normalizeToken(session.fullName);
  const sessionFirstNorm = sessionNameNorm.split(/\s+/)[0] ?? '';
  const sessionPin = typeof session.pin === 'string' ? session.pin : '';

  // For Master ADM Samuel, ALWAYS converge to the single canonical Samuel document in Firestore
  // so PC and mobile never drift onto separate records (e.g. `adm-samuel` vs `user-...`).
  let matched: CitizenCloudRecord | undefined;
  if (sessionPin === '0731' && sessionFirstNorm === 'samuel') {
    const samuelCandidates = citizens.filter(
      (c) => normalizeToken(c.fullName).split(/\s+/)[0] === 'samuel',
    );
    matched = pickCanonicalCitizen(samuelCandidates);
  }

  if (!matched) {
    const samePersonCandidates = citizens.filter((c) => {
      if (sessionNR && c.registrationNumber === sessionNR) return true;
      const cNorm = normalizeToken(c.fullName);
      if (cNorm === sessionNameNorm && sessionPin && c.pin === sessionPin) return true;
      return false;
    });
    if (samePersonCandidates.length > 1) {
      matched = pickCanonicalCitizen(samePersonCandidates);
    }
  }

  if (!matched) {
    matched =
      citizens.find((c) => c.id === sessionId) ||
      (sessionNR ? citizens.find((c) => c.registrationNumber === sessionNR) : undefined) ||
      pickCanonicalCitizen(
        citizens.filter(
          (c) =>
            normalizeToken(c.fullName) === sessionNameNorm &&
            (!sessionPin || !c.pin || c.pin === sessionPin),
        ),
      );
  }

  if (!matched) return false;

  const nextSession: Record<string, unknown> = {
    ...session,
    userId: matched.id,
    fullName: matched.fullName,
    birthDate: matched.birthDate ?? session.birthDate ?? '',
    firstTraditionYear: matched.firstTraditionYear ?? session.firstTraditionYear ?? '',
    pin: matched.pin ?? session.pin,
    photoUrl: matched.photoUrl ?? session.photoUrl,
    phoneNumber: matched.phoneNumber,
    registrationNumber: matched.registrationNumber,
    citizenshipYear: matched.citizenshipYear,
    politicalPermission:
      matched.politicalPermission !== undefined
        ? matched.politicalPermission
        : session.politicalPermission,
    role: matched.role ?? session.role,
    pmPrivilegeDisabled:
      matched.pmPrivilegeDisabled !== undefined
        ? matched.pmPrivilegeDisabled
        : session.pmPrivilegeDisabled,
    isAdmin: matched.isAdmin !== undefined ? matched.isAdmin : session.isAdmin,
    restrictedApps: matched.restrictedApps ?? session.restrictedApps ?? [],
    bankFrozen: matched.bankFrozen !== undefined ? matched.bankFrozen : session.bankFrozen,
    bankBalance:
      typeof matched.bankBalance === 'number' ? matched.bankBalance : session.bankBalance,
    nutiumSuspended:
      matched.nutiumSuspended !== undefined ? matched.nutiumSuspended : session.nutiumSuspended,
    nutiumChatSuspended:
      matched.nutiumChatSuspended !== undefined
        ? matched.nutiumChatSuspended
        : session.nutiumChatSuspended,
    nutiumPostingSuspended:
      matched.nutiumPostingSuspended !== undefined
        ? matched.nutiumPostingSuspended
        : session.nutiumPostingSuspended,
    createdAt: matched.createdAt ?? session.createdAt,
  };

  safeWriteLocalStorage(SESSION_STORAGE_KEY, JSON.stringify(nextSession));
  if (typeof matched.bankBalance === 'number') {
    safeWriteLocalStorage(BANK_BALANCE_KEY, String(matched.bankBalance));
  }
  return true;
}

/**
 * Starts real-time Cloud Firestore synchronization for all citizens and republic state.
 * Safe to call once on App mount; returns an unsubscribe cleanup function.
 */
export function startTraditioFirestoreSync(onCloudUpdated: () => void): () => void {
  let active = true;
  let startedListeners = false;
  let retryTimer: number | null = null;
  const unsubscribers: Unsubscribe[] = [];

  setSyncStatus('syncing');

  const handleResumeRefresh = () => {
    if (!active) return;
    if (document.visibilityState === 'hidden') return;
    if (!startedListeners) {
      attachListeners();
      return;
    }
    void fetchCitizensFromFirestore().then((res) => {
      if (active && res) onCloudUpdated();
    });
  };

  window.addEventListener('visibilitychange', handleResumeRefresh);
  window.addEventListener('focus', handleResumeRefresh);
  window.addEventListener('online', handleResumeRefresh);

  const attachListeners = () => {
    if (!active || startedListeners) return;

    void ensureFirebaseAuth().then((user) => {
      if (!active) return;
      if (!user) {
        setSyncStatus('error');
        if (retryTimer !== null) window.clearTimeout(retryTimer);
        retryTimer = window.setTimeout(() => {
          retryTimer = null;
          attachListeners();
        }, 3000);
        return;
      }
      if (startedListeners) return;
      startedListeners = true;

      // 1. Real-time citizens registry sync
      const unsubCitizens = onSnapshot(
      collection(db, 'citizens'),
      (snapshot) => {
        if (!active) return;
        setSyncStatus('connected');

        const cloudUsers: CitizenCloudRecord[] = snapshot.docs.map((d) => ({
          ...(d.data() as CitizenCloudRecord),
          id: d.id,
        }));

        const localUsers = safeReadLocalJson<CitizenCloudRecord[]>(USERS_REGISTRY_KEY, []);
        const { merged, toPushUp } = mergeCitizenLists(localUsers, cloudUsers);

        safeWriteLocalStorage(USERS_REGISTRY_KEY, JSON.stringify(merged));
        const reconciled = reconcileActiveSessionWithCitizens(merged);

        // If the currently logged-in citizen is not yet in Cloud Firestore, push them up immediately
        if (!reconciled) {
          const activeSession = safeReadLocalJson<Record<string, unknown> | null>(
            SESSION_STORAGE_KEY,
            null,
          );
          if (activeSession && typeof activeSession.fullName === 'string' && activeSession.fullName.trim()) {
            const createdAt =
              typeof activeSession.createdAt === 'number' ? activeSession.createdAt : Date.now();
            const fallbackId =
              typeof activeSession.userId === 'string' && activeSession.userId.trim()
                ? activeSession.userId.trim()
                : `user-${createdAt}`;
            if (!merged.some((u) => u.id === fallbackId)) {
              const newRecord: CitizenCloudRecord = {
                id: fallbackId,
                fullName: activeSession.fullName.trim(),
                birthDate: typeof activeSession.birthDate === 'string' ? activeSession.birthDate : '',
                firstTraditionYear:
                  typeof activeSession.firstTraditionYear === 'string'
                    ? activeSession.firstTraditionYear
                    : '',
                pin: typeof activeSession.pin === 'string' ? activeSession.pin : undefined,
                photoUrl:
                  typeof activeSession.photoUrl === 'string' ? activeSession.photoUrl : undefined,
                phoneNumber:
                  typeof activeSession.phoneNumber === 'string'
                    ? activeSession.phoneNumber
                    : undefined,
                registrationNumber:
                  typeof activeSession.registrationNumber === 'string'
                    ? activeSession.registrationNumber
                    : undefined,
                citizenshipYear:
                  typeof activeSession.citizenshipYear === 'string'
                    ? activeSession.citizenshipYear
                    : undefined,
                politicalPermission: Boolean(activeSession.politicalPermission),
                role: typeof activeSession.role === 'string' ? activeSession.role : 'Nenhum declarado',
                isAdmin: Boolean(activeSession.isAdmin),
                restrictedApps: Array.isArray(activeSession.restrictedApps)
                  ? (activeSession.restrictedApps as string[])
                  : [],
                bankFrozen: Boolean(activeSession.bankFrozen),
                bankBalance:
                  typeof activeSession.bankBalance === 'number' ? activeSession.bankBalance : 0,
                bankTransactions: [],
                createdAt,
                updatedAt: Date.now(),
              };
              toPushUp.push(newRecord);
              safeWriteLocalStorage(USERS_REGISTRY_KEY, JSON.stringify([newRecord, ...merged]));
            }
          }
        }

        // Push any local-only citizens up to Cloud Firestore
        for (const u of toPushUp) {
          void saveCitizenToFirestore(u);
        }

        window.dispatchEvent(new Event(TRADITIO_CLOUD_SYNC_EVENT));
        onCloudUpdated();
      },
      (err) => {
        handleFirestoreError('citizens', err);
      },
    );
    unsubscribers.push(unsubCitizens);

    // 2. Real-time shared republic app_state sync
    const unsubAppState = onSnapshot(
      collection(db, 'app_state'),
      (snapshot) => {
        if (!active) return;
        setSyncStatus('connected');

        const cloudDocs = new Map<string, Record<string, unknown>>();
        snapshot.docs.forEach((d) => {
          cloudDocs.set(d.id, d.data() as Record<string, unknown>);
        });

        // doc_requests
        const docReqs = cloudDocs.get('doc_requests');
        if (docReqs && Array.isArray(docReqs.items)) {
          safeWriteLocalStorage(DOC_REQUESTS_STORAGE_KEY, JSON.stringify(docReqs.items));
        } else {
          const localReqs = safeReadLocalJson<unknown[]>(DOC_REQUESTS_STORAGE_KEY, []);
          if (localReqs.length > 0) {
            void saveAppStateDoc('doc_requests', { items: localReqs });
          }
        }

        // activity_log
        const actLog = cloudDocs.get('activity_log');
        if (actLog && Array.isArray(actLog.items)) {
          safeWriteLocalStorage(ACTIVITY_LOG_KEY, JSON.stringify(actLog.items));
        } else {
          const localLog = safeReadLocalJson<unknown[]>(ACTIVITY_LOG_KEY, []);
          if (localLog.length > 0) {
            void saveAppStateDoc('activity_log', { items: localLog });
          }
        }

        // used_nrs
        const usedNrs = cloudDocs.get('used_nrs');
        if (usedNrs && Array.isArray(usedNrs.items)) {
          safeWriteLocalStorage(USED_NR_STORAGE_KEY, JSON.stringify(usedNrs.items));
        } else {
          const localNrs = safeReadLocalJson<string[]>(USED_NR_STORAGE_KEY, []);
          if (localNrs.length > 0) {
            void saveAppStateDoc('used_nrs', { items: localNrs });
          }
        }

        // parties + electionsActive
        const partiesDoc = cloudDocs.get('parties');
        if (partiesDoc) {
          if (Array.isArray(partiesDoc.items)) {
            safeWriteLocalStorage(PARTIES_STORAGE_KEY, JSON.stringify(partiesDoc.items));
          }
          if (typeof partiesDoc.electionsActive === 'boolean') {
            safeWriteLocalStorage(
              ELECTIONS_ACTIVE_KEY,
              partiesDoc.electionsActive ? 'true' : 'false',
            );
          }
        } else {
          const localParties = safeReadLocalJson<unknown[]>(PARTIES_STORAGE_KEY, []);
          const localActive = window.localStorage.getItem(ELECTIONS_ACTIVE_KEY) === 'true';
          if (localParties.length > 0 || localActive) {
            void saveAppStateDoc('parties', {
              items: localParties,
              electionsActive: localActive,
            });
          }
        }

        // elections
        const electionsDoc = cloudDocs.get('elections');
        if (electionsDoc) {
          if (typeof electionsDoc.closed === 'boolean') {
            safeWriteLocalStorage(
              ELECTIONS_CLOSED_KEY,
              electionsDoc.closed ? 'true' : 'false',
            );
          }
          if (Array.isArray(electionsDoc.surveys)) {
            safeWriteLocalStorage(SURVEY_STORAGE_KEY, JSON.stringify(electionsDoc.surveys));
          }
          if (Array.isArray(electionsDoc.parliamentVotes)) {
            safeWriteLocalStorage(
              PARLIAMENT_VOTES_STORAGE_KEY,
              JSON.stringify(electionsDoc.parliamentVotes),
            );
          }
          if (Array.isArray(electionsDoc.presidentVotes)) {
            safeWriteLocalStorage(
              PRESIDENT_VOTES_STORAGE_KEY,
              JSON.stringify(electionsDoc.presidentVotes),
            );
          }
        }

        // parliament
        const parliamentDoc = cloudDocs.get('parliament');
        if (parliamentDoc) {
          if (Array.isArray(parliamentDoc.bills)) {
            safeWriteLocalStorage(BILLS_STORAGE_KEY, JSON.stringify(parliamentDoc.bills));
          }
          if (parliamentDoc.avatars && typeof parliamentDoc.avatars === 'object') {
            safeWriteLocalStorage(AVATARS_STORAGE_KEY, JSON.stringify(parliamentDoc.avatars));
          }
          if (parliamentDoc.priorities && typeof parliamentDoc.priorities === 'object') {
            safeWriteLocalStorage(
              PRIORITIES_STORAGE_KEY,
              JSON.stringify(parliamentDoc.priorities),
            );
          }
        }

        // memorial (cloud is authoritative; writes use mutateAppStateDoc)
        const memorialDoc = cloudDocs.get('memorial');
        if (memorialDoc) {
          if (typeof memorialDoc.closed === 'boolean') {
            safeWriteLocalStorage(MEMORIAL_CLOSED_KEY, memorialDoc.closed ? 'true' : 'false');
          }
          if (Array.isArray(memorialDoc.excludedIds)) {
            const cloudExcluded = memorialDoc.excludedIds.filter(
              (id): id is string => typeof id === 'string',
            );
            safeWriteLocalStorage(MEMORIAL_EXCLUDED_KEY, JSON.stringify(cloudExcluded));
          }
          window.dispatchEvent(new Event('traditio-memorial-updated'));
        }

        // nutium_deleted_posts (global tombstones so permanently deleted posts never reappear)
        const deletedPostsDoc = cloudDocs.get('nutium_deleted_posts');
        if (deletedPostsDoc && Array.isArray(deletedPostsDoc.ids)) {
          const cloudDeleted = deletedPostsDoc.ids.filter(
            (id): id is string => typeof id === 'string',
          );
          const localDeleted = safeReadLocalJson<string[]>(DELETED_POSTS_STORAGE_KEY, []);
          const mergedDeleted = Array.from(new Set([...cloudDeleted, ...localDeleted])).slice(-300);
          safeWriteLocalStorage(DELETED_POSTS_STORAGE_KEY, JSON.stringify(mergedDeleted));
          const deletedSet = new Set(mergedDeleted);
          const cachedPosts = safeReadLocalJson<Array<{ id?: string }>>(
            NUTIUM_POSTS_STORAGE_KEY,
            [],
          );
          const cleanedPosts = cachedPosts.filter((p) => p?.id && !deletedSet.has(p.id));
          if (cleanedPosts.length !== cachedPosts.length) {
            safeWriteLocalStorage(NUTIUM_POSTS_STORAGE_KEY, JSON.stringify(cleanedPosts));
            window.dispatchEvent(new Event('traditio-nutium-updated'));
            window.dispatchEvent(new Event('traditio-memorial-updated'));
          }
        }

        // nutium_deleted_stories (global tombstones so permanently deleted stories never reappear)
        const deletedStoriesDoc = cloudDocs.get('nutium_deleted_stories');
        if (deletedStoriesDoc && Array.isArray(deletedStoriesDoc.ids)) {
          const cloudDeleted = deletedStoriesDoc.ids.filter(
            (id): id is string => typeof id === 'string',
          );
          const localDeleted = safeReadLocalJson<string[]>(DELETED_STORIES_STORAGE_KEY, []);
          const mergedDeleted = Array.from(new Set([...cloudDeleted, ...localDeleted])).slice(-300);
          safeWriteLocalStorage(DELETED_STORIES_STORAGE_KEY, JSON.stringify(mergedDeleted));
          const deletedSet = new Set(mergedDeleted);
          const cachedStories = safeReadLocalJson<Array<{ id?: string }>>(
            NUTIUM_STORIES_STORAGE_KEY,
            [],
          );
          const cleanedStories = cachedStories.filter((s) => s?.id && !deletedSet.has(s.id));
          if (cleanedStories.length !== cachedStories.length) {
            safeWriteLocalStorage(NUTIUM_STORIES_STORAGE_KEY, JSON.stringify(cleanedStories));
            window.dispatchEvent(new Event('traditio-nutium-updated'));
            window.dispatchEvent(new Event('traditio-memorial-updated'));
          }
        }

        // quiz_reported_questions (cloud is authoritative; writes use mutateAppStateDoc)
        const quizReportedDoc = cloudDocs.get('quiz_reported_questions');
        if (quizReportedDoc && Array.isArray(quizReportedDoc.ids)) {
          const cloudIds = quizReportedDoc.ids.filter((id): id is string => typeof id === 'string');
          const cloudReports = Array.isArray(quizReportedDoc.reports)
            ? (quizReportedDoc.reports as Array<Record<string, unknown>>)
            : [];
          safeWriteLocalStorage(
            QUIZ_REPORTED_QUESTIONS_KEY,
            JSON.stringify({ ids: cloudIds, reports: cloudReports }),
          );
        }

        window.dispatchEvent(new Event(TRADITIO_CLOUD_SYNC_EVENT));
        onCloudUpdated();
      },
      (err) => {
        handleFirestoreError('app_state', err);
      },
    );
    unsubscribers.push(unsubAppState);
    });
  };

  attachListeners();

  return () => {
    active = false;
    if (retryTimer !== null) window.clearTimeout(retryTimer);
    window.removeEventListener('visibilitychange', handleResumeRefresh);
    window.removeEventListener('focus', handleResumeRefresh);
    window.removeEventListener('online', handleResumeRefresh);
    unsubscribers.forEach((unsub) => unsub());
  };
}
