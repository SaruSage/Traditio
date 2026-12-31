import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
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
import {
  logFirestoreRead,
  logFirestoreWrite,
  stableSerialize,
} from './firestoreGuard';

const POSTS_QUERY_LIMIT = 30;
const STORIES_QUERY_LIMIT = 30;
const DMS_QUERY_LIMIT = 30;
const FEED_CACHE_TTL_MS = 45_000;
const LIKE_DEBOUNCE_MS = 600;
const MAX_STORY_PHOTOS_TOTAL_LEN = 650_000;

/**
 * Resizes and compresses a data URL image onto a canvas before writing a story document,
 * ensuring every individual story document stays well below Firestore's 1 MB limit.
 */
async function compressStoryPhotoDataUrl(
  dataUrl: string,
  maxDimension: number,
  quality: number,
): Promise<string> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return dataUrl;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve(dataUrl);
          return;
        }
        const scale = Math.min(1, maxDimension / Math.max(w, h));
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve(compressed.length < dataUrl.length ? compressed : dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function mapStoryDoc(id: string, data: Partial<FirestoreStory>): FirestoreStory {
  return {
    id,
    authorId: typeof data.authorId === 'string' ? data.authorId : 'unknown',
    authorCitizenId:
      typeof data.authorCitizenId === 'string' ? data.authorCitizenId : undefined,
    authorName: typeof data.authorName === 'string' ? data.authorName : 'Usuário',
    photos: Array.isArray(data.photos)
      ? data.photos.filter((p): p is string => typeof p === 'string')
      : [],
    captions: Array.isArray(data.captions) ? data.captions : [],
    createdAt: typeof data.createdAt === 'number' ? data.createdAt : Date.now(),
  };
}

let cachedPostsData: FirestorePost[] | null = null;
let cachedPostsAt = 0;
let inFlightPostsFetch: Promise<FirestorePost[]> | null = null;
let cachedStoriesData: FirestoreStory[] | null = null;
let cachedStoriesAt = 0;
let inFlightStoriesFetch: Promise<FirestoreStory[]> | null = null;
const pendingLikeDelta = new Map<string, number>();
const pendingLikeTimers = new Map<string, number>();
const lastUserProfileSig = new Map<string, string>();
const lastFollowListSig = new Map<string, string>();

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
 * Subscribes in real time to the `posts` collection in Cloud Firestore (bounded by limit).
 */
export function subscribeToPosts(
  onPosts: (posts: FirestorePost[]) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  const postsQuery = query(
    collection(db, 'posts'),
    orderBy('createdAt', 'desc'),
    limit(POSTS_QUERY_LIMIT),
  );
  return onSnapshot(
    postsQuery,
    (snapshot) => {
      logFirestoreRead('posts (snapshot)', snapshot.docChanges().length || snapshot.size);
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
      cachedPostsData = items;
      cachedPostsAt = Date.now();
      onPosts(items);
    },
    (err) => {
      console.warn('[Traditio Firestore] Erro ao ler publicados:', err);
      onError?.(err);
    },
  );
}

/**
 * One-shot bounded read of recent posts with short in-memory cache (used by HomeFeedCarousel
 * so the home screen does not hold a permanent real-time `onSnapshot` stream).
 */
export async function fetchPostsOnce(force = false): Promise<FirestorePost[]> {
  if (!force && cachedPostsData && Date.now() - cachedPostsAt < FEED_CACHE_TTL_MS) {
    return cachedPostsData;
  }
  if (inFlightPostsFetch) return inFlightPostsFetch;

  inFlightPostsFetch = (async () => {
    const user = await ensureFirebaseAuth();
    if (!user) return cachedPostsData ?? [];
    try {
      const postsQuery = query(
        collection(db, 'posts'),
        orderBy('createdAt', 'desc'),
        limit(POSTS_QUERY_LIMIT),
      );
      const snapshot = await getDocs(postsQuery);
      logFirestoreRead('posts (getDocs)', snapshot.size);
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
      cachedPostsData = items;
      cachedPostsAt = Date.now();
      return items;
    } catch (err) {
      console.warn('[Traditio Firestore] Erro ao buscar publicados:', err);
      return cachedPostsData ?? [];
    }
  })().finally(() => {
    inFlightPostsFetch = null;
  });

  return inFlightPostsFetch;
}

/**
 * One-shot bounded read of Destaques (Stories) from the dedicated `stories` collection
 * (one document per story) with 45s in-memory cache and in-flight deduplication.
 */
export async function fetchStoriesOnce(force = false): Promise<FirestoreStory[]> {
  if (!force && cachedStoriesData && Date.now() - cachedStoriesAt < FEED_CACHE_TTL_MS) {
    return cachedStoriesData;
  }
  if (inFlightStoriesFetch) return inFlightStoriesFetch;

  inFlightStoriesFetch = (async () => {
    const user = await ensureFirebaseAuth();
    if (!user) return cachedStoriesData ?? [];
    try {
      const storiesQuery = query(
        collection(db, 'stories'),
        orderBy('createdAt', 'desc'),
        limit(STORIES_QUERY_LIMIT),
      );
      const snap = await getDocs(storiesQuery);
      logFirestoreRead('stories (getDocs)', snap.size);
      const deletedStories = getDeletedStoryIds();
      const items: FirestoreStory[] = snap.docs
        .filter((d) => !deletedStories.has(d.id))
        .map((d) => mapStoryDoc(d.id, d.data() as Partial<FirestoreStory>));
      cachedStoriesData = items;
      cachedStoriesAt = Date.now();
      return items;
    } catch (err) {
      console.warn('[Traditio Firestore] Erro ao buscar destaques:', err);
      return cachedStoriesData ?? [];
    }
  })().finally(() => {
    inFlightStoriesFetch = null;
  });

  return inFlightStoriesFetch;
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
    logFirestoreWrite(`posts/${post.id} (create)`);
    await setDoc(doc(db, 'posts', post.id), payload);
    cachedPostsAt = 0;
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
    if (Object.keys(cleanPatch).length === 0) return true;
    logFirestoreWrite(`posts/${postId} (update)`);
    await updateDoc(doc(db, 'posts', postId), cleanPatch);
    // Patch in-memory cache in place so returning to Home within 45s never triggers an extra getDocs
    if (cachedPostsData) {
      cachedPostsData = cachedPostsData.map((p) =>
        p.id === postId
          ? {
              ...p,
              ...(patch.authorName !== undefined ? { authorName: patch.authorName } : {}),
              ...(patch.caption !== undefined ? { caption: patch.caption.slice(0, 300) } : {}),
              ...(patch.images !== undefined && patch.images.length > 0
                ? { images: patch.images }
                : {}),
              ...(patch.likesCount !== undefined ? { likesCount: patch.likesCount } : {}),
              ...(patch.comments !== undefined ? { comments: patch.comments } : {}),
            }
          : p,
      );
    }
    return true;
  } catch (err) {
    console.warn('[Traditio Firestore] Erro ao atualizar publicado:', err);
    return false;
  }
}

