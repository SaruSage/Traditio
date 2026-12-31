import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import { loadManagedUsers, logActivity, updateManagedUser } from '../utils/adminStore';
import { loadSession } from '../utils/sessionStorage';
import {
  applyBankTransferInFirestore,
  TRADITIO_CLOUD_SYNC_EVENT,
} from '../services/traditioFirestore';

export interface BankUserProfile {
  fullName?: string;
  photoUrl?: string;
  accountStatus?: string;
  phoneNumber?: string;
  nr?: string;
}

interface BankScreenProps {
  onClose: () => void;
  userProfile?: BankUserProfile;
  initialBalance?: number;
  initialTransactions?: BankTransaction[];
  isFrozen?: boolean;
  adminMode?: boolean;
  onToggleFreeze?: (frozen: boolean) => void;
  onAdjustBalance?: (
    newBalance: number,
    entry?: BankTransaction,
  ) => void | Promise<{ ok: boolean; error?: string } | void>;
}

type BankTab = 'mandar' | 'receber' | 'extrato' | null;

export interface BankTransaction {
  id: string;
  type: 'sent' | 'received';
  amount: number;
  counterparty: string;
  createdAt: string;
}

function formatCurrency(value: number): string {
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function parseAmountInput(raw: string): number {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return 0;
  return parseInt(digits, 10) / 100;
}

function formatAmountInput(raw: string): string {
  const amount = parseAmountInput(raw);
  if (!raw.replace(/\D/g, '')) return '';
  return formatCurrency(amount);
}

function normalizeDigits(value?: string): string {
  return (value ?? '').replace(/\D/g, '');
}

function parseTraditioQrPayload(raw: string): {
  recipientKey: string;
  recipientName?: string;
  amount?: number;
} | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('TRADITIO:PIX|')) {
    const parts = trimmed.split('|').slice(1);
    const kv: Record<string, string> = {};
    for (const part of parts) {
      const eq = part.indexOf('=');
      if (eq > 0) {
        const key = part.slice(0, eq).trim().toLowerCase();
        const val = part.slice(eq + 1).trim();
        kv[key] = val;
      }
    }
    const decodedDest = kv.dest ? decodeURIComponent(kv.dest) : '';
    const recipientKey = kv.nr || kv.tel || decodedDest;
    if (!recipientKey) return null;
    const parsedVal = kv.valor ? Number.parseFloat(kv.valor.replace(',', '.')) : 0;
    return {
      recipientKey,
      recipientName: decodedDest || undefined,
      amount: !Number.isNaN(parsedVal) && parsedVal > 0 ? parsedVal : undefined,
    };
  }

  // Fallback: direct NR, phone or name encoded in QR
  return { recipientKey: trimmed };
}

