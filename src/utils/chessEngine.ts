export type PieceColor = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PassengerType = 'b' | 'q' | 'k';
export type ChessVariant = 'convencional' | 'sonho-febril';

export interface ChessPiece {
  color: PieceColor;
  type: PieceType;
  passenger?: PassengerType;
}

export type Board = (ChessPiece | null)[][];

export interface Square {
  row: number;
  col: number;
}

export interface CastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

export interface ChessMove {
  from: Square;
  to: Square;
  piece: ChessPiece;
  captured?: ChessPiece;
  capturedSquare?: Square;
  promotion?: PieceType;
  isCastling?: 'K' | 'Q';
  isEnPassant?: boolean;
  isMount?: boolean;
}

export interface ChessScoreBreakdown {
  movePoints: number;
  checkPoints: number;
  capturePoints: number;
  checkmatePoints: number;
  total: number;
}

export interface ChessGameState {
  variant: ChessVariant;
  rows: number;
  cols: number;
  board: Board;
  turn: PieceColor;
  castling: CastlingRights;
  enPassant: Square | null;
  moveCount: number;
}

export type ChessGameStatus = 'playing' | 'checkmate' | 'stalemate' | 'draw';

// Pontuação oficial Traditio Xadrez
export const CHESS_MOVE_POINTS = 6;
export const CHESS_CHECK_POINTS = 20;
export const CHESS_CHECKMATE_POINTS = 120;

export const CHESS_CAPTURE_POINTS: Record<PieceType, number> = {
  p: 15, // Peão
  n: 25, // Cavalo
  r: 35, // Torre
  b: 45, // Bispo
  q: 60, // Rainha
  k: 0,
};

export const PIECE_NAMES_PT: Record<PieceType, string> = {
  p: 'Peão',
  n: 'Cavalo',
  b: 'Bispo',
  r: 'Torre',
  q: 'Rainha',
  k: 'Rei',
};

export function getBoardDimensions(variant: ChessVariant): { rows: number; cols: number } {
  return variant === 'sonho-febril' ? { rows: 14, cols: 10 } : { rows: 8, cols: 8 };
}

export function oppositeColor(color: PieceColor): PieceColor {
  return color === 'w' ? 'b' : 'w';
}

export function isPassengerType(type: PieceType): type is PassengerType {
  return type === 'b' || type === 'q' || type === 'k';
}

export function isCarrierType(type: PieceType): boolean {
  return type === 'n' || type === 'r';
}

export function createInitialBoard(variant: ChessVariant = 'convencional'): Board {
  const { rows, cols } = getBoardDimensions(variant);
  const colOffset = variant === 'sonho-febril' ? 1 : 0; // Center 8 pieces inside 10 columns (cols 1..8)
  const backRank: PieceType[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  const board: Board = Array.from({ length: rows }, () => Array<ChessPiece | null>(cols).fill(null));

  for (let i = 0; i < 8; i++) {
    const col = i + colOffset;
    board[0][col] = { color: 'b', type: backRank[i] };
    board[1][col] = { color: 'b', type: 'p' };
    board[rows - 2][col] = { color: 'w', type: 'p' };
    board[rows - 1][col] = { color: 'w', type: backRank[i] };
  }
  return board;
}

export function createInitialGameState(variant: ChessVariant = 'convencional'): ChessGameState {
  const { rows, cols } = getBoardDimensions(variant);
  return {
    variant,
    rows,
    cols,
    board: createInitialBoard(variant),
    turn: 'w',
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    enPassant: null,
    moveCount: 0,
  };
}

export function cloneBoard(board: Board): Board {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

export function encodePieceCode(piece: ChessPiece): string {
  return piece.passenger ? `${piece.color}${piece.type}:${piece.passenger}` : `${piece.color}${piece.type}`;
}

export function decodePieceCode(code: string): ChessPiece | null {
  if (!code || code.length < 2) return null;
  const [base, pass] = code.split(':');
  if (!base || base.length !== 2) return null;
  const color = base[0] as PieceColor;
  const type = base[1] as PieceType;
  if ((color !== 'w' && color !== 'b') || !['p', 'n', 'b', 'r', 'q', 'k'].includes(type)) {
    return null;
  }
  const passenger =
    pass && (pass === 'b' || pass === 'q' || pass === 'k') ? (pass as PassengerType) : undefined;
  return passenger ? { color, type, passenger } : { color, type };
}

export function serializeBoard(board: Board): string[] {
  const flat: string[] = [];
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[r].length; c++) {
      const p = board[r][c];
      flat.push(p ? encodePieceCode(p) : '');
    }
  }
  return flat;
}

