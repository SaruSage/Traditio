export type FeverColor = 'w' | 'b';
export type FeverPieceType = 'k' | 'q' | 'r' | 'b' | 'n' | 'p';
export type FeverSquare = `${'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h' | 'i' | 'j'}${number}`;

export interface FeverPiece {
  id: string;
  type: FeverPieceType;
  color: FeverColor;
  square: FeverSquare | null;
  mountedOn: string | null;
  frenzyReadyAt?: number;
  convertedPawnSquares?: FeverSquare[];
}

export interface FeverRedSquare {
  square: FeverSquare;
  owner: FeverColor;
}

export interface FeverGameState {
  pieces: FeverPiece[];
  turn: FeverColor;
  movesByColor: Record<FeverColor, number>;
  lockedPieceIds: string[];
  redSquares: FeverRedSquare[];
  draw: boolean;
}

export interface FeverMove {
  from: FeverSquare;
  to: FeverSquare;
  useFrenzy: boolean;
}

export interface FeverMoveResult {
  state: FeverGameState;
  winner: FeverColor | null;
  capturedTypes: FeverPieceType[];
  gaveCheck: boolean;
  checkmate: boolean;
}

const FILES = 'abcdefghij';
const PIECE_TYPES = new Set<FeverPieceType>(['k', 'q', 'r', 'b', 'n', 'p']);
const MAJOR_PIECES: FeverPieceType[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
const PIECE_DIRECTIONS: Record<'q' | 'r' | 'b', Array<[number, number]>> = {
  q: [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
};
const KNIGHT_STEPS: Array<[number, number]> = [
  [1, 2], [2, 1], [2, -1], [1, -2],
  [-1, -2], [-2, -1], [-2, 1], [-1, 2],
];
const FRENZY_STEPS: Array<[number, number]> = [
  [1, 3], [3, 1], [3, -1], [1, -3],
  [-1, -3], [-3, -1], [-3, 1], [-1, 3],
];

function otherColor(color: FeverColor): FeverColor {
  return color === 'w' ? 'b' : 'w';
}

function coordinates(square: FeverSquare): { file: number; rank: number } {
  return { file: FILES.indexOf(square[0]), rank: Number(square.slice(1)) };
}

function makeSquare(file: number, rank: number): FeverSquare | null {
  if (file < 0 || file >= FILES.length || rank < 1 || rank > 14) return null;
  return `${FILES[file]}${rank}` as FeverSquare;
}

export function isFeverSquare(value: unknown): value is FeverSquare {
  return typeof value === 'string' && /^[a-j](?:1[0-4]|[1-9])$/.test(value);
}

export function isFeverPromotionSquare(
  piece: Pick<FeverPiece, 'type' | 'color'>,
  square: FeverSquare,
): boolean {
  return piece.type === 'p' && coordinates(square).rank === (piece.color === 'w' ? 14 : 1);
}

export function createFeverGame(): FeverGameState {
  const pieces: FeverPiece[] = [];
  const backRankFiles = Array.from({ length: 8 }, (_, index) => index + 1);
  for (const color of ['b', 'w'] as const) {
    const backRank = color === 'w' ? 1 : 14;
    const pawnRank = color === 'w' ? 2 : 13;
    for (let index = 0; index < backRankFiles.length; index += 1) {
      const file = backRankFiles[index];
      const square = makeSquare(file, backRank);
      if (!square) throw new Error('INVALID_FEBRIL_SETUP');
      pieces.push({
        id: `${color}-${MAJOR_PIECES[index]}-${file}`,
        type: MAJOR_PIECES[index],
        color,
        square,
        mountedOn: null,
      });
    }
    for (const file of backRankFiles) {
      const square = makeSquare(file, pawnRank);
      if (!square) throw new Error('INVALID_FEBRIL_SETUP');
      pieces.push({
        id: `${color}-p-${file}`,
        type: 'p',
        color,
        square,
        mountedOn: null,
      });
    }
  }

  return {
    pieces,
    turn: 'w',
    movesByColor: { w: 0, b: 0 },
    lockedPieceIds: [],
    redSquares: [],
    draw: false,
  };
}

export function parseFeverGame(value: unknown): FeverGameState | null {
  if (typeof value !== 'object' || value === null) return null;
  const data = value as Record<string, unknown>;
  if (
    !Array.isArray(data.pieces) ||
    data.pieces.length > 40 ||
    (data.turn !== 'w' && data.turn !== 'b') ||
    typeof data.movesByColor !== 'object' ||
    data.movesByColor === null ||
    !Number.isSafeInteger((data.movesByColor as Record<string, unknown>).w) ||
    !Number.isSafeInteger((data.movesByColor as Record<string, unknown>).b) ||
    (data.movesByColor as Record<string, number>).w < 0 ||
    (data.movesByColor as Record<string, number>).b < 0 ||
    !Array.isArray(data.lockedPieceIds) ||
    !Array.isArray(data.redSquares) ||
    data.redSquares.length > 500 ||
    typeof data.draw !== 'boolean'
  ) {
    return null;
  }

  const pieces: FeverPiece[] = [];
  const ids = new Set<string>();
  const occupiedSquares = new Set<string>();
  for (const valuePiece of data.pieces) {
    if (typeof valuePiece !== 'object' || valuePiece === null) return null;
    const piece = valuePiece as Record<string, unknown>;
    if (
      typeof piece.id !== 'string' ||
      !/^[wb]-[a-z0-9-]{1,30}$/.test(piece.id) ||
      ids.has(piece.id) ||
      typeof piece.type !== 'string' ||
      !PIECE_TYPES.has(piece.type as FeverPieceType) ||
      (piece.color !== 'w' && piece.color !== 'b') ||
      !(piece.square === null || isFeverSquare(piece.square)) ||
      !(piece.mountedOn === null || typeof piece.mountedOn === 'string')
    ) {
      return null;
    }
    if (piece.square !== null) {
      if (piece.mountedOn !== null || occupiedSquares.has(piece.square)) return null;
      occupiedSquares.add(piece.square);
    } else if (piece.mountedOn === null) {
      return null;
    }
    if (
      piece.frenzyReadyAt !== undefined &&
      (!Number.isSafeInteger(piece.frenzyReadyAt) || (piece.frenzyReadyAt as number) < 1)
    ) {
      return null;
    }
    if (
      piece.convertedPawnSquares !== undefined &&
      (!Array.isArray(piece.convertedPawnSquares) ||
        piece.convertedPawnSquares.length > 20 ||
        piece.convertedPawnSquares.some((square) => !isFeverSquare(square)) ||
        piece.type !== 'b')
    ) {
      return null;
    }
    ids.add(piece.id);
    pieces.push({
      id: piece.id,
      type: piece.type as FeverPieceType,
      color: piece.color,
      square: piece.square as FeverSquare | null,
      mountedOn: piece.mountedOn as string | null,
      ...(typeof piece.frenzyReadyAt === 'number' ? { frenzyReadyAt: piece.frenzyReadyAt } : {}),
      ...(Array.isArray(piece.convertedPawnSquares)
        ? { convertedPawnSquares: piece.convertedPawnSquares as FeverSquare[] }
        : {}),
    });
  }

  for (const piece of pieces) {
    if (piece.mountedOn) {
      const carrier = pieces.find((candidate) => candidate.id === piece.mountedOn);
      if (
        !carrier ||
        (carrier.type !== 'r' && carrier.type !== 'n') ||
        carrier.color !== piece.color ||
        carrier.square === null ||
        pieces.filter((candidate) => candidate.mountedOn === carrier.id).length > 1 ||
        !['k', 'q', 'b'].includes(piece.type)
      ) {
        return null;
      }
    }
  }

  const redSquares: FeverRedSquare[] = [];
  for (const redSquare of data.redSquares) {
    if (
      typeof redSquare !== 'object' ||
      redSquare === null ||
      !isFeverSquare((redSquare as Record<string, unknown>).square) ||
      ((redSquare as Record<string, unknown>).owner !== 'w' &&
        (redSquare as Record<string, unknown>).owner !== 'b')
    ) {
      return null;
    }
    redSquares.push({
      square: (redSquare as FeverRedSquare).square,
      owner: (redSquare as FeverRedSquare).owner,
    });
  }

  const lockedPieceIds = data.lockedPieceIds.filter((id): id is string => typeof id === 'string');
  if (
    lockedPieceIds.length !== data.lockedPieceIds.length ||
    lockedPieceIds.some((id) => !ids.has(id))
  ) {
    return null;
  }

  return {
    pieces,
    turn: data.turn,
    movesByColor: {
      w: (data.movesByColor as Record<string, number>).w,
      b: (data.movesByColor as Record<string, number>).b,
    },
    lockedPieceIds,
    redSquares,
    draw: data.draw,
  };
}

function activePieceAt(state: FeverGameState, square: FeverSquare): FeverPiece | undefined {
  return state.pieces.find((piece) => piece.square === square && piece.mountedOn === null);
}

function mountedPiece(state: FeverGameState, carrierId: string): FeverPiece | undefined {
  return state.pieces.find((piece) => piece.mountedOn === carrierId);
}

function addStepMoves(
  state: FeverGameState,
  piece: FeverPiece,
  moves: FeverMove[],
  steps: Array<[number, number]>,
  useFrenzy = false,
): void {
  if (!piece.square) return;
  const { file, rank } = coordinates(piece.square);
  for (const [fileStep, rankStep] of steps) {
    const square = makeSquare(file + fileStep, rank + rankStep);
    if (!square) continue;
    const target = activePieceAt(state, square);
    if (!target || target.color !== piece.color) {
      moves.push({ from: piece.square, to: square, useFrenzy });
    }
  }
}

function pseudoMoves(state: FeverGameState, piece: FeverPiece): FeverMove[] {
  if (!piece.square || piece.mountedOn || piece.color !== state.turn) return [];
  const { file, rank } = coordinates(piece.square);
  const moves: FeverMove[] = [];

  if (piece.type === 'n') {
    addStepMoves(state, piece, moves, KNIGHT_STEPS);
    if (piece.frenzyReadyAt === state.movesByColor[piece.color] + 1) {
      addStepMoves(state, piece, moves, FRENZY_STEPS, true);
    }
    return moves;
  }
  if (piece.type === 'k') {
    addStepMoves(
      state,
      piece,
      moves,
      PIECE_DIRECTIONS.q.flatMap(([fileStep, rankStep]) => [
        [fileStep, rankStep],
      ]),
    );
    return moves;
  }
  if (piece.type === 'p') {
    const direction = piece.color === 'w' ? 1 : -1;
    const oneStep = makeSquare(file, rank + direction);
    if (oneStep && !activePieceAt(state, oneStep)) {
      moves.push({ from: piece.square, to: oneStep, useFrenzy: false });
      const startRank = piece.color === 'w' ? 2 : 13;
      const twoStep = makeSquare(file, rank + direction * 2);
      if (rank === startRank && twoStep && !activePieceAt(state, twoStep)) {
        moves.push({ from: piece.square, to: twoStep, useFrenzy: false });
      }
    }
    for (const fileStep of [-1, 1]) {
      const square = makeSquare(file + fileStep, rank + direction);
      const target = square ? activePieceAt(state, square) : undefined;
      if (square && target && target.color !== piece.color) {
        moves.push({ from: piece.square, to: square, useFrenzy: false });
      }
    }
    return moves;
  }

  const directions = piece.type === 'q' ? PIECE_DIRECTIONS.q : PIECE_DIRECTIONS[piece.type];
  for (const [fileStep, rankStep] of directions) {
    for (let distance = 1; ; distance += 1) {
      const square = makeSquare(file + fileStep * distance, rank + rankStep * distance);
      if (!square) break;
      const target = activePieceAt(state, square);
      if (target?.color === piece.color) break;
      moves.push({ from: piece.square, to: square, useFrenzy: false });
      if (target) break;
    }
  }
  return moves;
}

function copyState(state: FeverGameState): FeverGameState {
  return {
    pieces: state.pieces.map((piece) => ({
      ...piece,
      ...(piece.convertedPawnSquares
        ? { convertedPawnSquares: [...piece.convertedPawnSquares] }
        : {}),
    })),
    turn: state.turn,
    movesByColor: { ...state.movesByColor },
    lockedPieceIds: [...state.lockedPieceIds],
    redSquares: state.redSquares.map((square) => ({ ...square })),
    draw: state.draw,
  };
}

function findReleaseSquare(
  state: FeverGameState,
  center: FeverSquare,
  color: FeverColor,
): FeverSquare {
  const origin = coordinates(center);
  const nearby: Array<{ square: FeverSquare; rank: number; distance: number }> = [];
  for (let fileStep = -1; fileStep <= 1; fileStep += 1) {
    for (let rankStep = -1; rankStep <= 1; rankStep += 1) {
      if (fileStep === 0 && rankStep === 0) continue;
      const square = makeSquare(origin.file + fileStep, origin.rank + rankStep);
      if (square && !activePieceAt(state, square)) {
        nearby.push({ square, rank: origin.rank + rankStep, distance: Math.max(Math.abs(fileStep), Math.abs(rankStep)) });
      }
    }
  }
  nearby.sort((left, right) => {
    const towardHome = color === 'w' ? left.rank - right.rank : right.rank - left.rank;
    return towardHome || left.distance - right.distance || left.square.localeCompare(right.square);
  });
  if (nearby[0]) return nearby[0].square;

  const remaining: FeverSquare[] = [];
  for (let rank = 1; rank <= 14; rank += 1) {
    for (let file = 0; file < FILES.length; file += 1) {
      const square = makeSquare(file, rank);
      if (square && !activePieceAt(state, square)) remaining.push(square);
    }
  }
  remaining.sort((left, right) => {
    const leftPosition = coordinates(left);
    const rightPosition = coordinates(right);
    const leftDistance = Math.max(
      Math.abs(leftPosition.file - origin.file),
      Math.abs(leftPosition.rank - origin.rank),
    );
    const rightDistance = Math.max(
      Math.abs(rightPosition.file - origin.file),
      Math.abs(rightPosition.rank - origin.rank),
    );
    return leftDistance - rightDistance ||
      (color === 'w' ? leftPosition.rank - rightPosition.rank : rightPosition.rank - leftPosition.rank);
  });
  if (!remaining[0]) throw new Error('NO_RELEASE_SQUARE');
  return remaining[0];
}

function moveRiderOffCarrier(
  state: FeverGameState,
  carrier: FeverPiece,
  center: FeverSquare,
): void {
  const rider = mountedPiece(state, carrier.id);
  if (!rider) return;
  rider.mountedOn = null;
  rider.square = findReleaseSquare(state, center, rider.color);
}

function removePiece(
  state: FeverGameState,
  piece: FeverPiece,
  releasePassengers: boolean,
): void {
  if (releasePassengers && piece.square) moveRiderOffCarrier(state, piece, piece.square);
  state.pieces = state.pieces.filter((candidate) => candidate.id !== piece.id);
}

function addConvertedPawns(
  state: FeverGameState,
  bishop: FeverPiece,
  origin: FeverSquare,
  capturedSquares: FeverSquare[],
): void {
  for (const square of capturedSquares) {
    const destination = !activePieceAt(state, square)
      ? square
      : findReleaseSquare(state, origin, bishop.color);
    state.pieces.push({
      id: `${bishop.color}-converted-${state.movesByColor[bishop.color]}-${state.pieces.length}`,
      type: 'p',
      color: bishop.color,
      square: destination,
      mountedOn: null,
    });
  }
}

function applyMoveCore(
  state: FeverGameState,
  move: FeverMove,
  promotion: FeverPieceType,
): FeverPieceType[] {
  const piece = activePieceAt(state, move.from);
  if (!piece) throw new Error('PIECE_NOT_FOUND');
  const target = activePieceAt(state, move.to);
  const capturedTypes: FeverPieceType[] = [];
  const bishopConvertsPawn = piece.type === 'b' && target?.type === 'p';
  const convertedSquares = piece.type === 'b' ? piece.convertedPawnSquares ?? [] : [];
  if (piece.type === 'b') delete piece.convertedPawnSquares;

  if (target) {
    capturedTypes.push(target.type);
    if (bishopConvertsPawn) {
      state.pieces = state.pieces.filter((candidate) => candidate.id !== target.id);
    } else {
      removePiece(state, target, true);
    }
  }

  piece.square = move.to;
  if (piece.type === 'b') {
    addConvertedPawns(state, piece, move.from, convertedSquares);
    if (bishopConvertsPawn) {
      piece.convertedPawnSquares = [...(piece.convertedPawnSquares ?? []), move.to];
    }
  }
  if (isFeverPromotionSquare(piece, move.to)) {
    piece.type = promotion === 'k' ? 'q' : promotion;
  }
  return capturedTypes;
}

function isSquareAttacked(state: FeverGameState, square: FeverSquare, byColor: FeverColor): boolean {
  const target = coordinates(square);
  for (const piece of state.pieces) {
    if (piece.color !== byColor || !piece.square || piece.mountedOn) continue;
    const source = coordinates(piece.square);
    if (piece.type === 'p') {
      const direction = piece.color === 'w' ? 1 : -1;
      if (
        target.rank === source.rank + direction &&
        Math.abs(target.file - source.file) === 1
      ) {
        return true;
      }
      continue;
    }
    if (piece.type === 'n') {
      const fileDistance = Math.abs(target.file - source.file);
      const rankDistance = Math.abs(target.rank - source.rank);
      if (
        fileDistance * rankDistance === 2 ||
        (
          piece.frenzyReadyAt === state.movesByColor[piece.color] + 1 &&
          Math.max(fileDistance, rankDistance) === 3 &&
          Math.min(fileDistance, rankDistance) === 1
        )
      ) {
        return true;
      }
      continue;
    }
    const fileDistance = target.file - source.file;
    const rankDistance = target.rank - source.rank;
    if (piece.type === 'k' && Math.max(Math.abs(fileDistance), Math.abs(rankDistance)) === 1) {
      return true;
    }
    const diagonal = Math.abs(fileDistance) === Math.abs(rankDistance);
    const straight = fileDistance === 0 || rankDistance === 0;
    if (
      (piece.type === 'q' && (diagonal || straight)) ||
      (piece.type === 'r' && straight) ||
      (piece.type === 'b' && diagonal)
    ) {
      const fileStep = Math.sign(fileDistance);
      const rankStep = Math.sign(rankDistance);
      let file = source.file + fileStep;
      let rank = source.rank + rankStep;
      let blocked = false;
      while (file !== target.file || rank !== target.rank) {
        const between = makeSquare(file, rank);
        if (between && activePieceAt(state, between)) {
          blocked = true;
          break;
        }
        file += fileStep;
        rank += rankStep;
      }
      if (!blocked) return true;
    }
  }
  return false;
}

export function isFeverCheck(state: FeverGameState, color: FeverColor): boolean {
  const king = state.pieces.find((piece) => piece.color === color && piece.type === 'k');
  if (!king?.square || king.mountedOn) return false;
  return isSquareAttacked(state, king.square, otherColor(color));
}

function explodeAt(
  state: FeverGameState,
  center: FeverSquare,
  owner: FeverColor,
  radius: number,
): FeverPieceType[] {
  const centerPosition = coordinates(center);
  const victims = state.pieces.filter((piece) => {
    if (!piece.square || piece.mountedOn || piece.color === owner) return false;
    const position = coordinates(piece.square);
    return Math.max(
      Math.abs(position.file - centerPosition.file),
      Math.abs(position.rank - centerPosition.rank),
    ) <= radius;
  });
  const capturedTypes = victims.map((piece) => piece.type);
  for (const victim of victims) {
    removePiece(state, victim, true);
  }
  return capturedTypes;
}

function triggerRedSquare(
  state: FeverGameState,
  mover: FeverPiece,
  destination: FeverSquare,
): FeverPieceType[] {
  const trapIndex = state.redSquares.findIndex(
    (redSquare) => redSquare.square === destination && redSquare.owner === mover.color,
  );
  if (trapIndex < 0) return [];
  state.redSquares.splice(trapIndex, 1);
  return explodeAt(state, destination, mover.color, mover.type === 'q' || mover.type === 'k' ? 2 : 1);
}

function deterministicIndex(seed: string, length: number): number {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) >>> 0;
  }
  return hash % length;
}

