import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { HomeFeedCarousel, type HomeCarouselItem } from '../components/HomeFeedCarousel';
import { MemorialHub } from '../components/MemorialHub';
import { NavUpTriangle } from '../components/GuestNavIcons';
import { ALL_APPS, ALL_APP_IDS, type AppId } from '../components/TraditioApps';
import type { NutiumInitialTarget } from './NutiumScreen';
import type { ProfileData } from './ProfileScreen';
import { loadManagedUsers } from '../utils/adminStore';

const MemorialAdminScreen = lazy(() =>
  import('./MemorialAdminScreen').then((m) => ({ default: m.MemorialAdminScreen })),
);
const TranslatorScreen = lazy(() =>
  import('./TranslatorScreen').then((m) => ({ default: m.TranslatorScreen })),
);
const BankScreen = lazy(() =>
  import('./BankScreen').then((m) => ({ default: m.BankScreen })),
);
const NutiumScreen = lazy(() =>
  import('./NutiumScreen').then((m) => ({ default: m.NutiumScreen })),
);
const ProfileScreen = lazy(() =>
  import('./ProfileScreen').then((m) => ({ default: m.ProfileScreen })),
);
const DocumentationScreen = lazy(() =>
  import('./DocumentationScreen').then((m) => ({ default: m.DocumentationScreen })),
);
const GamesScreen = lazy(() =>
  import('./GamesScreen').then((m) => ({ default: m.GamesScreen })),
);
const MapScreen = lazy(() =>
  import('./MapScreen').then((m) => ({ default: m.MapScreen })),
);
const AdminPanelScreen = lazy(() =>
  import('./AdminPanelScreen').then((m) => ({ default: m.AdminPanelScreen })),
);
const ResPublicaScreen = lazy(() =>
  import('./ResPublicaScreen').then((m) => ({ default: m.ResPublicaScreen })),
);
import { isPrimeMinisterRole } from '../utils/parliamentStore';
import { isMemorialClosed, MEMORIAL_UPDATED_EVENT } from '../utils/memorialStore';
import { TRADITIO_CLOUD_SYNC_EVENT } from '../services/traditioFirestore';
import { loadSession, type ProfileUpdates } from '../utils/sessionStorage';
import { TRADITIO_BLUE, useSystemThemeColor } from '../utils/systemThemeColor';
import { ensureFirebaseAuth } from '../lib/firebase';
import {
  getLocalDmReadMap,
  isDmMessageUnreadFor,
  NUTIUM_DM_READ_EVENT,
  subscribeToUserDms,
  type FirestoreDmThread,
} from '../services/nutiumFirestore';

interface GuestHomeScreenProps {
  onBackToWelcome: () => void;
  onExitKeepLoggedIn?: () => void;
  initialQuickApps?: AppId[];
  availableApps?: AppId[];
  userName?: string;
  userProfile?: ProfileData;
  isAdmin?: boolean;
  restrictedApps?: AppId[];
  bankFrozen?: boolean;
  bankBalance?: number;
  nutiumSuspended?: boolean;
  nutiumChatSuspended?: boolean;
  nutiumPostingSuspended?: boolean;
  onSessionSynced?: () => void;
  onProfileUpdated?: (updates: ProfileUpdates) => void;
  onQuickAppsSaved?: (apps: AppId[]) => void;
  registerBackHandler?: (handler: (() => boolean) | null) => void;
}

type NoticeState = 'opening' | 'open' | 'closing' | 'closed';
type LaunchTarget = AppId | 'configuracoes';

interface LaunchOverlayState {
  target: LaunchTarget;
  phase: 'grow' | 'fade';
}

const DEFAULT_GUEST_APPS: AppId[] = ['perfil', 'documentacao', 'mapas'];
const FONT_SCALE_STORAGE_KEY = 'traditio_font_scale_v1';

type DrawerPanelMode = 'apps' | 'settings';
type DrawerFadePhase = 'idle' | 'out' | 'in';

const CAROUSEL_SPEED_STORAGE_KEY = 'traditio_carousel_speed_sec_v1';
const CAROUSEL_AUTOPLAY_STORAGE_KEY = 'traditio_carousel_autoplay_v1';

function loadCarouselSpeed(): number {
  try {
    const raw = window.localStorage.getItem(CAROUSEL_SPEED_STORAGE_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : 10;
    if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= 20) return parsed;
  } catch {
    // Ignore storage errors
  }
  return 10;
}

function loadCarouselAutoPlay(): boolean {
  try {
    return window.localStorage.getItem(CAROUSEL_AUTOPLAY_STORAGE_KEY) !== 'false';
  } catch {
    return true;
  }
}

