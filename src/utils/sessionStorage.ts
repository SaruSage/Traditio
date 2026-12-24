import type { AppId } from '../components/TraditioApps';

export interface TraditioSession {
  fullName: string;
  birthDate: string; // YYYY-MM-DD
  firstTraditionYear: string;
  quickApps?: AppId[];
  createdAt: number;
}

const SESSION_STORAGE_KEY = 'traditio_active_session_v1';

export function loadSession(): TraditioSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TraditioSession>;
    if (!parsed || typeof parsed.fullName !== 'string' || !parsed.fullName.trim()) {
      return null;
    }
    return {
      fullName: parsed.fullName,
      birthDate: typeof parsed.birthDate === 'string' ? parsed.birthDate : '',
      firstTraditionYear:
        typeof parsed.firstTraditionYear === 'string' ? parsed.firstTraditionYear : '',
      quickApps: Array.isArray(parsed.quickApps) ? parsed.quickApps : undefined,
      createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveSession(session: TraditioSession): void {
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors silently
  }
}

export function updateSessionQuickApps(quickApps: AppId[]): void {
  const current = loadSession();
  if (!current) return;
  saveSession({ ...current, quickApps });
}

export function clearSession(): void {
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors silently
  }
}
