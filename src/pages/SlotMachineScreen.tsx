import { useEffect, useMemo, useRef, useState } from 'react';
import { loadManagedUsers, updateManagedUser } from '../utils/adminStore';
import { loadSession } from '../utils/sessionStorage';
import { useSystemThemeColor } from '../utils/systemThemeColor';

interface SlotMachineScreenProps {
  onBack: () => void;
  onExitGames: () => void;
  initialBalance?: number;
  bankFrozen?: boolean;
  onBalanceUpdated?: () => void;
}

type SlotSymbolId = 'seven' | 'cherry' | 'diamond' | 'bell' | 'star';
type SpinOutcome = 'loss' | 'pair_split' | 'pair_adjacent' | 'triple';
type DealerMood = 'idle' | 'laugh' | 'shrug' | 'angry';
type SlotTheme = 'neon' | 'noir';

const SLOT_THEME_STORAGE_KEY = 'traditio_slot_theme_v1';

function loadSlotTheme(): SlotTheme {
  try {
    const raw = window.localStorage.getItem(SLOT_THEME_STORAGE_KEY);
    if (raw === 'neon' || raw === 'noir') return raw;
  } catch {
    // Ignore storage errors
  }
  return 'noir';
}

function saveSlotTheme(theme: SlotTheme): void {
  try {
    window.localStorage.setItem(SLOT_THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage errors
  }
}

interface SlotSymbolDef {
  id: SlotSymbolId;
  emoji: string;
  label: string;
}

const SYMBOLS: SlotSymbolDef[] = [
  { id: 'seven', emoji: '7', label: 'Sete' },
  { id: 'cherry', emoji: '🍒', label: 'Cereja' },
  { id: 'diamond', emoji: '💎', label: 'Diamante' },
  { id: 'bell', emoji: '🔔', label: 'Sino' },
  { id: 'star', emoji: '⭐', label: 'Estrela' },
];

const DEALER_IMAGES: Record<DealerMood, string> = {
  idle: '/jogos/dealer-idle.png',
  laugh: '/jogos/dealer-laugh.png',
  shrug: '/jogos/dealer-shrug.png',
  angry: '/jogos/dealer-angry.png',
};

const CASINO_ENTITY_NAME = 'CassinoTraditioLTA';

function formatSilvias(value: number): string {
  const isInteger = Math.abs(value - Math.round(value)) < 0.001;
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: isInteger ? 0 : 2,
    maximumFractionDigits: isInteger ? 0 : 2,
  });
}

function formatSignedSilvias(value: number): string {
  if (Math.abs(value) < 0.001) return '0';
  const sign = value > 0 ? '+' : '-';
  return `${sign}${formatSilvias(Math.abs(value))}`;
}

function getActiveUserId(): string | null {
  const session = loadSession();
  if (!session) return null;
  return session.userId || `user-${session.createdAt}`;
}

function readCurrentBankBalance(fallback: number): number {
  const userId = getActiveUserId();
  if (!userId) return fallback;
  const found = loadManagedUsers().find((u) => u.id === userId);
  if (found && typeof found.bankBalance === 'number') return found.bankBalance;
  const session = loadSession();
  if (session && typeof session.bankBalance === 'number') return session.bankBalance;
  return fallback;
}

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

/**
 * Independent random draw (sem vício de vez determinada):
 * - 5%: 3 símbolos iguais (4x)
 * - 15%: 2 símbolos iguais lado a lado (2x)
 * - 25%: 2 símbolos iguais separados (1,5x)
 * - 55%: 3 símbolos diferentes (perda)
 */