function createRedSquare(state: FeverGameState, owner: FeverColor, seed: string): void {
  const candidates: FeverSquare[] = [];
  const firstRank = owner === 'w' ? 8 : 1;
  const lastRank = owner === 'w' ? 14 : 7;
  for (let rank = firstRank; rank <= lastRank; rank += 1) {
    for (let file = 0; file < FILES.length; file += 1) {
      const square = makeSquare(file, rank);
      if (
        square &&
        !activePieceAt(state, square) &&
        !state.redSquares.some((redSquare) => redSquare.square === square)
      ) {
        candidates.push(square);
      }
    }
  }
  if (candidates.length) {
    state.redSquares.push({
      square: candidates[deterministicIndex(seed, candidates.length)],
      owner,
    });
  }
}

function hasLegalMove(state: FeverGameState, color: FeverColor): boolean {
  const candidateState = copyState(state);
  candidateState.turn = color;
  for (const piece of candidateState.pieces) {
    if (piece.color !== color || !piece.square || piece.mountedOn) continue;
    if (candidateState.lockedPieceIds.includes(piece.id)) continue;
    for (const move of pseudoMoves(candidateState, piece)) {
      const simulation = copyState(candidateState);
      const mover = activePieceAt(simulation, move.from);
      if (!mover) continue;
      applyMoveCore(simulation, move, 'q');
      triggerRedSquare(simulation, mover, move.to);
      if (isFeverCheck(simulation, color)) continue;
      return true;
    }
  }
  return false;
}

