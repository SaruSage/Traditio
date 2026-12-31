import type { AppId } from '../components/TraditioApps';
import { mutateAppStateDoc } from '../services/traditioFirestore';

export const AUTH_DURATION_MS = 48 * 60 * 60 * 1000; // 48 hours

export interface TraditioSession {
  userId?: string;
  fullName: string;
  birthDate: string; // YYYY-MM-DD
  firstTraditionYear: string;
  pin?: string; // 4-digit PIN
  photoUrl?: string; // compressed data URL of user's profile photo
  phoneNumber?: string; // generated via Documentation screen (31 XXX-XXX)
  registrationNumber?: string; // immutable unique 7-digit NR (xxx-xxx-x)
  citizenshipYear?: string; // immutable year when citizenship (NR) was granted
  politicalPermission?: boolean; // true once user agrees to terms in Documentation
  role?: string; // Cargo / Ocupação atribuído pelo ADM Nacional
  pmPrivilegeDisabled?: boolean; // Permite ao ADM desativar/reativar cargo de Primeiro Ministro
  isAdmin?: boolean; // Privilégio de ADM Nacional
  restrictedApps?: AppId[]; // Aplicativos restringidos pelo ADM Nacional
  bankFrozen?: boolean; // Conta bancária congelada pelo ADM
  bankBalance?: number; // Saldo bancário (S$)
  nutiumSuspended?: boolean; // Conta Nutium suspensa pelo governo
  nutiumChatSuspended?: boolean; // Chat do Nutium suspenso pelo governo
  nutiumPostingSuspended?: boolean; // Publicados/Destaques suspensos pelo governo
  authExpiresAt?: number; // timestamp (ms) until which device stays unlocked
  quickApps?: AppId[];
  createdAt: number;
}

const SESSION_STORAGE_KEY = 'traditio_active_session_v1';
const USED_NR_STORAGE_KEY = 'traditio_used_nr_registry_v1';

export function normalizeNameToken(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function isMasterAdminCredentials(firstName: string, pin: string): boolean {
  const first = normalizeNameToken(firstName).split(/\s+/)[0] ?? '';
  return first === 'samuel' && pin.trim() === '0731';
}

export function isAdminSession(session: TraditioSession | null | undefined): boolean {
  if (!session) return false;
  if (session.isAdmin) return true;
  return Boolean(session.pin && isMasterAdminCredentials(session.fullName, session.pin));
}

/**
 * Generates a unique 7-digit Registration Number formatted as xxx-xxx-x.
 */
export function generateUniqueRegistrationNumber(): string {
  let used: string[] = [];
  try {
    const raw = window.localStorage.getItem(USED_NR_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) used = parsed;
    }
  } catch {
    used = [];
  }

  const usedSet = new Set(used);
  let candidate = '';
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const digits = String(Math.floor(Math.random() * 10_000_000)).padStart(7, '0');
    const formatted = `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6, 7)}`;
    if (!usedSet.has(formatted)) {
      candidate = formatted;
      break;
    }
  }

  if (!candidate) {
    const fallback = String(Date.now() % 10_000_000).padStart(7, '0');
    candidate = `${fallback.slice(0, 3)}-${fallback.slice(3, 6)}-${fallback.slice(6, 7)}`;
  }

  try {
    used.push(candidate);
    window.localStorage.setItem(USED_NR_STORAGE_KEY, JSON.stringify(used));
  } catch {
    // Ignore storage quota errors
  }
  void mutateAppStateDoc('used_nrs', (current) => {
    const cloudNrs = Array.isArray(current.items)
      ? (current.items as string[]).filter((x): x is string => typeof x === 'string')
      : [];
    return { items: Array.from(new Set([...cloudNrs, candidate])) };
  });

  return candidate;
}

/**
 * Generates Traditio phone number from birthDate (YYYY-MM-DD):
 * Fixed DDD 31 + doubled (DD)(MM)(YY) split into 3-3 digits.
 * Example: 19/08/2003 -> 19/08/03 -> (38)(16)(06) -> 381-606 -> "31 381-606"
 */
export function computeTraditioPhone(isoDate: string): string {
  if (!isoDate || !isoDate.includes('-')) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return '';

  const yearNum = Number.parseInt(parts[0], 10);
  const monthNum = Number.parseInt(parts[1], 10);
  const dayNum = Number.parseInt(parts[2], 10);

  if (Number.isNaN(yearNum) || Number.isNaN(monthNum) || Number.isNaN(dayNum)) {
    return '';
  }

  const dd = String((dayNum * 2) % 100).padStart(2, '0');
  const mm = String((monthNum * 2) % 100).padStart(2, '0');
  const yy = String(((yearNum % 100) * 2) % 100).padStart(2, '0');
  const combined = `${dd}${mm}${yy}`;

  return `31 ${combined.slice(0, 3)}-${combined.slice(3, 6)}`;
}