/**
 * Atomically increments or decrements `likesCount` on a post using Firestore `increment()`,
 * updating the in-memory feed cache in place without invalidating its 45s TTL.
 */
export async function togglePostLikeInFirestore(
  postId: string,
  delta: 1 | -1,
): Promise<boolean> {
  if (!postId) return false;
  const user = await ensureFirebaseAuth();
  if (!user) return false;
  try {
    logFirestoreWrite(`posts/${postId} (like ${delta > 0 ? '+1' : '-1'})`);
    await updateDoc(doc(db, 'posts', postId), {
      likesCount: increment(delta),
    });
    return true;
  } catch (err) {
    console.warn('[Traditio Firestore] Erro ao atualizar curtida:', err);
    return false;
  }
}

/**
 * Debounced like writer (600ms): rapid clicks (+1, -1, +1, -1) update the UI and
 * in-memory cache immediately, and only commit the net delta (1 or -1) once the user stops
 * clicking — firing ZERO Firestore writes if the net delta cancels out to 0.
 */
export function schedulePostLikeInFirestore(postId: string, delta: 1 | -1): void {
  if (!postId) return;

  // Update in-memory feed cache in place right away without invalidating `cachedPostsAt`
  if (cachedPostsData) {
    cachedPostsData = cachedPostsData.map((p) =>
      p.id === postId
        ? { ...p, likesCount: Math.max(0, (p.likesCount ?? 0) + delta) }
        : p,
    );
  }

  const nextNet = (pendingLikeDelta.get(postId) ?? 0) + delta;
  pendingLikeDelta.set(postId, nextNet);

  const existingTimer = pendingLikeTimers.get(postId);
  if (existingTimer !== undefined) {
    window.clearTimeout(existingTimer);
  }

  const timer = window.setTimeout(() => {
    pendingLikeTimers.delete(postId);
    const finalNet = pendingLikeDelta.get(postId) ?? 0;
    pendingLikeDelta.delete(postId);
    if (finalNet === 0) return;
    const clampedDelta: 1 | -1 = finalNet > 0 ? 1 : -1;
    void togglePostLikeInFirestore(postId, clampedDelta);
  }, LIKE_DEBOUNCE_MS);

  pendingLikeTimers.set(postId, timer);
}

