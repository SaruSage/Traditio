import {
  doc,
  onSnapshot,
  runTransaction,
  type Unsubscribe,
} from 'firebase/firestore';
import { Chess, type Square } from 'chess.js';
import { db, ensureFirebaseAuth } from '../lib/firebase';
import { logFirestoreRead, logFirestoreWrite } from './firestoreGuard';
import { calculateChessMoveScore } from './chessScoring';
import {
  createFeverGame,
  isFeverSquare,
  mountFeverPiece as mountPiece,
  moveFeverPiece as movePiece,
  parseFeverGame,
  unmountFeverPiece as unmountPiece,
  type FeverColor,
  type FeverGameState,
  type FeverPieceType,
  type FeverSquare,
} from './febrilChess';

export type ChessRoomStatus = 'waiting' | 'active' | 'finished';
export type ChessColor = 'w' | 'b';
export type ChessMode = 'classic' | 'fever';

export interface ChessPlayerProfile {
  name: string;
  photoUrl?: string;
}

export interface ChessPlayer extends ChessPlayerProfile {
  score: number;
  payoutClaimed: boolean;
}

export interface ChessRoom {
  hostUid: string;
  guestUid: string | null;
  hostProfile: ChessPlayer;
  guestProfile: ChessPlayer | null;
  mode: ChessMode;
  feverState: FeverGameState | null;
  fen: string;
  status: ChessRoomStatus;
  winner: ChessColor | null;
  lastMove: { from: string; to: string } | null;
  moveCount: number;
  updatedAt: number;
}

export interface ChessPayoutResult {
  amount: number;
  bankBalance: number;
  entry: {
    id: string;
    type: 'received';
    amount: number;
    counterparty: string;
    createdAt: string;
  };
  credited: boolean;
}

const ROOM_CODE_CHARACTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_LENGTH = 6;
function createRoomCode(): string {
  const randomValues = new Uint32Array(ROOM_CODE_LENGTH);
  crypto.getRandomValues(randomValues);
  return Array.from(
    randomValues,
    (value) => ROOM_CODE_CHARACTERS[value % ROOM_CODE_CHARACTERS.length],
  ).join('');
}

function roomRef(code: string) {
  return doc(db, 'chess_rooms', code);
}

function isSquare(value: unknown): value is Square {
  return typeof value === 'string' && /^[a-h][1-8]$/.test(value);
}

function isLastMove(value: unknown): value is ChessRoom['lastMove'] {
  return value === null || (
    typeof value === 'object' &&
    value !== null &&
    'from' in value &&
    'to' in value &&
    typeof value.from === 'string' &&
    typeof value.to === 'string' &&
    (isSquare(value.from) || isFeverSquare(value.from)) &&
    (isSquare(value.to) || isFeverSquare(value.to))
  );
}

function parsePlayer(value: unknown): ChessPlayer | null {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('name' in value) ||
    typeof value.name !== 'string' ||
    !('score' in value) ||
    typeof value.score !== 'number' ||
    !Number.isFinite(value.score) ||
    value.score < 0 ||
    !('payoutClaimed' in value) ||
    typeof value.payoutClaimed !== 'boolean'
  ) {
    return null;
  }

  const photoUrl = 'photoUrl' in value ? value.photoUrl : undefined;
  if (photoUrl !== undefined && (typeof photoUrl !== 'string' || photoUrl.length > 250_000)) {
    return null;
  }

  return {
    name: value.name,
    ...(typeof photoUrl === 'string' ? { photoUrl } : {}),
    score: value.score,
    payoutClaimed: value.payoutClaimed,
  };
}

function createPlayer(profile: ChessPlayerProfile): ChessPlayer {
  const name = profile.name.trim().slice(0, 80) || 'Jogador';
  const photoUrl = profile.photoUrl?.trim();
  return {
    name,
    ...(photoUrl && photoUrl.length <= 250_000 ? { photoUrl } : {}),
    score: 0,
    payoutClaimed: false,
  };
}

