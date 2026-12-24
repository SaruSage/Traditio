import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
  type TouchEvent as ReactTouchEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import {
  NutiumCameraIcon,
  NutiumDeliveryArrow,
  NutiumGalleryIcon,
  NutiumGroupPlusIcon,
  NutiumHeartIcon,
  NutiumHomeIcon,
  NutiumMsgBubbleIcon,
  NutiumSearchIcon,
  NutiumSendPlaneIcon,
  NutiumUserAvatar,
} from '../components/NutiumIcons';

interface NutiumScreenProps {
  onClose: () => void;
  userName?: string;
}

type NutiumView =
  | 'home'
  | 'favorites'
  | 'create-story'
  | 'view-story'
  | 'profile'
  | 'profile-edit'
  | 'contacts'
  | 'chat'
  | 'discover'
  | 'other-profile';

interface DirectoryUser {
  id: string;
  name: string;
  bio: string;
  photoUrl?: string;
  followingCount: number;
  followersCount: number;
  isFollowing: boolean;
}
type StoryLayout = 1 | 2 | 4;
type MessagePermission = 'LIVRE' | 'SEGUIDORES' | 'NINGUÉM';

interface StoryCaption {
  id: string;
  text: string;
  x: number; // % from left (0..100)
  y: number; // % from top (0..100)
  scale: number; // 0.5..3.5
  rotation: number; // degrees
}

interface PollOption {
  id: string;
  text: string;
  voted: boolean;
}

interface ChatPoll {
  question: string;
  options: PollOption[];
  allowMultiple: boolean;
}

interface ChatMessage {
  id: string;
  sender: 'me' | 'other';
  text: string;
  createdAt: number;
  delivered?: boolean;
  read?: boolean;
  deleted?: boolean;
  images?: string[];
  poll?: ChatPoll;
}