function ArrowUpRightIcon({ size = 26, color = '#0E3B1F' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <line
        x1="7"
        y1="21"
        x2="20"
        y2="8"
        stroke={color}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <polyline
        points="10,8 20,8 20,18"
        stroke={color}
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ArrowDownLeftIcon({ size = 26, color = '#0E3B1F' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <line
        x1="21"
        y1="7"
        x2="8"
        y2="20"
        stroke={color}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <polyline
        points="8,10 8,20 18,20"
        stroke={color}
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function StatementIcon({ size = 26, color = '#0E3B1F' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <rect x="4" y="4" width="20" height="20" rx="5" stroke={color} strokeWidth="2.4" />
      <line x1="9" y1="10" x2="19" y2="10" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <line x1="9" y1="14" x2="19" y2="14" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <line x1="9" y1="18" x2="15" y2="18" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function EyeIcon({ hidden }: { hidden: boolean }) {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M2.5 12C4.6 7.8 8 5.5 12 5.5C16 5.5 19.4 7.8 21.5 12C19.4 16.2 16 18.5 12 18.5C8 18.5 4.6 16.2 2.5 12Z"
        stroke="#5F7267"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="3" stroke="#5F7267" strokeWidth="1.9" />
      {hidden && (
        <line
          x1="4"
          y1="20"
          x2="20"
          y2="4"
          stroke="#5F7267"
          strokeWidth="2"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}

function BankCrestSvg() {
  return (
    <svg width="46" height="46" viewBox="0 0 56 56" fill="none" aria-hidden="true">
      <circle cx="28" cy="28" r="24" fill="#0B3019" stroke="#C9A65D" strokeWidth="1.6" />
      <path
        d="M17 38C12.5 32 12.5 22 18 15M39 38C43.5 32 43.5 22 38 15"
        stroke="#E6EEDB"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="28" cy="18" r="4.5" stroke="#E6EEDB" strokeWidth="1.8" />
      <path
        d="M21 26.5C21 23.5 24 22 28 22C32 22 35 23.5 35 26.5V34C35 37.5 31.8 40 28 41.5C24.2 40 21 37.5 21 34V26.5Z"
        stroke="#E6EEDB"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="28" cy="31" r="3" fill="#C9A65D" />
    </svg>
  );
}

function PanelCloseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <line
        x1="5"
        y1="5"
        x2="19"
        y2="19"
        stroke="#FFFFFF"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <line
        x1="19"
        y1="5"
        x2="5"
        y2="19"
        stroke="#FFFFFF"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="20" height="16" viewBox="0 0 24 19" fill="none" aria-hidden="true">
      <polyline
        points="2,10 8.5,16.5 22,2.5"
        stroke="#157A3C"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CameraIcon() {
  return (
    <svg width="18" height="15" viewBox="0 0 22 18" fill="none" aria-hidden="true">
      <path
        d="M7.5 2L5.8 4.2H3C1.9 4.2 1 5.1 1 6.2V14.8C1 15.9 1.9 16.8 3 16.8H19C20.1 16.8 21 15.9 21 14.8V6.2C21 5.1 20.1 4.2 19 4.2H16.2L14.5 2H7.5Z"
        stroke="#FFFFFF"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="11" cy="10.4" r="3.4" stroke="#FFFFFF" strokeWidth="1.8" />
    </svg>
  );
}

function FingerprintIcon() {
  return (
    <svg width="40" height="42" viewBox="0 0 44 48" fill="none" aria-hidden="true">
      <path
        d="M12 12C15 8.5 18.5 7 22 7C27.5 7 32.5 10.5 34.5 16"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M7.5 20C8.5 15 12 11 16.5 9.5"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M12 29C10.5 22 13 13 22 13C28 13 31.5 17 32 23C32.5 29 30.5 35 26 40"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M17.5 39C14.5 33 14.5 21 20 19C24.5 17.5 27.5 21 27 26.5C26.5 31 24 35.5 21 39.5"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M20.5 26C21 29.5 19.5 34 16.5 38"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M36 22C36.8 27 35.5 32.5 32 37.5"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M8.5 26.5C9 31.5 11 36 14 39.5"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function BankScreen({
  onClose,
  userProfile,
  initialBalance = 0,
  initialTransactions = [],
  isFrozen = false,
  adminMode = false,
  onToggleFreeze,
  onAdjustBalance,
}: BankScreenProps) {
  const [balance, setBalance] = useState<number>(initialBalance);
  const [admBalanceInput, setAdmBalanceInput] = useState<string>(initialBalance.toFixed(2));
  const [activeTab, setActiveTab] = useState<BankTab>(null);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isBalanceHidden, setIsBalanceHidden] = useState(false);
  const [transactions, setTransactions] = useState<BankTransaction[]>(initialTransactions);

  useEffect(() => {
    setBalance(initialBalance);
    setAdmBalanceInput(initialBalance.toFixed(2));
  }, [initialBalance]);

  useEffect(() => {
    setTransactions(initialTransactions);
  }, [initialTransactions]);

  // Refresh live balance and statement whenever Cloud Firestore syncs updated citizen data
  useEffect(() => {
    if (adminMode) return;
    const handleCloudSync = () => {
      const active = loadSession();
      if (!active) return;
      const id = active.userId || `user-${active.createdAt}`;
      const found = loadManagedUsers().find((u) => u.id === id);
      if (found) {
        if (typeof found.bankBalance === 'number') {
          setBalance(found.bankBalance);
        }
        if (Array.isArray(found.bankTransactions)) {
          setTransactions(found.bankTransactions);
        }
      } else if (typeof active.bankBalance === 'number') {
        setBalance(active.bankBalance);
      }
    };
    window.addEventListener(TRADITIO_CLOUD_SYNC_EVENT, handleCloudSync);
    return () => {
      window.removeEventListener(TRADITIO_CLOUD_SYNC_EVENT, handleCloudSync);
    };
  }, [adminMode]);

  // Mandar state
  const [recipient, setRecipient] = useState('');
  const [sendAmountRaw, setSendAmountRaw] = useState('');
  const [pin, setPin] = useState('');
  const [sendFeedback, setSendFeedback] = useState<string | null>(null);
  const [isSendingTransfer, setIsSendingTransfer] = useState(false);
  const isSendingRef = useRef(false);

  // QR Scanner modal state
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const [scannerStatus, setScannerStatus] = useState<string>('Aponte a câmera para o QR Code');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  // Receber state + real QR code
  const [receiveAmountRaw, setReceiveAmountRaw] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  // Extrato filter
  const [searchQuery, setSearchQuery] = useState('');

  // Generate real scannable QR code when on Receber tab (includes recipient NR/phone/name)
  useEffect(() => {
    let cancelled = false;
    const amountValue = parseAmountInput(receiveAmountRaw);
    const payloadParts = [
      'TRADITIO:PIX',
      'v=1',
      'banco=BancoNacionalTraditio',
      'moeda=S$',
      `valor=${amountValue.toFixed(2)}`,
    ];
    if (userProfile?.fullName?.trim()) {
      payloadParts.push(`dest=${encodeURIComponent(userProfile.fullName.trim())}`);
    }
    if (userProfile?.nr?.trim()) {
      payloadParts.push(`nr=${userProfile.nr.trim()}`);
    }
    if (userProfile?.phoneNumber?.trim()) {
      payloadParts.push(`tel=${userProfile.phoneNumber.trim()}`);
    }
    const payload = payloadParts.join('|');

    QRCode.toDataURL(payload, {
      width: 280,
      margin: 1,
      color: {
        dark: '#0E3B1F',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });

    return () => {
      cancelled = true;
    };
  }, [receiveAmountRaw, userProfile?.fullName, userProfile?.nr, userProfile?.phoneNumber]);

  function stopCameraScanner() {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }

  function applyDecodedQr(rawData: string) {
    const parsed = parseTraditioQrPayload(rawData);
    if (!parsed) {
      setScannerError('QR Code inválido para transferências no Banco Nacional de Traditio.');
      return;
    }
    setRecipient(parsed.recipientKey);
    if (parsed.amount && parsed.amount > 0) {
      setSendAmountRaw(formatCurrency(parsed.amount));
    }
    stopCameraScanner();
    setIsScannerOpen(false);
    setScannerError(null);
    const label = parsed.recipientName || parsed.recipientKey;
    const amountSuffix =
      parsed.amount && parsed.amount > 0 ? ` (S$ ${formatCurrency(parsed.amount)})` : '';
    setSendFeedback(`QR Code lido! Destinatário: ${label}${amountSuffix}.`);
  }

  // Start/stop camera when QR scanner modal opens/closes
  useEffect(() => {
    if (!isScannerOpen) {
      stopCameraScanner();
      return;
    }

    let cancelled = false;
    setScannerError(null);
    setScannerStatus('Iniciando câmera...');

    async function startCamera() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setScannerError(
          'Câmera não disponível neste navegador. Você pode escolher uma imagem de QR Code abaixo.',
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        setScannerStatus('Aponte a câmera para o QR Code do destinatário');

        const scanFrame = () => {
          if (cancelled) return;
          const v = videoRef.current;
          const canvas = canvasRef.current;
          if (v && canvas && v.readyState === v.HAVE_ENOUGH_DATA && v.videoWidth > 0) {
            canvas.width = v.videoWidth;
            canvas.height = v.videoHeight;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
              const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
                inversionAttempts: 'attemptBoth',
              });
              if (decoded?.data) {
                applyDecodedQr(decoded.data);
                return;
              }
            }
          }
          rafRef.current = window.requestAnimationFrame(scanFrame);
        };

        rafRef.current = window.requestAnimationFrame(scanFrame);
      } catch {
        if (!cancelled) {
          setScannerError(
            'Não foi possível acessar a câmera. Permita o uso da câmera ou envie uma imagem de QR Code abaixo.',
          );
        }
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      stopCameraScanner();
    };
  }, [isScannerOpen]);

  function handleScanQrImageFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setScannerError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          setScannerError('Não foi possível processar esta imagem.');
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (decoded?.data) {
          applyDecodedQr(decoded.data);
        } else {
          setScannerError('Nenhum QR Code encontrado nesta imagem. Tente outra foto.');
        }
      };
      img.onerror = () => {
        setScannerError('Arquivo de imagem inválido.');
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  // Auto-hide transient send feedback
  useEffect(() => {
    if (!sendFeedback) return;
    const timer = window.setTimeout(() => setSendFeedback(null), 2600);
    return () => window.clearTimeout(timer);
  }, [sendFeedback]);

  function handleSelectTab(tab: Exclude<BankTab, null>) {
    if (adminMode && (tab === 'mandar' || tab === 'receber')) {
      setSendFeedback('No modo ADM Nacional não é permitido realizar transferências.');
      return;
    }
    if (!adminMode && isFrozen && (tab === 'mandar' || tab === 'receber')) {
      setSendFeedback(
        'Conta congelada pelo governo soberano de Traditio. Envios e recebimentos bloqueados.',
      );
      return;
    }
    setActiveTab((prev) => (prev === tab ? null : tab));
    setSendFeedback(null);
  }

  async function handleAdmApplyBalance() {
    const normalized = admBalanceInput.replace(',', '.').replace(/[^0-9.]/g, '');
    const parsed = Number.parseFloat(normalized);
    if (Number.isNaN(parsed) || parsed < 0) return;
    const rounded = Math.round(parsed * 100) / 100;
    const diff = Math.round((rounded - balance) * 100) / 100;
    let entry: BankTransaction | undefined;

    if (diff !== 0) {
      entry = {
        id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: diff > 0 ? 'received' : 'sent',
        amount: Math.abs(diff),
        counterparty: 'ADM Nacional',
        createdAt: new Date().toLocaleString('pt-BR'),
      };
      setTransactions((prev) => [entry!, ...prev]);
    }

    setBalance(rounded);
    setAdmBalanceInput(rounded.toFixed(2));
    setSendFeedback('Salvando saldo na nuvem...');
    const result = await onAdjustBalance?.(rounded, entry);
    if (result && !result.ok) {
      setSendFeedback(
        `Atenção: não foi possível salvar na nuvem (${result.error || 'erro de conexão'}).`,
      );
      return;
    }
    setSendFeedback(
      entry
        ? `Saldo salvo na nuvem: S$ ${formatCurrency(rounded)} (${
            entry.type === 'received' ? 'entrada' : 'saída'
          } de S$ ${formatCurrency(entry.amount)}).`
        : `Saldo confirmado na nuvem: S$ ${formatCurrency(rounded)}.`,
    );
  }

  function handleProfileClick() {
    setActiveTab(null);
    setIsProfileOpen((prev) => !prev);
  }

  async function handleSendSubmit(event: FormEvent) {
    event.preventDefault();
    if (isSendingRef.current) return;
    if (adminMode) {
      setSendFeedback('No modo ADM Nacional não é permitido realizar transferências.');
      return;
    }
    if (isFrozen) {
      setSendFeedback(
        'Conta congelada pelo governo soberano de Traditio. Envios e recebimentos bloqueados.',
      );
      return;
    }
    const amount = parseAmountInput(sendAmountRaw);

    if (!recipient.trim()) {
      setSendFeedback('Informe o telefone, NR ou escaneie o QR Code do destinatário.');
      return;
    }
    if (amount <= 0) {
      setSendFeedback('Digite um valor válido para enviar.');
      return;
    }
    if (pin.length !== 4) {
      setSendFeedback('Digite sua senha de 4 dígitos.');
      return;
    }
    if (amount > balance) {
      setSendFeedback('Saldo insuficiente para concluir esta transferência.');
      return;
    }

    const session = loadSession();
    const allUsers = loadManagedUsers();
    const senderId = session ? session.userId || `user-${session.createdAt}` : null;
    const sender = senderId ? allUsers.find((u) => u.id === senderId) : undefined;

    if (!sender) {
      setSendFeedback('Faça login com sua conta Traditio para realizar transferências.');
      return;
    }
    if (sender.pin && pin !== sender.pin) {
      setSendFeedback('Senha de 4 dígitos incorreta.');
      return;
    }

    const queryTrim = recipient.trim().toLowerCase();
    const queryDigits = normalizeDigits(recipient);

    const targetUser = allUsers.find((u) => {
      if (queryDigits && normalizeDigits(u.registrationNumber) === queryDigits) return true;
      if (queryDigits && normalizeDigits(u.phoneNumber) === queryDigits) return true;
      if (u.fullName.trim().toLowerCase() === queryTrim) return true;
      if (u.nutiumUsername.trim().toLowerCase() === queryTrim.replace(/^@/, '')) return true;
      return false;
    });

    if (!targetUser) {
      setSendFeedback('Destinatário não encontrado. Verifique o NR, telefone ou QR Code.');
      return;
    }
    if (targetUser.id === sender.id) {
      setSendFeedback('Você não pode transferir valores para a sua própria conta.');
      return;
    }
    if (targetUser.bankFrozen) {
      setSendFeedback('A conta do destinatário está congelada e não pode receber valores.');
      return;
    }

    const nowLabel = new Date().toLocaleString('pt-BR');
    const roundedAmount = Math.round(amount * 100) / 100;
    const nextSenderBalance = Math.max(0, Math.round((balance - roundedAmount) * 100) / 100);
    const nextTargetBalance = Math.round(((targetUser.bankBalance ?? 0) + roundedAmount) * 100) / 100;

    const sentEntry: BankTransaction = {
      id: `tx-sent-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'sent',
      amount: roundedAmount,
      counterparty: targetUser.fullName,
      createdAt: nowLabel,
    };
    const receivedEntry: BankTransaction = {
      id: `tx-recv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'received',
      amount: roundedAmount,
      counterparty: sender.fullName,
      createdAt: nowLabel,
    };

    isSendingRef.current = true;
    setIsSendingTransfer(true);
    try {
      updateManagedUser(sender.id, {
        bankBalance: nextSenderBalance,
        bankTransactions: [sentEntry, ...(sender.bankTransactions ?? [])],
        skipCloudPatch: true,
      });
      updateManagedUser(targetUser.id, {
        bankBalance: nextTargetBalance,
        bankTransactions: [receivedEntry, ...(targetUser.bankTransactions ?? [])],
        skipCloudPatch: true,
      });
      await applyBankTransferInFirestore({
        senderId: sender.id,
        targetId: targetUser.id,
        amount: roundedAmount,
        sentEntry,
        receivedEntry,
      });
      logActivity(
        sender.fullName,
        'banco',
        `Transferiu S$ ${formatCurrency(roundedAmount)} para ${targetUser.fullName}.`,
      );

      setBalance(nextSenderBalance);
      setTransactions((prev) => [sentEntry, ...prev]);
      onAdjustBalance?.(nextSenderBalance, sentEntry);
      setRecipient('');
      setSendAmountRaw('');
      setPin('');
      setSendFeedback(
        `Transferência de S$ ${formatCurrency(roundedAmount)} enviada para ${targetUser.fullName}!`,
      );
    } finally {
      isSendingRef.current = false;
      setIsSendingTransfer(false);
    }
  }

  const filteredTransactions = transactions.filter((tx) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      tx.counterparty.toLowerCase().includes(q) ||
      formatCurrency(tx.amount).includes(q) ||
      tx.createdAt.toLowerCase().includes(q)
    );
  });

  const recentTransactions = transactions.slice(0, 2);
  const accountNumber = userProfile?.nr?.trim() || '12458-9';

  return (
    <main className={`bank-screen ${isProfileOpen ? 'bank-screen--profile' : ''}`}>
      {/* QR Code Scanner Modal */}
      {isScannerOpen && (
        <div
          className="bank-scanner-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Leitor de QR Code"
          onClick={() => setIsScannerOpen(false)}
        >
          <div className="bank-scanner-modal" onClick={(e) => e.stopPropagation()}>
            <div className="bank-scanner-head">
              <span className="bank-scanner-title">LER QR CODE</span>
              <button
                type="button"
                className="bank-panel-close-btn"
                onClick={() => setIsScannerOpen(false)}
                aria-label="Fechar leitor de QR Code"
              >
                <PanelCloseIcon />
              </button>
            </div>

            <div className="bank-scanner-viewport">
              <video
                ref={videoRef}
                className="bank-scanner-video"
                playsInline
                muted
                autoPlay
              />
              <canvas ref={canvasRef} className="bank-scanner-canvas" aria-hidden="true" />
              <div className="bank-scanner-frame" aria-hidden="true">
                <span className="bank-scanner-corner bank-scanner-corner--tl" />
                <span className="bank-scanner-corner bank-scanner-corner--tr" />
                <span className="bank-scanner-corner bank-scanner-corner--bl" />
                <span className="bank-scanner-corner bank-scanner-corner--br" />
                <span className="bank-scanner-laser" />
              </div>
            </div>

            <p className="bank-scanner-status">{scannerStatus}</p>

            {scannerError && (
              <p className="bank-scanner-error" role="alert">
                {scannerError}
              </p>
            )}

            <label className="bank-scanner-upload-btn">
              <input
                type="file"
                accept="image/*"
                className="bank-scanner-file-input"
                onChange={handleScanQrImageFile}
              />
              <span>Escolher imagem de QR Code</span>
            </label>
          </div>
        </div>
      )}

      {/* Deep Forest Green Header */}
      <header className="bank-header">
        <div className="bank-header-top">
          <div className="bank-brand">
            <span className="bank-brand-symbol" aria-hidden="true">
              <span className="bank-brand-s">S</span>
              <span className="bank-brand-dollar">$</span>
            </span>
            <span className="bank-brand-name">
              Banco
              <br />
              Nacional
              <br />
              de Traditio
            </span>
          </div>

          <button
            type="button"
            className="bank-avatar-btn"
            onClick={handleProfileClick}
            aria-label="Abrir perfil do usuário no banco"
          >
            {userProfile?.photoUrl ? (
              <img src={userProfile.photoUrl} alt="Foto de perfil" className="bank-avatar-img" />
            ) : (
              <BankCrestSvg />
            )}
          </button>
        </div>

        <p className="bank-account-meta">
          CONTA CORRENTE • AG. 0001 • C/C {accountNumber}
        </p>
      </header>

      {/* ADM Nacional Controls Bar (Freeze + Balance Adjustment only) */}
      {adminMode && (
        <div className="bank-adm-bar" role="region" aria-label="Controles ADM Nacional no Banco">
          <div className="bank-adm-top">
            <span className="bank-adm-title">
              MODO ADM — {userProfile?.fullName || 'Usuário'}
            </span>
            <button type="button" className="bank-adm-back-btn" onClick={onClose}>
              Voltar ao ADM
            </button>
          </div>

          <div className="bank-adm-controls">
            <button
              type="button"
              className={`bank-adm-freeze-btn ${
                isFrozen ? 'bank-adm-freeze-btn--frozen' : ''
              }`}
              onClick={() => onToggleFreeze?.(!isFrozen)}
            >
              {isFrozen ? 'Descongelar conta' : 'Congelar conta'}
            </button>

            <div className="bank-adm-balance-row">
              <span className="bank-adm-balance-prefix">S$</span>
              <input
                type="text"
                inputMode="decimal"
                className="bank-adm-balance-input"
                value={admBalanceInput}
                onChange={(e) => setAdmBalanceInput(e.target.value)}
                aria-label="Novo saldo bancário"
              />
              <button
                type="button"
                className="bank-adm-apply-btn"
                onClick={handleAdmApplyBalance}
              >
                Definir saldo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Frozen Account Notice for User */}
      {!adminMode && isFrozen && (
        <div className="bank-frozen-banner" role="alert">
          Conta congelada pelo governo soberano de Traditio. Você pode consultar seu saldo, mas não
          pode receber nem enviar valores.
        </div>
      )}

      {sendFeedback && !activeTab && (
        <div className="bank-toast-banner" role="status">
          {sendFeedback}
        </div>
      )}

      {/* Scrollable Content */}
      <div className="bank-scroll-area">
        {isProfileOpen ? (
          <section className="bank-profile-body" aria-label="Informações pessoais da conta">
            <div className="bank-profile-card">
              <div className="bank-profile-card-head">
                <h2 className="bank-profile-card-title">Dados da Conta</h2>
                <button
                  type="button"
                  className="bank-profile-return-link"
                  onClick={() => setIsProfileOpen(false)}
                >
                  Voltar
                </button>
              </div>

              <div className="bank-profile-fields">
                <div className="bank-profile-field">
                  <p className="bank-profile-label">Nome do Usuário</p>
                  <p className="bank-profile-value">
                    {userProfile?.fullName?.trim() || 'Pendente'}
                  </p>
                </div>

                <div className="bank-profile-field">
                  <p className="bank-profile-label">Status da Conta</p>
                  <p className="bank-profile-value">
                    {userProfile?.accountStatus?.trim() || 'Pendente'}
                  </p>
                </div>

                <div className="bank-profile-field">
                  <p className="bank-profile-label">Número de Telefone registrado</p>
                  <p className="bank-profile-value">
                    {userProfile?.phoneNumber?.trim() || '(Não possui)'}
                  </p>
                </div>

                <div className="bank-profile-field">
                  <p className="bank-profile-label">NR do usuário</p>
                  <p className="bank-profile-value">
                    {userProfile?.nr?.trim() || '(Não possui)'}
                  </p>
                </div>
              </div>
            </div>
          </section>
        ) : (
          <div className="bank-body">
            {/* Balance Card */}
            <section className="bank-balance-card" aria-label="Saldo atual">
              <div className="bank-balance-top">
                <span className="bank-balance-label">Seu Saldo</span>
                <button
                  type="button"
                  className="bank-balance-toggle"
                  onClick={() => setIsBalanceHidden((prev) => !prev)}
                  aria-label={isBalanceHidden ? 'Mostrar saldo' : 'Ocultar saldo'}
                >
                  <EyeIcon hidden={isBalanceHidden} />
                  <span>Atualizado agora</span>
                </button>
              </div>
              <p className="bank-balance-value">
                {isBalanceHidden ? 'S$ ••••••' : `S$ ${formatCurrency(balance)}`}
              </p>
            </section>

            {/* 3 Action Cards */}
            <div className="bank-actions-grid" role="tablist" aria-label="Operações do banco">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'mandar'}
                className={`bank-action-card ${
                  activeTab === 'mandar' ? 'bank-action-card--active' : ''
                }`}
                onClick={() => handleSelectTab('mandar')}
              >
                <ArrowUpRightIcon />
                <span className="bank-action-title">Mandar</span>
                <span className="bank-action-sub">Transferir</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'receber'}
                className={`bank-action-card ${
                  activeTab === 'receber' ? 'bank-action-card--active' : ''
                }`}
                onClick={() => handleSelectTab('receber')}
              >
                <ArrowDownLeftIcon />
                <span className="bank-action-title">Receber</span>
                <span className="bank-action-sub">Cobrar</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'extrato'}
                className={`bank-action-card ${
                  activeTab === 'extrato' ? 'bank-action-card--active' : ''
                }`}
                onClick={() => handleSelectTab('extrato')}
              >
                <StatementIcon />
                <span className="bank-action-title">Extrato</span>
                <span className="bank-action-sub">Histórico</span>
              </button>
            </div>

            {/* Active Tab Panels */}
            {activeTab === 'mandar' && (
              <section
                key="mandar"
                className="bank-panel-container"
                role="tabpanel"
                aria-label="Mandar dinheiro"
              >
                <form
                  className="bank-panel bank-panel--mandar"
                  onSubmit={handleSendSubmit}
                  noValidate
                >
                  <div className="bank-panel-head">
                    <h2 className="bank-panel-title">MANDAR</h2>
                    <button
                      type="button"
                      className="bank-panel-close-btn"
                      onClick={() => setActiveTab(null)}
                      aria-label="Fechar painel Mandar"
                    >
                      <PanelCloseIcon />
                    </button>
                  </div>

                  <div className="bank-field">
                    <label htmlFor="bank-recipient" className="bank-label">
                      Entre com o telefone ou RP do destinatário
                    </label>
                    <div className="bank-input-wrap">
                      <input
                        id="bank-recipient"
                        type="text"
                        className="bank-input"
                        value={recipient}
                        onChange={(e) => setRecipient(e.target.value)}
                        autoComplete="off"
                      />
                      <span className="bank-input-check">
                        <CheckIcon />
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="bank-qr-scan-link"
                    onClick={() => setIsScannerOpen(true)}
                  >
                    <CameraIcon />
                    <span>Ou escaneie o QR Code.</span>
                  </button>

                  <div className="bank-field">
                    <label htmlFor="bank-send-amount" className="bank-label">
                      Digite o valor a ser enviado
                    </label>
                    <div className="bank-input-wrap">
                      <input
                        id="bank-send-amount"
                        type="text"
                        inputMode="numeric"
                        className="bank-input"
                        value={sendAmountRaw}
                        onChange={(e) => setSendAmountRaw(formatAmountInput(e.target.value))}
                        placeholder="0,00"
                      />
                      <span className="bank-input-check">
                        <CheckIcon />
                      </span>
                    </div>
                  </div>

                  <div className="bank-field">
                    <label htmlFor="bank-pin-input" className="bank-label">
                      Digite sua senha
                    </label>
                    <div className="bank-pin-wrapper">
                      <input
                        id="bank-pin-input"
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        className="bank-pin-hidden-input"
                        value={pin}
                        onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        aria-label="Senha de 4 dígitos"
                      />
                      <div className="bank-pin-slots" aria-hidden="true">
                        {[0, 1, 2, 3].map((i) => (
                          <div key={i} className="bank-pin-slot">
                            {pin[i] ? <span className="bank-pin-dot" /> : null}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="bank-fingerprint" aria-hidden="true">
                    <FingerprintIcon />
                  </div>

                  {sendFeedback && (
                    <p className="bank-inline-feedback" role="status">
                      {sendFeedback}
                    </p>
                  )}

                  <button
                    type="submit"
                    className="bank-submit-btn"
                    disabled={isSendingTransfer}
                  >
                    {isSendingTransfer ? 'ENVIANDO...' : 'ENVIAR'}
                  </button>
                </form>
              </section>
            )}

            {activeTab === 'receber' && (
              <section
                key="receber"
                className="bank-panel-container"
                role="tabpanel"
                aria-label="Receber dinheiro"
              >
                <div className="bank-panel bank-panel--receber">
                  <div className="bank-panel-head">
                    <h2 className="bank-panel-title">RECEBER</h2>
                    <button
                      type="button"
                      className="bank-panel-close-btn"
                      onClick={() => setActiveTab(null)}
                      aria-label="Fechar painel Receber"
                    >
                      <PanelCloseIcon />
                    </button>
                  </div>

                  <div className="bank-field">
                    <label htmlFor="bank-receive-amount" className="bank-label">
                      Digite o valor a receber
                    </label>
                    <div className="bank-input-wrap">
                      <input
                        id="bank-receive-amount"
                        type="text"
                        inputMode="numeric"
                        className="bank-input"
                        value={receiveAmountRaw}
                        onChange={(e) => setReceiveAmountRaw(formatAmountInput(e.target.value))}
                        placeholder="0,00"
                      />
                      <span className="bank-input-check">
                        <CheckIcon />
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="bank-clear-btn"
                    onClick={() => setReceiveAmountRaw('')}
                    aria-label="Limpar valor"
                  >
                    Limpar valor
                  </button>
                </div>

                {/* Scannable Pix QR Code Card */}
                <div className="bank-qr-card">
                  <div className="bank-qr-inner">
                    {qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt={`QR Code Pix para receber S$ ${receiveAmountRaw || '0,00'}`}
                        className="bank-qr-img"
                      />
                    ) : null}
                  </div>
                  {receiveAmountRaw && (
                    <p className="bank-qr-caption">Pix de S$ {receiveAmountRaw}</p>
                  )}
                </div>
              </section>
            )}

            {activeTab === 'extrato' && (
              <section
                key="extrato"
                className="bank-panel-container"
                role="tabpanel"
                aria-label="Extrato completo"
              >
                <div className="bank-panel bank-panel--extrato">
                  <div className="bank-panel-head">
                    <h2 className="bank-panel-title">EXTRATO</h2>
                    <button
                      type="button"
                      className="bank-panel-close-btn"
                      onClick={() => setActiveTab(null)}
                      aria-label="Fechar extrato"
                    >
                      <PanelCloseIcon />
                    </button>
                  </div>

                  <div className="bank-field">
                    <label htmlFor="bank-search" className="bank-label">
                      Buscar movimentação
                    </label>
                    <div className="bank-input-wrap">
                      <input
                        id="bank-search"
                        type="text"
                        className="bank-input"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Nome, valor ou data..."
                        autoComplete="off"
                      />
                      <span className="bank-input-check">
                        <CheckIcon />
                      </span>
                    </div>
                  </div>
                </div>

                <div className="bank-recent-card">
                  {filteredTransactions.length === 0 ? (
                    <div className="bank-recent-empty">
                      Nenhuma movimentação registrada ainda.
                    </div>
                  ) : (
                    filteredTransactions.map((tx) => {
                      const isSent = tx.type === 'sent';
                      return (
                        <article key={tx.id} className="bank-recent-row">
                          <span
                            className={`bank-recent-icon ${
                              isSent ? 'bank-recent-icon--sent' : 'bank-recent-icon--received'
                            }`}
                            aria-hidden="true"
                          >
                            {isSent ? '×' : '✓'}
                          </span>
                          <div className="bank-recent-desc">
                            <span className="bank-recent-title">
                              {isSent ? `Envio para ${tx.counterparty}` : `Recebido de ${tx.counterparty}`}
                            </span>
                          </div>
                          <div className="bank-recent-right">
                            <span
                              className={`bank-recent-amount ${
                                isSent ? 'bank-recent-amount--sent' : 'bank-recent-amount--received'
                              }`}
                            >
                              {isSent ? '-' : '+'} S$ {formatCurrency(tx.amount)}
                            </span>
                            <span className="bank-recent-date">{tx.createdAt}</span>
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              </section>
            )}

            {/* Recent Movements Summary (visible on default home state) */}
            {!activeTab && (
              <section className="bank-recent-section" aria-label="Últimas movimentações">
                <h2 className="bank-recent-heading">ÚLTIMAS MOVIMENTAÇÕES</h2>

                <div className="bank-recent-card">
                  {recentTransactions.length === 0 ? (
                    <div className="bank-recent-empty">
                      Nenhuma movimentação registrada ainda.
                    </div>
                  ) : (
                    recentTransactions.map((tx) => {
                      const isSent = tx.type === 'sent';
                      return (
                        <article key={tx.id} className="bank-recent-row">
                          <span
                            className={`bank-recent-icon ${
                              isSent ? 'bank-recent-icon--sent' : 'bank-recent-icon--received'
                            }`}
                            aria-hidden="true"
                          >
                            {isSent ? '×' : '✓'}
                          </span>
                          <div className="bank-recent-desc">
                            <span className="bank-recent-title">
                              {isSent
                                ? `Transferência para ${tx.counterparty}`
                                : `Depósito de ${tx.counterparty}`}
                            </span>
                          </div>
                          <div className="bank-recent-right">
                            <span
                              className={`bank-recent-amount ${
                                isSent ? 'bank-recent-amount--sent' : 'bank-recent-amount--received'
                              }`}
                            >
                              {isSent ? '-' : '+'} S$ {formatCurrency(tx.amount)}
                            </span>
                            <span className="bank-recent-date">{tx.createdAt}</span>
                          </div>
                        </article>
                      );
                    })
                  )}

                  <button
                    type="button"
                    className="bank-recent-more-btn"
                    onClick={() => handleSelectTab('extrato')}
                  >
                    <span>Ver extrato completo</span>
                    <span aria-hidden="true">→</span>
                  </button>
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      {/* Fixed Bottom Close Button */}
      <footer className="bank-footer">
        <button
          type="button"
          className="bank-exit-btn"
          onClick={onClose}
          aria-label="Fechar Banco Nacional de Traditio"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <line
              x1="5"
              y1="5"
              x2="19"
              y2="19"
              stroke="#FFFFFF"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            <line
              x1="19"
              y1="5"
              x2="5"
              y2="19"
              stroke="#FFFFFF"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </footer>
    </main>
  );
}
