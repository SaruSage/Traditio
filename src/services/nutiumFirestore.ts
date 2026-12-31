import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, ensureFirebaseAuth } from '../lib/firebase';
import { mutateAppStateDoc } from './traditioFirestore';

const DELETED_POSTS_STORAGE_KEY = 'traditio_nutium_deleted_posts_v1';
const DELETED_STORIES_STORAGE_KEY = 'traditio_nutium_deleted_stories_v1';

export function getDeletedPostIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(DELETED_POSTS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((x): x is string => typeof x === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

export function recordDeletedPostId(postId: string): void {
  const clean = postId.trim();
  if (!clean) return;
  try {
    const set = getDeletedPostIds();
    set.add(clean);
    window.localStorage.setItem(DELETED_POSTS_STORAGE_KEY, JSON.stringify(Array.from(set).slice(-300)));
  } catch {
    // Ignore storage errors
  }
}

export function isPostDeletedTombstone(postId: string): boolean {
  return getDeletedPostIds().has(postId.trim());
}

export function getDeletedStoryIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(DELETED_STORIES_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((x): x is string => typeof x === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

export function recordDeletedStoryId(storyId: string): void {
  const clean = storyId.trim();
  if (!clean) return;
  try {
    const set = getDeletedStoryIds();
    set.add(clean);
    window.localStorage.setItem(DELETED_STORIES_STORAGE_KEY, JSON.stringify(Array.from(set).slice(-300)));
  } catch {
    // Ignore storage errors
  }
}

export interface FirestorePostComment {
  id: string;
  authorId: string;
  authorName: string;
  text: string;
  createdAt: number;
}

export interface FirestorePost {
  id: string;
  authorId: string;
  authorCitizenId?: string;
  authorName: string;
  authorPhotoUrl?: string;
  caption: string;
  images: string[];
  likesCount: number;
  comments: FirestorePostComment[];
  createdAt: number;
}

export interface FirestoreStory {
  id: string;
  authorId: string;
  authorCitizenId?: string;
  authorName: string;
  photos: string[];
  captions?: Array<{
    id?: string;
    text?: string;
    x?: number;
    y?: number;
    size?: number;
    color?: string;
    font?: string;
  }>;
  createdAt: number;
}

export interface FirestoreDmMessage {
  id: string;
  senderCitizenId: string;
  senderName: string;
  text: string;
  createdAt: number;
  images?: string[];
  read?: boolean;
}

export interface FirestoreDmThread {
  chatId: string;
  participants: string[];
  messages: FirestoreDmMessage[];
  lastReadAt?: Record<string, number>;
  updatedAt: number;
}

export const NUTIUM_DM_READ_EVENT = 'traditio-nutium-dm-read';

function localReadStorageKey(citizenId: string): string {
  return `traditio_nutium_dm_read_v1_${citizenId.trim()}`;
}

export function getLocalDmReadMap(citizenId: string): Record<string, number> {
  const clean = citizenId.trim();
  if (!clean) return {};
  try {
    const raw = window.localStorage.getItem(localReadStorageKey(clean));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export function recordLocalDmRead(
  myCitizenId: string,
  otherCitizenId: string,
  timestamp = Date.now(),
): void {
  const cleanMe = myCitizenId.trim();
  const cleanOther = otherCitizenId.trim();
  if (!cleanMe || !cleanOther || cleanMe === cleanOther) return;
  const chatId = buildDmDocId(cleanMe, cleanOther);
  try {
    const map = getLocalDmReadMap(cleanMe);
    map[chatId] = Math.max(map[chatId] ?? 0, timestamp);
    window.localStorage.setItem(localReadStorageKey(cleanMe), JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
  window.dispatchEvent(new Event(NUTIUM_DM_READ_EVENT));
}

export function isDmMessageUnreadFor(
  myCitizenId: string,
  thread: Pick<FirestoreDmThread, 'chatId' | 'lastReadAt'>,
  msg: Pick<FirestoreDmMessage, 'senderCitizenId' | 'createdAt' | 'read'>,
  localReadMap?: Record<string, number>,
): boolean {
  const cleanMe = myCitizenId.trim();
  if (!cleanMe) return false;
  if (String(msg.senderCitizenId || '').trim() === cleanMe) return false;
  if (msg.read) return false;
  const cloudReadAt =
    thread.lastReadAt && typeof thread.lastReadAt[cleanMe] === 'number'
      ? thread.lastReadAt[cleanMe]
      : 0;
  const localReadAt =
    localReadMap && typeof localReadMap[thread.chatId] === 'number'
      ? localReadMap[thread.chatId]
      : 0;
  const watermark = Math.max(cloudReadAt, localReadAt);
  if (watermark > 0 && msg.createdAt <= watermark) return false;
  return true;
}

/**
 * Subscribes in real time to the `posts` collection in Cloud Firestore.
 */
export function subscribeToPosts(
  onPosts: (posts: FirestorePost[]) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  const postsQuery = query(collection(db, 'posts'), orderBy('createdAt', 'desc'));
  return onSnapshot(
    postsQuery,
    (snapshot) => {
      const deletedSet = getDeletedPostIds();
      const items: FirestorePost[] = snapshot.docs
        .filter((d) => !deletedSet.has(d.id))
        .map((d) => {
          const data = d.data() as Partial<FirestorePost>;
          return {
            id: d.id,
            authorId: typeof data.authorId === 'string' ? data.authorId : 'unknown',
            authorCitizenId:
              typeof data.authorCitizenId === 'string' ? data.authorCitizenId : undefined,
            authorName: typeof data.authorName === 'string' ? data.authorName : 'Usuário',
            authorPhotoUrl: typeof data.authorPhotoUrl === 'string' ? data.authorPhotoUrl : undefined,
            caption: typeof data.caption === 'string' ? data.caption : '',
            images: Array.isArray(data.images) ? data.images : [],
            likesCount: typeof data.likesCount === 'number' ? data.likesCount : 0,
            comments: Array.isArray(data.comments) ? data.comments : [],
            createdAt: typeof data.createdAt === 'number' ? data.createdAt : Date.now(),
          };
        });
      onPosts(items);
    },
    (err) => {
      console.warn('[Traditio Firestore] Erro ao ler publicados:', err);
      onError?.(err);
    },
  );
}

const MAX_AUTHOR_PHOTO_LEN = 60_000;
const MAX_FIRESTORE_IMAGES_LEN = 800_000;

export async function createPostInFirestore(
  post: Omit<FirestorePost, 'authorId'>,
): Promise<boolean> {
  if (isPostDeletedTombstone(post.id)) return false;
  const user = await ensureFirebaseAuth();
  if (!user) return false;
  try {
    const totalImagesLen = post.images.reduce((sum, img) => sum + img.length, 0);
    if (totalImagesLen > MAX_FIRESTORE_IMAGES_LEN) {
      console.warn(
        '[Traditio Firestore] Imagens excedem o limite seguro do documento Firestore:',
        totalImagesLen,
      );
      return false;
    }

    const payload: Record<string, unknown> = {
      id: post.id,
      authorId: post.authorCitizenId || user.uid,
      authorCitizenId: post.authorCitizenId || user.uid,
      authorName: post.authorName,
      caption: post.caption.slice(0, 300),
      images: post.images,
      likesCount: post.likesCount,
      comments: post.comments,
      createdAt: post.createdAt,
    };
    if (post.authorPhotoUrl && post.authorPhotoUrl.length <= MAX_AUTHOR_PHOTO_LEN) {
      payload.authorPhotoUrl = post.authorPhotoUrl;
    }
    await setDoc(doc(db, 'posts', post.id), payload);
    console.info('[Traditio Firestore] Publicado salvo no banco de dados:', post.id);
    return true;
  } catch (err) {
    console.error('[Traditio Firestore] Erro ao salvar publicado:', err);
    return false;
  }
}

export async function updatePostInFirestore(
  postId: string,
  patch: Partial<Pick<FirestorePost, 'authorName' | 'caption' | 'images' | 'likesCount' | 'comments'>>,
): Promise<boolean> {
  const user = await ensureFirebaseAuth();
  if (!user) return false;
  try {
    const cleanPatch: Record<string, unknown> = {};
    if (patch.authorName !== undefined) cleanPatch.authorName = patch.authorName;
    if (patch.caption !== undefined) cleanPatch.caption = patch.caption.slice(0, 300);
    if (patch.images !== undefined && patch.images.length > 0) cleanPatch.images = patch.images;
    if (patch.likesCount !== undefined) cleanPatch.likesCount = patch.likesCount;
    if (patch.comments !== undefined) cleanPatch.comments = patch.comments;
    await updateDoc(doc(db, 'posts', postId), cleanPatch);
    return true;
  } catch (err) {
    console.warn('[Traditio Firestore] Erro ao atualizar publicado:', err);
    return false;
  }
}

export async function deletePostInFirestore(postId: string): Promise<boolean> {
  recordDeletedPostId(postId);
  const user = await ensureFirebaseAuth();
  if (!user) return false;
  try {
    await deleteDoc(doc(db, 'posts', postId));
    void mutateAppStateDoc('nutium_deleted_posts', (current) => {
      const existing = Array.isArray(current.ids)
        ? (current.ids as string[]).filter((x): x is string => typeof x === 'string')
        : [];
      return { ids: Array.from(new Set([...existing, postId])).slice(-300) };
    });
    return true;
  } catch (err) {
    console.warn('[Traditio Firestore] Erro ao apagar publicado:', err);
    return false;
  }
}

/**
 * Real-time sync for Nutium Destaques (Stories) stored under `app_state/nutium_stories`.
 */
export function subscribeToStories(
  onStories: (stories: FirestoreStory[]) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'app_state', 'nutium_stories'),
    (snap) => {
      if (!snap.exists()) {
        onStories([]);
        return;
      }
      const deletedStories = getDeletedStoryIds();
      const data = snap.data() as { items?: FirestoreStory[] };
      const items = Array.isArray(data.items)
        ? data.items.filter((s) => s && s.id && !deletedStories.has(s.id))
        : [];
      onStories(items);
    },
    (err) => {
      console.warn('[Traditio Firestore] Erro ao ler destaques:', err);
    },
  );
}

export async function createStoryInFirestore(story: FirestoreStory): Promise<boolean> {
  if (getDeletedStoryIds().has(story.id)) return false;
  return mutateAppStateDoc('nutium_stories', (current) => {
    const existing: FirestoreStory[] = Array.isArray(current.items)
      ? (current.items as FirestoreStory[])
      : [];
    // Keep up to 12 most recent stories within Firestore 1MB doc limit
    const next = [story, ...existing.filter((s) => s && s.id !== story.id)].slice(0, 12);
    return { items: next };
  });
}

export async function deleteStoryInFirestore(storyId: string): Promise<boolean> {
  recordDeletedStoryId(storyId);
  const ok = await mutateAppStateDoc('nutium_stories', (current) => {
    const existing: FirestoreStory[] = Array.isArray(current.items)
      ? (current.items as FirestoreStory[])
      : [];
    return { items: existing.filter((s) => s && s.id !== storyId) };
  });
  void mutateAppStateDoc('nutium_deleted_stories', (current) => {
    const existing = Array.isArray(current.ids)
      ? (current.ids as string[]).filter((x): x is string => typeof x === 'string')
      : [];
    return { ids: Array.from(new Set([...existing, storyId])).slice(-300) };
  });
  return ok;
}

export function buildDmDocId(citizenA: string, citizenB: string): string {
  const sorted = [citizenA.trim(), citizenB.trim()].sort();
  return `nutium_dm__${sorted[0]}__${sorted[1]}`;
}

function sanitizeDmMessage(m: FirestoreDmMessage): FirestoreDmMessage {
  const clean: FirestoreDmMessage = {
    id: String(m.id),
    senderCitizenId: String(m.senderCitizenId),
    senderName: String(m.senderName || 'Usuário'),
    text: String(m.text || ''),
    createdAt: typeof m.createdAt === 'number' ? m.createdAt : Date.now(),
    read: Boolean(m.read),
  };
  if (Array.isArray(m.images) && m.images.length > 0) {
    clean.images = m.images.filter((img): img is string => typeof img === 'string' && img.length > 0);
  }
  return clean;
}

/**
 * Real-time subscription to all 1-on-1 Nutium DM threads involving `myCitizenId`.
 * Stored inside `app_state/nutium_dm__*` so existing Firestore rules allow read/write immediately.
 */
/**
 * Real-time subscription to ONLY the 1-on-1 Nutium DM threads involving `myCitizenId`.
 * Uses a single-field `array-contains` query (auto-indexed by Firestore, no composite index needed)
 * so we never download unrelated heavy `app_state` docs (stories, parties, other users' DMs).
 */
export function subscribeToUserDms(
  myCitizenId: string,
  onThreads: (threads: FirestoreDmThread[]) => void,
): Unsubscribe {
  const cleanMe = myCitizenId.trim();
  const dmQuery = query(
    collection(db, 'app_state'),
    where('participants', 'array-contains', cleanMe),
  );
  return onSnapshot(
    dmQuery,
    (snapshot) => {
      const threads: FirestoreDmThread[] = [];
      snapshot.docs.forEach((d) => {
        if (!d.id.startsWith('nutium_dm__')) return;
        const data = d.data() as Partial<FirestoreDmThread>;
        const participants = Array.isArray(data.participants)
          ? data.participants.map((p) => String(p).trim()).filter(Boolean)
          : [];
        if (!participants.includes(cleanMe)) return;
        const rawLastRead =
          data.lastReadAt && typeof data.lastReadAt === 'object'
            ? (data.lastReadAt as Record<string, number>)
            : undefined;
        threads.push({
          chatId: d.id,
          participants,
          messages: Array.isArray(data.messages) ? data.messages : [],
          lastReadAt: rawLastRead,
          updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : 0,
        });
      });
      onThreads(threads);
    },
    (err) => {
      console.warn('[Traditio Firestore] Erro ao sincronizar mensagens:', err);
    },
  );
}

const MAX_DM_DOC_CHARS = 680_000;

function trimDmMessagesToBudget(messages: FirestoreDmMessage[]): FirestoreDmMessage[] {
  const list = messages.slice(-100);
  // Estimate serialized size and strip oldest heavy images if approaching Firestore's 1MB doc limit
  let totalSize = JSON.stringify(list).length;
  if (totalSize <= MAX_DM_DOC_CHARS) return list;

  const trimmed = list.map((m) => ({ ...m }));
  for (let i = 0; i < trimmed.length && totalSize > MAX_DM_DOC_CHARS; i += 1) {
    if (trimmed[i].images && trimmed[i].images!.length > 0) {
      const removedLen = JSON.stringify(trimmed[i].images).length;
      delete trimmed[i].images;
      if (!trimmed[i].text) trimmed[i].text = '[Imagem antiga removida]';
      totalSize -= removedLen;
    }
  }
  while (trimmed.length > 20 && JSON.stringify(trimmed).length > MAX_DM_DOC_CHARS) {
    trimmed.shift();
  }
  return trimmed;
}

export async function sendDmMessagesToFirestore(
  myCitizenId: string,
  otherCitizenId: string,
  newMessages: FirestoreDmMessage[],
  fallbackAllMessages?: FirestoreDmMessage[],
): Promise<boolean> {
  const cleanMe = myCitizenId.trim();
  const cleanOther = otherCitizenId.trim();
  if (!cleanMe || !cleanOther || cleanMe === cleanOther || newMessages.length === 0) return false;
  const user = await ensureFirebaseAuth();
  if (!user) return false;
  const docId = buildDmDocId(cleanMe, cleanOther);
  const ref = doc(db, 'app_state', docId);
  const sanitizedNew = newMessages.map(sanitizeDmMessage);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const existing: FirestoreDmMessage[] =
        snap.exists() && Array.isArray(snap.data()?.messages)
          ? (snap.data().messages as FirestoreDmMessage[]).map(sanitizeDmMessage)
          : [];
      const existingIds = new Set(existing.map((m) => m.id));
      const merged = trimDmMessagesToBudget(
        [...existing, ...sanitizedNew.filter((m) => !existingIds.has(m.id))].sort(
          (a, b) => a.createdAt - b.createdAt,
        ),
      );

      tx.set(
        ref,
        {
          chatId: docId,
          participants: [cleanMe, cleanOther].sort(),
          messages: merged,
          updatedAt: Date.now(),
        },
        { merge: true },
      );
    });
    return true;
  } catch (err) {
    console.warn('[Traditio Firestore] Erro na transação de envio DM, tentando fallback:', err);
    try {
      const fallbackBase = Array.isArray(fallbackAllMessages)
        ? fallbackAllMessages.map(sanitizeDmMessage)
        : [];
      const baseIds = new Set(fallbackBase.map((m) => m.id));
      const combined = trimDmMessagesToBudget(
        [...fallbackBase, ...sanitizedNew.filter((m) => !baseIds.has(m.id))].sort(
          (a, b) => a.createdAt - b.createdAt,
        ),
      );
      await setDoc(
        ref,
        {
          chatId: docId,
          participants: [cleanMe, cleanOther].sort(),
          messages: combined,
          updatedAt: Date.now(),
        },
        { merge: true },
      );
      return true;
    } catch (fallbackErr) {
      console.error('[Traditio Firestore] Erro ao enviar mensagem:', fallbackErr);
      return false;
    }
  }
}

export async function markDmThreadReadInFirestore(
  myCitizenId: string,
  otherCitizenId: string,
): Promise<void> {
  const cleanMe = myCitizenId.trim();
  const cleanOther = otherCitizenId.trim();
  if (!cleanMe || !cleanOther || cleanMe === cleanOther) return;
  const readTimestamp = Date.now();
  // Immediately update local watermark & notify Home screen badge so it clears instantaneously
  recordLocalDmRead(cleanMe, cleanOther, readTimestamp);

  const user = await ensureFirebaseAuth();
  if (!user) return;
  const docId = buildDmDocId(cleanMe, cleanOther);
  const ref = doc(db, 'app_state', docId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const data = snap.data() as Partial<FirestoreDmThread>;
      const existing: FirestoreDmMessage[] = Array.isArray(data?.messages)
        ? (data.messages as FirestoreDmMessage[])
        : [];
      const existingLastRead: Record<string, number> =
        data?.lastReadAt && typeof data.lastReadAt === 'object'
          ? { ...(data.lastReadAt as Record<string, number>) }
          : {};
      const maxIncomingTs = existing.reduce(
        (max, m) =>
          String(m.senderCitizenId || '').trim() !== cleanMe && m.createdAt > max
            ? m.createdAt
            : max,
        0,
      );
      const nextWatermark = Math.max(
        existingLastRead[cleanMe] ?? 0,
        readTimestamp,
        maxIncomingTs,
      );
      let changed = nextWatermark > (existingLastRead[cleanMe] ?? 0);
      const updated = existing.map((m) => {
        if (String(m.senderCitizenId || '').trim() !== cleanMe && !m.read) {
          changed = true;
          return sanitizeDmMessage({ ...m, read: true });
        }
        return sanitizeDmMessage(m);
      });
      if (!changed) return;
      tx.set(
        ref,
        {
          messages: updated,
          lastReadAt: { ...existingLastRead, [cleanMe]: nextWatermark },
          updatedAt: Date.now(),
        },
        { merge: true },
      );
    });
  } catch (err) {
    console.warn('[Traditio Firestore] Erro na transação de leitura, aplicando fallback:', err);
    try {
      await setDoc(
        ref,
        {
          lastReadAt: { [cleanMe]: readTimestamp },
          updatedAt: Date.now(),
        },
        { merge: true },
      );
    } catch (fallbackErr) {
      console.warn('[Traditio Firestore] Erro ao marcar leitura (fallback):', fallbackErr);
    }
  }
}

export type FollowGraph = Record<string, string[]>;

/**
 * Real-time global follow graph stored under `app_state/nutium_follows`.
 * Maps `followerCitizenId -> string[]` of followed citizen IDs.
 */
export function subscribeToFollowGraph(
  onGraph: (graph: FollowGraph) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'app_state', 'nutium_follows'),
    (snap) => {
      if (!snap.exists()) {
        onGraph({});
        return;
      }
      const data = snap.data() as { map?: Record<string, unknown> };
      const rawMap = data?.map && typeof data.map === 'object' ? data.map : {};
      const clean: FollowGraph = {};
      for (const [k, v] of Object.entries(rawMap)) {
        if (Array.isArray(v)) {
          clean[k] = v.filter((id): id is string => typeof id === 'string');
        }
      }
      onGraph(clean);
    },
    (err) => {
      console.warn('[Traditio Firestore] Erro ao sincronizar seguidores:', err);
    },
  );
}

