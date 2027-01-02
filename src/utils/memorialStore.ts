import { jsPDF } from 'jspdf';
import { mutateAppStateDoc, saveAppStateDoc } from '../services/traditioFirestore';
import {
  fetchPostsOnce,
  fetchStoriesOnce,
  getDeletedPostIds,
  getDeletedStoryIds,
} from '../services/nutiumFirestore';

export type MemorialPhotoSource = 'publicado' | 'destaque' | 'upload';

export interface MemorialPhoto {
  id: string;
  dataUrl: string;
  authorName: string;
  source?: MemorialPhotoSource;
  createdAt: number;
}

export const MEMORIAL_UPDATED_EVENT = 'traditio-memorial-updated';

const DB_NAME = 'traditio_memorial_db_v1';
const STORE_NAME = 'photos';
const CLOSED_KEY = 'traditio_memorial_closed_v1';
const EXCLUDED_KEY = 'traditio_memorial_excluded_ids_v1';
const NUTIUM_POSTS_KEY = 'traditio_nutium_posts_v1';
const NUTIUM_STORIES_KEY = 'traditio_nutium_stories_v1';

function loadExcludedIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(EXCLUDED_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((x): x is string => typeof x === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

function addExcludedId(photoId: string): void {
  try {
    const next = loadExcludedIds();
    next.add(photoId);
    window.localStorage.setItem(EXCLUDED_KEY, JSON.stringify(Array.from(next)));
    void mutateAppStateDoc('memorial', (current) => {
      const cloudExcluded = Array.isArray(current.excludedIds)
        ? (current.excludedIds as string[]).filter((x): x is string => typeof x === 'string')
        : [];
      return { excludedIds: Array.from(new Set([...cloudExcluded, photoId])) };
    });
  } catch {
    // Ignore storage errors
  }
}

export function isMemorialClosed(): boolean {
  try {
    return window.localStorage.getItem(CLOSED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setMemorialClosed(closed: boolean): void {
  try {
    window.localStorage.setItem(CLOSED_KEY, closed ? 'true' : 'false');
    void saveAppStateDoc('memorial', { closed });
    window.dispatchEvent(new Event(MEMORIAL_UPDATED_EVENT));
  } catch {
    // Ignore storage errors
  }
}

function openMemorialDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadMemorialPhotos(): Promise<MemorialPhoto[]> {
  try {
    await syncMemorialFromNutiumStorage();
    const excluded = loadExcludedIds();
    const db = await openMemorialDb();
    return await new Promise<MemorialPhoto[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = ((req.result as MemorialPhoto[]) ?? []).filter(
          (item) => !excluded.has(item.id),
        );
        items.sort((a, b) => b.createdAt - a.createdAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch (error) {
    console.error('[Traditio Memorial] Falha ao carregar fotos:', error);
    return [];
  }
}

/**
 * Imports Nutium public posts and stories into the Memorial without treating truncated
 * local caches as evidence that an already archived photo was deleted.
 */
export async function syncMemorialFromNutiumStorage(): Promise<void> {
  try {
    const excluded = loadExcludedIds();
    const deletedPosts = getDeletedPostIds();
    const deletedStories = getDeletedStoryIds();
    const toUpsert: MemorialPhoto[] = [];
    const [remotePosts, remoteStories] = await Promise.all([
      fetchPostsOnce(),
      fetchStoriesOnce(),
    ]);

    const localPosts = (() => {
      try {
        const raw = window.localStorage.getItem(NUTIUM_POSTS_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed)
          ? (parsed as {
              id?: string;
              authorName?: string;
              images?: string[];
              createdAt?: number;
              deletedByGov?: boolean;
            }[])
          : [];
      } catch (error) {
        console.warn('[Traditio Memorial] Cache local de publicações inválido:', error);
        return [];
      }
    })();
    const localStories = (() => {
      try {
        const raw = window.localStorage.getItem(NUTIUM_STORIES_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed)
          ? (parsed as {
              id?: string;
              authorName?: string;
              photos?: string[];
              createdAt?: number;
              deletedByGov?: boolean;
            }[])
          : [];
      } catch (error) {
        console.warn('[Traditio Memorial] Cache local de destaques inválido:', error);
        return [];
      }
    })();

    const postsById = new Map(
      localPosts.filter((post) => post?.id).map((post) => [post.id!, post]),
    );
    remotePosts.forEach((post) => {
      const localPost = postsById.get(post.id);
      postsById.set(post.id, { ...post, deletedByGov: localPost?.deletedByGov });
    });
    for (const post of postsById.values()) {
      if (
        !post.id ||
        post.deletedByGov ||
        deletedPosts.has(post.id) ||
        !Array.isArray(post.images)
      ) {
        continue;
      }
      post.images.forEach((dataUrl, idx) => {
        if (!dataUrl || !dataUrl.trim()) return;
        const id = `nutium-post-${post.id}-img-${idx}`;
        if (excluded.has(id)) return;
        toUpsert.push({
          id,
          dataUrl,
          authorName: post.authorName?.trim() || 'Usuário',
          source: 'publicado',
          createdAt: (typeof post.createdAt === 'number' ? post.createdAt : Date.now()) + idx,
        });
      });
    }

    const storiesById = new Map(
      localStories.filter((story) => story?.id).map((story) => [story.id!, story]),
    );
    remoteStories.forEach((story) => {
      const localStory = storiesById.get(story.id);
      storiesById.set(story.id, { ...story, deletedByGov: localStory?.deletedByGov });
    });
    for (const story of storiesById.values()) {
      if (
        !story.id ||
        story.deletedByGov ||
        deletedStories.has(story.id) ||
        !Array.isArray(story.photos)
      ) {
        continue;
      }
      story.photos.forEach((dataUrl, idx) => {
        if (!dataUrl || !dataUrl.trim()) return;
        const id = `nutium-story-${story.id}-img-${idx}`;
        if (excluded.has(id)) return;
        toUpsert.push({
          id,
          dataUrl,
          authorName: story.authorName?.trim() || 'Usuário',
          source: 'destaque',
          createdAt: (typeof story.createdAt === 'number' ? story.createdAt : Date.now()) + idx,
        });
      });
    }

    const db = await openMemorialDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const item of toUpsert) store.put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (error) {
    console.error('[Traditio Memorial] Falha ao sincronizar mídias do Nutium:', error);
  }
}

/**
 * Permanently purges Memorial photos belonging to a deleted post or specific removed images.
 */
export async function purgePostPhotosFromMemorial(
  postId: string,
  removedDataUrls?: string[],
): Promise<void> {
  try {
    const prefix = `nutium-post-${postId}-img-`;
    const removedSet = new Set(
      (removedDataUrls ?? []).filter((u): u is string => typeof u === 'string' && u.length > 0),
    );
    const db = await openMemorialDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getAllReq = store.getAll();
      getAllReq.onsuccess = () => {
        const existing = (getAllReq.result as MemorialPhoto[]) ?? [];
        for (const item of existing) {
          if (!item?.id) continue;
          const matchesPrefix = item.id.startsWith(prefix);
          const matchesRemovedUrl = removedSet.size > 0 && removedSet.has(item.dataUrl);
          // When removing specific images from an edited post, remove matching URLs and stale indices;
          // when deleting the whole post (removedDataUrls undefined or all), remove all prefix matches too.
          if (matchesRemovedUrl || (!removedDataUrls && matchesPrefix)) {
            store.delete(item.id);
          } else if (removedDataUrls && matchesPrefix) {
            // Re-index will cleanly re-insert surviving photos right after via syncMemorialFromNutiumStorage
            store.delete(item.id);
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    await syncMemorialFromNutiumStorage();
    window.dispatchEvent(new Event(MEMORIAL_UPDATED_EVENT));
  } catch {
    // Ignore IndexedDB errors
  }
}

/**
 * Permanently purges Memorial photos belonging to a deleted story (destaque).
 */
export async function purgeStoryPhotosFromMemorial(
  storyId: string,
  removedDataUrls?: string[],
): Promise<void> {
  try {
    const prefix = `nutium-story-${storyId}-img-`;
    const removedSet = new Set(
      (removedDataUrls ?? []).filter((u): u is string => typeof u === 'string' && u.length > 0),
    );
    const db = await openMemorialDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getAllReq = store.getAll();
      getAllReq.onsuccess = () => {
        const existing = (getAllReq.result as MemorialPhoto[]) ?? [];
        for (const item of existing) {
          if (!item?.id) continue;
          if (item.id.startsWith(prefix) || (removedSet.size > 0 && removedSet.has(item.dataUrl))) {
            store.delete(item.id);
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    await syncMemorialFromNutiumStorage();
    window.dispatchEvent(new Event(MEMORIAL_UPDATED_EVENT));
  } catch {
    // Ignore IndexedDB errors
  }
}

export async function addMemorialPhoto(input: {
  dataUrl: string;
  authorName: string;
  source?: MemorialPhotoSource;
}): Promise<MemorialPhoto> {
  const photo: MemorialPhoto = {
    id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    dataUrl: input.dataUrl,
    authorName: input.authorName.trim() || 'Visitante',
    source: input.source ?? 'publicado',
    createdAt: Date.now(),
  };
  const db = await openMemorialDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(photo);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  window.dispatchEvent(new Event(MEMORIAL_UPDATED_EVENT));
  return photo;
}

export async function addMemorialPhotosFromNutium(input: {
  images: string[];
  authorName: string;
  source: 'publicado' | 'destaque';
}): Promise<void> {
  const valid = input.images.filter((img) => Boolean(img && img.trim()));
  if (valid.length === 0) return;
  try {
    const db = await openMemorialDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const now = Date.now();
      valid.forEach((dataUrl, idx) => {
        const photo: MemorialPhoto = {
          id: `mem-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          dataUrl,
          authorName: input.authorName.trim() || 'Usuário',
          source: input.source,
          createdAt: now + idx,
        };
        store.put(photo);
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    window.dispatchEvent(new Event(MEMORIAL_UPDATED_EVENT));
  } catch {
    // Ignore IndexedDB errors
  }
}

export async function deleteMemorialPhoto(photoId: string): Promise<void> {
  addExcludedId(photoId);
  const db = await openMemorialDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(photoId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  window.dispatchEvent(new Event(MEMORIAL_UPDATED_EVENT));
}

export function compressImageFileToDataUrl(file: File, maxDimension = 1280): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.onerror = () => reject(new Error('Imagem inválida'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Falha ao ler arquivo'));
    reader.readAsDataURL(file);
  });
}

export function triggerDataUrlDownload(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function generateNewYearCardDataUrl(recipientName?: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Deep royal Traditio blue background
  const grad = ctx.createLinearGradient(0, 0, 0, 1350);
  grad.addColorStop(0, '#002776');
  grad.addColorStop(0.55, '#071b4c');
  grad.addColorStop(1, '#041236');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1080, 1350);

  ctx.strokeStyle = '#F6BE28';
  ctx.lineWidth = 6;
  ctx.strokeRect(48, 48, 984, 1254);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#F6BE28';
  ctx.font = 'bold 76px Georgia, serif';
  ctx.fillText('FELIZ ANO NOVO!', 540, 430);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 38px sans-serif';
  ctx.fillText('MEMORIAL DA TRADIÇÃO', 540, 500);
  ctx.fillStyle = '#E6EEFF';
  ctx.font = '34px sans-serif';
  ctx.fillText(recipientName ? `Dedicado a ${recipientName}` : 'Obrigado por participar!', 540, 660);
  return canvas.toDataURL('image/png');
}

/**
 * Generates and downloads an A4 PDF containing the official República de Traditio
 * New Year's document with the user's registered document name on the dedication line.
 */
export async function downloadNewYearOfficialPdf(recipientName?: string): Promise<void> {
  const docUrl = '/memorial/comunicado-ano-novo-2027.jpg';

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Falha ao carregar o comunicado oficial.'));
    el.src = docUrl;
  });

  const w = img.naturalWidth || 1500;
  const h = img.naturalHeight || 2000;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.drawImage(img, 0, 0, w, h);

  // Sample edge background for clean A4 margin match
  const edgePixel = ctx.getImageData(8, 8, 1, 1).data;
  const bgR = edgePixel[0];
  const bgG = edgePixel[1];
  const bgB = edgePixel[2];

  // Draw registered user name on the dedication line:
  // measured at y = 1871 (93.55%), x = 531..1076 (35.40%..71.73%), centerX = 804 (53.57%)
  const cleanName = (recipientName ?? '').trim();
  if (cleanName) {
    const maxTextWidth = w * 0.345; // fits neatly inside the underline
    let fontSize = Math.round(h * 0.022); // ~44px on 2000px height
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#122647';
    ctx.font = `italic 600 ${fontSize}px Georgia, "Times New Roman", serif`;

    while (ctx.measureText(cleanName).width > maxTextWidth && fontSize > 20) {
      fontSize -= 2;
      ctx.font = `italic 600 ${fontSize}px Georgia, "Times New Roman", serif`;
    }

    const centerX = w * 0.5357;
    const baselineY = h * 0.9355 - Math.round(h * 0.0045);
    ctx.fillText(cleanName, centerX, baselineY);
  }

  const composedDataUrl = canvas.toDataURL('image/jpeg', 0.94);

  // Create real A4 portrait PDF (210 x 297 mm)
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const pageH = 297;
  pdf.setFillColor(bgR, bgG, bgB);
  pdf.rect(0, 0, pageW, pageH, 'F');

  const ratio = w / h;
  let drawW = pageW;
  let drawH = pageW / ratio;
  if (drawH > pageH) {
    drawH = pageH;
    drawW = pageH * ratio;
  }
  const offsetX = (pageW - drawW) / 2;
  const offsetY = (pageH - drawH) / 2;

  pdf.addImage(composedDataUrl, 'JPEG', offsetX, offsetY, drawW, drawH, undefined, 'FAST');
  pdf.save('traditio-comunicado-ano-novo-2027.pdf');
}