function hasLegalTurn(state: FeverGameState, color: FeverColor): boolean {
  if (hasLegalMove(state, color)) return true;
  const currentState = copyState(state);
  currentState.turn = color;

  for (const rider of currentState.pieces) {
    if (
      rider.color !== color ||
      !rider.square ||
      rider.mountedOn ||
      !['b', 'q', 'k'].includes(rider.type)
    ) {
      continue;
    }
    const riderPosition = coordinates(rider.square);
    for (const carrier of currentState.pieces) {
      if (
        carrier.color !== color ||
        !carrier.square ||
        carrier.mountedOn ||
        (carrier.type !== 'r' && carrier.type !== 'n') ||
        mountedPiece(currentState, carrier.id)
      ) {
        continue;
      }
      const carrierPosition = coordinates(carrier.square);
      if (
        Math.max(
          Math.abs(riderPosition.file - carrierPosition.file),
          Math.abs(riderPosition.rank - carrierPosition.rank),
        ) !== 1
      ) {
        continue;
      }
      const mounted = mountFeverPiece(currentState, rider.id, carrier.id);
      if (hasLegalMove(mounted, color)) return true;
    }
  }

  for (const rider of currentState.pieces) {
    if (rider.color !== color || !rider.mountedOn) continue;
    const carrier = currentState.pieces.find((piece) => piece.id === rider.mountedOn);
    if (!carrier?.square) continue;
    const carrierPosition = coordinates(carrier.square);
    for (let fileStep = -1; fileStep <= 1; fileStep += 1) {
      for (let rankStep = -1; rankStep <= 1; rankStep += 1) {
        if (fileStep === 0 && rankStep === 0) continue;
        const destination = makeSquare(
          carrierPosition.file + fileStep,
          carrierPosition.rank + rankStep,
        );
        if (!destination || activePieceAt(currentState, destination)) continue;
        const unmounted = unmountFeverPiece(currentState, rider.id, destination);
        if (hasLegalMove(unmounted, color)) return true;
      }
    }
  }
  return false;
}

