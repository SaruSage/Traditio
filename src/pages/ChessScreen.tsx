import { useEffect, useMemo, useRef, useState } from 'react';
import { ChessPieceSvg } from '../components/ChessPieces';
import {
  cloneBoard,
  createInitialGameState,
  decodePieceCode,
  deserializeBoard,
  encodePieceCode,
  executeChessMove,
  findKing,
  getBoardDimensions,
  getLegalMovesForSquare,
  isKingInCheck,
  pickCpuMove,
  PIECE_NAMES_PT,
  serializeBoard,
  type Board,
  type ChessGameState,
  type ChessMove,
  type ChessPiece,
  type ChessVariant,
  type CpuDifficulty,
  type PieceColor,
  type Square,
} from '../utils/chessEngine';
import {
  cancelWaitingRoom,
  createChessRoom,
  joinChessRoom,
  requestOrAcceptRematch,
  resignChessGame,
  submitChessMove,
  subscribeChessRoom,
  subscribeOpenChessRooms,
  type ChessLastMoveRecord,
  type ChessPlayerInfo,
  type ChessRoomData,
  type OpenChessRoomSummary,
} from '../services/chessMultiplayer';
import { loadSession } from '../utils/sessionStorage';
import { loadManagedUsers } from '../utils/adminStore';

interface ChessScreenProps {
  onBack: () => void;
  mode?: 'online' | 'cpu';
}

const CPU_DIFF_LABELS: Record<CpuDifficulty, string> = {
  easy: 'Fácil',
  medium: 'Médio',
  hard: 'Difícil',
};

const VARIANT_LABELS: Record<ChessVariant, string> = {
  convencional: 'Convencional',
  'sonho-febril': 'Sonho Febril',
};

const ALL_FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];

interface FlyingPieceState {
  piece: ChessPiece;
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
  started: boolean;
}

interface ScorePopup {
  id: number;
  by: PieceColor;
  total: number;
  detail: string;
}

