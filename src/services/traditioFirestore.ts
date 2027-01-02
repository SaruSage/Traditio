import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, ensureFirebaseAuth, getLastFirebaseAuthError } from '../lib/firebase';
import {
  isNonRetryableFirestoreError,
  logFirestoreRead,
  logFirestoreWrite,
  stableSerialize,
} from './firestoreGuard';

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
const DELETED_CITIZENS_STORAGE_KEY = 'traditio_deleted_citizens_v1';
const NUTIUM_POSTS_STORAGE_KEY = 'traditio_nutium_posts_v1';
const NUTIUM_STORIES_STORAGE_KEY = 'traditio_nutium_stories_v1';
export const QUIZ_REPORTED_QUESTIONS_KEY = 'traditio_quiz_reported_questions_v1';

const MAX_PHOTO_DATA_URL_LEN = 250_000;
const CITIZENS_QUERY_LIMIT = 100;
const CITIZENS_FETCH_TTL_MS = 30_000;
const RESUME_REFRESH_COOLDOWN_MS = 60_000;

let lastCitizensFetchAt = 0;
let inFlightCitizensFetch: Promise<CitizenCloudRecord[] | null> | null = null;
const lastWrittenCitizenSig = new Map<string, string>();
const lastWrittenAppStateSig = new Map<string, string>();
const bootstrappedCitizenIds = new Set<string>();

let currentSyncStatus: CloudSyncStatus = 'idle';
let lastSyncError: string | null = null;
const statusListeners = new Set<(status: CloudSyncStatus) => void>();

export function getCloudSyncStatus(): CloudSyncStatus {
  return currentSyncStatus;
}

export function getLastCloudSyncError(): string | null {
  return lastSyncError || getLastFirebaseAuthError();
}

export function subscribeCloudSyncStatus(listener: (status: CloudSyncStatus) => void): () => void {
  statusListeners.add(listener);
  listener(currentSyncStatus);
  return () => {
    statusListeners.delete(listener);
  };
}

function setSyncStatus(next: CloudSyncStatus): void {
  if (next === 'connected') {
    lastSyncError = null;
  }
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
  const msg =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: unknown }).message)
      : String(err);
  lastSyncError = code ? `${code} (${context})` : `${msg} (${context})`;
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

export function getDeletedCitizenIds(): Set<string> {
  const list = safeReadLocalJson<unknown[]>(DELETED_CITIZENS_STORAGE_KEY, []);
  return new Set(list.filter((id): id is string => typeof id === 'string' && id.trim().length > 0));
}

function recordDeletedCitizenId(citizenId: string): void {
  const clean = citizenId.trim();
  if (!clean) return;
  const set = getDeletedCitizenIds();
  set.add(clean);
  safeWriteLocalStorage(DELETED_CITIZENS_STORAGE_KEY, JSON.stringify(Array.from(set).slice(-300)));
}

function purgeDeletedCitizensLocally(deletedSet: Set<string>): boolean {
  if (deletedSet.size === 0) return false;
  let sessionPurged = false;
  const localUsers = safeReadLocalJson<CitizenCloudRecord[]>(USERS_REGISTRY_KEY, []);
  const filteredUsers = localUsers.filter((u) => u && !deletedSet.has(u.id));
  if (filteredUsers.length !== localUsers.length) {
    safeWriteLocalStorage(USERS_REGISTRY_KEY, JSON.stringify(filteredUsers));
  }

  const activeSession = safeReadLocalJson<Record<string, unknown> | null>(
    SESSION_STORAGE_KEY,
    null,
  );
  const activeId =
    activeSession && typeof activeSession.userId === 'string'
      ? activeSession.userId
      : activeSession && typeof activeSession.createdAt === 'number'
        ? `user-${activeSession.createdAt}`
        : '';
  if (activeId && deletedSet.has(activeId)) {
    try {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
      window.localStorage.removeItem(BANK_BALANCE_KEY);
    } catch {
      // Ignore
    }
    sessionPurged = true;
  }
  return sessionPurged;
}

/**
 * Permanently deletes a citizen from Cloud Firestore (`citizens/{id}`) and writes a global
 * tombstone (`app_state/deleted_citizens`) so any device where the user is still logged in
 * immediately clears their session and forces full re-registration.
 */
