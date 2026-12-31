import { useEffect, useRef } from 'react';
import { loadManagedUsers, updateManagedUser } from '../utils/adminStore';
import { loadSession } from '../utils/sessionStorage';
import { applyGameBankDeltaInFirestore } from '../services/traditioFirestore';

export interface CompleteWordPayoutDetail {
  silvias: number;
  wordLength: number;
  misses: number;
  score: number;
}

interface CompleteWordScreenProps {
  onBack: () => void;
  onBalanceUpdated?: () => void;
}

const COMPLETE_WORD_ENTITY_NAME = 'Complete a Palavra — Arcade Traditio';

function creditCompleteWordSilviasToBank(detail: CompleteWordPayoutDetail): void {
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
    id: `completeword-payout-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: 'received' as const,
    amount: safeAmount,
    counterparty: `${COMPLETE_WORD_ENTITY_NAME} (${detail.wordLength} letras)`,
    createdAt: new Date().toLocaleString('pt-BR'),
  };

  updateManagedUser(userId, {
    bankBalance: Math.round((currentBalance + safeAmount) * 100) / 100,
    bankTransactions: [entry, ...existingTx].slice(0, 100),
  });
  void applyGameBankDeltaInFirestore({ citizenId: userId, delta: safeAmount, entry });
}

export function CompleteWordScreen({ onBack, onBalanceUpdated }: CompleteWordScreenProps) {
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

      if (data.type === 'completeword:exit') {
        onBackRef.current();
        return;
      }

      if (data.type === 'completeword:payout') {
        const detail = data.detail as CompleteWordPayoutDetail | undefined;
        if (!detail || typeof detail.silvias !== 'number' || detail.silvias <= 0) return;
        creditCompleteWordSilviasToBank(detail);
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
      aria-label="Complete a Palavra — Traditio"
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        backgroundColor: '#0d0a1a',
      }}
    >
      <iframe
        ref={iframeRef}
        src="/jogos/complete-a-palavra.html?v=3"
        title="COMPLETE A PALAVRA — Traditio"
        style={{
          width: '100%',
          height: '100%',
          border: 'none',
          display: 'block',
          backgroundColor: '#0d0a1a',
        }}
      />
    </main>
  );
}