function parseRoom(data: Record<string, unknown>): ChessRoom | null {
  const hostProfile = parsePlayer(data.hostProfile);
  const guestProfile = data.guestProfile === null ? null : parsePlayer(data.guestProfile);
  const mode = data.mode === undefined ? 'classic' : data.mode;
  const feverState = mode === 'fever' ? parseFeverGame(data.feverState) : null;
  if (
    typeof data.hostUid !== 'string' ||
    !(typeof data.guestUid === 'string' || data.guestUid === null) ||
    !hostProfile ||
    !(data.guestProfile === null || guestProfile) ||
    (data.guestUid === null) !== (guestProfile === null) ||
    (mode !== 'classic' && mode !== 'fever') ||
    (mode === 'fever' && !feverState) ||
    (mode === 'classic' && data.feverState != null) ||
    typeof data.fen !== 'string' ||
    (data.status !== 'waiting' && data.status !== 'active' && data.status !== 'finished') ||
    !(data.winner === 'w' || data.winner === 'b' || data.winner === null) ||
    !isLastMove(data.lastMove) ||
    typeof data.moveCount !== 'number' ||
    typeof data.updatedAt !== 'number'
  ) {
    return null;
  }

  try {
    new Chess(data.fen);
  } catch {
    return null;
  }

  return {
    hostUid: data.hostUid,
    guestUid: data.guestUid,
    hostProfile,
    guestProfile,
    mode,
    feverState,
    fen: data.fen,
    status: data.status,
    winner: data.winner,
    lastMove: data.lastMove,
    moveCount: data.moveCount,
    updatedAt: data.updatedAt,
  };
}

export async function createChessRoom(
  profile: ChessPlayerProfile,
  mode: ChessMode = 'classic',
): Promise<{ code: string; uid: string }> {
  const user = await ensureFirebaseAuth();
  if (!user) throw new Error('AUTH_REQUIRED');

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = createRoomCode();
    const ref = roomRef(code);
    try {
      await runTransaction(db, async (transaction) => {
        const existing = await transaction.get(ref);
        if (existing.exists()) throw new Error('ROOM_CODE_COLLISION');
        const room: ChessRoom = {
          hostUid: user.uid,
          guestUid: null,
          hostProfile: createPlayer(profile),
          guestProfile: null,
          mode,
          feverState: mode === 'fever' ? createFeverGame() : null,
          fen: new Chess().fen(),
          status: 'waiting',
          winner: null,
          lastMove: null,
          moveCount: 0,
          updatedAt: Date.now(),
        };
        transaction.set(ref, room);
      });
      logFirestoreWrite(`chess_rooms/${code} (create)`);
      return { code, uid: user.uid };
    } catch (error) {
      if (error instanceof Error && error.message === 'ROOM_CODE_COLLISION') continue;
      throw error;
    }
  }

  throw new Error('ROOM_CODE_UNAVAILABLE');
}

export async function joinChessRoom(code: string, profile: ChessPlayerProfile): Promise<string> {
  const user = await ensureFirebaseAuth();
  if (!user) throw new Error('AUTH_REQUIRED');

  const ref = roomRef(code);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error('ROOM_NOT_FOUND');
    const room = parseRoom(snapshot.data());
    if (!room) throw new Error('ROOM_INVALID');
    if (room.hostUid === user.uid || room.guestUid === user.uid) return;
    if (room.status !== 'waiting' || room.guestUid !== null) {
      throw new Error('ROOM_FULL');
    }
    transaction.update(ref, {
      guestUid: user.uid,
      guestProfile: createPlayer(profile),
      status: 'active',
      updatedAt: Date.now(),
    });
  });
  logFirestoreWrite(`chess_rooms/${code} (join)`);
  return user.uid;
}