function formatMsgDateTime(ts: number): string {
  const d = new Date(ts);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}:${min}`;
}

interface NutiumContact {
  id: string;
  name: string;
  photoUrl?: string;
  messages: ChatMessage[];
}

interface NutiumStory {
  id: string;
  authorName: string;
  isOwn: boolean;
  layout: StoryLayout;
  photos: string[]; // data URLs
  captions: StoryCaption[];
  createdAt: number;
}

interface NutiumProfile {
  displayName: string;
  bio: string;
  photoUrl: string;
  phone: string;
  messagePermission: MessagePermission;
  followingCount: number;
  followersCount: number;
}

interface NutiumPost {
  id: string;
  authorName: string;
  caption: string;
  imageUrl?: string;
  topComment?: string;
  favorited: boolean;
}

interface NutiumNotification {
  id: string;
  actor: string;
  action: string;
}

const STORIES_STORAGE_KEY = 'traditio_nutium_stories_v1';
const PROFILE_STORAGE_KEY = 'traditio_nutium_profile_v1';
const CONTACTS_STORAGE_KEY = 'traditio_nutium_contacts_v1';
const DIRECTORY_STORAGE_KEY = 'traditio_nutium_directory_v1';
const STORY_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const STORY_DURATION_MS = 30 * 1000; // 30 seconds
const HOLD_CLOSE_APP_MS = 2000; // 2 seconds on NUTIUM title
const HOLD_DELETE_STORY_MS = 3000; // 3 seconds on own story
const MESSAGE_EDIT_WINDOW_MS = 60 * 60 * 1000; // 1 hour

function loadDirectoryUsers(): DirectoryUser[] {
  try {
    const raw = window.localStorage.getItem(DIRECTORY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return [
    {
      id: 'demo-1',
      name: 'Fulano de Tal',
      bio: 'Cidadão de Traditio.',
      followingCount: 14,
      followersCount: 28,
      isFollowing: false,
    },
    {
      id: 'demo-2',
      name: 'Fulana de Tal',
      bio: 'Explorando a cultura e a língua Uto.',
      followingCount: 21,
      followersCount: 35,
      isFollowing: true,
    },
  ];
}

function saveDirectoryUsers(users: DirectoryUser[]): void {
  try {
    window.localStorage.setItem(DIRECTORY_STORAGE_KEY, JSON.stringify(users));
  } catch {
    // Ignore quota errors
  }
}

function splitCombinedMessages(messages: ChatMessage[]): ChatMessage[] {
  const result: ChatMessage[] = [];
  for (const msg of messages) {
    if (!msg.deleted && !msg.poll && msg.images && msg.images.length > 0) {
      if (msg.images.length === 1 && !msg.text) {
        result.push(msg);
      } else {
        msg.images.forEach((src, idx) => {
          result.push({
            ...msg,
            id: `${msg.id}-img-${idx}`,
            text: '',
            images: [src],
          });
        });
        if (msg.text && msg.text.trim()) {
          result.push({
            ...msg,
            id: `${msg.id}-txt`,
            images: undefined,
          });
        }
      }
    } else {
      result.push(msg);
    }
  }
  return result;
}

function loadContacts(): NutiumContact[] {
  try {
    const raw = window.localStorage.getItem(CONTACTS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((c: NutiumContact) => ({
          ...c,
          messages: Array.isArray(c.messages) ? splitCombinedMessages(c.messages) : [],
        }));
      }
    }
  } catch {
    // Ignore storage errors
  }
  const now = Date.now();
  return [
    {
      id: 'demo-1',
      name: 'Fulano de Tal',
      messages: [
        {
          id: 'm1',
          sender: 'other',
          text: 'Olá! Seja muito bem-vindo ao Nutium de Traditio!',
          createdAt: now - 15 * 60 * 1000,
          read: false,
        },
      ],
    },
    {
      id: 'demo-2',
      name: 'Fulana de Tal',
      messages: [
        {
          id: 'm2',
          sender: 'me',
          text: 'Combinado para a próxima reunião da Tradição!',
          createdAt: now - 2 * 60 * 60 * 1000,
          delivered: true,
          read: true,
        },
      ],
    },
  ];
}

function saveContacts(contacts: NutiumContact[]): void {
  try {
    window.localStorage.setItem(CONTACTS_STORAGE_KEY, JSON.stringify(contacts));
  } catch {
    // Ignore quota errors
  }
}

function normalizeCaptions(raw: unknown): StoryCaption[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item, idx) => {
    if (typeof item === 'string') {
      return {
        id: `cap-${idx}`,
        text: item,
        x: 50,
        y: 78 - idx * 8,
        scale: 1,
        rotation: 0,
      };
    }
    const obj = item as Partial<StoryCaption>;
    return {
      id: typeof obj.id === 'string' ? obj.id : `cap-${idx}`,
      text: typeof obj.text === 'string' ? obj.text : '',
      x: typeof obj.x === 'number' ? obj.x : 50,
      y: typeof obj.y === 'number' ? obj.y : 50,
      scale: typeof obj.scale === 'number' ? obj.scale : 1,
      rotation: typeof obj.rotation === 'number' ? obj.rotation : 0,
    };
  });
}

function loadFreshStories(): NutiumStory[] {
  try {
    const raw = window.localStorage.getItem(STORIES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed
      .filter((s: NutiumStory) => s && typeof s.createdAt === 'number' && now - s.createdAt < STORY_TTL_MS)
      .map((s: NutiumStory) => ({
        ...s,
        captions: normalizeCaptions(s.captions),
      }));
  } catch {
    return [];
  }
}

function saveStories(stories: NutiumStory[]): void {
  try {
    window.localStorage.setItem(STORIES_STORAGE_KEY, JSON.stringify(stories));
  } catch {
    // Ignore quota errors silently
  }
}

function loadProfile(defaultName?: string): NutiumProfile {
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<NutiumProfile>;
      return {
        displayName: parsed.displayName ?? defaultName ?? 'Nome de usuário',
        bio: parsed.bio ?? '',
        photoUrl: parsed.photoUrl ?? '',
        phone: parsed.phone ?? 'Pendente',
        messagePermission: parsed.messagePermission ?? 'LIVRE',
        followingCount: typeof parsed.followingCount === 'number' ? parsed.followingCount : 0,
        followersCount: typeof parsed.followersCount === 'number' ? parsed.followersCount : 0,
      };
    }
  } catch {
    // Ignore storage errors
  }
  return {
    displayName: defaultName?.trim() || 'Nome de usuário',
    bio: '',
    photoUrl: '',
    phone: 'Pendente',
    messagePermission: 'LIVRE',
    followingCount: 0,
    followersCount: 0,
  };
}

function saveProfile(profile: NutiumProfile): void {
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore quota errors silently
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function NutiumScreen({ onClose, userName }: NutiumScreenProps) {
  const [view, setView] = useState<NutiumView>('home');
  const [isCloseCardOpen, setIsCloseCardOpen] = useState(false);

  // Favorites search expansion (500ms smooth expand inside bottom pill)
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Profile (auto-saved immediately on any change)
  const [profile, setProfile] = useState<NutiumProfile>(() => loadProfile(userName));
  const [isEditingName, setIsEditingName] = useState(false);
  const [isEditingBio, setIsEditingBio] = useState(false);
  const [notifications] = useState<NutiumNotification[]>([]);
  const profilePhotoInputRef = useRef<HTMLInputElement>(null);

  // Stories state (persisted locally with 24h auto-expiration)
  const [stories, setStories] = useState<NutiumStory[]>(() => loadFreshStories());
  const [posts, setPosts] = useState<NutiumPost[]>([]);

  // Contacts & Chat state
  const [contacts, setContacts] = useState<NutiumContact[]>(() => loadContacts());
  const [contactsSearch, setContactsSearch] = useState('');
  const [activeContactId, setActiveContactId] = useState<string | null>(null);

  // User discovery & other user profile state
  const [directoryUsers, setDirectoryUsers] = useState<DirectoryUser[]>(() =>
    loadDirectoryUsers(),
  );
  const [discoverSearch, setDiscoverSearch] = useState('');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [chatDraft, setChatDraft] = useState('');
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingMsgText, setEditingMsgText] = useState('');
  const [isChatPlusOpen, setIsChatPlusOpen] = useState(false);
  const [chatPendingPhotos, setChatPendingPhotos] = useState<string[]>([]);
  const [previewDownloadPhoto, setPreviewDownloadPhoto] = useState<string | null>(null);
  const [deleteTargetMsgId, setDeleteTargetMsgId] = useState<string | null>(null);
  const msgHoldTimerRef = useRef<number | null>(null);
  const chatCameraInputRef = useRef<HTMLInputElement>(null);
  const chatGalleryInputRef = useRef<HTMLInputElement>(null);

  // Poll composer & inline editing state
  const [isPollComposerOpen, setIsPollComposerOpen] = useState(false);
  const [pollQuestionDraft, setPollQuestionDraft] = useState('');
  const [pollOptionsDraft, setPollOptionsDraft] = useState<string[]>(['', '']);
  const [pollAllowMultipleDraft, setPollAllowMultipleDraft] = useState(false);
  const [editingPollTitleMsgId, setEditingPollTitleMsgId] = useState<string | null>(null);
  const [editingPollTitleText, setEditingPollTitleText] = useState('');
  const [editingPollOpt, setEditingPollOpt] = useState<{ msgId: string; optId: string; text: string } | null>(null);
  const pollTitleHoldTimerRef = useRef<number | null>(null);

  // Story Viewer bottom-left menu
  const [showStoryMenu, setShowStoryMenu] = useState(false);

  // Story Creator state
  const [storyLayout, setStoryLayout] = useState<StoryLayout>(1);
  const [draftPhotos, setDraftPhotos] = useState<string[]>([]);
  const [draftCaptions, setDraftCaptions] = useState<StoryCaption[]>([]);
  const [editingCaptionId, setEditingCaptionId] = useState<string | null>(null);
  const [activeCreatorMenu, setActiveCreatorMenu] = useState<'none' | 'add' | 'layout'>('none');
  const canvasRef = useRef<HTMLDivElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  // Caption drag & pinch/rotate refs
  const dragStateRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);
  const pinchStateRef = useRef<{
    id: string;
    startDist: number;
    origScale: number;
    startAngle: number;
    origRotation: number;
  } | null>(null);

  // Story Viewer state (30s timer + pause on hold + 3s hold to delete)
  const [activeStoryIndex, setActiveStoryIndex] = useState(0);
  const [storyElapsedMs, setStoryElapsedMs] = useState(0);
  const [isStoryPaused, setIsStoryPaused] = useState(false);
  const [showDeletePrompt, setShowDeletePrompt] = useState(false);
  const holdDeleteTimerRef = useRef<number | null>(null);
  const wasLongHoldRef = useRef(false);

  // 2s hold timer for NUTIUM header brand close card
  const brandHoldTimerRef = useRef<number | null>(null);
  const brandDidHoldRef = useRef(false);

  const ownStories = stories.filter((s) => s.isOwn);
  const hasOwnStory = ownStories.length > 0;
  const latestOwnStory = ownStories.length > 0 ? ownStories[ownStories.length - 1] : null;
  const latestOwnStoryThumb =
    latestOwnStory && latestOwnStory.photos.length > 0
      ? latestOwnStory.photos[0]
      : profile.photoUrl || undefined;

  // Persist stories & auto-clean expired (>24h)
  useEffect(() => {
    saveStories(stories);
  }, [stories]);

  useEffect(() => {
    const prune = () => {
      const now = Date.now();
      setStories((prev) => {
        const fresh = prev.filter((s) => now - s.createdAt < STORY_TTL_MS);
        return fresh.length === prev.length ? prev : fresh;
      });
    };
    const interval = window.setInterval(prune, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  // Auto-save profile whenever modified
  useEffect(() => {
    saveProfile(profile);
  }, [profile]);

  // Auto-save contacts/messages whenever modified
  useEffect(() => {
    saveContacts(contacts);
  }, [contacts]);

  // Auto-save directory follow states
  useEffect(() => {
    saveDirectoryUsers(directoryUsers);
  }, [directoryUsers]);

  useEffect(() => {
    if (isSearchExpanded) {
      const t = window.setTimeout(() => searchInputRef.current?.focus(), 200);
      return () => window.clearTimeout(t);
    }
  }, [isSearchExpanded]);

  // 30-second story timer (pauses while held or when delete prompt is open)
  useEffect(() => {
    if (view !== 'view-story' || isStoryPaused || showDeletePrompt) return;

    const tickMs = 100;
    const interval = window.setInterval(() => {
      setStoryElapsedMs((prev) => {
        const next = prev + tickMs;
        if (next >= STORY_DURATION_MS) {
          if (activeStoryIndex < ownStories.length - 1) {
            setActiveStoryIndex((idx) => idx + 1);
            return 0;
          }
          setView('home');
          return 0;
        }
        return next;
      });
    }, tickMs);

    return () => window.clearInterval(interval);
  }, [view, isStoryPaused, showDeletePrompt, activeStoryIndex, ownStories.length]);

  useEffect(() => {
    return () => {
      if (holdDeleteTimerRef.current) window.clearTimeout(holdDeleteTimerRef.current);
      if (brandHoldTimerRef.current) window.clearTimeout(brandHoldTimerRef.current);
      if (msgHoldTimerRef.current) window.clearTimeout(msgHoldTimerRef.current);
      if (pollTitleHoldTimerRef.current) window.clearTimeout(pollTitleHoldTimerRef.current);
    };
  }, []);

  // =========================================
  // Brand Header (Click = Home, Hold 2s = Close App card)
  // =========================================
  function handleBrandPressStart() {
    brandDidHoldRef.current = false;
    if (brandHoldTimerRef.current) window.clearTimeout(brandHoldTimerRef.current);
    brandHoldTimerRef.current = window.setTimeout(() => {
      brandDidHoldRef.current = true;
      setIsCloseCardOpen(true);
    }, HOLD_CLOSE_APP_MS);
  }

  function handleBrandPressEnd() {
    if (brandHoldTimerRef.current) {
      window.clearTimeout(brandHoldTimerRef.current);
      brandHoldTimerRef.current = null;
    }
  }

  function handleBrandClick() {
    if (brandDidHoldRef.current) {
      brandDidHoldRef.current = false;
      return;
    }
    setIsCloseCardOpen(false);
    setIsSearchExpanded(false);
    setView('home');
  }

  // =========================================
  // Story Creator Helpers
  // =========================================
  function resetCreator() {
    setStoryLayout(1);
    setDraftPhotos([]);
    setDraftCaptions([]);
    setEditingCaptionId(null);
    setActiveCreatorMenu('none');
  }

  function handleOpenStoryCreator() {
    resetCreator();
    setIsCloseCardOpen(false);
    setView('create-story');
  }

  function handleOpenOwnStories() {
    if (hasOwnStory) {
      setActiveStoryIndex(0);
      setStoryElapsedMs(0);
      setIsStoryPaused(false);
      setShowDeletePrompt(false);
      setIsCloseCardOpen(false);
      setView('view-story');
    } else {
      handleOpenStoryCreator();
    }
  }

  function handlePhotoSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      setDraftPhotos((prev) => {
        if (prev.length >= storyLayout) {
          const next = [...prev];
          next[storyLayout - 1] = dataUrl;
          return next;
        }
        return [...prev, dataUrl];
      });
      setActiveCreatorMenu('none');
    };
    reader.readAsDataURL(file);
  }

  function handleProfilePhotoSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      setProfile((prev) => ({ ...prev, photoUrl: dataUrl }));
    };
    reader.readAsDataURL(file);
  }

  function handleSelectLayout(layout: StoryLayout) {
    setStoryLayout(layout);
    setDraftPhotos((prev) => prev.slice(0, layout));
    setActiveCreatorMenu('none');
  }

  function handleAddCaption() {
    const newId = `cap-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const newCaption: StoryCaption = {
      id: newId,
      text: '',
      x: 50,
      y: clamp(50 + (draftCaptions.length % 3) * 8, 20, 82),
      scale: 1,
      rotation: 0,
    };
    setDraftCaptions((prev) => [...prev, newCaption]);
    setEditingCaptionId(newId);
    setActiveCreatorMenu('none');
  }

  function handleCaptionTextChange(id: string, text: string) {
    setDraftCaptions((prev) => prev.map((c) => (c.id === id ? { ...c, text } : c)));
  }

  function handleConfirmCaption(id: string) {
    setDraftCaptions((prev) => prev.filter((c) => c.id !== id || c.text.trim().length > 0));
    setEditingCaptionId(null);
  }

  function handleCaptionPointerDown(e: ReactPointerEvent<HTMLDivElement>, cap: StoryCaption) {
    if (editingCaptionId === cap.id) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      id: cap.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: cap.x,
      origY: cap.y,
      moved: false,
    };
  }

  function handleCaptionPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragStateRef.current;
    const canvas = canvasRef.current;
    if (!drag || !canvas) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.hypot(dx, dy) > 4) {
      drag.moved = true;
    }
    const rect = canvas.getBoundingClientRect();
    const nextX = clamp(drag.origX + (dx / rect.width) * 100, 8, 92);
    const nextY = clamp(drag.origY + (dy / rect.height) * 100, 8, 92);
    setDraftCaptions((prev) =>
      prev.map((c) => (c.id === drag.id ? { ...c, x: nextX, y: nextY } : c)),
    );
  }

  function handleCaptionPointerUp(cap: StoryCaption) {
    const drag = dragStateRef.current;
    dragStateRef.current = null;
    if (drag && !drag.moved) {
      // Single click/tap reopens caption for editing!
      setEditingCaptionId(cap.id);
    }
  }

  function handleCaptionTouchStart(e: ReactTouchEvent<HTMLDivElement>, cap: StoryCaption) {
    if (e.touches.length === 2) {
      const [t1, t2] = [e.touches[0], e.touches[1]];
      const dx = t2.clientX - t1.clientX;
      const dy = t2.clientY - t1.clientY;
      const dist = Math.hypot(dx, dy);
      const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      pinchStateRef.current = {
        id: cap.id,
        startDist: dist || 1,
        origScale: cap.scale,
        startAngle: angle,
        origRotation: cap.rotation,
      };
      dragStateRef.current = null;
    }
  }

  function handleCaptionTouchMove(e: ReactTouchEvent<HTMLDivElement>) {
    if (e.touches.length === 2 && pinchStateRef.current) {
      e.preventDefault();
      const [t1, t2] = [e.touches[0], e.touches[1]];
      const dx = t2.clientX - t1.clientX;
      const dy = t2.clientY - t1.clientY;
      const dist = Math.hypot(dx, dy);
      const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      const { id, startDist, origScale, startAngle, origRotation } = pinchStateRef.current;
      const nextScale = clamp(origScale * (dist / startDist), 0.5, 3.5);
      const nextRotation = origRotation + (angle - startAngle);
      setDraftCaptions((prev) =>
        prev.map((c) =>
          c.id === id ? { ...c, scale: nextScale, rotation: nextRotation } : c,
        ),
      );
    }
  }

  function handleCaptionTouchEnd() {
    pinchStateRef.current = null;
  }

  function handleCaptionWheel(e: ReactWheelEvent<HTMLDivElement>, cap: StoryCaption) {
    // Shift + wheel rotates caption; Ctrl/Cmd + wheel (trackpad pinch) zooms
    if (e.shiftKey) {
      e.preventDefault();
      e.stopPropagation();
      const nextRotation = cap.rotation + e.deltaY * 0.12;
      setDraftCaptions((prev) =>
        prev.map((c) => (c.id === cap.id ? { ...c, rotation: nextRotation } : c)),
      );
    } else if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      e.stopPropagation();
      const delta = -e.deltaY * 0.01;
      const nextScale = clamp(cap.scale + delta, 0.5, 3.5);
      setDraftCaptions((prev) =>
        prev.map((c) => (c.id === cap.id ? { ...c, scale: nextScale } : c)),
      );
    }
  }

  function handlePublishStory() {
    const cleanCaptions = draftCaptions.filter((c) => c.text.trim().length > 0);
    if (draftPhotos.length === 0 && cleanCaptions.length === 0) return;

    const newStory: NutiumStory = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      authorName: profile.displayName || 'Você',
      isOwn: true,
      layout: storyLayout,
      photos: draftPhotos,
      captions: cleanCaptions,
      createdAt: Date.now(),
    };

    setStories((prev) => [...prev, newStory]);
    resetCreator();
    setView('home');
  }

  // =========================================
  // Story Viewer Helpers (pause on hold + 3s delete)
  // =========================================
  function handleStoryPressStart(story: NutiumStory) {
    wasLongHoldRef.current = false;
    setIsStoryPaused(true);
    if (!story.isOwn) return;
    if (holdDeleteTimerRef.current) window.clearTimeout(holdDeleteTimerRef.current);
    holdDeleteTimerRef.current = window.setTimeout(() => {
      wasLongHoldRef.current = true;
      setShowDeletePrompt(true);
    }, HOLD_DELETE_STORY_MS);
  }

  function handleStoryPressEnd() {
    setIsStoryPaused(false);
    if (holdDeleteTimerRef.current) {
      window.clearTimeout(holdDeleteTimerRef.current);
      holdDeleteTimerRef.current = null;
    }
  }

  function handleStoryTapLeft() {
    if (wasLongHoldRef.current || showDeletePrompt) return;
    if (activeStoryIndex > 0) {
      setActiveStoryIndex((prev) => prev - 1);
      setStoryElapsedMs(0);
    } else {
      setView('home');
    }
  }

  function handleStoryTapRight() {
    if (wasLongHoldRef.current || showDeletePrompt) return;
    if (activeStoryIndex < ownStories.length - 1) {
      setActiveStoryIndex((prev) => prev + 1);
      setStoryElapsedMs(0);
    } else {
      setView('home');
    }
  }

  function handleDeleteActiveStory() {
    const targetStory = ownStories[activeStoryIndex];
    if (!targetStory) return;

    const remaining = stories.filter((s) => s.id !== targetStory.id);
    setStories(remaining);
    setShowDeletePrompt(false);
    setStoryElapsedMs(0);

    const remainingOwn = remaining.filter((s) => s.isOwn);
    if (remainingOwn.length === 0) {
      setView('home');
    } else {
      setActiveStoryIndex((prev) => Math.max(0, Math.min(prev, remainingOwn.length - 1)));
    }
  }

  function handleToggleFavorite(postId: string) {
    setPosts((prev) =>
      prev.map((post) =>
        post.id === postId ? { ...post, favorited: !post.favorited } : post,
      ),
    );
  }

  function handleToggleFavoritesView() {
    setIsCloseCardOpen(false);
    setIsSearchExpanded(false);
    setSearchQuery('');
    setView((prev) => (prev === 'favorites' ? 'home' : 'favorites'));
  }

  function handleToggleFollowUser(userId: string) {
    setDirectoryUsers((prev) =>
      prev.map((u) => {
        if (u.id !== userId) return u;
        const nextFollow = !u.isFollowing;
        setProfile((p) => ({
          ...p,
          followingCount: Math.max(0, p.followingCount + (nextFollow ? 1 : -1)),
        }));
        return {
          ...u,
          isFollowing: nextFollow,
          followersCount: Math.max(0, u.followersCount + (nextFollow ? 1 : -1)),
        };
      }),
    );
  }

  function handleOpenChatWithUser(user: DirectoryUser) {
    const existing = contacts.find((c) => c.id === user.id);
    if (!existing) {
      setContacts((prev) => [
        {
          id: user.id,
          name: user.name,
          photoUrl: user.photoUrl,
          messages: [],
        },
        ...prev,
      ]);
    }
    handleOpenChat(user.id);
  }

  function handleOpenChat(contactId: string) {
    setActiveContactId(contactId);
    setChatDraft('');
    setEditingMsgId(null);
    // Mark incoming messages as read when entering the chat (turns → arrow blue!)
    setContacts((prev) =>
      prev.map((c) =>
        c.id === contactId
          ? {
              ...c,
              messages: c.messages.map((m) =>
                m.sender === 'other' ? { ...m, read: true } : m,
              ),
            }
          : c,
      ),
    );
    setView('chat');
  }

  function handleSendChatMessage() {
    const trimmed = chatDraft.trim();
    if ((!trimmed && chatPendingPhotos.length === 0) || !activeContactId) return;

    const now = Date.now();
    const newMessages: ChatMessage[] = [];

    // Each image is sent as its OWN separate message
    chatPendingPhotos.forEach((src, idx) => {
      newMessages.push({
        id: `${now}-img-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        sender: 'me',
        text: '',
        createdAt: now + idx,
        delivered: true,
        read: false,
        images: [src],
      });
    });

    // If there is typed text, it is sent as its OWN separate message right below
    if (trimmed) {
      newMessages.push({
        id: `${now}-txt-${Math.random().toString(36).slice(2, 6)}`,
        sender: 'me',
        text: trimmed,
        createdAt: now + chatPendingPhotos.length,
        delivered: true,
        read: false,
      });
    }

    setContacts((prev) =>
      prev.map((c) =>
        c.id === activeContactId ? { ...c, messages: [...c.messages, ...newMessages] } : c,
      ),
    );
    setChatDraft('');
    setChatPendingPhotos([]);
    setIsChatPlusOpen(false);
  }

  function handleChatPhotoSelected(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;

    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (dataUrl) {
          setChatPendingPhotos((prev) => [...prev, dataUrl]);
        }
      };
      reader.readAsDataURL(file);
    });
    setIsChatPlusOpen(false);
  }

  function handleCreatePoll() {
    const q = pollQuestionDraft.trim();
    const opts = pollOptionsDraft
      .map((t) => t.trim())
      .filter(Boolean)
      .map((text, idx) => ({
        id: `opt-${Date.now()}-${idx}`,
        text,
        voted: false,
      }));
    if (!q || opts.length < 2 || !activeContactId) return;

    const newMsg: ChatMessage = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sender: 'me',
      text: '',
      createdAt: Date.now(),
      delivered: true,
      read: false,
      poll: {
        question: q,
        options: opts,
        allowMultiple: pollAllowMultipleDraft,
      },
    };
    setContacts((prev) =>
      prev.map((c) =>
        c.id === activeContactId ? { ...c, messages: [...c.messages, newMsg] } : c,
      ),
    );
    setPollQuestionDraft('');
    setPollOptionsDraft(['', '']);
    setPollAllowMultipleDraft(false);
    setIsPollComposerOpen(false);
    setIsChatPlusOpen(false);
  }

  function handleDownloadPhoto(dataUrl: string) {
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `traditio-nutium-${Date.now()}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  function handleVotePoll(msgId: string, optId: string) {
    if (!activeContactId) return;
    setContacts((prev) =>
      prev.map((c) => {
        if (c.id !== activeContactId) return c;
        return {
          ...c,
          messages: c.messages.map((m) => {
            if (m.id !== msgId || !m.poll) return m;
            const allowMultiple = m.poll.allowMultiple;
            return {
              ...m,
              poll: {
                ...m.poll,
                options: m.poll.options.map((o) => {
                  if (o.id === optId) return { ...o, voted: !o.voted };
                  return allowMultiple ? o : { ...o, voted: false };
                }),
              },
            };
          }),
        };
      }),
    );
  }

  function handleTogglePollMultiple(msgId: string) {
    if (!activeContactId) return;
    setContacts((prev) =>
      prev.map((c) =>
        c.id !== activeContactId
          ? c
          : {
              ...c,
              messages: c.messages.map((m) =>
                m.id === msgId && m.poll
                  ? { ...m, poll: { ...m.poll, allowMultiple: !m.poll.allowMultiple } }
                  : m,
              ),
            },
      ),
    );
  }

  function handleSavePollTitle(msgId: string) {
    const trimmed = editingPollTitleText.trim();
    if (trimmed && activeContactId) {
      setContacts((prev) =>
        prev.map((c) =>
          c.id !== activeContactId
            ? c
            : {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === msgId && m.poll
                    ? { ...m, poll: { ...m.poll, question: trimmed } }
                    : m,
                ),
              },
        ),
      );
    }
    setEditingPollTitleMsgId(null);
  }

  function handleSavePollOption() {
    if (!editingPollOpt || !activeContactId) return;
    const trimmed = editingPollOpt.text.trim();
    if (trimmed) {
      setContacts((prev) =>
        prev.map((c) =>
          c.id !== activeContactId
            ? c
            : {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === editingPollOpt.msgId && m.poll
                    ? {
                        ...m,
                        poll: {
                          ...m.poll,
                          options: m.poll.options.map((o) =>
                            o.id === editingPollOpt.optId ? { ...o, text: trimmed } : o,
                          ),
                        },
                      }
                    : m,
                ),
              },
        ),
      );
    }
    setEditingPollOpt(null);
  }

  function handleDeletePollOption(msgId: string, optId: string) {
    if (!activeContactId) return;
    setContacts((prev) =>
      prev.map((c) =>
        c.id !== activeContactId
          ? c
          : {
              ...c,
              messages: c.messages.map((m) =>
                m.id === msgId && m.poll
                  ? {
                      ...m,
                      poll: {
                        ...m.poll,
                        options: m.poll.options.filter((o) => o.id !== optId),
                      },
                    }
                  : m,
              ),
            },
      ),
    );
  }

  function handleMsgPressStart(msg: ChatMessage) {
    if (msg.sender !== 'me' || msg.deleted) return;
    if (Date.now() - msg.createdAt >= MESSAGE_EDIT_WINDOW_MS) return;
    if (msgHoldTimerRef.current) window.clearTimeout(msgHoldTimerRef.current);
    msgHoldTimerRef.current = window.setTimeout(() => {
      setDeleteTargetMsgId(msg.id);
    }, 3000);
  }

  function handleMsgPressEnd() {
    if (msgHoldTimerRef.current) {
      window.clearTimeout(msgHoldTimerRef.current);
      msgHoldTimerRef.current = null;
    }
  }

  function handleConfirmDeleteMessage(msgId: string) {
    if (!activeContactId) return;
    setContacts((prev) =>
      prev.map((c) =>
        c.id !== activeContactId
          ? c
          : {
              ...c,
              messages: c.messages.map((m) =>
                m.id === msgId
                  ? { ...m, deleted: true, text: '', images: undefined, poll: undefined }
                  : m,
              ),
            },
      ),
    );
    setDeleteTargetMsgId(null);
  }

  function handlePollTitleHoldStart(msg: ChatMessage) {
    if (msg.sender !== 'me' || !msg.poll) return;
    if (pollTitleHoldTimerRef.current) window.clearTimeout(pollTitleHoldTimerRef.current);
    pollTitleHoldTimerRef.current = window.setTimeout(() => {
      setEditingPollTitleMsgId(msg.id);
      setEditingPollTitleText(msg.poll?.question ?? '');
    }, 800);
  }

  function handlePollTitleHoldEnd() {
    if (pollTitleHoldTimerRef.current) {
      window.clearTimeout(pollTitleHoldTimerRef.current);
      pollTitleHoldTimerRef.current = null;
    }
  }

  function handleSaveEditedMessage() {
    const trimmed = editingMsgText.trim();
    if (!trimmed || !activeContactId || !editingMsgId) {
      setEditingMsgId(null);
      return;
    }
    setContacts((prev) =>
      prev.map((c) =>
        c.id === activeContactId
          ? {
              ...c,
              messages: c.messages.map((m) =>
                m.id === editingMsgId ? { ...m, text: trimmed } : m,
              ),
            }
          : c,
      ),
    );
    setEditingMsgId(null);
    setEditingMsgText('');
  }

  function cycleMessagePermission() {
    const order: MessagePermission[] = ['LIVRE', 'SEGUIDORES', 'NINGUÉM'];
    setProfile((prev) => {
      const idx = order.indexOf(prev.messagePermission);
      return { ...prev, messagePermission: order[(idx + 1) % order.length] };
    });
  }

  const favoritePosts = posts.filter((p) => {
    if (!p.favorited) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return p.authorName.toLowerCase().includes(q) || p.caption.toLowerCase().includes(q);
  });

  function renderBrandTitle() {
    return (
      <div className="nutium-brand-container">
        <button
          type="button"
          className={`nutium-brand-trigger ${
            isCloseCardOpen ? 'nutium-brand-trigger--open' : ''
          }`}
          onPointerDown={handleBrandPressStart}
          onPointerUp={handleBrandPressEnd}
          onPointerLeave={handleBrandPressEnd}
          onPointerCancel={handleBrandPressEnd}
          onClick={handleBrandClick}
          aria-label="Início do Nutium (segure 2 segundos para fechar o app)"
        >
          <span
            className={`nutium-brand-text ${
              isCloseCardOpen ? 'nutium-brand-text--white-outline' : ''
            }`}
          >
            NUTIUM
          </span>

          {isCloseCardOpen && (
            <span
              className="nutium-brand-close-x"
              role="button"
              tabIndex={0}
              aria-label="Fechar Nutium"
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  onClose();
                }
              }}
            >
              ×
            </span>
          )}
        </button>
      </div>
    );
  }

  // =========================================
  // VIEW: Create Story (Figma 120:24-120:26)
  // =========================================
  if (view === 'create-story') {
    const slotCount = storyLayout;
    const canPublish =
      draftPhotos.length > 0 || draftCaptions.some((c) => c.text.trim().length > 0);
    const activeEditingCaption = draftCaptions.find((c) => c.id === editingCaptionId);

    return (
      <main className="nutium-screen">
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={handlePhotoSelected}
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={handlePhotoSelected}
        />

        <header className="nutium-header">
          <span className="nutium-header-spacer" />
          <h1 className="nutium-brand-text">NUTIUM</h1>
          <button
            type="button"
            className="nutium-header-icon-btn"
            onClick={() => {
              resetCreator();
              setView('home');
            }}
            aria-label="Fechar criador de story"
          >
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
              <line x1="4" y1="4" x2="24" y2="24" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
              <line x1="24" y1="4" x2="4" y2="24" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        <section className="nutium-story-canvas-wrap">
          <div
            ref={canvasRef}
            className={`nutium-story-canvas nutium-story-canvas--grid-${slotCount}`}
          >
            {Array.from({ length: slotCount }).map((_, idx) => {
              const photo = draftPhotos[idx];
              return (
                <button
                  key={idx}
                  type="button"
                  className="nutium-story-slot"
                  onClick={() => galleryInputRef.current?.click()}
                  aria-label={`Adicionar foto ${idx + 1}`}
                >
                  {photo ? (
                    <img src={photo} alt="" className="nutium-story-img" />
                  ) : idx === 0 && draftPhotos.length === 0 ? (
                    <span className="nutium-story-placeholder">Adicione uma foto</span>
                  ) : (
                    <span className="nutium-story-slot-plus">+</span>
                  )}
                </button>
              );
            })}

            {/* Positioned draggable & pinch-zoomable confirmed captions */}
            {draftCaptions.map((cap) => {
              if (cap.id === editingCaptionId || !cap.text.trim()) return null;
              return (
                <div
                  key={cap.id}
                  className="nutium-free-caption"
                  style={{
                    left: `${cap.x}%`,
                    top: `${cap.y}%`,
                    transform: `translate(-50%, -50%) rotate(${cap.rotation}deg) scale(${cap.scale})`,
                  }}
                  onPointerDown={(e) => handleCaptionPointerDown(e, cap)}
                  onPointerMove={handleCaptionPointerMove}
                  onPointerUp={() => handleCaptionPointerUp(cap)}
                  onTouchStart={(e) => handleCaptionTouchStart(e, cap)}
                  onTouchMove={handleCaptionTouchMove}
                  onTouchEnd={handleCaptionTouchEnd}
                  onWheel={(e) => handleCaptionWheel(e, cap)}
                  role="button"
                  tabIndex={0}
                  aria-label="Legenda — arraste para mover, pinça para redimensionar, toque para editar"
                >
                  {cap.text}
                </div>
              );
            })}

            {/* Active caption editor box with right-side checkmark ✓ */}
            {activeEditingCaption && (
              <div className="nutium-caption-editor-bar">
                <input
                  type="text"
                  autoFocus
                  className="nutium-caption-editor-input"
                  value={activeEditingCaption.text}
                  onChange={(e) => handleCaptionTextChange(activeEditingCaption.id, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleConfirmCaption(activeEditingCaption.id);
                  }}
                  placeholder="Escreva uma legenda..."
                  aria-label="Editar legenda"
                />
                <button
                  type="button"
                  className="nutium-caption-confirm-btn"
                  onClick={() => handleConfirmCaption(activeEditingCaption.id)}
                  aria-label="Confirmar legenda"
                >
                  <svg width="22" height="18" viewBox="0 0 24 19" fill="none">
                    <polyline
                      points="2,10 8.5,16.5 22,2.5"
                      stroke="#FFFFFF"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
              </div>
            )}
          </div>
        </section>

        <div className="nutium-creator-footer">
          {activeCreatorMenu === 'add' && (
            <div className="nutium-creator-popup nutium-creator-popup--add">
              <button
                type="button"
                className="nutium-popup-card"
                onClick={() => cameraInputRef.current?.click()}
                aria-label="Tirar foto com a câmera"
              >
                <NutiumCameraIcon />
              </button>
              <button
                type="button"
                className="nutium-popup-card"
                onClick={() => galleryInputRef.current?.click()}
                aria-label="Escolher foto da galeria"
              >
                <NutiumGalleryIcon />
              </button>
              <button
                type="button"
                className="nutium-popup-card"
                onClick={handleAddCaption}
                aria-label="Adicionar legenda de texto"
              >
                <span className="nutium-popup-txt">txt</span>
              </button>
            </div>
          )}

          {activeCreatorMenu === 'layout' && (
            <div className="nutium-creator-popup nutium-creator-popup--layout">
              <button
                type="button"
                className={`nutium-layout-card ${storyLayout === 1 ? 'nutium-layout-card--active' : ''}`}
                onClick={() => handleSelectLayout(1)}
                aria-label="Layout de 1 foto"
              />
              <button
                type="button"
                className={`nutium-layout-card ${storyLayout === 2 ? 'nutium-layout-card--active' : ''}`}
                onClick={() => handleSelectLayout(2)}
                aria-label="Layout de 2 fotos"
              >
                <span className="nutium-layout-hline" />
              </button>
              <button
                type="button"
                className={`nutium-layout-card ${storyLayout === 4 ? 'nutium-layout-card--active' : ''}`}
                onClick={() => handleSelectLayout(4)}
                aria-label="Layout de 4 fotos"
              >
                <span className="nutium-layout-hline" />
                <span className="nutium-layout-vline" />
              </button>
            </div>
          )}

          <nav className="nutium-pill-bar" aria-label="Ferramentas do story">
            <button
              type="button"
              className={`nutium-pill-btn ${activeCreatorMenu === 'layout' ? 'nutium-pill-btn--circle-active' : ''}`}
              onClick={() => setActiveCreatorMenu((prev) => (prev === 'layout' ? 'none' : 'layout'))}
              aria-label="Escolher layout de fotos"
            >
              <span className="nutium-v-dots">
                <span />
                <span />
                <span />
              </span>
            </button>

            <button
              type="button"
              className={`nutium-pill-btn ${activeCreatorMenu === 'add' ? 'nutium-pill-btn--circle-active' : ''}`}
              onClick={() => setActiveCreatorMenu((prev) => (prev === 'add' ? 'none' : 'add'))}
              aria-label="Adicionar foto ou texto"
            >
              <span className="nutium-plus-glyph">+</span>
            </button>

            <button
              type="button"
              className={`nutium-pill-btn ${!canPublish ? 'nutium-pill-btn--dim' : ''}`}
              onClick={handlePublishStory}
              disabled={!canPublish}
              aria-label="Enviar story"
            >
              <NutiumSendPlaneIcon />
            </button>
          </nav>
        </div>
      </main>
    );
  }

  // =========================================
  // VIEW: Story Viewer (Figma 120:27)
  // 30s timer bar, hold to pause, hold 3s to delete own story
  // =========================================
  if (view === 'view-story') {
    const activeStory = ownStories[activeStoryIndex];
    if (!activeStory) {
      setView('home');
      return null;
    }

    const progressPct = clamp((storyElapsedMs / STORY_DURATION_MS) * 100, 0, 100);

    return (
      <main className="nutium-screen">
        <header className="nutium-header">
          <button
            type="button"
            className="nutium-header-icon-btn"
            onClick={handleOpenStoryCreator}
            aria-label="Novo story"
          >
            <span className="nutium-header-plus">+</span>
          </button>

          {renderBrandTitle()}

          <button
            type="button"
            className="nutium-header-icon-btn"
            onClick={handleToggleFavoritesView}
            aria-label="Favoritados"
          >
            <NutiumHeartIcon filled size={26} />
          </button>
        </header>

        <section
          className="nutium-story-canvas-wrap"
          onPointerDown={() => handleStoryPressStart(activeStory)}
          onPointerUp={handleStoryPressEnd}
          onPointerLeave={handleStoryPressEnd}
          onPointerCancel={handleStoryPressEnd}
        >
          <div className={`nutium-story-canvas nutium-story-canvas--grid-${activeStory.layout}`}>
            {/* 30-second animated progress bars */}
            <div className="nutium-story-progress">
              {ownStories.map((s, idx) => {
                const fill =
                  idx < activeStoryIndex ? 100 : idx === activeStoryIndex ? progressPct : 0;
                return (
                  <span key={s.id} className="nutium-story-segment">
                    <span
                      className="nutium-story-segment-fill"
                      style={{ width: `${fill}%` }}
                    />
                  </span>
                );
              })}
            </div>

            {Array.from({ length: activeStory.layout }).map((_, idx) => {
              const photo = activeStory.photos[idx];
              return (
                <div key={idx} className="nutium-story-slot nutium-story-slot--view">
                  {photo ? (
                    <img src={photo} alt="" className="nutium-story-img" />
                  ) : idx === 0 && activeStory.photos.length === 0 ? (
                    <span className="nutium-story-placeholder">Foto</span>
                  ) : null}
                </div>
              );
            })}

            {/* Positioned captions at saved x/y/rotation/scale */}
            {activeStory.captions.map((cap) => (
              <div
                key={cap.id}
                className="nutium-free-caption nutium-free-caption--readonly"
                style={{
                  left: `${cap.x}%`,
                  top: `${cap.y}%`,
                  transform: `translate(-50%, -50%) rotate(${cap.rotation}deg) scale(${cap.scale})`,
                }}
              >
                {cap.text}
              </div>
            ))}

            {/* Bottom-left three-dots button on own story for delete option */}
            {activeStory.isOwn && (
              <div
                className="nutium-story-more-wrap"
                onPointerDown={(e) => e.stopPropagation()}
                onPointerUp={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  className="nutium-story-more-btn"
                  onClick={() => setShowStoryMenu((prev) => !prev)}
                  aria-label="Opções do story"
                >
                  <span className="nutium-v-dots nutium-v-dots--white">
                    <span />
                    <span />
                    <span />
                  </span>
                </button>
                {showStoryMenu && (
                  <div className="nutium-story-more-menu" role="menu">
                    <button
                      type="button"
                      role="menuitem"
                      className="nutium-story-more-item"
                      onClick={() => {
                        setShowStoryMenu(false);
                        setShowDeletePrompt(true);
                      }}
                    >
                      Apagar story
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Tap navigation zones */}
            <button
              type="button"
              className="nutium-story-tap nutium-story-tap--left"
              aria-label="Story anterior"
              onClick={handleStoryTapLeft}
            />
            <button
              type="button"
              className="nutium-story-tap nutium-story-tap--right"
              aria-label="Próximo story"
              onClick={handleStoryTapRight}
            />

            {/* Delete prompt triggered after 3-second hold */}
            {showDeletePrompt && (
              <div className="nutium-delete-overlay" role="dialog" aria-label="Apagar story">
                <p className="nutium-delete-title">Apagar este story?</p>
                <div className="nutium-delete-actions">
                  <button
                    type="button"
                    className="nutium-delete-btn nutium-delete-btn--confirm"
                    onClick={handleDeleteActiveStory}
                  >
                    Apagar
                  </button>
                  <button
                    type="button"
                    className="nutium-delete-btn"
                    onClick={() => setShowDeletePrompt(false)}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        <div className="nutium-bottom-wrap">
          <nav className="nutium-pill-bar" aria-label="Navegação Nutium">
            <button
              type="button"
              className="nutium-pill-btn"
              onClick={() => setView('profile')}
              aria-label="Perfil"
            >
              <svg width="28" height="28" viewBox="0 0 36 36" fill="none">
                <circle cx="18" cy="11.2" r="5.6" fill="#6E7EDA" />
                <path
                  d="M7.6 29.2C7.6 22.8 12.2 18.8 18 18.8C23.8 18.8 28.4 22.8 28.4 29.2C28.4 30.3 27.5 31.2 26.4 31.2H9.6C8.5 31.2 7.6 30.3 7.6 29.2Z"
                  fill="#6E7EDA"
                />
              </svg>
            </button>
            <button
              type="button"
              className="nutium-pill-btn"
              onClick={() => setView('contacts')}
              aria-label="Mensagens"
            >
              <NutiumMsgBubbleIcon />
            </button>
            <button
              type="button"
              className="nutium-pill-btn"
              onClick={() => {
                setIsSearchExpanded(false);
                setView('discover');
              }}
              aria-label="Pesquisar perfis"
            >
              <NutiumSearchIcon />
            </button>
          </nav>
        </div>
      </main>
    );
  }

  // =========================================
  // VIEW: Profile (121:32) & Profile Edit/History (121:33)
  // =========================================
  if (view === 'profile' || view === 'profile-edit') {
    const isEdit = view === 'profile-edit';

    return (
      <main className="nutium-screen">
        <input
          ref={profilePhotoInputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={handleProfilePhotoSelected}
        />

        <header className="nutium-header">
          <span className="nutium-header-spacer" />
          {renderBrandTitle()}
          <button
            type="button"
            className="nutium-header-icon-btn"
            onClick={() => {
              setIsEditingName(false);
              setIsEditingBio(false);
              setView(isEdit ? 'profile' : 'profile-edit');
            }}
            aria-label={isEdit ? 'Voltar ao perfil' : 'Editar perfil e notificações'}
          >
            <span className="nutium-v-dots nutium-v-dots--white">
              <span />
              <span />
              <span />
            </span>
          </button>
        </header>

        <div className="nutium-body nutium-profile-body">
          {/* Profile Top Section */}
          <section className="nutium-profile-top">
            <NutiumUserAvatar size={96} imageUrl={profile.photoUrl || undefined} />

            <div className="nutium-profile-meta">
              {isEdit ? (
                <>
                  <button
                    type="button"
                    className="nutium-edit-underline-btn"
                    onClick={() => profilePhotoInputRef.current?.click()}
                  >
                    EDITAR FOTO
                  </button>
                  <button
                    type="button"
                    className="nutium-edit-underline-btn"
                    onClick={() => setIsEditingName((prev) => !prev)}
                  >
                    EDITAR NOME
                  </button>
                  {isEditingName ? (
                    <input
                      type="text"
                      autoFocus
                      className="nutium-inline-edit-input"
                      value={profile.displayName}
                      onChange={(e) =>
                        setProfile((prev) => ({ ...prev, displayName: e.target.value }))
                      }
                      onBlur={() => setIsEditingName(false)}
                    />
                  ) : (
                    <p className="nutium-profile-name">{profile.displayName}</p>
                  )}
                </>
              ) : (
                <>
                  <p className="nutium-profile-name">{profile.displayName}</p>
                  <p className="nutium-profile-stat">
                    <strong>{profile.followingCount}</strong> Seguindo
                  </p>
                  <p className="nutium-profile-stat">
                    <strong>{profile.followersCount}</strong> Seguidores
                  </p>
                </>
              )}
            </div>
          </section>

          {/* Bio */}
          <section className="nutium-profile-bio-section">
            {isEdit && (
              <button
                type="button"
                className="nutium-edit-underline-btn"
                onClick={() => setIsEditingBio((prev) => !prev)}
              >
                EDITAR BIO
              </button>
            )}
            {isEdit && isEditingBio ? (
              <textarea
                autoFocus
                rows={3}
                className="nutium-inline-edit-textarea"
                value={profile.bio}
                onChange={(e) => setProfile((prev) => ({ ...prev, bio: e.target.value }))}
                onBlur={() => setIsEditingBio(false)}
                placeholder="Escreva sua bio..."
              />
            ) : (
              <p className="nutium-profile-bio">
                {profile.bio.trim() ? profile.bio : 'Bio'}
              </p>
            )}
          </section>

          {isEdit ? (
            <>
              {/* Phone & Message Permission Card (auto-saved) */}
              <section className="nutium-profile-card">
                <p className="nutium-card-heading">SEU NÚMERO DE TELEFONE</p>
                <p className="nutium-card-value">{profile.phone}</p>

                <p className="nutium-card-heading nutium-card-heading--spaced">
                  PERMISSÃO DE MENSAGENS
                </p>
                <button
                  type="button"
                  className="nutium-permission-btn"
                  onClick={cycleMessagePermission}
                >
                  {profile.messagePermission}
                </button>
              </section>

              {/* Follow / Like Notifications Card */}
              <section className="nutium-profile-card">
                <p className="nutium-card-heading">Histórico:</p>
                {notifications.length === 0 ? (
                  <p className="nutium-card-empty">
                    Nenhuma notificação de seguimento ainda.
                  </p>
                ) : (
                  <ul className="nutium-notif-list">
                    {notifications.map((n) => (
                      <li key={n.id} className="nutium-notif-item">
                        <span className="nutium-notif-actor">{n.actor}</span> {n.action}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          ) : (
            /* 3-Column Photos Grid (Figma 121:32) */
            <section className="nutium-profile-photos-grid" aria-label="Fotos publicadas">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="nutium-profile-photo-tile">
                  Fotos
                </div>
              ))}
            </section>
          )}
        </div>

        {/* Bottom Pill (Home icon replaces Profile icon on profile views) */}
        <div className="nutium-bottom-wrap">
          <nav className="nutium-pill-bar" aria-label="Navegação Nutium">
            <button
              type="button"
              className="nutium-pill-btn"
              onClick={() => setView('home')}
              aria-label="Início"
            >
              <NutiumHomeIcon />
            </button>
            <button
              type="button"
              className="nutium-pill-btn"
              onClick={() => setView('contacts')}
              aria-label="Mensagens"
            >
              <NutiumMsgBubbleIcon />
            </button>
            <button
              type="button"
              className="nutium-pill-btn"
              onClick={() => {
                setIsSearchExpanded(false);
                setView('discover');
              }}
              aria-label="Pesquisar perfis"
            >
              <NutiumSearchIcon />
            </button>
          </nav>
        </div>
      </main>
    );
  }

  // =========================================
  // VIEW: Contacts List (Figma 122:34)
  // =========================================
  if (view === 'contacts') {
    const filteredContacts = contacts.filter((c) => {
      if (!contactsSearch.trim()) return true;
      const q = contactsSearch.toLowerCase();
      const lastText = c.messages[c.messages.length - 1]?.text ?? '';
      return c.name.toLowerCase().includes(q) || lastText.toLowerCase().includes(q);
    });

    return (
      <main className="nutium-screen">
        <header className="nutium-header">
          <span className="nutium-header-spacer" />
          {renderBrandTitle()}
          <button
            type="button"
            className="nutium-header-icon-btn nutium-header-group-btn"
            aria-label="Novo grupo ou contato"
          >
            <NutiumGroupPlusIcon />
          </button>
        </header>

        <div className="nutium-body nutium-contacts-body">
          {/* Top search input */}
          <div className="nutium-contacts-search">
            <NutiumSearchIcon />
            <input
              type="text"
              className="nutium-contacts-search-input"
              value={contactsSearch}
              onChange={(e) => setContactsSearch(e.target.value)}
              placeholder="Buscar contato..."
              aria-label="Buscar contato"
            />
          </div>

          <section className="nutium-contacts-list" aria-label="Lista de contatos">
            {filteredContacts.map((contact) => {
              const lastMsg = contact.messages[contact.messages.length - 1];
              return (
                <button
                  key={contact.id}
                  type="button"
                  className="nutium-contact-card"
                  onClick={() => handleOpenChat(contact.id)}
                >
                  <NutiumUserAvatar size={56} imageUrl={contact.photoUrl} />

                  <div className="nutium-contact-info">
                    <span className="nutium-contact-name">{contact.name}</span>
                    <span className="nutium-contact-preview">
                      {lastMsg
                        ? lastMsg.deleted
                          ? 'Mensagem apagada'
                          : lastMsg.poll
                            ? `Enquete: ${lastMsg.poll.question}`
                            : lastMsg.images?.length && !lastMsg.text
                              ? 'Foto'
                              : lastMsg.text
                        : 'Nenhuma mensagem ainda'}
                    </span>
                  </div>

                  {lastMsg && (
                    <span className="nutium-contact-status">
                      <NutiumDeliveryArrow
                        direction={lastMsg.sender === 'me' ? 'out' : 'in'}
                        delivered={Boolean(lastMsg.delivered)}
                        read={Boolean(lastMsg.read)}
                      />
                    </span>
                  )}
                </button>
              );
            })}
          </section>
        </div>

        <div className="nutium-bottom-wrap">
          <nav className="nutium-pill-bar" aria-label="Navegação Nutium">
            <button
              type="button"
              className="nutium-pill-btn"
              onClick={() => setView('profile')}
              aria-label="Perfil"
            >
              <svg width="28" height="28" viewBox="0 0 36 36" fill="none">
                <circle cx="18" cy="11.2" r="5.6" fill="#6E7EDA" />
                <path
                  d="M7.6 29.2C7.6 22.8 12.2 18.8 18 18.8C23.8 18.8 28.4 22.8 28.4 29.2C28.4 30.3 27.5 31.2 26.4 31.2H9.6C8.5 31.2 7.6 30.3 7.6 29.2Z"
                  fill="#6E7EDA"
                />
              </svg>
            </button>

            <button
              type="button"
              className="nutium-pill-btn"
              onClick={() => setView('home')}
              aria-label="Início"
            >
              <NutiumHomeIcon />
            </button>

            <button
              type="button"
              className="nutium-pill-btn"
              onClick={() => {
                setIsSearchExpanded(false);
                setView('discover');
              }}
              aria-label="Pesquisar perfis"
            >
              <NutiumSearchIcon />
            </button>
          </nav>
        </div>
      </main>
    );
  }

  // =========================================
  // VIEW: Chat Conversation (Figma 123:35 / 125:36-38)
  // Blue bubbles = recipient, White bubbles = sender
  // Upright triangle (▲) edit button if sent < 1 hour ago
  // Hold 3s on own message (<1h) to delete for everyone
  // =========================================
  if (view === 'chat') {
    const activeContact = contacts.find((c) => c.id === activeContactId);
    if (!activeContact) {
      setView('contacts');
      return null;
    }

    return (
      <main className="nutium-screen">
        {/* Hidden camera & gallery inputs */}
        <input
          ref={chatCameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={handleChatPhotoSelected}
        />
        <input
          ref={chatGalleryInputRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={handleChatPhotoSelected}
        />

        <header className="nutium-header nutium-chat-header">
          <button
            type="button"
            className="nutium-header-icon-btn"
            onClick={() => {
              setIsChatPlusOpen(false);
              setIsPollComposerOpen(false);
              setChatPendingPhotos([]);
              setView('contacts');
            }}
            aria-label="Voltar para contatos"
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <polyline
                points="15,5 8,12 15,19"
                stroke="#FFFFFF"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          <div className="nutium-chat-peer">
            <NutiumUserAvatar size={38} imageUrl={activeContact.photoUrl} />
            <span className="nutium-chat-peer-name">{activeContact.name}</span>
          </div>

          <span className="nutium-header-spacer" />
        </header>

        <div className="nutium-chat-body">
          {activeContact.messages.map((msg) => {
            const isMine = msg.sender === 'me';
            const withinEditWindow =
              Date.now() - msg.createdAt < MESSAGE_EDIT_WINDOW_MS;
            const canEdit = isMine && !msg.deleted && !msg.poll && withinEditWindow;
            const isEditingThis = editingMsgId === msg.id;

            return (
              <div
                key={msg.id}
                className={`nutium-msg-row ${
                  isMine ? 'nutium-msg-row--me' : 'nutium-msg-row--other'
                }`}
              >
                {canEdit && !isEditingThis && (
                  <button
                    type="button"
                    className="nutium-msg-edit-tri"
                    onClick={() => {
                      setEditingMsgId(msg.id);
                      setEditingMsgText(msg.text);
                    }}
                    aria-label="Editar mensagem"
                    title="Editar mensagem (até 1 hora)"
                  >
                    <svg width="14" height="12" viewBox="0 0 14 12" fill="none">
                      <path d="M7 1L13 11H1L7 1Z" fill="#6E7EDA" />
                    </svg>
                  </button>
                )}

                <div
                  className={`nutium-msg-col ${
                    isMine ? 'nutium-msg-col--me' : 'nutium-msg-col--other'
                  }`}
                  onPointerDown={() => handleMsgPressStart(msg)}
                  onPointerUp={handleMsgPressEnd}
                  onPointerLeave={handleMsgPressEnd}
                  onPointerCancel={handleMsgPressEnd}
                >
                  {/* Photos stacked vertically as separate files OUTSIDE the text bubble (same single message) */}
                  {!msg.deleted && !msg.poll && msg.images && msg.images.length > 0 && (
                    <div className="nutium-msg-images-stack">
                      {msg.images.map((src, idx) => (
                        <button
                          key={idx}
                          type="button"
                          className="nutium-msg-image-card"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPreviewDownloadPhoto(src);
                          }}
                          aria-label="Visualizar e baixar foto"
                        >
                          <img src={src} alt="" className="nutium-msg-image" />
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Text / Poll / Deleted bubble rendered separately below photos (same message) */}
                  {(msg.deleted || msg.poll || isEditingThis || msg.text) && (
                    <div
                      className={`nutium-msg-bubble ${
                        isMine ? 'nutium-msg-bubble--me' : 'nutium-msg-bubble--other'
                      } ${msg.deleted ? 'nutium-msg-bubble--deleted' : ''}`}
                    >
                      {msg.deleted ? (
                        <span className="nutium-msg-deleted-text">Mensagem apagada</span>
                      ) : msg.poll ? (
                        <div className="nutium-poll-card">
                          {editingPollTitleMsgId === msg.id ? (
                            <div className="nutium-poll-edit-row">
                              <input
                                type="text"
                                autoFocus
                                className="nutium-msg-edit-input"
                                value={editingPollTitleText}
                                onChange={(e) => setEditingPollTitleText(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleSavePollTitle(msg.id);
                                }}
                              />
                              <button
                                type="button"
                                className="nutium-msg-edit-save"
                                onClick={() => handleSavePollTitle(msg.id)}
                              >
                                OK
                              </button>
                            </div>
                          ) : (
                            <p
                              className="nutium-poll-question"
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                handlePollTitleHoldStart(msg);
                              }}
                              onPointerUp={handlePollTitleHoldEnd}
                              onPointerLeave={handlePollTitleHoldEnd}
                            >
                              {msg.poll.question}
                            </p>
                          )}

                          <div className="nutium-poll-options">
                            {msg.poll.options.map((opt) => {
                              const isEditingOpt =
                                editingPollOpt?.msgId === msg.id &&
                                editingPollOpt?.optId === opt.id;
                              return (
                                <div key={opt.id} className="nutium-poll-option-row">
                                  {isEditingOpt ? (
                                    <div className="nutium-poll-edit-row">
                                      <input
                                        type="text"
                                        autoFocus
                                        className="nutium-msg-edit-input"
                                        value={editingPollOpt.text}
                                        onChange={(e) =>
                                          setEditingPollOpt({
                                            ...editingPollOpt,
                                            text: e.target.value,
                                          })
                                        }
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') handleSavePollOption();
                                        }}
                                      />
                                      <button
                                        type="button"
                                        className="nutium-msg-edit-save"
                                        onClick={handleSavePollOption}
                                      >
                                        OK
                                      </button>
                                    </div>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        className={`nutium-poll-option-btn ${
                                          opt.voted ? 'nutium-poll-option-btn--voted' : ''
                                        }`}
                                        onClick={() => handleVotePoll(msg.id, opt.id)}
                                      >
                                        <span className="nutium-poll-check">
                                          {opt.voted ? '✓' : ''}
                                        </span>
                                        <span>{opt.text}</span>
                                      </button>
                                      {isMine && (
                                        <div className="nutium-poll-opt-actions">
                                          <button
                                            type="button"
                                            className="nutium-poll-mini-btn"
                                            onClick={() =>
                                              setEditingPollOpt({
                                                msgId: msg.id,
                                                optId: opt.id,
                                                text: opt.text,
                                              })
                                            }
                                            aria-label="Renomear opção"
                                            title="Renomear"
                                          >
                                            ✎
                                          </button>
                                          <button
                                            type="button"
                                            className="nutium-poll-mini-btn nutium-poll-mini-btn--danger"
                                            onClick={() => handleDeletePollOption(msg.id, opt.id)}
                                            aria-label="Excluir opção"
                                            title="Excluir"
                                          >
                                            ×
                                          </button>
                                        </div>
                                      )}
                                    </>
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          {isMine && (
                            <div className="nutium-poll-controls">
                              <button
                                type="button"
                                className="nutium-poll-control-btn"
                                onClick={() => handleTogglePollMultiple(msg.id)}
                              >
                                {msg.poll.allowMultiple
                                  ? 'Múltiplas respostas'
                                  : 'Apenas uma resposta'}
                              </button>
                              <button
                                type="button"
                                className="nutium-poll-control-btn nutium-poll-control-btn--danger"
                                onClick={() => handleConfirmDeleteMessage(msg.id)}
                              >
                                Excluir enquete
                              </button>
                            </div>
                          )}
                        </div>
                      ) : isEditingThis ? (
                        <div className="nutium-msg-edit-box">
                          <input
                            type="text"
                            autoFocus
                            className="nutium-msg-edit-input"
                            value={editingMsgText}
                            onChange={(e) => setEditingMsgText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSaveEditedMessage();
                              if (e.key === 'Escape') setEditingMsgId(null);
                            }}
                          />
                          <button
                            type="button"
                            className="nutium-msg-edit-save"
                            onClick={handleSaveEditedMessage}
                          >
                            OK
                          </button>
                        </div>
                      ) : (
                        <p className="nutium-msg-text">{msg.text}</p>
                      )}
                    </div>
                  )}

                  {/* Date, time & delivery/read arrows */}
                  <div className="nutium-msg-meta">
                    <span className="nutium-msg-time">
                      {formatMsgDateTime(msg.createdAt)}
                    </span>
                    {isMine && !msg.deleted && (
                      <NutiumDeliveryArrow
                        direction="out"
                        delivered={Boolean(msg.delivered)}
                        read={Boolean(msg.read)}
                      />
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Full-screen photo preview with Download button */}
        {previewDownloadPhoto && (
          <div
            className="nutium-photo-lightbox"
            role="dialog"
            aria-label="Visualizar foto"
            onClick={() => setPreviewDownloadPhoto(null)}
          >
            <div
              className="nutium-photo-lightbox-content"
              onClick={(e) => e.stopPropagation()}
            >
              <img
                src={previewDownloadPhoto}
                alt=""
                className="nutium-photo-lightbox-img"
              />
              <div className="nutium-photo-lightbox-actions">
                <button
                  type="button"
                  className="nutium-delete-btn"
                  onClick={() => setPreviewDownloadPhoto(null)}
                >
                  Fechar
                </button>
                <button
                  type="button"
                  className="nutium-delete-btn nutium-poll-send-btn"
                  onClick={() => handleDownloadPhoto(previewDownloadPhoto)}
                >
                  Baixar foto
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Delete message confirmation modal (triggered after 3s hold) */}
        {deleteTargetMsgId && (
          <div className="nutium-delete-overlay" role="dialog" aria-label="Apagar mensagem">
            <p className="nutium-delete-title">Apagar mensagem para todos?</p>
            <div className="nutium-delete-actions">
              <button
                type="button"
                className="nutium-delete-btn nutium-delete-btn--confirm"
                onClick={() => handleConfirmDeleteMessage(deleteTargetMsgId)}
              >
                Apagar
              </button>
              <button
                type="button"
                className="nutium-delete-btn"
                onClick={() => setDeleteTargetMsgId(null)}
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {/* Poll Composer Overlay */}
        {isPollComposerOpen && (
          <div className="nutium-poll-composer-backdrop">
            <div className="nutium-poll-composer">
              <h3 className="nutium-poll-composer-title">Criar enquete</h3>
              <input
                type="text"
                className="nutium-inline-edit-input"
                value={pollQuestionDraft}
                onChange={(e) => setPollQuestionDraft(e.target.value)}
                placeholder="Pergunta da enquete..."
              />
              <div className="nutium-poll-composer-opts">
                {pollOptionsDraft.map((opt, idx) => (
                  <div key={idx} className="nutium-poll-edit-row">
                    <input
                      type="text"
                      className="nutium-inline-edit-input"
                      value={opt}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPollOptionsDraft((prev) =>
                          prev.map((p, i) => (i === idx ? val : p)),
                        );
                      }}
                      placeholder={`Opção ${idx + 1}`}
                    />
                    {pollOptionsDraft.length > 2 && (
                      <button
                        type="button"
                        className="nutium-poll-mini-btn nutium-poll-mini-btn--danger"
                        onClick={() =>
                          setPollOptionsDraft((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        ×
                      </button>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  className="nutium-poll-control-btn"
                  onClick={() => setPollOptionsDraft((prev) => [...prev, ''])}
                >
                  + Adicionar opção
                </button>
              </div>
              <button
                type="button"
                className="nutium-poll-control-btn"
                onClick={() => setPollAllowMultipleDraft((prev) => !prev)}
              >
                {pollAllowMultipleDraft
                  ? 'Permitir mais de uma resposta: SIM'
                  : 'Permitir mais de uma resposta: NÃO'}
              </button>
              <div className="nutium-delete-actions">
                <button
                  type="button"
                  className="nutium-delete-btn"
                  onClick={() => setIsPollComposerOpen(false)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="nutium-delete-btn nutium-poll-send-btn"
                  onClick={handleCreatePoll}
                >
                  Enviar
                </button>
              </div>
            </div>
          </div>
        )}

        <footer className="nutium-chat-input-wrap">
          {/* WhatsApp-style photo preview strip */}
          {chatPendingPhotos.length > 0 && (
            <div className="nutium-chat-preview-strip">
              {chatPendingPhotos.map((src, idx) => (
                <div key={idx} className="nutium-chat-preview-item">
                  <img src={src} alt="" className="nutium-chat-preview-img" />
                  <button
                    type="button"
                    className="nutium-chat-preview-remove"
                    onClick={() =>
                      setChatPendingPhotos((prev) => prev.filter((_, i) => i !== idx))
                    }
                    aria-label="Remover foto"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* + popup menu (Foto ao vivo, Foto da galeria, Enquete) */}
          {isChatPlusOpen && (
            <div className="nutium-chat-plus-popup">
              <button
                type="button"
                className="nutium-popup-card"
                onClick={() => chatCameraInputRef.current?.click()}
                aria-label="Foto ao vivo"
              >
                <NutiumCameraIcon />
              </button>
              <button
                type="button"
                className="nutium-popup-card"
                onClick={() => chatGalleryInputRef.current?.click()}
                aria-label="Foto da galeria"
              >
                <NutiumGalleryIcon />
              </button>
              <button
                type="button"
                className="nutium-popup-card"
                onClick={() => {
                  setIsChatPlusOpen(false);
                  setIsPollComposerOpen(true);
                }}
                aria-label="Criar enquete"
              >
                <span className="nutium-popup-poll-label">Enquete</span>
              </button>
            </div>
          )}

          <div className="nutium-chat-input-bar">
            <button
              type="button"
              className={`nutium-chat-plus-btn ${
                isChatPlusOpen ? 'nutium-chat-plus-btn--open' : ''
              }`}
              onClick={() => setIsChatPlusOpen((prev) => !prev)}
              aria-label="Adicionar foto ou enquete"
            >
              +
            </button>

            <input
              type="text"
              className="nutium-chat-input"
              value={chatDraft}
              onChange={(e) => setChatDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSendChatMessage();
              }}
              placeholder={
                chatPendingPhotos.length > 0
                  ? 'Adicione uma legenda (opcional)...'
                  : 'Escreva uma mensagem...'
              }
              aria-label="Escreva uma mensagem"
            />
            <button
              type="button"
              className="nutium-chat-send-btn"
              onClick={handleSendChatMessage}
              aria-label="Enviar mensagem"
            >
              <NutiumSendPlaneIcon />
            </button>
          </div>
        </footer>
      </main>
    );
  }

  // =========================================
  // VIEW: Discover / Search Profiles (Figma 128:39)
  // =========================================
  if (view === 'discover') {
    const filteredUsers = directoryUsers.filter((u) => {
      if (!discoverSearch.trim()) return true;
      const q = discoverSearch.toLowerCase();
      return u.name.toLowerCase().includes(q) || u.bio.toLowerCase().includes(q);
    });

    return (
      <main className="nutium-screen">
        <header className="nutium-header">
          <span className="nutium-header-spacer" />
          {renderBrandTitle()}
          <span className="nutium-header-spacer" />
        </header>

        <div className="nutium-body nutium-contacts-body">
          <div className="nutium-contacts-search">
            <NutiumSearchIcon />
            <input
              type="text"
              autoFocus
              className="nutium-contacts-search-input"
              value={discoverSearch}
              onChange={(e) => setDiscoverSearch(e.target.value)}
              placeholder="Buscar usuários da plataforma..."
              aria-label="Buscar usuários"
            />
          </div>

          <section className="nutium-contacts-list" aria-label="Usuários da plataforma">
            {filteredUsers.length === 0 ? (
              <div className="nutium-empty-state">Nenhum usuário encontrado.</div>
            ) : (
              filteredUsers.map((user) => (
                <button
                  key={user.id}
                  type="button"
                  className="nutium-contact-card"
                  onClick={() => {
                    setSelectedUserId(user.id);
                    setView('other-profile');
                  }}
                >
                  <NutiumUserAvatar size={56} imageUrl={user.photoUrl} />
                  <div className="nutium-contact-info">
                    <span className="nutium-contact-name">{user.name}</span>
                    <span className="nutium-contact-preview">{user.bio || 'Traditio'}</span>
                  </div>
                  {user.isFollowing && (
                    <span className="nutium-following-badge">Seguindo</span>
                  )}
                </button>
              ))
            )}
          </section>
        </div>

        <div className="nutium-bottom-wrap">
          <nav className="nutium-pill-bar" aria-label="Navegação Nutium">
            <button
              type="button"
              className="nutium-pill-btn"
              onClick={() => setView('profile')}
              aria-label="Perfil"
            >
              <svg width="28" height="28" viewBox="0 0 36 36" fill="none">
                <circle cx="18" cy="11.2" r="5.6" fill="#6E7EDA" />
                <path
                  d="M7.6 29.2C7.6 22.8 12.2 18.8 18 18.8C23.8 18.8 28.4 22.8 28.4 29.2C28.4 30.3 27.5 31.2 26.4 31.2H9.6C8.5 31.2 7.6 30.3 7.6 29.2Z"
                  fill="#6E7EDA"
                />
              </svg>
            </button>
            <button
              type="button"
              className="nutium-pill-btn"
              onClick={() => setView('contacts')}
              aria-label="Mensagens"
            >
              <NutiumMsgBubbleIcon />
            </button>
            <button
              type="button"
              className="nutium-pill-btn"
              onClick={() => setView('home')}
              aria-label="Início"
            >
              <NutiumHomeIcon />
            </button>
          </nav>
        </div>
      </main>
    );
  }

  // =========================================
  // VIEW: Other User Profile (Figma 128:40)
  // Follow / Unfollow + click username to open chat anytime
  // =========================================
  if (view === 'other-profile') {
    const targetUser = directoryUsers.find((u) => u.id === selectedUserId);
    if (!targetUser) {
      setView('discover');
      return null;
    }

    return (
      <main className="nutium-screen">
        <header className="nutium-header">
          <button
            type="button"
            className="nutium-header-icon-btn"
            onClick={() => setView('discover')}
            aria-label="Voltar para busca de perfis"
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <polyline
                points="15,5 8,12 15,19"
                stroke="#FFFFFF"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          {renderBrandTitle()}
          <span className="nutium-header-spacer" />
        </header>

        <div className="nutium-body nutium-profile-body">
          <section className="nutium-profile-top">
            <NutiumUserAvatar size={96} imageUrl={targetUser.photoUrl} />

            <div className="nutium-profile-meta">
              <button
                type="button"
                className="nutium-other-name-btn"
                onClick={() => handleOpenChatWithUser(targetUser)}
                title="Clique no nome para abrir uma conversa"
              >
                {targetUser.name}
              </button>
              <p className="nutium-profile-stat">
                <strong>{targetUser.followingCount}</strong> Seguindo
              </p>
              <p className="nutium-profile-stat">
                <strong>{targetUser.followersCount}</strong> Seguidores
              </p>
            </div>
          </section>

          <button
            type="button"
            className={`nutium-follow-btn ${
              targetUser.isFollowing ? 'nutium-follow-btn--active' : ''
            }`}
            onClick={() => handleToggleFollowUser(targetUser.id)}
          >
            {targetUser.isFollowing ? 'Deixar de seguir' : 'Seguir'}
          </button>

          <section className="nutium-profile-bio-section">
            <p className="nutium-profile-bio">{targetUser.bio || 'Bio'}</p>
          </section>

          <section className="nutium-profile-photos-grid" aria-label="Fotos publicadas">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="nutium-profile-photo-tile">
                Fotos
              </div>
            ))}
          </section>
        </div>

        <div className="nutium-bottom-wrap">
          <nav className="nutium-pill-bar" aria-label="Navegação Nutium">
            <button
              type="button"
              className="nutium-pill-btn"
              onClick={() => setView('profile')}
              aria-label="Perfil"
            >
              <svg width="28" height="28" viewBox="0 0 36 36" fill="none">
                <circle cx="18" cy="11.2" r="5.6" fill="#6E7EDA" />
                <path
                  d="M7.6 29.2C7.6 22.8 12.2 18.8 18 18.8C23.8 18.8 28.4 22.8 28.4 29.2C28.4 30.3 27.5 31.2 26.4 31.2H9.6C8.5 31.2 7.6 30.3 7.6 29.2Z"
                  fill="#6E7EDA"
                />
              </svg>
            </button>
            <button
              type="button"
              className="nutium-pill-btn"
              onClick={() => setView('contacts')}
              aria-label="Mensagens"
            >
              <NutiumMsgBubbleIcon />
            </button>
            <button
              type="button"
              className="nutium-pill-btn"
              onClick={() => setView('home')}
              aria-label="Início"
            >
              <NutiumHomeIcon />
            </button>
          </nav>
        </div>
      </main>
    );
  }

  // =========================================
  // VIEW: Home (120:17) & Favoritados (120:19 / 120:20)
  // =========================================
  const displayedPosts = view === 'favorites' ? favoritePosts : posts;

  return (
    <main className="nutium-screen">
      <header className="nutium-header">
        <button
          type="button"
          className="nutium-header-icon-btn"
          onClick={handleOpenStoryCreator}
          aria-label="Criar story"
        >
          <span className="nutium-header-plus">+</span>
        </button>

        {renderBrandTitle()}

        <button
          type="button"
          className="nutium-header-icon-btn"
          onClick={handleToggleFavoritesView}
          aria-label={view === 'favorites' ? 'Voltar ao feed' : 'Favoritados'}
        >
          <NutiumHeartIcon filled size={27} />
        </button>
      </header>

      <div className="nutium-body">
        {view === 'home' && (
          <section className="nutium-stories-row" aria-label="Stories">
            <button
              type="button"
              className="nutium-story-bubble-btn"
              onClick={handleOpenOwnStories}
              aria-label={hasOwnStory ? 'Ver seu story' : 'Criar seu story'}
            >
              <NutiumUserAvatar
                size={68}
                activeStory={hasOwnStory}
                showAddBadge
                imageUrl={latestOwnStoryThumb}
              />
            </button>
          </section>
        )}

        <section className="nutium-feed" aria-label="Publicações">
          {displayedPosts.length === 0 ? (
            <div className="nutium-empty-state">
              {view === 'favorites'
                ? searchQuery.trim()
                  ? 'Nenhum favorito encontrado para essa busca.'
                  : 'Você ainda não favoritou nenhuma publicação.'
                : 'Nenhuma publicação por aqui ainda.'}
            </div>
          ) : (
            displayedPosts.map((post) => (
              <article key={post.id} className="nutium-post-card">
                <div className="nutium-post-head">
                  <div className="nutium-post-author">
                    <span className="nutium-post-mini-avatar" aria-hidden="true" />
                    <span className="nutium-post-username">{post.authorName}</span>
                  </div>
                  <div className="nutium-post-actions">
                    <button
                      type="button"
                      className="nutium-post-action-btn"
                      onClick={() => handleToggleFavorite(post.id)}
                      aria-label="Favoritar"
                    >
                      <NutiumHeartIcon filled={post.favorited} size={22} />
                    </button>
                  </div>
                </div>
                <div className="nutium-post-image">
                  {post.imageUrl ? <img src={post.imageUrl} alt={post.caption} /> : <span>Imagem</span>}
                </div>
                <p className="nutium-post-caption">{post.caption}</p>
                {post.topComment && <p className="nutium-post-comment">{post.topComment}</p>}
              </article>
            ))
          )}
        </section>
      </div>

      <div className="nutium-bottom-wrap">
        <div
          className={`nutium-pill-shell ${
            view === 'favorites' && isSearchExpanded ? 'nutium-pill-shell--search' : ''
          }`}
        >
          {view === 'favorites' && (
            <div
              className={`nutium-pill-search-area ${
                isSearchExpanded ? 'nutium-pill-search-area--open' : ''
              }`}
            >
              <input
                ref={searchInputRef}
                type="text"
                className="nutium-pill-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar usuário ou legenda..."
                aria-label="Buscar por usuário ou legenda"
              />
            </div>
          )}

          <nav className="nutium-pill-bar nutium-pill-bar--inner" aria-label="Navegação Nutium">
            <button
              type="button"
              className="nutium-pill-btn"
              onClick={() => {
                setView('profile');
                setIsSearchExpanded(false);
              }}
              aria-label="Perfil"
            >
              <svg width="28" height="28" viewBox="0 0 36 36" fill="none">
                <circle cx="18" cy="11.2" r="5.6" fill="#6E7EDA" />
                <path
                  d="M7.6 29.2C7.6 22.8 12.2 18.8 18 18.8C23.8 18.8 28.4 22.8 28.4 29.2C28.4 30.3 27.5 31.2 26.4 31.2H9.6C8.5 31.2 7.6 30.3 7.6 29.2Z"
                  fill="#6E7EDA"
                />
              </svg>
            </button>

            <button
              type="button"
              className="nutium-pill-btn"
              onClick={() => {
                setView('contacts');
                setIsSearchExpanded(false);
              }}
              aria-label="Mensagens"
            >
              <NutiumMsgBubbleIcon />
            </button>

            <button
              type="button"
              className="nutium-pill-btn"
              onClick={() => {
                if (view === 'favorites') {
                  setIsSearchExpanded((prev) => !prev);
                } else {
                  setIsSearchExpanded(false);
                  setView('discover');
                }
              }}
              aria-label={view === 'favorites' ? 'Pesquisar nos favoritos' : 'Pesquisar perfis'}
            >
              <NutiumSearchIcon />
            </button>
          </nav>
        </div>
      </div>
    </main>
  );
}