export function getFeverLegalMoves(state: FeverGameState, pieceId: string): FeverMove[] {
  const piece = state.pieces.find((candidate) => candidate.id === pieceId);
  if (
    !piece ||
    !piece.square ||
    piece.mountedOn ||
    piece.color !== state.turn ||
    state.lockedPieceIds.includes(piece.id)
  ) {
    return [];
  }

  return pseudoMoves(state, piece).filter((move) => {
    const simulation = copyState(state);
    const mover = activePieceAt(simulation, move.from);
    if (!mover) return false;
    applyMoveCore(simulation, move, 'q');
    triggerRedSquare(simulation, mover, move.to);
    return !isFeverCheck(simulation, piece.color);
  });
}

export function moveFeverPiece(
  state: FeverGameState,
  pieceId: string,
  from: FeverSquare,
  to: FeverSquare,
  promotion: FeverPieceType,
  useFrenzy: boolean,
  seed: string,
): FeverMoveResult {
  const piece = state.pieces.find((candidate) => candidate.id === pieceId);
  if (!piece || piece.square !== from || piece.mountedOn || piece.color !== state.turn) {
    throw new Error('PIECE_NOT_FOUND');
  }
  const move = getFeverLegalMoves(state, pieceId).find(
    (candidate) => candidate.to === to && candidate.useFrenzy === useFrenzy,
  );
  if (!move) throw new Error('ILLEGAL_MOVE');
  const mustPromote = isFeverPromotionSquare(piece, to);
  if (mustPromote && !['q', 'r', 'b', 'n'].includes(promotion)) {
    throw new Error('INVALID_PROMOTION');
  }
  if (!mustPromote && promotion !== 'q') throw new Error('INVALID_PROMOTION');

  const next = copyState(state);
  const movingPiece = next.pieces.find((candidate) => candidate.id === pieceId);
  if (!movingPiece) throw new Error('PIECE_NOT_FOUND');
  const color = movingPiece.color;
  const previousMoveCount = next.movesByColor[color];
  const capturedTypes = applyMoveCore(next, move, promotion);
  capturedTypes.push(...triggerRedSquare(next, movingPiece, to));
  if (isFeverCheck(next, color)) throw new Error('ILLEGAL_MOVE');

  const moveCount = previousMoveCount + 1;
  next.movesByColor[color] = moveCount;
  next.turn = otherColor(color);
  next.lockedPieceIds = [];

  for (const candidate of next.pieces) {
    if (candidate.color === color && candidate.frenzyReadyAt === moveCount) {
      delete candidate.frenzyReadyAt;
    }
  }
  if (movingPiece.type === 'n' && capturedTypes.some((type) => type !== 'p')) {
    movingPiece.frenzyReadyAt = moveCount + 1;
  }

  if (moveCount % 7 === 0) {
    createRedSquare(next, color, `${seed}:${color}:${moveCount}`);
  }

  const kingAlive = next.pieces.some((candidate) => candidate.type === 'k' && candidate.color === next.turn);
  if (!kingAlive) {
    return { state: next, winner: color, capturedTypes, gaveCheck: false, checkmate: true };
  }

  const gaveCheck = isFeverCheck(next, next.turn);
  if (!hasLegalTurn(next, next.turn)) {
    if (gaveCheck) {
      return { state: next, winner: color, capturedTypes, gaveCheck, checkmate: true };
    }
    next.draw = true;
    return { state: next, winner: null, capturedTypes, gaveCheck, checkmate: false };
  }
  return { state: next, winner: null, capturedTypes, gaveCheck, checkmate: false };
}

