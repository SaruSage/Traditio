import {
  doc,
  getDoc,
  onSnapshot,
  runTransaction,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, ensureFirebaseAuth } from '../lib/firebase';
import {
  createInitialGameState,
  serializeBoard,
  type CastlingRights,
  type ChessScoreBreakdown,
  type ChessVariant,
  type PieceColor,
  type PieceType,
} from '../utils/chessEngine';

export interface ChessPlayerInfo {
  userId: string;
  name: string;
  photoUrl: string | null;
  score: number;
}

export interface ChessLastMoveRecord {
  moveNumber: number;
  by: PieceColor;
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
  pieceCode: string; // e.g. 'wp', 'bn', 'wn:b'
  capturedCode: string | null;
  capturedRow: number | null;
  capturedCol: number | null;
  promotion: PieceType | null;
  isCastling: 'K' | 'Q' | null;
  isEnPassant: boolean;
  isMount?: boolean;
  ejectedCode?: string | null;
  ejectedRow?: number | null;
  ejectedCol?: number | null;
  gaveCheck: boolean;
  gaveCheckmate: boolean;
  score: ChessScoreBreakdown;
}

export interface ChessRoomData {
  code: string;
  variant?: ChessVariant;
  status: 'waiting' | 'playing' | 'finished';
  createdAt: number;
  updatedAt: number;
  hostColor: PieceColor;
  white: ChessPlayerInfo | null;
  black: ChessPlayerInfo | null;
  boardFlat: string[];
  turn: PieceColor;
  castling: CastlingRights;
  enPassantRow: number | null;
  enPassantCol: number | null;
  moveCount: number;
  lastMove: ChessLastMoveRecord | null;
  winner: PieceColor | 'draw' | null;
  endReason: 'checkmate' | 'stalemate' | 'draw' | 'resign' | null;
  rematchBy: PieceColor | null;
}

export interface OpenChessRoomSummary {
  code: string;
  variant?: ChessVariant;
  hostName: string;
  hostPhotoUrl: string | null;
  hostColor: PieceColor;
  createdAt: number;
}

const OPEN_ROOMS_DOC_ID = 'chess_open_rooms_v1';
const ROOM_TTL_MS = 30 * 60 * 1000; // 30 minutes
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function roomDocRef(code: string) {
  return doc(db, 'app_state', `chess_room_${code.toUpperCase()}`);
}

function openRoomsDocRef() {
  return doc(db, 'app_state', OPEN_ROOMS_DOC_ID);
}

function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

async function upsertOpenRoomIndex(entry: OpenChessRoomSummary): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const ref = openRoomsDocRef();
      const snap = await tx.get(ref);
      const now = Date.now();
      const prev: OpenChessRoomSummary[] = Array.isArray(snap.data()?.rooms)
        ? (snap.data()?.rooms as OpenChessRoomSummary[])
        : [];
      const filtered = prev.filter(
        (r) => r && r.code !== entry.code && now - (r.createdAt || 0) < ROOM_TTL_MS,
      );
      tx.set(ref, { rooms: [entry, ...filtered].slice(0, 12), updatedAt: now });
    });
  } catch {
    // Non-fatal: direct room code entry still works
  }
}

async function removeFromOpenRoomIndex(code: string): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const ref = openRoomsDocRef();
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const now = Date.now();
      const prev: OpenChessRoomSummary[] = Array.isArray(snap.data()?.rooms)
        ? (snap.data()?.rooms as OpenChessRoomSummary[])
        : [];
      const filtered = prev.filter(
        (r) => r && r.code !== code.toUpperCase() && now - (r.createdAt || 0) < ROOM_TTL_MS,
      );
      tx.set(ref, { rooms: filtered, updatedAt: now });
    });
  } catch {
    // Non-fatal
  }
}

