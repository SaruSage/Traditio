import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { loadManagedUsers, updateManagedUser } from '../utils/adminStore';
import { loadSession } from '../utils/sessionStorage';
import {
  createChessRoom,
  joinChessRoom,
  makeFeverChessMove,
  makeChessMove,
  mountChessPiece,
  settleChessPayout,
  subscribeToChessRoom,
  unmountChessPiece,
  type ChessColor,
  type ChessMode,
  type ChessPlayer,
  type ChessRoom,
} from '../services/chessRooms';
import {
  getFeverLegalMoves,
  getFeverMountedPiece,
  getFeverPieceAt,
  isFeverCheck,
  isFeverPromotionSquare,
  type FeverPieceType,
  type FeverSquare,
} from '../services/febrilChess';
import { getChessMoveAnimationStyle, type ChessMoveAnimation } from '../utils/chessMoveAnimation';
import { useSystemThemeColor } from '../utils/systemThemeColor';

interface ChessScreenProps {
  onBack: () => void;
  onBalanceUpdated?: () => void;
}

const FILES = 'abcdefgh';
const FEVER_FILES = 'abcdefghij';
const PIECES: Record<ChessColor, Record<PieceSymbol, string>> = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
};

function errorMessage(error: unknown): string {
  const code = error instanceof Error ? error.message : '';
  const messages: Record<string, string> = {
    AUTH_REQUIRED: 'Não foi possível autenticar para criar ou entrar na sala.',
    PROFILE_REQUIRED: 'Entre na sua conta para receber a pontuação no Banco Nacional.',
    ROOM_CODE_UNAVAILABLE: 'Não foi possível gerar um código de sala. Tente novamente.',
    ROOM_NOT_FOUND: 'Não encontramos uma sala com esse código.',
    ROOM_INVALID: 'A sala está inválida e não pode ser aberta.',
    ROOM_FULL: 'Essa sala já começou ou está cheia.',
    GAME_NOT_ACTIVE: 'A partida ainda não começou ou já terminou.',
    GAME_NOT_FINISHED: 'A partida ainda não terminou.',
    NOT_A_PLAYER: 'Esta conta não participa desta partida.',
    NOT_YOUR_TURN: 'Aguarde a jogada do outro jogador.',
    WRONG_GAME_MODE: 'Esta ação não corresponde ao modo da partida.',
    PIECE_NOT_FOUND: 'Não foi possível localizar essa peça.',
    INVALID_MOUNT: 'Só bispos, damas e reis podem montar em uma torre ou cavalo aliado adjacente.',
    INVALID_UNMOUNT: 'Escolha uma casa vazia imediatamente ao lado da peça montada.',
    ILLEGAL_MOVE: 'Esse movimento não é permitido.',
    INVALID_PROMOTION: 'A promoção escolhida não é válida.',
    NO_RELEASE_SQUARE: 'Não há espaço livre para a peça desmontada.',
  };
  if (messages[code]) return messages[code];
  return 'Não foi possível sincronizar a partida. Verifique sua conexão e tente novamente.';
}

function ChessPlayerCard({
  player,
  label,
  waiting = false,
}: {
  player: Pick<ChessPlayer, 'name' | 'photoUrl' | 'score'> | null;
  label: string;
  waiting?: boolean;
}) {
  const name = player?.name ?? 'Aguardando amigo';
  const initials = name.trim().slice(0, 1).toUpperCase() || '?';

  return (
    <section className={`chess-player-card ${waiting ? 'chess-player-card--waiting' : ''}`}>
      <div className="chess-player-avatar">
        {player?.photoUrl && (
          <img
            src={player.photoUrl}
            alt=""
            onError={(event) => {
              event.currentTarget.style.display = 'none';
            }}
          />
        )}
        <span aria-hidden="true">{initials}</span>
      </div>
      <div className="chess-player-details">
        <span className="chess-player-role">{label}</span>
        <strong>{name}</strong>
      </div>
      <div className="chess-player-score">
        <strong>{player?.score ?? 0}</strong>
        <span>pontos</span>
      </div>
    </section>
  );
}

