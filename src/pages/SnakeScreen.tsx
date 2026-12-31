import { useEffect, useRef } from 'react';
import { loadManagedUsers, updateManagedUser } from '../utils/adminStore';
import { loadSession } from '../utils/sessionStorage';
import {
  applyGameBankDeltaInFirestore,
  TRADITIO_CLOUD_SYNC_EVENT,
} from '../services/traditioFirestore';

export interface SnakePayoutDetail {
  silvias: number;
  score: number;
  apples: number;
  length: number;
}

export interface SnakeRecordDetail {
  bestScore: number;
  bestApples: number;
}

interface SnakeScreenProps {
  onBack: () => void;
  onBalanceUpdated?: () => void;
}

const SNAKE_ENTITY_NAME = 'Cobrinha — Arcade Traditio';

function getCurrentCitizenSnakeRecords(): SnakeRecordDetail {
  const session = loadSession();
  if (!session) return { bestScore: 0, bestApples: 0 };
  const userId = session.userId || `user-${session.createdAt}`;
  const target = loadManagedUsers().find((u) => u.id === userId);
  return {
    bestScore: typeof target?.snakeBestScore === 'number' ? target.snakeBestScore : 0,
    bestApples: typeof target?.snakeBestApples === 'number' ? target.snakeBestApples : 0,
  };
}

function saveSnakeRecordsToCitizen(detail: SnakeRecordDetail): void {
  const session = loadSession();
  if (!session) return;
  const userId = session.userId || `user-${session.createdAt}`;
  const target = loadManagedUsers().find((u) => u.id === userId);
  const prevScore = typeof target?.snakeBestScore === 'number' ? target.snakeBestScore : 0;
  const prevApples = typeof target?.snakeBestApples === 'number' ? target.snakeBestApples : 0;
  const nextScore = Math.max(prevScore, Math.floor(detail.bestScore || 0));
  const nextApples = Math.max(prevApples, Math.floor(detail.bestApples || 0));
  if (nextScore === prevScore && nextApples === prevApples) return;
  updateManagedUser(userId, {
    snakeBestScore: nextScore,
    snakeBestApples: nextApples,
  });
}

function creditSnakeSilviasToBank(detail: SnakePayoutDetail): void {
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
    id: `snake-payout-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: 'received' as const,
    amount: safeAmount,
    counterparty: `${SNAKE_ENTITY_NAME} (${detail.apples} maçãs)`,
    createdAt: new Date().toLocaleString('pt-BR'),
  };

  updateManagedUser(userId, {
    bankBalance: Math.round((currentBalance + safeAmount) * 100) / 100,
    bankTransactions: [entry, ...existingTx].slice(0, 100),
  });
  void applyGameBankDeltaInFirestore({ citizenId: userId, delta: safeAmount, entry });
}

export function SnakeScreen({ onBack, onBalanceUpdated }: SnakeScreenProps) {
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
    const pushRecordsToIframe = () => {
      const targetWin = iframeRef.current?.contentWindow;
      if (!targetWin) return;
      const records = getCurrentCitizenSnakeRecords();
      targetWin.postMessage({ type: 'snake:records_sync', detail: records }, '*');
    };

    const handleMessage = (event: MessageEvent) => {
      if (iframeRef.current && event.source !== iframeRef.current.contentWindow) {
        return;
      }

      const data = event.data as { type?: string; detail?: unknown } | null;
      if (!data || typeof data.type !== 'string') return;

      if (data.type === 'snake:ready') {
        pushRecordsToIframe();
        return;
      }

      if (data.type === 'snake:record') {
        const detail = data.detail as SnakeRecordDetail | undefined;
        if (!detail) return;
        saveSnakeRecordsToCitizen(detail);
        return;
      }

      if (data.type === 'snake:exit') {
        onBackRef.current();
        return;
      }

      if (data.type === 'snake:payout') {
        const detail = data.detail as SnakePayoutDetail | undefined;
        if (!detail || typeof detail.silvias !== 'number' || detail.silvias <= 0) return;
        saveSnakeRecordsToCitizen({ bestScore: detail.score, bestApples: detail.apples });
        creditSnakeSilviasToBank(detail);
        onBalanceUpdatedRef.current?.();
      }
    };

    window.addEventListener('message', handleMessage);
    window.addEventListener(TRADITIO_CLOUD_SYNC_EVENT, pushRecordsToIframe);
    return () => {
      window.removeEventListener('message', handleMessage);
      window.removeEventListener(TRADITIO_CLOUD_SYNC_EVENT, pushRecordsToIframe);
    };
  }, []);

  return (
    <main
      aria-label="Cobrinha — Xilogravura"
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        backgroundColor: '#ebe4d5',
      }}
    >
      <iframe
        ref={iframeRef}
        src="/jogos/cobrinha.html?v=15"
        title="COBRINHA — Xilogravura"
        style={{
          width: '100%',
          height: '100%',
          border: 'none',
          display: 'block',
          backgroundColor: '#ebe4d5',
        }}
      />
    </main>
  );
}
