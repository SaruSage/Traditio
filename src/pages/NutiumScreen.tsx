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
import { ensureFirebaseAuth } from '../lib/firebase';
import { loadSession } from '../utils/sessionStorage';
import {
  buildDefaultNutiumUsername,
  loadManagedUsers,
  logActivity,
  resolveNutiumHandle,
  updateManagedUser,
} from '../utils/adminStore';
import { TRADITIO_CLOUD_SYNC_EVENT } from '../services/traditioFirestore';
import {
  createPostInFirestore,
  createStoryInFirestore,
  deletePostInFirestore,
  deleteStoryInFirestore,
  getDeletedPostIds,
  getDeletedStoryIds,
  getLocalDmReadMap,
  isDmMessageUnreadFor,
  markDmThreadReadInFirestore,
  saveUserFollowingToFirestore,
  sendDmMessagesToFirestore,
  subscribeToFollowGraph,
  subscribeToPosts,
  subscribeToStories,
  subscribeToUserDms,
  schedulePostLikeInFirestore,
  syncUserProfileToFirestore,
  updatePostInFirestore,
  type FollowGraph,
} from '../services/nutiumFirestore';
import {
  purgePostPhotosFromMemorial,
  purgeStoryPhotosFromMemorial,
} from '../utils/memorialStore';

export interface NutiumInitialTarget {
  type: 'post' | 'story';
  id: string;
  action: 'comments' | 'menu' | 'view';
}

interface NutiumScreenProps {
  onClose: () => void;
  userName?: string;
  phoneNumber?: string;
  adminMode?: boolean;
  targetUserId?: string;
  isAccountSuspended?: boolean;
  isChatSuspended?: boolean;
  isPostingSuspended?: boolean;
  initialTarget?: NutiumInitialTarget | null;
  onInitialTargetHandled?: () => void;
  initialDraftPhotos?: string[] | null;
  onInitialDraftPhotosHandled?: () => void;
  onOpenDocumentation?: () => void;
  onUpdateModeration?: (updates: {
    nutiumSuspended?: boolean;
    nutiumChatSuspended?: boolean;
    nutiumPostingSuspended?: boolean;
  }) => void;
}

type NutiumView =
  | 'home'
  | 'favorites'
  | 'create-story'
  | 'view-story'
  | 'create-post'
  | 'view-post'
  | 'profile'
  | 'profile-edit'
  | 'contacts'
  | 'chat'
  | 'create-group'
  | 'group-info'
  | 'discover'
  | 'other-profile'
  | 'connections';

type ConnectionsTab = 'following' | 'followers';

interface DirectoryUser {
  id: string;
  name: string;
  fullName?: string;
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
  senderId?: string;
  senderName?: string;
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
  isGroup?: boolean;
  creatorId?: string;
  adminIds?: string[];
  memberIds?: string[];
  blocked?: boolean;
}

