import { useEffect, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';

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
  onAdjustBalance?: (newBalance: number, entry?: BankTransaction) => void;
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

function ArrowUpRightIcon({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <line
        x1="8"
        y1="28"
        x2="27"
        y2="9"
        stroke="#FFFFFF"
        strokeWidth="4.2"
        strokeLinecap="round"
      />
      <polyline
        points="11,9 27,9 27,25"
        stroke="#FFFFFF"
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ArrowDownLeftIcon({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <line
        x1="28"
        y1="8"
        x2="9"
        y2="27"
        stroke="#FFFFFF"
        strokeWidth="4.2"
        strokeLinecap="round"
      />
      <polyline
        points="9,11 9,27 25,27"
        stroke="#FFFFFF"
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function StatementIcon() {
  return (
    <svg
      width="34"
      height="34"
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect
        x="4"
        y="4"
        width="28"
        height="28"
        rx="6"
        stroke="#FFFFFF"
        strokeWidth="3.2"
      />
      <line
        x1="10.5"
        y1="12.5"
        x2="25.5"
        y2="12.5"
        stroke="#FFFFFF"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <line
        x1="10.5"
        y1="18"
        x2="25.5"
        y2="18"
        stroke="#FFFFFF"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <line
        x1="10.5"
        y1="23.5"
        x2="25.5"
        y2="23.5"
        stroke="#FFFFFF"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      width="22"
      height="18"
      viewBox="0 0 24 19"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <polyline
        points="2,10 8.5,16.5 22,2.5"
        stroke="#4E7454"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CameraIcon() {
  return (
    <svg
      width="18"
      height="15"
      viewBox="0 0 22 18"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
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
    <svg
      width="42"
      height="44"
      viewBox="0 0 44 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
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
  const [showExitButton, setShowExitButton] = useState(false);
  const [transactions, setTransactions] = useState<BankTransaction[]>(initialTransactions);

  useEffect(() => {
    setBalance(initialBalance);
    setAdmBalanceInput(initialBalance.toFixed(2));
  }, [initialBalance]);

  useEffect(() => {
    setTransactions(initialTransactions);
  }, [initialTransactions]);

  // Mandar state
  const [recipient, setRecipient] = useState('');
  const [sendAmountRaw, setSendAmountRaw] = useState('');
  const [pin, setPin] = useState('');
  const [sendFeedback, setSendFeedback] = useState<string | null>(null);

  // Receber state + real QR code
  const [receiveAmountRaw, setReceiveAmountRaw] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  // Extrato filter
  const [searchQuery, setSearchQuery] = useState('');

  // Generate real scannable QR code when on Receber tab
  useEffect(() => {
    let cancelled = false;
    const amountValue = parseAmountInput(receiveAmountRaw);
    const payload = [
      'TRADITIO:PIX',
      'v=1',
      'banco=BancoNacionalTraditio',
      'moeda=S$',
      `valor=${amountValue.toFixed(2)}`,
    ].join('|');

    QRCode.toDataURL(payload, {
      width: 280,
      margin: 1,
      color: {
        dark: '#388443',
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
  }, [receiveAmountRaw]);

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
    setShowExitButton(false);
    setSendFeedback(null);
  }

  function handleAdmApplyBalance() {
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
    onAdjustBalance?.(rounded, entry);
    setSendFeedback(
      entry
        ? `Saldo atualizado para S$ ${formatCurrency(rounded)} (${entry.type === 'received' ? 'entrada' : 'saída'} de S$ ${formatCurrency(entry.amount)} registrada no extrato).`
        : `Saldo mantido em S$ ${formatCurrency(rounded)}.`,
    );
  }

  function handleBrandClick() {
    setIsProfileOpen(false);
    setActiveTab(null);
    setShowExitButton(true);
    setSendFeedback(null);
  }

  function handleProfileClick() {
    setActiveTab(null);
    setShowExitButton(false);
    setIsProfileOpen(true);
  }

  function handleSendSubmit(event: FormEvent) {
    event.preventDefault();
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
      setSendFeedback('Informe o telefone ou RP do destinatário.');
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
      setSendFeedback('Saldo insuficiente. Conecte o Firebase para movimentar valores.');
      return;
    }

    setSendFeedback('Conecte o Firebase para concluir transferências reais.');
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

  const hasActiveTab = activeTab !== null;

  return (
    <main className={`bank-screen ${isProfileOpen ? 'bank-screen--profile' : ''}`}>
      {/* Top #388443 Header */}
      <header className="bank-header">
        <button
          type="button"
          className="bank-brand-btn"
          onClick={handleBrandClick}
          aria-label="Fechar janelas e mostrar botão de sair do banco"
        >
          <span className="bank-brand-symbol">S$</span>
          <span className="bank-brand-name">
            Banco
            <br />
            Nacional
            <br />
            de Traditio
          </span>
        </button>

        <button
          type="button"
          className="bank-avatar-btn"
          onClick={handleProfileClick}
          aria-label="Abrir perfil do usuário no banco"
        >
          {userProfile?.photoUrl ? (
            <img
              src={userProfile.photoUrl}
              alt="Foto de perfil"
              className="bank-avatar-img"
            />
          ) : (
            <svg
              width="38"
              height="38"
              viewBox="0 0 36 36"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <circle cx="18" cy="11.2" r="5.6" fill="#4E7454" />
              <path
                d="M7.6 29.2C7.6 22.8 12.2 18.8 18 18.8C23.8 18.8 28.4 22.8 28.4 29.2C28.4 30.3 27.5 31.2 26.4 31.2H9.6C8.5 31.2 7.6 30.3 7.6 29.2Z"
                fill="#4E7454"
              />
            </svg>
          )}
        </button>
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

      {/* Profile View (Figma 115:9) */}
      {isProfileOpen ? (
        <section className="bank-profile-body" aria-label="Informações pessoais da conta">
          <div className="bank-profile-fields">
            <div className="bank-profile-field">
              <p className="bank-profile-label">Nome do Usuário:</p>
              <p className="bank-profile-value">
                {userProfile?.fullName?.trim() || 'Pendente'}
              </p>
            </div>

            <div className="bank-profile-field">
              <p className="bank-profile-label">Status da Conta:</p>
              <p className="bank-profile-value">
                {userProfile?.accountStatus?.trim() || 'Pendente'}
              </p>
            </div>

            <div className="bank-profile-field">
              <p className="bank-profile-label">Número de Telefone registrado:</p>
              <p className="bank-profile-value">
                {userProfile?.phoneNumber?.trim() || '(Não possui)'}
              </p>
            </div>

            <div className="bank-profile-field">
              <p className="bank-profile-label">NR do usuário:</p>
              <p className="bank-profile-value">
                {userProfile?.nr?.trim() || '(Não possui)'}
              </p>
            </div>
          </div>

          <button
            type="button"
            className="bank-profile-close-btn"
            onClick={() => setIsProfileOpen(false)}
            aria-label="Fechar perfil"
          >
            <svg
              width="26"
              height="26"
              viewBox="0 0 28 28"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <line
                x1="4"
                y1="4"
                x2="24"
                y2="24"
                stroke="#000000"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
              <line
                x1="24"
                y1="4"
                x2="4"
                y2="24"
                stroke="#000000"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </section>
      ) : (
      /* Main Content */
      <div className="bank-body">
        {/* Balance Section */}
        <section className="bank-balance" aria-label="Saldo atual">
          <p className="bank-balance-label">Seu Saldo:</p>
          <p className="bank-balance-value">S$ : {formatCurrency(balance)}</p>
        </section>

        {/* 3-Tab Segmented Bar (fixed geometry, never morphs on transition) */}
        <div
          className="bank-tabs"
          role="tablist"
          aria-label="Operações do banco"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'mandar'}
            className={`bank-tab ${activeTab === 'mandar' ? 'bank-tab--active' : ''}`}
            onClick={() => handleSelectTab('mandar')}
          >
            <ArrowUpRightIcon />
            {!hasActiveTab && <span className="bank-tab-label">MANDAR</span>}
          </button>

          <span className="bank-tab-divider" aria-hidden="true" />

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'receber'}
            className={`bank-tab ${activeTab === 'receber' ? 'bank-tab--active' : ''}`}
            onClick={() => handleSelectTab('receber')}
          >
            <ArrowDownLeftIcon />
            {!hasActiveTab && <span className="bank-tab-label">RECEBER</span>}
          </button>

          <span className="bank-tab-divider" aria-hidden="true" />

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'extrato'}
            className={`bank-tab ${activeTab === 'extrato' ? 'bank-tab--active' : ''}`}
            onClick={() => handleSelectTab('extrato')}
          >
            <StatementIcon />
            {!hasActiveTab && <span className="bank-tab-label">EXTRATO</span>}
          </button>
        </div>

        {/* Active Panel (animated 500ms) */}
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
              <h2 className="bank-panel-title">MANDAR</h2>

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
                onClick={() => setSendFeedback('Leitor de QR Code em breve.')}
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

              <button type="submit" className="bank-submit-btn">
                ENVIAR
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
              <h2 className="bank-panel-title">RECEBER</h2>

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
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 22 22"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  aria-hidden="true"
                >
                  <line
                    x1="4"
                    y1="4"
                    x2="18"
                    y2="18"
                    stroke="#FFFFFF"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                  <line
                    x1="18"
                    y1="4"
                    x2="4"
                    y2="18"
                    stroke="#FFFFFF"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </div>

            {/* Scannable Pix QR Code Card */}
            <div className="bank-qr-card">
              <div className="bank-qr-inner">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`QR Code Pix para receber S$ ${
                      receiveAmountRaw || '0,00'
                    }`}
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
            aria-label="Extrato"
          >
            <div className="bank-panel bank-panel--extrato">
              <h2 className="bank-panel-title">EXTRATO</h2>

              <div className="bank-field">
                <label htmlFor="bank-search" className="bank-label">
                  Buscar
                </label>
                <div className="bank-input-wrap">
                  <input
                    id="bank-search"
                    type="text"
                    className="bank-input"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    autoComplete="off"
                  />
                  <span className="bank-input-check">
                    <CheckIcon />
                  </span>
                </div>
              </div>
            </div>

            <div className="bank-tx-list">
              {filteredTransactions.length === 0 ? (
                <div className="bank-tx-empty">
                  Nenhuma movimentação registrada ainda.
                </div>
              ) : (
                filteredTransactions.map((tx) => {
                  const isSent = tx.type === 'sent';
                  return (
                    <article
                      key={tx.id}
                      className={`bank-tx-card ${
                        isSent ? 'bank-tx-card--sent' : 'bank-tx-card--received'
                      }`}
                    >
                      <div className="bank-tx-info">
                        <span className="bank-tx-main">
                          S$ {formatCurrency(tx.amount)} {isSent ? 'para' : 'de'}{' '}
                          {tx.counterparty}
                        </span>
                        <span className="bank-tx-date">{tx.createdAt}</span>
                      </div>
                      {isSent ? (
                        <ArrowUpRightIcon size={28} />
                      ) : (
                        <ArrowDownLeftIcon size={28} />
                      )}
                    </article>
                  );
                })
              )}
            </div>
          </section>
        )}

        {/* Green X close button shown after clicking the Bank logo (Figma 115:8) */}
        {showExitButton && !hasActiveTab && (
          <div className="bank-exit-row">
            <button
              type="button"
              className="bank-exit-btn"
              onClick={onClose}
              aria-label="Fechar Banco Nacional de Traditio"
            >
              <svg
                width="26"
                height="26"
                viewBox="0 0 28 28"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
              >
                <line
                  x1="4"
                  y1="4"
                  x2="24"
                  y2="24"
                  stroke="#FFFFFF"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                />
                <line
                  x1="24"
                  y1="4"
                  x2="4"
                  y2="24"
                  stroke="#FFFFFF"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>
        )}
      </div>
      )}
    </main>
  );
}
