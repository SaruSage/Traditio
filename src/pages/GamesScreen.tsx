import { useEffect, useState } from 'react';
import { SlotMachineScreen } from './SlotMachineScreen';
import { PongScreen } from './PongScreen';
import { TetrisScreen } from './TetrisScreen';
import { SnakeScreen } from './SnakeScreen';
import { MemoryScreen } from './MemoryScreen';
import { QuizScreen } from './QuizScreen';
import { CompleteWordScreen } from './CompleteWordScreen';
import { ChessScreen } from './ChessScreen';
<<<<<<< HEAD
=======
import { SoloChessScreen } from './SoloChessScreen';
>>>>>>> e26435be82aa7f15f6af98bd802864e6956470d8
import { useSystemThemeColor } from '../utils/systemThemeColor';

interface GamesScreenProps {
  onClose: () => void;
  bankBalance?: number;
  bankFrozen?: boolean;
  onBalanceUpdated?: () => void;
}

type ChaseDirection = 'ltr' | 'rtl';
type GamesView =
  | 'hub'
  | 'solo'
  | 'amigo'
  | 'xadrez'
  | 'xadrez-solo'
  | 'slot'
  | 'pong'
  | 'tetris'
  | 'cobrinha'
  | 'memoria'
  | 'quiz'
  | 'complete-a-palavra'
  | 'solo-chess'
  | 'friend-games'
  | 'chess';

interface ChaseRun {
  id: number;
  direction: ChaseDirection;
}

interface SoloGameItem {
  id: string;
  label: string;
  image: string;
}

interface AmigoGameItem {
  id: string;
  label: string;
  image: string;
  theme: 'gold' | 'red' | 'cyan' | 'purple' | 'blue' | 'yellow';
}

const SOLO_GAMES: SoloGameItem[] = [
  { id: 'cobrinha', label: 'Cobrinha', image: '/jogos/cobrinha.png?v=2' },
  { id: 'pong', label: 'Pong', image: '/jogos/pong.png?v=2' },
  { id: 'tetris', label: 'Tetris', image: '/jogos/tetris.png?v=2' },
  { id: 'memoria', label: 'Jogo da Memória', image: '/jogos/memoria.png?v=2' },
  { id: 'complete-a-palavra', label: 'Complete a Palavra', image: '/jogos/complete-a-palavra.png?v=2' },
  { id: 'quiz', label: 'Quiz', image: '/jogos/quiz.png?v=2' },
  { id: 'caca-niqueis', label: 'Caça-Níqueis', image: '/jogos/caca-niqueis.png?v=2' },
];

const AMIGO_GAMES: AmigoGameItem[] = [
  { id: 'xadrez', label: 'Xadrez', image: '/jogos/amigo-xadrez.png', theme: 'gold' },
  { id: 'dama', label: 'Dama', image: '/jogos/amigo-dama.png', theme: 'red' },
  { id: 'pong-amigo', label: 'Pong', image: '/jogos/amigo-pong.png', theme: 'cyan' },
  { id: 'memoria-amigo', label: 'Jogo da Memória', image: '/jogos/amigo-memoria.png', theme: 'purple' },
  { id: 'batalha-naval', label: 'Batalha Naval', image: '/jogos/amigo-batalha-naval.png', theme: 'blue' },
  { id: 'quiz-amigo', label: 'Quiz', image: '/jogos/amigo-quiz.png', theme: 'yellow' },
];

function HeaderJoystickSvg({ flip = false }: { flip?: boolean }) {
  return (
    <svg
      width="32"
      height="34"
      viewBox="0 0 36 38"
      fill="none"
      className={`games-header-joystick ${flip ? 'games-header-joystick--right' : ''}`}
      aria-hidden="true"
    >
      <circle cx="18" cy="8.5" r="5" stroke="#67E8F9" strokeWidth="2.2" />
      <line x1="18" y1="13.5" x2="18" y2="23" stroke="#67E8F9" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M9 24.5H27L31 32.5H5L9 24.5Z" stroke="#67E8F9" strokeWidth="2.2" strokeLinejoin="round" />
      <line x1="9" y1="28.5" x2="27" y2="28.5" stroke="#67E8F9" strokeWidth="1.6" />
    </svg>
  );
}