export function mountFeverPiece(
  state: FeverGameState,
  riderId: string,
  carrierId: string,
): FeverGameState {
  const rider = state.pieces.find((piece) => piece.id === riderId);
  const carrier = state.pieces.find((piece) => piece.id === carrierId);
  if (
    !rider?.square ||
    !carrier?.square ||
    rider.mountedOn ||
    carrier.mountedOn ||
    rider.color !== state.turn ||
    carrier.color !== state.turn ||
    !['b', 'q', 'k'].includes(rider.type) ||
    !['r', 'n'].includes(carrier.type) ||
    state.lockedPieceIds.includes(rider.id)
  ) {
    throw new Error('INVALID_MOUNT');
  }
  const riderPosition = coordinates(rider.square);
  const carrierPosition = coordinates(carrier.square);
  if (
    Math.max(
      Math.abs(riderPosition.file - carrierPosition.file),
      Math.abs(riderPosition.rank - carrierPosition.rank),
    ) !== 1 ||
    mountedPiece(state, carrier.id)
  ) {
    throw new Error('INVALID_MOUNT');
  }

  const next = copyState(state);
  const mountedRider = next.pieces.find((piece) => piece.id === riderId);
  if (!mountedRider) throw new Error('INVALID_MOUNT');
  mountedRider.square = null;
  mountedRider.mountedOn = carrierId;
  next.lockedPieceIds.push(riderId);
  return next;
}