export async function deleteCitizenFromFirestore(
  citizenId: string,
): Promise<{ ok: boolean; error?: string }> {
  const cleanId = citizenId.trim();
  if (!cleanId) return { ok: false, error: 'ID de cidadão inválido' };

  recordDeletedCitizenId(cleanId);
  purgeDeletedCitizensLocally(new Set([cleanId]));
  lastWrittenCitizenSig.delete(cleanId);
  bootstrappedCitizenIds.delete(cleanId);

  const user = await ensureFirebaseAuth();
  if (!user) {
    return {
      ok: false,
      error: getLastFirebaseAuthError() || 'Falha na autenticação anônima do Firebase',
    };
  }

  try {
    logFirestoreWrite(`citizens/${cleanId} (delete)`);
    await deleteDoc(doc(db, 'citizens', cleanId));
    await mutateAppStateDoc('deleted_citizens', (current) => {
      const existing = Array.isArray(current.ids)
        ? (current.ids as string[]).filter((x): x is string => typeof x === 'string')
        : [];
      return { ids: Array.from(new Set([...existing, cleanId])).slice(-300) };
    });
    setSyncStatus('connected');
    return { ok: true };
  } catch (err) {
    handleFirestoreError(`citizens/${cleanId} (delete)`, err);
    return { ok: false, error: getLastCloudSyncError() || 'Erro ao deletar usuário no Firestore' };
  }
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
  if (getDeletedCitizenIds().has(citizen.id)) return false;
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
    const { updatedAt: _omitUpdatedAt, ...comparable } = sanitized;
    const sig = stableSerialize(comparable);
    if (sig && lastWrittenCitizenSig.get(citizen.id) === sig) {
      return true;
    }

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
    logFirestoreWrite(`citizens/${citizen.id} (save)`);
    await setDoc(doc(db, 'citizens', citizen.id), payload, { merge: true });
    if (sig) lastWrittenCitizenSig.set(citizen.id, sig);
    setSyncStatus('connected');
    return true;
  } catch (err) {
    handleFirestoreError(`citizens/${citizen.id}`, err);
    if (!isNonRetryableFirestoreError(err) && attempt < 1) {
      window.setTimeout(() => {
        void saveCitizenToFirestore(citizen, attempt + 1);
      }, 2000);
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
  if (getDeletedCitizenIds().has(citizenId)) return false;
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

    // Abort if no real fields are being patched
    if (
      Object.keys(rest).length === 0 &&
      !clearRegistrationNumber &&
      !clearCitizenshipYear &&
      !clearPhoneNumber
    ) {
      return true;
    }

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

    logFirestoreWrite(`citizens/${citizenId} (patch)`);
    await setDoc(doc(db, 'citizens', citizenId), sanitized, { merge: true });
    lastWrittenCitizenSig.delete(citizenId);
    setSyncStatus('connected');
    return true;
  } catch (err) {
    handleFirestoreError(`citizens/${citizenId} (patch)`, err);
    if (!isNonRetryableFirestoreError(err) && attempt < 1) {
      window.setTimeout(() => {
        void patchCitizenInFirestore(citizenId, patch, attempt + 1);
      }, 2000);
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
export async function fetchCitizensFromFirestore(
  force = false,
): Promise<CitizenCloudRecord[] | null> {
  if (inFlightCitizensFetch) {
    return inFlightCitizensFetch;
  }
  const now = Date.now();
  if (!force && now - lastCitizensFetchAt < CITIZENS_FETCH_TTL_MS) {
    const cached = safeReadLocalJson<CitizenCloudRecord[]>(USERS_REGISTRY_KEY, []);
    if (cached.length > 0) return cached;
  }

  inFlightCitizensFetch = (async () => {
    const user = await ensureFirebaseAuth();
    if (!user) return null;
    try {
      const snap = await getDocs(query(collection(db, 'citizens'), limit(CITIZENS_QUERY_LIMIT)));
      logFirestoreRead('citizens (fetch)', snap.size);
      lastCitizensFetchAt = Date.now();
      const deletedSet = getDeletedCitizenIds();
      const cloudUsers: CitizenCloudRecord[] = snap.docs
        .map((d) => ({
          ...(d.data() as CitizenCloudRecord),
          id: d.id,
        }))
        .filter((u) => !deletedSet.has(u.id))
        .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
      purgeDeletedCitizensLocally(deletedSet);
      safeWriteLocalStorage(USERS_REGISTRY_KEY, JSON.stringify(cloudUsers));
      reconcileActiveSessionWithCitizens(cloudUsers);
      window.dispatchEvent(new Event(TRADITIO_CLOUD_SYNC_EVENT));
      setSyncStatus('connected');
      return cloudUsers;
    } catch (err) {
      handleFirestoreError('citizens (fetch)', err);
      return null;
    }
  })().finally(() => {
    inFlightCitizensFetch = null;
  });

  return inFlightCitizensFetch;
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

  const sig = stableSerialize(payload);
  if (sig && lastWrittenAppStateSig.get(docId) === sig) {
    return true;
  }

  try {
    const clean = stripUndefined({
      ...payload,
      updatedAt: Date.now(),
    });
    logFirestoreWrite(`app_state/${docId}`);
    await setDoc(doc(db, 'app_state', docId), clean, { merge: true });
    if (sig) lastWrittenAppStateSig.set(docId, sig);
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
    logFirestoreRead(`app_state/${docId} (tx)`);
    logFirestoreWrite(`app_state/${docId} (tx)`);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const current = snap.exists() ? (snap.data() as Record<string, unknown>) : {};
      const next = stripUndefined({
        ...mutator(current),
        updatedAt: Date.now(),
      });
      tx.set(ref, next, { merge: true });
    });
    lastWrittenAppStateSig.delete(docId);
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
    logFirestoreRead('citizens/transfer (tx)', 2);
    logFirestoreWrite('citizens/transfer (tx)');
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
export interface GameBankDeltaReceipt {
  bankBalance: number;
  applied: boolean;
}

export async function applyGameBankDeltaWithReceiptInFirestore(params: {
  citizenId: string;
  delta: number;
  entry?: {
    id: string;
    type: 'sent' | 'received';
    amount: number;
    counterparty: string;
    createdAt: string;
  };
}): Promise<GameBankDeltaReceipt | null> {
  if (!params.citizenId) return null;
  const user = await ensureFirebaseAuth();
  if (!user) return null;

  const ref = doc(db, 'citizens', params.citizenId);
  const roundedDelta = Math.round(params.delta * 100) / 100;

  try {
    logFirestoreRead(`citizens/${params.citizenId} (game-bank tx)`);
    const receipt = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const data = snap.exists() ? (snap.data() as Partial<CitizenCloudRecord>) : {};
      const prevBal = typeof data.bankBalance === 'number' ? data.bankBalance : 0;
      const prevTxs = Array.isArray(data.bankTransactions) ? data.bankTransactions : [];
      const alreadyApplied = Boolean(
        params.entry && prevTxs.some((entry) => entry.id === params.entry!.id),
      );
      const nextBal = alreadyApplied
        ? prevBal
        : Math.max(0, Math.round((prevBal + roundedDelta) * 100) / 100);
      const nextTxs = !alreadyApplied && params.entry
        ? [params.entry, ...prevTxs].slice(0, 200)
        : prevTxs;

      if (!alreadyApplied) {
        tx.set(
          ref,
          stripUndefined({
            bankBalance: nextBal,
            bankTransactions: nextTxs,
            updatedAt: Date.now(),
          }),
          { merge: true },
        );
      }

      return { bankBalance: nextBal, applied: !alreadyApplied };
    });
    if (receipt.applied) {
      logFirestoreWrite(`citizens/${params.citizenId} (game-bank tx)`);
    }
    setSyncStatus('connected');
    return receipt;
  } catch (err) {
    handleFirestoreError(`citizens/${params.citizenId} (game-bank)`, err);
    return null;
  }
}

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
  return (await applyGameBankDeltaWithReceiptInFirestore(params)) !== null;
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
  fallbackTransactions?: Array<{
    id: string;
    type: 'sent' | 'received';
    amount: number;
    counterparty: string;
    createdAt: string;
  }>;
}): Promise<{ ok: boolean; error?: string }> {
  if (!params.citizenId) return { ok: false, error: 'ID do cidadão inválido' };
  const user = await ensureFirebaseAuth();
  if (!user) {
    return {
      ok: false,
      error: getLastFirebaseAuthError() || 'Falha na autenticação anônima do Firebase',
    };
  }

  const ref = doc(db, 'citizens', params.citizenId);
  const safeBalance = Math.max(0, Math.round(params.newBalance * 100) / 100);

  try {
    logFirestoreRead(`citizens/${params.citizenId} (adm-bank tx)`);
    logFirestoreWrite(`citizens/${params.citizenId} (adm-bank tx)`);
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
    return { ok: true };
  } catch (txErr) {
    // Fallback to direct merge setDoc if transaction fails due to contention or mobile latency
    try {
      const directPayload: Record<string, unknown> = {
        bankBalance: safeBalance,
        updatedAt: Date.now(),
      };
      if (Array.isArray(params.fallbackTransactions)) {
        directPayload.bankTransactions = params.fallbackTransactions.slice(0, 200);
      }
      await setDoc(ref, stripUndefined(directPayload), { merge: true });
      setSyncStatus('connected');
      return { ok: true };
    } catch (err) {
      handleFirestoreError(`citizens/${params.citizenId} (adm-bank)`, err || txErr);
      return { ok: false, error: getLastCloudSyncError() || 'Erro ao gravar saldo no Firestore' };
    }
  }
}