interface NutiumStory {
  id: string;
  authorName: string;
  isOwn: boolean;
  layout: StoryLayout;
  photos: string[]; // data URLs
  captions: StoryCaption[];
  createdAt: number;
  deletedByGov?: boolean;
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

interface PostComment {
  id: string;
  authorId: 'me' | string;
  authorName: string;
  text: string;
  createdAt: number;
}

interface NutiumPost {
  id: string;
  authorId: 'me' | string;
  authorCitizenId?: string;
  authorName: string;
  authorPhotoUrl?: string;
  caption: string;
  images: string[]; // 1 to 3 photos
  likesCount: number;
  favorited: boolean;
  comments?: PostComment[];
  topComment?: string;
  createdAt: number;
  syncStatus?: 'pending' | 'synced' | 'local';
  deletedByGov?: boolean;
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
const FOLLOWERS_STORAGE_KEY = 'traditio_nutium_followers_v1';
const POSTS_STORAGE_KEY = 'traditio_nutium_posts_v1';
const REPORTED_POSTS_STORAGE_KEY = 'traditio_nutium_reported_posts_v1';
const POST_CAPTION_MAX_CHARS = 300;
const STORY_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

function getReportedPostsStorageKey(): string {
  const session = loadSession();
  const cid = session ? (session.userId || `user-${session.createdAt}`).trim() : '';
  return cid ? `${REPORTED_POSTS_STORAGE_KEY}_${cid}` : REPORTED_POSTS_STORAGE_KEY;
}

function loadReportedPostIds(): string[] {
  try {
    const userKey = getReportedPostsStorageKey();
    const raw =
      window.localStorage.getItem(userKey) ??
      window.localStorage.getItem(REPORTED_POSTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveReportedPostIds(ids: string[]): void {
  try {
    const userKey = getReportedPostsStorageKey();
    window.localStorage.setItem(userKey, JSON.stringify(ids));
    window.dispatchEvent(new Event('traditio-nutium-updated'));
  } catch {
    // Ignore quota errors
  }
}
const POST_FEED_TTL_MS = 72 * 60 * 60 * 1000; // 72 hours on general feed (permanent on profile!)
const STORY_DURATION_MS = 30 * 1000; // 30 seconds
const DOUBLE_TAP_CLOSE_MS = 320; // 2 quick taps/clicks on NUTIUM title
const HOLD_DELETE_STORY_MS = 3000; // 3 seconds on own story
const MESSAGE_EDIT_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const GROUP_MIN_MEMBERS = 1;
const GROUP_MAX_MEMBERS = 30;

function compressImageFile(
  file: File,
  maxDimension: number,
  quality: number,
  maxChars: number,
): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve('');
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) {
        resolve('');
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(rawDataUrl);
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }

          let scale = Math.min(1, maxDimension / Math.max(img.width, img.height, 1));
          let q = quality;
          let result = '';

          for (let attempt = 0; attempt < 4; attempt++) {
            const w = Math.max(1, Math.round(img.width * scale));
            const h = Math.max(1, Math.round(img.height * scale));
            canvas.width = w;
            canvas.height = h;
            ctx.clearRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            result = canvas.toDataURL('image/jpeg', q);
            if (result.length <= maxChars) break;
            scale *= 0.78;
            q = Math.max(0.45, q - 0.1);
          }

          resolve(result || rawDataUrl);
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Enforces Nutium username rule:
 * Single word (no spaces), letters/numbers/symbols allowed, NO emojis, max 10 characters.
 */
function sanitizeNutiumUsername(raw: string): string {
  const withoutEmoji = raw.replace(/\p{Extended_Pictographic}/gu, '');
  const singleWord = withoutEmoji.replace(/\s+/g, '');
  return singleWord.slice(0, 14);
}

function loadPosts(): NutiumPost[] {
  try {
    const raw = window.localStorage.getItem(POSTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const deletedSet = getDeletedPostIds();
    return parsed.filter((p: NutiumPost) => p?.id && !deletedSet.has(p.id));
  } catch {
    return [];
  }
}

function savePosts(posts: NutiumPost[]): void {
  const capped = posts.slice(0, 15);
  try {
    window.localStorage.setItem(POSTS_STORAGE_KEY, JSON.stringify(capped));
  } catch {
    // Fallback to a smaller cache slice so heavy base64 images never fill the 5MB localStorage quota
    try {
      window.localStorage.setItem(POSTS_STORAGE_KEY, JSON.stringify(capped.slice(0, 5)));
    } catch {
      try {
        window.localStorage.removeItem(POSTS_STORAGE_KEY);
      } catch {
        // Ignore
      }
    }
  }
}

const REMOVED_DEMO_IDS = new Set(['demo-1', 'demo-2']);

function buildDirectoryFromCitizens(
  followGraph?: FollowGraph,
  overrideCitizenId?: string,
): {
  users: DirectoryUser[];
  ownFollowers: string[];
} {
  const session = loadSession();
  const myId = overrideCitizenId || (session ? session.userId || `user-${session.createdAt}` : '');
  const allCitizens = loadManagedUsers();

  const getFollowingFor = (citizenId: string, fallback?: string[]): string[] => {
    if (followGraph && Array.isArray(followGraph[citizenId])) {
      return followGraph[citizenId];
    }
    return Array.isArray(fallback) ? fallback : [];
  };

  const me = allCitizens.find((u) => u.id === myId);
  const myFollowingSet = new Set(getFollowingFor(myId, me?.nutiumFollowingIds));

  const users: DirectoryUser[] = allCitizens
    .filter((u) => u.id !== myId)
    .map((u) => {
      const handle = sanitizeNutiumUsername(resolveNutiumHandle(u));
      const followersCount = allCitizens.filter((other) =>
        getFollowingFor(other.id, other.nutiumFollowingIds).includes(u.id),
      ).length;
      const followingCount = getFollowingFor(u.id, u.nutiumFollowingIds).length;
      return {
        id: u.id,
        name: handle,
        fullName: u.fullName,
        bio: u.role && u.role !== 'Nenhum declarado' ? u.role : 'Cidadão de Traditio',
        photoUrl: u.nutiumPhotoUrl || undefined,
        followingCount,
        followersCount,
        isFollowing: myFollowingSet.has(u.id),
      };
    });

  const ownFollowers = allCitizens
    .filter((u) => u.id !== myId && getFollowingFor(u.id, u.nutiumFollowingIds).includes(myId))
    .map((u) => u.id);

  return { users, ownFollowers };
}

function loadDirectoryUsers(): DirectoryUser[] {
  return buildDirectoryFromCitizens().users;
}

function loadOwnFollowerIds(): string[] {
  try {
    const raw = window.localStorage.getItem(FOLLOWERS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((id: string) => !REMOVED_DEMO_IDS.has(id));
      }
    }
  } catch {
    // Ignore storage errors
  }
  return [];
}

function saveOwnFollowerIds(ids: string[]): void {
  try {
    window.localStorage.setItem(FOLLOWERS_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore quota errors
  }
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

function getContactsStorageKey(citizenId?: string): string {
  const clean = (citizenId || '').trim();
  return clean ? `${CONTACTS_STORAGE_KEY}_${clean}` : CONTACTS_STORAGE_KEY;
}

function loadContacts(citizenId?: string): NutiumContact[] {
  try {
    const scopedKey = getContactsStorageKey(citizenId);
    const raw = window.localStorage.getItem(scopedKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((c: NutiumContact) => !REMOVED_DEMO_IDS.has(c?.id))
          .map((c: NutiumContact) => ({
            ...c,
            messages: Array.isArray(c.messages) ? splitCombinedMessages(c.messages) : [],
          }));
      }
    }
  } catch {
    // Ignore storage errors
  }
  return [];
}

function saveContacts(contacts: NutiumContact[], citizenId?: string): void {
  try {
    window.localStorage.setItem(getContactsStorageKey(citizenId), JSON.stringify(contacts));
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
    const deletedStories = getDeletedStoryIds();
    return parsed
      .filter(
        (s: NutiumStory) =>
          s &&
          s.id &&
          !deletedStories.has(s.id) &&
          typeof s.createdAt === 'number' &&
          now - s.createdAt < STORY_TTL_MS,
      )
      .map((s: NutiumStory) => ({
        ...s,
        captions: normalizeCaptions(s.captions),
      }));
  } catch {
    return [];
  }
}

function saveStories(stories: NutiumStory[]): void {
  const capped = stories.slice(-12);
  try {
    window.localStorage.setItem(STORIES_STORAGE_KEY, JSON.stringify(capped));
  } catch {
    try {
      window.localStorage.setItem(STORIES_STORAGE_KEY, JSON.stringify(capped.slice(-4)));
    } catch {
      try {
        window.localStorage.removeItem(STORIES_STORAGE_KEY);
      } catch {
        // Ignore
      }
    }
  }
}

function loadProfile(defaultName?: string, overrideCitizenId?: string): NutiumProfile {
  const session = loadSession();
  const myId = overrideCitizenId || (session ? session.userId || `user-${session.createdAt}` : '');
  const citizen = myId ? loadManagedUsers().find((u) => u.id === myId) : undefined;
  const preferredHandle = citizen
    ? sanitizeNutiumUsername(resolveNutiumHandle(citizen))
    : session && !overrideCitizenId
      ? sanitizeNutiumUsername(
          buildDefaultNutiumUsername(session.fullName || defaultName || 'Usuario', session.birthDate),
        )
      : sanitizeNutiumUsername(defaultName || 'Usuario');

  // When ADM supervises another user, never load the ADM's own localStorage profile
  if (overrideCitizenId) {
    return {
      displayName: preferredHandle || 'Usuario',
      bio: citizen?.role && citizen.role !== 'Nenhum declarado' ? citizen.role : '',
      photoUrl: citizen?.nutiumPhotoUrl || '',
      phone: citizen?.phoneNumber ?? 'Pendente',
      messagePermission: 'LIVRE',
      followingCount: Array.isArray(citizen?.nutiumFollowingIds) ? citizen.nutiumFollowingIds.length : 0,
      followersCount: 0,
    };
  }

  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<NutiumProfile>;
      const storedName = parsed.displayName ? sanitizeNutiumUsername(parsed.displayName) : '';
      const resolvedStored = session
        ? sanitizeNutiumUsername(
            resolveNutiumHandle({
              fullName: session.fullName,
              birthDate: session.birthDate,
              nutiumUsername: storedName,
            }),
          )
        : storedName;
      return {
        displayName: resolvedStored || preferredHandle || 'Usuario',
        bio: parsed.bio ?? '',
        photoUrl: citizen?.nutiumPhotoUrl || parsed.photoUrl || '',
        phone: parsed.phone ?? session?.phoneNumber ?? 'Pendente',
        messagePermission: parsed.messagePermission ?? 'LIVRE',
        followingCount: typeof parsed.followingCount === 'number' ? parsed.followingCount : 0,
        followersCount: typeof parsed.followersCount === 'number' ? parsed.followersCount : 0,
      };
    }
  } catch {
    // Ignore storage errors
  }
  return {
    displayName: preferredHandle || 'Usuario',
    bio: '',
    photoUrl: citizen?.nutiumPhotoUrl || '',
    phone: session?.phoneNumber ?? 'Pendente',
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

export function NutiumScreen({
  onClose,
  userName,
  phoneNumber,
  adminMode = false,
  targetUserId,
  isAccountSuspended = false,
  isChatSuspended = false,
  isPostingSuspended = false,
  initialTarget = null,
  onInitialTargetHandled,
  initialDraftPhotos = null,
  onInitialDraftPhotosHandled,
  onOpenDocumentation,
  onUpdateModeration,
}: NutiumScreenProps) {
  const supervisedCitizenId = adminMode && targetUserId ? targetUserId : undefined;
  const [view, setView] = useState<NutiumView>('home');
  const [isCloseCardOpen, setIsCloseCardOpen] = useState(false);

  // Post 3-dots menu, caption edit, reported list & comments modal
  const [activePostMenuId, setActivePostMenuId] = useState<string | null>(null);
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editingPostCaption, setEditingPostCaption] = useState('');
  const [editingPostImages, setEditingPostImages] = useState<string[]>([]);
  const [reportedPostIds, setReportedPostIds] = useState<string[]>(() =>
    loadReportedPostIds(),
  );
  const [commentsPostId, setCommentsPostId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const postCaptionRef = useRef<HTMLTextAreaElement>(null);

  // Favorites search expansion (500ms smooth expand inside bottom pill)
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Profile (auto-saved immediately on any change)
  const [profile, setProfile] = useState<NutiumProfile>(() =>
    loadProfile(userName, supervisedCitizenId),
  );
  const [isEditingName, setIsEditingName] = useState(false);
  const [isEditingBio, setIsEditingBio] = useState(false);
  const [notifications] = useState<NutiumNotification[]>([]);
  const profilePhotoInputRef = useRef<HTMLInputElement>(null);

  // Stories & Publicados (Posts) state
  const [stories, setStories] = useState<NutiumStory[]>(() => loadFreshStories());
  const [posts, setPosts] = useState<NutiumPost[]>(() => loadPosts());

  // Create Publicado state
  const [postDraftImages, setPostDraftImages] = useState<string[]>([]);
  const [postDraftCaption, setPostDraftCaption] = useState('');
  const [postCarouselIdx, setPostCarouselIdx] = useState(0);
  const [activePostId, setActivePostId] = useState<string | null>(null);
  const [postSlideMap, setPostSlideMap] = useState<Record<string, number>>({});
  const postGalleryInputRef = useRef<HTMLInputElement>(null);
  const postCameraInputRef = useRef<HTMLInputElement>(null);

  // Live Camera Modal state (exclusively opens real camera, never gallery)
  const [liveCameraTarget, setLiveCameraTarget] = useState<'post' | 'story' | 'chat' | null>(null);
  const [cameraFacingMode, setCameraFacingMode] = useState<'environment' | 'user'>('environment');
  const [liveCameraError, setLiveCameraError] = useState<string | null>(null);
  const liveCameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const liveCameraStreamRef = useRef<MediaStream | null>(null);

  // Contacts & Chat state
  const [contacts, setContacts] = useState<NutiumContact[]>(() => {
    if (supervisedCitizenId) return [];
    const s = loadSession();
    const cid = s ? (s.userId || `user-${s.createdAt}`).trim() : '';
    return loadContacts(cid);
  });
  const [contactsSearch, setContactsSearch] = useState('');
  const [activeContactId, setActiveContactId] = useState<string | null>(null);
  const chatBodyRef = useRef<HTMLDivElement | null>(null);
  const chatWasAtBottomRef = useRef<boolean>(true);
  const prevChatContactIdRef = useRef<string | null>(null);
  const prevChatMsgCountRef = useRef<number>(0);

  // Create Group & Group Info state
  const [groupNameDraft, setGroupNameDraft] = useState('');
  const [groupSelectedIds, setGroupSelectedIds] = useState<string[]>([]);
  const [groupAddSearch, setGroupAddSearch] = useState('');
  const [isDeleteGroupConfirmOpen, setIsDeleteGroupConfirmOpen] = useState(false);
  const [isLeaveGroupConfirmOpen, setIsLeaveGroupConfirmOpen] = useState(false);
  const [removeTargetMemberId, setRemoveTargetMemberId] = useState<string | null>(null);
  const [isContactOptionsOpen, setIsContactOptionsOpen] = useState(false);
  const [isDeleteContactConfirmOpen, setIsDeleteContactConfirmOpen] = useState(false);

  // User discovery & other user profile state
  const [directoryUsers, setDirectoryUsers] = useState<DirectoryUser[]>(() =>
    loadDirectoryUsers(),
  );
  const [ownFollowerIds, setOwnFollowerIds] = useState<string[]>(() => loadOwnFollowerIds());
  const [resolvedMyCitizenId, setResolvedMyCitizenId] = useState<string>(() => {
    if (supervisedCitizenId) return supervisedCitizenId.trim();
    const s = loadSession();
    return s ? (s.userId || `user-${s.createdAt}`).trim() : '';
  });
  const [discoverSearch, setDiscoverSearch] = useState('');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  // Connections (Seguindo / Seguidores) view state
  const [connectionsTab, setConnectionsTab] = useState<ConnectionsTab>('following');
  const [connectionsOwnerId, setConnectionsOwnerId] = useState<'me' | string>('me');
  const [connectionsReturnView, setConnectionsReturnView] = useState<'profile' | 'other-profile'>(
    'profile',
  );
  const [activeConnMenuUserId, setActiveConnMenuUserId] = useState<string | null>(null);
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

  // Double-click/tap timer for NUTIUM header brand close card
  const brandLastTapRef = useRef<number>(0);
  const brandSingleTapTimerRef = useRef<number | null>(null);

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
    window.dispatchEvent(new Event('traditio-nutium-updated'));
  }, [stories]);

  // Propagate Nutium username changes to all own publicados, destaques and comments
  useEffect(() => {
    const cleanHandle = sanitizeNutiumUsername(profile.displayName);
    if (!cleanHandle) return;

    setStories((prev) => {
      const needsUpdate = prev.some((s) => s.isOwn && s.authorName !== cleanHandle);
      if (!needsUpdate) return prev;
      return prev.map((s) => (s.isOwn ? { ...s, authorName: cleanHandle } : s));
    });

    setPosts((prev) => {
      const ownPostsToSync: string[] = [];
      let changed = false;
      const next = prev.map((p) => {
        const updateAuthor = p.authorId === 'me' && p.authorName !== cleanHandle;
        const commentsChanged = (p.comments ?? []).some(
          (c) => c.authorId === 'me' && c.authorName !== cleanHandle,
        );
        if (!updateAuthor && !commentsChanged) return p;
        changed = true;
        if (updateAuthor && p.syncStatus === 'synced') {
          ownPostsToSync.push(p.id);
        }
        return {
          ...p,
          authorName: updateAuthor ? cleanHandle : p.authorName,
          comments: commentsChanged
            ? (p.comments ?? []).map((c) =>
                c.authorId === 'me' ? { ...c, authorName: cleanHandle } : c,
              )
            : p.comments,
        };
      });

      if (ownPostsToSync.length > 0) {
        for (const postId of ownPostsToSync) {
          void updatePostInFirestore(postId, { authorName: cleanHandle });
        }
      }

      return changed ? next : prev;
    });
  }, [profile.displayName]);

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

  // Auto-save profile whenever modified (skipped in ADM supervision mode)
  useEffect(() => {
    if (supervisedCitizenId) return;
    saveProfile(profile);
  }, [profile, supervisedCitizenId]);

  // Auto-save contacts/messages whenever modified (skipped in ADM supervision mode)
  useEffect(() => {
    if (supervisedCitizenId) return;
    saveContacts(contacts, resolvedMyCitizenId);
  }, [contacts, supervisedCitizenId, resolvedMyCitizenId]);

  // Auto-save directory follow states (skipped in ADM supervision mode)
  useEffect(() => {
    if (supervisedCitizenId) return;
    saveDirectoryUsers(directoryUsers);
  }, [directoryUsers, supervisedCitizenId]);

  // Auto-save own followers list (skipped in ADM supervision mode)
  useEffect(() => {
    if (supervisedCitizenId) return;
    saveOwnFollowerIds(ownFollowerIds);
  }, [ownFollowerIds, supervisedCitizenId]);

  // Auto-save publicados (posts) to localStorage cache
  useEffect(() => {
    savePosts(posts);
    window.dispatchEvent(new Event('traditio-nutium-updated'));
  }, [posts]);

  // Navigate directly to a post or story when opened from the Home Carousel
  useEffect(() => {
    if (!initialTarget) return;
    if (initialTarget.type === 'post') {
      const targetPost = posts.find((p) => p.id === initialTarget.id);
      if (targetPost) {
        setView('home');
        if (initialTarget.action === 'comments') {
          setCommentsPostId(targetPost.id);
          setCommentDraft('');
          setActivePostMenuId(null);
        } else if (initialTarget.action === 'menu') {
          setActivePostMenuId(targetPost.id);
          setCommentsPostId(null);
        }
      }
    } else if (initialTarget.type === 'story') {
      const ownList = stories.filter((s) => s.isOwn);
      const idx = ownList.findIndex((s) => s.id === initialTarget.id);
      if (idx >= 0) {
        setActiveStoryIndex(idx);
        setStoryElapsedMs(0);
        setView('view-story');
      } else {
        setView('home');
      }
    }
    onInitialTargetHandled?.();
  }, [initialTarget, onInitialTargetHandled, posts, stories]);

  // Open directly in "Novo Publicado" when launched from Memorial camera/gallery
  useEffect(() => {
    if (!initialDraftPhotos || initialDraftPhotos.length === 0) return;
    setPostDraftImages(initialDraftPhotos.slice(0, 3));
    setPostDraftCaption('');
    setPostCarouselIdx(0);
    setView('create-post');
    onInitialDraftPhotosHandled?.();
  }, [initialDraftPhotos, onInitialDraftPhotosHandled]);

  // Keep Nutium user directory, follower counts, and own Nutium profile photo synced LIVE with Cloud Firestore
  const followGraphRef = useRef<FollowGraph>({});

  useEffect(() => {
    const syncDir = (graphOverride?: FollowGraph) => {
      const graph = graphOverride ?? followGraphRef.current;
      const { users, ownFollowers } = buildDirectoryFromCitizens(graph, supervisedCitizenId);
      setDirectoryUsers(users);
      setOwnFollowerIds(ownFollowers);

      const session = loadSession();
      const effectiveId =
        supervisedCitizenId || (session ? session.userId || `user-${session.createdAt}` : '');
      if (effectiveId) {
        const me = loadManagedUsers().find((u) => u.id === effectiveId);
        const cloudNutiumPhoto = me?.nutiumPhotoUrl || '';
        const resolvedNick = me
          ? sanitizeNutiumUsername(resolveNutiumHandle(me))
          : !supervisedCitizenId && session
            ? sanitizeNutiumUsername(buildDefaultNutiumUsername(session.fullName, session.birthDate))
            : '';
        setProfile((prev) => {
          const nextPhoto = cloudNutiumPhoto || prev.photoUrl;
          const nextName = resolvedNick || prev.displayName;
          if (prev.photoUrl === nextPhoto && prev.displayName === nextName) return prev;
          return { ...prev, photoUrl: nextPhoto, displayName: nextName };
        });
      }
    };

    syncDir();
    const onCloudSync = () => syncDir();
    window.addEventListener(TRADITIO_CLOUD_SYNC_EVENT, onCloudSync);

    let active = true;
    let unsubFollows: (() => void) | null = null;
    void ensureFirebaseAuth().then((user) => {
      if (!active || !user) return;
      unsubFollows = subscribeToFollowGraph((graph) => {
        if (!active) return;
        followGraphRef.current = graph;
        syncDir(graph);
      });
    });

    return () => {
      active = false;
      window.removeEventListener(TRADITIO_CLOUD_SYNC_EVENT, onCloudSync);
      if (unsubFollows) unsubFollows();
    };
  }, []);

  // Auto-scroll chat to bottom when entering a chat or when a new message arrives while at/near bottom
  const activeChatMsgCount =
    view === 'chat' && activeContactId
      ? (contacts.find((c) => c.id === activeContactId)?.messages.length ?? 0)
      : 0;

  useEffect(() => {
    if (view !== 'chat' || !activeContactId) {
      prevChatContactIdRef.current = null;
      prevChatMsgCountRef.current = 0;
      return;
    }

    const contactChanged = prevChatContactIdRef.current !== activeContactId;
    const msgAdded = activeChatMsgCount > prevChatMsgCountRef.current;
    prevChatContactIdRef.current = activeContactId;
    prevChatMsgCountRef.current = activeChatMsgCount;

    if (!contactChanged && !msgAdded) return;
    if (!contactChanged && !chatWasAtBottomRef.current) return;

    const scrollToBottom = () => {
      const el = chatBodyRef.current;
      if (!el) return;
      el.scrollTop = el.scrollHeight;
      chatWasAtBottomRef.current = true;
    };

    const rafId = window.requestAnimationFrame(scrollToBottom);
    const tId = window.setTimeout(scrollToBottom, 80);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(tId);
    };
  }, [view, activeContactId, activeChatMsgCount]);

  // Keep resolvedMyCitizenId synced whenever cloud reconciles the active session or ADM changes target
  useEffect(() => {
    const computeId = () => {
      if (supervisedCitizenId) return supervisedCitizenId.trim();
      const s = loadSession();
      return s ? (s.userId || `user-${s.createdAt}`).trim() : '';
    };
    setResolvedMyCitizenId(computeId());
    const handleSync = () => {
      setResolvedMyCitizenId(computeId());
      const deletedSet = getDeletedPostIds();
      if (deletedSet.size > 0) {
        setPosts((prev) => {
          const filtered = prev.filter((p) => !deletedSet.has(p.id));
          return filtered.length === prev.length ? prev : filtered;
        });
      }
      const deletedStorySet = getDeletedStoryIds();
      if (deletedStorySet.size > 0) {
        setStories((prev) => {
          const filtered = prev.filter((s) => !deletedStorySet.has(s.id));
          return filtered.length === prev.length ? prev : filtered;
        });
      }
    };
    window.addEventListener(TRADITIO_CLOUD_SYNC_EVENT, handleSync);
    return () => window.removeEventListener(TRADITIO_CLOUD_SYNC_EVENT, handleSync);
  }, [supervisedCitizenId]);

  // Dedicated real-time DM subscription bound to resolvedMyCitizenId so messages always arrive & display
  useEffect(() => {
    const myId = resolvedMyCitizenId.trim();
    if (!myId) return;
    setContacts(supervisedCitizenId ? [] : loadContacts(myId));
    let active = true;
    let unsubDms: (() => void) | null = null;

    void ensureFirebaseAuth().then((user) => {
      if (!active || !user) return;
      unsubDms = subscribeToUserDms(myId, (threads) => {
        if (!active) return;
        const allCitizens = loadManagedUsers();
        const localReadMap = getLocalDmReadMap(myId);
        const nowTs = Date.now();
        setContacts((prevContacts) => {
          // Keep groups and any freshly opened empty chat; 1-on-1 DM threads come authoritatively from Firestore
          const byId = new Map<string, NutiumContact>();
          prevContacts.forEach((c) => {
            if (c.isGroup || c.messages.length === 0) {
              byId.set(c.id, c);
            }
          });
          threads.forEach((thread) => {
            const otherId = thread.participants.find((id) => id.trim() !== myId);
            if (!otherId) return;
            const otherCitizen = allCitizens.find((u) => u.id === otherId);
            const existing = prevContacts.find((c) => c.id === otherId);
            const mappedMsgs: ChatMessage[] = thread.messages.map((m) => {
              const isMe = String(m.senderCitizenId || '').trim() === myId;
              const otherReadByWatermark =
                !isMe && !isDmMessageUnreadFor(myId, thread, m, localReadMap);
              const myReadByOtherWatermark =
                isMe &&
                Boolean(
                  m.read ||
                    (thread.lastReadAt &&
                      typeof thread.lastReadAt[otherId] === 'number' &&
                      m.createdAt <= thread.lastReadAt[otherId]),
                );
              return {
                id: m.id,
                sender: isMe ? 'me' : 'other',
                senderId: isMe ? 'me' : m.senderCitizenId,
                senderName: m.senderName,
                text: m.text,
                createdAt: m.createdAt,
                delivered: true,
                read: isMe ? myReadByOtherWatermark : Boolean(m.read) || otherReadByWatermark,
                images: m.images,
              };
            });
            const localMsgs = existing?.messages ?? [];
            const remoteMsgIds = new Set(mappedMsgs.map((m) => m.id));
            // Only keep very recent (< 15s) optimistic outgoing messages not yet echoed by Firestore
            const pendingOutgoing = localMsgs.filter(
              (lm) =>
                lm.sender === 'me' &&
                !remoteMsgIds.has(lm.id) &&
                nowTs - lm.createdAt < 15_000,
            );
            const mergedMsgs = [...mappedMsgs, ...pendingOutgoing].sort(
              (a, b) => a.createdAt - b.createdAt,
            );

            byId.set(otherId, {
              id: otherId,
              name:
                (otherCitizen ? sanitizeNutiumUsername(resolveNutiumHandle(otherCitizen)) : '') ||
                existing?.name ||
                'Cidadão',
              photoUrl: otherCitizen?.nutiumPhotoUrl || existing?.photoUrl,
              blocked: existing?.blocked,
              messages: mergedMsgs,
            });
          });
          return Array.from(byId.values()).sort((a, b) => {
            const aLast = a.messages[a.messages.length - 1]?.createdAt ?? 0;
            const bLast = b.messages[b.messages.length - 1]?.createdAt ?? 0;
            return bLast - aLast;
          });
        });
      });
    });

    return () => {
      active = false;
      if (unsubDms) unsubDms();
    };
  }, [resolvedMyCitizenId]);

  const lastMarkedReadTsRef = useRef<Map<string, number>>(new Map());
  const retriedLocalPostIdsRef = useRef<Set<string>>(new Set());
  const followInFlightRef = useRef<Set<string>>(new Set());

  // Live mark incoming DM messages as read whenever viewing an open 1-on-1 chat (silent in ADM mode)
  useEffect(() => {
    if (adminMode || view !== 'chat' || !activeContactId) return;
    const current = contacts.find((c) => c.id === activeContactId);
    if (!current || current.isGroup) return;
    const myId = resolvedMyCitizenId.trim();
    if (!myId) return;

    const unreadIncoming = current.messages.filter((m) => m.sender === 'other' && !m.read);
    if (unreadIncoming.length === 0) return;

    const latestUnreadTs = unreadIncoming.reduce(
      (max, m) => (m.createdAt > max ? m.createdAt : max),
      0,
    );
    const prevMarkedTs = lastMarkedReadTsRef.current.get(activeContactId) ?? 0;
    if (latestUnreadTs <= prevMarkedTs) return;
    lastMarkedReadTsRef.current.set(activeContactId, latestUnreadTs);

    setContacts((prev) =>
      prev.map((c) =>
        c.id === activeContactId
          ? {
              ...c,
              messages: c.messages.map((m) =>
                m.sender === 'other' && !m.read ? { ...m, read: true } : m,
              ),
            }
          : c,
      ),
    );
    void markDmThreadReadInFirestore(myId, activeContactId);
  }, [adminMode, view, activeContactId, contacts, resolvedMyCitizenId]);

  // Connect to Firebase Auth + real-time Cloud Firestore (`posts`, `nutium_stories`, `nutium_dm__*`)
  useEffect(() => {
    let active = true;
    let unsubPosts: (() => void) | null = null;
    let unsubStories: (() => void) | null = null;

    const activeSession = loadSession();
    const myCitizenId = resolvedMyCitizenId.trim();
    const supervisedUserObj = supervisedCitizenId
      ? loadManagedUsers().find((u) => u.id === supervisedCitizenId)
      : undefined;
    const myCleanHandle = sanitizeNutiumUsername(
      supervisedUserObj ? resolveNutiumHandle(supervisedUserObj) : profile.displayName,
    ).toLowerCase();
    const legacyTruncatedHandle =
      (supervisedUserObj?.fullName || activeSession?.fullName || '')
        .replace(/\s+/g, '')
        .slice(0, 10)
        .toLowerCase();

    ensureFirebaseAuth().then((user) => {
      if (!active || !user) return;
      if (!adminMode) {
        syncUserProfileToFirestore({
          fullName: userName || profile.displayName || 'Usuário',
          nutiumUsername: profile.displayName,
          bio: profile.bio,
        });
      }
      unsubPosts = subscribeToPosts((remotePosts) => {
        if (!active) return;
        setPosts((localPosts) => {
          const favMap = new Map(localPosts.map((p) => [p.id, p.favorited]));
          const remoteIds = new Set(remotePosts.map((rp) => rp.id));

          const syncedRemote: NutiumPost[] = remotePosts.map((rp) => {
            const rpHandle = sanitizeNutiumUsername(rp.authorName).toLowerCase();
            const isOwnRemote =
              (Boolean(myCitizenId) &&
                (rp.authorCitizenId === myCitizenId || rp.authorId === myCitizenId)) ||
              (!supervisedCitizenId && rp.authorId === user.uid) ||
              (Boolean(myCleanHandle) && rpHandle === myCleanHandle) ||
              (Boolean(legacyTruncatedHandle) && rpHandle === legacyTruncatedHandle);

            return {
              ...rp,
              authorCitizenId: rp.authorCitizenId || rp.authorId,
              authorId: isOwnRemote ? 'me' : rp.authorCitizenId || rp.authorId,
              favorited: favMap.get(rp.id) ?? false,
              syncStatus: 'synced',
            };
          });

          // Preserve ONLY the current user's own offline-pending local posts (`syncStatus === 'local'`),
          // NEVER keep other users' posts or legacy posts without `syncStatus` once deleted in Firestore.
          const deletedSet = getDeletedPostIds();
          const unsyncedLocals = localPosts.filter(
            (lp) =>
              lp.authorId === 'me' &&
              lp.syncStatus === 'local' &&
              !remoteIds.has(lp.id) &&
              !deletedSet.has(lp.id),
          );

          return [...unsyncedLocals, ...syncedRemote.filter((sp) => !deletedSet.has(sp.id))].sort(
            (a, b) => b.createdAt - a.createdAt,
          );
        });
      });

      unsubStories = subscribeToStories((remoteStories) => {
        if (!active) return;
        const deletedStorySet = getDeletedStoryIds();
        const mappedRemote: NutiumStory[] = remoteStories
          .filter((rs) => rs && rs.id && !deletedStorySet.has(rs.id))
          .map((rs) => {
            const rsHandle = sanitizeNutiumUsername(rs.authorName).toLowerCase();
            const isOwn =
              (Boolean(myCitizenId) &&
                (rs.authorCitizenId === myCitizenId || rs.authorId === myCitizenId)) ||
              rs.authorId === user.uid ||
              (Boolean(myCleanHandle) && rsHandle === myCleanHandle);
            return {
              id: rs.id,
              authorName: rs.authorName,
              isOwn,
              layout: (rs.photos.length >= 4 ? 4 : rs.photos.length >= 2 ? 2 : 1) as StoryLayout,
              photos: rs.photos,
              captions: (rs.captions ?? []).map((c, idx) => ({
                id: c.id || `cap-${idx}`,
                text: c.text || '',
                x: typeof c.x === 'number' ? c.x : 50,
                y: typeof c.y === 'number' ? c.y : 50,
                scale: 1,
                rotation: 0,
              })),
              createdAt: rs.createdAt,
            };
          });
        // Cloud Firestore is authoritative for stories — never retain deleted stories from local cache
        setStories(mappedRemote.sort((a, b) => a.createdAt - b.createdAt));
      });

      // DM sync is handled in the dedicated `useEffect([resolvedMyCitizenId])` above.

      // Retry syncing any locally-saved posts that failed previously (at most once per post per mount)
      const deletedSetForRetry = getDeletedPostIds();
      const pendingLocalPosts = loadPosts().filter(
        (p) =>
          p.authorId === 'me' &&
          p.syncStatus === 'local' &&
          !deletedSetForRetry.has(p.id) &&
          !retriedLocalPostIdsRef.current.has(p.id),
      );
      pendingLocalPosts.forEach((p) => {
        retriedLocalPostIdsRef.current.add(p.id);
        void createPostInFirestore({
          id: p.id,
          authorCitizenId: myCitizenId || undefined,
          authorName: p.authorName,
          authorPhotoUrl: p.authorPhotoUrl,
          caption: p.caption,
          images: p.images,
          likesCount: p.likesCount,
          comments: (p.comments ?? []).map((c) => ({
            id: c.id,
            authorId: c.authorId === 'me' ? myCitizenId || user.uid : c.authorId,
            authorName: c.authorName,
            text: c.text,
            createdAt: c.createdAt,
          })),
          createdAt: p.createdAt,
        }).then((ok) => {
          if (!active || !ok) return;
          setPosts((prev) =>
            prev.map((item) =>
              item.id === p.id ? { ...item, syncStatus: 'synced' } : item,
            ),
          );
        });
      });
    });

    return () => {
      active = false;
      if (unsubPosts) unsubPosts();
      if (unsubStories) unsubStories();
    };
  }, [resolvedMyCitizenId]);

  // Auto-save reported posts list
  useEffect(() => {
    saveReportedPostIds(reportedPostIds);
  }, [reportedPostIds]);

  // Auto-expand Create Publicado caption textarea so all text stays visible without scrolling
  useEffect(() => {
    if (view !== 'create-post') return;
    const el = postCaptionRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(82, el.scrollHeight)}px`;
  }, [postDraftCaption, view]);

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
      if (brandSingleTapTimerRef.current) window.clearTimeout(brandSingleTapTimerRef.current);
      if (msgHoldTimerRef.current) window.clearTimeout(msgHoldTimerRef.current);
      if (pollTitleHoldTimerRef.current) window.clearTimeout(pollTitleHoldTimerRef.current);
    };
  }, []);

  // Close the brand close-app card when clicking/tapping anywhere outside it
  useEffect(() => {
    if (!isCloseCardOpen) return;

    function handleOutsidePointerDown(event: PointerEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.closest('.nutium-brand-container')) return;
      setIsCloseCardOpen(false);
    }

    document.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown);
    };
  }, [isCloseCardOpen]);

  // Close the post options menu (... -> Editar/Apagar/Denunciar) when clicking outside
  useEffect(() => {
    if (!activePostMenuId) return;

    function handleOutsidePointerDown(event: PointerEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.closest('.nutium-post-menu-wrap')) return;
      setActivePostMenuId(null);
    }

    document.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown);
    };
  }, [activePostMenuId]);

  const carouselSwipeRef = useRef<{
    startX: number;
    startY: number;
    pointerId: number;
  } | null>(null);

  function getCarouselSwipeHandlers(
    currentIdx: number,
    total: number,
    onChangeIndex: (nextIdx: number) => void,
  ) {
    if (total <= 1) return {};
    return {
      onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => {
        if ((e.target as HTMLElement | null)?.closest('button')) return;
        carouselSwipeRef.current = {
          startX: e.clientX,
          startY: e.clientY,
          pointerId: e.pointerId,
        };
        if (e.pointerType === 'mouse') {
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }
      },
      onPointerUp: (e: ReactPointerEvent<HTMLDivElement>) => {
        const swipe = carouselSwipeRef.current;
        if (!swipe || swipe.pointerId !== e.pointerId) return;
        carouselSwipeRef.current = null;
        const dx = e.clientX - swipe.startX;
        const dy = e.clientY - swipe.startY;
        if (Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy)) {
          if (dx < 0 && currentIdx < total - 1) {
            onChangeIndex(currentIdx + 1);
          } else if (dx > 0 && currentIdx > 0) {
            onChangeIndex(currentIdx - 1);
          }
        }
      },
      onPointerCancel: () => {
        carouselSwipeRef.current = null;
      },
    };
  }

  // =========================================
  // Brand Header (Click = Home, Double-click/tap = Close App card)
  // =========================================
  function handleBrandClick(disableHomeNav = false) {
    const now = Date.now();
    if (now - brandLastTapRef.current <= DOUBLE_TAP_CLOSE_MS) {
      if (brandSingleTapTimerRef.current) {
        window.clearTimeout(brandSingleTapTimerRef.current);
        brandSingleTapTimerRef.current = null;
      }
      brandLastTapRef.current = 0;
      setIsCloseCardOpen(true);
      return;
    }

    brandLastTapRef.current = now;
    if (brandSingleTapTimerRef.current) {
      window.clearTimeout(brandSingleTapTimerRef.current);
    }
    brandSingleTapTimerRef.current = window.setTimeout(() => {
      brandSingleTapTimerRef.current = null;
      brandLastTapRef.current = 0;
      setIsCloseCardOpen(false);
      if (!disableHomeNav) {
        setIsSearchExpanded(false);
        setView('home');
      }
    }, DOUBLE_TAP_CLOSE_MS);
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

    void compressImageFile(file, 320, 0.72, 45_000).then((dataUrl) => {
      if (!dataUrl) return;
      setProfile((prev) => ({ ...prev, photoUrl: dataUrl }));
      const session = loadSession();
      if (session) {
        const myId = session.userId || `user-${session.createdAt}`;
        updateManagedUser(myId, { nutiumPhotoUrl: dataUrl });
      }
    });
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

  function stopLiveCamera() {
    if (liveCameraStreamRef.current) {
      liveCameraStreamRef.current.getTracks().forEach((track) => track.stop());
      liveCameraStreamRef.current = null;
    }
    if (liveCameraVideoRef.current) {
      liveCameraVideoRef.current.srcObject = null;
    }
  }

  useEffect(() => {
    if (!liveCameraTarget) {
      stopLiveCamera();
      return;
    }

    let cancelled = false;
    setLiveCameraError(null);

    async function startCamera() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setLiveCameraError('Câmera não suportada ou indisponível neste dispositivo/navegador.');
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: cameraFacingMode } },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        liveCameraStreamRef.current = stream;
        if (liveCameraVideoRef.current) {
          liveCameraVideoRef.current.srcObject = stream;
          await liveCameraVideoRef.current.play();
        }
      } catch {
        if (!cancelled) {
          setLiveCameraError(
            'Não foi possível acessar a câmera. Verifique as permissões da câmera no navegador.',
          );
        }
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      stopLiveCamera();
    };
  }, [liveCameraTarget, cameraFacingMode]);

  function handleCaptureLiveCameraPhoto() {
    const video = liveCameraVideoRef.current;
    if (!video || !video.videoWidth || !liveCameraTarget) return;

    const maxDim = 1080;
    let width = video.videoWidth;
    let height = video.videoHeight;
    if (width > maxDim || height > maxDim) {
      if (width >= height) {
        height = Math.round((height * maxDim) / width);
        width = maxDim;
      } else {
        width = Math.round((width * maxDim) / height);
        height = maxDim;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);

    if (liveCameraTarget === 'post') {
      setPostDraftImages((prev) => {
        const next = [...prev, dataUrl].slice(0, 3);
        setPostCarouselIdx(Math.max(0, next.length - 1));
        return next;
      });
    } else if (liveCameraTarget === 'story') {
      setDraftPhotos((prev) => [...prev, dataUrl].slice(0, storyLayout));
      setActiveCreatorMenu('none');
    } else if (liveCameraTarget === 'chat') {
      setChatPendingPhotos((prev) => [...prev, dataUrl]);
      setIsChatPlusOpen(false);
    }

    stopLiveCamera();
    setLiveCameraTarget(null);
  }

  function renderLiveCameraModal() {
    if (!liveCameraTarget) return null;
    return (
      <div
        className="nutium-camera-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="Câmera ao vivo"
        onClick={() => setLiveCameraTarget(null)}
      >
        <div className="nutium-camera-modal" onClick={(e) => e.stopPropagation()}>
          <div className="nutium-camera-head">
            <span className="nutium-camera-title">CÂMERA</span>
            <button
              type="button"
              className="nutium-camera-close-btn"
              onClick={() => setLiveCameraTarget(null)}
              aria-label="Fechar câmera"
            >
              ×
            </button>
          </div>

          <div className="nutium-camera-stage">
            <video
              ref={liveCameraVideoRef}
              className="nutium-camera-video"
              playsInline
              muted
              autoPlay
            />
            {liveCameraError && (
              <div className="nutium-camera-error-box" role="alert">
                {liveCameraError}
              </div>
            )}
          </div>

          <div className="nutium-camera-controls">
            <button
              type="button"
              className="nutium-camera-flip-btn"
              onClick={() =>
                setCameraFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
              }
              aria-label="Inverter câmera"
            >
              Virar
            </button>

            <button
              type="button"
              className="nutium-camera-shutter-btn"
              onClick={handleCaptureLiveCameraPhoto}
              disabled={Boolean(liveCameraError)}
              aria-label="Tirar foto"
            >
              <span className="nutium-camera-shutter-inner" />
            </button>

            <span className="nutium-camera-spacer" aria-hidden="true" />
          </div>
        </div>
      </div>
    );
  }

  function handlePublishStory() {
    if (adminMode || isPostingSuspended) return;
    const cleanCaptions = draftCaptions.filter((c) => c.text.trim().length > 0);
    if (draftPhotos.length === 0 && cleanCaptions.length === 0) return;

    const activeSession = loadSession();
    const myCitizenId = activeSession ? activeSession.userId || `user-${activeSession.createdAt}` : '';

    const newStory: NutiumStory = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      authorName: sanitizeNutiumUsername(profile.displayName) || 'Usuário',
      isOwn: true,
      layout: storyLayout,
      photos: draftPhotos,
      captions: cleanCaptions,
      createdAt: Date.now(),
    };

    setStories((prev) => [...prev, newStory]);
    void createStoryInFirestore({
      id: newStory.id,
      authorId: myCitizenId || 'me',
      authorCitizenId: myCitizenId || undefined,
      authorName: newStory.authorName,
      photos: newStory.photos,
      captions: newStory.captions.map((c) => ({ id: c.id, text: c.text, x: c.x, y: c.y })),
      createdAt: newStory.createdAt,
    });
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
    saveStories(remaining);
    void deleteStoryInFirestore(targetStory.id);
    void purgeStoryPhotosFromMemorial(targetStory.id, targetStory.photos);
    window.dispatchEvent(new Event('traditio-nutium-updated'));
    window.dispatchEvent(new Event('traditio-memorial-updated'));
    setShowDeletePrompt(false);
    setStoryElapsedMs(0);

    const remainingOwn = remaining.filter((s) => s.isOwn);
    if (remainingOwn.length === 0) {
      setView('home');
    } else {
      setActiveStoryIndex((prev) => Math.max(0, Math.min(prev, remainingOwn.length - 1)));
    }
  }

  function handleOpenCreatePost() {
    setPostDraftImages([]);
    setPostDraftCaption('');
    setPostCarouselIdx(0);
    setIsCloseCardOpen(false);
    setView('create-post');
  }

  function handlePostImagesSelected(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;

    const remainingSlots = Math.max(0, 3 - postDraftImages.length);
    if (remainingSlots === 0) return;
    const maxPerImageChars = 175_000;
    const chosen = files.slice(0, remainingSlots);
    void Promise.all(
      chosen.map((file) => compressImageFile(file, 900, 0.72, maxPerImageChars)),
    ).then((results) => {
      const valid = results.filter((d): d is string => Boolean(d));
      if (valid.length === 0) return;
      const newTotal = Math.min(3, postDraftImages.length + valid.length);
      setPostDraftImages((prev) => [...prev, ...valid].slice(0, 3));
      setPostCarouselIdx(newTotal - 1);
    });
  }

  function handlePublishPost() {
    if (adminMode || isPostingSuspended) return;
    if (postDraftImages.length === 0) return;

    const myCitizenId = resolvedMyCitizenId.trim();

    const newPost: NutiumPost = {
      id: `post-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      authorId: 'me',
      authorCitizenId: myCitizenId || undefined,
      authorName: sanitizeNutiumUsername(profile.displayName) || 'Usuário',
      authorPhotoUrl: profile.photoUrl || undefined,
      caption: postDraftCaption.trim().slice(0, POST_CAPTION_MAX_CHARS),
      images: postDraftImages,
      likesCount: 0,
      favorited: false,
      comments: [],
      createdAt: Date.now(),
      syncStatus: 'pending',
    };

    setPosts((prev) => [newPost, ...prev]);
    void createPostInFirestore({
      id: newPost.id,
      authorCitizenId: myCitizenId || undefined,
      authorName: newPost.authorName,
      authorPhotoUrl: newPost.authorPhotoUrl,
      caption: newPost.caption,
      images: newPost.images,
      likesCount: 0,
      comments: [],
      createdAt: newPost.createdAt,
    }).then((ok) => {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === newPost.id ? { ...p, syncStatus: ok ? 'synced' : 'local' } : p,
        ),
      );
    });
    setPostDraftImages([]);
    setPostDraftCaption('');
    setPostCarouselIdx(0);
    setView('home');
  }

  function handleOpenMentionProfile(username: string) {
    const normalized = username.toLowerCase();
    const myHandle = sanitizeNutiumUsername(profile.displayName).toLowerCase();
    if (normalized === myHandle) {
      setView('profile');
      return;
    }
    const found = directoryUsers.find(
      (u) => sanitizeNutiumUsername(u.name).toLowerCase() === normalized || u.name.toLowerCase() === normalized,
    );
    if (found) {
      setSelectedUserId(found.id);
      setView('other-profile');
    }
  }

  function renderCaptionWithMentions(text: string) {
    const parts = text.split(/(@[^\s]+)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('@') && part.length > 1) {
        const handle = part.slice(1);
        return (
          <button
            key={idx}
            type="button"
            className="nutium-mention-link"
            onClick={(e) => {
              e.stopPropagation();
              handleOpenMentionProfile(handle);
            }}
          >
            {part}
          </button>
        );
      }
      return <span key={idx}>{part}</span>;
    });
  }

  function handleDeletePost(postId: string) {
    const target = posts.find((p) => p.id === postId);
    const nextPosts = posts.filter((p) => p.id !== postId);
    setPosts(nextPosts);
    savePosts(nextPosts);
    void deletePostInFirestore(postId);
    void purgePostPhotosFromMemorial(postId, target?.images);
    window.dispatchEvent(new Event('traditio-nutium-updated'));
    setActivePostMenuId(null);
    if (activePostId === postId) {
      setActivePostId(null);
      setView('profile');
    }
  }

  function handleRemoveEditingPostImage(index: number) {
    setEditingPostImages((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((_, i) => i !== index);
    });
  }

  function handleCancelEditPost() {
    setEditingPostId(null);
    setEditingPostCaption('');
    setEditingPostImages([]);
  }

  function handleSaveEditedPostCaption() {
    if (!editingPostId) return;
    const cleanCaption = editingPostCaption.slice(0, POST_CAPTION_MAX_CHARS).trim();
    const nextImages = editingPostImages.length > 0 ? editingPostImages : undefined;
    const prevPost = posts.find((p) => p.id === editingPostId);
    const removedImages =
      prevPost && nextImages
        ? prevPost.images.filter((img) => !nextImages.includes(img))
        : [];
    const targetId = editingPostId;

    const nextPosts = posts.map((p) =>
      p.id === targetId
        ? { ...p, caption: cleanCaption, ...(nextImages ? { images: nextImages } : {}) }
        : p,
    );
    setPosts(nextPosts);
    savePosts(nextPosts);
    window.dispatchEvent(new Event('traditio-nutium-updated'));
    setPostSlideMap((prev) => ({ ...prev, [targetId]: 0 }));
    void updatePostInFirestore(targetId, {
      caption: cleanCaption,
      ...(nextImages ? { images: nextImages } : {}),
    });
    if (removedImages.length > 0) {
      void purgePostPhotosFromMemorial(targetId, removedImages);
    }
    setEditingPostId(null);
    setEditingPostCaption('');
    setEditingPostImages([]);
  }

  function getPostAuthorPhotoUrl(post: NutiumPost): string | undefined {
    if (post.authorId === 'me') {
      return profile.photoUrl || post.authorPhotoUrl || undefined;
    }
    const dirUser = directoryUsers.find((u) => u.id === post.authorId);
    return dirUser?.photoUrl || post.authorPhotoUrl || undefined;
  }

  function renderPostEditImagesStrip() {
    if (editingPostImages.length === 0) return null;
    const canRemove = editingPostImages.length > 1;
    return (
      <div className="nutium-post-edit-images">
        <div className="nutium-post-edit-images-list">
          {editingPostImages.map((src, i) => (
            <div key={`${src.slice(-16)}-${i}`} className="nutium-post-edit-thumb">
              <img src={src} alt={`Foto ${i + 1}`} />
              {canRemove && (
                <button
                  type="button"
                  className="nutium-post-edit-thumb-remove"
                  onClick={() => handleRemoveEditingPostImage(i)}
                  aria-label={`Remover foto ${i + 1}`}
                >
                  ×
                </button>
              )}
            </div>
          ))}
        </div>
        <span className="nutium-post-edit-images-hint">
          {canRemove
            ? 'Toque no × para apagar uma foto (mínimo de 1 foto).'
            : 'Mínimo de 1 foto no publicado.'}
        </span>
      </div>
    );
  }

  function handleReportPost(postId: string) {
    setReportedPostIds((prev) => (prev.includes(postId) ? prev : [...prev, postId]));
    setActivePostMenuId(null);
  }

  function handleUnreportPost(postId: string) {
    setReportedPostIds((prev) => prev.filter((id) => id !== postId));
    setActivePostMenuId(null);
  }

  function handleAddComment(postId: string) {
    const trimmed = commentDraft.trim();
    if (!trimmed) return;
    const post = posts.find((p) => p.id === postId);
    // Cannot comment on own publicado!
    if (!post || post.authorId === 'me') return;

    const newComment: PostComment = {
      id: `cmt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      authorId: 'me',
      authorName: sanitizeNutiumUsername(profile.displayName) || 'Usuario',
      text: trimmed,
      createdAt: Date.now(),
    };
    const nextComments = [...(post.comments ?? []), newComment];
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, comments: nextComments } : p)),
    );
    void updatePostInFirestore(postId, { comments: nextComments });
    setCommentDraft('');
  }

  function handleDeleteComment(postId: string, commentId: string) {
    const post = posts.find((p) => p.id === postId);
    const nextComments = (post?.comments ?? []).filter((c) => c.id !== commentId);
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, comments: nextComments } : p)),
    );
    void updatePostInFirestore(postId, { comments: nextComments });
  }

  function handleToggleFavorite(postId: string) {
    const target = posts.find((p) => p.id === postId);
    if (!target) return;

    const nextFav = !target.favorited;
    const delta: 1 | -1 = nextFav ? 1 : -1;
    const nextLikes = Math.max(0, target.likesCount + delta);

    setPosts((prev) =>
      prev.map((post) =>
        post.id === postId
          ? {
              ...post,
              favorited: nextFav,
              likesCount: nextLikes,
            }
          : post,
      ),
    );
    schedulePostLikeInFirestore(postId, delta);
  }

  function handleToggleFavoritesView() {
    setIsCloseCardOpen(false);
    setIsSearchExpanded(false);
    setSearchQuery('');
    setView((prev) => (prev === 'favorites' ? 'home' : 'favorites'));
  }

  function handleOpenConnections(ownerId: 'me' | string, tab: ConnectionsTab) {
    setConnectionsOwnerId(ownerId);
    setConnectionsTab(tab);
    setConnectionsReturnView(ownerId === 'me' ? 'profile' : 'other-profile');
    setActiveConnMenuUserId(null);
    setView('connections');
  }

  function handleRemoveFollower(userId: string) {
    setOwnFollowerIds((prev) => prev.filter((id) => id !== userId));
    setActiveConnMenuUserId(null);
  }

  function handleToggleFollowUser(userId: string) {
    if (followInFlightRef.current.has(userId)) return;
    const target = directoryUsers.find((u) => u.id === userId);
    if (!target) return;
    followInFlightRef.current.add(userId);

    const nextFollow = !target.isFollowing;
    const nextDirectory = directoryUsers.map((u) =>
      u.id === userId
        ? {
            ...u,
            isFollowing: nextFollow,
            followersCount: Math.max(0, u.followersCount + (nextFollow ? 1 : -1)),
          }
        : u,
    );

    setDirectoryUsers(nextDirectory);
    setProfile((p) => ({
      ...p,
      followingCount: Math.max(0, p.followingCount + (nextFollow ? 1 : -1)),
    }));

    const session = loadSession();
    if (session) {
      const myId = session.userId || `user-${session.createdAt}`;
      const followingIds = nextDirectory.filter((u) => u.isFollowing).map((u) => u.id);
      followGraphRef.current = { ...followGraphRef.current, [myId]: followingIds };
      updateManagedUser(myId, { nutiumFollowingIds: followingIds });
      void saveUserFollowingToFirestore(myId, followingIds).finally(() => {
        followInFlightRef.current.delete(userId);
      });
    } else {
      followInFlightRef.current.delete(userId);
    }
  }

  function handleOpenChatWithUser(user: DirectoryUser) {
    setContacts((prev) => {
      const existing = prev.find((c) => c.id === user.id);
      if (existing) {
        return prev.map((c) =>
          c.id === user.id ? { ...c, name: user.name, photoUrl: user.photoUrl } : c,
        );
      }
      return [
        {
          id: user.id,
          name: user.name,
          photoUrl: user.photoUrl,
          messages: [],
        },
        ...prev,
      ];
    });
    handleOpenChat(user.id);
  }

  function handleOpenChat(contactId: string) {
    setActiveContactId(contactId);
    setChatDraft('');
    setEditingMsgId(null);
    setIsContactOptionsOpen(false);
    setIsDeleteContactConfirmOpen(false);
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
    if (!adminMode) {
      const session = loadSession();
      const myId = session ? session.userId || `user-${session.createdAt}` : '';
      if (myId) {
        void markDmThreadReadInFirestore(myId, contactId);
      }
    }
    setView('chat');
  }

  function handleToggleBlockContact(contactId: string) {
    setContacts((prev) =>
      prev.map((c) => (c.id === contactId ? { ...c, blocked: !c.blocked } : c)),
    );
    setIsChatPlusOpen(false);
    setIsPollComposerOpen(false);
    setIsDeleteContactConfirmOpen(false);
    setIsContactOptionsOpen(false);
  }

  function handleDeleteContact(contactId: string) {
    setContacts((prev) => prev.filter((c) => c.id !== contactId));
    setIsDeleteContactConfirmOpen(false);
    setIsContactOptionsOpen(false);
    setActiveContactId(null);
    setView('contacts');
  }

  function handleGovToggleDeletePost(postId: string, shouldDelete: boolean) {
    if (shouldDelete) {
      const target = posts.find((p) => p.id === postId);
      const nextPosts = posts.filter((p) => p.id !== postId);
      setPosts(nextPosts);
      savePosts(nextPosts);
      void deletePostInFirestore(postId);
      void purgePostPhotosFromMemorial(postId, target?.images);
      window.dispatchEvent(new Event('traditio-nutium-updated'));
      if (activePostId === postId) {
        setActivePostId(null);
        setView('home');
      }
      logActivity(
        'ADM Nacional',
        'nutium',
        `Deletou permanentemente o publicado (${postId}) no Nutium de ${userName || profile.displayName}.`,
      );
      return;
    }
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, deletedByGov: false } : p)),
    );
    logActivity(
      'ADM Nacional',
      'nutium',
      `Restaurou publicado (${postId}) no Nutium de ${userName || profile.displayName}.`,
    );
  }

  function handleGovToggleDeleteStory(storyId: string, shouldDelete: boolean) {
    if (shouldDelete) {
      const target = stories.find((s) => s.id === storyId);
      const nextStories = stories.filter((s) => s.id !== storyId);
      setStories(nextStories);
      saveStories(nextStories);
      void deleteStoryInFirestore(storyId);
      void purgeStoryPhotosFromMemorial(storyId, target?.photos);
      window.dispatchEvent(new Event('traditio-nutium-updated'));
      window.dispatchEvent(new Event('traditio-memorial-updated'));
      if (view === 'view-story') {
        setView('home');
      }
      logActivity(
        'ADM Nacional',
        'nutium',
        `Deletou permanentemente o destaque (${storyId}) no Nutium de ${userName || profile.displayName}.`,
      );
      return;
    }
    setStories((prev) =>
      prev.map((s) => (s.id === storyId ? { ...s, deletedByGov: false } : s)),
    );
    logActivity(
      'ADM Nacional',
      'nutium',
      `Restaurou destaque (${storyId}) no Nutium de ${userName || profile.displayName}.`,
    );
  }

  function renderAdmModerationBar() {
    if (!adminMode) return null;
    return (
      <div className="nutium-adm-bar" role="region" aria-label="Moderação ADM Nacional no Nutium">
        <div className="nutium-adm-bar-top">
          <span className="nutium-adm-bar-title">
            MODO ADM — {userName || profile.displayName}
          </span>
          <button type="button" className="nutium-adm-back-btn" onClick={onClose}>
            Voltar ao ADM
          </button>
        </div>
        <div className="nutium-adm-bar-toggles">
          <button
            type="button"
            className={`nutium-adm-chip ${isAccountSuspended ? 'nutium-adm-chip--active' : ''}`}
            onClick={() => onUpdateModeration?.({ nutiumSuspended: !isAccountSuspended })}
          >
            {isAccountSuspended ? (
              <>
                Reativar
                <br />
                conta
              </>
            ) : (
              <>
                Suspender
                <br />
                conta
              </>
            )}
          </button>
          <button
            type="button"
            className={`nutium-adm-chip ${isChatSuspended ? 'nutium-adm-chip--active' : ''}`}
            onClick={() => onUpdateModeration?.({ nutiumChatSuspended: !isChatSuspended })}
          >
            {isChatSuspended ? (
              <>
                Liberar
                <br />
                chat
              </>
            ) : (
              <>
                Suspender
                <br />
                chat
              </>
            )}
          </button>
          <button
            type="button"
            className={`nutium-adm-chip ${isPostingSuspended ? 'nutium-adm-chip--active' : ''}`}
            onClick={() => onUpdateModeration?.({ nutiumPostingSuspended: !isPostingSuspended })}
          >
            {isPostingSuspended ? (
              <>
                Liberar
                <br />
                posts/destaques
              </>
            ) : (
              <>
                Suspender
                <br />
                posts/destaques
              </>
            )}
          </button>
        </div>
      </div>
    );
  }

  function handleSendChatMessage() {
    if (adminMode || isChatSuspended) return;
    const trimmed = chatDraft.trim();
    if ((!trimmed && chatPendingPhotos.length === 0) || !activeContactId) return;
    const targetContact = contacts.find((c) => c.id === activeContactId);
    if (!targetContact || targetContact.blocked) return;

    const now = Date.now();
    const mySenderName = sanitizeNutiumUsername(profile.displayName) || 'Você';
    const newMessages: ChatMessage[] = [];

    // Each image is sent as its OWN separate message
    chatPendingPhotos.forEach((src, idx) => {
      newMessages.push({
        id: `${now}-img-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        sender: 'me',
        senderId: 'me',
        senderName: mySenderName,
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
        senderId: 'me',
        senderName: mySenderName,
        text: trimmed,
        createdAt: now + chatPendingPhotos.length,
        delivered: true,
        read: false,
      });
    }

    chatWasAtBottomRef.current = true;
    setContacts((prev) =>
      prev.map((c) =>
        c.id === activeContactId ? { ...c, messages: [...c.messages, ...newMessages] } : c,
      ),
    );

    const myCitizenId = resolvedMyCitizenId.trim();
    if (myCitizenId && !targetContact.isGroup) {
      const allCitizens = loadManagedUsers();
      const matchedCitizen =
        allCitizens.find((u) => u.id === activeContactId) ??
        allCitizens.find(
          (u) =>
            sanitizeNutiumUsername(resolveNutiumHandle(u)).toLowerCase() ===
            sanitizeNutiumUsername(targetContact.name).toLowerCase(),
        );
      const resolvedRecipientId = (matchedCitizen?.id || activeContactId).trim();
      const fallbackHistory = targetContact.messages
        .filter((m) => !m.deleted)
        .map((m) => ({
          id: m.id,
          senderCitizenId: m.sender === 'me' ? myCitizenId : resolvedRecipientId,
          senderName: m.senderName || (m.sender === 'me' ? mySenderName : targetContact.name),
          text: m.text,
          createdAt: m.createdAt,
          ...(m.images && m.images.length > 0 ? { images: m.images } : {}),
          read: Boolean(m.read),
        }));
      void sendDmMessagesToFirestore(
        myCitizenId,
        resolvedRecipientId,
        newMessages.map((m) => ({
          id: m.id,
          senderCitizenId: myCitizenId,
          senderName: mySenderName,
          text: m.text,
          createdAt: m.createdAt,
          ...(m.images && m.images.length > 0 ? { images: m.images } : {}),
          read: false,
        })),
        fallbackHistory,
      );
    }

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
        const rawUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!rawUrl) return;
        const img = new Image();
        img.onload = () => {
          const maxSide = 720;
          const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            setChatPendingPhotos((prev) => [...prev, rawUrl]);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          let q = 0.72;
          let out = canvas.toDataURL('image/jpeg', q);
          while (out.length > 120_000 && q > 0.35) {
            q -= 0.1;
            out = canvas.toDataURL('image/jpeg', q);
          }
          setChatPendingPhotos((prev) => [...prev, out]);
        };
        img.onerror = () => {
          if (rawUrl.length <= 140_000) {
            setChatPendingPhotos((prev) => [...prev, rawUrl]);
          }
        };
        img.src = rawUrl;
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
    const targetContact = contacts.find((c) => c.id === activeContactId);
    if (!targetContact || targetContact.blocked) return;

    const newMsg: ChatMessage = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sender: 'me',
      senderId: 'me',
      senderName: sanitizeNutiumUsername(profile.displayName) || 'Você',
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

  function isUserGroupAdmin(group: NutiumContact | undefined, userId: string): boolean {
    if (!group?.isGroup) return false;
    return group.creatorId === userId || Boolean(group.adminIds?.includes(userId));
  }

  function handleOpenCreateGroup() {
    setGroupNameDraft('');
    setGroupSelectedIds([]);
    setIsCloseCardOpen(false);
    setView('create-group');
  }

  function handleToggleGroupMemberSelection(userId: string) {
    setGroupSelectedIds((prev) => {
      if (prev.includes(userId)) {
        return prev.filter((id) => id !== userId);
      }
      if (prev.length >= GROUP_MAX_MEMBERS) {
        return prev;
      }
      return [...prev, userId];
    });
  }

  function handleCreateGroup() {
    const cleanName = groupNameDraft.trim().slice(0, 40);
    if (
      !cleanName ||
      groupSelectedIds.length < GROUP_MIN_MEMBERS ||
      groupSelectedIds.length > GROUP_MAX_MEMBERS
    ) {
      return;
    }

    const groupId = `group-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newGroup: NutiumContact = {
      id: groupId,
      name: cleanName,
      isGroup: true,
      creatorId: 'me',
      adminIds: ['me'],
      memberIds: [...groupSelectedIds],
      messages: [],
    };

    setContacts((prev) => [newGroup, ...prev]);
    setActiveContactId(groupId);
    setGroupNameDraft('');
    setGroupSelectedIds([]);
    setView('chat');
  }

  function handleToggleGroupAdmin(groupId: string, memberId: string) {
    setContacts((prev) =>
      prev.map((c) => {
        if (c.id !== groupId || !c.isGroup || c.creatorId !== 'me') return c;
        if (memberId === c.creatorId) return c;
        const currentAdmins = c.adminIds ?? [];
        const nextAdmins = currentAdmins.includes(memberId)
          ? currentAdmins.filter((id) => id !== memberId)
          : [...currentAdmins, memberId];
        return { ...c, adminIds: nextAdmins };
      }),
    );
  }

  function handleRemoveGroupMember(groupId: string, memberId: string) {
    setContacts((prev) =>
      prev.map((c) => {
        if (c.id !== groupId || !c.isGroup || !isUserGroupAdmin(c, 'me')) return c;
        if (memberId === c.creatorId) return c;
        const nextMembers = (c.memberIds ?? []).filter((id) => id !== memberId);
        const nextAdmins = (c.adminIds ?? []).filter((id) => id !== memberId);
        return { ...c, memberIds: nextMembers, adminIds: nextAdmins };
      }),
    );
  }

  function handleAddGroupMember(groupId: string, memberId: string) {
    setContacts((prev) =>
      prev.map((c) => {
        if (c.id !== groupId || !c.isGroup || !isUserGroupAdmin(c, 'me')) return c;
        const currentMembers = c.memberIds ?? [];
        if (currentMembers.includes(memberId) || currentMembers.length >= GROUP_MAX_MEMBERS) {
          return c;
        }
        return { ...c, memberIds: [...currentMembers, memberId] };
      }),
    );
  }

  function handleDeleteGroup(groupId: string) {
    setContacts((prev) =>
      prev.filter((c) => !(c.id === groupId && c.isGroup && isUserGroupAdmin(c, 'me'))),
    );
    setIsDeleteGroupConfirmOpen(false);
    setIsLeaveGroupConfirmOpen(false);
    setRemoveTargetMemberId(null);
    setActiveContactId(null);
    setView('contacts');
  }

  function handleLeaveGroup(groupId: string) {
    setContacts((prev) =>
      prev.filter((c) => !(c.id === groupId && c.isGroup && c.creatorId !== 'me')),
    );
    setIsLeaveGroupConfirmOpen(false);
    setIsDeleteGroupConfirmOpen(false);
    setRemoveTargetMemberId(null);
    setActiveContactId(null);
    setView('contacts');
  }

  function handleMsgPressStart(msg: ChatMessage) {
    if (msg.deleted) return;
    const activeGroup = contacts.find((c) => c.id === activeContactId);
    const canAdminDelete = Boolean(activeGroup?.isGroup && isUserGroupAdmin(activeGroup, 'me'));
    if (!canAdminDelete) {
      if (msg.sender !== 'me') return;
      if (Date.now() - msg.createdAt >= MESSAGE_EDIT_WINDOW_MS) return;
    }
    if (msgHoldTimerRef.current) window.clearTimeout(msgHoldTimerRef.current);
    msgHoldTimerRef.current = window.setTimeout(() => {
      setDeleteTargetMsgId(msg.id);
    }, canAdminDelete ? 700 : 3000);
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

  function renderBrandTitle(options?: { textClassName?: string; disableHomeNav?: boolean }) {
    const textClassName = options?.textClassName ?? '';
    const disableHomeNav = options?.disableHomeNav ?? false;

    return (
      <div className="nutium-brand-container">
        <button
          type="button"
          className={`nutium-brand-trigger ${
            isCloseCardOpen ? 'nutium-brand-trigger--open' : ''
          }`}
          onClick={() => handleBrandClick(disableHomeNav)}
          aria-label={
            disableHomeNav
              ? 'Nutium (clique 2 vezes rapidamente para fechar o app)'
              : 'Início do Nutium (clique 2 vezes rapidamente para fechar o app)'
          }
        >
          <span
            className={`nutium-brand-text ${textClassName} ${
              isCloseCardOpen ? 'nutium-brand-text--white-outline' : ''
            }`.trim()}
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
  // VIEW: Suspended Account Notice (normal user mode only)
  // =========================================
  if (!adminMode && isAccountSuspended) {
    return (
      <main className="nutium-screen nutium-login-screen">
        <header className="nutium-header">
          <button
            type="button"
            className="nutium-header-icon-btn"
            onClick={onClose}
            aria-label="Voltar para o console"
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
          <span className="nutium-header-spacer" />
        </header>

        <section className="nutium-suspended-screen" role="alert">
          {renderBrandTitle({ textClassName: 'nutium-login-brand', disableHomeNav: true })}
          <div className="nutium-suspended-card">
            <p className="nutium-suspended-text">
              Sua conta foi suspensa pelo governo soberano de Traditio. Para reavê-la, abra uma
              solicitação em Documentação.
            </p>
            {onOpenDocumentation && (
              <button
                type="button"
                className="nutium-login-submit"
                onClick={onOpenDocumentation}
              >
                Ir para Documentação
              </button>
            )}
          </div>
        </section>
      </main>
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
        {renderLiveCameraModal()}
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
          {renderBrandTitle()}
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
                onClick={() => {
                  setActiveCreatorMenu('none');
                  setLiveCameraTarget('story');
                }}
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

            {activeStory.deletedByGov ? (
              <div className="nutium-gov-deleted-story">
                <p>
                  Esse destaque foi deletado pelo governo soberano de Traditio. Para qualquer
                  dúvida ou recorrer da decisão, abra uma solicitação.
                </p>
                {adminMode && (
                  <button
                    type="button"
                    className="nutium-adm-restore-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleGovToggleDeleteStory(activeStory.id, false);
                    }}
                  >
                    Restaurar destaque
                  </button>
                )}
              </div>
            ) : (
              Array.from({ length: activeStory.layout }).map((_, idx) => {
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
              })
            )}

            {adminMode && !activeStory.deletedByGov && (
              <button
                type="button"
                className="nutium-adm-delete-story-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  handleGovToggleDeleteStory(activeStory.id, true);
                }}
              >
                Deletar destaque (Governo)
              </button>
            )}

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
                    <div className="nutium-username-edit-wrap">
                      <input
                        type="text"
                        autoFocus
                        maxLength={14}
                        className="nutium-inline-edit-input"
                        value={profile.displayName}
                        onChange={(e) =>
                          setProfile((prev) => ({
                            ...prev,
                            displayName: sanitizeNutiumUsername(e.target.value),
                          }))
                        }
                        onBlur={() => {
                          setIsEditingName(false);
                          const session = loadSession();
                          const clean = sanitizeNutiumUsername(profile.displayName);
                          if (session && clean) {
                            const myId = session.userId || `user-${session.createdAt}`;
                            updateManagedUser(myId, { nutiumUsername: clean });
                          }
                        }}
                      />
                      <span className="nutium-username-rule">
                        1 palavra, até 14 caracteres, sem emojis
                      </span>
                    </div>
                  ) : (
                    <p className="nutium-profile-name">{profile.displayName}</p>
                  )}
                </>
              ) : (
                <>
                  <p className="nutium-profile-name">{profile.displayName}</p>
                  <button
                    type="button"
                    className="nutium-profile-stat nutium-profile-stat--btn"
                    onClick={() => handleOpenConnections('me', 'following')}
                  >
                    <strong>{directoryUsers.filter((u) => u.isFollowing).length}</strong> Seguindo
                  </button>
                  <button
                    type="button"
                    className="nutium-profile-stat nutium-profile-stat--btn"
                    onClick={() => handleOpenConnections('me', 'followers')}
                  >
                    <strong>{ownFollowerIds.length}</strong> Seguidores
                  </button>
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
                <p className="nutium-card-value">
                  {phoneNumber?.trim() || loadSession()?.phoneNumber?.trim() || profile.phone}
                </p>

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
                    Nenhuma notificação de novos seguidores ainda.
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
            /* 3-Column Permanent Publicados Grid — tiles appear only as posts exist */
            (() => {
              const myPosts = posts.filter((p) => p.authorId === 'me');
              if (myPosts.length === 0) {
                return (
                  <section className="nutium-empty-state" aria-label="Publicados">
                    Nenhum publicado ainda.
                  </section>
                );
              }
              return (
                <section className="nutium-profile-photos-grid" aria-label="Publicados">
                  {myPosts.map((post) => (
                    <button
                      key={post.id}
                      type="button"
                      className="nutium-profile-photo-tile nutium-profile-photo-tile--filled"
                      onClick={() => {
                        setActivePostId(post.id);
                        setView('view-post');
                      }}
                      aria-label={post.caption || 'Abrir publicado'}
                    >
                      <img src={post.images[0]} alt="" className="nutium-profile-tile-img" />
                    </button>
                  ))}
                </section>
              );
            })()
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
            onClick={handleOpenCreateGroup}
            aria-label="Criar grupo"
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
              const unreadCount = contact.messages.filter(
                (m) => m.sender === 'other' && !m.read && !m.deleted,
              ).length;
              const unreadLabel = unreadCount > 0 ? String(Math.min(99, unreadCount)) : null;
              return (
                <button
                  key={contact.id}
                  type="button"
                  className="nutium-contact-card"
                  onClick={() => handleOpenChat(contact.id)}
                >
                  <NutiumUserAvatar size={56} imageUrl={contact.photoUrl} />

                  <div className="nutium-contact-info">
                    <span className="nutium-contact-name">
                      {contact.name}
                      {contact.isGroup && (
                        <span className="nutium-group-badge">Grupo</span>
                      )}
                    </span>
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

                  {(lastMsg || unreadLabel) && (
                    <span className="nutium-contact-status">
                      {unreadLabel && (
                        <span className="nutium-contact-unread">{unreadLabel}</span>
                      )}
                      {lastMsg && (
                        <NutiumDeliveryArrow
                          direction={lastMsg.sender === 'me' ? 'out' : 'in'}
                          delivered={Boolean(lastMsg.delivered)}
                          read={Boolean(lastMsg.read)}
                        />
                      )}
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
  // VIEW: Create Group (Figma 141:160)
  // =========================================
  if (view === 'create-group') {
    const canCreate =
      groupNameDraft.trim().length > 0 &&
      groupSelectedIds.length >= GROUP_MIN_MEMBERS &&
      groupSelectedIds.length <= GROUP_MAX_MEMBERS;

    return (
      <main className="nutium-screen">
        <header className="nutium-header">
          <span className="nutium-header-spacer" />
          {renderBrandTitle()}
          <button
            type="button"
            className="nutium-header-icon-btn nutium-group-close-btn"
            onClick={() => setView('contacts')}
            aria-label="Fechar criação de grupo"
          >
            <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
              <path
                d="M5 5L21 21M21 5L5 21"
                stroke="#FFFFFF"
                strokeWidth="2.8"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </header>

        <div className="nutium-body nutium-group-body">
          <section className="nutium-group-form-card" aria-label="Criar novo grupo">
            <label htmlFor="nutium-group-name-input" className="nutium-group-form-label">
              Nome do grupo :
            </label>
            <input
              id="nutium-group-name-input"
              type="text"
              className="nutium-group-name-input"
              value={groupNameDraft}
              onChange={(e) => setGroupNameDraft(e.target.value.slice(0, 40))}
              placeholder=""
              maxLength={40}
              aria-label="Nome do grupo"
            />
            <button
              type="button"
              className={`nutium-group-create-btn ${
                canCreate ? '' : 'nutium-group-create-btn--disabled'
              }`}
              disabled={!canCreate}
              onClick={handleCreateGroup}
            >
              CRIAR GRUPO
            </button>
          </section>

          <div className="nutium-group-counter-pill">
            Selecione usuários - {groupSelectedIds.length} selecionados
            {groupSelectedIds.length >= GROUP_MAX_MEMBERS ? ' (máx. 30)' : ''}
          </div>

          <section className="nutium-group-users-list" aria-label="Selecionar usuários">
            {directoryUsers.map((user) => {
              const isSelected = groupSelectedIds.includes(user.id);
              const reachedMax = !isSelected && groupSelectedIds.length >= GROUP_MAX_MEMBERS;
              return (
                <button
                  key={user.id}
                  type="button"
                  className={`nutium-group-user-card ${
                    reachedMax ? 'nutium-group-user-card--disabled' : ''
                  }`}
                  onClick={() => handleToggleGroupMemberSelection(user.id)}
                  disabled={reachedMax}
                >
                  <NutiumUserAvatar size={56} imageUrl={user.photoUrl} />
                  <span className="nutium-group-user-name">{user.name}</span>
                  <span
                    className={`nutium-group-checkbox ${
                      isSelected ? 'nutium-group-checkbox--checked' : ''
                    }`}
                    aria-hidden="true"
                  >
                    {isSelected && (
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                        <path
                          d="M3 8.5L6.5 12L13 4.5"
                          stroke="#FFFFFF"
                          strokeWidth="2.4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                  </span>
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
  // VIEW: Group Info & Admin Management
  // =========================================
  if (view === 'group-info') {
    const activeGroup = contacts.find((c) => c.id === activeContactId && c.isGroup);
    if (!activeGroup) {
      setView('contacts');
      return null;
    }

    const memberIds = activeGroup.memberIds ?? [];
    const isCreator = activeGroup.creatorId === 'me';
    const isAdmin = isUserGroupAdmin(activeGroup, 'me');
    const allAvailableToAdd = directoryUsers.filter((u) => !memberIds.includes(u.id));
    const availableToAdd = allAvailableToAdd.filter((u) => {
      if (!groupAddSearch.trim()) return true;
      return u.name.toLowerCase().includes(groupAddSearch.trim().toLowerCase());
    });

    return (
      <main className="nutium-screen">
        <header className="nutium-header">
          <button
            type="button"
            className="nutium-header-icon-btn"
            onClick={() => {
              setIsDeleteGroupConfirmOpen(false);
              setIsLeaveGroupConfirmOpen(false);
              setRemoveTargetMemberId(null);
              setGroupAddSearch('');
              setView('chat');
            }}
            aria-label="Voltar ao grupo"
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

        <div className="nutium-body nutium-group-body">
          <section className="nutium-group-info-header">
            <h2 className="nutium-group-info-title">{activeGroup.name}</h2>
            <p className="nutium-group-info-count">
              {memberIds.length}/{GROUP_MAX_MEMBERS} usuários adicionados
              {isCreator ? ' • Você é o criador' : isAdmin ? ' • Você é ADM' : ''}
            </p>
          </section>

          <div className="nutium-group-counter-pill">Membros do grupo</div>

          <section className="nutium-group-users-list">
            {/* Current user row */}
            <div className="nutium-group-member-card">
              <NutiumUserAvatar size={46} imageUrl={profile.photoUrl || undefined} />
              <div className="nutium-group-member-meta">
                <span className="nutium-group-member-name">
                  {sanitizeNutiumUsername(profile.displayName) || 'Você'} (Você)
                </span>
                <div className="nutium-group-badges">
                  {isCreator && <span className="nutium-role-badge nutium-role-badge--creator">Criador</span>}
                  {isAdmin && <span className="nutium-role-badge">ADM</span>}
                </div>
              </div>
            </div>

            {memberIds.map((memberId) => {
              const user = directoryUsers.find((u) => u.id === memberId);
              const memberName = user?.name ?? 'Usuário';
              const memberIsAdmin = isUserGroupAdmin(activeGroup, memberId);
              const memberIsCreator = activeGroup.creatorId === memberId;
              const isConfirmingRemoval = removeTargetMemberId === memberId;

              return (
                <div key={memberId} className="nutium-group-member-wrap">
                  <div className="nutium-group-member-card">
                    <NutiumUserAvatar size={46} imageUrl={user?.photoUrl} />
                    <div className="nutium-group-member-meta">
                      <span className="nutium-group-member-name">{memberName}</span>
                      <div className="nutium-group-badges">
                        {memberIsCreator && (
                          <span className="nutium-role-badge nutium-role-badge--creator">Criador</span>
                        )}
                        {memberIsAdmin && <span className="nutium-role-badge">ADM</span>}
                      </div>
                    </div>
                    <div className="nutium-group-member-actions">
                      {isCreator && !memberIsCreator && (
                        <button
                          type="button"
                          className="nutium-group-action-btn"
                          onClick={() => handleToggleGroupAdmin(activeGroup.id, memberId)}
                        >
                          {memberIsAdmin ? 'Tirar ADM' : 'Dar ADM'}
                        </button>
                      )}
                      {isAdmin && !memberIsCreator && (
                        <button
                          type="button"
                          className="nutium-group-action-btn nutium-group-action-btn--subtle"
                          onClick={() =>
                            setRemoveTargetMemberId(isConfirmingRemoval ? null : memberId)
                          }
                        >
                          Remover
                        </button>
                      )}
                    </div>
                  </div>
                  {isConfirmingRemoval && (
                    <div className="nutium-group-confirm-card">
                      <p className="nutium-group-confirm-text">
                        Remover {memberName} do grupo?
                      </p>
                      <div className="nutium-delete-actions">
                        <button
                          type="button"
                          className="nutium-group-confirm-btn"
                          onClick={() => {
                            handleRemoveGroupMember(activeGroup.id, memberId);
                            setRemoveTargetMemberId(null);
                          }}
                        >
                          Remover
                        </button>
                        <button
                          type="button"
                          className="nutium-group-confirm-cancel-btn"
                          onClick={() => setRemoveTargetMemberId(null)}
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </section>

          {isAdmin && memberIds.length < GROUP_MAX_MEMBERS && allAvailableToAdd.length > 0 && (
            <>
              <div className="nutium-group-counter-pill">Adicionar pessoas</div>
              <div className="nutium-contacts-search">
                <NutiumSearchIcon />
                <input
                  type="text"
                  className="nutium-contacts-search-input"
                  value={groupAddSearch}
                  onChange={(e) => setGroupAddSearch(e.target.value)}
                  placeholder="Buscar usuário para adicionar..."
                  aria-label="Buscar usuário para adicionar"
                />
              </div>
              <section className="nutium-group-users-list">
                {availableToAdd.length === 0 ? (
                  <p className="nutium-empty-note">Nenhum usuário encontrado para essa busca.</p>
                ) : (
                  availableToAdd.map((u) => (
                    <div key={u.id} className="nutium-group-member-card">
                      <NutiumUserAvatar size={44} imageUrl={u.photoUrl} />
                      <div className="nutium-group-member-meta">
                        <span className="nutium-group-member-name">{u.name}</span>
                      </div>
                      <button
                        type="button"
                        className="nutium-group-action-btn"
                        onClick={() => handleAddGroupMember(activeGroup.id, u.id)}
                      >
                        + Adicionar
                      </button>
                    </div>
                  ))
                )}
              </section>
            </>
          )}

          {!isCreator && (
            <div className="nutium-group-danger-zone">
              {isLeaveGroupConfirmOpen ? (
                <div className="nutium-group-confirm-card">
                  <p className="nutium-group-confirm-text">Sair deste grupo?</p>
                  <div className="nutium-delete-actions">
                    <button
                      type="button"
                      className="nutium-group-confirm-btn"
                      onClick={() => handleLeaveGroup(activeGroup.id)}
                    >
                      Sair
                    </button>
                    <button
                      type="button"
                      className="nutium-group-confirm-cancel-btn"
                      onClick={() => setIsLeaveGroupConfirmOpen(false)}
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className="nutium-group-delete-btn"
                  onClick={() => setIsLeaveGroupConfirmOpen(true)}
                >
                  Sair do grupo
                </button>
              )}
            </div>
          )}

          {isAdmin && (
            <div className="nutium-group-danger-zone">
              {isDeleteGroupConfirmOpen ? (
                <div className="nutium-group-confirm-card">
                  <p className="nutium-group-confirm-text">Apagar este grupo?</p>
                  <div className="nutium-delete-actions">
                    <button
                      type="button"
                      className="nutium-group-confirm-btn"
                      onClick={() => handleDeleteGroup(activeGroup.id)}
                    >
                      Apagar
                    </button>
                    <button
                      type="button"
                      className="nutium-group-confirm-cancel-btn"
                      onClick={() => setIsDeleteGroupConfirmOpen(false)}
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className="nutium-group-delete-btn"
                  onClick={() => setIsDeleteGroupConfirmOpen(true)}
                >
                  Apagar grupo
                </button>
              )}
            </div>
          )}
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
    const isGroupChat = Boolean(activeContact.isGroup);
    const isCurrentUserGroupAdmin = isGroupChat && isUserGroupAdmin(activeContact, 'me');

    return (
      <main className="nutium-screen">
        {renderLiveCameraModal()}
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
              setIsContactOptionsOpen(false);
              setIsDeleteContactConfirmOpen(false);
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

          {isGroupChat ? (
            <button
              type="button"
              className="nutium-chat-peer nutium-chat-peer--btn"
              onClick={() => {
                setGroupAddSearch('');
                setIsDeleteGroupConfirmOpen(false);
                setView('group-info');
              }}
              aria-label="Abrir informações do grupo"
            >
              <NutiumUserAvatar size={38} imageUrl={activeContact.photoUrl} />
              <div className="nutium-chat-peer-stack">
                <span className="nutium-chat-peer-name">{activeContact.name}</span>
                <span className="nutium-chat-peer-sub">
                  {(activeContact.memberIds?.length ?? 0)} usuários • Toque para gerenciar
                </span>
              </div>
            </button>
          ) : (
            <button
              type="button"
              className="nutium-chat-peer nutium-chat-peer--btn"
              onClick={() => {
                setIsContactOptionsOpen((prev) => !prev);
                setIsDeleteContactConfirmOpen(false);
              }}
              aria-label="Opções do contato"
            >
              <NutiumUserAvatar size={38} imageUrl={activeContact.photoUrl} />
              <div className="nutium-chat-peer-stack">
                <span className="nutium-chat-peer-name">{activeContact.name}</span>
                {activeContact.blocked && (
                  <span className="nutium-chat-peer-sub">Bloqueado</span>
                )}
              </div>
            </button>
          )}

          {isGroupChat ? (
            <button
              type="button"
              className="nutium-header-icon-btn"
              onClick={() => {
                setGroupAddSearch('');
                setIsDeleteGroupConfirmOpen(false);
                setView('group-info');
              }}
              aria-label="Configurações do grupo"
            >
              <span className="nutium-post-dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
            </button>
          ) : (
            <span className="nutium-header-spacer" />
          )}
        </header>

        {!isGroupChat && isContactOptionsOpen && (
          <div className="nutium-contact-options-panel" role="dialog" aria-label="Opções do contato">
            <button
              type="button"
              className="nutium-group-delete-btn"
              onClick={() => handleToggleBlockContact(activeContact.id)}
            >
              {activeContact.blocked ? 'Desbloquear contato' : 'Bloquear contato'}
            </button>

            {isDeleteContactConfirmOpen ? (
              <div className="nutium-group-confirm-card">
                <p className="nutium-group-confirm-text">
                  Excluir {activeContact.name} e apagar esta conversa?
                </p>
                <div className="nutium-delete-actions">
                  <button
                    type="button"
                    className="nutium-group-confirm-btn"
                    onClick={() => handleDeleteContact(activeContact.id)}
                  >
                    Excluir
                  </button>
                  <button
                    type="button"
                    className="nutium-group-confirm-cancel-btn"
                    onClick={() => setIsDeleteContactConfirmOpen(false)}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="nutium-group-delete-btn"
                onClick={() => setIsDeleteContactConfirmOpen(true)}
              >
                Excluir contato
              </button>
            )}
          </div>
        )}

        <div
          ref={chatBodyRef}
          className="nutium-chat-body"
          onScroll={(e) => {
            const el = e.currentTarget;
            chatWasAtBottomRef.current =
              el.scrollHeight - el.scrollTop - el.clientHeight <= 140;
          }}
        >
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
                  {isGroupChat && !isMine && (
                    <div className="nutium-msg-sender-row">
                      <span className="nutium-msg-sender-name">
                        {msg.senderName || activeContact.name}
                      </span>
                      {isUserGroupAdmin(activeContact, msg.senderId ?? '') && (
                        <span className="nutium-msg-sender-adm">ADM</span>
                      )}
                      {isCurrentUserGroupAdmin && !msg.deleted && (
                        <button
                          type="button"
                          className="nutium-msg-admin-del-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteTargetMsgId(msg.id);
                          }}
                          aria-label="Apagar mensagem como administrador"
                          title="Apagar mensagem (ADM)"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  )}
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
                      } ${msg.deleted ? 'nutium-msg-bubble--deleted' : ''} ${
                        isEditingThis ? 'nutium-msg-bubble--editing' : ''
                      }`}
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
                          <textarea
                            autoFocus
                            className="nutium-msg-edit-textarea"
                            rows={7}
                            value={editingMsgText}
                            onChange={(e) => setEditingMsgText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                handleSaveEditedMessage();
                              }
                              if (e.key === 'Escape') setEditingMsgId(null);
                            }}
                          />
                          <div className="nutium-msg-edit-actions">
                            <button
                              type="button"
                              className="nutium-msg-edit-del"
                              onClick={() => {
                                setEditingMsgId(null);
                                handleConfirmDeleteMessage(msg.id);
                              }}
                              aria-label="Apagar mensagem"
                            >
                              Apagar
                            </button>
                            <button
                              type="button"
                              className="nutium-msg-edit-save"
                              onClick={handleSaveEditedMessage}
                            >
                              OK
                            </button>
                          </div>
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
                onClick={() => {
                  setIsChatPlusOpen(false);
                  setLiveCameraTarget('chat');
                }}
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

          {!isGroupChat && activeContact.blocked ? (
            <div className="nutium-chat-blocked-bar">
              <span className="nutium-chat-blocked-text">
                Conversa bloqueada. Desbloqueie para voltar a enviar mensagens.
              </span>
              <button
                type="button"
                className="nutium-group-confirm-btn"
                onClick={() => handleToggleBlockContact(activeContact.id)}
              >
                Desbloquear
              </button>
            </div>
          ) : (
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
          )}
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
      return (
        u.name.toLowerCase().includes(q) ||
        (u.fullName || '').toLowerCase().includes(q) ||
        u.bio.toLowerCase().includes(q)
      );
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
              <button
                type="button"
                className="nutium-profile-stat nutium-profile-stat--btn"
                onClick={() => handleOpenConnections(targetUser.id, 'following')}
              >
                <strong>{targetUser.followingCount}</strong> Seguindo
              </button>
              <button
                type="button"
                className="nutium-profile-stat nutium-profile-stat--btn"
                onClick={() => handleOpenConnections(targetUser.id, 'followers')}
              >
                <strong>{targetUser.followersCount}</strong> Seguidores
              </button>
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

          {targetUser.isFollowing && (
            <button
              type="button"
              className="nutium-follow-btn"
              onClick={() => handleOpenChatWithUser(targetUser)}
            >
              Mandar mensagem
            </button>
          )}

          <section className="nutium-profile-bio-section">
            <p className="nutium-profile-bio">{targetUser.bio || 'Bio'}</p>
          </section>

          {(() => {
            const managedTarget = loadManagedUsers().find(
              (m) =>
                m.nutiumUsername.toLowerCase() === targetUser.name.toLowerCase() ||
                m.fullName.toLowerCase() === targetUser.name.toLowerCase(),
            );
            if (managedTarget?.nutiumSuspended) {
              return (
                <div className="nutium-gov-deleted-box" role="alert">
                  Conta Suspensa por decisão do governo soberano de Traditio
                </div>
              );
            }
            const targetHandleNorm = sanitizeNutiumUsername(targetUser.name).toLowerCase();
            const userPosts = posts.filter(
              (p) =>
                p.authorId === targetUser.id ||
                p.authorCitizenId === targetUser.id ||
                sanitizeNutiumUsername(p.authorName).toLowerCase() === targetHandleNorm,
            );
            if (userPosts.length === 0) {
              return (
                <section className="nutium-empty-state" aria-label="Publicados">
                  Nenhum publicado ainda.
                </section>
              );
            }
            return (
              <section className="nutium-profile-photos-grid" aria-label="Publicados">
                {userPosts.map((post) => (
                  <button
                    key={post.id}
                    type="button"
                    className="nutium-profile-photo-tile nutium-profile-photo-tile--filled"
                    onClick={() => {
                      setActivePostId(post.id);
                      setView('view-post');
                    }}
                    aria-label={post.caption || 'Abrir publicado'}
                  >
                    <img src={post.images[0]} alt="" className="nutium-profile-tile-img" />
                  </button>
                ))}
              </section>
            );
          })()}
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
  // VIEW: Connections - Seguindo / Seguidores (Figma 130:37 / 130:176 / 130:177)
  // =========================================
  if (view === 'connections') {
    const isOwnConnections = connectionsOwnerId === 'me';
    const ownerUser = isOwnConnections
      ? null
      : directoryUsers.find((u) => u.id === connectionsOwnerId);

    const listUsers: DirectoryUser[] = isOwnConnections
      ? connectionsTab === 'following'
        ? directoryUsers.filter((u) => u.isFollowing)
        : directoryUsers.filter((u) => ownFollowerIds.includes(u.id))
      : // For other users, show other platform users as preview connections
        directoryUsers.filter((u) => u.id !== connectionsOwnerId);

    return (
      <main className="nutium-screen">
        <header className="nutium-header">
          <button
            type="button"
            className="nutium-header-icon-btn"
            onClick={() => {
              setActiveConnMenuUserId(null);
              setView(connectionsReturnView);
            }}
            aria-label="Voltar ao perfil"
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

        <div className="nutium-body nutium-connections-body">
          {!isOwnConnections && ownerUser && (
            <p className="nutium-connections-owner">{ownerUser.name}</p>
          )}

          {/* Toggle tabs: active is larger with solid #6E7EDA bg; inactive is smaller without bg */}
          <div className="nutium-connections-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={connectionsTab === 'following'}
              className={`nutium-conn-tab ${
                connectionsTab === 'following'
                  ? 'nutium-conn-tab--active'
                  : 'nutium-conn-tab--inactive'
              }`}
              onClick={() => {
                setConnectionsTab('following');
                setActiveConnMenuUserId(null);
              }}
            >
              Seguindo
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={connectionsTab === 'followers'}
              className={`nutium-conn-tab ${
                connectionsTab === 'followers'
                  ? 'nutium-conn-tab--active'
                  : 'nutium-conn-tab--inactive'
              }`}
              onClick={() => {
                setConnectionsTab('followers');
                setActiveConnMenuUserId(null);
              }}
            >
              Seguidores
            </button>
          </div>

          <section className="nutium-contacts-list" aria-label={connectionsTab === 'following' ? 'Lista de seguindo' : 'Lista de seguidores'}>
            {listUsers.length === 0 ? (
              <div className="nutium-empty-state">
                {connectionsTab === 'following'
                  ? 'Nenhum usuário seguido ainda.'
                  : 'Nenhum seguidor ainda.'}
              </div>
            ) : (
              listUsers.map((user) => {
                const isMenuOpen = activeConnMenuUserId === user.id;
                return (
                  <div key={user.id} className="nutium-conn-card-wrap">
                    <button
                      type="button"
                      className="nutium-contact-card nutium-conn-card"
                      onClick={() => {
                        setActiveConnMenuUserId(null);
                        setSelectedUserId(user.id);
                        setView('other-profile');
                      }}
                    >
                      <NutiumUserAvatar size={54} imageUrl={user.photoUrl} />
                      <div className="nutium-contact-info">
                        <span className="nutium-contact-name">{user.name}</span>
                        <span className="nutium-contact-preview">{user.bio || 'Traditio'}</span>
                      </div>
                    </button>

                    {isOwnConnections && (
                      <div className="nutium-conn-dots-wrap">
                        <button
                          type="button"
                          className="nutium-conn-dots-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveConnMenuUserId((prev) =>
                              prev === user.id ? null : user.id,
                            );
                          }}
                          aria-label="Opções"
                        >
                          <span className="nutium-v-dots nutium-v-dots--white">
                            <span />
                            <span />
                            <span />
                          </span>
                        </button>

                        {isMenuOpen && (
                          <div className="nutium-conn-menu" role="menu">
                            {connectionsTab === 'following' ? (
                              <button
                                type="button"
                                role="menuitem"
                                className="nutium-conn-menu-item"
                                onClick={() => {
                                  handleToggleFollowUser(user.id);
                                  setActiveConnMenuUserId(null);
                                }}
                              >
                                Deixar de seguir
                              </button>
                            ) : (
                              <button
                                type="button"
                                role="menuitem"
                                className="nutium-conn-menu-item"
                                onClick={() => handleRemoveFollower(user.id)}
                              >
                                Tirar de seguidor
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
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
  // VIEW: Create Publicado (Figma 132:264)
  // 1-3 photos carousel with triangles & dots, @mention captions, Destaque button
  // =========================================
  if (view === 'create-post') {
    const canPublish = postDraftImages.length > 0;
    const total = postDraftImages.length;
    const currentIdx = Math.min(postCarouselIdx, Math.max(0, total - 1));
    const currentImg = postDraftImages[currentIdx];

    // Detect active @mention query at end of caption
    const mentionMatch = postDraftCaption.match(/@([^\s]*)$/);
    const mentionQuery = mentionMatch ? mentionMatch[1].toLowerCase() : null;
    const mentionCandidates =
      mentionQuery !== null
        ? directoryUsers.filter((u) => {
            const handle = sanitizeNutiumUsername(u.name).toLowerCase();
            return handle.includes(mentionQuery) || u.name.toLowerCase().includes(mentionQuery);
          })
        : [];

    function handleInsertMention(user: DirectoryUser) {
      const handle = sanitizeNutiumUsername(user.name) || user.name.replace(/\s+/g, '');
      setPostDraftCaption((prev) => prev.replace(/@([^\s]*)$/, `@${handle} `));
    }

    return (
      <main className="nutium-screen">
        <input
          ref={postGalleryInputRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={handlePostImagesSelected}
        />
        {renderLiveCameraModal()}
        <input
          ref={postCameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={handlePostImagesSelected}
        />

        <header className="nutium-header">
          <button
            type="button"
            className="nutium-destaque-btn"
            onClick={handleOpenStoryCreator}
          >
            Destaque
          </button>

          {renderBrandTitle()}

          <button
            type="button"
            className="nutium-header-icon-btn"
            onClick={() => setView('home')}
            aria-label="Fechar criador de publicado"
          >
            <svg width="26" height="26" viewBox="0 0 28 28" fill="none">
              <line x1="4" y1="4" x2="24" y2="24" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
              <line x1="24" y1="4" x2="4" y2="24" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        <div className="nutium-body nutium-create-post-body">
          {/* Carousel Box (1 to 3 photos) */}
          <div
            className="nutium-carousel-box"
            {...getCarouselSwipeHandlers(currentIdx, total, (nextIdx) =>
              setPostCarouselIdx(nextIdx),
            )}
          >
            {currentImg ? (
              <>
                <img src={currentImg} alt="" className="nutium-carousel-img" draggable={false} />

                {/* Left white triangle (shown when not on first image) */}
                {currentIdx > 0 && (
                  <button
                    type="button"
                    className="nutium-carousel-arrow nutium-carousel-arrow--left"
                    onClick={() => setPostCarouselIdx((i) => Math.max(0, i - 1))}
                    aria-label="Foto anterior"
                  >
                    <svg width="20" height="24" viewBox="0 0 20 24" fill="none">
                      <path d="M17 2L3 12L17 22V2Z" fill="#FFFFFF" />
                    </svg>
                  </button>
                )}

                {/* Right white triangle (shown when not on last image) */}
                {currentIdx < total - 1 && (
                  <button
                    type="button"
                    className="nutium-carousel-arrow nutium-carousel-arrow--right"
                    onClick={() => setPostCarouselIdx((i) => Math.min(total - 1, i + 1))}
                    aria-label="Próxima foto"
                  >
                    <svg width="20" height="24" viewBox="0 0 20 24" fill="none">
                      <path d="M3 2L17 12L3 22V2Z" fill="#FFFFFF" />
                    </svg>
                  </button>
                )}

                {/* Remove current photo */}
                <button
                  type="button"
                  className="nutium-carousel-remove"
                  onClick={() => {
                    setPostDraftImages((prev) => prev.filter((_, idx) => idx !== currentIdx));
                    setPostCarouselIdx((i) => Math.max(0, i - 1));
                  }}
                  aria-label="Remover foto"
                >
                  ×
                </button>

                {/* Add another photo (max 3) */}
                {total < 3 && (
                  <button
                    type="button"
                    className="nutium-carousel-add"
                    onClick={() => postGalleryInputRef.current?.click()}
                    aria-label="Adicionar mais fotos"
                  >
                    +
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                className="nutium-carousel-empty"
                onClick={() => postGalleryInputRef.current?.click()}
              >
                <span className="nutium-story-placeholder">Adicione de 1 a 3 fotos</span>
              </button>
            )}
          </div>

          {/* Pagination dots */}
          {total > 1 && (
            <div className="nutium-carousel-dots" aria-label="Fotos selecionadas">
              {postDraftImages.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  className={`nutium-carousel-dot ${
                    idx === currentIdx ? 'nutium-carousel-dot--active' : ''
                  }`}
                  onClick={() => setPostCarouselIdx(idx)}
                  aria-label={`Ver foto ${idx + 1}`}
                />
              ))}
            </div>
          )}

          {/* Mention autocomplete dropdown */}
          {mentionCandidates.length > 0 && (
            <div className="nutium-mention-dropdown" role="listbox">
              {mentionCandidates.map((u) => {
                const handle = sanitizeNutiumUsername(u.name) || u.name;
                return (
                  <button
                    key={u.id}
                    type="button"
                    className="nutium-mention-option"
                    onClick={() => handleInsertMention(u)}
                  >
                    <NutiumUserAvatar size={28} imageUrl={u.photoUrl} />
                    <span>@{handle}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Auto-expanding Caption input (max 300 chars with (xxx/300) counter) */}
          <div className="nutium-caption-box-wrap">
            <textarea
              ref={postCaptionRef}
              className="nutium-post-caption-input"
              rows={2}
              maxLength={POST_CAPTION_MAX_CHARS}
              value={postDraftCaption}
              onChange={(e) =>
                setPostDraftCaption(e.target.value.slice(0, POST_CAPTION_MAX_CHARS))
              }
              placeholder="Escreva uma legenda... (use @ para marcar alguém)"
            />
            <span className="nutium-caption-counter">
              ({postDraftCaption.length}/{POST_CAPTION_MAX_CHARS})
            </span>
          </div>
        </div>

        {/* Bottom toolbar */}
        <div className="nutium-bottom-wrap">
          <nav className="nutium-pill-bar" aria-label="Ações do publicado">
            <button
              type="button"
              className="nutium-pill-btn"
              onClick={() => setLiveCameraTarget('post')}
              disabled={total >= 3}
              aria-label="Tirar foto"
            >
              <NutiumCameraIcon />
            </button>

            <button
              type="button"
              className="nutium-pill-btn"
              onClick={() => postGalleryInputRef.current?.click()}
              disabled={total >= 3}
              aria-label="Selecionar fotos da galeria"
            >
              <NutiumGalleryIcon />
            </button>

            <button
              type="button"
              className={`nutium-pill-btn ${!canPublish ? 'nutium-pill-btn--dim' : ''}`}
              onClick={handlePublishPost}
              disabled={!canPublish}
              aria-label="Publicar"
            >
              <NutiumSendPlaneIcon />
            </button>
          </nav>
        </div>
      </main>
    );
  }

  // =========================================
  // Shared Post Actions (3-dots, Comment bubble, Like + count)
  // =========================================
  function renderPostActions(post: NutiumPost) {
    const isMine = post.authorId === 'me';
    const isMenuOpen = activePostMenuId === post.id;

    return (
      <div className="nutium-post-actions">
        {/* 3-dots menu */}
        <div className="nutium-post-menu-wrap">
          <button
            type="button"
            className="nutium-post-dots-btn"
            onClick={() => setActivePostMenuId((prev) => (prev === post.id ? null : post.id))}
            aria-label="Opções do publicado"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="12" cy="5.2" r="2.1" fill="#6E7EDA" />
              <circle cx="12" cy="12" r="2.1" fill="#6E7EDA" />
              <circle cx="12" cy="18.8" r="2.1" fill="#6E7EDA" />
            </svg>
          </button>

          {isMenuOpen && (
            <div className="nutium-conn-menu" role="menu">
              {isMine ? (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    className="nutium-conn-menu-item nutium-conn-menu-item--normal"
                    onClick={() => {
                      setEditingPostId(post.id);
                      setEditingPostCaption(post.caption);
                      setEditingPostImages([...post.images]);
                      setActivePostMenuId(null);
                    }}
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="nutium-conn-menu-item"
                    onClick={() => handleDeletePost(post.id)}
                  >
                    Apagar
                  </button>
                </>
              ) : reportedPostIds.includes(post.id) ? (
                <button
                  type="button"
                  role="menuitem"
                  className="nutium-conn-menu-item"
                  onClick={() => handleUnreportPost(post.id)}
                >
                  Remostrar
                </button>
              ) : (
                <button
                  type="button"
                  role="menuitem"
                  className="nutium-conn-menu-item"
                  onClick={() => handleReportPost(post.id)}
                >
                  Denunciar
                </button>
              )}
            </div>
          )}
        </div>

        {/* Comment bubble button */}
        <button
          type="button"
          className="nutium-post-comment-btn"
          onClick={() => {
            setCommentsPostId(post.id);
            setCommentDraft('');
          }}
          aria-label="Abrir comentários"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M20.5 11.7C20.5 16.1 16.7 19.7 12 19.7C10.56 19.7 9.21 19.36 8.02 18.76L3.5 20.2L4.78 16.18C3.97 14.88 3.5 13.34 3.5 11.7C3.5 7.3 7.3 3.7 12 3.7C16.7 3.7 20.5 7.3 20.5 11.7Z"
              stroke="#6E7EDA"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>
        </button>

        {/* Heart + likes count */}
        <button
          type="button"
          className="nutium-post-like-btn"
          onClick={() => handleToggleFavorite(post.id)}
          aria-label="Curtir publicado"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M12 20.2L10.65 18.96C5.85 14.62 2.7 11.75 2.7 8.3C2.7 5.5 4.92 3.6 7.65 3.6C9.22 3.6 10.75 4.35 12 5.55C13.25 4.35 14.78 3.6 16.35 3.6C19.08 3.6 21.3 5.5 21.3 8.3C21.3 11.75 18.15 14.62 13.35 18.96L12 20.2Z"
              fill={post.favorited ? '#FFFFFF' : 'none'}
              stroke={post.favorited ? '#FFFFFF' : '#6E7EDA'}
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>
          <span className="nutium-post-like-count">{post.likesCount}</span>
        </button>
      </div>
    );
  }

  function renderCommentsModal() {
    if (!commentsPostId) return null;
    const post = posts.find((p) => p.id === commentsPostId);
    if (!post) return null;
    const isOwnPost = post.authorId === 'me';
    const postComments = post.comments ?? [];

    return (
      <div
        className="nutium-comments-backdrop"
        role="dialog"
        aria-label="Comentários do publicado"
        onClick={() => setCommentsPostId(null)}
      >
        <div
          className="nutium-comments-sheet"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="nutium-comments-head">
            <span className="nutium-comments-title">Comentários</span>
            <button
              type="button"
              className="nutium-comments-close"
              onClick={() => setCommentsPostId(null)}
              aria-label="Fechar comentários"
            >
              ×
            </button>
          </div>

          <div className="nutium-comments-list">
            {postComments.length === 0 ? (
              <p className="nutium-card-empty">Nenhum comentário ainda.</p>
            ) : (
              postComments.map((cmt) => (
                <div key={cmt.id} className="nutium-comment-item">
                  <div className="nutium-comment-content">
                    <span className="nutium-comment-author">{cmt.authorName}</span>
                    <span className="nutium-comment-text">{cmt.text}</span>
                  </div>
                  {/* Author of the publicado can delete comments from others */}
                  {isOwnPost && (
                    <button
                      type="button"
                      className="nutium-comment-del-btn"
                      onClick={() => handleDeleteComment(post.id, cmt.id)}
                      aria-label="Apagar comentário"
                    >
                      ×
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          {isOwnPost ? (
            <p className="nutium-comments-own-note">
              Você não pode comentar no próprio publicado.
            </p>
          ) : (
            <div className="nutium-comment-input-pill">
              <input
                type="text"
                className="nutium-comment-text-input"
                value={commentDraft}
                onChange={(e) => setCommentDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddComment(post.id);
                }}
                placeholder="Escreva um comentário..."
              />
              <button
                type="button"
                className="nutium-chat-send-btn"
                onClick={() => handleAddComment(post.id)}
                disabled={!commentDraft.trim()}
                aria-label="Enviar comentário"
              >
                <NutiumSendPlaneIcon />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================
  // VIEW: Single Publicado Detail (from profile grid)
  // =========================================
  if (view === 'view-post') {
    const post = posts.find((p) => p.id === activePostId);
    if (!post) {
      setView('profile');
      return null;
    }
    const idx = postSlideMap[post.id] ?? 0;
    const total = post.images.length;

    return (
      <main className="nutium-screen">
        <header className="nutium-header">
          <button
            type="button"
            className="nutium-header-icon-btn"
            onClick={() => setView('profile')}
            aria-label="Voltar ao perfil"
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <polyline points="15,5 8,12 15,19" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          {renderBrandTitle()}
          <span className="nutium-header-spacer" />
        </header>

        <div className="nutium-body">
          <article className="nutium-post-card">
            <div className="nutium-post-head">
              <div className="nutium-post-author">
                <NutiumUserAvatar size={32} imageUrl={getPostAuthorPhotoUrl(post)} />
                <span className="nutium-post-username">{post.authorName}</span>
              </div>
              {renderPostActions(post)}
            </div>

            {!adminMode && reportedPostIds.includes(post.id) ? (
              <div className="nutium-reported-box" role="region" aria-label="Publicado denunciado">
                <svg
                  className="nutium-reported-icon"
                  width="54"
                  height="54"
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
                <p className="nutium-reported-text">
                  Este publicado foi denunciado e ocultado para você.
                </p>
                <button
                  type="button"
                  className="nutium-reported-show-btn"
                  onClick={() => handleUnreportPost(post.id)}
                >
                  Remostrar
                </button>
              </div>
            ) : (
              <>
            <div
              className="nutium-carousel-box nutium-carousel-box--compact"
              {...getCarouselSwipeHandlers(idx, total, (nextIdx) =>
                setPostSlideMap((prev) => ({ ...prev, [post.id]: nextIdx })),
              )}
            >
              <img
                src={post.images[idx]}
                alt={post.caption}
                className="nutium-carousel-img"
                draggable={false}
              />
              {idx > 0 && (
                <button
                  type="button"
                  className="nutium-carousel-arrow nutium-carousel-arrow--left"
                  onClick={() =>
                    setPostSlideMap((prev) => ({ ...prev, [post.id]: Math.max(0, idx - 1) }))
                  }
                  aria-label="Foto anterior"
                >
                  <svg width="20" height="24" viewBox="0 0 20 24" fill="none">
                    <path d="M17 2L3 12L17 22V2Z" fill="#FFFFFF" />
                  </svg>
                </button>
              )}
              {idx < total - 1 && (
                <button
                  type="button"
                  className="nutium-carousel-arrow nutium-carousel-arrow--right"
                  onClick={() =>
                    setPostSlideMap((prev) => ({
                      ...prev,
                      [post.id]: Math.min(total - 1, idx + 1),
                    }))
                  }
                  aria-label="Próxima foto"
                >
                  <svg width="20" height="24" viewBox="0 0 20 24" fill="none">
                    <path d="M3 2L17 12L3 22V2Z" fill="#FFFFFF" />
                  </svg>
                </button>
              )}
            </div>

            {total > 1 && (
              <div className="nutium-carousel-dots">
                {post.images.map((_, dIdx) => (
                  <button
                    key={dIdx}
                    type="button"
                    className={`nutium-carousel-dot ${
                      dIdx === idx ? 'nutium-carousel-dot--active' : ''
                    }`}
                    onClick={() => setPostSlideMap((prev) => ({ ...prev, [post.id]: dIdx }))}
                  />
                ))}
              </div>
            )}

            {editingPostId === post.id ? (
              <div className="nutium-caption-box-wrap">
                {renderPostEditImagesStrip()}
                <textarea
                  className="nutium-post-caption-input"
                  rows={2}
                  maxLength={POST_CAPTION_MAX_CHARS}
                  value={editingPostCaption}
                  onChange={(e) =>
                    setEditingPostCaption(e.target.value.slice(0, POST_CAPTION_MAX_CHARS))
                  }
                />
                <div className="nutium-post-edit-bar">
                  <span className="nutium-caption-counter">
                    ({editingPostCaption.length}/{POST_CAPTION_MAX_CHARS})
                  </span>
                  <div className="nutium-delete-actions">
                    <button
                      type="button"
                      className="nutium-msg-edit-save"
                      onClick={handleSaveEditedPostCaption}
                    >
                      Salvar
                    </button>
                    <button
                      type="button"
                      className="nutium-poll-control-btn"
                      onClick={handleCancelEditPost}
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              </div>
            ) : post.caption ? (
              <p className="nutium-post-caption">{renderCaptionWithMentions(post.caption)}</p>
            ) : null}
              </>
            )}
          </article>
        </div>
        {renderCommentsModal()}
      </main>
    );
  }

  // =========================================
  // VIEW: Home (120:17) & Favoritados (120:19 / 120:20)
  // =========================================
  const now = Date.now();
  // Show ALL citizens' recent publicados (72h) in the Nutium feed so every user's post is visible to everyone
  const feedPosts = posts.filter((p) => now - p.createdAt < POST_FEED_TTL_MS);
  // Show ALL citizens' active stories (24h) in the top stories row
  const followedStories = stories.filter((s) => !s.isOwn && now - s.createdAt < STORY_TTL_MS);
  const displayedPosts = view === 'favorites' ? favoritePosts : feedPosts;

  return (
    <main className="nutium-screen">
      {renderAdmModerationBar()}

      <header className="nutium-header">
        <button
          type="button"
          className="nutium-header-icon-btn"
          onClick={() => {
            if (adminMode || isPostingSuspended) return;
            handleOpenCreatePost();
          }}
          disabled={adminMode || isPostingSuspended}
          aria-label="Criar publicado"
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
        {!adminMode && (isPostingSuspended || isChatSuspended) && (
          <div className="nutium-restriction-banner" role="alert">
            {isPostingSuspended && isChatSuspended
              ? 'Publicações, destaques e envio de mensagens estão suspensos pelo governo soberano de Traditio.'
              : isPostingSuspended
                ? 'Envio de publicados e destaques suspenso pelo governo soberano de Traditio.'
                : 'Envio de mensagens no chat suspenso pelo governo soberano de Traditio.'}
          </div>
        )}

        {view === 'home' && (
          <section className="nutium-stories-row" aria-label="Stories">
            <button
              type="button"
              className="nutium-story-bubble-btn"
              onClick={handleOpenOwnStories}
              aria-label={hasOwnStory ? 'Ver seu story' : 'Criar seu story'}
            >
              <NutiumUserAvatar
                size={78}
                activeStory={hasOwnStory}
                showAddBadge
                imageUrl={latestOwnStoryThumb}
              />
            </button>
            {followedStories.map((story) => (
              <div
                key={story.id}
                className="nutium-story-bubble-btn"
                aria-label={`Destaque de ${story.authorName}`}
              >
                <NutiumUserAvatar
                  size={78}
                  activeStory
                  imageUrl={story.photos[0]}
                />
              </div>
            ))}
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
            displayedPosts.map((post) => {
              const total = post.images.length;
              const idx = Math.min(postSlideMap[post.id] ?? 0, Math.max(0, total - 1));
              return (
                <article key={post.id} className="nutium-post-card">
                  <div className="nutium-post-head">
                    <div className="nutium-post-author">
                      <NutiumUserAvatar size={30} imageUrl={getPostAuthorPhotoUrl(post)} />
                      <span className="nutium-post-username">{post.authorName}</span>
                    </div>
                    {adminMode ? (
                      <button
                        type="button"
                        className={`nutium-adm-post-btn ${
                          post.deletedByGov ? 'nutium-adm-post-btn--restore' : ''
                        }`}
                        onClick={() => handleGovToggleDeletePost(post.id, !post.deletedByGov)}
                      >
                        {post.deletedByGov ? 'Restaurar' : 'Deletar (Gov)'}
                      </button>
                    ) : (
                      renderPostActions(post)
                    )}
                  </div>
                  {post.deletedByGov ? (
                    <div className="nutium-gov-deleted-box">
                      Esse publicado foi deletado pelo governo soberano de Traditio. Para qualquer
                      dúvida ou recorrer da decisão, abra uma solicitação.
                    </div>
                  ) : !adminMode && reportedPostIds.includes(post.id) ? (
                    <div className="nutium-reported-box" role="region" aria-label="Publicado denunciado">
                      <svg
                        className="nutium-reported-icon"
                        width="54"
                        height="54"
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
                      <p className="nutium-reported-text">
                        Este publicado foi denunciado e ocultado para você.
                      </p>
                      <button
                        type="button"
                        className="nutium-reported-show-btn"
                        onClick={() => handleUnreportPost(post.id)}
                      >
                        Remostrar
                      </button>
                    </div>
                  ) : (
                    <>
                  <div
                    className="nutium-carousel-box nutium-carousel-box--compact"
                    {...getCarouselSwipeHandlers(idx, total, (nextIdx) =>
                      setPostSlideMap((prev) => ({ ...prev, [post.id]: nextIdx })),
                    )}
                  >
                    {post.images[idx] ? (
                      <img
                        src={post.images[idx]}
                        alt={post.caption}
                        className="nutium-carousel-img"
                        draggable={false}
                      />
                    ) : (
                      <span>Imagem</span>
                    )}
                    {idx > 0 && (
                      <button
                        type="button"
                        className="nutium-carousel-arrow nutium-carousel-arrow--left"
                        onClick={() =>
                          setPostSlideMap((prev) => ({
                            ...prev,
                            [post.id]: Math.max(0, idx - 1),
                          }))
                        }
                        aria-label="Foto anterior"
                      >
                        <svg width="20" height="24" viewBox="0 0 20 24" fill="none">
                          <path d="M17 2L3 12L17 22V2Z" fill="#FFFFFF" />
                        </svg>
                      </button>
                    )}
                    {idx < total - 1 && (
                      <button
                        type="button"
                        className="nutium-carousel-arrow nutium-carousel-arrow--right"
                        onClick={() =>
                          setPostSlideMap((prev) => ({
                            ...prev,
                            [post.id]: Math.min(total - 1, idx + 1),
                          }))
                        }
                        aria-label="Próxima foto"
                      >
                        <svg width="20" height="24" viewBox="0 0 20 24" fill="none">
                          <path d="M3 2L17 12L3 22V2Z" fill="#FFFFFF" />
                        </svg>
                      </button>
                    )}
                  </div>
                  {total > 1 && (
                    <div className="nutium-carousel-dots">
                      {post.images.map((_, dIdx) => (
                        <button
                          key={dIdx}
                          type="button"
                          className={`nutium-carousel-dot ${
                            dIdx === idx ? 'nutium-carousel-dot--active' : ''
                          }`}
                          onClick={() =>
                            setPostSlideMap((prev) => ({ ...prev, [post.id]: dIdx }))
                          }
                        />
                      ))}
                    </div>
                  )}
                  {editingPostId === post.id ? (
                    <div className="nutium-caption-box-wrap">
                      {renderPostEditImagesStrip()}
                      <textarea
                        className="nutium-post-caption-input"
                        rows={2}
                        maxLength={POST_CAPTION_MAX_CHARS}
                        value={editingPostCaption}
                        onChange={(e) =>
                          setEditingPostCaption(e.target.value.slice(0, POST_CAPTION_MAX_CHARS))
                        }
                      />
                      <div className="nutium-post-edit-bar">
                        <span className="nutium-caption-counter">
                          ({editingPostCaption.length}/{POST_CAPTION_MAX_CHARS})
                        </span>
                        <div className="nutium-delete-actions">
                          <button
                            type="button"
                            className="nutium-msg-edit-save"
                            onClick={handleSaveEditedPostCaption}
                          >
                            Salvar
                          </button>
                          <button
                            type="button"
                            className="nutium-poll-control-btn"
                            onClick={handleCancelEditPost}
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : post.caption ? (
                    <p className="nutium-post-caption">{renderCaptionWithMentions(post.caption)}</p>
                  ) : null}
                  {post.topComment && <p className="nutium-post-comment">{post.topComment}</p>}
                    </>
                  )}
                </article>
              );
            })
          )}
        </section>
      </div>
      {renderCommentsModal()}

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