export function loadSession(): TraditioSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TraditioSession>;
    if (!parsed || typeof parsed.fullName !== 'string' || !parsed.fullName.trim()) {
      return null;
    }
    const createdAt = typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now();
    const pin = typeof parsed.pin === 'string' ? parsed.pin : undefined;
    const computedAdmin =
      typeof parsed.isAdmin === 'boolean'
        ? parsed.isAdmin
        : Boolean(pin && isMasterAdminCredentials(parsed.fullName, pin));
    const pmPrivilegeDisabled = Boolean(parsed.pmPrivilegeDisabled);
    const rawRole = typeof parsed.role === 'string' ? parsed.role.trim() : '';
    const isUnsetRole =
      !rawRole ||
      rawRole === 'ADM Nacional' ||
      rawRole === 'Nenhum declarado' ||
      rawRole === 'Nenhuma declarada';
    const resolvedRole =
      computedAdmin && !pmPrivilegeDisabled && isUnsetRole
        ? 'Primeiro Ministro'
        : rawRole || undefined;

    return {
      userId: typeof parsed.userId === 'string' ? parsed.userId : `user-${createdAt}`,
      fullName: parsed.fullName,
      birthDate: typeof parsed.birthDate === 'string' ? parsed.birthDate : '',
      firstTraditionYear:
        typeof parsed.firstTraditionYear === 'string' ? parsed.firstTraditionYear : '',
      pin,
      photoUrl: typeof parsed.photoUrl === 'string' ? parsed.photoUrl : undefined,
      phoneNumber: typeof parsed.phoneNumber === 'string' ? parsed.phoneNumber : undefined,
      registrationNumber:
        typeof parsed.registrationNumber === 'string' ? parsed.registrationNumber : undefined,
      citizenshipYear:
        typeof parsed.citizenshipYear === 'string'
          ? parsed.citizenshipYear
          : parsed.registrationNumber
            ? String(new Date(createdAt).getFullYear())
            : undefined,
      politicalPermission:
        typeof parsed.politicalPermission === 'boolean' ? parsed.politicalPermission : undefined,
      role: resolvedRole,
      pmPrivilegeDisabled,
      isAdmin: computedAdmin,
      restrictedApps: Array.isArray(parsed.restrictedApps) ? parsed.restrictedApps : [],
      bankFrozen: Boolean(parsed.bankFrozen),
      bankBalance: typeof parsed.bankBalance === 'number' ? parsed.bankBalance : undefined,
      nutiumSuspended: Boolean(parsed.nutiumSuspended),
      nutiumChatSuspended: Boolean(parsed.nutiumChatSuspended),
      nutiumPostingSuspended: Boolean(parsed.nutiumPostingSuspended),
      authExpiresAt:
        typeof parsed.authExpiresAt === 'number'
          ? parsed.authExpiresAt
          : createdAt + AUTH_DURATION_MS,
      quickApps: Array.isArray(parsed.quickApps) ? parsed.quickApps : undefined,
      createdAt,
    };
  } catch {
    return null;
  }
}

export function isSessionUnlocked(session: TraditioSession | null): boolean {
  if (!session) return false;
  if (typeof session.authExpiresAt !== 'number') return false;
  return session.authExpiresAt > Date.now();
}

export function saveSession(session: TraditioSession): void {
  const withId: TraditioSession = {
    ...session,
    userId: session.userId || `user-${session.createdAt || Date.now()}`,
    isAdmin:
      session.isAdmin ??
      Boolean(session.pin && isMasterAdminCredentials(session.fullName, session.pin)),
  };
  const payload = JSON.stringify(withId);
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, payload);
  } catch {
    try {
      window.localStorage.removeItem('traditio_nutium_posts_v1');
      window.localStorage.removeItem('traditio_nutium_stories_v1');
      window.localStorage.setItem(SESSION_STORAGE_KEY, payload);
    } catch {
      // Ignore persistent storage quota errors
    }
  }
}

export function unlockSession(): TraditioSession | null {
  const current = loadSession();
  if (!current) return null;
  const next: TraditioSession = {
    ...current,
    authExpiresAt: Date.now() + AUTH_DURATION_MS,
  };
  saveSession(next);
  return next;
}

export function lockSession(): TraditioSession | null {
  const current = loadSession();
  if (!current) return null;
  const next: TraditioSession = {
    ...current,
    authExpiresAt: 0,
  };
  saveSession(next);
  return next;
}

export function updateSessionQuickApps(quickApps: AppId[]): void {
  const current = loadSession();
  if (!current) return;
  saveSession({ ...current, quickApps });
}