export async function makeChessMove(
  code: string,
  uid: string,
  from: Square,
  to: Square,
  promotion: 'q' | 'r' | 'b' | 'n' = 'q',
): Promise<void> {
  const ref = roomRef(code);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error('ROOM_NOT_FOUND');
    const room = parseRoom(snapshot.data());
    if (!room) throw new Error('ROOM_INVALID');
    if (room.status !== 'active') throw new Error('GAME_NOT_ACTIVE');
    if (room.mode !== 'classic') throw new Error('WRONG_GAME_MODE');

    const game = new Chess(room.fen);
    const movingColor = game.turn();
    const activeUid = movingColor === 'w' ? room.hostUid : room.guestUid;
    if (activeUid !== uid) throw new Error('NOT_YOUR_TURN');

    const move = game.move({ from, to, promotion });
    const earnedPoints = calculateChessMoveScore(
      move.captured ? [move.captured] : [],
      game.isCheck(),
      game.isCheckmate(),
    );
    const winner = game.isCheckmate() ? (game.turn() === 'w' ? 'b' : 'w') : null;
    const movingProfile = movingColor === 'w' ? room.hostProfile : room.guestProfile;
    if (!movingProfile) throw new Error('ROOM_INVALID');
    transaction.update(ref, {
      [movingColor === 'w' ? 'hostProfile.score' : 'guestProfile.score']:
        movingProfile.score + earnedPoints,
      fen: game.fen(),
      status: game.isGameOver() ? 'finished' : 'active',
      winner,
      lastMove: { from: move.from, to: move.to },
      moveCount: room.moveCount + 1,
      updatedAt: Date.now(),
    });
  });
  logFirestoreWrite(`chess_rooms/${code} (move)`);
}

function currentFeverPlayer(room: ChessRoom, uid: string): FeverColor {
  const color = room.moveCount % 2 === 0 ? 'w' : 'b';
  const activeUid = color === 'w' ? room.hostUid : room.guestUid;
  if (activeUid !== uid) throw new Error('NOT_YOUR_TURN');
  return color;
}

async function updateFeverRoom(
  code: string,
  uid: string,
  update: (state: FeverGameState) => FeverGameState,
): Promise<void> {
  const ref = roomRef(code);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error('ROOM_NOT_FOUND');
    const room = parseRoom(snapshot.data());
    if (!room) throw new Error('ROOM_INVALID');
    if (room.status !== 'active') throw new Error('GAME_NOT_ACTIVE');
    if (room.mode !== 'fever' || !room.feverState) throw new Error('WRONG_GAME_MODE');
    const color = currentFeverPlayer(room, uid);
    if (room.feverState.turn !== color) throw new Error('ROOM_INVALID');
    transaction.update(ref, {
      feverState: update(room.feverState),
      updatedAt: Date.now(),
    });
  });
  logFirestoreWrite(`chess_rooms/${code} (febril action)`);
}

export async function mountChessPiece(
  code: string,
  uid: string,
  riderId: string,
  carrierId: string,
): Promise<void> {
  await updateFeverRoom(code, uid, (state) => mountPiece(state, riderId, carrierId));
}

export async function unmountChessPiece(
  code: string,
  uid: string,
  riderId: string,
  destination: FeverSquare,
): Promise<void> {
  await updateFeverRoom(code, uid, (state) => unmountPiece(state, riderId, destination));
}

export async function makeFeverChessMove(
  code: string,
  uid: string,
  pieceId: string,
  from: FeverSquare,
  to: FeverSquare,
  promotion: FeverPieceType = 'q',
  useFrenzy = false,
): Promise<void> {
  const ref = roomRef(code);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error('ROOM_NOT_FOUND');
    const room = parseRoom(snapshot.data());
    if (!room) throw new Error('ROOM_INVALID');
    if (room.status !== 'active') throw new Error('GAME_NOT_ACTIVE');
    if (room.mode !== 'fever' || !room.feverState) throw new Error('WRONG_GAME_MODE');
    const color = currentFeverPlayer(room, uid);
    if (room.feverState.turn !== color) throw new Error('ROOM_INVALID');

    const result = movePiece(
      room.feverState,
      pieceId,
      from,
      to,
      promotion,
      useFrenzy,
      code,
    );
    const earnedPoints = calculateChessMoveScore(
      result.capturedTypes,
      result.gaveCheck,
      result.checkmate,
    );
    const movingProfile = color === 'w' ? room.hostProfile : room.guestProfile;
    if (!movingProfile) throw new Error('ROOM_INVALID');
    transaction.update(ref, {
      [color === 'w' ? 'hostProfile.score' : 'guestProfile.score']:
        movingProfile.score + earnedPoints,
      feverState: result.state,
      status: result.winner || result.state.draw ? 'finished' : 'active',
      winner: result.winner,
      lastMove: { from, to },
      moveCount: room.moveCount + 1,
      updatedAt: Date.now(),
    });
  });
  logFirestoreWrite(`chess_rooms/${code} (febril move)`);
}