function loadFontScale(): number {
  try {
    const raw = window.localStorage.getItem(FONT_SCALE_STORAGE_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : 100;
    if (!Number.isNaN(parsed) && parsed >= 50 && parsed <= 150) return parsed;
  } catch {
    // Ignore storage errors
  }
  return 100;
}

function getIsDocumentFullscreen(): boolean {
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

export function GuestHomeScreen({
  onBackToWelcome,
  onExitKeepLoggedIn,
  initialQuickApps = DEFAULT_GUEST_APPS,
  availableApps = ALL_APP_IDS,
  userName,
  userProfile,
  isAdmin = false,
  restrictedApps = [],
  bankFrozen = false,
  bankBalance = 0,
  nutiumSuspended = false,
  nutiumChatSuspended = false,
  nutiumPostingSuspended = false,
  onSessionSynced,
  onProfileUpdated,
  onQuickAppsSaved,
  registerBackHandler,
}: GuestHomeScreenProps) {
  const hasCitizenship = Boolean(userProfile?.registrationNumber?.trim());
  const useSunMenu = hasCitizenship || isAdmin;
  const isCurrentlyPM = isPrimeMinisterRole(userProfile?.role);
  const [noticeState, setNoticeState] = useState<NoticeState>(() =>
    hasCitizenship ? 'closed' : 'opening',
  );
  const [isSunMenuOpen, setIsSunMenuOpen] = useState(false);
  const [restrictedNotice, setRestrictedNotice] = useState<string | null>(null);
  const [sunSpinKey, setSunSpinKey] = useState(1);

  // Drawer state & clockwise triangle rotation
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [triangleAngle, setTriangleAngle] = useState(0);

  // Quick-access apps (4 slots; null when emptied during edit)
  const [quickSlots, setQuickSlots] = useState<(AppId | null)[]>(initialQuickApps);
  const [isEditing, setIsEditing] = useState(false);
  const [errorShakeKey, setErrorShakeKey] = useState(0);
  const [showMissingError, setShowMissingError] = useState(false);

  // Active app screen & "Ainda por vir" state
  const [openApp, setOpenApp] = useState<AppId | 'adm' | 'memorial-adm' | null>(null);
  const [nutiumTarget, setNutiumTarget] = useState<NutiumInitialTarget | null>(null);
  const [nutiumDraftPhotos, setNutiumDraftPhotos] = useState<string[] | null>(null);
  const [unreadNutiumCount, setUnreadNutiumCount] = useState<number>(0);
  const [activeComingSoon, setActiveComingSoon] = useState<boolean>(false);
  const [memorialClosed, setMemorialClosed] = useState<boolean>(() => isMemorialClosed());

  useEffect(() => {
    const refreshMemorial = () => setMemorialClosed(isMemorialClosed());
    refreshMemorial();
    window.addEventListener(MEMORIAL_UPDATED_EVENT, refreshMemorial);
    window.addEventListener(TRADITIO_CLOUD_SYNC_EVENT, refreshMemorial);
    window.addEventListener('storage', refreshMemorial);
    return () => {
      window.removeEventListener(MEMORIAL_UPDATED_EVENT, refreshMemorial);
      window.removeEventListener(TRADITIO_CLOUD_SYNC_EVENT, refreshMemorial);
      window.removeEventListener('storage', refreshMemorial);
    };
  }, []);

  // Live count of unread incoming Nutium DM messages for the logged-in citizen
  const activeSessionSnapshot = loadSession();
  const loggedInCitizenId =
    Boolean(userProfile || userName || isAdmin) && activeSessionSnapshot
      ? (activeSessionSnapshot.userId || `user-${activeSessionSnapshot.createdAt}`).trim()
      : '';
  const dmThreadsRef = useRef<FirestoreDmThread[]>([]);

  useEffect(() => {
    if (!loggedInCitizenId) {
      dmThreadsRef.current = [];
      setUnreadNutiumCount(0);
      return;
    }

    const recomputeUnread = (threads: FirestoreDmThread[]) => {
      const localReadMap = getLocalDmReadMap(loggedInCitizenId);
      let total = 0;
      threads.forEach((t) => {
        t.messages.forEach((m) => {
          if (isDmMessageUnreadFor(loggedInCitizenId, t, m, localReadMap)) {
            total += 1;
          }
        });
      });
      setUnreadNutiumCount(total);
    };

    const handleLocalReadEvent = () => {
      recomputeUnread(dmThreadsRef.current);
    };
    window.addEventListener(NUTIUM_DM_READ_EVENT, handleLocalReadEvent);

    let active = true;
    let unsub: (() => void) | null = null;
    void ensureFirebaseAuth().then((user) => {
      if (!active || !user) return;
      unsub = subscribeToUserDms(loggedInCitizenId, (threads) => {
        if (!active) return;
        dmThreadsRef.current = threads;
        recomputeUnread(threads);
      });
    });

    return () => {
      active = false;
      window.removeEventListener(NUTIUM_DM_READ_EVENT, handleLocalReadEvent);
      if (unsub) unsub();
    };
  }, [loggedInCitizenId]);

  useSystemThemeColor(
    openApp === 'nutium'
      ? '#000000'
      : openApp === 'jogos'
        ? '#060914'
        : TRADITIO_BLUE,
  );
  const drawerBodyRef = useRef<HTMLDivElement | null>(null);

  // Settings panel inside white apps sheet (0.4s fade-out -> 0.35s fade-in)
  const [drawerPanelMode, setDrawerPanelMode] = useState<DrawerPanelMode>('apps');
  const [drawerFadePhase, setDrawerFadePhase] = useState<DrawerFadePhase>('idle');
  const [fontScale, setFontScale] = useState<number>(() => loadFontScale());
  const [carouselSpeedSec, setCarouselSpeedSec] = useState<number>(() => loadCarouselSpeed());
  const [carouselAutoPlay, setCarouselAutoPlay] = useState<boolean>(() => loadCarouselAutoPlay());
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => getIsDocumentFullscreen());
  const drawerFadeTimersRef = useRef<number[]>([]);

  // 300ms grow-to-white + 200ms fade-out launch transition (750ms for perfil circuit)
  const [launchOverlay, setLaunchOverlay] = useState<LaunchOverlayState | null>(null);
  const [isProfileTransition, setIsProfileTransition] = useState(false);
  const launchTimersRef = useRef<number[]>([]);

  // Sync initial apps when switching between guest and logged-in entry
  useEffect(() => {
    setQuickSlots(initialQuickApps);
  }, [initialQuickApps]);

  // Push a history entry when opening an internal app or expanding the apps drawer
  const prevOpenAppRef = useRef(openApp);
  const prevDrawerRef = useRef(isDrawerOpen);

  useEffect(() => {
    if (openApp && !prevOpenAppRef.current) {
      try {
        window.history.pushState({ traditioApp: openApp }, '');
      } catch {}
    }
    prevOpenAppRef.current = openApp;
  }, [openApp]);

  useEffect(() => {
    if (isDrawerOpen && !prevDrawerRef.current) {
      try {
        window.history.pushState({ traditioDrawer: true }, '');
      } catch {}
    }
    prevDrawerRef.current = isDrawerOpen;
  }, [isDrawerOpen]);

  useEffect(() => {
    if (!registerBackHandler) return;
    registerBackHandler(() => {
      if (openApp !== null) {
        setNutiumTarget(null);
        setNutiumDraftPhotos(null);
        setOpenApp(null);
        return true;
      }
      if (isDrawerOpen) {
        setIsDrawerOpen(false);
        setTriangleAngle((prev) => prev + 180);
        return true;
      }
      return false;
    });
    return () => registerBackHandler(null);
  }, [registerBackHandler, openApp, isDrawerOpen]);

  // Dismiss welcome notice automatically once the user obtains citizenship (NR)
  useEffect(() => {
    if (hasCitizenship) {
      setNoticeState('closed');
    }
  }, [hasCitizenship]);

  // Close the citizen sun menu when clicking/tapping outside it
  useEffect(() => {
    if (!isSunMenuOpen) return;
    function handleOutsidePointerDown(event: PointerEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.closest('.guest-sun-menu-wrap')) return;
      setIsSunMenuOpen(false);
    }
    document.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown);
    };
  }, [isSunMenuOpen]);

  // Finish opening animation after 500ms
  useEffect(() => {
    if (noticeState !== 'opening') return;
    const timer = window.setTimeout(() => setNoticeState('open'), 500);
    return () => window.clearTimeout(timer);
  }, [noticeState]);

  // Finish closing animation after 500ms
  useEffect(() => {
    if (noticeState !== 'closing') return;
    const timer = window.setTimeout(() => setNoticeState('closed'), 500);
    return () => window.clearTimeout(timer);
  }, [noticeState]);

  // Stop red bounce error after 1s
  useEffect(() => {
    if (!showMissingError) return;
    const timer = window.setTimeout(() => setShowMissingError(false), 1000);
    return () => window.clearTimeout(timer);
  }, [showMissingError]);

  // Cleanup launch & drawer fade timers on unmount
  useEffect(() => {
    return () => {
      launchTimersRef.current.forEach((t) => window.clearTimeout(t));
      launchTimersRef.current = [];
      drawerFadeTimersRef.current.forEach((t) => window.clearTimeout(t));
      drawerFadeTimersRef.current = [];
    };
  }, []);

  // Track browser fullscreen state changes (e.g. Esc key or mobile gesture)
  useEffect(() => {
    function handleFullscreenChange() {
      setIsFullscreen(getIsDocumentFullscreen());
    }
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, []);

  function triggerSunSpin() {
    setSunSpinKey((prev) => prev + 1);
  }

  function handleCloseNotice() {
    if (noticeState === 'closing' || noticeState === 'closed') return;
    triggerSunSpin();
    setNoticeState('closing');
  }

  function closeAppsDrawer() {
    setIsDrawerOpen(false);
    setTriangleAngle((prev) => prev + 180);
    setIsEditing(false);
    setShowMissingError(false);
    setActiveComingSoon(false);
    setDrawerPanelMode('apps');
    setDrawerFadePhase('idle');
    if (drawerBodyRef.current) {
      drawerBodyRef.current.scrollTop = 0;
    }
  }

  function handleSunClick() {
    triggerSunSpin();
    if (isDrawerOpen) {
      closeAppsDrawer();
      if (useSunMenu) {
        setIsSunMenuOpen(true);
      } else {
        setNoticeState('opening');
      }
      return;
    }
    if (useSunMenu) {
      setIsSunMenuOpen((prev) => !prev);
      return;
    }
    if (noticeState === 'closed') {
      setNoticeState('opening');
    } else if (noticeState === 'open') {
      setNoticeState('closing');
    }
  }

  function handleToggleDrawer() {
    const nextOpen = !isDrawerOpen;
    if (nextOpen) {
      setIsSunMenuOpen(false);
      if (noticeState === 'open' || noticeState === 'opening') {
        setNoticeState('closing');
      }
    }
    setIsDrawerOpen(nextOpen);
    setTriangleAngle((prev) => prev + 180); // Always rotates clockwise!
    if (!nextOpen) {
      setIsEditing(false);
      setShowMissingError(false);
      setActiveComingSoon(false);
      setDrawerPanelMode('apps');
      setDrawerFadePhase('idle');
      if (drawerBodyRef.current) {
        drawerBodyRef.current.scrollTop = 0;
      }
    }
  }

  function switchDrawerPanel(nextMode: DrawerPanelMode) {
    if (drawerFadePhase !== 'idle' || drawerPanelMode === nextMode) return;
    drawerFadeTimersRef.current.forEach((t) => window.clearTimeout(t));
    drawerFadeTimersRef.current = [];

    // 0.4s fade-out of current elements and button text
    setDrawerFadePhase('out');

    const swapTimer = window.setTimeout(() => {
      setIsEditing(false);
      setShowMissingError(false);
      setDrawerPanelMode(nextMode);
      // 0.35s fade-in of new elements and button text
      setDrawerFadePhase('in');
    }, 400);

    const doneTimer = window.setTimeout(() => {
      setDrawerFadePhase('idle');
    }, 750);

    drawerFadeTimersRef.current = [swapTimer, doneTimer];
  }

  function handleFontScaleChange(nextPercent: number) {
    const clamped = Math.max(50, Math.min(150, nextPercent));
    setFontScale(clamped);
    document.documentElement.style.fontSize = `${clamped}%`;
  }

  function handleSaveSettings() {
    try {
      window.localStorage.setItem(FONT_SCALE_STORAGE_KEY, String(fontScale));
      window.localStorage.setItem(CAROUSEL_SPEED_STORAGE_KEY, String(carouselSpeedSec));
      window.localStorage.setItem(
        CAROUSEL_AUTOPLAY_STORAGE_KEY,
        carouselAutoPlay ? 'true' : 'false',
      );
    } catch {
      // Ignore storage errors
    }
    switchDrawerPanel('apps');
  }

  async function handleToggleFullscreen() {
    const doc = document as Document & {
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const rootEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };

    try {
      if (!isFullscreen) {
        if (rootEl.requestFullscreen) {
          await rootEl.requestFullscreen();
        } else if (rootEl.webkitRequestFullscreen) {
          await rootEl.webkitRequestFullscreen();
        } else {
          setIsFullscreen(true);
        }
      } else {
        if (doc.fullscreenElement && doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        } else {
          setIsFullscreen(false);
        }
      }
    } catch {
      // Fallback toggle for browsers that restrict programmatic fullscreen
      setIsFullscreen((prev) => !prev);
    }
  }

  function handleLaunchApp(target: LaunchTarget) {
    if (isEditing || launchOverlay) return;

    if ((target === 'consultatio' || target === 'tradutor') && !isAdmin) {
      return;
    }

    if (target === 'jogos' && !(userProfile || userName || isAdmin)) {
      return;
    }

    if (
      target === 'respublica' &&
      !(
        (userProfile || userName || isAdmin) &&
        (hasCitizenship || Boolean(userProfile?.politicalPermission) || isAdmin)
      )
    ) {
      return;
    }

    if (target !== 'configuracoes' && restrictedApps.includes(target)) {
      setRestrictedNotice(
        `Acesso ao app ${ALL_APPS[target].label.replace('\n', ' ')} foi restringido pelo governo soberano de Traditio.`,
      );
      window.setTimeout(() => setRestrictedNotice(null), 3200);
      return;
    }

    launchTimersRef.current.forEach((t) => window.clearTimeout(t));
    launchTimersRef.current = [];

    const isProfile = target === 'perfil';
    const midMs = isProfile ? 450 : 300;
    const totalMs = isProfile ? 750 : 500;

    setIsProfileTransition(isProfile);
    setLaunchOverlay({ target, phase: 'grow' });

    const revealTimer = window.setTimeout(() => {
      if (
        target === 'tradutor' ||
        target === 'banco' ||
        target === 'nutium' ||
        target === 'perfil' ||
        target === 'documentacao' ||
        target === 'respublica' ||
        target === 'mapas' ||
        target === 'jogos'
      ) {
        setOpenApp(target);
        setActiveComingSoon(false);
      } else {
        setOpenApp(null);
        if (!isDrawerOpen) {
          setIsDrawerOpen(true);
          setTriangleAngle((prev) => prev + 180);
        }
        setActiveComingSoon(true);
      }
      setLaunchOverlay({ target, phase: 'fade' });
    }, midMs);

    const endTimer = window.setTimeout(() => {
      setLaunchOverlay(null);
      setIsProfileTransition(false);
    }, totalMs);

    launchTimersRef.current = [revealTimer, endTimer];
  }

  function handleCloseProfileWithTransition() {
    if (launchOverlay) return;

    launchTimersRef.current.forEach((t) => window.clearTimeout(t));
    launchTimersRef.current = [];

    setIsProfileTransition(true);
    setLaunchOverlay({ target: 'perfil', phase: 'grow' });

    const revealTimer = window.setTimeout(() => {
      setOpenApp(null);
      setLaunchOverlay({ target: 'perfil', phase: 'fade' });
    }, 450);

    const endTimer = window.setTimeout(() => {
      setLaunchOverlay(null);
      setIsProfileTransition(false);
    }, 750);

    launchTimersRef.current = [revealTimer, endTimer];
  }

  function handleReturnFromComingSoon() {
    setActiveComingSoon(false);
  }

  function handleRemoveQuickSlot(index: number) {
    setQuickSlots((prev) => {
      const next = [...prev];
      next[index] = null;
      return next;
    });
    setShowMissingError(false);
  }

  function handleAddQuickApp(appId: AppId) {
    setQuickSlots((prev) => {
      const firstEmpty = prev.findIndex((slot) => slot === null);
      if (firstEmpty === -1) return prev;
      const next = [...prev];
      next[firstEmpty] = appId;
      return next;
    });
    setShowMissingError(false);
  }

  function handleSaveOrEdit() {
    if (!isEditing) {
      setIsEditing(true);
      setShowMissingError(false);
      return;
    }

    const hasEmpty = quickSlots.some((slot) => slot === null);
    if (hasEmpty) {
      // No text message — empty slots turn red and jump for 1 second
      setShowMissingError(true);
      setErrorShakeKey((prev) => prev + 1);
      return;
    }

    setIsEditing(false);
    setShowMissingError(false);
    onQuickAppsSaved?.(quickSlots.filter((id): id is AppId => id !== null));
  }

  const assignedSet = new Set(quickSlots.filter((id): id is AppId => id !== null));
  const otherApps = availableApps.filter((id) => !assignedSet.has(id));
  const hasEmptySlot = quickSlots.some((slot) => slot === null);

  function renderLaunchIcon(target: LaunchTarget) {
    if (target === 'configuracoes') {
      return (
        <span className="app-launch-settings-label" aria-hidden="true">
          Configurações
        </span>
      );
    }
    return ALL_APPS[target].renderIcon();
  }

  return (
    <main className="guest-screen">
      {/* Full-screen launch overlay (750ms smooth white+profile transition for Perfil circuit) */}
      {launchOverlay && (
        <div
          className={`app-launch-overlay app-launch-overlay--${launchOverlay.phase} ${
            isProfileTransition ? 'app-launch-overlay--profile' : ''
          }`}
          aria-hidden="true"
        >
          <div
            className={`app-launch-icon app-launch-icon--${launchOverlay.phase} ${
              isProfileTransition ? 'app-launch-icon--profile' : ''
            }`}
          >
            {renderLaunchIcon(launchOverlay.target)}
          </div>
        </div>
      )}

      {/* Opened full-screen apps (lazy-loaded on demand to keep initial bundle fast) */}
      {openApp ? (
        <Suspense
          fallback={
            <div
              style={{
                minHeight: '100dvh',
                background:
                  openApp === 'nutium'
                    ? '#000000'
                    : openApp === 'jogos'
                      ? '#060914'
                      : TRADITIO_BLUE,
              }}
            />
          }
        >
          {openApp === 'adm' ? (
        <AdminPanelScreen
          onClose={() => setOpenApp(null)}
          onSessionSynced={() => onSessionSynced?.()}
        />
      ) : openApp === 'memorial-adm' && isAdmin ? (
        <MemorialAdminScreen
          adminName={userProfile?.fullName || userName}
          onClose={() => setOpenApp(null)}
        />
      ) : openApp === 'tradutor' && isAdmin ? (
        <TranslatorScreen onClose={() => setOpenApp(null)} />
      ) : openApp === 'mapas' ? (
        <MapScreen onClose={() => setOpenApp(null)} />
      ) : openApp === 'jogos' ? (
        <GamesScreen
          onClose={() => setOpenApp(null)}
          bankBalance={bankBalance}
          bankFrozen={bankFrozen}
          onBalanceUpdated={() => onSessionSynced?.()}
        />
      ) : openApp === 'banco' ? (() => {
        const active = loadSession();
        const id = active ? active.userId || `user-${active.createdAt}` : '';
        const found = id ? loadManagedUsers().find((u) => u.id === id) : undefined;
        const resolvedBalance =
          typeof found?.bankBalance === 'number'
            ? found.bankBalance
            : bankBalance;
        return (
          <BankScreen
            onClose={() => setOpenApp(null)}
            isFrozen={found?.bankFrozen !== undefined ? found.bankFrozen : bankFrozen}
            initialBalance={resolvedBalance}
            onAdjustBalance={() => onSessionSynced?.()}
            initialTransactions={found?.bankTransactions ?? []}
            userProfile={{
              fullName: userProfile?.fullName || userName,
              photoUrl: userProfile?.photoUrl,
              accountStatus: (found?.bankFrozen ?? bankFrozen)
                ? 'Congelada'
                : userProfile?.registrationNumber
                  ? 'Ativa'
                  : 'Pendente',
              phoneNumber: userProfile?.phoneNumber,
              nr: userProfile?.registrationNumber,
            }}
          />
        );
      })() : openApp === 'nutium' ? (
        <NutiumScreen
          onClose={() => {
            setNutiumTarget(null);
            setNutiumDraftPhotos(null);
            setOpenApp(null);
          }}
          userName={userProfile?.fullName || userName}
          phoneNumber={userProfile?.phoneNumber}
          isAccountSuspended={nutiumSuspended}
          isChatSuspended={nutiumChatSuspended}
          isPostingSuspended={nutiumPostingSuspended}
          initialTarget={nutiumTarget}
          onInitialTargetHandled={() => setNutiumTarget(null)}
          initialDraftPhotos={nutiumDraftPhotos}
          onInitialDraftPhotosHandled={() => setNutiumDraftPhotos(null)}
          onOpenDocumentation={() => setOpenApp('documentacao')}
        />
      ) : openApp === 'perfil' ? (
        <ProfileScreen
          profile={
            userProfile ?? {
              fullName: userName ?? '',
              birthDate: '',
              firstTraditionYear: '',
            }
          }
          onClose={handleCloseProfileWithTransition}
        />
      ) : openApp === 'documentacao' ? (
        <DocumentationScreen
          profile={
            userProfile ?? {
              fullName: userName ?? '',
              birthDate: '',
              firstTraditionYear: '',
            }
          }
          onUpdateProfile={(updates) => onProfileUpdated?.(updates)}
          onClose={() => setOpenApp(null)}
          onCompleteToProfile={() => handleLaunchApp('perfil')}
        />
      ) : openApp === 'respublica' ? (
        <ResPublicaScreen
          currentUser={(() => {
            const active = loadSession();
            return {
              id: active?.userId || `user-${active?.createdAt || 'guest'}`,
              fullName: userProfile?.fullName || userName || 'Visitante',
              role: userProfile?.role || active?.role,
              registrationNumber: userProfile?.registrationNumber || active?.registrationNumber,
              politicalPermission:
                userProfile?.politicalPermission !== undefined
                  ? userProfile.politicalPermission
                  : active?.politicalPermission,
            };
          })()}
          isAdmin={isAdmin}
          onClose={() => setOpenApp(null)}
        />
      ) : null}
        </Suspense>
      ) : (
        <>
          {/* Top Header — para visitantes sem login, tocar em toda a faixa azul superior volta ao login */}
      <header
        className="guest-header"
        onClick={!userProfile && !userName && !isAdmin ? onBackToWelcome : undefined}
        style={!userProfile && !userName && !isAdmin ? { cursor: 'pointer' } : undefined}
      >
        {hasCitizenship ? (
          <span className="guest-brand">TRADITIO</span>
        ) : (
          <button
            type="button"
            className="guest-brand"
            onClick={onBackToWelcome}
            aria-label="Voltar para a tela inicial"
          >
            TRADITIO
          </button>
        )}

        <div className="guest-sun-menu-wrap">
          <button
            type="button"
            className="guest-sun-btn"
            onClick={handleSunClick}
            aria-label={
              hasCitizenship
                ? 'Abrir opções de saída'
                : noticeState === 'closed'
                  ? 'Abrir aviso de boas-vindas'
                  : 'Fechar aviso de boas-vindas'
            }
          >
            <svg
              className="guest-sun-svg"
              viewBox="0 0 80 68"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <g
                key={sunSpinKey}
                className="guest-sun-spin-group guest-sun-spin-group--active"
              >
                <circle cx="40" cy="34" r="9.2" fill="#FFDF00" />
                <polygon points="40,10 44,17 40,24 36,17" fill="#FFDF00" />
                <polygon points="64,34 57,38 50,34 57,30" fill="#FFDF00" />
                <polygon points="40,58 44,51 40,44 36,51" fill="#FFDF00" />
                <polygon points="16,34 23,38 30,34 23,30" fill="#FFDF00" />
                <polygon
                  points="40,16 42,20 40,24 38,20"
                  fill="#FFDF00"
                  transform="rotate(45 40 34)"
                />
                <polygon
                  points="40,16 42,20 40,24 38,20"
                  fill="#FFDF00"
                  transform="rotate(135 40 34)"
                />
                <polygon
                  points="40,16 42,20 40,24 38,20"
                  fill="#FFDF00"
                  transform="rotate(225 40 34)"
                />
                <polygon
                  points="40,16 42,20 40,24 38,20"
                  fill="#FFDF00"
                  transform="rotate(315 40 34)"
                />
              </g>

              <polygon
                points="0,-4 1.1,-1.3 4,-1.3 1.6,0.5 2.5,3.2 0,1.6 -2.5,3.2 -1.6,0.5 -4,-1.3 -1.1,-1.3"
                fill="#FFFFFF"
                transform="translate(71, 14)"
              />
              <polygon
                points="0,-4 1.1,-1.3 4,-1.3 1.6,0.5 2.5,3.2 0,1.6 -2.5,3.2 -1.6,0.5 -4,-1.3 -1.1,-1.3"
                fill="#FFFFFF"
                transform="translate(9, 53)"
              />
            </svg>
          </button>

          {useSunMenu && isSunMenuOpen && (
            <div className="guest-sun-menu" role="menu" aria-label="Opções de sessão">
              <div className="guest-sun-menu-pointer" aria-hidden="true" />
              {isAdmin && (
                <button
                  type="button"
                  role="menuitem"
                  className="guest-sun-menu-item guest-sun-menu-item--adm"
                  onClick={() => {
                    setIsSunMenuOpen(false);
                    setOpenApp('adm');
                  }}
                >
                  ADM Nacional
                </button>
              )}
              {isAdmin && (
                <button
                  type="button"
                  role="menuitem"
                  className="guest-sun-menu-item guest-sun-menu-item--pm"
                  onClick={() => {
                    onProfileUpdated?.({
                      role: isCurrentlyPM ? 'Nenhum declarado' : 'Primeiro Ministro',
                      pmPrivilegeDisabled: isCurrentlyPM,
                    });
                    setIsSunMenuOpen(false);
                  }}
                >
                  {isCurrentlyPM ? 'Desativar Primeiro Ministro' : 'Ativar Primeiro Ministro'}
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="guest-sun-menu-item"
                onClick={() => {
                  setIsSunMenuOpen(false);
                  onExitKeepLoggedIn?.();
                }}
              >
                Sair
              </button>
              <button
                type="button"
                role="menuitem"
                className="guest-sun-menu-item guest-sun-menu-item--danger"
                onClick={() => {
                  setIsSunMenuOpen(false);
                  onBackToWelcome();
                }}
              >
                Deslogar
              </button>
            </div>
          )}
        </div>
      </header>

      {restrictedNotice && (
        <div className="guest-restricted-toast" role="alert">
          {restrictedNotice}
        </div>
      )}

      {/* Welcome Notice Balloon (hidden once user has citizenship / NR) */}
      <section className="guest-content">
        {!hasCitizenship && noticeState !== 'closed' && (
          <div
            className={`guest-notice-wrapper ${
              noticeState === 'opening'
                ? 'guest-notice-wrapper--opening'
                : noticeState === 'closing'
                  ? 'guest-notice-wrapper--closing'
                  : ''
            }`}
            role="dialog"
            aria-label="Aviso de boas-vindas de Traditio"
          >
            <div className="guest-notice-pointer" aria-hidden="true" />
            <div className="guest-notice-card">
              <p className="guest-notice-text">
                Em nome da grande nação de Traditio, damos-te as boas vindas.
              </p>
              <p className="guest-notice-text">
                Caso queiras pedir a cidadania de nosso país, acesse a área de Documentação e entre
                com seu pedido.
              </p>
              <p className="guest-notice-text">
                A cidadania te permitirá participar de eleições, concorrer a cargos, integrar
                oficialmente a história do país, entre outras coisas.
              </p>
              <p className="guest-notice-text">
                De todo modo, fique à vontade para ver mais sobre Traditio e sua cultura.
              </p>

              <button
                type="button"
                className="guest-notice-close"
                onClick={handleCloseNotice}
                aria-label="Fechar aviso"
              >
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  aria-hidden="true"
                >
                  <line
                    x1="4"
                    y1="4"
                    x2="20"
                    y2="20"
                    stroke="#FFFFFF"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                  <line
                    x1="20"
                    y1="4"
                    x2="4"
                    y2="20"
                    stroke="#FFFFFF"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </div>
          </div>
        )}

        {!(memorialClosed && Boolean(userProfile || userName || isAdmin)) && (
          <HomeFeedCarousel
            isLoggedIn={Boolean(userProfile || userName || isAdmin)}
            speedSeconds={carouselSpeedSec}
            autoPlay={carouselAutoPlay}
            onToggleAutoPlay={() => {
              setCarouselAutoPlay((prev) => {
                const next = !prev;
                try {
                  window.localStorage.setItem(
                    CAROUSEL_AUTOPLAY_STORAGE_KEY,
                    next ? 'true' : 'false',
                  );
                } catch {
                  // Ignore storage errors
                }
                return next;
              });
            }}
            onOpenItem={(item: HomeCarouselItem, action) => {
              if (!userProfile && !userName && !isAdmin) return;
              setNutiumTarget({
                type: item.kind,
                id: item.id,
                action,
              });
              handleLaunchApp('nutium');
            }}
          />
        )}

        {Boolean(userProfile || userName || isAdmin) && (
          <MemorialHub
            isLoggedIn
            isAdmin={isAdmin}
            authorName={userProfile?.fullName || userName}
            onOpenNutium={() => handleLaunchApp('nutium')}
            onOpenNutiumWithPhotos={(photos) => {
              setNutiumDraftPhotos(photos);
              handleLaunchApp('nutium');
            }}
            onOpenAdminMemorial={() => setOpenApp('memorial-adm')}
          />
        )}
      </section>

      {/* Expandable Bottom White Sheet / Apps Drawer */}
      <section
        className={`apps-sheet ${isDrawerOpen ? 'apps-sheet--open' : ''}`}
        aria-label="Menu de aplicativos"
      >
        {activeComingSoon ? (
          <div className="coming-soon-view">
            <p className="coming-soon-text">Ainda por vir</p>
            <button
              type="button"
              className="coming-soon-return-btn"
              onClick={handleReturnFromComingSoon}
            >
              Retornar
            </button>
          </div>
        ) : (
          <>
            {drawerPanelMode === 'apps' && (
              /* Quick-access circles row + rotating triangle */
              <nav
                className={`guest-bottom-bar apps-panel-fade ${
                  drawerFadePhase !== 'idle' ? `apps-panel-fade--${drawerFadePhase}` : ''
                }`}
                aria-label="Acesso rápido"
              >
                {[0, 1].map((slotIdx) => {
                  const appId = quickSlots[slotIdx];
                  return (
                    <button
                      key={slotIdx}
                      type="button"
                      className={`guest-nav-circle${
                        appId === 'consultatio' || appId === 'tradutor'
                          ? ' guest-nav-circle--muted'
                          : ''
                      }`}
                      aria-label={appId ? ALL_APPS[appId].label.replace('\n', ' ') : 'Espaço vazio'}
                      onClick={() => {
                        if (appId) handleLaunchApp(appId);
                      }}
                    >
                      {appId ? ALL_APPS[appId].renderIcon() : null}
                      {appId === 'nutium' && unreadNutiumCount > 0 && (
                        <span
                          className="nutium-unread-badge nutium-unread-badge--circle"
                          aria-label={`${unreadNutiumCount} mensagens não lidas`}
                        >
                          {unreadNutiumCount > 99 ? '99+' : unreadNutiumCount}
                        </span>
                      )}
                    </button>
                  );
                })}

                <button
                  type="button"
                  className="guest-nav-triangle-btn"
                  onClick={handleToggleDrawer}
                  aria-expanded={isDrawerOpen}
                  aria-label={isDrawerOpen ? 'Recolher aplicativos' : 'Expandir aplicativos'}
                >
                  <span
                    className="guest-nav-triangle-rotator"
                    style={{ transform: `rotate(${triangleAngle}deg)` }}
                  >
                    <NavUpTriangle />
                  </span>
                </button>

                {[2, 3].map((slotIdx) => {
                  const appId = quickSlots[slotIdx];
                  return (
                    <button
                      key={slotIdx}
                      type="button"
                      className={`guest-nav-circle${
                        appId === 'consultatio' || appId === 'tradutor'
                          ? ' guest-nav-circle--muted'
                          : ''
                      }`}
                      aria-label={appId ? ALL_APPS[appId].label.replace('\n', ' ') : 'Espaço vazio'}
                      onClick={() => {
                        if (appId) handleLaunchApp(appId);
                      }}
                    >
                      {appId ? ALL_APPS[appId].renderIcon() : null}
                      {appId === 'nutium' && unreadNutiumCount > 0 && (
                        <span
                          className="nutium-unread-badge nutium-unread-badge--circle"
                          aria-label={`${unreadNutiumCount} mensagens não lidas`}
                        >
                          {unreadNutiumCount > 99 ? '99+' : unreadNutiumCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            )}

            {/* Drawer Content (Apps Grid OR Settings Panel) */}
            <div
              ref={drawerBodyRef}
              className={`apps-drawer-body ${
                drawerPanelMode === 'settings' ? 'apps-drawer-body--settings' : ''
              }`}
              aria-hidden={!isDrawerOpen}
            >
              {drawerPanelMode === 'apps' ? (
                <div
                  className={`apps-drawer-apps-content apps-panel-fade ${
                    drawerFadePhase !== 'idle' ? `apps-panel-fade--${drawerFadePhase}` : ''
                  }`}
                >
                  {/* Top 2x2 Quick-Access Grid */}
                  <div className="apps-grid">
                    {quickSlots.map((appId, slotIdx) => {
                      if (!appId) {
                        return (
                          <div
                            key={`empty-${slotIdx}-${showMissingError ? errorShakeKey : 'idle'}`}
                            className={`app-card app-card--empty ${
                              showMissingError ? 'app-card--error-jump' : ''
                            }`}
                            aria-label="Espaço de acesso rápido vazio"
                          />
                        );
                      }

                      const app = ALL_APPS[appId];
                      const isMutedApp = appId === 'consultatio' || appId === 'tradutor';
                      return (
                        <div key={appId} className="app-card-wrapper">
                          <button
                            type="button"
                            className={`app-card${isMutedApp ? ' app-card--muted' : ''}`}
                            onClick={() => {
                              if (!isEditing) handleLaunchApp(appId);
                            }}
                          >
                            <div className="app-card-icon">{app.renderIcon()}</div>
                            <span className="app-card-label">{app.label}</span>
                          </button>

                          {!isEditing && appId === 'nutium' && unreadNutiumCount > 0 && (
                            <span
                              className="nutium-unread-badge nutium-unread-badge--card"
                              aria-label={`${unreadNutiumCount} mensagens não lidas`}
                            >
                              {unreadNutiumCount > 99 ? '99+' : unreadNutiumCount}
                            </span>
                          )}

                          {isEditing && (
                            <button
                              type="button"
                              className="app-card-badge app-card-badge--remove"
                              onClick={() => handleRemoveQuickSlot(slotIdx)}
                              aria-label={`Remover ${app.label.replace('\n', ' ')}`}
                            >
                              <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                                <line
                                  x1="2"
                                  y1="2"
                                  x2="10"
                                  y2="10"
                                  stroke="#FFFFFF"
                                  strokeWidth="2.2"
                                  strokeLinecap="round"
                                />
                                <line
                                  x1="10"
                                  y1="2"
                                  x2="2"
                                  y2="10"
                                  stroke="#FFFFFF"
                                  strokeWidth="2.2"
                                  strokeLinecap="round"
                                />
                              </svg>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Edit / Save Action */}
                  <button type="button" className="apps-edit-link" onClick={handleSaveOrEdit}>
                    {isEditing ? 'SALVAR' : 'Editar apps'}
                  </button>

                  {/* Horizontal Divider */}
                  <div className="apps-divider" aria-hidden="true" />

                  {/* Bottom Available Apps Grid */}
                  <div className="apps-grid">
                    {otherApps.map((appId) => {
                      const app = ALL_APPS[appId];
                      const canAdd = isEditing && hasEmptySlot;
                      const isMutedApp = appId === 'consultatio' || appId === 'tradutor';
                      return (
                        <div key={appId} className="app-card-wrapper">
                          <button
                            type="button"
                            className={`app-card${isMutedApp ? ' app-card--muted' : ''}`}
                            onClick={() => {
                              if (canAdd) {
                                handleAddQuickApp(appId);
                              } else if (!isEditing) {
                                handleLaunchApp(appId);
                              }
                            }}
                          >
                            <div className="app-card-icon">{app.renderIcon()}</div>
                            <span className="app-card-label">{app.label}</span>
                          </button>

                          {!isEditing && appId === 'nutium' && unreadNutiumCount > 0 && (
                            <span
                              className="nutium-unread-badge nutium-unread-badge--card"
                              aria-label={`${unreadNutiumCount} mensagens não lidas`}
                            >
                              {unreadNutiumCount > 99 ? '99+' : unreadNutiumCount}
                            </span>
                          )}

                          {canAdd && (
                            <button
                              type="button"
                              className="app-card-badge app-card-badge--add"
                              onClick={() => handleAddQuickApp(appId)}
                              aria-label={`Adicionar ${app.label.replace('\n', ' ')}`}
                            >
                              <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                                <line
                                  x1="6"
                                  y1="1.8"
                                  x2="6"
                                  y2="10.2"
                                  stroke="#FFFFFF"
                                  strokeWidth="2.2"
                                  strokeLinecap="round"
                                />
                                <line
                                  x1="1.8"
                                  y1="6"
                                  x2="10.2"
                                  y2="6"
                                  stroke="#FFFFFF"
                                  strokeWidth="2.2"
                                  strokeLinecap="round"
                                />
                              </svg>
                            </button>
                          )}
                        </div>
                      );
                    })}

                    {isAdmin && (
                      <div className="app-card-wrapper">
                        <button
                          type="button"
                          className="app-card app-card--memorial-adm"
                          onClick={() => {
                            if (!isEditing) {
                              setIsDrawerOpen(false);
                              setOpenApp('memorial-adm');
                            }
                          }}
                        >
                          <div className="app-card-icon">
                            <svg width="40" height="36" viewBox="0 0 44 40" fill="none" aria-hidden="true">
                              <rect
                                x="3"
                                y="4"
                                width="38"
                                height="32"
                                rx="6"
                                stroke="#6E7EDA"
                                strokeWidth="2.6"
                              />
                              <circle cx="14" cy="14" r="3.6" fill="#FFFFFF" stroke="#6E7EDA" strokeWidth="1.8" />
                              <path
                                d="M5 32L15 21L22.5 27.5L30.5 18.5L39 32H5Z"
                                fill="#6E7EDA"
                                opacity="0.22"
                              />
                              <path
                                d="M5 32L15 21L22.5 27.5L30.5 18.5L39 32"
                                stroke="#6E7EDA"
                                strokeWidth="2.4"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          </div>
                          <span className="app-card-label">{'Memorial\n(ADM)'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div
                  className={`settings-panel apps-panel-fade ${
                    drawerFadePhase !== 'idle' ? `apps-panel-fade--${drawerFadePhase}` : ''
                  }`}
                >
                  <h2 className="settings-section-title">Tamanho da fonte</h2>

                  <div className="settings-font-control">
                    <div className="settings-font-markers" aria-hidden="true">
                      <span className="settings-font-a settings-font-a--sm">A</span>
                      <span className="settings-font-a settings-font-a--md">A</span>
                      <span className="settings-font-a settings-font-a--lg">A</span>
                    </div>

                    <input
                      type="range"
                      min={50}
                      max={150}
                      step={5}
                      value={fontScale}
                      onChange={(e) => handleFontScaleChange(Number(e.target.value))}
                      className="settings-font-slider"
                      aria-label="Tamanho da fonte"
                    />

                    <span className="settings-font-percent">{fontScale}%</span>
                  </div>

                  <h2 className="settings-section-title settings-section-title--spaced">
                    Velocidade do carrossel
                  </h2>

                  <div className="settings-font-control">
                    <div
                      className="settings-font-markers settings-font-markers--speed"
                      aria-hidden="true"
                    >
                      <span className="settings-speed-marker">1s</span>
                      <span className="settings-speed-marker">10s</span>
                      <span className="settings-speed-marker">20s</span>
                    </div>

                    <input
                      type="range"
                      min={1}
                      max={20}
                      step={1}
                      value={carouselSpeedSec}
                      onChange={(e) => setCarouselSpeedSec(Number(e.target.value))}
                      className="settings-font-slider"
                      aria-label="Velocidade do carrossel em segundos"
                    />

                    <span className="settings-font-percent">{carouselSpeedSec}s</span>

                    <button
                      type="button"
                      className={`settings-carousel-toggle-btn ${
                        !carouselAutoPlay ? 'settings-carousel-toggle-btn--paused' : ''
                      }`}
                      onClick={() => setCarouselAutoPlay((prev) => !prev)}
                      aria-pressed={!carouselAutoPlay}
                    >
                      {carouselAutoPlay ? 'Parar giro automático' : 'Ativar giro automático'}
                    </button>
                  </div>

                  <button
                    type="button"
                    className="settings-fullscreen-link"
                    onClick={() => void handleToggleFullscreen()}
                  >
                    {isFullscreen ? 'Retrair Tela' : 'Expandir Tela'}
                  </button>
                </div>
              )}

              {/* Bottom action button: Configurações <-> Salvar Alterações */}
              <button
                type="button"
                className="apps-settings-btn"
                onClick={() => {
                  if (drawerPanelMode === 'apps') {
                    switchDrawerPanel('settings');
                  } else {
                    handleSaveSettings();
                  }
                }}
              >
                <span
                  className={`apps-panel-fade ${
                    drawerFadePhase !== 'idle' ? `apps-panel-fade--${drawerFadePhase}` : ''
                  }`}
                >
                  {drawerPanelMode === 'apps' ? 'Configurações' : 'Salvar Alterações'}
                </span>
              </button>
            </div>
          </>
        )}
      </section>
        </>
      )}
    </main>
  );
}
