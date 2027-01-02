import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { applyGameBankDeltaWithReceiptInFirestore } from '../services/traditioFirestore';
import { calculateChessMoveScore } from '../services/chessScoring';
import { loadManagedUsers, updateManagedUser } from '../utils/adminStore';
import { loadSession } from '../utils/sessionStorage';
import { getChessMoveAnimationStyle, type ChessMoveAnimation } from '../utils/chessMoveAnimation';
import { useSystemThemeColor } from '../utils/systemThemeColor';
import {
  createFeverGame,
  getFeverLegalMoves,
  getFeverMountedPiece,
  getFeverPieceAt,
  isFeverCheck,
  isFeverPromotionSquare,
  mountFeverPiece,
  moveFeverPiece,
  unmountFeverPiece,
  type FeverColor,
  type FeverGameState,
  type FeverPieceType,
  type FeverSquare,
} from '../services/febrilChess';

type SoloChessMode = 'classic' | 'fever';

interface SoloChessScreenProps {
  onBack: () => void;
  onBalanceUpdated?: () => void;
}

const FILES = 'abcdefgh';
const FEVER_FILES = 'abcdefghij';
const PIECES: Record<FeverColor, Record<PieceSymbol, string>> = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
};
const MATERIAL_VALUE: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20_000,
};
const FEVER_MATERIAL_VALUE: Record<FeverPieceType, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20_000,
};

function promotionName(piece: 'q' | 'r' | 'b' | 'n'): string {
  return { q: 'Dama', r: 'Torre', b: 'Bispo', n: 'Cavalo' }[piece];
}

function pieceName(piece: FeverPieceType): string {
  return { k: 'rei', q: 'dama', r: 'torre', b: 'bispo', n: 'cavalo', p: 'peão' }[piece];
}

function evaluateClassic(game: Chess, ply: number): number {
  if (game.isCheckmate()) return game.turn() === 'b' ? -100_000 + ply : 100_000 - ply;
  if (game.isDraw()) return 0;

  let score = 0;
  for (const rank of game.board()) {
    for (const piece of rank) {
      if (!piece) continue;
      score += (piece.color === 'b' ? 1 : -1) * MATERIAL_VALUE[piece.type];
    }
  }
  return score;
}

function searchClassic(game: Chess, depth: number, alpha: number, beta: number, ply: number): number {
  if (depth === 0 || game.isGameOver()) return evaluateClassic(game, ply);
  const maximizing = game.turn() === 'b';
  let best = maximizing ? -Infinity : Infinity;
  for (const move of game.moves({ verbose: true })) {
    game.move(move);
    const score = searchClassic(game, depth - 1, alpha, beta, ply + 1);
    game.undo();
    if (maximizing) {
      best = Math.max(best, score);
      alpha = Math.max(alpha, best);
    } else {
      best = Math.min(best, score);
      beta = Math.min(beta, best);
    }
    if (beta <= alpha) break;
  }
  return best;
}

function chooseClassicMove(game: Chess) {
  let bestScore = -Infinity;
  const bestMoves = [];
  for (const move of game.moves({ verbose: true })) {
    game.move(move);
    const score = searchClassic(game, 1, -Infinity, Infinity, 1);
    game.undo();
    if (score > bestScore) {
      bestScore = score;
      bestMoves.length = 0;
      bestMoves.push(move);
    } else if (score === bestScore) {
      bestMoves.push(move);
    }
  }
  return bestMoves[Math.floor(Math.random() * bestMoves.length)] ?? null;
}

function areAdjacent(left: FeverSquare, right: FeverSquare): boolean {
  const fileDistance = Math.abs(FEVER_FILES.indexOf(left[0]) - FEVER_FILES.indexOf(right[0]));
  const rankDistance = Math.abs(Number(left.slice(1)) - Number(right.slice(1)));
  return Math.max(fileDistance, rankDistance) === 1;
}