export async function settleChessPayout(
  code: string,
  uid: string,
  citizenId: string,
): Promise<ChessPayoutResult> {
  const user = await ensureFirebaseAuth();
  if (!user || user.uid !== uid) throw new Error('AUTH_REQUIRED');
  if (!citizenId) throw new Error('PROFILE_REQUIRED');

  const gameRef = roomRef(code);
  const citizenRef = doc(db, 'citizens', citizenId);
  logFirestoreRead(`chess_rooms/${code} + citizens/${citizenId} (payout tx)`);
  const result = await runTransaction(db, async (transaction) => {
    const gameSnapshot = await transaction.get(gameRef);
    const citizenSnapshot = await transaction.get(citizenRef);
    if (!gameSnapshot.exists()) throw new Error('ROOM_NOT_FOUND');
    const room = parseRoom(gameSnapshot.data());
    if (!room) throw new Error('ROOM_INVALID');
    if (room.status !== 'finished') throw new Error('GAME_NOT_FINISHED');

    const isHost = room.hostUid === uid;
    if (!isHost && room.guestUid !== uid) throw new Error('NOT_A_PLAYER');
    const player = isHost ? room.hostProfile : room.guestProfile;
    if (!player) throw new Error('ROOM_INVALID');

    const citizenData = citizenSnapshot.exists() ? citizenSnapshot.data() : {};
    const bankBalance = typeof citizenData.bankBalance === 'number' ? citizenData.bankBalance : 0;
    const bankTransactions = Array.isArray(citizenData.bankTransactions)
      ? citizenData.bankTransactions
      : [];
    const entry = {
      id: `chess-payout-${code}-${uid}`,
      type: 'received' as const,
      amount: player.score,
      counterparty: `Xadrez com amigo (sala ${code})`,
      createdAt: new Date().toLocaleString('pt-BR'),
    };
    const alreadyCredited = bankTransactions.some(
      (transactionEntry: unknown) =>
        typeof transactionEntry === 'object' &&
        transactionEntry !== null &&
        'id' in transactionEntry &&
        transactionEntry.id === entry.id,
    );
    const credited = !player.payoutClaimed && !alreadyCredited && player.score > 0;
    const nextBalance = credited
      ? Math.round((bankBalance + player.score) * 100) / 100
      : bankBalance;

    if (!player.payoutClaimed) {
      const profileField = isHost ? 'hostProfile' : 'guestProfile';
      transaction.update(gameRef, { [`${profileField}.payoutClaimed`]: true });
      if (credited) {
        transaction.set(
          citizenRef,
          {
            bankBalance: nextBalance,
            bankTransactions: [entry, ...bankTransactions].slice(0, 200),
            updatedAt: Date.now(),
          },
          { merge: true },
        );
      }
    }

    return {
      amount: player.score,
      bankBalance: nextBalance,
      entry,
      credited,
    };
  });
  logFirestoreWrite(`chess_rooms/${code} + citizens/${citizenId} (payout)`);
  return result;
}

export function subscribeToChessRoom(
  code: string,
  onRoom: (room: ChessRoom | null) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  logFirestoreRead(`chess_rooms/${code} (snapshot)`);
  return onSnapshot(
    roomRef(code),
    (snapshot) => {
      if (!snapshot.exists()) {
        onRoom(null);
        return;
      }
      const room = parseRoom(snapshot.data());
      if (!room) {
        onError(new Error('ROOM_INVALID'));
        return;
      }
      onRoom(room);
    },
    (error) => onError(error),
  );
}