export function deserializeBoard(flat: string[], rows = 8, cols = 8): Board {
  const board: Board = Array.from({ length: rows }, () => Array<ChessPiece | null>(cols).fill(null));
  const total = rows * cols;
  for (let i = 0; i < total && i < flat.length; i++) {
    const p = decodePieceCode(flat[i]);
    if (p) {
      board[Math.floor(i / cols)][i % cols] = p;
    }
  }
  return board;
}

function inBounds(board: Board, r: number, c: number): boolean {
  return r >= 0 && r < board.length && c >= 0 && c < (board[0]?.length ?? 0);
}

export function findKing(board: Board, color: PieceColor): Square | null {
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[r].length; c++) {
      const p = board[r][c];
      if (p && p.color === color && p.type === 'k') {
        return { row: r, col: c };
      }
    }
  }
  return null;
}

export function isSquareAttacked(board: Board, sq: Square, byColor: PieceColor): boolean {
  // Pawn attacks
  const pawnDir = byColor === 'w' ? 1 : -1;
  for (const dc of [-1, 1]) {
    const pr = sq.row + pawnDir;
    const pc = sq.col + dc;
    if (inBounds(board, pr, pc)) {
      const p = board[pr][pc];
      if (p && p.color === byColor && p.type === 'p') return true;
    }
  }

  // Knight attacks
  const knightOffsets = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  for (const [dr, dc] of knightOffsets) {
    const nr = sq.row + dr;
    const nc = sq.col + dc;
    if (inBounds(board, nr, nc)) {
      const p = board[nr][nc];
      if (p && p.color === byColor && p.type === 'n') return true;
    }
  }

  // King attacks
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const kr = sq.row + dr;
      const kc = sq.col + dc;
      if (inBounds(board, kr, kc)) {
        const p = board[kr][kc];
        if (p && p.color === byColor && p.type === 'k') return true;
      }
    }
  }

  // Rook / Queen orthogonal rays
  const ortho = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (const [dr, dc] of ortho) {
    let r = sq.row + dr;
    let c = sq.col + dc;
    while (inBounds(board, r, c)) {
      const p = board[r][c];
      if (p) {
        if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  // Bishop / Queen diagonal rays
  const diag = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (const [dr, dc] of diag) {
    let r = sq.row + dr;
    let c = sq.col + dc;
    while (inBounds(board, r, c)) {
      const p = board[r][c];
      if (p) {
        if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  return false;
}

export function isKingInCheck(board: Board, color: PieceColor): boolean {
  const king = findKing(board, color);
  // If King is safely riding inside a friendly Knight/Rook, it is not exposed on the board
  if (!king) return false;
  return isSquareAttacked(board, king, oppositeColor(color));
}

/**
 * Finds the nearest empty square toward the passenger's starting side
 * when a carrying Knight or Rook is captured in Sonho Febril.
 */
export function findEjectionSquare(
  board: Board,
  captureSq: Square,
  passengerColor: PieceColor,
): Square | null {
  const rows = board.length;
  const cols = board[0]?.length ?? 8;
  const homeRow = passengerColor === 'w' ? rows - 1 : 0;

  const homeSideCandidates: { sq: Square; dist: number; homeDist: number; colDiff: number }[] = [];
  const fallbackCandidates: { sq: Square; dist: number; homeDist: number; colDiff: number }[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (board[r][c] !== null) continue;
      const dr = Math.abs(r - captureSq.row);
      const dc = Math.abs(c - captureSq.col);
      const dist = dr + dc;
      const homeDist = Math.abs(r - homeRow);
      const entry = { sq: { row: r, col: c }, dist, homeDist, colDiff: dc };

      const isTowardHome =
        passengerColor === 'w' ? r >= captureSq.row : r <= captureSq.row;

      if (isTowardHome) {
        homeSideCandidates.push(entry);
      } else {
        fallbackCandidates.push(entry);
      }
    }
  }

  const sortFn = (
    a: { dist: number; homeDist: number; colDiff: number },
    b: { dist: number; homeDist: number; colDiff: number },
  ) => {
    if (a.dist !== b.dist) return a.dist - b.dist;
    if (a.homeDist !== b.homeDist) return a.homeDist - b.homeDist;
    return a.colDiff - b.colDiff;
  };

  if (homeSideCandidates.length > 0) {
    homeSideCandidates.sort(sortFn);
    return homeSideCandidates[0].sq;
  }
  if (fallbackCandidates.length > 0) {
    fallbackCandidates.sort(sortFn);
    return fallbackCandidates[0].sq;
  }
  return null;
}

function applyMoveToBoard(
  board: Board,
  move: ChessMove,
): { board: Board; ejectedPiece?: ChessPiece; ejectedSquare?: Square } {
  const next = cloneBoard(board);
  next[move.from.row][move.from.col] = null;

  // Sonho Febril: mount passenger onto friendly empty Knight or Rook
  if (move.isMount && isPassengerType(move.piece.type)) {
    const carrier = next[move.to.row][move.to.col];
    if (carrier) {
      next[move.to.row][move.to.col] = {
        ...carrier,
        passenger: move.piece.type,
      };
    }
    return { board: next };
  }

  const capturedPiece =
    move.isEnPassant && move.capturedSquare
      ? next[move.capturedSquare.row][move.capturedSquare.col]
      : next[move.to.row][move.to.col];

  if (move.isEnPassant && move.capturedSquare) {
    next[move.capturedSquare.row][move.capturedSquare.col] = null;
  }

  // Move piece (preserving passenger if carrier moves!)
  const movedPiece: ChessPiece = {
    color: move.piece.color,
    type: move.promotion ?? move.piece.type,
    ...(move.piece.passenger ? { passenger: move.piece.passenger } : {}),
  };
  next[move.to.row][move.to.col] = movedPiece;

  if (move.isCastling === 'K') {
    const row = move.from.row;
    const rookFromCol = move.from.col + 3;
    const rookToCol = move.from.col + 1;
    next[row][rookToCol] = next[row][rookFromCol];
    next[row][rookFromCol] = null;
  } else if (move.isCastling === 'Q') {
    const row = move.from.row;
    const rookFromCol = move.from.col - 4;
    const rookToCol = move.from.col - 1;
    next[row][rookToCol] = next[row][rookFromCol];
    next[row][rookFromCol] = null;
  }

  // If a carrying Knight/Rook was captured, eject its passenger to nearest free square toward its home side
  if (capturedPiece?.passenger) {
    const ejectSq = findEjectionSquare(next, move.to, capturedPiece.color);
    if (ejectSq) {
      const ejected: ChessPiece = {
        color: capturedPiece.color,
        type: capturedPiece.passenger,
      };
      next[ejectSq.row][ejectSq.col] = ejected;
      return { board: next, ejectedPiece: ejected, ejectedSquare: ejectSq };
    }
  }

  return { board: next };
}

function getPseudoMovesForSquare(state: ChessGameState, from: Square, includeMounts: boolean): ChessMove[] {
  const { board, castling, enPassant, variant, rows } = state;
  const piece = board[from.row]?.[from.col];
  if (!piece) return [];

  const pseudo: ChessMove[] = [];
  const enemy = oppositeColor(piece.color);
  const canMountInVariant =
    includeMounts && variant === 'sonho-febril' && isPassengerType(piece.type);

  const canMountTarget = (target: ChessPiece | null): boolean =>
    Boolean(
      canMountInVariant &&
        target &&
        target.color === piece.color &&
        isCarrierType(target.type) &&
        !target.passenger,
    );

  if (piece.type === 'p') {
    const dir = piece.color === 'w' ? -1 : 1;
    const startRow = piece.color === 'w' ? rows - 2 : 1;
    const promoRow = piece.color === 'w' ? 0 : rows - 1;

    const pushPawnMove = (to: Square, captured?: ChessPiece, isEnPassant?: boolean, capturedSquare?: Square) => {
      if (to.row === promoRow) {
        for (const promo of ['q', 'r', 'b', 'n'] as PieceType[]) {
          pseudo.push({ from, to, piece, captured, capturedSquare, promotion: promo, isEnPassant });
        }
      } else {
        pseudo.push({ from, to, piece, captured, capturedSquare, isEnPassant });
      }
    };

    const oneStepRow = from.row + dir;
    if (inBounds(board, oneStepRow, from.col) && !board[oneStepRow][from.col]) {
      pushPawnMove({ row: oneStepRow, col: from.col });
      const twoStepRow = from.row + dir * 2;
      if (from.row === startRow && inBounds(board, twoStepRow, from.col) && !board[twoStepRow][from.col]) {
        pseudo.push({ from, to: { row: twoStepRow, col: from.col }, piece });
      }
    }

    for (const dc of [-1, 1]) {
      const cr = from.row + dir;
      const cc = from.col + dc;
      if (!inBounds(board, cr, cc)) continue;
      const target = board[cr][cc];
      if (target && target.color === enemy) {
        pushPawnMove({ row: cr, col: cc }, target, false, { row: cr, col: cc });
      } else if (enPassant && enPassant.row === cr && enPassant.col === cc) {
        const epPiece = board[from.row][cc];
        if (epPiece && epPiece.color === enemy && epPiece.type === 'p') {
          pushPawnMove({ row: cr, col: cc }, epPiece, true, { row: from.row, col: cc });
        }
      }
    }
  } else if (piece.type === 'n') {
    const offsets = [
      [-2, -1], [-2, 1], [-1, -2], [-1, 2],
      [1, -2], [1, 2], [2, -1], [2, 1],
    ];
    for (const [dr, dc] of offsets) {
      const r = from.row + dr;
      const c = from.col + dc;
      if (!inBounds(board, r, c)) continue;
      const target = board[r][c];
      if (!target || target.color === enemy) {
        pseudo.push({
          from,
          to: { row: r, col: c },
          piece,
          captured: target ?? undefined,
          capturedSquare: target ? { row: r, col: c } : undefined,
        });
      }
    }
  } else if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
    const dirs: [number, number][] = [];
    if (piece.type === 'b' || piece.type === 'q') dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
    if (piece.type === 'r' || piece.type === 'q') dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);

    for (const [dr, dc] of dirs) {
      let r = from.row + dr;
      let c = from.col + dc;
      while (inBounds(board, r, c)) {
        const target = board[r][c];
        if (!target) {
          pseudo.push({ from, to: { row: r, col: c }, piece });
        } else {
          if (target.color === enemy) {
            pseudo.push({
              from,
              to: { row: r, col: c },
              piece,
              captured: target,
              capturedSquare: { row: r, col: c },
            });
          } else if (canMountTarget(target)) {
            pseudo.push({
              from,
              to: { row: r, col: c },
              piece,
              isMount: true,
            });
          }
          break;
        }
        r += dr;
        c += dc;
      }
    }
  } else if (piece.type === 'k') {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const r = from.row + dr;
        const c = from.col + dc;
        if (!inBounds(board, r, c)) continue;
        const target = board[r][c];
        if (!target || target.color === enemy) {
          pseudo.push({
            from,
            to: { row: r, col: c },
            piece,
            captured: target ?? undefined,
            capturedSquare: target ? { row: r, col: c } : undefined,
          });
        } else if (canMountTarget(target)) {
          pseudo.push({
            from,
            to: { row: r, col: c },
            piece,
            isMount: true,
          });
        }
      }
    }

    // Castling (works for both 8x8 col=4 and 10x14 col=5)
    const homeRow = piece.color === 'w' ? rows - 1 : 0;
    const kingHomeCol = variant === 'sonho-febril' ? 5 : 4;
    if (from.row === homeRow && from.col === kingHomeCol && !isSquareAttacked(board, from, enemy)) {
      const canK = piece.color === 'w' ? castling.wK : castling.bK;
      const canQ = piece.color === 'w' ? castling.wQ : castling.bQ;

      if (
        canK &&
        !board[homeRow][kingHomeCol + 1] &&
        !board[homeRow][kingHomeCol + 2] &&
        board[homeRow][kingHomeCol + 3]?.type === 'r' &&
        board[homeRow][kingHomeCol + 3]?.color === piece.color &&
        !isSquareAttacked(board, { row: homeRow, col: kingHomeCol + 1 }, enemy) &&
        !isSquareAttacked(board, { row: homeRow, col: kingHomeCol + 2 }, enemy)
      ) {
        pseudo.push({ from, to: { row: homeRow, col: kingHomeCol + 2 }, piece, isCastling: 'K' });
      }

      if (
        canQ &&
        !board[homeRow][kingHomeCol - 3] &&
        !board[homeRow][kingHomeCol - 2] &&
        !board[homeRow][kingHomeCol - 1] &&
        board[homeRow][kingHomeCol - 4]?.type === 'r' &&
        board[homeRow][kingHomeCol - 4]?.color === piece.color &&
        !isSquareAttacked(board, { row: homeRow, col: kingHomeCol - 1 }, enemy) &&
        !isSquareAttacked(board, { row: homeRow, col: kingHomeCol - 2 }, enemy)
      ) {
        pseudo.push({ from, to: { row: homeRow, col: kingHomeCol - 2 }, piece, isCastling: 'Q' });
      }
    }
  }

  return pseudo;
}