function getCpuActionStates(state: FeverGameState): FeverGameState[] {
  const actionStates = [state];
  for (const rider of state.pieces) {
    if (
      rider.color !== 'b' ||
      !rider.square ||
      rider.mountedOn ||
      !['b', 'q', 'k'].includes(rider.type)
    ) {
      continue;
    }
    for (const carrier of state.pieces) {
      if (
        carrier.color !== 'b' ||
        !carrier.square ||
        carrier.mountedOn ||
        (carrier.type !== 'r' && carrier.type !== 'n') ||
        getFeverMountedPiece(state, carrier.id)
      ) {
        continue;
      }
      if (areAdjacent(rider.square, carrier.square)) {
        actionStates.push(mountFeverPiece(state, rider.id, carrier.id));
      }
    }
  }

  for (const rider of state.pieces) {
    if (rider.color !== 'b' || !rider.mountedOn) continue;
    const carrier = state.pieces.find((piece) => piece.id === rider.mountedOn);
    if (!carrier?.square) continue;
    const file = FEVER_FILES.indexOf(carrier.square[0]);
    const rank = Number(carrier.square.slice(1));
    for (let fileStep = -1; fileStep <= 1; fileStep += 1) {
      for (let rankStep = -1; rankStep <= 1; rankStep += 1) {
        if (fileStep === 0 && rankStep === 0) continue;
        const destination = `${FEVER_FILES[file + fileStep]}${rank + rankStep}` as FeverSquare;
        if (
          file + fileStep < 0 ||
          file + fileStep >= FEVER_FILES.length ||
          rank + rankStep < 1 ||
          rank + rankStep > 14 ||
          getFeverPieceAt(state, destination)
        ) {
          continue;
        }
        actionStates.push(unmountFeverPiece(state, rider.id, destination));
      }
    }
  }
  return actionStates;
}

function evaluateFeverState(state: FeverGameState, winner: FeverColor | null): number {
  if (winner === 'b') return 100_000;
  if (winner === 'w') return -100_000;
  if (state.draw) return 0;
  return state.pieces.reduce(
    (score, piece) => score + (piece.color === 'b' ? 1 : -1) * FEVER_MATERIAL_VALUE[piece.type],
    0,
  );
}

function chooseFeverTurn(state: FeverGameState): {
  state: FeverGameState;
  winner: FeverColor | null;
  move: { from: FeverSquare; to: FeverSquare };
} | null {
  let bestScore = -Infinity;
  const bestChoices: Array<{
    state: FeverGameState;
    winner: FeverColor | null;
    move: { from: FeverSquare; to: FeverSquare };
  }> = [];
  for (const actionState of getCpuActionStates(state)) {
    for (const piece of actionState.pieces) {
      if (piece.color !== 'b' || !piece.square || piece.mountedOn) continue;
      for (const move of getFeverLegalMoves(actionState, piece.id)) {
        const result = moveFeverPiece(
          actionState,
          piece.id,
          move.from,
          move.to,
          'q',
          move.useFrenzy,
          'solo-cpu',
        );
        const score = evaluateFeverState(result.state, result.winner) +
          (result.gaveCheck ? 25 : 0);
        if (score > bestScore) {
          bestScore = score;
          bestChoices.length = 0;
          bestChoices.push({ state: result.state, winner: result.winner, move });
        } else if (score === bestScore) {
          bestChoices.push({ state: result.state, winner: result.winner, move });
        }
      }
    }
  }
  return bestChoices[Math.floor(Math.random() * bestChoices.length)] ?? null;
}

function SoloPlayerCard({ cpu }: { cpu: boolean }) {
  return (
    <section className={`chess-player-card ${cpu ? 'chess-solo-cpu-card' : ''}`}>
      <div className="chess-player-avatar" aria-hidden="true">{cpu ? '🤖' : '♙'}</div>
      <div className="chess-player-details">
        <span className="chess-player-role">{cpu ? 'ADVERSÁRIO LOCAL' : 'JOGADOR'}</span>
        <strong>{cpu ? 'CPU • Pretas' : 'Você • Brancas'}</strong>
      </div>
    </section>
  );
}