export interface ProfileUpdates {
  fullName?: string;
  birthDate?: string;
  firstTraditionYear?: string;
  pin?: string;
  photoUrl?: string;
  phoneNumber?: string;
  registrationNumber?: string;
  citizenshipYear?: string;
  politicalPermission?: boolean;
  role?: string;
  pmPrivilegeDisabled?: boolean;
  isAdmin?: boolean;
  restrictedApps?: AppId[];
  bankFrozen?: boolean;
  bankBalance?: number;
  nutiumSuspended?: boolean;
  nutiumChatSuspended?: boolean;
  nutiumPostingSuspended?: boolean;
  forceClearCitizenship?: boolean;
}

export function updateSessionProfile(updates: ProfileUpdates): TraditioSession {
  const current = loadSession();
  const nextBirthDate =
    updates.birthDate !== undefined ? updates.birthDate : (current?.birthDate ?? '');
  let nextPhone =
    updates.phoneNumber !== undefined ? updates.phoneNumber : current?.phoneNumber;

  if (
    updates.phoneNumber === undefined &&
    nextPhone &&
    updates.birthDate !== undefined &&
    nextBirthDate
  ) {
    nextPhone = computeTraditioPhone(nextBirthDate) || nextPhone;
  }

  // Registration Number (NR) is immutable unless ADM explicitly revokes citizenship
  const nextNR = updates.forceClearCitizenship
    ? undefined
    : current?.registrationNumber || updates.registrationNumber || undefined;
  const nextCitizenshipYear = updates.forceClearCitizenship
    ? undefined
    : current?.citizenshipYear ||
      updates.citizenshipYear ||
      (nextNR ? String(new Date().getFullYear()) : undefined);

  const createdAt = current?.createdAt ?? Date.now();
  const next: TraditioSession = {
    userId: current?.userId ?? `user-${createdAt}`,
    fullName:
      updates.fullName !== undefined
        ? updates.fullName.trim() || current?.fullName || 'Fulano de Tal'
        : (current?.fullName || 'Fulano de Tal'),
    birthDate: nextBirthDate,
    firstTraditionYear:
      updates.firstTraditionYear !== undefined
        ? updates.firstTraditionYear.trim()
        : (current?.firstTraditionYear ?? ''),
    pin: updates.pin !== undefined ? updates.pin : current?.pin,
    photoUrl: updates.photoUrl !== undefined ? updates.photoUrl : current?.photoUrl,
    phoneNumber: nextPhone,
    registrationNumber: nextNR,
    citizenshipYear: nextCitizenshipYear,
    politicalPermission: updates.forceClearCitizenship
      ? false
      : updates.politicalPermission !== undefined
        ? updates.politicalPermission
        : current?.politicalPermission,
    role: updates.role !== undefined ? updates.role : current?.role,
    pmPrivilegeDisabled:
      updates.pmPrivilegeDisabled !== undefined
        ? updates.pmPrivilegeDisabled
        : current?.pmPrivilegeDisabled,
    isAdmin: updates.isAdmin !== undefined ? updates.isAdmin : current?.isAdmin,
    restrictedApps:
      updates.restrictedApps !== undefined
        ? updates.restrictedApps
        : (current?.restrictedApps ?? []),
    bankFrozen:
      updates.bankFrozen !== undefined ? updates.bankFrozen : Boolean(current?.bankFrozen),
    bankBalance:
      updates.bankBalance !== undefined ? updates.bankBalance : current?.bankBalance,
    nutiumSuspended:
      updates.nutiumSuspended !== undefined
        ? updates.nutiumSuspended
        : Boolean(current?.nutiumSuspended),
    nutiumChatSuspended:
      updates.nutiumChatSuspended !== undefined
        ? updates.nutiumChatSuspended
        : Boolean(current?.nutiumChatSuspended),
    nutiumPostingSuspended:
      updates.nutiumPostingSuspended !== undefined
        ? updates.nutiumPostingSuspended
        : Boolean(current?.nutiumPostingSuspended),
    authExpiresAt: current?.authExpiresAt ?? Date.now() + AUTH_DURATION_MS,
    quickApps: current?.quickApps,
    createdAt,
  };
  saveSession(next);
  return next;
}

export function clearSession(): void {
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
    window.localStorage.removeItem('traditio_bank_balance_v1');
    window.localStorage.removeItem('traditio_nutium_profile_v1');
    window.localStorage.removeItem('traditio_nutium_contacts_v1');
    window.localStorage.removeItem('traditio_nutium_directory_v1');
    window.localStorage.removeItem('traditio_nutium_followers_v1');
    window.localStorage.removeItem('traditio_nutium_logged_in_v1');
  } catch {
    // Ignore storage errors silently
  }
}