export function getLegalMovesForSquare(
  state: ChessGameState,
  from: Square,
  includeMounts = true,
): ChessMove[] {
  const piece = state.board[from.row]?.[from.col];
  if (!piece) return [];

  const pseudo = getPseudoMovesForSquare(state, from, includeMounts);

  return pseudo.filter((move) => {
    const { board: nextBoard } = applyMoveToBoard(state.board, move);
    return !isKingInCheck(nextBoard, piece.color);
  });
}

export function getAllLegalMoves(
  state: ChessGameState,
  color: PieceColor,
  includeMounts = true,
): ChessMove[] {
  const moves: ChessMove[] = [];
  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      const p = state.board[r][c];
      if (p && p.color === color) {
        moves.push(...getLegalMovesForSquare(state, { row: r, col: c }, includeMounts));
      }
    }
  }
  return moves;
}

function hasInsufficientMaterial(board: Board): boolean {
  const pieces: ChessPiece[] = [];
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[r].length; c++) {
      const p = board[r][c];
      if (!p) continue;
      if (p.type !== 'k') pieces.push(p);
      if (p.passenger && p.passenger !== 'k') {
        pieces.push({ color: p.color, type: p.passenger });
      }
    }
  }
  if (pieces.length === 0) return true;
  if (pieces.length === 1 && (pieces[0].type === 'b' || pieces[0].type === 'n')) return true;
  return false;
}