function rollOutcome(): { outcome: SpinOutcome; reels: [SlotSymbolId, SlotSymbolId, SlotSymbolId] } {
  const r = Math.random();
  const ids = SYMBOLS.map((s) => s.id);

  if (r < 0.05) {
    const s = pickRandom(ids);
    return { outcome: 'triple', reels: [s, s, s] };
  }

  if (r < 0.2) {
    const match = pickRandom(ids);
    const other = pickRandom(ids.filter((id) => id !== match));
    const pairOnLeft = Math.random() < 0.5;
    return {
      outcome: 'pair_adjacent',
      reels: pairOnLeft ? [match, match, other] : [other, match, match],
    };
  }

  if (r < 0.45) {
    const match = pickRandom(ids);
    const other = pickRandom(ids.filter((id) => id !== match));
    return {
      outcome: 'pair_split',
      reels: [match, other, match],
    };
  }

  // All 3 distinct symbols
  const shuffled = [...ids].sort(() => Math.random() - 0.5);
  return {
    outcome: 'loss',
    reels: [shuffled[0], shuffled[1], shuffled[2]],
  };
}

function getSymbolNeighbor(id: SlotSymbolId, offset: number): SlotSymbolId {
  const idx = SYMBOLS.findIndex((s) => s.id === id);
  const next = (idx + offset + SYMBOLS.length) % SYMBOLS.length;
  return SYMBOLS[next].id;
}

function SlotSymbolGraphic({ id }: { id: SlotSymbolId }) {
  if (id === 'seven') {
    return (
      <span className="slot-symbol-seven" aria-label="7">
        7
      </span>
    );
  }
  const found = SYMBOLS.find((s) => s.id === id);
  return (
    <span className="slot-symbol-emoji" aria-label={found?.label ?? id}>
      {found?.emoji ?? '7'}
    </span>
  );
}