export function SoloChessScreen({ onBack, onBalanceUpdated }: SoloChessScreenProps) {
  const [mode, setMode] = useState<SoloChessMode>('classic');
  const [started, setStarted] = useState(false);
  const [fen, setFen] = useState(() => new Chess().fen());
  const [soloScore, setSoloScore] = useState(0);
  const [gameId, setGameId] = useState('');
  const [payoutState, setPayoutState] = useState<'idle' | 'processing' | 'paid' | 'error'>('idle');
  const [payoutMessage, setPayoutMessage] = useState('');
  const [payoutError, setPayoutError] = useState('');
  const [feverState, setFeverState] = useState<FeverGameState | null>(null);
  const [feverWinner, setFeverWinner] = useState<FeverColor | null>(null);
  const [moveAnimation, setMoveAnimation] = useState<ChessMoveAnimation | null>(null);
  const [selected, setSelected] = useState<Square | null>(null);
  const [selectedFeverId, setSelectedFeverId] = useState<string | null>(null);
  const [heldFeverId, setHeldFeverId] = useState<string | null>(null);
  const [promotion, setPromotion] = useState<{ from: Square; to: Square } | null>(null);
  const [feverPromotion, setFeverPromotion] = useState<{
    pieceId: string;
    from: FeverSquare;
    to: FeverSquare;
    useFrenzy: boolean;
  } | null>(null);
  const [cpuThinking, setCpuThinking] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const longPressTimerRef = useRef<number | null>(null);
  const payoutAttemptRef = useRef<string | null>(null);
  const moveAnimationIdRef = useRef(0);
  const game = useMemo(() => new Chess(fen), [fen]);

  useSystemThemeColor('#080d18');

  useEffect(() => () => {
    if (longPressTimerRef.current !== null) window.clearTimeout(longPressTimerRef.current);
  }, []);

  useEffect(() => {
    if (!started || mode !== 'classic' || game.turn() !== 'b' || game.isGameOver()) return;
    setCpuThinking(true);
    const timer = window.setTimeout(() => {
      const cpuGame = new Chess(fen);
      const move = chooseClassicMove(cpuGame);
      if (move) {
        cpuGame.move(move);
        setMoveAnimation({
          id: ++moveAnimationIdRef.current,
          from: move.from,
          to: move.to,
        });
        setFen(cpuGame.fen());
      }
      setCpuThinking(false);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [fen, game, mode, started]);

  useEffect(() => {
    if (
      !started ||
      mode !== 'fever' ||
      !feverState ||
      feverState.turn !== 'b' ||
      feverWinner ||
      feverState.draw
    ) {
      return;
    }
    setCpuThinking(true);
    const timer = window.setTimeout(() => {
      const choice = chooseFeverTurn(feverState);
      if (choice) {
        setMoveAnimation({
          id: ++moveAnimationIdRef.current,
          ...choice.move,
        });
        setFeverState(choice.state);
        setFeverWinner(choice.winner);
      } else {
        setFeverState({ ...feverState, draw: true });
      }
      setCpuThinking(false);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [feverState, feverWinner, mode, started]);

  const classicLegalMoves = selected
    ? game.moves({ square: selected, verbose: true })
    : [];
  const classicLegalTargets = new Set(classicLegalMoves.map((move) => move.to));
  const feverLegalMoves = selectedFeverId && feverState
    ? getFeverLegalMoves(feverState, selectedFeverId)
    : [];
  const feverLegalTargets = new Set(feverLegalMoves.map((move) => move.to));
  const gameFinished = mode === 'classic'
    ? game.isGameOver()
    : Boolean(feverWinner || feverState?.draw);
  const payoutPending = gameFinished && soloScore > 0 && payoutState !== 'paid';
  const humanTurn = mode === 'classic'
    ? game.turn() === 'w'
    : feverState?.turn === 'w';
  const statusText = !started
    ? ''
    : cpuThinking
      ? 'A CPU está pensando...'
      : gameFinished
        ? mode === 'classic'
          ? game.isCheckmate()
            ? game.turn() === 'w' ? 'Xeque-mate. A CPU venceu.' : 'Xeque-mate. Você venceu!'
            : 'Partida empatada.'
          : feverWinner === 'w'
            ? 'Xeque-mate. Você venceu!'
            : feverWinner === 'b'
              ? 'Xeque-mate. A CPU venceu.'
              : 'Partida empatada.'
        : humanTurn
          ? mode === 'classic'
            ? game.isCheck() ? 'Xeque! Sua vez.' : 'Sua vez de jogar.'
            : feverState && isFeverCheck(feverState, 'w')
              ? 'Xeque! Sua vez no Sonho Febril.'
              : 'Sua vez no Sonho Febril.'
          : mode === 'classic'
            ? game.isCheck() ? 'Xeque na CPU.' : 'Vez da CPU.'
            : feverState && isFeverCheck(feverState, 'b')
              ? 'Xeque na CPU.'
              : 'Vez da CPU.';

  const settleSoloPayout = useCallback(async (completedGameId: string, amount: number) => {
    if (payoutAttemptRef.current === completedGameId) return;
    payoutAttemptRef.current = completedGameId;
    setPayoutState('processing');
    setPayoutError('');

    const session = loadSession();
    if (!session) {
      payoutAttemptRef.current = null;
      setPayoutError('Entre na sua conta para receber os pontos no Banco Nacional.');
      setPayoutState('error');
      return;
    }

    const citizenId = session.userId || `user-${session.createdAt}`;
    const entry = {
      id: `solo-chess-payout-${completedGameId}`,
      type: 'received' as const,
      amount,
      counterparty: `Xadrez solo — ${mode === 'fever' ? 'Sonho Febril' : 'Clássico'}`,
      createdAt: new Date().toLocaleString('pt-BR'),
    };

    try {
      const receipt = await applyGameBankDeltaWithReceiptInFirestore({
        citizenId,
        delta: amount,
        entry,
      });
      if (!receipt) throw new Error('BANK_CREDIT_FAILED');

      const managedUser = loadManagedUsers().find((user) => user.id === citizenId);
      if (managedUser) {
        const transactions = managedUser.bankTransactions ?? [];
        const hasEntry = transactions.some((transaction) => transaction.id === entry.id);
        updateManagedUser(citizenId, {
          bankBalance: receipt.bankBalance,
          bankTransactions: hasEntry ? transactions : [entry, ...transactions].slice(0, 100),
          skipCloudPatch: true,
        });
      }

      setPayoutMessage(
        receipt.applied
          ? `${amount} pontos foram convertidos em S$ ${amount.toFixed(2)} e creditados no Banco Nacional.`
          : 'Esta pontuação já havia sido creditada no Banco Nacional.',
      );
      setPayoutState('paid');
      onBalanceUpdated?.();
    } catch {
      payoutAttemptRef.current = null;
      setPayoutError('Não foi possível confirmar o crédito. Tente novamente antes de iniciar outra partida.');
      setPayoutState('error');
    }
  }, [mode, onBalanceUpdated]);

  useEffect(() => {
    if (!started || !gameFinished || soloScore <= 0 || !gameId || payoutState !== 'idle') return;
    void settleSoloPayout(gameId, soloScore);
  }, [gameFinished, gameId, payoutState, settleSoloPayout, soloScore, started]);

  function startGame() {
    const nextGameId = crypto.randomUUID();
    setFen(new Chess().fen());
    setSoloScore(0);
    setGameId(nextGameId);
    setPayoutState('idle');
    setPayoutMessage('');
    setPayoutError('');
    payoutAttemptRef.current = null;
    setFeverState(mode === 'fever' ? createFeverGame() : null);
    setFeverWinner(null);
    setMoveAnimation(null);
    setSelected(null);
    setSelectedFeverId(null);
    setHeldFeverId(null);
    setPromotion(null);
    setFeverPromotion(null);
    setMessage('');
    setError('');
    setCpuThinking(false);
    setStarted(true);
  }

  function endLongPress() {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }

  function beginLongPress(pieceId: string) {
    endLongPress();
    longPressTimerRef.current = window.setTimeout(() => {
      setHeldFeverId(pieceId);
      setSelectedFeverId(pieceId);
      setMessage('Peça selecionada. Clique numa torre/cavalo aliado para montar ou numa casa vazia vizinha para desmontar.');
      longPressTimerRef.current = null;
    }, 1500);
  }

  function playClassicMove(from: Square, to: Square, promotionPiece: 'q' | 'r' | 'b' | 'n' = 'q') {
    const nextGame = new Chess(fen);
    try {
      const move = nextGame.move({ from, to, promotion: promotionPiece });
      setMoveAnimation({
        id: ++moveAnimationIdRef.current,
        from: move.from,
        to: move.to,
      });
      setSoloScore((score) => score + calculateChessMoveScore(
        move.captured ? [move.captured] : [],
        nextGame.isCheck(),
        nextGame.isCheckmate(),
      ));
      setFen(nextGame.fen());
      setSelected(null);
      setPromotion(null);
      setError('');
    } catch {
      setError('Esse movimento não é permitido.');
    }
  }

  function playLocalFeverMove(
    pieceId: string,
    from: FeverSquare,
    to: FeverSquare,
    promotionPiece: FeverPieceType = 'q',
    useFrenzy = false,
  ) {
    if (!feverState) return;
    try {
      const result = moveFeverPiece(
        feverState,
        pieceId,
        from,
        to,
        promotionPiece,
        useFrenzy,
        'solo-local',
      );
      setMoveAnimation({
        id: ++moveAnimationIdRef.current,
        from,
        to,
      });
      setSoloScore((score) => score + calculateChessMoveScore(
        result.capturedTypes,
        result.gaveCheck,
        result.checkmate,
      ));
      setFeverState(result.state);
      setFeverWinner(result.winner);
      setSelectedFeverId(null);
      setHeldFeverId(null);
      setFeverPromotion(null);
      setError('');
    } catch {
      setError('Esse movimento não é permitido.');
    }
  }

  function handleClassicSquareClick(square: Square) {
    if (!started || !humanTurn || cpuThinking || gameFinished) return;
    if (selected && classicLegalTargets.has(square)) {
      const moves = classicLegalMoves.filter((move) => move.to === square);
      if (moves.some((move) => move.promotion)) {
        setPromotion({ from: selected, to: square });
      } else {
        playClassicMove(selected, square);
      }
      return;
    }
    const piece = game.get(square);
    setSelected(piece?.color === 'w' ? square : null);
  }

  function handleFeverSquareClick(square: FeverSquare) {
    if (!feverState || !started || !humanTurn || cpuThinking || gameFinished) return;
    const heldPiece = heldFeverId
      ? feverState.pieces.find((piece) => piece.id === heldFeverId)
      : undefined;
    if (heldPiece) {
      const carrier = heldPiece.mountedOn
        ? feverState.pieces.find((piece) => piece.id === heldPiece.mountedOn)
        : undefined;
      if (
        (!heldPiece.mountedOn && heldPiece.square === square) ||
        carrier?.square === square
      ) {
        return;
      }
      const target = getFeverPieceAt(feverState, square);
      try {
        if (heldPiece.mountedOn && !target) {
          setFeverState(unmountFeverPiece(feverState, heldPiece.id, square));
          setMessage(`${pieceName(heldPiece.type)} desmontado. Ele poderá se mover no próximo turno.`);
          setError('');
          setHeldFeverId(null);
          setSelectedFeverId(null);
          return;
        }
        if (!heldPiece.mountedOn && target && (target.type === 'r' || target.type === 'n')) {
          setFeverState(mountFeverPiece(feverState, heldPiece.id, target.id));
          setMessage(`${pieceName(heldPiece.type)} montado. Ele poderá se mover no próximo turno.`);
          setError('');
          setHeldFeverId(null);
          setSelectedFeverId(null);
          return;
        }
      } catch {
        setError('Escolha uma peça aliada adjacente ou uma casa vazia vizinha.');
      }
      setHeldFeverId(null);
    }

    const piece = selectedFeverId
      ? feverState.pieces.find((candidate) => candidate.id === selectedFeverId)
      : undefined;
    if (piece?.square && feverLegalTargets.has(square)) {
      const availableMoves = feverLegalMoves.filter((move) => move.to === square);
      const move = availableMoves.find((candidate) => !candidate.useFrenzy) ?? availableMoves[0];
      if (!move) return;
      if (isFeverPromotionSquare(piece, square)) {
        setFeverPromotion({
          pieceId: piece.id,
          from: piece.square,
          to: square,
          useFrenzy: move.useFrenzy,
        });
      } else {
        playLocalFeverMove(piece.id, piece.square, square, 'q', move.useFrenzy);
      }
      return;
    }
    const targetPiece = getFeverPieceAt(feverState, square);
    setSelectedFeverId(targetPiece?.color === 'w' ? targetPiece.id : null);
    if (targetPiece?.color === 'w') setMessage('');
  }

  return (
    <main className="chess-screen chess-solo-screen" aria-label="Xadrez solo contra a CPU">
      <header className="chess-header">
        <button type="button" className="chess-back-btn" onClick={onBack}>
          ‹ Jogos solo
        </button>
        <div>
          <span className="chess-eyebrow">TRADITIO • JOGO SOLO LOCAL</span>
          <h1>Xadrez contra CPU</h1>
        </div>
      </header>

      {!started ? (
        <section className="chess-lobby">
          <div className="chess-lobby-icon" aria-hidden="true">♞</div>
          <h2>Escolha seu modo</h2>
          <p>A CPU joga localmente no seu navegador. A partida não cria salas nem acessa o Firebase.</p>
          <div className="chess-mode-picker" role="group" aria-label="Modo da partida solo">
            <button
              type="button"
              className={mode === 'classic' ? 'chess-mode-option chess-mode-option--selected' : 'chess-mode-option'}
              onClick={() => setMode('classic')}
              aria-pressed={mode === 'classic'}
            >
              <strong>Clássico</strong>
              <span>Xadrez tradicional em 8×8</span>
            </button>
            <button
              type="button"
              className={mode === 'fever' ? 'chess-mode-option chess-mode-option--selected' : 'chess-mode-option'}
              onClick={() => setMode('fever')}
              aria-pressed={mode === 'fever'}
            >
              <strong>Sonho Febril</strong>
              <span>Tabuleiro 10×14 e poderes especiais</span>
            </button>
          </div>
          <button type="button" className="chess-primary-btn" onClick={startGame}>
            Iniciar partida contra CPU
          </button>
          <p className="chess-local-note">A partida e a CPU são locais. Se você estiver autenticado, sua pontuação será depositada no Banco Nacional ao final.</p>
        </section>
      ) : (
        <section className="chess-match">
          <div className="chess-player-label">
            Modo {mode === 'fever' ? 'Sonho Febril' : 'Clássico'} • CPU local • jogadas não sincronizadas
          </div>
          <div className="chess-status" role="status">{statusText}</div>
          <SoloPlayerCard cpu />
          {mode === 'fever' && feverState && (
            <div className="chess-fever-hint">
              <span>Segure uma peça por 1,5 s para montar/desmontar. Bispos convertem peões; cavalos ganham frenesi por um turno.</span>
              <span>Casas vermelhas explodem num raio de 1 casa (2 para dama e rei).</span>
              {feverState.redSquares.length > 0 && (
                <strong>{feverState.redSquares.length} casa(s) vermelha(s) no tabuleiro</strong>
              )}
            </div>
          )}

          {mode === 'classic' ? (
            <div
              className="chess-board"
              role="grid"
              aria-label="Tabuleiro clássico de xadrez"
            >
              {game.board().map((rank, row) =>
                rank.map((piece, column) => {
                  const square = `${FILES[column]}${8 - row}` as Square;
                  const isLegal = classicLegalTargets.has(square);
                  return (
                    <button
                      type="button"
                      role="gridcell"
                      key={square}
                      aria-label={`${square}${piece ? `, ${piece.color === 'w' ? 'branca' : 'preta'} ${pieceName(piece.type)}` : ''}`}
                      className={[
                        'chess-square',
                        (row + column) % 2 === 0 ? 'chess-square--light' : 'chess-square--dark',
                        selected === square ? 'chess-square--selected' : '',
                        isLegal ? 'chess-square--legal' : '',
                      ].filter(Boolean).join(' ')}
                      onClick={() => handleClassicSquareClick(square)}
                      disabled={!humanTurn || cpuThinking || gameFinished}
                    >
                      {piece && (
                        <span
                          key={moveAnimation?.to === square ? `move-${moveAnimation.id}` : 'piece'}
                          className={[
                            'chess-piece',
                            `chess-piece--${piece.color}`,
                            moveAnimation?.to === square ? 'chess-piece--moving' : '',
                          ].filter(Boolean).join(' ')}
                          style={moveAnimation?.to === square
                            ? getChessMoveAnimationStyle(moveAnimation.from, moveAnimation.to, FILES)
                            : undefined}
                        >
                          {PIECES[piece.color][piece.type]}
                        </span>
                      )}
                      {isLegal && !piece && <span className="chess-legal-dot" />}
                    </button>
                  );
                }),
              )}
            </div>
          ) : feverState && (
            <div
              className="chess-board chess-board--fever"
              role="grid"
              aria-label="Tabuleiro Sonho Febril, 10 colunas por 14 fileiras"
              onContextMenu={(event) => event.preventDefault()}
            >
              {Array.from({ length: 14 }, (_, row) => 14 - row).flatMap((rank, row) =>
                Array.from({ length: 10 }, (_, column) => {
                  const square = `${FEVER_FILES[column]}${rank}` as FeverSquare;
                  const piece = getFeverPieceAt(feverState, square);
                  const rider = piece ? getFeverMountedPiece(feverState, piece.id) : undefined;
                  const legalMovesHere = feverLegalMoves.filter((move) => move.to === square);
                  const redSquare = feverState.redSquares.find((candidate) => candidate.square === square);
                  const selectedHere = piece?.id === selectedFeverId || rider?.id === selectedFeverId;
                  return (
                    <button
                      type="button"
                      role="gridcell"
                      key={square}
                      aria-label={`${square}${piece ? `, ${piece.color === 'w' ? 'branca' : 'preta'} ${pieceName(piece.type)}${rider ? ` com ${pieceName(rider.type)} montado` : ''}` : ', casa vazia'}${redSquare ? ', casa vermelha' : ''}`}
                      className={[
                        'chess-square',
                        (row + column) % 2 === 0 ? 'chess-square--light' : 'chess-square--dark',
                        selectedHere ? 'chess-square--selected' : '',
                        legalMovesHere.length ? 'chess-square--legal' : '',
                        redSquare ? `chess-square--red chess-square--red-${redSquare.owner}` : '',
                        legalMovesHere.some((move) => move.useFrenzy) ? 'chess-square--frenzy' : '',
                      ].filter(Boolean).join(' ')}
                      onPointerDown={(event) => {
                        const riderId = event.target instanceof Element
                          ? event.target.closest<HTMLElement>('[data-mounted-rider]')?.dataset.mountedRider
                          : undefined;
                        const pressedPiece = riderId
                          ? feverState.pieces.find((candidate) => candidate.id === riderId)
                          : piece;
                        if (pressedPiece?.color === 'w') beginLongPress(pressedPiece.id);
                      }}
                      onPointerUp={endLongPress}
                      onPointerCancel={endLongPress}
                      onPointerLeave={endLongPress}
                      onClick={() => handleFeverSquareClick(square)}
                      disabled={!humanTurn || cpuThinking || gameFinished}
                    >
                      {redSquare && <span className="chess-red-marker" aria-hidden="true">✹</span>}
                      {piece && (
                        <span
                          key={moveAnimation?.to === square ? `move-${moveAnimation.id}` : 'piece'}
                          className={[
                            'chess-piece',
                            `chess-piece--${piece.color}`,
                            moveAnimation?.to === square ? 'chess-piece--moving' : '',
                          ].filter(Boolean).join(' ')}
                          style={moveAnimation?.to === square
                            ? getChessMoveAnimationStyle(moveAnimation.from, moveAnimation.to, FEVER_FILES)
                            : undefined}
                        >
                          {PIECES[piece.color][piece.type]}
                        </span>
                      )}
                      {rider && (
                        <span
                          className="chess-mounted-piece"
                          data-mounted-rider={rider.id}
                          aria-hidden="true"
                        >
                          {rider.type === 'b' ? '✝' : rider.type === 'q' ? '♛' : '♔'}
                        </span>
                      )}
                      {piece?.type === 'n' && piece.frenzyReadyAt === feverState.movesByColor[piece.color] + 1 && (
                        <span className="chess-frenzy-marker" aria-label="Frenesi disponível">⚡</span>
                      )}
                      {legalMovesHere.length > 0 && !piece && <span className="chess-legal-dot" />}
                    </button>
                  );
                }),
              )}
            </div>
          )}

          {promotion && (
            <div className="chess-promotion" role="dialog" aria-label="Escolha a peça para promoção">
              <span>Promover peão para:</span>
              {(['q', 'r', 'b', 'n'] as const).map((piece) => (
                <button
                  key={piece}
                  type="button"
                  onClick={() => playClassicMove(promotion.from, promotion.to, piece)}
                  aria-label={promotionName(piece)}
                >
                  {PIECES.w[piece]}
                </button>
              ))}
            </div>
          )}
          {feverPromotion && (
            <div className="chess-promotion" role="dialog" aria-label="Escolha a peça para promoção">
              <span>Promover peão para:</span>
              {(['q', 'r', 'b', 'n'] as const).map((piece) => (
                <button
                  key={piece}
                  type="button"
                  onClick={() => playLocalFeverMove(
                    feverPromotion.pieceId,
                    feverPromotion.from,
                    feverPromotion.to,
                    piece,
                    feverPromotion.useFrenzy,
                  )}
                  aria-label={promotionName(piece)}
                >
                  {PIECES.w[piece]}
                </button>
              ))}
            </div>
          )}
          <SoloPlayerCard cpu={false} />
          <div className="chess-solo-score" aria-live="polite">
            <span>Sua pontuação</span>
            <strong>{soloScore} pontos</strong>
          </div>
          {gameFinished && (
            <div
              className={`chess-payout-status ${payoutState === 'error' ? 'chess-error' : ''}`}
              role={payoutState === 'error' ? 'alert' : 'status'}
            >
              {soloScore === 0
                ? 'A partida terminou sem pontos para converter.'
                : payoutState === 'processing'
                  ? 'Creditando seus pontos no Banco Nacional...'
                  : payoutState === 'paid'
                    ? payoutMessage
                    : payoutState === 'error'
                      ? payoutError
                      : 'Preparando o crédito da pontuação...'}
              {payoutState === 'error' && (
                <button type="button" onClick={() => void settleSoloPayout(gameId, soloScore)}>
                  Tentar novamente
                </button>
              )}
            </div>
          )}
          {(message || error) && (
            <p className={error ? 'chess-error' : 'chess-message'} role={error ? 'alert' : 'status'}>
              {error || message}
            </p>
          )}
          {gameFinished && (
            <div className="chess-solo-actions">
              <button
                type="button"
                className="chess-primary-btn"
                onClick={startGame}
                disabled={payoutPending}
              >
                Jogar novamente
              </button>
              <button
                type="button"
                className="chess-copy-btn"
                onClick={() => setStarted(false)}
                disabled={payoutPending}
              >
                Trocar modo
              </button>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