export function evaluateGameStatus(state: ChessGameState): {
  status: ChessGameStatus;
  inCheck: boolean;
} {
  const inCheck = isKingInCheck(state.board, state.turn);
  const legal = getAllLegalMoves(state, state.turn, true);

  if (legal.length === 0) {
    return { status: inCheck ? 'checkmate' : 'stalemate', inCheck };
  }
  if (hasInsufficientMaterial(state.board)) {
    return { status: 'draw', inCheck: false };
  }
  return { status: 'playing', inCheck };
}

export function executeChessMove(
  state: ChessGameState,
  move: ChessMove,
): {
  nextState: ChessGameState;
  status: ChessGameStatus;
  gaveCheck: boolean;
  gaveCheckmate: boolean;
  score: ChessScoreBreakdown;
  ejectedPiece?: ChessPiece;
  ejectedSquare?: Square;
} {
  const { board: nextBoard, ejectedPiece, ejectedSquare } = applyMoveToBoard(state.board, move);
  const nextCastling: CastlingRights = { ...state.castling };

  const colOffset = state.variant === 'sonho-febril' ? 1 : 0;
  const whiteBackRow = state.rows - 1;
  const blackBackRow = 0;
  const leftRookCol = colOffset;
  const rightRookCol = colOffset + 7;

  // Update castling rights if king or rook moves or rook is captured
  if (move.piece.type === 'k') {
    if (move.piece.color === 'w') {
      nextCastling.wK = false;
      nextCastling.wQ = false;
    } else {
      nextCastling.bK = false;
      nextCastling.bQ = false;
    }
  }
  if (move.from.row === whiteBackRow && move.from.col === leftRookCol) nextCastling.wQ = false;
  if (move.from.row === whiteBackRow && move.from.col === rightRookCol) nextCastling.wK = false;
  if (move.from.row === blackBackRow && move.from.col === leftRookCol) nextCastling.bQ = false;
  if (move.from.row === blackBackRow && move.from.col === rightRookCol) nextCastling.bK = false;
  if (move.to.row === whiteBackRow && move.to.col === leftRookCol) nextCastling.wQ = false;
  if (move.to.row === whiteBackRow && move.to.col === rightRookCol) nextCastling.wK = false;
  if (move.to.row === blackBackRow && move.to.col === leftRookCol) nextCastling.bQ = false;
  if (move.to.row === blackBackRow && move.to.col === rightRookCol) nextCastling.bK = false;

  // Mounting does NOT end the player's turn and does NOT award move points yet
  if (move.isMount) {
    const nextState: ChessGameState = {
      ...state,
      board: nextBoard,
      turn: state.turn, // Same player keeps their turn to move any piece!
      castling: nextCastling,
      enPassant: state.enPassant,
      moveCount: state.moveCount + 1,
    };
    return {
      nextState,
      status: 'playing',
      gaveCheck: false,
      gaveCheckmate: false,
      score: {
        movePoints: 0,
        checkPoints: 0,
        capturePoints: 0,
        checkmatePoints: 0,
        total: 0,
      },
    };
  }

  // En passant target square
  let nextEnPassant: Square | null = null;
  if (move.piece.type === 'p' && Math.abs(move.to.row - move.from.row) === 2) {
    nextEnPassant = {
      row: (move.from.row + move.to.row) / 2,
      col: move.from.col,
    };
  }

  const nextState: ChessGameState = {
    ...state,
    board: nextBoard,
    turn: oppositeColor(state.turn),
    castling: nextCastling,
    enPassant: nextEnPassant,
    moveCount: state.moveCount + 1,
  };

  const evalResult = evaluateGameStatus(nextState);
  const gaveCheck = evalResult.inCheck;
  const gaveCheckmate = evalResult.status === 'checkmate';

  const movePoints = CHESS_MOVE_POINTS;
  const checkPoints = gaveCheck ? CHESS_CHECK_POINTS : 0;
  const capturePoints = move.captured ? CHESS_CAPTURE_POINTS[move.captured.type] : 0;
  const checkmatePoints = gaveCheckmate ? CHESS_CHECKMATE_POINTS : 0;

  return {
    nextState,
    status: evalResult.status,
    gaveCheck,
    gaveCheckmate,
    score: {
      movePoints,
      checkPoints,
      capturePoints,
      checkmatePoints,
      total: movePoints + checkPoints + capturePoints + checkmatePoints,
    },
    ejectedPiece,
    ejectedSquare,
  };
}