function mergeCitizenLists(
  localUsers: CitizenCloudRecord[],
  cloudUsers: CitizenCloudRecord[],
): { merged: CitizenCloudRecord[]; toPushUp: CitizenCloudRecord[] } {
  const deletedSet = getDeletedCitizenIds();
  const byId = new Map<string, CitizenCloudRecord>();
  const toPushUp: CitizenCloudRecord[] = [];

  for (const cu of cloudUsers) {
    if (cu && typeof cu.id === 'string' && !deletedSet.has(cu.id)) {
      byId.set(cu.id, cu);
    }
  }

  for (const lu of localUsers) {
    if (!lu || typeof lu.id !== 'string' || deletedSet.has(lu.id)) continue;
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

function applyAppStateDocument(docId: string, data: Record<string, unknown>): void {
  switch (docId) {
    case 'doc_requests':
      if (Array.isArray(data.items)) {
        safeWriteLocalStorage(DOC_REQUESTS_STORAGE_KEY, JSON.stringify(data.items));
      }
      break;
    case 'activity_log':
      if (Array.isArray(data.items)) {
        safeWriteLocalStorage(ACTIVITY_LOG_KEY, JSON.stringify(data.items));
      }
      break;
    case 'used_nrs':
      if (Array.isArray(data.items)) {
        safeWriteLocalStorage(USED_NR_STORAGE_KEY, JSON.stringify(data.items));
      }
      break;
    case 'parties':
      if (Array.isArray(data.items)) {
        safeWriteLocalStorage(PARTIES_STORAGE_KEY, JSON.stringify(data.items));
      }
      if (typeof data.electionsActive === 'boolean') {
        safeWriteLocalStorage(ELECTIONS_ACTIVE_KEY, data.electionsActive ? 'true' : 'false');
      }
      break;
    case 'elections':
      if (typeof data.closed === 'boolean') {
        safeWriteLocalStorage(ELECTIONS_CLOSED_KEY, data.closed ? 'true' : 'false');
      }
      if (Array.isArray(data.surveys)) {
        safeWriteLocalStorage(SURVEY_STORAGE_KEY, JSON.stringify(data.surveys));
      }
      if (Array.isArray(data.parliamentVotes)) {
        safeWriteLocalStorage(
          PARLIAMENT_VOTES_STORAGE_KEY,
          JSON.stringify(data.parliamentVotes),
        );
      }
      if (Array.isArray(data.presidentVotes)) {
        safeWriteLocalStorage(
          PRESIDENT_VOTES_STORAGE_KEY,
          JSON.stringify(data.presidentVotes),
        );
      }
      break;
    case 'parliament':
      if (Array.isArray(data.bills)) {
        safeWriteLocalStorage(BILLS_STORAGE_KEY, JSON.stringify(data.bills));
      }
      if (data.avatars && typeof data.avatars === 'object') {
        safeWriteLocalStorage(AVATARS_STORAGE_KEY, JSON.stringify(data.avatars));
      }
      if (data.priorities && typeof data.priorities === 'object') {
        safeWriteLocalStorage(PRIORITIES_STORAGE_KEY, JSON.stringify(data.priorities));
      }
      break;
    case 'memorial':
      if (typeof data.closed === 'boolean') {
        safeWriteLocalStorage(MEMORIAL_CLOSED_KEY, data.closed ? 'true' : 'false');
      }
      if (Array.isArray(data.excludedIds)) {
        const cloudExcluded = data.excludedIds.filter(
          (id): id is string => typeof id === 'string',
        );
        safeWriteLocalStorage(MEMORIAL_EXCLUDED_KEY, JSON.stringify(cloudExcluded));
      }
      window.dispatchEvent(new Event('traditio-memorial-updated'));
      break;
    case 'nutium_deleted_posts':
      if (Array.isArray(data.ids)) {
        const cloudDeleted = data.ids.filter((id): id is string => typeof id === 'string');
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
      break;
    case 'nutium_deleted_stories':
      if (Array.isArray(data.ids)) {
        const cloudDeleted = data.ids.filter((id): id is string => typeof id === 'string');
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
      break;
    case 'deleted_citizens':
      if (Array.isArray(data.ids)) {
        const cloudDeleted = data.ids.filter((id): id is string => typeof id === 'string');
        const localDeleted = Array.from(getDeletedCitizenIds());
        const mergedDeleted = Array.from(new Set([...cloudDeleted, ...localDeleted])).slice(-300);
        safeWriteLocalStorage(DELETED_CITIZENS_STORAGE_KEY, JSON.stringify(mergedDeleted));
        purgeDeletedCitizensLocally(new Set(mergedDeleted));
      }
      break;
    case 'quiz_reported_questions':
      if (Array.isArray(data.ids)) {
        const cloudIds = data.ids.filter((id): id is string => typeof id === 'string');
        const cloudReports = Array.isArray(data.reports)
          ? (data.reports as Array<Record<string, unknown>>)
          : [];
        safeWriteLocalStorage(
          QUIZ_REPORTED_QUESTIONS_KEY,
          JSON.stringify({ ids: cloudIds, reports: cloudReports }),
        );
      }
      break;
    default:
      break;
  }
}

/**
 * Starts controlled Cloud Firestore synchronization for citizens and republic state.
 * - NEVER writes back inside `onSnapshot` callbacks (prevents read/write loops).
 * - Uses targeted document listeners ONLY for live republic state (`doc_requests`, `parties`,
 *   `elections`, `parliament`) and one-time `getDoc` reads for static/low-frequency docs,
 *   avoiding full-collection `app_state` scans that previously re-read every DM thread.
 */
export function startTraditioFirestoreSync(onCloudUpdated: () => void): () => void {
  let active = true;
  let startedListeners = false;
  let retryTimer: number | null = null;
  let lastResumeRefreshAt = Date.now();
  const unsubscribers: Unsubscribe[] = [];

  setSyncStatus('syncing');

  const handleResumeRefresh = () => {
    if (!active) return;
    if (document.visibilityState === 'hidden') return;
    if (!startedListeners) {
      attachListeners();
      return;
    }
    const now = Date.now();
    if (now - lastResumeRefreshAt < RESUME_REFRESH_COOLDOWN_MS) return;
    lastResumeRefreshAt = now;
    void fetchCitizensFromFirestore(false).then((res) => {
      if (active && res) onCloudUpdated();
    });
  };

  window.addEventListener('visibilitychange', handleResumeRefresh);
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
        }, 5000);
        return;
      }
      if (startedListeners) return;
      startedListeners = true;

      // 1. Real-time citizens registry sync (bounded by limit, read-only except one-shot bootstrap)
      const citizensQuery = query(collection(db, 'citizens'), limit(CITIZENS_QUERY_LIMIT));
      const unsubCitizens = onSnapshot(
        citizensQuery,
        (snapshot) => {
          if (!active) return;
          if (snapshot.metadata.fromCache && snapshot.empty) return;
          logFirestoreRead('citizens (snapshot)', snapshot.docChanges().length || snapshot.size);
          lastCitizensFetchAt = Date.now();
          setSyncStatus('connected');

          const deletedSet = getDeletedCitizenIds();
          purgeDeletedCitizensLocally(deletedSet);

          const cloudUsers: CitizenCloudRecord[] = snapshot.docs
            .map((d) => ({
              ...(d.data() as CitizenCloudRecord),
              id: d.id,
            }))
            .filter((u) => !deletedSet.has(u.id));

          const localUsers = safeReadLocalJson<CitizenCloudRecord[]>(USERS_REGISTRY_KEY, []);
          const { merged, toPushUp } = mergeCitizenLists(localUsers, cloudUsers);

          safeWriteLocalStorage(USERS_REGISTRY_KEY, JSON.stringify(merged));
          const reconciled = reconcileActiveSessionWithCitizens(merged);

          // One-shot bootstrap ONLY if the active logged-in citizen has never been pushed in this session
          if (!reconciled) {
            const activeSession = safeReadLocalJson<Record<string, unknown> | null>(
              SESSION_STORAGE_KEY,
              null,
            );
            if (
              activeSession &&
              typeof activeSession.fullName === 'string' &&
              activeSession.fullName.trim()
            ) {
              const createdAt =
                typeof activeSession.createdAt === 'number'
                  ? activeSession.createdAt
                  : Date.now();
              const fallbackId =
                typeof activeSession.userId === 'string' && activeSession.userId.trim()
                  ? activeSession.userId.trim()
                  : `user-${createdAt}`;
              if (
                !merged.some((u) => u.id === fallbackId) &&
                !bootstrappedCitizenIds.has(fallbackId)
              ) {
                bootstrappedCitizenIds.add(fallbackId);
                const newRecord: CitizenCloudRecord = {
                  id: fallbackId,
                  fullName: activeSession.fullName.trim(),
                  birthDate:
                    typeof activeSession.birthDate === 'string' ? activeSession.birthDate : '',
                  firstTraditionYear:
                    typeof activeSession.firstTraditionYear === 'string'
                      ? activeSession.firstTraditionYear
                      : '',
                  pin: typeof activeSession.pin === 'string' ? activeSession.pin : undefined,
                  photoUrl:
                    typeof activeSession.photoUrl === 'string'
                      ? activeSession.photoUrl
                      : undefined,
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
                  role:
                    typeof activeSession.role === 'string'
                      ? activeSession.role
                      : 'Nenhum declarado',
                  isAdmin: Boolean(activeSession.isAdmin),
                  restrictedApps: Array.isArray(activeSession.restrictedApps)
                    ? (activeSession.restrictedApps as string[])
                    : [],
                  bankFrozen: Boolean(activeSession.bankFrozen),
                  bankBalance:
                    typeof activeSession.bankBalance === 'number'
                      ? activeSession.bankBalance
                      : 0,
                  bankTransactions: [],
                  createdAt,
                  updatedAt: Date.now(),
                };
                toPushUp.push(newRecord);
                safeWriteLocalStorage(USERS_REGISTRY_KEY, JSON.stringify([newRecord, ...merged]));
              }
            }
          }

          // Push local-only citizens AT MOST ONCE per session (never loop on error or re-snapshot)
          for (const u of toPushUp) {
            if (!bootstrappedCitizenIds.has(u.id)) {
              bootstrappedCitizenIds.add(u.id);
              void saveCitizenToFirestore(u);
            }
          }

          window.dispatchEvent(new Event(TRADITIO_CLOUD_SYNC_EVENT));
          onCloudUpdated();
        },
        (err) => {
          handleFirestoreError('citizens', err);
        },
      );
      unsubscribers.push(unsubCitizens);

      // 2. Targeted real-time listeners ONLY for live republic documents (never scan full app_state)
      const LIVE_APP_STATE_DOCS = [
        'doc_requests',
        'parties',
        'elections',
        'parliament',
        'deleted_citizens',
      ] as const;
      for (const docId of LIVE_APP_STATE_DOCS) {
        const unsubDoc = onSnapshot(
          doc(db, 'app_state', docId),
          (snap) => {
            if (!active) return;
            logFirestoreRead(`app_state/${docId} (snapshot)`);
            setSyncStatus('connected');
            if (snap.exists()) {
              applyAppStateDocument(docId, snap.data() as Record<string, unknown>);
              window.dispatchEvent(new Event(TRADITIO_CLOUD_SYNC_EVENT));
              onCloudUpdated();
            }
          },
          (err) => {
            handleFirestoreError(`app_state/${docId}`, err);
          },
        );
        unsubscribers.push(unsubDoc);
      }

      // 3. One-time initial read (`getDoc`) for static / low-frequency republic documents
      const STATIC_APP_STATE_DOCS = [
        'used_nrs',
        'activity_log',
        'memorial',
        'nutium_deleted_posts',
        'nutium_deleted_stories',
        'quiz_reported_questions',
      ] as const;

      void Promise.allSettled(
        STATIC_APP_STATE_DOCS.map(async (docId) => {
          const snap = await getDoc(doc(db, 'app_state', docId));
          logFirestoreRead(`app_state/${docId} (getDoc)`);
          if (!active || !snap.exists()) return;
          applyAppStateDocument(docId, snap.data() as Record<string, unknown>);
        }),
      ).then(() => {
        if (!active) return;
        window.dispatchEvent(new Event(TRADITIO_CLOUD_SYNC_EVENT));
        onCloudUpdated();
      });
    });
  };

  attachListeners();

  return () => {
    active = false;
    if (retryTimer !== null) window.clearTimeout(retryTimer);
    window.removeEventListener('visibilitychange', handleResumeRefresh);
    window.removeEventListener('online', handleResumeRefresh);
    unsubscribers.forEach((unsub) => unsub());
  };
}
