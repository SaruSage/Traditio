import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { NutiumUserAvatar } from './NutiumIcons';
import {
  getDeletedPostIds,
  subscribeToPosts,
  subscribeToStories,
  updatePostInFirestore,
} from '../services/nutiumFirestore';
import { syncMemorialFromNutiumStorage } from '../utils/memorialStore';
import { loadSession } from '../utils/sessionStorage';
import { ensureFirebaseAuth } from '../lib/firebase';

export interface HomeCarouselItem {
  kind: 'post' | 'story';
  id: string;
  imageIndex: number;
  authorName: string;
  authorPhotoUrl?: string;
  image?: string;
  caption: string;
  likesCount: number;
  favorited: boolean;
  reported?: boolean;
  createdAt: number;
}

interface HomeFeedCarouselProps {
  isLoggedIn?: boolean;
  speedSeconds?: number;
  autoPlay?: boolean;
  onToggleAutoPlay?: () => void;
  onOpenItem: (item: HomeCarouselItem, action: 'comments' | 'menu' | 'view') => void;
}

const POSTS_STORAGE_KEY = 'traditio_nutium_posts_v1';
const STORIES_STORAGE_KEY = 'traditio_nutium_stories_v1';
const REPORTED_POSTS_STORAGE_KEY = 'traditio_nutium_reported_posts_v1';

interface RawPost {
  id: string;
  authorName: string;
  authorPhotoUrl?: string;
  caption?: string;
  images?: string[];
  likesCount?: number;
  favorited?: boolean;
  createdAt?: number;
  deletedByGov?: boolean;
}

interface RawStory {
  id: string;
  authorName: string;
  photos?: string[];
  captions?: { text?: string }[];
  createdAt?: number;
  deletedByGov?: boolean;
}

function getReportedPostsKey(): string {
  const session = loadSession();
  const cid = session ? (session.userId || `user-${session.createdAt}`).trim() : '';
  return cid ? `${REPORTED_POSTS_STORAGE_KEY}_${cid}` : REPORTED_POSTS_STORAGE_KEY;
}

function loadCarouselItems(): HomeCarouselItem[] {
  const items: HomeCarouselItem[] = [];
  const deletedIds = getDeletedPostIds();
  let reportedIds = new Set<string>();

  try {
    const rawReported =
      window.localStorage.getItem(getReportedPostsKey()) ??
      window.localStorage.getItem(REPORTED_POSTS_STORAGE_KEY);
    if (rawReported) {
      const parsed = JSON.parse(rawReported);
      if (Array.isArray(parsed)) {
        reportedIds = new Set(parsed.filter((x): x is string => typeof x === 'string'));
      }
    }
  } catch {
    // Ignore storage error
  }

  try {
    const rawPosts = window.localStorage.getItem(POSTS_STORAGE_KEY);
    if (rawPosts) {
      const parsed = JSON.parse(rawPosts) as RawPost[];
      if (Array.isArray(parsed)) {
        for (const p of parsed) {
          if (!p?.id || p.deletedByGov || deletedIds.has(p.id)) continue;
          if (reportedIds.has(p.id)) {
            items.push({
              kind: 'post',
              id: p.id,
              imageIndex: 0,
              authorName: p.authorName || 'Usuário',
              authorPhotoUrl: p.authorPhotoUrl,
              image: undefined,
              caption: p.caption || '',
              likesCount: typeof p.likesCount === 'number' ? p.likesCount : 0,
              favorited: Boolean(p.favorited),
              reported: true,
              createdAt: typeof p.createdAt === 'number' ? p.createdAt : 0,
            });
            continue;
          }
          const validImages = (p.images ?? []).filter((img) => Boolean(img && img.trim()));
          if (validImages.length === 0) {
            items.push({
              kind: 'post',
              id: p.id,
              imageIndex: 0,
              authorName: p.authorName || 'Usuário',
              authorPhotoUrl: p.authorPhotoUrl,
              image: undefined,
              caption: p.caption || '',
              likesCount: typeof p.likesCount === 'number' ? p.likesCount : 0,
              favorited: Boolean(p.favorited),
              createdAt: typeof p.createdAt === 'number' ? p.createdAt : 0,
            });
          } else {
            // Render each photo in a multi-photo post as its own carousel card (carousel only)
            validImages.forEach((img, idx) => {
              items.push({
                kind: 'post',
                id: p.id,
                imageIndex: idx,
                authorName: p.authorName || 'Usuário',
                authorPhotoUrl: p.authorPhotoUrl,
                image: img,
                caption: p.caption || '',
                likesCount: typeof p.likesCount === 'number' ? p.likesCount : 0,
                favorited: Boolean(p.favorited),
                createdAt: (typeof p.createdAt === 'number' ? p.createdAt : 0) - idx * 0.001,
              });
            });
          }
        }
      }
    }
  } catch {
    // Ignore storage error
  }

  try {
    const rawStories = window.localStorage.getItem(STORIES_STORAGE_KEY);
    if (rawStories) {
      const parsed = JSON.parse(rawStories) as RawStory[];
      if (Array.isArray(parsed)) {
        for (const s of parsed) {
          if (!s?.id || s.deletedByGov) continue;
          const firstCaption = (s.captions ?? [])
            .map((c) => c.text?.trim())
            .filter(Boolean)
            .join(' ');
          const validPhotos = (s.photos ?? []).filter((img) => Boolean(img && img.trim()));
          if (validPhotos.length === 0) {
            items.push({
              kind: 'story',
              id: s.id,
              imageIndex: 0,
              authorName: s.authorName || 'Usuário',
              image: undefined,
              caption: firstCaption,
              likesCount: 0,
              favorited: false,
              createdAt: typeof s.createdAt === 'number' ? s.createdAt : 0,
            });
          } else {
            validPhotos.forEach((img, idx) => {
              items.push({
                kind: 'story',
                id: s.id,
                imageIndex: idx,
                authorName: s.authorName || 'Usuário',
                image: img,
                caption: firstCaption,
                likesCount: 0,
                favorited: false,
                createdAt: (typeof s.createdAt === 'number' ? s.createdAt : 0) - idx * 0.001,
              });
            });
          }
        }
      }
    }
  } catch {
    // Ignore storage error
  }

  items.sort((a, b) => b.createdAt - a.createdAt);
  return items;
}

