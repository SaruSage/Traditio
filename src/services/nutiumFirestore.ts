import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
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
  authorName: string;
  authorPhotoUrl?: string;
  caption: string;
  images: string[];
  likesCount: number;
  comments: FirestorePostComment[];
  createdAt: number;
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
          authorName: typeof data.authorName === 'string' ? data.authorName : 'Usuario',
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
      authorId: user.uid,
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