export type CpuDifficulty = 'easy' | 'medium' | 'hard';

const AI_PIECE_VALUE: Record<PieceType, number> = {
  p: 100,
  n: 320,
  b: 340,
  r: 500,
  q: 900,
  k: 20000,
};

function evaluateBoardForColor(board: Board, perspective: PieceColor): number {
  const rows = board.length;
  const cols = board[0]?.length ?? 8;
  const centerR = (rows - 1) / 2;
  const centerC = (cols - 1) / 2;

  let score = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = board[r][c];
      if (!p) continue;
      let val = AI_PIECE_VALUE[p.type];
      if (p.passenger) {
        val += AI_PIECE_VALUE[p.passenger] + 30;
      }
      const centerDist = Math.abs(centerR - r) + Math.abs(centerC - c);
      if (p.type === 'p') {
        const advance = p.color === 'w' ? rows - 2 - r : r - 1;
        val += advance * 8;
      } else if (p.type === 'n' || p.type === 'b') {
        val += Math.round(Math.max(0, 8 - centerDist) * 4);
      } else if (p.type === 'q') {
        val += Math.round(Math.max(0, 8 - centerDist) * 2);
      }
      score += p.color === perspective ? val : -val;
    }
  }
  return score;
}

function orderMoves(moves: ChessMove[]): ChessMove[] {
  return [...moves].sort((a, b) => {
    const scoreA =
      (a.captured ? AI_PIECE_VALUE[a.captured.type] * 10 - AI_PIECE_VALUE[a.piece.type] : 0) +
      (a.promotion ? 800 : 0);
    const scoreB =
      (b.captured ? AI_PIECE_VALUE[b.captured.type] * 10 - AI_PIECE_VALUE[b.piece.type] : 0) +
      (b.promotion ? 800 : 0);
    return scoreB - scoreA;
  });
}