export async function createChessRoom(
  player: { userId: string; name: string; photoUrl: string | null },
  preferredColor: PieceColor | 'random',
  variant: ChessVariant = 'convencional',
): Promise<{ code: string; myColor: PieceColor }> {
  const user = await ensureFirebaseAuth();
  if (!user) {
    throw new Error('Sem conexão com o servidor. Verifique sua internet e tente novamente.');
  }

  const hostColor: PieceColor =
    preferredColor === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : preferredColor;

  let code = generateRoomCode();
  for (let attempt = 0; attempt < 5; attempt++) {
    const existing = await getDoc(roomDocRef(code));
    if (!existing.exists()) break;
    const data = existing.data() as Partial<ChessRoomData> | undefined;
    if (!data?.updatedAt || Date.now() - data.updatedAt > ROOM_TTL_MS) break;
    code = generateRoomCode();
  }

  const initial = createInitialGameState(variant);
  const now = Date.now();
  const playerInfo: ChessPlayerInfo = {
    userId: player.userId,
    name: player.name,
    photoUrl: player.photoUrl ?? null,
    score: 0,
  };

  const room: ChessRoomData = {
    code,
    variant,
    status: 'waiting',
    createdAt: now,
    updatedAt: now,
    hostColor,
    white: hostColor === 'w' ? playerInfo : null,
    black: hostColor === 'b' ? playerInfo : null,
    boardFlat: serializeBoard(initial.board),
    turn: 'w',
    castling: initial.castling,
    enPassantRow: null,
    enPassantCol: null,
    moveCount: 0,
    lastMove: null,
    winner: null,
    endReason: null,
    rematchBy: null,
  };

  await setDoc(roomDocRef(code), room);
  await upsertOpenRoomIndex({
    code,
    variant,
    hostName: player.name,
    hostPhotoUrl: player.photoUrl ?? null,
    hostColor,
    createdAt: now,
  });

  return { code, myColor: hostColor };
}

export async function joinChessRoom(
  rawCode: string,
  player: { userId: string; name: string; photoUrl: string | null },
): Promise<{ code: string; myColor: PieceColor }> {
  const user = await ensureFirebaseAuth();
  if (!user) {
    throw new Error('Sem conexão com o servidor. Verifique sua internet e tente novamente.');
  }

  const code = rawCode.trim().toUpperCase();
  if (code.length !== 4) {
    throw new Error('Digite um código de sala válido com 4 caracteres.');
  }

  let assignedColor: PieceColor = 'b';

  await runTransaction(db, async (tx) => {
    const ref = roomDocRef(code);
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      throw new Error('Sala não encontrada. Confira o código com seu amigo.');
    }

    const room = snap.data() as ChessRoomData;

    // Rejoin if same userId already in this room
    if (room.white?.userId === player.userId) {
      assignedColor = 'w';
      return;
    }
    if (room.black?.userId === player.userId) {
      assignedColor = 'b';
      return;
    }

    if (room.status !== 'waiting') {
      throw new Error('Esta sala já está cheia ou encerrada.');
    }

    const guestInfo: ChessPlayerInfo = {
      userId: player.userId,
      name: player.name,
      photoUrl: player.photoUrl ?? null,
      score: 0,
    };

    if (!room.white) {
      assignedColor = 'w';
      tx.update(ref, {
        white: guestInfo,
        status: 'playing',
        updatedAt: Date.now(),
      });
    } else if (!room.black) {
      assignedColor = 'b';
      tx.update(ref, {
        black: guestInfo,
        status: 'playing',
        updatedAt: Date.now(),
      });
    } else {
      throw new Error('Esta sala já possui dois jogadores.');
    }
  });

  await removeFromOpenRoomIndex(code);
  return { code, myColor: assignedColor };
}

