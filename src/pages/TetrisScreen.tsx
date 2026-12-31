import { useEffect, useRef } from 'react';
import { loadManagedUsers, updateManagedUser } from '../utils/adminStore';
import { loadSession } from '../utils/sessionStorage';
import { applyGameBankDeltaInFirestore } from '../services/traditioFirestore';

export interface TetrisPayoutDetail {
  silvias: number;
  mode: 'infinite' | 'mode100';
  difficulty: 'easy' | 'medium' | 'hard';
  won: boolean;
  score: number;
  pieces: number;
}

interface TetrisScreenProps {
  onBack: () => void;
  onBalanceUpdated?: () => void;
}

const TETRIS_ENTITY_NAME = 'Tetris — Arcade Traditio';

function creditTetrisSilviasToBank(detail: TetrisPayoutDetail): void {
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

  const modeLabel = detail.mode === 'mode100' ? 'Modo 100' : 'Infinito';
  const entry = {
    id: `tetris-payout-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: 'received' as const,
    amount: safeAmount,
    counterparty: `${TETRIS_ENTITY_NAME} (${modeLabel} • ${detail.pieces} peças)`,
    createdAt: new Date().toLocaleString('pt-BR'),
  };

  updateManagedUser(userId, {
    bankBalance: Math.round((currentBalance + safeAmount) * 100) / 100,
    bankTransactions: [entry, ...existingTx].slice(0, 100),
  });
  void applyGameBankDeltaInFirestore({ citizenId: userId, delta: safeAmount, entry });
}

export function TetrisScreen({ onBack, onBalanceUpdated }: TetrisScreenProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const onBackRef = useRef(onBack);
  const onBalanceUpdatedRef = useRef(onBalanceUpdated);

  useEffect(() => {
    onBackRef.current = onBack;
  }, [onBack]);

  useEffect(() => {
    onBalanceUpdatedRef.current = onBalanceUpdated;
  }, [onBalanceUpdated]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (iframeRef.current && event.source !== iframeRef.current.contentWindow) {
        return;
      }

      const data = event.data as { type?: string; detail?: unknown } | null;
      if (!data || typeof data.type !== 'string') return;

      if (data.type === 'tetris:exit') {
        onBackRef.current();
        return;
      }

      if (data.type === 'tetris:payout') {
        const detail = data.detail as TetrisPayoutDetail | undefined;
        if (!detail || typeof detail.silvias !== 'number' || detail.silvias <= 0) return;
        creditTetrisSilviasToBank(detail);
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
      aria-label="Tetris — Neon 70s Arcade"
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        backgroundColor: '#070412',
      }}
    >
      <iframe
        ref={iframeRef}
        src="/jogos/tetris.html?v=8"
        title="TETRIS — Neon 70s Arcade"
        style={{
          width: '100%',
          height: '100%',
          border: 'none',
          display: 'block',
          backgroundColor: '#070412',
        }}
      />
    </main>
  );
}