export async function saveUserFollowingToFirestore(
  followerCitizenId: string,
  followingIds: string[],
): Promise<boolean> {
  if (!followerCitizenId) return false;
  const user = await ensureFirebaseAuth();
  if (!user) return false;
  try {
    await setDoc(
      doc(db, 'app_state', 'nutium_follows'),
      {
        map: {
          [followerCitizenId]: Array.from(new Set(followingIds)),
        },
        updatedAt: Date.now(),
      },
      { merge: true },
    );
    return true;
  } catch (err) {
    console.warn('[Traditio Firestore] Erro ao salvar seguidores:', err);
    return false;
  }
}

export async function syncUserProfileToFirestore(profile: {
  fullName: string;
  nutiumUsername?: string;
  bio?: string;
}): Promise<void> {
  const user = await ensureFirebaseAuth();
  if (!user) return;
  try {
    await setDoc(
      doc(db, 'users', user.uid),
      {
        fullName: profile.fullName || profile.nutiumUsername || 'Usuário',
        nutiumUsername: profile.nutiumUsername || '',
        bio: profile.bio || '',
        updatedAt: Date.now(),
      },
      { merge: true },
    );
  } catch (err) {
    console.warn('[Traditio Firestore] Erro ao sincronizar perfil:', err);
  }
}