function minimax(
  state: ChessGameState,
  depth: number,
  alpha: number,
  beta: number,
  maximizing: boolean,
  cpuColor: PieceColor,
): number {
  const legal = getAllLegalMoves(state, state.turn, false);
  if (legal.length === 0) {
    if (isKingInCheck(state.board, state.turn)) {
      return state.turn === cpuColor ? -100000 - depth : 100000 + depth;
    }
    return 0;
  }
  if (depth === 0) {
    return evaluateBoardForColor(state.board, cpuColor);
  }

  const ordered = orderMoves(legal);

  if (maximizing) {
    let best = -Infinity;
    for (const move of ordered) {
      const { nextState } = executeChessMove(state, move);
      const val = minimax(nextState, depth - 1, alpha, beta, false, cpuColor);
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const move of ordered) {
      const { nextState } = executeChessMove(state, move);
      const val = minimax(nextState, depth - 1, alpha, beta, true, cpuColor);
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (beta <= alpha) break;
    }
    return best;
  }
}

export function pickCpuMove(
  state: ChessGameState,
  difficulty: CpuDifficulty = 'medium',
): ChessMove | null {
  const cpuColor = state.turn;
  const allLegal = getAllLegalMoves(state, cpuColor, true);
  if (allLegal.length === 0) return null;

  // In Sonho Febril, occasionally mount a friendly Bishop/Queen/King onto a Knight/Rook (free action!)
  if (state.variant === 'sonho-febril') {
    const mountMoves = allLegal.filter((m) => m.isMount);
    if (mountMoves.length > 0 && Math.random() < 0.25) {
      return mountMoves[Math.floor(Math.random() * mountMoves.length)];
    }
  }

  const regularLegal = allLegal.filter((m) => !m.isMount);
  const legal = regularLegal.length > 0 ? regularLegal : allLegal;

  if (difficulty === 'easy') {
    const scored = legal.map((move) => {
      const { nextState, gaveCheckmate, gaveCheck } = executeChessMove(state, move);
      let s = evaluateBoardForColor(nextState.board, cpuColor);
      if (gaveCheckmate) s += 50000;
      else if (gaveCheck) s += 35;
      return { move, s };
    });
    scored.sort((a, b) => b.s - a.s);
    if (Math.random() < 0.55) {
      const pool = scored.slice(0, Math.min(3, scored.length));
      return pool[Math.floor(Math.random() * pool.length)].move;
    }
    return legal[Math.floor(Math.random() * legal.length)];
  }

  // Keep search snappy on the larger 10x14 board
  const searchDepth =
    state.variant === 'sonho-febril'
      ? difficulty === 'hard'
        ? 1
        : 1
      : difficulty === 'hard'
        ? 2
        : 1;

  const ordered = orderMoves(legal);
  let bestScore = -Infinity;
  let bestMoves: ChessMove[] = [];

  for (const move of ordered) {
    const { nextState, gaveCheckmate } = executeChessMove(state, move);
    if (gaveCheckmate) return move;
    const score = minimax(nextState, searchDepth, -Infinity, Infinity, false, cpuColor);
    if (score > bestScore) {
      bestScore = score;
      bestMoves = [move];
    } else if (score === bestScore) {
      bestMoves.push(move);
    }
  }

  return bestMoves[Math.floor(Math.random() * bestMoves.length)] ?? legal[0];
}
