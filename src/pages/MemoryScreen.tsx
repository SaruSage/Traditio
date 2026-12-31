import { useEffect, useRef } from 'react';
import { loadManagedUsers, updateManagedUser } from '../utils/adminStore';
import { loadSession } from '../utils/sessionStorage';
import { applyGameBankDeltaInFirestore } from '../services/traditioFirestore';

export interface MemoryPayoutDetail {
  silvias: number;
  pairs: number;
  moves: number;
  score: number;
}

interface MemoryScreenProps {
  onBack: () => void;
  onBalanceUpdated?: () => void;
}

const MEMORY_ENTITY_NAME = 'Jogo da Memória — Arcade Traditio';

function creditMemorySilviasToBank(detail: MemoryPayoutDetail): void {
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

  const entry = {
    id: `memory-payout-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: 'received' as const,
    amount: safeAmount,
    counterparty: `${MEMORY_ENTITY_NAME} (${detail.pairs} pares • ${detail.moves} jogadas)`,
    createdAt: new Date().toLocaleString('pt-BR'),
  };

  updateManagedUser(userId, {
    bankBalance: Math.round((currentBalance + safeAmount) * 100) / 100,
    bankTransactions: [entry, ...existingTx].slice(0, 100),
  });
  void applyGameBankDeltaInFirestore({ citizenId: userId, delta: safeAmount, entry });
}

export function MemoryScreen({ onBack, onBalanceUpdated }: MemoryScreenProps) {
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

      if (data.type === 'memory:exit') {
        onBackRef.current();
        return;
      }

      if (data.type === 'memory:payout') {
        const detail = data.detail as MemoryPayoutDetail | undefined;
        if (!detail || typeof detail.silvias !== 'number' || detail.silvias <= 0) return;
        creditMemorySilviasToBank(detail);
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
      aria-label="Jogo da Memória — Traditio Arcade"
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        backgroundColor: '#070b18',
      }}
    >
      <iframe
        ref={iframeRef}
        src="/jogos/memoria.html?v=13"
        title="MEMÓRIA — Traditio Arcade"
        style={{
          width: '100%',
          height: '100%',
          border: 'none',
          display: 'block',
          backgroundColor: '#070b18',
        }}
      />
    </main>
  );
}
