import { normalizeNameToken } from './sessionStorage';
import { mutateAppStateDoc, saveAppStateDoc } from '../services/traditioFirestore';

export type ParliamentAvatarId = 'm1' | 'm2' | 'm3' | 'm4' | 'w1' | 'w2' | 'w3' | 'w4';

export type VoteChoice = 'yes' | 'no';

export interface ParliamentVoteRecord {
  name: string;
  role: string;
  vote: VoteChoice;
}

export interface ParliamentBill {
  id: string;
  code: string; // e.g. PLT-4829
  title: string;
  description: string; // up to 600 chars
  authorId: string;
  authorName: string;
  isAuthorParliamentarian: boolean;
  status: 'pending' | 'voting' | 'approved' | 'rejected' | 'approved_by_justice';
  vetoed: boolean;
  vetoPetitionPending?: boolean;
  votes: Record<string, VoteChoice>;
  voteRecords?: Record<string, ParliamentVoteRecord>;
  createdAt: number;
  closedAt?: number;
}

const BILLS_STORAGE_KEY = 'traditio_parliament_bills_v1';
const AVATARS_STORAGE_KEY = 'traditio_parliament_avatars_v1';
const PRIORITIES_STORAGE_KEY = 'traditio_parliament_priorities_v1';

export function isPrimeMinisterRole(role?: string): boolean {
  if (!role) return false;
  const norm = normalizeNameToken(role).replace(/-/g, ' ');
  return norm.includes('primeiro ministro') || norm.includes('primeira ministra');
}

export function isParliamentMemberRole(role?: string): boolean {
  if (!role) return false;
  const norm = normalizeNameToken(role).replace(/-/g, ' ');
  return (
    norm.includes('parlamentar') ||
    norm.includes('primeiro ministro') ||
    norm.includes('primeira ministra')
  );
}

export function generateBillCode(existing: ParliamentBill[]): string {
  const used = new Set(existing.map((b) => b.code));
  for (let i = 0; i < 40; i += 1) {
    const num = String(Math.floor(1000 + Math.random() * 9000));
    const code = `PLT-${num}`;
    if (!used.has(code)) return code;
  }
  return `PLT-${String(Date.now()).slice(-4)}`;
}