export function SlotMachineScreen({
  onBack,
  initialBalance = 0,
  bankFrozen = false,
  onBalanceUpdated,
}: SlotMachineScreenProps) {
  const userId = useMemo(() => getActiveUserId(), []);
  const [balance, setBalance] = useState<number>(() => readCurrentBankBalance(initialBalance));
  // Always starts at 0 for each new session entering the slot machine
  const [netProfit, setNetProfit] = useState<number>(0);
  const sessionNetRef = useRef<number>(0);
  const statementFlushedRef = useRef<boolean>(false);
  const [betInput, setBetInput] = useState<string>(() => {
    const initial = readCurrentBankBalance(initialBalance);
    return initial >= 10 ? '10' : initial >= 1 ? String(Math.floor(initial)) : '0';
  });

  const [reels, setReels] = useState<[SlotSymbolId, SlotSymbolId, SlotSymbolId]>([
    'seven',
    'seven',
    'seven',
  ]);
  const [spinningReels, setSpinningReels] = useState<[boolean, boolean, boolean]>([
    false,
    false,
    false,
  ]);
  const [isSpinning, setIsSpinning] = useState(false);
  const [betConfirmed, setBetConfirmed] = useState(false);

  const [resultText, setResultText] = useState<string>('AGUARDANDO JOGADA...');
  const [resultIsMarquee, setResultIsMarquee] = useState<boolean>(false);
  const [resultTone, setResultTone] = useState<'idle' | 'win' | 'loss'>('idle');
  const [errorHint, setErrorHint] = useState<string | null>(null);

  const [dealerMood, setDealerMood] = useState<DealerMood>('idle');
  const [dealerSpeech, setDealerSpeech] = useState<string>(
    'OLÁ VOCÊ AI! VAI APOSTAR AQUI NO MEU CASSINO? CUIDADO PARA A BRINCADEIRA NÃO ACABAR TÃO CEDO!',
  );
  const lastOutcomeRef = useRef<'win' | 'loss' | null>(null);
  const idleResetTimerRef = useRef<number | null>(null);
  const spinIntervalsRef = useRef<number[]>([]);
  const spinTimeoutsRef = useRef<number[]>([]);

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [theme, setTheme] = useState<SlotTheme>(() => loadSlotTheme());
  useSystemThemeColor(theme === 'noir' ? '#16120c' : '#0b0a14');

  const toggleTheme = () => {
    setTheme((prev) => {
      const next: SlotTheme = prev === 'noir' ? 'neon' : 'noir';
      saveSlotTheme(next);
      return next;
    });
  };

  // Sync balance if prop changes externally
  useEffect(() => {
    setBalance(readCurrentBankBalance(initialBalance));
  }, [initialBalance]);

  const flushSessionStatement = () => {
    if (statementFlushedRef.current) return;
    const sessionDelta = Math.round(sessionNetRef.current * 100) / 100;
    if (!userId || Math.abs(sessionDelta) < 0.01) return;

    statementFlushedRef.current = true;
    sessionNetRef.current = 0;

    const users = loadManagedUsers();
    const target = users.find((u) => u.id === userId);
    const existingTx = target?.bankTransactions ?? [];

    const entry = {
      id: `slot-session-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: (sessionDelta > 0 ? 'received' : 'sent') as 'received' | 'sent',
      amount: Math.abs(sessionDelta),
      counterparty: CASINO_ENTITY_NAME,
      createdAt: new Date().toLocaleString('pt-BR'),
    };

    updateManagedUser(userId, {
      bankTransactions: [entry, ...existingTx].slice(0, 100),
    });
    onBalanceUpdated?.();
  };

  // Cleanup timers and flush consolidated bank statement when exiting or closing the app
  useEffect(() => {
    const handleBeforeLeave = () => flushSessionStatement();
    window.addEventListener('pagehide', handleBeforeLeave);
    window.addEventListener('beforeunload', handleBeforeLeave);
    return () => {
      window.removeEventListener('pagehide', handleBeforeLeave);
      window.removeEventListener('beforeunload', handleBeforeLeave);
      if (idleResetTimerRef.current !== null) window.clearTimeout(idleResetTimerRef.current);
      spinIntervalsRef.current.forEach((id) => window.clearInterval(id));
      spinTimeoutsRef.current.forEach((id) => window.clearTimeout(id));
      flushSessionStatement();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clearIdleTimer = () => {
    if (idleResetTimerRef.current !== null) {
      window.clearTimeout(idleResetTimerRef.current);
      idleResetTimerRef.current = null;
    }
  };

  const resetDealerToWaitingLine = () => {
    if (lastOutcomeRef.current === null) return;
    clearIdleTimer();
    setDealerMood('idle');
    setDealerSpeech(
      lastOutcomeRef.current === 'win'
        ? 'Vejamos se sua sorte continua'
        : 'Mais sorte na próxima!',
    );
  };

  const handleInteractionForNewBet = () => {
    setErrorHint(null);
    if (!isSpinning && dealerMood !== 'idle') {
      resetDealerToWaitingLine();
    }
  };

  const parsedBet = useMemo(() => {
    const clean = betInput.replace(/\D/g, '');
    if (!clean) return 0;
    const n = Number.parseInt(clean, 10);
    return Number.isFinite(n) ? n : 0;
  }, [betInput]);

  const MIN_BET_ALERT = 'NÃO É POSSÍVEL APOSTAR NADA (MÍN. 1)';

  const handleIncreaseBet = () => {
    if (isSpinning) return;
    handleInteractionForNewBet();
    const maxBet = Math.floor(balance);
    if (maxBet <= 0) {
      setBetInput('0');
      setResultIsMarquee(false);
      setResultTone('loss');
      setResultText(MIN_BET_ALERT);
      return;
    }
    const current = parsedBet || 0;
    const rawNext = current < 10 ? 10 : current + 10;
    const next = Math.max(1, Math.min(maxBet, rawNext));
    setBetInput(String(next));
    if (next > 1 && resultText === MIN_BET_ALERT) {
      setResultIsMarquee(false);
      setResultTone('idle');
      setResultText('AGUARDANDO JOGADA...');
    }
  };

  const handleDecreaseBet = () => {
    if (isSpinning) return;
    handleInteractionForNewBet();
    const current = parsedBet || 0;
    if (current <= 1) {
      setResultIsMarquee(false);
      setResultTone('loss');
      setResultText(MIN_BET_ALERT);
      return;
    }

    let next: number;
    if (current > 10) {
      next = Math.max(10, current - 10);
    } else if (current > 2) {
      next = Math.max(2, current - 2);
    } else {
      next = 1;
    }

    setBetInput(String(next));
    if (next <= 1) {
      setResultIsMarquee(false);
      setResultTone('loss');
      setResultText(MIN_BET_ALERT);
    }
  };

  const handleBetInputChange = (raw: string) => {
    if (isSpinning) return;
    handleInteractionForNewBet();
    const digitsOnly = raw.replace(/\D/g, '');
    if (!digitsOnly) {
      setBetInput('');
      return;
    }
    const num = Number.parseInt(digitsOnly, 10);
    if (Number.isNaN(num)) return;
    setBetInput(String(num));
    if (num <= 1) {
      setResultIsMarquee(false);
      setResultTone('loss');
      setResultText(MIN_BET_ALERT);
    } else if (resultText === MIN_BET_ALERT) {
      setResultIsMarquee(false);
      setResultTone('idle');
      setResultText('AGUARDANDO JOGADA...');
    }
  };

  const commitBalanceChange = (newBalance: number) => {
    const safeBalance = Math.max(0, Math.round(newBalance * 100) / 100);
    setBalance(safeBalance);

    if (userId) {
      updateManagedUser(userId, {
        bankBalance: safeBalance,
      });
      onBalanceUpdated?.();
    }
  };

  const handleConfirmBet = () => {
    if (isSpinning) return;
    setErrorHint(null);
    clearIdleTimer();

    if (bankFrozen) {
      setErrorHint('Sua conta do banco está congelada.');
      return;
    }

    const currentBalance = readCurrentBankBalance(balance);
    if (currentBalance !== balance) setBalance(currentBalance);

    const bet = parsedBet;
    if (!Number.isInteger(bet) || bet <= 0) {
      setErrorHint('Digite um valor inteiro maior que zero.');
      return;
    }

    if (bet > currentBalance) {
      setErrorHint(`Saldo insuficiente. Máximo: ${formatSilvias(Math.floor(currentBalance))}.`);
      return;
    }

    // Transform the bet box into the clickable "GIRAR" button without spinning yet
    setBetConfirmed(true);
  };

  const handleSpin = () => {
    if (isSpinning || !betConfirmed) return;
    setErrorHint(null);
    clearIdleTimer();

    if (bankFrozen) {
      setErrorHint('Sua conta do banco está congelada.');
      setBetConfirmed(false);
      return;
    }

    const currentBalance = readCurrentBankBalance(balance);
    if (currentBalance !== balance) setBalance(currentBalance);

    const bet = parsedBet;
    if (!Number.isInteger(bet) || bet <= 0 || bet > currentBalance) {
      setErrorHint(
        bet > currentBalance
          ? `Saldo insuficiente. Máximo: ${formatSilvias(Math.floor(currentBalance))}.`
          : 'Digite um valor inteiro maior que zero.',
      );
      setBetConfirmed(false);
      return;
    }

    // Start spinning the reels
    setIsSpinning(true);
    setResultIsMarquee(false);
    setResultTone('idle');
    setResultText('SORTEANDO...');
    setSpinningReels([true, true, true]);

    const { outcome, reels: finalReels } = rollOutcome();

    // Clear previous animation timers just in case
    spinIntervalsRef.current.forEach((id) => window.clearInterval(id));
    spinTimeoutsRef.current.forEach((id) => window.clearTimeout(id));
    spinIntervalsRef.current = [];
    spinTimeoutsRef.current = [];

    // Spin each reel independently
    const randomSymbolId = () => SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)].id;
    const intervals = [0, 1, 2].map((reelIdx) =>
      window.setInterval(() => {
        setReels((prev) => {
          const next: [SlotSymbolId, SlotSymbolId, SlotSymbolId] = [...prev] as [
            SlotSymbolId,
            SlotSymbolId,
            SlotSymbolId,
          ];
          next[reelIdx] = randomSymbolId();
          return next;
        });
      }, 75 + reelIdx * 10),
    );
    spinIntervalsRef.current = intervals;

    // Stop reels staggered left -> center -> right
    const stopDelays = [1100, 1650, 2250];
    stopDelays.forEach((delay, reelIdx) => {
      const t = window.setTimeout(() => {
        window.clearInterval(intervals[reelIdx]);
        setReels((prev) => {
          const next: [SlotSymbolId, SlotSymbolId, SlotSymbolId] = [...prev] as [
            SlotSymbolId,
            SlotSymbolId,
            SlotSymbolId,
          ];
          next[reelIdx] = finalReels[reelIdx];
          return next;
        });
        setSpinningReels((prev) => {
          const next: [boolean, boolean, boolean] = [...prev] as [boolean, boolean, boolean];
          next[reelIdx] = false;
          return next;
        });

        // Finalize after the 3rd reel stops
        if (reelIdx === 2) {
          let multiplier = 0;
          if (outcome === 'pair_split') multiplier = 1.5;
          else if (outcome === 'pair_adjacent') multiplier = 2;
          else if (outcome === 'triple') multiplier = 4;

          const payout = Math.round(bet * multiplier * 100) / 100;
          const profitDelta = Math.round((payout - bet) * 100) / 100;
          const newBalance = currentBalance - bet + payout;

          commitBalanceChange(newBalance);

          const updatedNetProfit = Math.round((sessionNetRef.current + profitDelta) * 100) / 100;
          sessionNetRef.current = updatedNetProfit;
          statementFlushedRef.current = false;
          setNetProfit(updatedNetProfit);

          if (outcome === 'loss') {
            lastOutcomeRef.current = 'loss';
            setResultIsMarquee(false);
            setResultTone('loss');
            setResultText(`NÃO FOI DESSA VEZ (-${formatSilvias(bet)})`);
            setDealerMood('laugh');
            setDealerSpeech('Sabe, o que dizem: Pra alguém rir, alguém tem que chorar!');
          } else {
            lastOutcomeRef.current = 'win';
            setResultIsMarquee(true);
            setResultTone('win');
            const prizeText = formatSilvias(payout);

            if (outcome === 'pair_split') {
              setResultText(`Parabéns! Ganhou ${prizeText}! Continue assim!`);
              setDealerMood('shrug');
              setDealerSpeech('Bem, a sorte é imprevisivel...');
            } else if (outcome === 'pair_adjacent') {
              setResultText(`Boa! Ganhou ${prizeText}! Tá com sorte ehn!`);
              setDealerMood('shrug');
              setDealerSpeech('Bem, a sorte é imprevisivel...');
            } else {
              setResultText(`Caracaaa!! Ai sim, ${prizeText} pra mostrar o porque veio!`);
              setDealerMood('angry');
              setDealerSpeech('Não é possível... você tem que estar trapaceando!');
            }
          }

          // After spin ends, button returns to bet input
          setIsSpinning(false);
          setBetConfirmed(false);

          // After 8s, return dealer to idle smiling image with follow-up quote
          idleResetTimerRef.current = window.setTimeout(() => {
            resetDealerToWaitingLine();
          }, 8000);
        }
      }, delay);
      spinTimeoutsRef.current.push(t);
    });
  };

  return (
    <main
      className={`slot-screen ${theme === 'noir' ? 'slot-screen--noir' : ''}`}
      aria-label="Caça-Níqueis"
    >
      {/* Top Header */}
      <header className="slot-header">
        <h1 className="slot-title">CAÇA-NÍQUEIS</h1>
        <div className="slot-menu-wrap">
          <button
            type="button"
            className="slot-dots-btn"
            onClick={() => setIsMenuOpen((prev) => !prev)}
            aria-label="Opções do Caça-Níqueis"
          >
            <span className="slot-dot" />
            <span className="slot-dot" />
            <span className="slot-dot" />
          </button>

          {isMenuOpen && (
            <div className="slot-dropdown" role="menu">
              <button
                type="button"
                className="slot-dropdown-item"
                onClick={() => {
                  setIsMenuOpen(false);
                  toggleTheme();
                }}
              >
                {theme === 'noir' ? 'Tema: Neon Arcade' : 'Tema: Art Noir (Anos 30)'}
              </button>
              <button
                type="button"
                className="slot-dropdown-item"
                onClick={() => {
                  setIsMenuOpen(false);
                  setShowRulesModal(true);
                }}
              >
                Regras e Prêmios
              </button>
              <button
                type="button"
                className="slot-dropdown-item"
                onClick={() => {
                  setIsMenuOpen(false);
                  flushSessionStatement();
                  onBack();
                }}
              >
                Voltar para Jogo Solo
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Slot Machine Display */}
      <section className="slot-machine-outer" aria-label="Mostrador do Caça-Níqueis">
        <span className="slot-noir-rivet slot-noir-rivet--tl" aria-hidden="true" />
        <span className="slot-noir-rivet slot-noir-rivet--tr" aria-hidden="true" />
        <span className="slot-noir-rivet slot-noir-rivet--bl" aria-hidden="true" />
        <span className="slot-noir-rivet slot-noir-rivet--br" aria-hidden="true" />
        <div className="slot-machine-inner">
          <div className="slot-payline" aria-hidden="true" />
          {reels.map((sym, idx) => (
            <div
              key={idx}
              className={`slot-reel ${spinningReels[idx] ? 'slot-reel--spinning' : ''}`}
            >
              <div className="slot-reel-cell slot-reel-cell--edge">
                <SlotSymbolGraphic id={getSymbolNeighbor(sym, -1)} />
              </div>
              <div className="slot-reel-cell slot-reel-cell--center">
                <SlotSymbolGraphic id={sym} />
              </div>
              <div className="slot-reel-cell slot-reel-cell--edge">
                <SlotSymbolGraphic id={getSymbolNeighbor(sym, 1)} />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Results LED Bar */}
      <section className="slot-results-section" aria-live="polite">
        <span className="slot-section-label slot-section-label--amber">RESULTADOS</span>
        <div
          className={`slot-results-bar ${
            resultTone === 'win'
              ? 'slot-results-bar--win'
              : resultTone === 'loss'
                ? 'slot-results-bar--loss'
                : ''
          }`}
        >
          {resultIsMarquee ? (
            <div className="slot-marquee-track">
              <span className="slot-marquee-text">{resultText}</span>
              <span className="slot-marquee-text" aria-hidden="true">
                {resultText}
              </span>
            </div>
          ) : (
            <span className="slot-results-static">{resultText}</span>
          )}
        </div>
      </section>

      {/* Bet Input Box -> transforms into clickable "GIRAR" button when confirmed */}
      <section className="slot-bet-section">
        {betConfirmed || isSpinning ? (
          <button
            type="button"
            className={`slot-spin-btn ${isSpinning ? 'slot-spin-btn--active' : ''}`}
            disabled={isSpinning}
            onClick={handleSpin}
          >
            {isSpinning ? 'GIRANDO...' : 'GIRAR'}
          </button>
        ) : (
          <div className="slot-bet-box">
            <span className="slot-bet-rivet slot-bet-rivet--tl" aria-hidden="true" />
            <span className="slot-bet-rivet slot-bet-rivet--tr" aria-hidden="true" />
            <span className="slot-bet-rivet slot-bet-rivet--bl" aria-hidden="true" />
            <span className="slot-bet-rivet slot-bet-rivet--br" aria-hidden="true" />

            <div className="slot-bet-header">
              <span className="slot-bet-deco-lines" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span className="slot-bet-label">VALOR</span>
              <span className="slot-bet-deco-lines" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            </div>

            <div className="slot-bet-controls">
              <button
                type="button"
                className="slot-step-btn"
                disabled={isSpinning || parsedBet <= 1}
                onClick={handleDecreaseBet}
                aria-label="Diminuir aposta"
              >
                <svg
                  className="slot-step-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                >
                  <line
                    x1="5.5"
                    y1="12"
                    x2="18.5"
                    y2="12"
                    stroke="currentColor"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                className="slot-bet-input"
                value={betInput}
                onFocus={handleInteractionForNewBet}
                onClick={handleInteractionForNewBet}
                onChange={(e) => handleBetInputChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleConfirmBet();
                }}
                aria-label="Valor da aposta em Silvias"
              />
              <button
                type="button"
                className="slot-step-btn"
                disabled={isSpinning}
                onClick={handleIncreaseBet}
                aria-label="Aumentar aposta"
              >
                <svg
                  className="slot-step-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                >
                  <line
                    x1="12"
                    y1="5.5"
                    x2="12"
                    y2="18.5"
                    stroke="currentColor"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                  />
                  <line
                    x1="5.5"
                    y1="12"
                    x2="18.5"
                    y2="12"
                    stroke="currentColor"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
              <button
                type="button"
                className="slot-confirm-btn"
                onClick={handleConfirmBet}
                aria-label="Confirmar valor da aposta"
              >
                ✓
              </button>
            </div>
          </div>
        )}
        {errorHint && <p className="slot-error-hint">{errorHint}</p>}
      </section>

      {/* Wallet + Game Net Profit Row */}
      <section className="slot-stats-row">
        <div className="slot-stat-block">
          <span className="slot-stat-label">
            VALOR TOTAL
            <br />
            NA CARTEIRA
          </span>
          <div className="slot-stat-value-row">
            <span className="slot-mini-coin" aria-hidden="true" />
            <span className="slot-stat-value slot-stat-value--gold">
              {formatSilvias(balance)}
            </span>
          </div>
        </div>

        <div className="slot-stat-block slot-stat-block--right">
          <span className="slot-stat-label">
            GANHOS
            <br />
            NO JOGO
          </span>
          <span
            className={`slot-stat-value ${
              netProfit > 0
                ? 'slot-stat-value--pos'
                : netProfit < 0
                  ? 'slot-stat-value--neg'
                  : 'slot-stat-value--neutral'
            }`}
          >
            ({formatSignedSilvias(netProfit)})
          </span>
        </div>
      </section>

      {/* Bottom Casino Dealer + Neon Cyan Speech Bubble */}
      <section className="slot-dealer-section" aria-label="Anfitrião do Cassino">
        <img
          src={DEALER_IMAGES[dealerMood]}
          alt="Anfitrião do cassino"
          className="slot-dealer-img"
          draggable={false}
        />
        <div className="slot-speech-bubble">
          <p className="slot-speech-text">{dealerSpeech}</p>
        </div>
      </section>

      {/* Rules Modal */}
      {showRulesModal && (
        <div
          className="slot-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Regras do Caça-Níqueis"
          onClick={() => setShowRulesModal(false)}
        >
          <div className="slot-modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 className="slot-modal-title">REGRAS &amp; PRÊMIOS</h2>
            <ul className="slot-rules-list">
              <li>
                <strong>2 símbolos iguais separados:</strong> paga <strong>1,5×</strong> o valor apostado (25%).
              </li>
              <li>
                <strong>2 símbolos iguais lado a lado:</strong> paga <strong>2×</strong> o valor apostado (15%).
              </li>
              <li>
                <strong>3 símbolos iguais:</strong> paga <strong>4×</strong> o valor apostado (5%).
              </li>
              <li>
                <strong>3 símbolos diferentes:</strong> perda do valor apostado (55%).
              </li>
            </ul>
            <p className="slot-rules-note">
              Apostas apenas em números inteiros, limitadas ao saldo disponível na sua conta do Banco Nacional.
            </p>
            <button
              type="button"
              className="slot-modal-close-btn"
              onClick={() => setShowRulesModal(false)}
            >
              FECHAR
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
