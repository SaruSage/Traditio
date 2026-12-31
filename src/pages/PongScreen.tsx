import { useEffect, useRef } from 'react';
import { loadManagedUsers, updateManagedUser } from '../utils/adminStore';
import { loadSession } from '../utils/sessionStorage';
import { applyGameBankDeltaInFirestore } from '../services/traditioFirestore';

export interface PongScoreDetail {
  side: 'player' | 'cpu';
  defenses: number;
  gained: number;
  totalScore: number;
}

export interface PongPayoutDetail {
  silvias: number;
  mode: 'best3' | 'infinite';
  difficulty: 'easy' | 'hard';
  won: boolean;
  playerGoals: number;
  cpuGoals: number;
  totalPoints: number;
}

interface PongScreenProps {
  onBack: () => void;
  onScore?: (detail: PongScoreDetail) => void;
  onBalanceUpdated?: () => void;
}

const PONG_HIGHSCORE_KEY = 'traditio_pong_highscore_v1';
const PONG_ENTITY_NAME = 'Pong — Arcade Traditio';

function creditPongSilviasToBank(detail: PongPayoutDetail): void {
  const safeAmount = Math.round(detail.silvias * 100) / 100;
  if (safeAmount <= 0) return;

  const session = loadSession();
  if (!session) return;
  const userId = session.userId || `user-${session.createdAt}`;
  const users = loadManagedUsers();
  const target = users.find((u) => u.id === userId);
  const currentBalance =
    typeof target?.bankBalance === 'number'
      ? target.bankBalance
      : typeof session.bankBalance === 'number'
        ? session.bankBalance
        : 0;
  const existingTx = Array.isArray(target?.bankTransactions) ? target.bankTransactions : [];

  const modeLabel = detail.mode === 'best3' ? 'MD3' : 'Infinito';
  const entry = {
    id: `pong-payout-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: 'received' as const,
    amount: safeAmount,
    counterparty: `${PONG_ENTITY_NAME} (${modeLabel} ${detail.playerGoals}×${detail.cpuGoals})`,
    createdAt: new Date().toLocaleString('pt-BR'),
  };

  updateManagedUser(userId, {
    bankBalance: Math.round((currentBalance + safeAmount) * 100) / 100,
    bankTransactions: [entry, ...existingTx].slice(0, 100),
  });
  void applyGameBankDeltaInFirestore({ citizenId: userId, delta: safeAmount, entry });
}

export function PongScreen({ onBack, onScore, onBalanceUpdated }: PongScreenProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const onBackRef = useRef(onBack);
  const onScoreRef = useRef(onScore);
  const onBalanceUpdatedRef = useRef(onBalanceUpdated);

  useEffect(() => {
    onBackRef.current = onBack;
  }, [onBack]);

  useEffect(() => {
    onScoreRef.current = onScore;
  }, [onScore]);

  useEffect(() => {
    onBalanceUpdatedRef.current = onBalanceUpdated;
  }, [onBalanceUpdated]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      // Only accept messages from our own Pong iframe
      if (iframeRef.current && event.source !== iframeRef.current.contentWindow) {
        return;
      }

      const data = event.data as { type?: string; detail?: unknown } | null;
      if (!data || typeof data.type !== 'string') return;

      if (data.type === 'pong:exit') {
        onBackRef.current();
        return;
      }

      if (data.type === 'pong:score') {
        const detail = data.detail as PongScoreDetail | undefined;
        if (!detail) return;
        if (detail.side === 'player') {
          try {
            const prev = Number.parseInt(window.localStorage.getItem(PONG_HIGHSCORE_KEY) ?? '0', 10);
            if (Number.isNaN(prev) || detail.totalScore > prev) {
              window.localStorage.setItem(PONG_HIGHSCORE_KEY, String(detail.totalScore));
            }
          } catch {
            // Ignore storage errors
          }
          const session = loadSession();
          if (session) {
            const userId = session.userId || `user-${session.createdAt}`;
            const target = loadManagedUsers().find((u) => u.id === userId);
            const prevCloud = typeof target?.pongHighScore === 'number' ? target.pongHighScore : 0;
            if (detail.totalScore > prevCloud) {
              updateManagedUser(userId, { pongHighScore: detail.totalScore });
            }
          }
        }
        onScoreRef.current?.(detail);
        return;
      }

      if (data.type === 'pong:payout') {
        const detail = data.detail as PongPayoutDetail | undefined;
        if (!detail || typeof detail.silvias !== 'number' || detail.silvias <= 0) return;
        creditPongSilviasToBank(detail);
        onBalanceUpdatedRef.current?.();
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
    };
  }, []);

  return (
    <main
      aria-label="Pong — Traditio Arcade"
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        backgroundColor: '#080d18',
      }}
    >
      <iframe
        ref={iframeRef}
        src="/jogos/pong.html?v=8"
        title="PONG — Traditio Arcade"
        style={{
          width: '100%',
          height: '100%',
          border: 'none',
          display: 'block',
          backgroundColor: '#080d18',
        }}
      />
    </main>
  );
}