export async function deletePostInFirestore(postId: string): Promise<boolean> {
  recordDeletedPostId(postId);
  const user = await ensureFirebaseAuth();
  if (!user) return false;
  try {
    logFirestoreWrite(`posts/${postId} (delete)`);
    await deleteDoc(doc(db, 'posts', postId));
    cachedPostsAt = 0;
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
 * Real-time sync for Nutium Destaques (Stories) stored in the dedicated `stories` collection
 * (one document per story, bounded by `limit(30)` so it never hits Firestore's 1 MB doc limit).
 */
export function subscribeToStories(
  onStories: (stories: FirestoreStory[]) => void,
): Unsubscribe {
  const storiesQuery = query(
    collection(db, 'stories'),
    orderBy('createdAt', 'desc'),
    limit(STORIES_QUERY_LIMIT),
  );
  return onSnapshot(
    storiesQuery,
    (snapshot) => {
      logFirestoreRead('stories (snapshot)', snapshot.docChanges().length || snapshot.size);
      const deletedStories = getDeletedStoryIds();
      const items: FirestoreStory[] = snapshot.docs
        .filter((d) => !deletedStories.has(d.id))
        .map((d) => mapStoryDoc(d.id, d.data() as Partial<FirestoreStory>));
      cachedStoriesData = items;
      cachedStoriesAt = Date.now();
      onStories(items);
    },
    (err) => {
      console.warn('[Traditio Firestore] Erro ao ler destaques:', err);
    },
  );
}

/**
 * Compresses/resizes story images and writes ONE standalone document to `stories/{story.id}`.
 */
export async function createStoryInFirestore(story: FirestoreStory): Promise<boolean> {
  if (getDeletedStoryIds().has(story.id)) return false;
  const user = await ensureFirebaseAuth();
  if (!user) return false;

  try {
    const rawPhotos = Array.isArray(story.photos) ? story.photos : [];
    const maxDim = rawPhotos.length > 1 ? 560 : 760;
    const baseQuality = rawPhotos.length > 1 ? 0.62 : 0.68;

    let compressedPhotos = await Promise.all(
      rawPhotos.map((p) => compressStoryPhotoDataUrl(p, maxDim, baseQuality)),
    );

    // Extra safety pass if a multi-photo collage is still near the 1 MB Firestore doc limit
    let totalLen = compressedPhotos.reduce((sum, p) => sum + p.length, 0);
    if (totalLen > MAX_STORY_PHOTOS_TOTAL_LEN) {
      compressedPhotos = await Promise.all(
        compressedPhotos.map((p) => compressStoryPhotoDataUrl(p, 420, 0.5)),
      );
      totalLen = compressedPhotos.reduce((sum, p) => sum + p.length, 0);
    }

    if (totalLen > MAX_STORY_PHOTOS_TOTAL_LEN) {
      console.warn(
        '[Traditio Firestore] Fotos do destaque excedem o limite seguro do documento:',
        totalLen,
      );
      return false;
    }

    const payload: Record<string, unknown> = {
      id: story.id,
      authorId: story.authorId || user.uid,
      authorName: story.authorName || 'Usuário',
      photos: compressedPhotos,
      captions: Array.isArray(story.captions) ? story.captions : [],
      createdAt: typeof story.createdAt === 'number' ? story.createdAt : Date.now(),
    };
    if (story.authorCitizenId) {
      payload.authorCitizenId = story.authorCitizenId;
    }

    logFirestoreWrite(`stories/${story.id} (create)`);
    await setDoc(doc(db, 'stories', story.id), payload);

    // Update in-memory cache in place so returning to Home stays instant
    const savedStory = mapStoryDoc(story.id, payload as Partial<FirestoreStory>);
    if (cachedStoriesData) {
      cachedStoriesData = [
        savedStory,
        ...cachedStoriesData.filter((s) => s.id !== story.id),
      ].slice(0, STORIES_QUERY_LIMIT);
    }
    return true;
  } catch (err) {
    console.warn('[Traditio Firestore] Erro ao salvar destaque:', err);
    return false;
  }
}

export async function deleteStoryInFirestore(storyId: string): Promise<boolean> {
  recordDeletedStoryId(storyId);
  if (cachedStoriesData) {
    cachedStoriesData = cachedStoriesData.filter((s) => s.id !== storyId);
  }
  const user = await ensureFirebaseAuth();
  if (!user) return false;
  try {
    logFirestoreWrite(`stories/${storyId} (delete)`);
    await deleteDoc(doc(db, 'stories', storyId));
    void mutateAppStateDoc('nutium_deleted_stories', (current) => {
      const existing = Array.isArray(current.ids)
        ? (current.ids as string[]).filter((x): x is string => typeof x === 'string')
        : [];
      return { ids: Array.from(new Set([...existing, storyId])).slice(-300) };
    });
    return true;
  } catch (err) {
    console.warn('[Traditio Firestore] Erro ao apagar destaque:', err);
    return false;
  }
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
 * Real-time subscription to ONLY the 1-on-1 Nutium DM threads involving `myCitizenId`.
 * Uses a single-field `array-contains` query (auto-indexed by Firestore, no composite index needed)
 * so we never download unrelated heavy `app_state` docs (parties, other users' DMs, etc.).
 */
export function subscribeToUserDms(
  myCitizenId: string,
  onThreads: (threads: FirestoreDmThread[]) => void,
): Unsubscribe {
  const cleanMe = myCitizenId.trim();
  const dmQuery = query(
    collection(db, 'app_state'),
    where('participants', 'array-contains', cleanMe),
    limit(DMS_QUERY_LIMIT),
  );
  return onSnapshot(
    dmQuery,
    (snapshot) => {
      logFirestoreRead('app_state (dms snapshot)', snapshot.docChanges().length || snapshot.size);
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
    logFirestoreRead(`app_state/${docId} (dm send tx)`);
    logFirestoreWrite(`app_state/${docId} (dm send tx)`);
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
    logFirestoreRead(`app_state/${docId} (dm send tx)`);
    logFirestoreWrite(`app_state/${docId} (dm send tx)`);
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
      const prevWatermark = existingLastRead[cleanMe] ?? 0;
      const hasUnreadIncomingFlag = existing.some(
        (m) => String(m.senderCitizenId || '').trim() !== cleanMe && !m.read,
      );
      // Guard: abort with ZERO writes if all incoming messages are already covered by watermark & read flag
      if (!hasUnreadIncomingFlag && prevWatermark >= maxIncomingTs) {
        return;
      }
      const nextWatermark = Math.max(prevWatermark, readTimestamp, maxIncomingTs);
      const updated = existing.map((m) => {
        if (String(m.senderCitizenId || '').trim() !== cleanMe && !m.read) {
          return sanitizeDmMessage({ ...m, read: true });
        }
        return sanitizeDmMessage(m);
      });
      logFirestoreWrite(`app_state/${docId} (markRead)`);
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
      logFirestoreRead('app_state/nutium_follows (snapshot)');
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
  const deduped = Array.from(new Set(followingIds)).sort();
  const sig = stableSerialize(deduped);
  if (sig && lastFollowListSig.get(followerCitizenId) === sig) {
    return true;
  }
  const user = await ensureFirebaseAuth();
  if (!user) return false;
  try {
    logFirestoreWrite(`app_state/nutium_follows (${followerCitizenId})`);
    await setDoc(
      doc(db, 'app_state', 'nutium_follows'),
      {
        map: {
          [followerCitizenId]: deduped,
        },
        updatedAt: Date.now(),
      },
      { merge: true },
    );
    if (sig) lastFollowListSig.set(followerCitizenId, sig);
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
  const payload = {
    fullName: profile.fullName || profile.nutiumUsername || 'Usuário',
    nutiumUsername: profile.nutiumUsername || '',
    bio: profile.bio || '',
  };
  const sig = stableSerialize(payload);
  if (sig && lastUserProfileSig.get(user.uid) === sig) {
    return;
  }
  try {
    logFirestoreWrite(`users/${user.uid} (profile)`);
    await setDoc(
      doc(db, 'users', user.uid),
      {
        ...payload,
        updatedAt: Date.now(),
      },
      { merge: true },
    );
    if (sig) lastUserProfileSig.set(user.uid, sig);
  } catch (err) {
    console.warn('[Traditio Firestore] Erro ao sincronizar perfil:', err);
  }
}