function promotionName(piece: 'q' | 'r' | 'b' | 'n'): string {
  return { q: 'Dama', r: 'Torre', b: 'Bispo', n: 'Cavalo' }[piece];
}

function pieceName(piece: FeverPieceType): string {
  return { k: 'rei', q: 'dama', r: 'torre', b: 'bispo', n: 'cavalo', p: 'peão' }[piece];
}

export function ChessScreen({ onBack, onBalanceUpdated }: ChessScreenProps) {
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [room, setRoom] = useState<ChessRoom | null>(null);
  const [moveAnimation, setMoveAnimation] = useState<ChessMoveAnimation | null>(null);
  const [uid, setUid] = useState<string | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [selectedMode, setSelectedMode] = useState<ChessMode>('classic');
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
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [payoutState, setPayoutState] = useState<'idle' | 'processing' | 'paid' | 'error'>('idle');
  const payoutAttemptRef = useRef<string | null>(null);
  const onBalanceUpdatedRef = useRef(onBalanceUpdated);
  const longPressTimerRef = useRef<number | null>(null);
  const roomMoveCountRef = useRef<number | null>(null);
  const session = loadSession();

  useSystemThemeColor('#080d18');

  useEffect(() => {
    onBalanceUpdatedRef.current = onBalanceUpdated;
  }, [onBalanceUpdated]);

  useEffect(() => {
    if (!roomCode) return;
    roomMoveCountRef.current = null;
    setMoveAnimation(null);
    return subscribeToChessRoom(
      roomCode,
      (nextRoom) => {
        if (
          nextRoom &&
          roomMoveCountRef.current !== null &&
          nextRoom.moveCount > roomMoveCountRef.current &&
          nextRoom.lastMove
        ) {
          setMoveAnimation({ id: nextRoom.moveCount, ...nextRoom.lastMove });
        }
        roomMoveCountRef.current = nextRoom?.moveCount ?? null;
        setRoom(nextRoom);
        if (!nextRoom) setError('Sala não encontrada. Confira o código e tente novamente.');
      },
      (nextError) => setError(errorMessage(nextError)),
    );
  }, [roomCode]);

  const game = useMemo(() => new Chess(room?.fen), [room?.fen]);
  const feverState = room?.feverState ?? null;
  const playerColor: ChessColor | null = room && uid
    ? room.hostUid === uid
      ? 'w'
      : room.guestUid === uid
        ? 'b'
        : null
    : null;
  const isMyTurn = Boolean(
    room &&
    playerColor &&
    (room.mode === 'fever' ? feverState?.turn === playerColor : game.turn() === playerColor),
  );
  const legalMoves = selected
    ? room?.mode === 'classic' ? game.moves({ square: selected, verbose: true }) : []
    : [];
  const legalTargets = new Set(legalMoves.map((move) => move.to));
  const feverLegalMoves = selectedFeverId && feverState
    ? getFeverLegalMoves(feverState, selectedFeverId)
    : [];
  const feverLegalTargets = new Set(feverLegalMoves.map((move) => move.to));
  const lastMove = room?.lastMove;
  const opponent = playerColor === 'w' ? room?.guestProfile ?? null : room?.hostProfile ?? null;
  const ownRoomProfile = playerColor === 'w' ? room?.hostProfile : room?.guestProfile;
  const ownPlayer: ChessPlayer | null = ownRoomProfile
    ? ownRoomProfile
    : {
        name: session?.fullName ?? 'Jogador',
        photoUrl: session?.photoUrl,
        score: 0,
        payoutClaimed: false,
      };

  async function runPayout() {
    if (!roomCode || !room || !uid || !playerColor || !session) {
      setError(errorMessage(new Error('PROFILE_REQUIRED')));
      setPayoutState('error');
      return;
    }
    const citizenId = session.userId || `user-${session.createdAt}`;
    setPayoutState('processing');
    setError('');
    try {
      const result = await settleChessPayout(roomCode, uid, citizenId);
      const users = loadManagedUsers();
      const managedUser = users.find((user) => user.id === citizenId);
      if (managedUser) {
        const transactions = managedUser.bankTransactions ?? [];
        const hasEntry = transactions.some((entry) => entry.id === result.entry.id);
        updateManagedUser(citizenId, {
          bankBalance: result.bankBalance,
          bankTransactions: hasEntry
            ? transactions
            : [result.entry, ...transactions].slice(0, 100),
          skipCloudPatch: true,
        });
      }
      setMessage(
        result.amount > 0
          ? `${result.amount} pontos (${result.amount} S$) foram creditados no Banco Nacional.`
          : 'A partida terminou sem pontos para converter em Silvias.',
      );
      setPayoutState('paid');
      onBalanceUpdatedRef.current?.();
    } catch (payoutError) {
      setError(errorMessage(payoutError));
      setPayoutState('error');
    } finally {
      payoutAttemptRef.current = null;
    }
  }

  useEffect(() => {
    if (!roomCode || !room || room.status !== 'finished' || !uid || !playerColor) return;
    const player = playerColor === 'w' ? room.hostProfile : room.guestProfile;
    if (!player || player.payoutClaimed || payoutState !== 'idle') return;

    const attemptKey = `${roomCode}:${uid}`;
    if (payoutAttemptRef.current === attemptKey) return;
    payoutAttemptRef.current = attemptKey;
    void runPayout();
  }, [roomCode, room, uid, playerColor, payoutState]);

  async function createRoom() {
    setBusy(true);
    setError('');
    try {
      const created = await createChessRoom({
        name: session?.fullName ?? 'Jogador',
        photoUrl: session?.photoUrl,
      }, selectedMode);
      setUid(created.uid);
      setRoomCode(created.code);
      setMessage('Compartilhe o código para seu amigo entrar.');
    } catch (nextError) {
      setError(errorMessage(nextError));
    } finally {
      setBusy(false);
    }
  }

  async function enterRoom() {
    const normalizedCode = codeInput.trim().toUpperCase();
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(normalizedCode)) {
      setError('Digite um código válido de 6 caracteres.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const playerUid = await joinChessRoom(normalizedCode, {
        name: session?.fullName ?? 'Jogador',
        photoUrl: session?.photoUrl,
      });
      setUid(playerUid);
      setRoomCode(normalizedCode);
      setMessage('');
    } catch (nextError) {
      setError(errorMessage(nextError));
    } finally {
      setBusy(false);
    }
  }

  async function playMove(from: Square, to: Square, promotionPiece: 'q' | 'r' | 'b' | 'n' = 'q') {
    if (!roomCode || !uid) return;
    setBusy(true);
    setError('');
    try {
      await makeChessMove(roomCode, uid, from, to, promotionPiece);
      setSelected(null);
      setPromotion(null);
    } catch (nextError) {
      setError(errorMessage(nextError));
    } finally {
      setBusy(false);
    }
  }

  async function playFeverMove(
    pieceId: string,
    from: FeverSquare,
    to: FeverSquare,
    promotionPiece: FeverPieceType = 'q',
    useFrenzy = false,
  ) {
    if (!roomCode || !uid) return;
    setBusy(true);
    setError('');
    try {
      await makeFeverChessMove(roomCode, uid, pieceId, from, to, promotionPiece, useFrenzy);
      setSelectedFeverId(null);
      setHeldFeverId(null);
      setFeverPromotion(null);
    } catch (nextError) {
      setError(errorMessage(nextError));
    } finally {
      setBusy(false);
    }
  }

  function beginFeverPress(pieceId: string) {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
    }
    longPressTimerRef.current = window.setTimeout(() => {
      setHeldFeverId(pieceId);
      setSelectedFeverId(pieceId);
      setMessage('Peça selecionada. Clique numa torre ou cavalo aliado para montar, ou numa casa vazia para desmontar.');
      longPressTimerRef.current = null;
    }, 1500);
  }

  function endFeverPress() {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }

  async function handleFeverSquareClick(square: FeverSquare) {
    if (!room || !roomCode || !uid || !feverState || !isMyTurn || room.status !== 'active' || busy) return;

    const heldPiece = heldFeverId
      ? feverState.pieces.find((piece) => piece.id === heldFeverId)
      : undefined;
    if (heldPiece) {
      const carrier = heldPiece.mountedOn
        ? feverState.pieces.find((piece) => piece.id === heldPiece.mountedOn)
        : undefined;
      if (
        (!heldPiece.mountedOn && heldPiece.square === square) ||
        (carrier?.square === square)
      ) {
        return;
      }
      const target = getFeverPieceAt(feverState, square);
      if (heldPiece.mountedOn && !target) {
        setBusy(true);
        setError('');
        try {
          await unmountChessPiece(roomCode, uid, heldPiece.id, square);
          setMessage(`${pieceName(heldPiece.type)} desmontado. Ele poderá se mover no próximo turno.`);
          setHeldFeverId(null);
          setSelectedFeverId(null);
        } catch (nextError) {
          setError(errorMessage(nextError));
        } finally {
          setBusy(false);
        }
        return;
      }
      if (
        !heldPiece.mountedOn &&
        target &&
        (target.type === 'r' || target.type === 'n')
      ) {
        setBusy(true);
        setError('');
        try {
          await mountChessPiece(roomCode, uid, heldPiece.id, target.id);
          setMessage(`${pieceName(heldPiece.type)} montado. Ele poderá se mover no próximo turno.`);
          setHeldFeverId(null);
          setSelectedFeverId(null);
        } catch (nextError) {
          setError(errorMessage(nextError));
        } finally {
          setBusy(false);
        }
        return;
      }
      setHeldFeverId(null);
    }

    const selectedPiece = selectedFeverId
      ? feverState.pieces.find((piece) => piece.id === selectedFeverId)
      : undefined;
    if (selectedPiece && feverLegalTargets.has(square)) {
      const candidateMoves = feverLegalMoves.filter((move) => move.to === square);
      const move = candidateMoves.find((candidate) => !candidate.useFrenzy) ?? candidateMoves[0];
      if (!move || !selectedPiece.square) return;
      if (isFeverPromotionSquare(selectedPiece, square)) {
        setFeverPromotion({
          pieceId: selectedPiece.id,
          from: selectedPiece.square,
          to: square,
          useFrenzy: move.useFrenzy,
        });
      } else {
        await playFeverMove(
          selectedPiece.id,
          selectedPiece.square,
          square,
          'q',
          move.useFrenzy,
        );
      }
      return;
    }

    const piece = getFeverPieceAt(feverState, square);
    if (piece?.color === playerColor) {
      setSelectedFeverId(piece.id);
      setMessage('');
    } else {
      setSelectedFeverId(null);
    }
  }

  function handleSquareClick(square: Square) {
    if (!room || !isMyTurn || room.status !== 'active' || busy) return;
    if (selected && legalTargets.has(square)) {
      const matchingMoves = legalMoves.filter((move) => move.to === square);
      if (matchingMoves.some((move) => move.promotion)) {
        setPromotion({ from: selected, to: square });
      } else {
        void playMove(selected, square);
      }
      return;
    }
    const piece = game.get(square);
    if (piece?.color === playerColor) {
      setSelected(square);
    } else {
      setSelected(null);
    }
  }

  const statusText = !room
    ? ''
    : room.status === 'waiting'
      ? 'Aguardando seu amigo entrar na sala...'
      : room.status === 'finished'
        ? room.mode === 'fever'
          ? room.winner === playerColor
            ? 'Xeque-mate! Você venceu o Sonho Febril.'
            : room.winner
              ? 'Xeque-mate! Você perdeu o Sonho Febril.'
              : 'Partida empatada.'
          : game.isCheckmate()
          ? room.winner === playerColor
            ? 'Xeque-mate! Você venceu.'
            : 'Xeque-mate! Você perdeu.'
          : 'Partida empatada.'
        : isMyTurn
          ? room.mode === 'fever' && feverState
            ? isFeverCheck(feverState, playerColor ?? 'w')
              ? 'Xeque! Sua vez no Sonho Febril.'
              : 'Sua vez no Sonho Febril.'
            : game.isCheck()
            ? 'Xeque! Sua vez.'
            : 'Sua vez de jogar.'
          : room.mode === 'fever' && feverState
            ? isFeverCheck(feverState, playerColor === 'w' ? 'b' : 'w')
              ? 'Xeque! Aguarde a resposta do adversário.'
              : 'Vez do adversário no Sonho Febril.'
            : game.isCheck()
            ? 'Xeque! Aguarde a resposta do adversário.'
            : 'Vez do adversário.';

  return (
    <main className="chess-screen" aria-label="Xadrez com amigo">
      <header className="chess-header">
        <button type="button" className="chess-back-btn" onClick={onBack}>
          ‹ Jogos com amigo
        </button>
        <div>
          <span className="chess-eyebrow">TRADITIO • JOGO COM AMIGO</span>
          <h1>Xadrez</h1>
        </div>
      </header>

      {!roomCode ? (
        <section className="chess-lobby">
          <div className="chess-lobby-icon" aria-hidden="true">♞</div>
          <h2>Jogue uma partida online</h2>
          <p>Crie uma sala e compartilhe o código com seu amigo, ou entre usando o código dele.</p>
          <div className="chess-mode-picker" role="group" aria-label="Modo da partida">
            <button
              type="button"
              className={selectedMode === 'classic' ? 'chess-mode-option chess-mode-option--selected' : 'chess-mode-option'}
              onClick={() => setSelectedMode('classic')}
              aria-pressed={selectedMode === 'classic'}
              disabled={busy}
            >
              <strong>Clássico</strong>
              <span>Xadrez tradicional em 8×8</span>
            </button>
            <button
              type="button"
              className={selectedMode === 'fever' ? 'chess-mode-option chess-mode-option--selected' : 'chess-mode-option'}
              onClick={() => setSelectedMode('fever')}
              aria-pressed={selectedMode === 'fever'}
              disabled={busy}
            >
              <strong>Sonho Febril</strong>
              <span>Tabuleiro 10×14 e poderes especiais</span>
            </button>
          </div>
          <button type="button" className="chess-primary-btn" onClick={() => void createRoom()} disabled={busy}>
            {busy ? 'Criando sala...' : `Criar sala • ${selectedMode === 'fever' ? 'Sonho Febril' : 'Clássico'}`}
          </button>
          <div className="chess-join-form">
            <label htmlFor="chess-room-code">Código da sala</label>
            <div>
              <input
                id="chess-room-code"
                value={codeInput}
                onChange={(event) => setCodeInput(event.target.value.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, '').slice(0, 6))}
                placeholder="Ex.: A7K9PQ"
                maxLength={6}
                autoComplete="off"
              />
              <button type="button" onClick={() => void enterRoom()} disabled={busy || codeInput.length !== 6}>
                Entrar
              </button>
            </div>
          </div>
          {error && <p className="chess-error" role="alert">{error}</p>}
        </section>
      ) : (
        <section className="chess-match">
          <div className="chess-room-info">
            <div>
              <span className="chess-eyebrow">CÓDIGO DA SALA</span>
              <strong className="chess-room-code">{roomCode}</strong>
            </div>
            <button
              type="button"
              className="chess-copy-btn"
              onClick={() => {
                if (!navigator.clipboard?.writeText) {
                  setMessage('Não foi possível copiar; compartilhe o código acima.');
                  return;
                }
                void navigator.clipboard.writeText(roomCode)
                  .then(() => setMessage('Código copiado. Envie para seu amigo!'))
                  .catch(() => setMessage('Não foi possível copiar; compartilhe o código acima.'));
              }}
            >
              Copiar código
            </button>
          </div>

          {room && playerColor && (
            <div className="chess-player-label">
              Modo {room.mode === 'fever' ? 'Sonho Febril' : 'Clássico'} • Você joga com as peças {playerColor === 'w' ? 'brancas' : 'pretas'}.
            </div>
          )}
          <div className="chess-status" role="status">{statusText || 'Conectando à sala...'}</div>
          <ChessPlayerCard
            player={opponent}
            label="ADVERSÁRIO"
            waiting={!opponent}
          />
          <div className="chess-scoring-hint">
            <span>+5 por jogada • +20 por xeque • +120 por xeque-mate</span>
            <span>Capturas: peão +15 • torre +25 • cavalo +35 • bispo +45 • rainha +60</span>
            <span>Os pontos são creditados ao fim da partida.</span>
          </div>

          {room && (
            room.mode === 'fever' && feverState ? (
              <>
                <div className="chess-fever-hint">
                  <span>Segure uma peça por 1,5 s e clique na torre/cavalo para montar; segure a peça montada e clique numa casa vizinha vazia para desmontar.</span>
                  <span>Bispos convertem peões; cavalos podem ganhar um movimento em L de 3×1 no próximo turno. Casas vermelhas explodem num raio de 1 casa (2 para dama e rei).</span>
                  {feverState.redSquares.length > 0 && (
                    <strong>{feverState.redSquares.length} casa(s) vermelha(s) no tabuleiro</strong>
                  )}
                </div>
                <div
                  className={`chess-board chess-board--fever ${playerColor === 'b' ? 'chess-board--black' : ''}`}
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
                      const isSelected = piece?.id === selectedFeverId ||
                        rider?.id === selectedFeverId;
                      const isLegal = legalMovesHere.length > 0;
                      const color = piece?.color;
                      const label = piece
                        ? `${square}, ${color === 'w' ? 'branca' : 'preta'} ${pieceName(piece.type)}${rider ? ` com ${pieceName(rider.type)} montado` : ''}`
                        : `${square}, casa vazia`;
                      return (
                        <button
                          type="button"
                          role="gridcell"
                          key={square}
                          aria-label={`${label}${redSquare ? ', casa vermelha' : ''}`}
                          className={[
                            'chess-square',
                            (row + column) % 2 === 0 ? 'chess-square--light' : 'chess-square--dark',
                            isSelected ? 'chess-square--selected' : '',
                            isLegal ? 'chess-square--legal' : '',
                            redSquare ? `chess-square--red chess-square--red-${redSquare.owner}` : '',
                            legalMovesHere.some((move) => move.useFrenzy) ? 'chess-square--frenzy' : '',
                          ].filter(Boolean).join(' ')}
                          onPointerDown={(event) => {
                            const mountedRiderId = event.target instanceof Element
                              ? event.target.closest<HTMLElement>('[data-mounted-rider]')?.dataset.mountedRider
                              : undefined;
                            const pressedPiece = mountedRiderId
                              ? feverState.pieces.find((candidate) => candidate.id === mountedRiderId)
                              : piece;
                            if (pressedPiece?.color === playerColor) beginFeverPress(pressedPiece.id);
                          }}
                          onPointerUp={endFeverPress}
                          onPointerCancel={endFeverPress}
                          onPointerLeave={endFeverPress}
                          onClick={() => void handleFeverSquareClick(square)}
                          disabled={busy || room.status !== 'active' || !isMyTurn}
                        >
                          {redSquare && <span className="chess-red-marker" aria-hidden="true">✹</span>}
                          {piece && color && (
                            <span
                              key={moveAnimation?.to === square ? `move-${moveAnimation.id}` : 'piece'}
                              className={[
                                'chess-piece',
                                `chess-piece--${color}`,
                                moveAnimation?.to === square ? 'chess-piece--moving' : '',
                              ].filter(Boolean).join(' ')}
                              style={moveAnimation?.to === square
                                ? getChessMoveAnimationStyle(moveAnimation.from, moveAnimation.to, FEVER_FILES)
                                : undefined}
                            >
                              {PIECES[color][piece.type]}
                            </span>
                          )}
                          {rider && (
                            <span
                              className={`chess-mounted-piece chess-mounted-piece--${rider.type}`}
                              data-mounted-rider={rider.id}
                              aria-hidden="true"
                            >
                              {rider.type === 'b' ? '✝' : rider.type === 'q' ? '♛' : '♔'}
                            </span>
                          )}
                          {piece?.type === 'n' && piece.frenzyReadyAt === feverState.movesByColor[piece.color] + 1 && (
                            <span className="chess-frenzy-marker" aria-label="Frenesi disponível">⚡</span>
                          )}
                          {isLegal && !piece && <span className="chess-legal-dot" />}
                        </button>
                      );
                    }),
                  )}
                </div>
                {feverPromotion && (
                  <div className="chess-promotion" role="dialog" aria-label="Escolha a peça para promoção">
                    <span>Promover peão para:</span>
                    {(['q', 'r', 'b', 'n'] as const).map((piece) => (
                      <button
                        key={piece}
                        type="button"
                        onClick={() => void playFeverMove(
                          feverPromotion.pieceId,
                          feverPromotion.from,
                          feverPromotion.to,
                          piece,
                          feverPromotion.useFrenzy,
                        )}
                        aria-label={promotionName(piece)}
                      >
                        {PIECES[playerColor ?? 'w'][piece]}
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
            <div
              className={`chess-board ${playerColor === 'b' ? 'chess-board--black' : ''}`}
              role="grid"
              aria-label="Tabuleiro de xadrez"
            >
              {game.board().map((rank, row) =>
                rank.map((piece, column) => {
                  const square = `${FILES[column]}${8 - row}` as Square;
                  const isLight = (row + column) % 2 === 0;
                  const isLegal = legalTargets.has(square);
                  const isSelected = selected === square;
                  const isLastMove = lastMove?.from === square || lastMove?.to === square;
                  const color = piece?.color as ChessColor | undefined;
                  return (
                    <button
                      type="button"
                      role="gridcell"
                      key={square}
                      aria-label={`${square}${piece ? `, ${color === 'w' ? 'branca' : 'preta'} ${piece.type}` : ''}`}
                      className={[
                        'chess-square',
                        isLight ? 'chess-square--light' : 'chess-square--dark',
                        isSelected ? 'chess-square--selected' : '',
                        isLastMove ? 'chess-square--last-move' : '',
                        isLegal ? 'chess-square--legal' : '',
                      ].filter(Boolean).join(' ')}
                      onClick={() => handleSquareClick(square)}
                      disabled={busy || room.status !== 'active' || !isMyTurn}
                    >
                      {piece && color && (
                        <span
                          key={moveAnimation?.to === square ? `move-${moveAnimation.id}` : 'piece'}
                          className={[
                            'chess-piece',
                            `chess-piece--${color}`,
                            moveAnimation?.to === square ? 'chess-piece--moving' : '',
                          ].filter(Boolean).join(' ')}
                          style={moveAnimation?.to === square
                            ? getChessMoveAnimationStyle(moveAnimation.from, moveAnimation.to, FILES)
                            : undefined}
                        >
                          {PIECES[color][piece.type]}
                        </span>
                      )}
                      {isLegal && !piece && <span className="chess-legal-dot" />}
                    </button>
                  );
                }),
              )}
            </div>
            )
          )}

          {promotion && (
            <div className="chess-promotion" role="dialog" aria-label="Escolha a peça para promoção">
              <span>Promover peão para:</span>
              {(['q', 'r', 'b', 'n'] as const).map((piece) => (
                <button
                  key={piece}
                  type="button"
                  onClick={() => void playMove(promotion.from, promotion.to, piece)}
                  aria-label={promotionName(piece)}
                >
                  {PIECES[playerColor ?? 'w'][piece]}
                </button>
              ))}
            </div>
          )}

          <ChessPlayerCard player={ownPlayer} label="VOCÊ" />
          {room?.status === 'finished' && (
            <div className="chess-payout-status" role="status">
              {payoutState === 'processing' && 'Creditando seus pontos no Banco Nacional...'}
              {payoutState === 'paid' && 'Crédito concluído no Banco Nacional.'}
              {payoutState === 'error' && (
                <>
                  <span>{error}</span>
                  <button type="button" onClick={() => void runPayout()}>Tentar novamente</button>
                </>
              )}
              {payoutState === 'idle' && ownRoomProfile?.payoutClaimed &&
                'A pontuação desta partida já foi creditada.'}
            </div>
          )}
          {message && <p className="chess-message" role="status">{message}</p>}
          {error && room?.status !== 'finished' && <p className="chess-error" role="alert">{error}</p>}
        </section>
      )}
    </main>
  );
}