export function loadParliamentBills(): ParliamentBill[] {
  try {
    const raw = window.localStorage.getItem(BILLS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function syncParliamentToCloud(): void {
  void saveAppStateDoc('parliament', {
    bills: loadParliamentBills(),
    avatars: loadParliamentAvatars(),
    priorities: loadAllParliamentPriorities(),
  });
}

export function saveParliamentBills(bills: ParliamentBill[]): void {
  try {
    window.localStorage.setItem(BILLS_STORAGE_KEY, JSON.stringify(bills));
  } catch {
    // Ignore storage quota errors
  }
  syncParliamentToCloud();
}

export function createParliamentBill(input: {
  title: string;
  description: string;
  authorId: string;
  authorName: string;
  isAuthorParliamentarian: boolean;
}): ParliamentBill {
  const existing = loadParliamentBills();
  const bill: ParliamentBill = {
    id: `bill-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    code: generateBillCode(existing),
    title: input.title.trim(),
    description: input.description.trim().slice(0, 600),
    authorId: input.authorId,
    authorName: input.authorName.trim() || 'Usuário',
    isAuthorParliamentarian: input.isAuthorParliamentarian,
    status: 'pending',
    vetoed: false,
    votes: {},
    createdAt: Date.now(),
  };
  try {
    window.localStorage.setItem(BILLS_STORAGE_KEY, JSON.stringify([bill, ...existing]));
  } catch {
    // Ignore storage quota errors
  }
  void mutateAppStateDoc('parliament', (current) => {
    const cloudBills = Array.isArray(current.bills) ? (current.bills as ParliamentBill[]) : [];
    return { bills: [bill, ...cloudBills.filter((b) => b && b.id !== bill.id)] };
  });
  return bill;
}

export function updateParliamentBill(
  billId: string,
  updater: (bill: ParliamentBill) => ParliamentBill,
): ParliamentBill[] {
  const all = loadParliamentBills();
  const next = all.map((b) => (b.id === billId ? updater(b) : b));
  try {
    window.localStorage.setItem(BILLS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  void mutateAppStateDoc('parliament', (current) => {
    const cloudBills = Array.isArray(current.bills) ? (current.bills as ParliamentBill[]) : [];
    const found = cloudBills.some((b) => b && b.id === billId);
    if (!found) {
      const localTarget = next.find((b) => b.id === billId);
      return { bills: localTarget ? [localTarget, ...cloudBills] : cloudBills };
    }
    return { bills: cloudBills.map((b) => (b && b.id === billId ? updater(b) : b)) };
  });
  return next;
}

export function deleteParliamentBill(billId: string): ParliamentBill[] {
  const next = loadParliamentBills().filter((b) => b.id !== billId);
  try {
    window.localStorage.setItem(BILLS_STORAGE_KEY, JSON.stringify(next));
    const priorities = loadAllParliamentPriorities();
    let changed = false;
    for (const key of Object.keys(priorities)) {
      const filtered = priorities[key].filter((id) => id !== billId);
      if (filtered.length !== priorities[key].length) {
        priorities[key] = filtered;
        changed = true;
      }
    }
    if (changed) {
      window.localStorage.setItem(PRIORITIES_STORAGE_KEY, JSON.stringify(priorities));
    }
  } catch {
    // Ignore storage errors
  }
  void mutateAppStateDoc('parliament', (current) => {
    const cloudBills = Array.isArray(current.bills) ? (current.bills as ParliamentBill[]) : [];
    const cloudPriorities =
      current.priorities && typeof current.priorities === 'object'
        ? { ...(current.priorities as Record<string, string[]>) }
        : {};
    for (const key of Object.keys(cloudPriorities)) {
      if (Array.isArray(cloudPriorities[key])) {
        cloudPriorities[key] = cloudPriorities[key].filter((id) => id !== billId);
      }
    }
    return {
      bills: cloudBills.filter((b) => b && b.id !== billId),
      priorities: cloudPriorities,
    };
  });
  return next;
}

export function loadParliamentAvatars(): Record<string, ParliamentAvatarId> {
  try {
    const raw = window.localStorage.getItem(AVATARS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveParliamentAvatar(userId: string, avatarId: ParliamentAvatarId): void {
  try {
    const current = loadParliamentAvatars();
    current[userId] = avatarId;
    window.localStorage.setItem(AVATARS_STORAGE_KEY, JSON.stringify(current));
    void mutateAppStateDoc('parliament', (docData) => {
      const cloudAvatars =
        docData.avatars && typeof docData.avatars === 'object'
          ? { ...(docData.avatars as Record<string, ParliamentAvatarId>) }
          : {};
      cloudAvatars[userId] = avatarId;
      return { avatars: cloudAvatars };
    });
  } catch {
    // Ignore storage quota errors
  }
}

export function loadAllParliamentPriorities(): Record<string, string[]> {
  try {
    const raw = window.localStorage.getItem(PRIORITIES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function loadUserPriorityBillIds(userId: string): string[] {
  const all = loadAllParliamentPriorities();
  return Array.isArray(all[userId]) ? all[userId] : [];
}

export function saveUserPriorityBillIds(userId: string, billIds: string[]): void {
  try {
    const all = loadAllParliamentPriorities();
    all[userId] = billIds;
    window.localStorage.setItem(PRIORITIES_STORAGE_KEY, JSON.stringify(all));
    void mutateAppStateDoc('parliament', (docData) => {
      const cloudPriorities =
        docData.priorities && typeof docData.priorities === 'object'
          ? { ...(docData.priorities as Record<string, string[]>) }
          : {};
      cloudPriorities[userId] = billIds;
      return { priorities: cloudPriorities };
    });
  } catch {
    // Ignore storage quota errors
  }
}