export function unmountFeverPiece(
  state: FeverGameState,
  riderId: string,
  destination: FeverSquare,
): FeverGameState {
  const rider = state.pieces.find((piece) => piece.id === riderId);
  if (!rider?.mountedOn || rider.color !== state.turn) throw new Error('INVALID_UNMOUNT');
  const carrier = state.pieces.find((piece) => piece.id === rider.mountedOn);
  if (!carrier?.square || activePieceAt(state, destination)) throw new Error('INVALID_UNMOUNT');
  const riderPosition = coordinates(destination);
  const carrierPosition = coordinates(carrier.square);
  if (
    Math.max(
      Math.abs(riderPosition.file - carrierPosition.file),
      Math.abs(riderPosition.rank - carrierPosition.rank),
    ) !== 1
  ) {
    throw new Error('INVALID_UNMOUNT');
  }

  const next = copyState(state);
  const dismountedRider = next.pieces.find((piece) => piece.id === riderId);
  if (!dismountedRider) throw new Error('INVALID_UNMOUNT');
  dismountedRider.mountedOn = null;
  dismountedRider.square = destination;
  next.lockedPieceIds.push(riderId);
  return next;
}

export function getFeverPieceAt(
  state: FeverGameState,
  square: FeverSquare,
): FeverPiece | undefined {
  return activePieceAt(state, square);
}

export function getFeverMountedPiece(
  state: FeverGameState,
  carrierId: string,
): FeverPiece | undefined {
  return mountedPiece(state, carrierId);
}