export function HomeFeedCarousel({
  isLoggedIn = false,
  speedSeconds = 10,
  autoPlay = true,
  onToggleAutoPlay,
  onOpenItem,
}: HomeFeedCarouselProps) {
  const [items, setItems] = useState<HomeCarouselItem[]>(() => loadCarouselItems());
  const trackRef = useRef<HTMLDivElement | null>(null);
  const scrollPosRef = useRef(0);
  const isHoldingRef = useRef(false);
  const isDraggingRef = useRef(false);
  const dragStartXRef = useRef(0);
  const dragStartScrollRef = useRef(0);
  const didDragMoveRef = useRef(false);

  const clampedSpeedSec = Math.max(1, Math.min(20, speedSeconds));

  useEffect(() => {
    const refresh = () => setItems(loadCarouselItems());
    window.addEventListener('storage', refresh);
    window.addEventListener('traditio-nutium-updated', refresh);

    let active = true;
    let unsubPosts: (() => void) | null = null;
    let unsubStories: (() => void) | null = null;

    void ensureFirebaseAuth().then((user) => {
      if (!active || !user) return;

      unsubPosts = subscribeToPosts((remotePosts) => {
        if (!active) return;
        try {
          const existingRaw = window.localStorage.getItem(POSTS_STORAGE_KEY);
          const existing = existingRaw ? (JSON.parse(existingRaw) as RawPost[]) : [];
          const favMap = new Map(existing.map((p) => [p.id, Boolean(p.favorited)]));
          const remoteIds = new Set(remotePosts.map((rp) => rp.id));

          const deletedSet = getDeletedPostIds();
          const merged = [
            ...existing.filter(
              (lp) =>
                lp &&
                !remoteIds.has(lp.id) &&
                !deletedSet.has(lp.id) &&
                (lp as { syncStatus?: string }).syncStatus === 'local',
            ),
            ...remotePosts
              .filter((rp) => !deletedSet.has(rp.id))
              .map((rp) => ({
                ...rp,
                favorited: favMap.get(rp.id) ?? false,
                syncStatus: 'synced',
              })),
          ].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));

          window.localStorage.setItem(POSTS_STORAGE_KEY, JSON.stringify(merged));
          void syncMemorialFromNutiumStorage();
        } catch {
          // Ignore storage quota errors
        }
        refresh();
      });

      unsubStories = subscribeToStories((remoteStories) => {
        if (!active) return;
        try {
          const existingRaw = window.localStorage.getItem(STORIES_STORAGE_KEY);
          const existing = existingRaw ? (JSON.parse(existingRaw) as RawStory[]) : [];
          const remoteIds = new Set(remoteStories.map((rs) => rs.id));
          const merged = [
            ...remoteStories,
            ...existing.filter((ls) => ls && !remoteIds.has(ls.id)),
          ].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
          window.localStorage.setItem(STORIES_STORAGE_KEY, JSON.stringify(merged));
        } catch {
          // Ignore storage quota errors
        }
        refresh();
      });
    });

    return () => {
      active = false;
      window.removeEventListener('storage', refresh);
      window.removeEventListener('traditio-nutium-updated', refresh);
      if (unsubPosts) unsubPosts();
      if (unsubStories) unsubStories();
    };
  }, []);

  // Right-to-left continuous auto-scroll with sub-pixel float accumulator
  // (prevents integer scrollLeft rounding from stalling the carousel above ~11s / high refresh rates)
  useEffect(() => {
    if (!autoPlay || items.length <= 1) return;
    const initialEl = trackRef.current;
    if (initialEl) {
      scrollPosRef.current = initialEl.scrollLeft;
    }
    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min(100, Math.max(0, now - lastTime)) / 1000;
      lastTime = now;

      const el = trackRef.current;
      if (el && !isHoldingRef.current && !isDraggingRef.current) {
        const halfWidth = el.scrollWidth / 2;
        if (halfWidth > 0) {
          const viewportW = el.clientWidth || 390;
          const cardW = viewportW * 0.95;
          const travelPx = viewportW + cardW;
          const pxPerSec = travelPx / clampedSpeedSec;
          let next = scrollPosRef.current + pxPerSec * dt;
          if (next >= halfWidth) next -= halfWidth;
          if (next < 0) next += halfWidth;
          scrollPosRef.current = next;
          el.scrollLeft = next;
        }
      }
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [autoPlay, items.length, clampedSpeedSec]);

  function handleUnreportItem(postId: string) {
    try {
      const key = getReportedPostsKey();
      const raw =
        window.localStorage.getItem(key) ??
        window.localStorage.getItem(REPORTED_POSTS_STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      const next = Array.isArray(parsed)
        ? parsed.filter((id): id is string => typeof id === 'string' && id !== postId)
        : [];
      window.localStorage.setItem(key, JSON.stringify(next));
      window.dispatchEvent(new Event('traditio-nutium-updated'));
    } catch {
      // Ignore storage error
    }
    setItems(loadCarouselItems());
  }

  function handleToggleLike(item: HomeCarouselItem) {
    if (!isLoggedIn) return;
    if (item.kind !== 'post') {
      onOpenItem(item, 'view');
      return;
    }

    const nextFav = !item.favorited;
    const nextLikes = Math.max(0, item.likesCount + (nextFav ? 1 : -1));

    setItems((prev) =>
      prev.map((it) =>
        it.kind === 'post' && it.id === item.id
          ? { ...it, favorited: nextFav, likesCount: nextLikes }
          : it,
      ),
    );

    try {
      const raw = window.localStorage.getItem(POSTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as RawPost[];
        if (Array.isArray(parsed)) {
          const updated = parsed.map((p) =>
            p.id === item.id ? { ...p, favorited: nextFav, likesCount: nextLikes } : p,
          );
          window.localStorage.setItem(POSTS_STORAGE_KEY, JSON.stringify(updated));
          window.dispatchEvent(new Event('traditio-nutium-updated'));
        }
      }
    } catch {
      // Ignore storage error
    }

    void updatePostInFirestore(item.id, { likesCount: nextLikes });
  }

  function handlePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button')) {
      isHoldingRef.current = true;
      return;
    }
    isHoldingRef.current = true;
    isDraggingRef.current = true;
    didDragMoveRef.current = false;
    dragStartXRef.current = e.clientX;
    dragStartScrollRef.current = trackRef.current?.scrollLeft ?? 0;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors
    }
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!isDraggingRef.current || !trackRef.current) return;
    const dx = e.clientX - dragStartXRef.current;
    if (Math.abs(dx) > 5) {
      didDragMoveRef.current = true;
    }
    const el = trackRef.current;
    const halfWidth = el.scrollWidth / 2;
    let next = dragStartScrollRef.current - dx;
    if (items.length > 1 && halfWidth > 0) {
      while (next < 0) next += halfWidth;
      while (next >= halfWidth) next -= halfWidth;
    }
    scrollPosRef.current = next;
    el.scrollLeft = next;
  }

  function handlePointerEnd() {
    if (trackRef.current) {
      scrollPosRef.current = trackRef.current.scrollLeft;
    }
    isHoldingRef.current = false;
    isDraggingRef.current = false;
  }

  if (items.length === 0) {
    return null;
  }

  // Duplicate list when > 1 item for seamless looping
  const renderedItems = items.length > 1 ? [...items, ...items] : items;

  return (
    <section
      className="home-carousel-wrap"
      aria-label="Carrossel de publicados e destaques da Nutium"
    >
      <div
        ref={trackRef}
        className="home-carousel-track"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onPointerLeave={handlePointerEnd}
      >
        {renderedItems.map((item, idx) => (
          <article
            key={`${item.kind}-${item.id}-${item.imageIndex}-${idx}`}
            className="home-carousel-card"
            onClick={() => {
              if (isLoggedIn && !didDragMoveRef.current) {
                onOpenItem(item, 'view');
              }
            }}
          >
            {/* Header matching Nutium post mold, with white thinner border */}
            <div className="home-carousel-head">
              <div className="home-carousel-author">
                <NutiumUserAvatar size={28} imageUrl={item.authorPhotoUrl} />
                <span className="home-carousel-author-name">{item.authorName}</span>
                {item.kind === 'story' && (
                  <span className="home-carousel-badge">Destaque</span>
                )}
              </div>

              {isLoggedIn && (
                <div className="home-carousel-actions">
                  <button
                    type="button"
                    className="home-carousel-icon-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenItem(item, 'menu');
                    }}
                    aria-label="Mais opções no Nutium"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <circle cx="12" cy="5.2" r="2" fill="#FFFFFF" />
                      <circle cx="12" cy="12" r="2" fill="#FFFFFF" />
                      <circle cx="12" cy="18.8" r="2" fill="#FFFFFF" />
                    </svg>
                  </button>

                  <button
                    type="button"
                    className="home-carousel-icon-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenItem(item, 'comments');
                    }}
                    aria-label="Comentar no Nutium"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path
                        d="M20.5 11.7C20.5 16.1 16.7 19.7 12 19.7C10.56 19.7 9.21 19.36 8.02 18.76L3.5 20.2L4.78 16.18C3.97 14.88 3.5 13.34 3.5 11.7C3.5 7.3 7.3 3.7 12 3.7C16.7 3.7 20.5 7.3 20.5 11.7Z"
                        stroke="#FFFFFF"
                        strokeWidth="1.8"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>

                  <button
                    type="button"
                    className="home-carousel-like-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleLike(item);
                    }}
                    aria-label={item.favorited ? 'Descurtir' : 'Curtir'}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path
                        d="M12 20.2L10.65 18.96C5.85 14.62 2.7 11.75 2.7 8.3C2.7 5.5 4.92 3.6 7.65 3.6C9.22 3.6 10.75 4.35 12 5.55C13.25 4.35 14.78 3.6 16.35 3.6C19.08 3.6 21.3 5.5 21.3 8.3C21.3 11.75 18.15 14.62 13.35 18.96L12 20.2Z"
                        fill={item.favorited ? '#FFFFFF' : 'none'}
                        stroke="#FFFFFF"
                        strokeWidth="1.8"
                        strokeLinejoin="round"
                      />
                    </svg>
                    {item.kind === 'post' && (
                      <span className="home-carousel-like-count">{item.likesCount}</span>
                    )}
                  </button>
                </div>
              )}
            </div>

            {/* Preview image / text body */}
            <div className="home-carousel-media">
              {item.reported ? (
                <div className="home-carousel-reported-box">
                  <svg
                    className="nutium-reported-icon"
                    width="38"
                    height="38"
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="9.2" stroke="currentColor" strokeWidth="2.1" />
                    <line
                      x1="5.6"
                      y1="5.6"
                      x2="18.4"
                      y2="18.4"
                      stroke="currentColor"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                    />
                  </svg>
                  <button
                    type="button"
                    className="nutium-reported-show-btn nutium-reported-show-btn--sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleUnreportItem(item.id);
                    }}
                  >
                    Remostrar
                  </button>
                </div>
              ) : item.image ? (
                <img
                  src={item.image}
                  alt={item.caption || `Publicado de ${item.authorName}`}
                  className="home-carousel-img"
                  draggable={false}
                />
              ) : (
                <p className="home-carousel-text-only">
                  {item.caption || `Destaque de ${item.authorName}`}
                </p>
              )}
            </div>

            {!item.reported && item.image && item.caption && (
              <p className="home-carousel-caption">{item.caption}</p>
            )}
          </article>
        ))}
      </div>

      {items.length > 1 && onToggleAutoPlay && (
        <div className="home-carousel-playback-row">
          <button
            type="button"
            className="home-carousel-playback-btn"
            onClick={onToggleAutoPlay}
            aria-label={autoPlay ? 'Pausar carrossel' : 'Retomar carrossel'}
            aria-pressed={!autoPlay}
          >
            {autoPlay ? (
              <svg width="24" height="24" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <rect x="4.5" y="3" width="3.5" height="14" rx="1.75" fill="#FFFFFF" />
                <rect x="12" y="3" width="3.5" height="14" rx="1.75" fill="#FFFFFF" />
              </svg>
            ) : (
              <svg width="24" height="24" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path
                  d="M6.2 4.1C6.2 3.25 7.12 2.72 7.85 3.16L16.35 8.31C17.05 8.74 17.05 9.76 16.35 10.19L7.85 15.34C7.12 15.78 6.2 15.25 6.2 14.4V4.1Z"
                  fill="#FFFFFF"
                />
              </svg>
            )}
          </button>
        </div>
      )}
    </section>
  );
}