function HeaderStarSvg({ color, size = 18, className = '' }: { color: string; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={`games-star-svg ${className}`}
      aria-hidden="true"
    >
      <path
        d="M12 2L14.6 9.4L22 12L14.6 14.6L12 22L9.4 14.6L2 12L9.4 9.4L12 2Z"
        stroke={color}
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function NeonJogosSign({ shortCycle }: { shortCycle: number | null }) {
  const letters = [
    { char: 'J', x: 26 },
    { char: 'O', x: 76 },
    { char: 'G', x: 132 },
    { char: 'O', x: 188 },
    { char: 'S', x: 238 },
  ];

  // Alternate which letters short-circuit each time for realism
  const isLetterShorting = (idx: number) => {
    if (shortCycle === null) return false;
    if (shortCycle % 2 === 1) return idx === 2 || idx === 3; // G + O
    return idx === 1 || idx === 4; // O + S
  };

  return (
    <svg
      className="games-neon-svg"
      viewBox="0 0 264 78"
      fill="none"
      role="img"
      aria-label="JOGOS"
    >
      <defs>
        <filter id="jogosNeonGlow" x="-30%" y="-35%" width="160%" height="170%">
          <feGaussianBlur stdDeviation="3.4" result="blur1" />
          <feGaussianBlur stdDeviation="7.5" result="blur2" />
          <feMerge>
            <feMergeNode in="blur2" />
            <feMergeNode in="blur1" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id="jogosCoreGlow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="1.1" result="coreBlur" />
          <feMerge>
            <feMergeNode in="coreBlur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Subtle dark connecting neon wires & mounting clips behind the glass tubes */}
      <g className="games-neon-wires" opacity="0.72">
        <path
          d="M36 58 Q56 67 74 58 M88 58 Q108 67 128 58 M142 58 Q164 67 184 58 M198 58 Q216 67 234 58"
          stroke="#1E293B"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <rect x="72" y="54" width="7" height="10" rx="2" fill="#0F172A" stroke="#334155" strokeWidth="1" />
        <rect x="184" y="54" width="7" height="10" rx="2" fill="#0F172A" stroke="#334155" strokeWidth="1" />
      </g>

      {/* Hollow double-line LED neon tube letters */}
      {letters.map((item, idx) => {
        const shorting = isLetterShorting(idx);
        return (
          <g
            key={`${item.char}-${idx}`}
            className={`games-neon-letter ${shorting ? 'games-neon-letter--short' : ''}`}
          >
            {/* Unlit dark glass tube base (visible when letter shorts out) */}
            <text
              x={item.x}
              y="60"
              textAnchor="middle"
              className="games-neon-svg-text games-neon-tube-off"
            >
              {item.char}
            </text>

            {/* Outer diffuse neon cyan halo */}
            <text
              x={item.x}
              y="60"
              textAnchor="middle"
              className="games-neon-svg-text games-neon-tube-halo"
              filter="url(#jogosNeonGlow)"
            >
              {item.char}
            </text>

            {/* Mid bright cyan LED glass tube */}
            <text
              x={item.x}
              y="60"
              textAnchor="middle"
              className="games-neon-svg-text games-neon-tube-mid"
            >
              {item.char}
            </text>

            {/* Inner crisp white-cyan LED filament */}
            <text
              x={item.x}
              y="60"
              textAnchor="middle"
              className="games-neon-svg-text games-neon-tube-core"
              filter="url(#jogosCoreGlow)"
            >
              {item.char}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function SoloJoystickIcon() {
  return (
    <svg width="42" height="44" viewBox="0 0 46 48" fill="none" aria-hidden="true">
      <circle cx="23" cy="11" r="6" stroke="#5CE1F6" strokeWidth="2.4" />
      <circle cx="21" cy="9.2" r="1.4" fill="#CFFAFE" />
      <line x1="23" y1="17" x2="23" y2="28" stroke="#5CE1F6" strokeWidth="2.6" strokeLinecap="round" />
      <rect x="11" y="28" width="24" height="6" rx="2" stroke="#5CE1F6" strokeWidth="2.2" />
      <rect x="7" y="34" width="32" height="6.5" rx="2" stroke="#5CE1F6" strokeWidth="2.2" />
      <line x1="14" y1="25.5" x2="18" y2="25.5" stroke="#5CE1F6" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function CoopControllersIcon() {
  return (
    <svg width="48" height="44" viewBox="0 0 54 48" fill="none" aria-hidden="true">
      {/* Left player (cyan) */}
      <circle cx="15" cy="11" r="4.8" stroke="#5CE1F6" strokeWidth="2.1" />
      <path d="M7 24C7 19.6 10.5 17 15 17C19.5 17 23 19.6 23 24" stroke="#5CE1F6" strokeWidth="2.1" strokeLinecap="round" />
      <rect x="4" y="25" width="21" height="14" rx="6" stroke="#5CE1F6" strokeWidth="2.1" />
      <line x1="10" y1="29.5" x2="10" y2="34.5" stroke="#5CE1F6" strokeWidth="2" strokeLinecap="round" />
      <line x1="7.5" y1="32" x2="12.5" y2="32" stroke="#5CE1F6" strokeWidth="2" strokeLinecap="round" />
      <circle cx="19" cy="30.5" r="1.2" fill="#5CE1F6" />
      <circle cx="21" cy="33.2" r="1.2" fill="#5CE1F6" />

      {/* Right player (pink) */}
      <circle cx="38" cy="11" r="4.8" stroke="#F472B6" strokeWidth="2.1" />
      <path d="M30 24C30 19.6 33.5 17 38 17C42.5 17 46 19.6 46 24" stroke="#F472B6" strokeWidth="2.1" strokeLinecap="round" />
      <rect x="28" y="25" width="21" height="14" rx="6" stroke="#F472B6" strokeWidth="2.1" />
      <line x1="34" y1="29.5" x2="34" y2="34.5" stroke="#F472B6" strokeWidth="2" strokeLinecap="round" />
      <line x1="31.5" y1="32" x2="36.5" y2="32" stroke="#F472B6" strokeWidth="2" strokeLinecap="round" />
      <circle cx="43" cy="30.5" r="1.2" fill="#F472B6" />
      <circle cx="45" cy="33.2" r="1.2" fill="#F472B6" />
    </svg>
  );
}

function PartyTeamIcon() {
  return (
    <svg width="48" height="44" viewBox="0 0 54 48" fill="none" aria-hidden="true">
      {/* Flag on top */}
      <line x1="27" y1="6" x2="27" y2="21" stroke="#FDE047" strokeWidth="2.2" strokeLinecap="round" />
      <path
        d="M27 7H40L37 11.5L40 16H27V7Z"
        stroke="#FDE047"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      {/* Left member (cyan) */}
      <circle cx="12" cy="27" r="4.2" stroke="#5CE1F6" strokeWidth="2.1" />
      <path d="M5 40C5 35.8 8 33.2 12 33.2C15 33.2 17.5 34.7 18.6 37" stroke="#5CE1F6" strokeWidth="2.1" strokeLinecap="round" />
      {/* Right member (yellow) */}
      <circle cx="42" cy="27" r="4.2" stroke="#FDE047" strokeWidth="2.1" />
      <path d="M49 40C49 35.8 46 33.2 42 33.2C39 33.2 36.5 34.7 35.4 37" stroke="#FDE047" strokeWidth="2.1" strokeLinecap="round" />
      {/* Center member (cyan) */}
      <circle cx="27" cy="25.5" r="4.8" stroke="#5CE1F6" strokeWidth="2.2" />
      <path d="M18.5 41C18.5 36.2 22.2 33.2 27 33.2C31.8 33.2 35.5 36.2 35.5 41" stroke="#5CE1F6" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function SilviaCoinVideo() {
  return (
    <div className="games-coin-stage" aria-hidden="true">
      <video
        className="games-coin-video"
        src="/jogos/silvia-coin.mp4"
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
      />
      <span className="games-coin-glow-overlay" />
    </div>
  );
}

function ExitDoorNeonIcon({ altPhase = false }: { altPhase?: boolean }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      className={`games-exit-icon ${altPhase ? 'games-exit-icon--alt' : ''}`}
      aria-hidden="true"
    >
      <path
        d="M14 7.5V6C14 4.9 13.1 4 12 4H6.5C5.4 4 4.5 4.9 4.5 6V18C4.5 19.1 5.4 20 6.5 20H12C13.1 20 14 19.1 14 18V16.5"
        stroke="#FF5A65"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M10 12H19.5M19.5 12L16.2 8.7M19.5 12L16.2 15.3"
        stroke="#FF5A65"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ArcadeGhostSvg() {
  return (
    <svg width="42" height="45" viewBox="0 0 28 30" fill="none" className="games-chase-ghost" aria-hidden="true">
      <path
        d="M3 13C3 6.9 7.9 2 14 2C20.1 2 25 6.9 25 13V27.5L21.2 24.2L17.6 27.5L14 24.2L10.4 27.5L6.8 24.2L3 27.5V13Z"
        fill="#38BDF8"
      />
      {/* Eyes looking forward (right) */}
      <ellipse cx="11.5" cy="12" rx="3" ry="3.8" fill="#FFFFFF" />
      <ellipse cx="19.5" cy="12" rx="3" ry="3.8" fill="#FFFFFF" />
      <circle cx="12.8" cy="12.2" r="1.6" fill="#0F172A" />
      <circle cx="20.8" cy="12.2" r="1.6" fill="#0F172A" />
    </svg>
  );
}

export function GamesScreen({
  onClose,
  bankBalance = 0,
  bankFrozen = false,
  onBalanceUpdated,
}: GamesScreenProps) {
  const [view, setView] = useState<GamesView>('hub');
  const [selectedModeNotice, setSelectedModeNotice] = useState<string | null>(null);
  const [chaseRun, setChaseRun] = useState<ChaseRun | null>(null);
  const [shortCycle, setShortCycle] = useState<number | null>(null);

  useSystemThemeColor(
    view === 'pong'
      ? '#080d18'
      : view === 'tetris'
        ? '#060916'
        : view === 'cobrinha'
          ? '#ebe4d5'
          : view === 'memoria'
            ? '#070b18'
            : view === 'quiz'
              ? '#111318'
              : view === 'complete-a-palavra'
                ? '#0d0a1a'
                : view === 'solo-chess'
                  ? '#080d18'
                : view === 'slot'
                  ? '#0b0a14'
                  : '#060914',
  );

  // Trigger dramatic LED short-circuit flicker + intense sparks burst periodically
  useEffect(() => {
    let cycleCount = 0;
    let sparkOffTimer: number | null = null;
    let interval: number | null = null;
    const triggerSpark = () => {
      cycleCount += 1;
      setShortCycle(cycleCount);
      sparkOffTimer = window.setTimeout(() => setShortCycle(null), 1100);
    };

    const initial = window.setTimeout(() => {
      triggerSpark();
      interval = window.setInterval(triggerSpark, 10400);
    }, 3800);
    return () => {
      window.clearTimeout(initial);
      if (interval !== null) window.clearInterval(interval);
      if (sparkOffTimer !== null) window.clearTimeout(sparkOffTimer);
    };
  }, []);

  // Trigger Pac-Man chasing Ghost every 20 seconds, alternating LTR -> RTL -> LTR
  useEffect(() => {
    let runCounter = 0;
    let clearTimer: number | null = null;

    const launchChase = () => {
      runCounter += 1;
      const direction: ChaseDirection = runCounter % 2 === 1 ? 'ltr' : 'rtl';
      setChaseRun({ id: runCounter, direction });
      if (clearTimer !== null) window.clearTimeout(clearTimer);
      clearTimer = window.setTimeout(() => {
        setChaseRun(null);
      }, 5400);
    };

    // First pass shortly after entering, then every 20 seconds strictly alternating
    const firstTimer = window.setTimeout(launchChase, 3500);
    const interval = window.setInterval(launchChase, 20000);

    return () => {
      window.clearTimeout(firstTimer);
      window.clearInterval(interval);
      if (clearTimer !== null) window.clearTimeout(clearTimer);
    };
  }, []);

  useEffect(() => {
    if (!selectedModeNotice) return;
    const t = window.setTimeout(() => setSelectedModeNotice(null), 2800);
    return () => window.clearTimeout(t);
  }, [selectedModeNotice]);

  if (view === 'slot') {
    return (
      <SlotMachineScreen
        onBack={() => {
          setSelectedModeNotice(null);
          setView('solo');
        }}
        onExitGames={onClose}
        initialBalance={bankBalance}
        bankFrozen={bankFrozen}
        onBalanceUpdated={onBalanceUpdated}
      />
    );
  }

  if (view === 'pong') {
    return (
      <PongScreen
        onBack={() => {
          setSelectedModeNotice(null);
          setView('solo');
        }}
        onBalanceUpdated={onBalanceUpdated}
      />
    );
  }

  if (view === 'tetris') {
    return (
      <TetrisScreen
        onBack={() => {
          setSelectedModeNotice(null);
          setView('solo');
        }}
        onBalanceUpdated={onBalanceUpdated}
      />
    );
  }

  if (view === 'cobrinha') {
    return (
      <SnakeScreen
        onBack={() => {
          setSelectedModeNotice(null);
          setView('solo');
        }}
        onBalanceUpdated={onBalanceUpdated}
      />
    );
  }

  if (view === 'memoria') {
    return (
      <MemoryScreen
        onBack={() => {
          setSelectedModeNotice(null);
          setView('solo');
        }}
        onBalanceUpdated={onBalanceUpdated}
      />
    );
  }

  if (view === 'quiz') {
    return (
      <QuizScreen
        onBack={() => {
          setSelectedModeNotice(null);
          setView('solo');
        }}
        onBalanceUpdated={onBalanceUpdated}
      />
    );
  }

  if (view === 'complete-a-palavra') {
    return (
      <CompleteWordScreen
        onBack={() => {
          setSelectedModeNotice(null);
          setView('solo');
        }}
        onBalanceUpdated={onBalanceUpdated}
      />
    );
  }

<<<<<<< HEAD
  if (view === 'xadrez') {
    return (
      <ChessScreen
        mode="online"
        onBack={() => {
          setSelectedModeNotice(null);
          setView('amigo');
        }}
=======
  if (view === 'chess') {
    return (
      <ChessScreen
        onBack={() => setView('friend-games')}
        onBalanceUpdated={onBalanceUpdated}
>>>>>>> e26435be82aa7f15f6af98bd802864e6956470d8
      />
    );
  }

<<<<<<< HEAD
  if (view === 'xadrez-solo') {
    return (
      <ChessScreen
        mode="cpu"
=======
  if (view === 'solo-chess') {
    return (
      <SoloChessScreen
>>>>>>> e26435be82aa7f15f6af98bd802864e6956470d8
        onBack={() => {
          setSelectedModeNotice(null);
          setView('solo');
        }}
<<<<<<< HEAD
=======
        onBalanceUpdated={onBalanceUpdated}
>>>>>>> e26435be82aa7f15f6af98bd802864e6956470d8
      />
    );
  }

  return (
    <main className="games-screen" aria-label="Jogos — Arcade Traditio">
      {/* Neon LED Tube Header Sign "JOGOS" with dramatic short-circuit + intense sparks */}
      <header className="games-header">
        <div className="games-header-side">
          <HeaderStarSvg color="#FDE047" size={20} className="games-star-svg--gold games-star--tl" />
          <HeaderJoystickSvg />
          <HeaderStarSvg color="#67E8F9" size={14} className="games-star-svg--cyan games-star--bl" />
        </div>

        <div className={`games-neon-sign-wrap ${shortCycle !== null ? 'games-neon-sign-wrap--spark' : ''}`}>
          <NeonJogosSign shortCycle={shortCycle} />
          {shortCycle !== null && (
            <div key={shortCycle} className="games-sparks-layer" aria-hidden="true">
              <span className="games-short-flash games-short-flash--a" />
              <span className="games-short-flash games-short-flash--b" />
              <span className="games-spark games-spark--1" />
              <span className="games-spark games-spark--2" />
              <span className="games-spark games-spark--3 games-spark--cyan" />
              <span className="games-spark games-spark--4" />
              <span className="games-spark games-spark--5" />
              <span className="games-spark games-spark--6 games-spark--cyan" />
              <span className="games-spark games-spark--7" />
              <span className="games-spark games-spark--8 games-spark--cyan" />
              <span className="games-spark games-spark--9" />
              <span className="games-spark games-spark--10" />
              <span className="games-spark games-spark--11 games-spark--cyan" />
              <span className="games-spark games-spark--12" />
              <span className="games-spark games-spark--13" />
              <span className="games-spark games-spark--14 games-spark--cyan" />
              <span className="games-spark games-spark--15" />
              <span className="games-spark games-spark--16" />
            </div>
          )}
        </div>

        <div className="games-header-side">
          <HeaderStarSvg color="#67E8F9" size={14} className="games-star-svg--cyan games-star--tr" />
          <HeaderJoystickSvg flip />
          <HeaderStarSvg color="#FDE047" size={20} className="games-star-svg--gold games-star--br" />
        </div>
      </header>

      {view === 'hub' ? (
        <div className="games-content games-content--hub">
          {/* Silvias Info Banner with 1:1 Spinning Coin Video */}
          <section className="games-info-banner" aria-label="Premiação em Silvias">
            <SilviaCoinVideo />
            <p className="games-info-text">
              Os jogos dessa página geram Silvias, as quais você pode juntar como patrimônio.
            </p>
          </section>

          {/* 3 Neon Arcade Mode Buttons */}
          <nav className="games-modes-list" aria-label="Modos de jogo">
            <button
              type="button"
              className="games-mode-btn games-mode-btn--cyan"
              onClick={() => {
                setSelectedModeNotice(null);
                setView('solo');
              }}
            >
              <span className="games-mode-corners" aria-hidden="true" />
              <span className="games-mode-icon">
                <SoloJoystickIcon />
              </span>
              <span className="games-mode-text">
                <span className="games-mode-title">JOGO SOLO</span>
                <span className="games-mode-sub">1 PLAYER • SOLO MODE</span>
              </span>
            </button>

            <button
              type="button"
              className="games-mode-btn games-mode-btn--pink"
              onClick={() => {
                setSelectedModeNotice(null);
<<<<<<< HEAD
                setView('amigo');
=======
                setView('friend-games');
>>>>>>> e26435be82aa7f15f6af98bd802864e6956470d8
              }}
            >
              <span className="games-mode-corners" aria-hidden="true" />
              <span className="games-mode-icon">
                <CoopControllersIcon />
              </span>
              <span className="games-mode-text">
                <span className="games-mode-title">JOGO COM AMIGO</span>
                <span className="games-mode-sub">2 PLAYERS • CO-OP</span>
              </span>
            </button>

            <button
              type="button"
              className="games-mode-btn games-mode-btn--yellow"
              onClick={() => setSelectedModeNotice('Modo Jogo com Partido em desenvolvimento!')}
            >
              <span className="games-mode-corners" aria-hidden="true" />
              <span className="games-mode-icon">
                <PartyTeamIcon />
              </span>
              <span className="games-mode-text">
                <span className="games-mode-title">JOGO COM PARTIDO</span>
                <span className="games-mode-sub">PARTY MODE • TEAM</span>
              </span>
            </button>
          </nav>

          {/* Open Stage Below Buttons: Pac-Man chasing Ghost every 20s alternating direction */}
          <div className="games-chase-stage" aria-hidden="true">
            {selectedModeNotice && (
              <div className="games-mode-toast" role="status">
                {selectedModeNotice}
              </div>
            )}

            {chaseRun && (
              <div
                key={chaseRun.id}
                className={`games-chase-runner games-chase-runner--${chaseRun.direction}`}
              >
                {/* Pac-Man chasing behind */}
                <div className="games-pacman">
                  <span className="games-pacman-top" />
                  <span className="games-pacman-bottom" />
                </div>
                {/* Pellets between them */}
                <span className="games-pellet" />
                <span className="games-pellet" />
                {/* Ghost running ahead */}
                <ArcadeGhostSvg />
              </div>
            )}
          </div>
        </div>
      ) : view === 'solo' ? (
        <div className="games-content games-content--solo">
          <div className="games-solo-header-row">
            <span className="games-solo-badge">JOGO SOLO</span>
            <span className="games-solo-sub">1 PLAYER • ESCOLHA UM JOGO</span>
          </div>

          <nav className="games-solo-list" aria-label="Lista de jogos solo">
            <button
              type="button"
<<<<<<< HEAD
              className="games-amigo-card-btn games-amigo-card-btn--gold"
              onClick={() => {
                setSelectedModeNotice(null);
                setView('xadrez-solo');
              }}
              aria-label="Xadrez contra CPU"
            >
              <span className="games-amigo-card-icon-wrap" aria-hidden="true">
                <img
                  src="/jogos/amigo-xadrez.png"
                  alt=""
                  className="games-amigo-card-icon"
                  draggable={false}
                />
              </span>
              <span className="games-amigo-card-title">XADREZ</span>
=======
              className="games-friend-chess-card games-solo-chess-card"
              onClick={() => {
                setSelectedModeNotice(null);
                setView('solo-chess');
              }}
              aria-label="Jogar xadrez contra a CPU local"
            >
              <span className="games-friend-chess-icon" aria-hidden="true">♞</span>
              <span className="games-friend-chess-copy">
                <strong>XADREZ CONTRA CPU</strong>
                <span>Clássico ou Sonho Febril • partida local</span>
              </span>
              <span className="games-friend-chess-arrow" aria-hidden="true">›</span>
>>>>>>> e26435be82aa7f15f6af98bd802864e6956470d8
            </button>
            {SOLO_GAMES.map((game) => (
              <button
                key={game.id}
                type="button"
                className="games-solo-card-btn"
                onClick={() => {
                  if (game.id === 'caca-niqueis') {
                    setSelectedModeNotice(null);
                    setView('slot');
                  } else if (game.id === 'pong') {
                    setSelectedModeNotice(null);
                    setView('pong');
                  } else if (game.id === 'tetris') {
                    setSelectedModeNotice(null);
                    setView('tetris');
                  } else if (game.id === 'cobrinha') {
                    setSelectedModeNotice(null);
                    setView('cobrinha');
                  } else if (game.id === 'memoria') {
                    setSelectedModeNotice(null);
                    setView('memoria');
                  } else if (game.id === 'quiz') {
                    setSelectedModeNotice(null);
                    setView('quiz');
                  } else if (game.id === 'complete-a-palavra') {
                    setSelectedModeNotice(null);
                    setView('complete-a-palavra');
                  } else {
                    setSelectedModeNotice(`${game.label} em desenvolvimento!`);
                  }
                }}
                aria-label={game.label}
              >
                <img
                  src={game.image}
                  alt={game.label}
                  className="games-solo-card-img"
                  draggable={false}
                />
              </button>
            ))}
          </nav>

          {selectedModeNotice && (
            <div className="games-mode-toast games-solo-toast" role="status">
              {selectedModeNotice}
            </div>
          )}
        </div>
      ) : (
        <div className="games-content games-content--solo">
          <div className="games-solo-header-row">
<<<<<<< HEAD
            <span className="games-solo-badge games-amigo-badge">COM AMIGO (2)</span>
            <span className="games-solo-sub">2 PLAYERS • ESCOLHA UM JOGO</span>
          </div>

          <nav className="games-solo-list games-amigo-list" aria-label="Lista de jogos com amigo">
            {AMIGO_GAMES.map((game) => (
              <button
                key={game.id}
                type="button"
                className={`games-amigo-card-btn games-amigo-card-btn--${game.theme}`}
                onClick={() => {
                  if (game.id === 'xadrez') {
                    setSelectedModeNotice(null);
                    setView('xadrez');
                  } else {
                    setSelectedModeNotice(`${game.label} (2 Players) em desenvolvimento!`);
                  }
                }}
                aria-label={game.label}
              >
                <span className="games-amigo-card-icon-wrap" aria-hidden="true">
                  <img
                    src={game.image}
                    alt=""
                    className="games-amigo-card-icon"
                    draggable={false}
                  />
                </span>
                <span className="games-amigo-card-title">{game.label.toUpperCase()}</span>
              </button>
            ))}
          </nav>

          {selectedModeNotice && (
            <div className="games-mode-toast games-solo-toast" role="status">
              {selectedModeNotice}
            </div>
          )}
=======
            <span className="games-solo-badge games-friend-badge">JOGO COM AMIGO</span>
            <span className="games-solo-sub">2 PLAYERS • ESCOLHA UM JOGO</span>
          </div>
          <nav className="games-solo-list" aria-label="Lista de jogos com amigo">
            <button
              type="button"
              className="games-friend-chess-card"
              onClick={() => setView('chess')}
              aria-label="Jogar xadrez com um amigo"
            >
              <span className="games-friend-chess-icon" aria-hidden="true">♞</span>
              <span className="games-friend-chess-copy">
                <strong>XADREZ</strong>
                <span>Crie uma sala e convide seu amigo</span>
              </span>
              <span className="games-friend-chess-arrow" aria-hidden="true">›</span>
            </button>
          </nav>
>>>>>>> e26435be82aa7f15f6af98bd802864e6956470d8
        </div>
      )}

      {/* Darker Neon Red Footer Button with Alternating Blinking Icons */}
      <footer className="games-footer">
        <button
          type="button"
          className="games-exit-btn"
          onClick={() => {
<<<<<<< HEAD
            if (view === 'solo' || view === 'amigo') {
=======
            if (view === 'solo' || view === 'friend-games') {
>>>>>>> e26435be82aa7f15f6af98bd802864e6956470d8
              setSelectedModeNotice(null);
              setView('hub');
            } else {
              onClose();
            }
          }}
<<<<<<< HEAD
          aria-label={view === 'solo' || view === 'amigo' ? 'Voltar para Jogos' : 'Sair de Jogos'}
        >
          <ExitDoorNeonIcon />
          <span className="games-exit-label">{view === 'solo' || view === 'amigo' ? 'VOLTAR' : 'SAIR'}</span>
=======
          aria-label={view === 'solo' || view === 'friend-games' ? 'Voltar para Jogos' : 'Sair de Jogos'}
        >
          <ExitDoorNeonIcon />
          <span className="games-exit-label">{view === 'solo' || view === 'friend-games' ? 'VOLTAR' : 'SAIR'}</span>
>>>>>>> e26435be82aa7f15f6af98bd802864e6956470d8
          <ExitDoorNeonIcon altPhase />
        </button>
      </footer>
    </main>
  );
}