export function subscribeChessRoom(
  code: string,
  onData: (room: ChessRoomData | null) => void,
): Unsubscribe {
  let unsub: Unsubscribe | null = null;
  let cancelled = false;

  void ensureFirebaseAuth().then(() => {
    if (cancelled) return;
    unsub = onSnapshot(
      roomDocRef(code),
      (snap) => {
        if (!snap.exists()) {
          onData(null);
          return;
        }
        onData(snap.data() as ChessRoomData);
      },
      () => {
        // Keep last state on transient network hiccup
      },
    );
  });

  return () => {
    cancelled = true;
    unsub?.();
  };
}

export function subscribeOpenChessRooms(
  onData: (rooms: OpenChessRoomSummary[]) => void,
): Unsubscribe {
  let unsub: Unsubscribe | null = null;
  let cancelled = false;

  void ensureFirebaseAuth().then(() => {
    if (cancelled) return;
    unsub = onSnapshot(
      openRoomsDocRef(),
      (snap) => {
        const now = Date.now();
        const raw: OpenChessRoomSummary[] = Array.isArray(snap.data()?.rooms)
          ? (snap.data()?.rooms as OpenChessRoomSummary[])
          : [];
        onData(raw.filter((r) => r && now - (r.createdAt || 0) < ROOM_TTL_MS));
      },
      () => {
        onData([]);
      },
    );
  });

  return () => {
    cancelled = true;
    unsub?.();
  };
}

export async function submitChessMove(
  code: string,
  patch: {
    boardFlat: string[];
    turn: PieceColor;
    castling: CastlingRights;
    enPassantRow: number | null;
    enPassantCol: number | null;
    moveCount: number;
    lastMove: ChessLastMoveRecord;
    moverColor: PieceColor;
    newMoverScore: number;
    status: 'playing' | 'finished';
    winner: PieceColor | 'draw' | null;
    endReason: 'checkmate' | 'stalemate' | 'draw' | 'resign' | null;
  },
): Promise<void> {
  const scoreField = patch.moverColor === 'w' ? 'white.score' : 'black.score';
  await updateDoc(roomDocRef(code), {
    boardFlat: patch.boardFlat,
    turn: patch.turn,
    castling: patch.castling,
    enPassantRow: patch.enPassantRow,
    enPassantCol: patch.enPassantCol,
    moveCount: patch.moveCount,
    lastMove: patch.lastMove,
    [scoreField]: patch.newMoverScore,
    status: patch.status,
    winner: patch.winner,
    endReason: patch.endReason,
    updatedAt: Date.now(),
  });
}

export async function resignChessGame(code: string, resigningColor: PieceColor): Promise<void> {
  const winner: PieceColor = resigningColor === 'w' ? 'b' : 'w';
  await updateDoc(roomDocRef(code), {
    status: 'finished',
    winner,
    endReason: 'resign',
    updatedAt: Date.now(),
  });
}

export async function requestOrAcceptRematch(
  code: string,
  myColor: PieceColor,
): Promise<void> {
  await runTransaction(db, async (tx) => {
    const ref = roomDocRef(code);
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const room = snap.data() as ChessRoomData;

    if (room.rematchBy && room.rematchBy !== myColor) {
      // Both players agreed! Reset board and scores in the same room
      const variant = room.variant ?? 'convencional';
      const initial = createInitialGameState(variant);
      tx.update(ref, {
        status: 'playing',
        variant,
        boardFlat: serializeBoard(initial.board),
        turn: 'w',
        castling: initial.castling,
        enPassantRow: null,
        enPassantCol: null,
        moveCount: 0,
        lastMove: null,
        winner: null,
        endReason: null,
        rematchBy: null,
        'white.score': 0,
        'black.score': 0,
        updatedAt: Date.now(),
      });
    } else {
      tx.update(ref, {
        rematchBy: myColor,
        updatedAt: Date.now(),
      });
    }
  });
}

export async function cancelWaitingRoom(code: string): Promise<void> {
  await removeFromOpenRoomIndex(code);
  try {
    await updateDoc(roomDocRef(code), {
      status: 'finished',
      endReason: 'resign',
      updatedAt: Date.now(),
    });
  } catch {
    // Ignore if already deleted
  }
}