function getCurrentPlayerIdentity(): { userId: string; name: string; photoUrl: string | null } {
  const session = loadSession();
  if (session) {
    const userId = session.userId || `user-${session.createdAt}`;
    const managed = loadManagedUsers().find((u) => u.id === userId);
    return {
      userId,
      name: managed?.fullName || session.fullName || 'Jogador',
      photoUrl: managed?.photoUrl || session.photoUrl || null,
    };
  }
  let guestId = '';
  try {
    guestId = window.sessionStorage.getItem('traditio_chess_guest_id') || '';
    if (!guestId) {
      guestId = `guest-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      window.sessionStorage.setItem('traditio_chess_guest_id', guestId);
    }
  } catch {
    guestId = `guest-${Date.now()}`;
  }
  return { userId: guestId, name: 'Convidado', photoUrl: null };
}

function getInitials(name: string): string {
  if (name.toUpperCase().startsWith('CPU')) return 'CPU';
  const parts = name
    .replace(/[^a-zA-ZÀ-ÿ0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function parsePieceCode(code: string): ChessPiece | null {
  return decodePieceCode(code);
}

function formatScorePopupDetail(lastMove: ChessLastMoveRecord): string {
  if (lastMove.isMount) {
    return 'Embarcou! Faça sua jogada';
  }
  const tags: string[] = [];
  if (lastMove.capturedCode) {
    const cap = parsePieceCode(lastMove.capturedCode);
    if (cap) tags.push(`${PIECE_NAMES_PT[cap.type]} +${lastMove.score.capturePoints}`);
  }
  if (lastMove.gaveCheckmate) {
    tags.push(`Xeque-Mate +${lastMove.score.checkmatePoints}`);
  } else if (lastMove.gaveCheck) {
    tags.push(`Xeque +${lastMove.score.checkPoints}`);
  }
  if (tags.length === 0) {
    return `+${lastMove.score.total} jogada`;
  }
  return `+${lastMove.score.total} (${tags.join(' • ')})`;
}

function PlayerCard({
  player,
  color,
  isTurn,
  isSelf,
  inCheck,
  popup,
}: {
  player: ChessPlayerInfo | null;
  color: PieceColor;
  isTurn: boolean;
  isSelf: boolean;
  inCheck: boolean;
  popup: ScorePopup | null;
}) {
  const name = player?.name || (isSelf ? 'Você' : 'Aguardando...');
  const score = player?.score ?? 0;
  const photoUrl = player?.photoUrl ?? null;

  return (
    <div
      className={`chess-player-card ${isTurn ? 'chess-player-card--active' : ''} ${
        inCheck ? 'chess-player-card--check' : ''
      }`}
    >
      <div className="chess-player-avatar-wrap">
        {photoUrl ? (
          <img src={photoUrl} alt={name} className="chess-player-avatar" />
        ) : (
          <span className="chess-player-avatar-fallback">{getInitials(name)}</span>
        )}
        <span
          className={`chess-color-dot chess-color-dot--${color}`}
          title={color === 'w' ? 'Peças Brancas' : 'Peças Pretas'}
        />
      </div>

      <div className="chess-player-meta">
        <div className="chess-player-name-row">
          <span className="chess-player-name">{name}</span>
          {isSelf && <span className="chess-self-tag">VOCÊ</span>}
        </div>
        <div className="chess-player-sub-row">
          <span className="chess-player-side-label">
            {color === 'w' ? 'Brancas' : 'Pretas'}
          </span>
          {inCheck ? (
            <span className="chess-turn-pill chess-turn-pill--check">EM XEQUE!</span>
          ) : isTurn ? (
            <span className="chess-turn-pill">SUA VEZ</span>
          ) : null}
        </div>
      </div>

      <div className="chess-player-score-box">
        <span className="chess-player-score-label">PONTOS</span>
        <span className="chess-player-score-value">{score}</span>
        {popup && popup.by === color && (
          <span key={popup.id} className="chess-score-popup">
            {popup.detail}
          </span>
        )}
      </div>
    </div>
  );
}

export function ChessScreen({ onBack, mode = 'online' }: ChessScreenProps) {
  const isCpuMode = mode === 'cpu';
  const me = useMemo(() => getCurrentPlayerIdentity(), []);

  // Room & multiplayer state
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [myColor, setMyColor] = useState<PieceColor>('w');
  const [room, setRoom] = useState<ChessRoomData | null>(null);
  const [openRooms, setOpenRooms] = useState<OpenChessRoomSummary[]>([]);
  const [joinInput, setJoinInput] = useState('');
  const [selectedVariant, setSelectedVariant] = useState<ChessVariant>('convencional');
  const [preferredColor, setPreferredColor] = useState<PieceColor | 'random'>('w');
  const [cpuDifficulty, setCpuDifficulty] = useState<CpuDifficulty>('medium');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Interactive board state
  const [displayBoard, setDisplayBoard] = useState<Board>(() => createInitialGameState('convencional').board);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [pendingPromotionMoves, setPendingPromotionMoves] = useState<ChessMove[] | null>(null);
  const [vanishingSquare, setVanishingSquare] = useState<Square | null>(null);
  const [ejectedSquareHighlight, setEjectedSquareHighlight] = useState<Square | null>(null);
  const [flyingPiece, setFlyingPiece] = useState<FlyingPieceState | null>(null);
  const [isAnimating, setIsAnimating] = useState(false);
  const [scorePopup, setScorePopup] = useState<ScorePopup | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);

  const lastAnimatedMoveRef = useRef<number>(0);
  const displayBoardRef = useRef<Board>(displayBoard);
  const animTimersRef = useRef<number[]>([]);

  useEffect(() => {
    displayBoardRef.current = displayBoard;
  }, [displayBoard]);

  const clearAnimTimers = () => {
    for (const id of animTimersRef.current) {
      window.clearTimeout(id);
    }
    animTimersRef.current = [];
  };

  useEffect(() => {
    return () => clearAnimTimers();
  }, []);

  // Subscribe to open rooms while in online lobby
  useEffect(() => {
    if (isCpuMode || roomCode) return;
    return subscribeOpenChessRooms((rooms) => {
      setOpenRooms(rooms);
    });
  }, [isCpuMode, roomCode]);

  // Subscribe to active online room
  useEffect(() => {
    if (isCpuMode || !roomCode) return;
    return subscribeChessRoom(roomCode, (nextRoom) => {
      setRoom(nextRoom);
    });
  }, [isCpuMode, roomCode]);

  // Sync & animate incoming moves (including capture vanish-before-arrive & mount/eject sequences)
  useEffect(() => {
    if (!room) return;
    const activeVariant: ChessVariant = room.variant ?? 'convencional';
    const { rows, cols } = getBoardDimensions(activeVariant);
    const serverBoard = deserializeBoard(room.boardFlat, rows, cols);

    // Fresh match or rematch reset
    if (room.moveCount === 0) {
      clearAnimTimers();
      lastAnimatedMoveRef.current = 0;
      setVanishingSquare(null);
      setEjectedSquareHighlight(null);
      setFlyingPiece(null);
      setIsAnimating(false);
      setSelectedSquare(null);
      setPendingPromotionMoves(null);
      setDisplayBoard(serverBoard);
      return;
    }

    // Already animated this move
    if (room.moveCount <= lastAnimatedMoveRef.current) {
      return;
    }

    const lastMove = room.lastMove;
    const isSingleStep = room.moveCount === lastAnimatedMoveRef.current + 1 && lastMove !== null;
    lastAnimatedMoveRef.current = room.moveCount;

    if (!isSingleStep || !lastMove) {
      clearAnimTimers();
      setVanishingSquare(null);
      setEjectedSquareHighlight(null);
      setFlyingPiece(null);
      setIsAnimating(false);
      setDisplayBoard(serverBoard);
      return;
    }

    // Trigger floating score/action popup
    setScorePopup({
      id: Date.now(),
      by: lastMove.by,
      total: lastMove.score.total,
      detail: formatScorePopupDetail(lastMove),
    });
    const popupTimer = window.setTimeout(() => {
      setScorePopup((cur) => (cur && cur.by === lastMove.by ? null : cur));
    }, 2400);
    animTimersRef.current.push(popupTimer);

    const movingPiece = parsePieceCode(lastMove.pieceCode);
    if (!movingPiece) {
      setDisplayBoard(serverBoard);
      return;
    }

    const prevBoard = cloneBoard(displayBoardRef.current);
    const boardDimMatch =
      prevBoard.length === rows && (prevBoard[0]?.length ?? 0) === cols;
    if (!boardDimMatch) {
      setDisplayBoard(serverBoard);
      return;
    }

    const hasCapture =
      !lastMove.isMount &&
      Boolean(lastMove.capturedCode) &&
      lastMove.capturedRow !== null &&
      lastMove.capturedCol !== null;

    clearAnimTimers();
    setIsAnimating(true);
    setSelectedSquare(null);

    const startGlide = () => {
      const midBoard = cloneBoard(prevBoard);
      midBoard[lastMove.fromRow][lastMove.fromCol] = null;
      if (hasCapture && lastMove.capturedRow !== null && lastMove.capturedCol !== null) {
        midBoard[lastMove.capturedRow][lastMove.capturedCol] = null;
      }
      if (!lastMove.isMount) {
        midBoard[lastMove.toRow][lastMove.toCol] = null;
      }

      setVanishingSquare(null);
      setDisplayBoard(midBoard);
      setFlyingPiece({
        piece: movingPiece,
        fromRow: lastMove.fromRow,
        fromCol: lastMove.fromCol,
        toRow: lastMove.toRow,
        toCol: lastMove.toCol,
        started: false,
      });

      const frameTimer = window.setTimeout(() => {
        setFlyingPiece((prev) => (prev ? { ...prev, started: true } : null));
      }, 20);
      animTimersRef.current.push(frameTimer);

      const settleTimer = window.setTimeout(() => {
        setFlyingPiece(null);
        setDisplayBoard(serverBoard);
        setIsAnimating(false);
        if (
          lastMove.ejectedCode &&
          lastMove.ejectedRow !== null &&
          lastMove.ejectedRow !== undefined &&
          lastMove.ejectedCol !== null &&
          lastMove.ejectedCol !== undefined
        ) {
          setEjectedSquareHighlight({ row: lastMove.ejectedRow, col: lastMove.ejectedCol });
          const ejTimer = window.setTimeout(() => setEjectedSquareHighlight(null), 650);
          animTimersRef.current.push(ejTimer);
        }
      }, 250);
      animTimersRef.current.push(settleTimer);
    };

    if (hasCapture && lastMove.capturedRow !== null && lastMove.capturedCol !== null) {
      // Phase 1: Captured piece disappears completely BEFORE the attacker moves in
      setVanishingSquare({ row: lastMove.capturedRow, col: lastMove.capturedCol });
      const vanishTimer = window.setTimeout(startGlide, 210);
      animTimersRef.current.push(vanishTimer);
    } else {
      startGlide();
    }
  }, [room]);

  // Derived chess engine state from room
  const gameState: ChessGameState | null = useMemo(() => {
    if (!room) return null;
    const activeVariant: ChessVariant = room.variant ?? 'convencional';
    const { rows, cols } = getBoardDimensions(activeVariant);
    return {
      variant: activeVariant,
      rows,
      cols,
      board: deserializeBoard(room.boardFlat, rows, cols),
      turn: room.turn,
      castling: room.castling,
      enPassant:
        room.enPassantRow !== null && room.enPassantCol !== null
          ? { row: room.enPassantRow, col: room.enPassantCol }
          : null,
      moveCount: room.moveCount,
    };
  }, [room]);

  const legalMovesForSelected: ChessMove[] = useMemo(() => {
    if (!gameState || !selectedSquare || !room || room.status !== 'playing') return [];
    if (gameState.turn !== myColor) return [];
    return getLegalMovesForSquare(gameState, selectedSquare);
  }, [gameState, selectedSquare, room, myColor]);

  const legalTargetsMap = useMemo(() => {
    const map = new Map<string, ChessMove[]>();
    for (const move of legalMovesForSelected) {
      const key = `${move.to.row},${move.to.col}`;
      const list = map.get(key) ?? [];
      list.push(move);
      map.set(key, list);
    }
    return map;
  }, [legalMovesForSelected]);

  const whiteInCheck = useMemo(() => {
    if (!gameState) return false;
    return isKingInCheck(gameState.board, 'w');
  }, [gameState]);

  const blackInCheck = useMemo(() => {
    if (!gameState) return false;
    return isKingInCheck(gameState.board, 'b');
  }, [gameState]);

  const checkedKingSquare = useMemo(() => {
    if (!gameState) return null;
    if (whiteInCheck) return findKing(gameState.board, 'w');
    if (blackInCheck) return findKing(gameState.board, 'b');
    return null;
  }, [gameState, whiteInCheck, blackInCheck]);

  function buildLocalCpuRoom(
    chosenColor: PieceColor,
    diff: CpuDifficulty,
    variant: ChessVariant,
  ): ChessRoomData {
    const initial = createInitialGameState(variant);
    const now = Date.now();
    const humanInfo: ChessPlayerInfo = {
      userId: me.userId,
      name: me.name,
      photoUrl: me.photoUrl,
      score: 0,
    };
    const cpuInfo: ChessPlayerInfo = {
      userId: 'cpu',
      name: `CPU (${CPU_DIFF_LABELS[diff]})`,
      photoUrl: null,
      score: 0,
    };
    return {
      code: 'CPU',
      variant,
      status: 'playing',
      createdAt: now,
      updatedAt: now,
      hostColor: chosenColor,
      white: chosenColor === 'w' ? humanInfo : cpuInfo,
      black: chosenColor === 'b' ? humanInfo : cpuInfo,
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
  }

  function handleStartCpuMatch() {
    const chosenColor: PieceColor =
      preferredColor === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : preferredColor;
    lastAnimatedMoveRef.current = 0;
    setMyColor(chosenColor);
    setRoomCode('CPU');
    setRoom(buildLocalCpuRoom(chosenColor, cpuDifficulty, selectedVariant));
  }

  function applyLocalMoveToRoom(currentRoom: ChessRoomData, currentState: ChessGameState, move: ChessMove): ChessRoomData {
    const moverColor = move.piece.color;
    const result = executeChessMove(currentState, move);
    const prevScore =
      moverColor === 'w' ? (currentRoom.white?.score ?? 0) : (currentRoom.black?.score ?? 0);
    const newScore = prevScore + result.score.total;

    const lastMoveRecord: ChessLastMoveRecord = {
      moveNumber: result.nextState.moveCount,
      by: moverColor,
      fromRow: move.from.row,
      fromCol: move.from.col,
      toRow: move.to.row,
      toCol: move.to.col,
      pieceCode: encodePieceCode(move.piece),
      capturedCode: move.captured ? encodePieceCode(move.captured) : null,
      capturedRow: move.capturedSquare ? move.capturedSquare.row : null,
      capturedCol: move.capturedSquare ? move.capturedSquare.col : null,
      promotion: move.promotion ?? null,
      isCastling: move.isCastling ?? null,
      isEnPassant: Boolean(move.isEnPassant),
      isMount: Boolean(move.isMount),
      ejectedCode: result.ejectedPiece ? encodePieceCode(result.ejectedPiece) : null,
      ejectedRow: result.ejectedSquare ? result.ejectedSquare.row : null,
      ejectedCol: result.ejectedSquare ? result.ejectedSquare.col : null,
      gaveCheck: result.gaveCheck,
      gaveCheckmate: result.gaveCheckmate,
      score: result.score,
    };

    const nextStatus = result.status === 'playing' ? 'playing' : 'finished';
    const nextWinner =
      result.status === 'checkmate'
        ? moverColor
        : result.status === 'stalemate' || result.status === 'draw'
          ? 'draw'
          : null;
    const nextEndReason =
      result.status === 'checkmate'
        ? 'checkmate'
        : result.status === 'stalemate'
          ? 'stalemate'
          : result.status === 'draw'
            ? 'draw'
            : null;

    return {
      ...currentRoom,
      boardFlat: serializeBoard(result.nextState.board),
      turn: result.nextState.turn,
      castling: result.nextState.castling,
      enPassantRow: result.nextState.enPassant ? result.nextState.enPassant.row : null,
      enPassantCol: result.nextState.enPassant ? result.nextState.enPassant.col : null,
      moveCount: result.nextState.moveCount,
      lastMove: lastMoveRecord,
      white:
        moverColor === 'w' && currentRoom.white
          ? { ...currentRoom.white, score: newScore }
          : currentRoom.white,
      black:
        moverColor === 'b' && currentRoom.black
          ? { ...currentRoom.black, score: newScore }
          : currentRoom.black,
      status: nextStatus,
      winner: nextWinner,
      endReason: nextEndReason,
      updatedAt: Date.now(),
    };
  }

  // Trigger CPU move automatically when it's CPU's turn
  useEffect(() => {
    if (!isCpuMode || !room || !gameState || room.status !== 'playing' || isAnimating) return;
    if (room.turn === myColor) return;

    const timer = window.setTimeout(() => {
      const cpuMove = pickCpuMove(gameState, cpuDifficulty);
      if (!cpuMove) return;
      setRoom((prev) => {
        if (!prev || prev.status !== 'playing' || prev.turn === myColor) return prev;
        const v: ChessVariant = prev.variant ?? 'convencional';
        const { rows, cols } = getBoardDimensions(v);
        const prevState: ChessGameState = {
          variant: v,
          rows,
          cols,
          board: deserializeBoard(prev.boardFlat, rows, cols),
          turn: prev.turn,
          castling: prev.castling,
          enPassant:
            prev.enPassantRow !== null && prev.enPassantCol !== null
              ? { row: prev.enPassantRow, col: prev.enPassantCol }
              : null,
          moveCount: prev.moveCount,
        };
        return applyLocalMoveToRoom(prev, prevState, cpuMove);
      });
    }, 440);

    return () => window.clearTimeout(timer);
  }, [isCpuMode, room, gameState, myColor, isAnimating, cpuDifficulty]);

  async function handleCreateRoom() {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await createChessRoom(me, preferredColor, selectedVariant);
      setMyColor(res.myColor);
      setRoomCode(res.code);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Não foi possível criar a sala.');
    } finally {
      setBusy(false);
    }
  }

  async function handleJoinRoom(codeToJoin?: string) {
    if (busy) return;
    const targetCode = (codeToJoin ?? joinInput).trim().toUpperCase();
    if (targetCode.length !== 4) {
      setErrorMsg('Digite o código de 4 caracteres da sala.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await joinChessRoom(targetCode, me);
      setMyColor(res.myColor);
      setRoomCode(res.code);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Não foi possível entrar na sala.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCommitMove(move: ChessMove) {
    if (!room || !gameState || !roomCode || isAnimating) return;

    if (isCpuMode) {
      setSelectedSquare(null);
      setPendingPromotionMoves(null);
      setRoom((prev) => (prev ? applyLocalMoveToRoom(prev, gameState, move) : prev));
      return;
    }

    const result = executeChessMove(gameState, move);
    const currentMoverScore =
      myColor === 'w' ? (room.white?.score ?? 0) : (room.black?.score ?? 0);
    const newMoverScore = currentMoverScore + result.score.total;

    const lastMoveRecord: ChessLastMoveRecord = {
      moveNumber: result.nextState.moveCount,
      by: myColor,
      fromRow: move.from.row,
      fromCol: move.from.col,
      toRow: move.to.row,
      toCol: move.to.col,
      pieceCode: encodePieceCode(move.piece),
      capturedCode: move.captured ? encodePieceCode(move.captured) : null,
      capturedRow: move.capturedSquare ? move.capturedSquare.row : null,
      capturedCol: move.capturedSquare ? move.capturedSquare.col : null,
      promotion: move.promotion ?? null,
      isCastling: move.isCastling ?? null,
      isEnPassant: Boolean(move.isEnPassant),
      isMount: Boolean(move.isMount),
      ejectedCode: result.ejectedPiece ? encodePieceCode(result.ejectedPiece) : null,
      ejectedRow: result.ejectedSquare ? result.ejectedSquare.row : null,
      ejectedCol: result.ejectedSquare ? result.ejectedSquare.col : null,
      gaveCheck: result.gaveCheck,
      gaveCheckmate: result.gaveCheckmate,
      score: result.score,
    };

    const nextStatus = result.status === 'playing' ? 'playing' : 'finished';
    const nextWinner =
      result.status === 'checkmate'
        ? myColor
        : result.status === 'stalemate' || result.status === 'draw'
          ? 'draw'
          : null;
    const nextEndReason =
      result.status === 'checkmate'
        ? 'checkmate'
        : result.status === 'stalemate'
          ? 'stalemate'
          : result.status === 'draw'
            ? 'draw'
            : null;

    setSelectedSquare(null);
    setPendingPromotionMoves(null);

    try {
      await submitChessMove(roomCode, {
        boardFlat: serializeBoard(result.nextState.board),
        turn: result.nextState.turn,
        castling: result.nextState.castling,
        enPassantRow: result.nextState.enPassant ? result.nextState.enPassant.row : null,
        enPassantCol: result.nextState.enPassant ? result.nextState.enPassant.col : null,
        moveCount: result.nextState.moveCount,
        lastMove: lastMoveRecord,
        moverColor: myColor,
        newMoverScore,
        status: nextStatus,
        winner: nextWinner,
        endReason: nextEndReason,
      });
    } catch {
      setErrorMsg('Falha ao enviar jogada. Tente novamente.');
    }
  }

  function handleSquareTap(row: number, col: number) {
    if (!room || !gameState || room.status !== 'playing' || isAnimating) return;
    if (gameState.turn !== myColor) return;

    const tappedPiece = gameState.board[row][col];

    // If a piece is already selected and user taps a legal destination square
    if (selectedSquare) {
      const candidates = legalTargetsMap.get(`${row},${col}`);
      if (candidates && candidates.length > 0) {
        if (candidates.length > 1 && candidates[0].promotion) {
          setPendingPromotionMoves(candidates);
        } else {
          void handleCommitMove(candidates[0]);
        }
        return;
      }

      // Tapping the same square deselects
      if (selectedSquare.row === row && selectedSquare.col === col) {
        setSelectedSquare(null);
        return;
      }
    }

    // Select own piece
    if (tappedPiece && tappedPiece.color === myColor) {
      setSelectedSquare({ row, col });
    } else {
      setSelectedSquare(null);
    }
  }

  async function handleCopyCode() {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  }

  async function handleLeaveOrCancel() {
    if (!isCpuMode && roomCode && room?.status === 'waiting') {
      await cancelWaitingRoom(roomCode);
    }
    setRoomCode(null);
    setRoom(null);
    setConfirmResign(false);
    setErrorMsg(null);
    lastAnimatedMoveRef.current = 0;
  }

  async function handleResign() {
    if (!roomCode) return;
    setConfirmResign(false);
    if (isCpuMode) {
      const winner: PieceColor = myColor === 'w' ? 'b' : 'w';
      setRoom((prev) =>
        prev ? { ...prev, status: 'finished', winner, endReason: 'resign', updatedAt: Date.now() } : prev,
      );
      return;
    }
    await resignChessGame(roomCode, myColor);
  }

  // Board orientation & dynamic dimensions (8x8 Convencional vs 10x14 Sonho Febril)
  const activeVariant: ChessVariant = room?.variant ?? selectedVariant;
  const { rows: boardRows, cols: boardCols } = getBoardDimensions(activeVariant);
  const flipped = myColor === 'b';
  const toVisualRow = (r: number) => (flipped ? boardRows - 1 - r : r);
  const toVisualCol = (c: number) => (flipped ? boardCols - 1 - c : c);

  const opponentColor: PieceColor = myColor === 'w' ? 'b' : 'w';
  const myPlayerInfo = room ? (myColor === 'w' ? room.white : room.black) : null;
  const opponentInfo = room ? (opponentColor === 'w' ? room.white : room.black) : null;

  // 1) LOBBY VIEW
  if (!roomCode) {
    if (isCpuMode) {
      return (
        <main className="games-screen chess-screen" aria-label="Xadrez — Solo vs CPU">
          <header className="chess-lobby-header">
            <button type="button" className="chess-back-pill" onClick={onBack}>
              ← VOLTAR
            </button>
            <div className="chess-lobby-title-wrap">
              <h1 className="chess-lobby-title">XADREZ</h1>
              <span className="chess-lobby-sub">1 PLAYER • CONTRA CPU</span>
            </div>
            <span className="chess-header-spacer" aria-hidden="true" />
          </header>

          <div className="chess-lobby-body">
            <div className="chess-me-strip">
              {me.photoUrl ? (
                <img src={me.photoUrl} alt={me.name} className="chess-me-avatar" />
              ) : (
                <span className="chess-me-avatar-fallback">{getInitials(me.name)}</span>
              )}
              <div className="chess-me-info">
                <span className="chess-me-label">JOGANDO COMO</span>
                <span className="chess-me-name">{me.name}</span>
              </div>
            </div>

            <section className="chess-panel-card">
              <h2 className="chess-panel-title">Modo de Jogo</h2>
              <div className="chess-color-picker" role="radiogroup" aria-label="Modo de jogo">
                <button
                  type="button"
                  className={`chess-color-choice ${
                    selectedVariant === 'convencional' ? 'chess-color-choice--active' : ''
                  }`}
                  onClick={() => setSelectedVariant('convencional')}
                >
                  <span>♟ Convencional</span>
                  <span className="chess-choice-sub">Tabuleiro 8×8 clássico</span>
                </button>
                <button
                  type="button"
                  className={`chess-color-choice chess-color-choice--febril ${
                    selectedVariant === 'sonho-febril' ? 'chess-color-choice--active' : ''
                  }`}
                  onClick={() => setSelectedVariant('sonho-febril')}
                >
                  <span>✨ Sonho Febril</span>
                  <span className="chess-choice-sub">10×14 • Embarque em Cavalos e Torres</span>
                </button>
              </div>

              <h2 className="chess-panel-title" style={{ marginTop: 6 }}>
                Dificuldade da CPU
              </h2>
              <div className="chess-color-picker" role="radiogroup" aria-label="Dificuldade">
                {(['easy', 'medium', 'hard'] as CpuDifficulty[]).map((diff) => (
                  <button
                    key={diff}
                    type="button"
                    className={`chess-color-choice ${
                      cpuDifficulty === diff ? 'chess-color-choice--active' : ''
                    }`}
                    onClick={() => setCpuDifficulty(diff)}
                  >
                    {CPU_DIFF_LABELS[diff]}
                  </button>
                ))}
              </div>

              <h2 className="chess-panel-title" style={{ marginTop: 6 }}>
                Escolha suas Peças
              </h2>
              <div className="chess-color-picker" role="radiogroup" aria-label="Cor das peças">
                <button
                  type="button"
                  className={`chess-color-choice ${
                    preferredColor === 'w' ? 'chess-color-choice--active' : ''
                  }`}
                  onClick={() => setPreferredColor('w')}
                >
                  ♔ Brancas
                </button>
                <button
                  type="button"
                  className={`chess-color-choice ${
                    preferredColor === 'b' ? 'chess-color-choice--active' : ''
                  }`}
                  onClick={() => setPreferredColor('b')}
                >
                  ♚ Pretas
                </button>
                <button
                  type="button"
                  className={`chess-color-choice ${
                    preferredColor === 'random' ? 'chess-color-choice--active' : ''
                  }`}
                  onClick={() => setPreferredColor('random')}
                >
                  🎲 Aleatório
                </button>
              </div>

              <button type="button" className="chess-primary-btn" onClick={handleStartCpuMatch}>
                INICIAR PARTIDA
              </button>
            </section>
          </div>
        </main>
      );
    }

    return (
      <main className="games-screen chess-screen" aria-label="Xadrez — 2 Players">
        <header className="chess-lobby-header">
          <button type="button" className="chess-back-pill" onClick={onBack}>
            ← VOLTAR
          </button>
          <div className="chess-lobby-title-wrap">
            <h1 className="chess-lobby-title">XADREZ</h1>
            <span className="chess-lobby-sub">2 PLAYERS • ONLINE</span>
          </div>
          <span className="chess-header-spacer" aria-hidden="true" />
        </header>

        <div className="chess-lobby-body">
          {/* Player identity preview */}
          <div className="chess-me-strip">
            {me.photoUrl ? (
              <img src={me.photoUrl} alt={me.name} className="chess-me-avatar" />
            ) : (
              <span className="chess-me-avatar-fallback">{getInitials(me.name)}</span>
            )}
            <div className="chess-me-info">
              <span className="chess-me-label">JOGANDO COMO</span>
              <span className="chess-me-name">{me.name}</span>
            </div>
          </div>

          {/* Create Room Card */}
          <section className="chess-panel-card">
            <h2 className="chess-panel-title">Criar Nova Partida</h2>
            <p className="chess-panel-desc">
              Escolha o modo, suas peças e envie o código para seu amigo entrar pelo celular dele.
            </p>
            <div className="chess-color-picker" role="radiogroup" aria-label="Modo de jogo">
              <button
                type="button"
                className={`chess-color-choice ${
                  selectedVariant === 'convencional' ? 'chess-color-choice--active' : ''
                }`}
                onClick={() => setSelectedVariant('convencional')}
              >
                <span>♟ Convencional</span>
                <span className="chess-choice-sub">Tabuleiro 8×8 clássico</span>
              </button>
              <button
                type="button"
                className={`chess-color-choice chess-color-choice--febril ${
                  selectedVariant === 'sonho-febril' ? 'chess-color-choice--active' : ''
                }`}
                onClick={() => setSelectedVariant('sonho-febril')}
              >
                <span>✨ Sonho Febril</span>
                <span className="chess-choice-sub">10×14 • Embarque em Cavalos e Torres</span>
              </button>
            </div>
            <h3 className="chess-panel-subtitle">Escolha suas Peças</h3>
            <div className="chess-color-picker" role="radiogroup" aria-label="Cor das peças">
              <button
                type="button"
                className={`chess-color-choice ${preferredColor === 'w' ? 'chess-color-choice--active' : ''}`}
                onClick={() => setPreferredColor('w')}
              >
                ♔ Brancas
              </button>
              <button
                type="button"
                className={`chess-color-choice ${preferredColor === 'b' ? 'chess-color-choice--active' : ''}`}
                onClick={() => setPreferredColor('b')}
              >
                ♚ Pretas
              </button>
              <button
                type="button"
                className={`chess-color-choice ${preferredColor === 'random' ? 'chess-color-choice--active' : ''}`}
                onClick={() => setPreferredColor('random')}
              >
                🎲 Aleatório
              </button>
            </div>
            <button
              type="button"
              className="chess-primary-btn"
              onClick={handleCreateRoom}
              disabled={busy}
            >
              {busy ? 'CRIANDO SALA...' : 'CRIAR SALA'}
            </button>
          </section>

          {/* Join Room by Code */}
          <section className="chess-panel-card">
            <h2 className="chess-panel-title">Entrar com Código</h2>
            <div className="chess-join-row">
              <input
                type="text"
                className="chess-code-input"
                placeholder="EX: A7K2"
                maxLength={4}
                value={joinInput}
                onChange={(e) => {
                  setErrorMsg(null);
                  setJoinInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4));
                }}
              />
              <button
                type="button"
                className="chess-secondary-btn"
                onClick={() => void handleJoinRoom()}
                disabled={busy || joinInput.trim().length < 4}
              >
                ENTRAR
              </button>
            </div>
          </section>

          {/* Open Waiting Rooms */}
          {openRooms.length > 0 && (
            <section className="chess-panel-card">
              <h2 className="chess-panel-title">Salas Aguardando Adversário</h2>
              <div className="chess-open-rooms-list">
                {openRooms.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    className="chess-open-room-item"
                    onClick={() => void handleJoinRoom(item.code)}
                    disabled={busy}
                  >
                    <div className="chess-open-room-left">
                      {item.hostPhotoUrl ? (
                        <img src={item.hostPhotoUrl} alt={item.hostName} className="chess-open-room-avatar" />
                      ) : (
                        <span className="chess-open-room-fallback">{getInitials(item.hostName)}</span>
                      )}
                      <div className="chess-open-room-text">
                        <span className="chess-open-room-host">{item.hostName}</span>
                        <span className="chess-open-room-meta">
                          {VARIANT_LABELS[item.variant ?? 'convencional']} • Cód. {item.code} •{' '}
                          {item.hostColor === 'w' ? 'Brancas' : 'Pretas'}
                        </span>
                      </div>
                    </div>
                    <span className="chess-open-room-join">ENTRAR</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {errorMsg && (
            <p className="chess-error-banner" role="alert">
              {errorMsg}
            </p>
          )}
        </div>
      </main>
    );
  }

  // 2) WAITING ROOM VIEW
  if (!room || room.status === 'waiting') {
    return (
      <main className="games-screen chess-screen" aria-label="Xadrez — Aguardando Amigo">
        <header className="chess-lobby-header">
          <button type="button" className="chess-back-pill" onClick={() => void handleLeaveOrCancel()}>
            ← CANCELAR
          </button>
          <div className="chess-lobby-title-wrap">
            <h1 className="chess-lobby-title">XADREZ</h1>
            <span className="chess-lobby-sub">SALA {roomCode}</span>
          </div>
          <span className="chess-header-spacer" aria-hidden="true" />
        </header>

        <div className="chess-waiting-body">
          <div className="chess-waiting-card">
            <span className="chess-waiting-badge">AGUARDANDO ADVERSÁRIO</span>
            <p className="chess-waiting-hint">
              Envie este código para seu amigo digitar em <strong>Xadrez → Entrar com Código</strong>:
            </p>
            <div className="chess-big-code">{roomCode}</div>
            <button type="button" className="chess-primary-btn" onClick={handleCopyCode}>
              {copiedCode ? '✓ CÓDIGO COPIADO!' : 'COPIAR CÓDIGO'}
            </button>
            <p className="chess-waiting-side">
              Você jogará com as peças{' '}
              <strong>{myColor === 'w' ? 'Brancas (começa)' : 'Pretas'}</strong>.
            </p>
            <div className="chess-waiting-pulse" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
          </div>
        </div>
      </main>
    );
  }

  // 3) ACTIVE MATCH / FINISHED VIEW
  const isMyTurn = room.status === 'playing' && room.turn === myColor;
  const isOpponentTurn = room.status === 'playing' && room.turn === opponentColor;
  const myInCheck = myColor === 'w' ? whiteInCheck : blackInCheck;
  const opponentInCheck = opponentColor === 'w' ? whiteInCheck : blackInCheck;

  const endTitle =
    room.winner === 'draw'
      ? 'EMPATE!'
      : room.winner === myColor
        ? 'VITÓRIA!'
        : 'DERROTA';

  const endSubtitle =
    room.endReason === 'checkmate'
      ? 'Xeque-Mate (+120 pts)'
      : room.endReason === 'stalemate'
        ? 'Empate por afogamento'
        : room.endReason === 'draw'
          ? 'Empate por material insuficiente'
          : room.endReason === 'resign'
            ? room.winner === myColor
              ? 'O adversário desistiu'
              : 'Você desistiu da partida'
            : '';

  return (
    <main className="games-screen chess-screen chess-screen--match" aria-label="Partida de Xadrez">
      {/* Compact top bar */}
      <header className="chess-match-topbar">
        <span className="chess-room-chip">
          {isCpuMode ? `CPU • ${CPU_DIFF_LABELS[cpuDifficulty].toUpperCase()}` : `SALA ${roomCode}`}
        </span>
        <span className={`chess-status-chip ${isMyTurn ? 'chess-status-chip--mine' : ''}`}>
          {room.status === 'finished'
            ? endTitle
            : isMyTurn
              ? 'SUA VEZ DE JOGAR'
              : isCpuMode
                ? 'CPU PENSANDO...'
                : 'VEZ DO ADVERSÁRIO'}
        </span>
        <button
          type="button"
          className="chess-topbar-action"
          onClick={() => {
            if (room.status === 'playing') {
              setConfirmResign(true);
            } else {
              void handleLeaveOrCancel();
            }
          }}
        >
          {room.status === 'playing' ? 'Desistir' : 'Sair'}
        </button>
      </header>

      {/* Match vertical layout: Opponent Card -> 96% Square Board -> User Card */}
      <div className="chess-match-stage">
        {/* Opponent Card ABOVE the board */}
        <PlayerCard
          player={opponentInfo}
          color={opponentColor}
          isTurn={isOpponentTurn}
          isSelf={false}
          inCheck={opponentInCheck}
          popup={scorePopup}
        />

        {/* Chessboard (96% square in Convencional, 10x14 proportional in Sonho Febril) */}
        <div
          className={`chess-board-frame ${
            activeVariant === 'sonho-febril' ? 'chess-board-frame--febril' : ''
          }`}
        >
          <div
            className="chess-board-grid"
            style={{
              gridTemplateColumns: `repeat(${boardCols}, 1fr)`,
              gridTemplateRows: `repeat(${boardRows}, 1fr)`,
            }}
            role="grid"
            aria-label="Tabuleiro de Xadrez"
          >
            {Array.from({ length: boardRows }, (_, visRow) =>
              Array.from({ length: boardCols }, (_, visCol) => {
                const row = flipped ? boardRows - 1 - visRow : visRow;
                const col = flipped ? boardCols - 1 - visCol : visCol;
                const isLight = (row + col) % 2 === 0;
                const piece = displayBoard[row]?.[col] ?? null;

                const isSelected =
                  selectedSquare?.row === row && selectedSquare?.col === col;
                const legalForHere = legalTargetsMap.get(`${row},${col}`);
                const isLegalTarget = Boolean(legalForHere && legalForHere.length > 0);
                const isMountTarget = Boolean(isLegalTarget && legalForHere?.[0]?.isMount);
                const isCaptureTarget = Boolean(isLegalTarget && legalForHere?.[0]?.captured);

                const isLastFrom =
                  room.lastMove?.fromRow === row && room.lastMove?.fromCol === col;
                const isLastTo =
                  room.lastMove?.toRow === row && room.lastMove?.toCol === col;
                const isCheckedKing =
                  checkedKingSquare?.row === row && checkedKingSquare?.col === col;
                const isVanishing =
                  vanishingSquare?.row === row && vanishingSquare?.col === col;
                const isEjected =
                  ejectedSquareHighlight?.row === row && ejectedSquareHighlight?.col === col;

                const rankLabel = String(boardRows - row);
                const fileLabel = ALL_FILES[col] ?? '';

                return (
                  <button
                    key={`${row}-${col}`}
                    type="button"
                    className={[
                      'chess-square',
                      isLight ? 'chess-square--light' : 'chess-square--dark',
                      isLastFrom || isLastTo ? 'chess-square--last' : '',
                      isSelected ? 'chess-square--selected' : '',
                      isCheckedKing ? 'chess-square--check' : '',
                      isLegalTarget ? 'chess-square--legal' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => handleSquareTap(row, col)}
                    aria-label={`${fileLabel}${rankLabel}`}
                  >
                    {/* Subtle board coordinates on edges */}
                    {visCol === 0 && (
                      <span className="chess-coord chess-coord--rank">{rankLabel}</span>
                    )}
                    {visRow === boardRows - 1 && (
                      <span className="chess-coord chess-coord--file">{fileLabel}</span>
                    )}

                    {/* Piece */}
                    {piece && (
                      <span
                        className={[
                          'chess-piece-holder',
                          isVanishing ? 'chess-piece-holder--vanish' : '',
                          isEjected ? 'chess-piece-holder--eject' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      >
                        <ChessPieceSvg piece={piece} />
                      </span>
                    )}

                    {/* Legal move indicator */}
                    {isLegalTarget && !isCaptureTarget && !isMountTarget && (
                      <span className="chess-legal-dot" aria-hidden="true" />
                    )}
                    {isCaptureTarget && (
                      <span className="chess-legal-capture" aria-hidden="true" />
                    )}
                    {isMountTarget && (
                      <span className="chess-legal-mount" aria-hidden="true" />
                    )}
                  </button>
                );
              }),
            )}

            {/* Smoothly gliding piece overlay (arrives AFTER captured piece has vanished) */}
            {flyingPiece && (
              <div
                className="chess-flying-piece"
                style={{
                  width: `${100 / boardCols}%`,
                  height: `${100 / boardRows}%`,
                  transform: `translate(${
                    (flyingPiece.started
                      ? toVisualCol(flyingPiece.toCol)
                      : toVisualCol(flyingPiece.fromCol)) * 100
                  }%, ${
                    (flyingPiece.started
                      ? toVisualRow(flyingPiece.toRow)
                      : toVisualRow(flyingPiece.fromRow)) * 100
                  }%)`,
                }}
                aria-hidden="true"
              >
                <ChessPieceSvg piece={flyingPiece.piece} />
              </div>
            )}
          </div>
        </div>

        {/* Own User Card BELOW the board */}
        <PlayerCard
          player={myPlayerInfo}
          color={myColor}
          isTurn={isMyTurn}
          isSelf={true}
          inCheck={myInCheck}
          popup={scorePopup}
        />
      </div>

      {/* Promotion Modal */}
      {pendingPromotionMoves && (
        <div className="chess-modal-backdrop" role="dialog" aria-modal="true" aria-label="Promover Peão">
          <div className="chess-modal-card">
            <h3 className="chess-modal-title">Promover Peão</h3>
            <p className="chess-modal-sub">Escolha a peça para promover:</p>
            <div className="chess-promo-grid">
              {pendingPromotionMoves.map((mv) => (
                <button
                  key={mv.promotion}
                  type="button"
                  className="chess-promo-btn"
                  onClick={() => void handleCommitMove(mv)}
                >
                  <ChessPieceSvg piece={{ color: myColor, type: mv.promotion! }} />
                  <span>{PIECE_NAMES_PT[mv.promotion!]}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Resign Confirmation Modal */}
      {confirmResign && (
        <div className="chess-modal-backdrop" role="dialog" aria-modal="true" aria-label="Desistir da partida">
          <div className="chess-modal-card">
            <h3 className="chess-modal-title">Desistir da partida?</h3>
            <p className="chess-modal-sub">Seu adversário será declarado vencedor.</p>
            <div className="chess-modal-actions">
              <button
                type="button"
                className="chess-secondary-btn"
                onClick={() => setConfirmResign(false)}
              >
                CONTINUAR
              </button>
              <button
                type="button"
                className="chess-danger-btn"
                onClick={() => void handleResign()}
              >
                DESISTIR
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Game Over Modal */}
      {room.status === 'finished' && (
        <div className="chess-modal-backdrop" role="dialog" aria-modal="true" aria-label="Fim de jogo">
          <div className="chess-modal-card chess-gameover-card">
            <h3 className="chess-modal-title chess-gameover-title">{endTitle}</h3>
            <p className="chess-modal-sub">{endSubtitle}</p>

            <div className="chess-final-scores">
              <div className="chess-final-row">
                <span>{myPlayerInfo?.name || 'Você'}</span>
                <strong>{myPlayerInfo?.score ?? 0} pts</strong>
              </div>
              <div className="chess-final-row">
                <span>{opponentInfo?.name || 'Adversário'}</span>
                <strong>{opponentInfo?.score ?? 0} pts</strong>
              </div>
            </div>

            <div className="chess-modal-actions">
              <button
                type="button"
                className="chess-primary-btn"
                onClick={() => {
                  if (isCpuMode) {
                    lastAnimatedMoveRef.current = 0;
                    setRoom(buildLocalCpuRoom(myColor, cpuDifficulty, activeVariant));
                  } else {
                    void requestOrAcceptRematch(roomCode, myColor);
                  }
                }}
                disabled={!isCpuMode && room.rematchBy === myColor}
              >
                {!isCpuMode && room.rematchBy === myColor
                  ? 'AGUARDANDO AMIGO...'
                  : !isCpuMode && room.rematchBy === opponentColor
                    ? 'ACEITAR REVANCHE'
                    : 'JOGAR NOVAMENTE'}
              </button>
              <button
                type="button"
                className="chess-secondary-btn"
                onClick={() => void handleLeaveOrCancel()}
              >
                VOLTAR AO MENU
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
