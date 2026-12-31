import { useEffect, useRef } from 'react';
import { loadManagedUsers, updateManagedUser } from '../utils/adminStore';
import { loadSession } from '../utils/sessionStorage';
import {
  applyGameBankDeltaInFirestore,
  mutateAppStateDoc,
  QUIZ_REPORTED_QUESTIONS_KEY,
  TRADITIO_CLOUD_SYNC_EVENT,
} from '../services/traditioFirestore';

export interface QuizPayoutDetail {
  silvias: number;
  mode: 'biblical' | 'general';
  correct: number;
  total: number;
  score: number;
}

export interface QuizReportDetail {
  id: string;
  mode: 'biblical' | 'general';
  reason: 'question' | 'answer';
  questionText: string;
}

interface StoredQuizReports {
  ids: string[];
  reports: Array<{
    id: string;
    mode: 'biblical' | 'general';
    reason: 'question' | 'answer';
    questionText: string;
    reportedBy: string;
    reportedAt: string;
  }>;
}

function loadStoredQuizReports(): StoredQuizReports {
  try {
    const raw = window.localStorage.getItem(QUIZ_REPORTED_QUESTIONS_KEY);
    if (!raw) return { ids: [], reports: [] };
    const parsed = JSON.parse(raw) as Partial<StoredQuizReports>;
    return {
      ids: Array.isArray(parsed.ids) ? parsed.ids.filter((x): x is string => typeof x === 'string') : [],
      reports: Array.isArray(parsed.reports) ? parsed.reports : [],
    };
  } catch {
    return { ids: [], reports: [] };
  }
}

function registerQuizReportGlobally(detail: QuizReportDetail): string[] {
  const current = loadStoredQuizReports();
  const id = String(detail.id || '').trim();
  if (!id) return current.ids;

  const session = loadSession();
  const reportedBy = session?.fullName || session?.userId || 'Cidadão';

  const ids = Array.from(new Set([...current.ids, id]));
  const existingIdx = current.reports.findIndex((r) => r.id === id);
  const entry = {
    id,
    mode: detail.mode,
    reason: detail.reason,
    questionText: detail.questionText,
    reportedBy,
    reportedAt: new Date().toISOString(),
  };

  const reports =
    existingIdx >= 0
      ? current.reports.map((r, i) => (i === existingIdx ? entry : r))
      : [entry, ...current.reports];

  const payload: StoredQuizReports = { ids, reports };
  try {
    window.localStorage.setItem(QUIZ_REPORTED_QUESTIONS_KEY, JSON.stringify(payload));
  } catch {}

  void mutateAppStateDoc('quiz_reported_questions', (cloud) => {
    const cloudIds = Array.isArray(cloud.ids)
      ? (cloud.ids as string[]).filter((x): x is string => typeof x === 'string')
      : [];
    const cloudReports = Array.isArray(cloud.reports)
      ? (cloud.reports as StoredQuizReports['reports'])
      : [];
    return {
      ids: Array.from(new Set([...cloudIds, id])),
      reports: [entry, ...cloudReports.filter((r) => r && r.id !== id)],
    };
  });
  return ids;
}

interface QuizScreenProps {
  onBack: () => void;
  onBalanceUpdated?: () => void;
}

const QUIZ_ENTITY_NAME = 'Quiz — Arcade Traditio';

function creditQuizSilviasToBank(detail: QuizPayoutDetail): void {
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

  const modeLabel = detail.mode === 'biblical' ? 'Bíblicas' : 'Geral';
  const entry = {
    id: `quiz-payout-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: 'received' as const,
    amount: safeAmount,
    counterparty: `${QUIZ_ENTITY_NAME} (${modeLabel} • ${detail.correct}/${detail.total})`,
    createdAt: new Date().toLocaleString('pt-BR'),
  };

  updateManagedUser(userId, {
    bankBalance: Math.round((currentBalance + safeAmount) * 100) / 100,
    bankTransactions: [entry, ...existingTx].slice(0, 100),
  });
  void applyGameBankDeltaInFirestore({ citizenId: userId, delta: safeAmount, entry });
}

export function QuizScreen({ onBack, onBalanceUpdated }: QuizScreenProps) {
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
    const syncReportedToIframe = () => {
      const targetWin = iframeRef.current?.contentWindow;
      if (!targetWin) return;
      const { ids } = loadStoredQuizReports();
      targetWin.postMessage({ type: 'quiz:reported_sync', detail: { ids } }, '*');
    };

    const handleMessage = (event: MessageEvent) => {
      if (iframeRef.current && event.source !== iframeRef.current.contentWindow) {
        return;
      }

      const data = event.data as { type?: string; detail?: unknown } | null;
      if (!data || typeof data.type !== 'string') return;

      if (data.type === 'quiz:ready') {
        syncReportedToIframe();
        return;
      }

      if (data.type === 'quiz:exit') {
        onBackRef.current();
        return;
      }

      if (data.type === 'quiz:report') {
        const detail = data.detail as QuizReportDetail | undefined;
        if (!detail || typeof detail.id !== 'string' || !detail.id.trim()) return;
        const updatedIds = registerQuizReportGlobally(detail);
        iframeRef.current?.contentWindow?.postMessage(
          { type: 'quiz:reported_sync', detail: { ids: updatedIds } },
          '*',
        );
        return;
      }

      if (data.type === 'quiz:payout') {
        const detail = data.detail as QuizPayoutDetail | undefined;
        if (!detail || typeof detail.silvias !== 'number' || detail.silvias <= 0) return;
        creditQuizSilviasToBank(detail);
        onBalanceUpdatedRef.current?.();
      }
    };

    window.addEventListener('message', handleMessage);
    window.addEventListener(TRADITIO_CLOUD_SYNC_EVENT, syncReportedToIframe);
    return () => {
      window.removeEventListener('message', handleMessage);
      window.removeEventListener(TRADITIO_CLOUD_SYNC_EVENT, syncReportedToIframe);
    };
  }, []);

  return (
    <main
      aria-label="Quiz — Traditio"
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        backgroundColor: '#111318',
      }}
    >
      <iframe
        ref={iframeRef}
        src="/jogos/quiz.html?v=13"
        title="QUIZ — Traditio"
        style={{
          width: '100%',
          height: '100%',
          border: 'none',
          display: 'block',
          backgroundColor: '#111318',
        }}
      />
    </main>
  );
}
