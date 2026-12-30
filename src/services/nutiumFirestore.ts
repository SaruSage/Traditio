import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, ensureFirebaseAuth } from '../lib/firebase';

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
  updatedAt: number;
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
      const items: FirestorePost[] = snapshot.docs.map((d) => {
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
  const user = await ensureFirebaseAuth();
  if (!user) return false;
  try {
    await deleteDoc(doc(db, 'posts', postId));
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
      const data = snap.data() as { items?: FirestoreStory[] };
      const items = Array.isArray(data.items) ? data.items : [];
      onStories(items);
    },
    (err) => {
      console.warn('[Traditio Firestore] Erro ao ler destaques:', err);
    },
  );
}

export async function createStoryInFirestore(story: FirestoreStory): Promise<boolean> {
  const user = await ensureFirebaseAuth();
  if (!user) return false;
  try {
    const ref = doc(db, 'app_state', 'nutium_stories');
    const snap = await getDoc(ref);
    const existing: FirestoreStory[] =
      snap.exists() && Array.isArray(snap.data()?.items)
        ? (snap.data().items as FirestoreStory[])
        : [];
    // Keep up to 12 most recent stories within Firestore 1MB doc limit
    const next = [story, ...existing.filter((s) => s.id !== story.id)].slice(0, 12);
    await setDoc(ref, { items: next, updatedAt: Date.now() }, { merge: true });
    return true;
  } catch (err) {
    console.warn('[Traditio Firestore] Erro ao salvar destaque:', err);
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
 * Real-time subscription to all 1-on-1 Nutium DM threads involving `myCitizenId`.
 * Stored inside `app_state/nutium_dm__*` so existing Firestore rules allow read/write immediately.
 */
export function subscribeToUserDms(
  myCitizenId: string,
  onThreads: (threads: FirestoreDmThread[]) => void,
): Unsubscribe {
  const cleanMe = myCitizenId.trim();
  return onSnapshot(
    collection(db, 'app_state'),
    (snapshot) => {
      const threads: FirestoreDmThread[] = [];
      snapshot.docs.forEach((d) => {
        if (!d.id.startsWith('nutium_dm__')) return;
        const data = d.data() as Partial<FirestoreDmThread>;
        const participants = Array.isArray(data.participants)
          ? data.participants.map((p) => String(p).trim())
          : [];
        if (!participants.includes(cleanMe)) return;
        threads.push({
          chatId: d.id,
          participants,
          messages: Array.isArray(data.messages) ? data.messages : [],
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

export async function sendDmMessagesToFirestore(
  myCitizenId: string,
  otherCitizenId: string,
  newMessages: FirestoreDmMessage[],
): Promise<boolean> {
  const cleanMe = myCitizenId.trim();
  const cleanOther = otherCitizenId.trim();
  if (!cleanMe || !cleanOther || cleanMe === cleanOther || newMessages.length === 0) return false;
  const user = await ensureFirebaseAuth();
  if (!user) return false;
  try {
    const docId = buildDmDocId(cleanMe, cleanOther);
    const ref = doc(db, 'app_state', docId);
    const sanitizedNew = newMessages.map(sanitizeDmMessage);

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const existing: FirestoreDmMessage[] =
        snap.exists() && Array.isArray(snap.data()?.messages)
          ? (snap.data().messages as FirestoreDmMessage[]).map(sanitizeDmMessage)
          : [];
      const existingIds = new Set(existing.map((m) => m.id));
      const merged = [
        ...existing,
        ...sanitizedNew.filter((m) => !existingIds.has(m.id)),
      ]
        .sort((a, b) => a.createdAt - b.createdAt)
        .slice(-100);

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
    console.error('[Traditio Firestore] Erro ao enviar mensagem:', err);
    return false;
  }
}

export async function markDmThreadReadInFirestore(
  myCitizenId: string,
  otherCitizenId: string,
): Promise<void> {
  const cleanMe = myCitizenId.trim();
  const cleanOther = otherCitizenId.trim();
  if (!cleanMe || !cleanOther || cleanMe === cleanOther) return;
  const user = await ensureFirebaseAuth();
  if (!user) return;
  try {
    const docId = buildDmDocId(cleanMe, cleanOther);
    const ref = doc(db, 'app_state', docId);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const existing: FirestoreDmMessage[] = Array.isArray(snap.data()?.messages)
        ? (snap.data().messages as FirestoreDmMessage[])
        : [];
      let changed = false;
      const updated = existing.map((m) => {
        if (m.senderCitizenId !== cleanMe && !m.read) {
          changed = true;
          return sanitizeDmMessage({ ...m, read: true });
        }
        return sanitizeDmMessage(m);
      });
      if (!changed) return;
      tx.set(ref, { messages: updated, updatedAt: Date.now() }, { merge: true });
    });
  } catch (err) {
    console.warn('[Traditio Firestore] Erro ao marcar leitura:', err);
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
