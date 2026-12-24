import { useEffect, useRef, useState } from 'react';
import {
  getUtoLabel,
  loadTranslationHistory,
  pushTranslationHistory,
  translateUtoText,
  type TranslationDirection,
  type TranslationHistoryItem,
  type UtoVariant,
} from '../utils/utoTranslator';

interface TranslatorScreenProps {
  onClose: () => void;
}

function HeaderTranslatorIcon() {
  return (
    <svg
      width="44"
      height="44"
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect
        x="2"
        y="2"
        width="32"
        height="32"
        rx="3.5"
        fill="#7587E9"
        stroke="#F2F4FF"
        strokeWidth="1.9"
      />
      <path
        d="M34 2L2 34H30.5C32.433 34 34 32.433 34 30.5V2Z"
        fill="#F2F4FF"
      />
      <text
        x="11.2"
        y="20.4"
        textAnchor="middle"
        fill="#F2F4FF"
        fontFamily="'Kulim Park', sans-serif"
        fontWeight="700"
        fontSize="18.5"
      >
        T
      </text>
      <g>
        <line
          x1="23.8"
          y1="16"
          x2="23.8"
          y2="29.4"
          stroke="#7587E9"
          strokeWidth="2.5"
          strokeLinecap="butt"
        />
        <line
          x1="23.8"
          y1="16"
          x2="23.8"
          y2="29.4"
          stroke="#7587E9"
          strokeWidth="2.5"
          strokeLinecap="butt"
          transform="rotate(45 23.8 22.7)"
        />
      </g>
    </svg>
  );
}

function SwapArrowsIcon() {
  return (
    <svg
      width="44"
      height="36"
      viewBox="0 0 46 38"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Up Arrow */}
      <line
        x1="13"
        y1="32"
        x2="13"
        y2="6"
        stroke="#C5C5C5"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      <polyline
        points="4.5,14.5 13,6 21.5,14.5"
        stroke="#C5C5C5"
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Down Arrow */}
      <line
        x1="33"
        y1="6"
        x2="33"
        y2="32"
        stroke="#C5C5C5"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      <polyline
        points="24.5,23.5 33,32 41.5,23.5"
        stroke="#C5C5C5"
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ThreeDotsButton({
  isOpen,
  onToggle,
}: {
  isOpen: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className="translator-dots-btn"
      onClick={onToggle}
      aria-haspopup="menu"
      aria-expanded={isOpen}
      aria-label="Alternar variação do idioma Uto"
    >
      <span className="translator-dot" />
      <span className="translator-dot" />
      <span className="translator-dot" />
    </button>
  );
}

export function TranslatorScreen({ onClose }: TranslatorScreenProps) {
  const [direction, setDirection] = useState<TranslationDirection>('uto-to-pt');
  const [utoVariant, setUtoVariant] = useState<UtoVariant>('simples');
  const [sourceText, setSourceText] = useState('');
  const [isVariantMenuOpen, setIsVariantMenuOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [history, setHistory] = useState<TranslationHistoryItem[]>(() =>
    loadTranslationHistory(),
  );

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const translatedText = translateUtoText(sourceText, direction, utoVariant);

  // Auto-grow source textarea proportionally to text
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(198, el.scrollHeight)}px`;
  }, [sourceText]);

  // Close variant menu on outside click or Escape
  useEffect(() => {
    if (!isVariantMenuOpen) return;

    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsVariantMenuOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsVariantMenuOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isVariantMenuOpen]);

  // Save completed translation search to history (debounced 900ms, max 10)
  useEffect(() => {
    const trimmed = sourceText.trim();
    if (!trimmed) return;

    const timer = window.setTimeout(() => {
      setHistory((prev) =>
        pushTranslationHistory(prev, {
          sourceText: trimmed,
          translatedText,
          direction,
          utoVariant,
        }),
      );
    }, 900);

    return () => window.clearTimeout(timer);
  }, [sourceText, translatedText, direction, utoVariant]);

  function commitHistoryNow() {
    const trimmed = sourceText.trim();
    if (!trimmed) return;
    setHistory((prev) =>
      pushTranslationHistory(prev, {
        sourceText: trimmed,
        translatedText,
        direction,
        utoVariant,
      }),
    );
  }

  function handleSwapLanguages() {
    commitHistoryNow();
    setDirection((prev) => (prev === 'uto-to-pt' ? 'pt-to-uto' : 'uto-to-pt'));
    setIsVariantMenuOpen(false);
    // Keep existing text empty or put previous text to continue seamlessly
    setSourceText('');
  }

  function handleSelectVariant(variant: UtoVariant) {
    setUtoVariant(variant);
    setIsVariantMenuOpen(false);
  }

  function handleBottomClose() {
    if (isHistoryOpen) {
      setIsHistoryOpen(false);
      return;
    }
    if (sourceText.trim().length > 0) {
      commitHistoryNow();
      setSourceText('');
      inputRef.current?.focus();
    } else {
      onClose();
    }
  }

  function handleSelectHistoryItem(item: TranslationHistoryItem) {
    setDirection(item.direction);
    setUtoVariant(item.utoVariant);
    setSourceText(item.sourceText);
    setIsHistoryOpen(false);
  }

  const isUtoOnTop = direction === 'uto-to-pt';
  const topLabel = isUtoOnTop ? getUtoLabel(utoVariant) : 'Português';
  const bottomLabel = isUtoOnTop ? 'Português' : getUtoLabel(utoVariant);

  function renderUtoMenu() {
    return (
      <div className="translator-uto-menu-wrap" ref={menuRef}>
        <ThreeDotsButton
          isOpen={isVariantMenuOpen}
          onToggle={() => setIsVariantMenuOpen((prev) => !prev)}
        />
        {isVariantMenuOpen && (
          <div className="translator-variant-menu" role="menu">
            <button
              type="button"
              role="menuitemradio"
              aria-checked={utoVariant === 'simples'}
              className={`translator-variant-option ${
                utoVariant === 'simples' ? 'translator-variant-option--active' : ''
              }`}
              onClick={() => handleSelectVariant('simples')}
            >
              Uto Simples
            </button>
            <button
              type="button"
              role="menuitemradio"
              aria-checked={utoVariant === 'composto'}
              className={`translator-variant-option ${
                utoVariant === 'composto' ? 'translator-variant-option--active' : ''
              }`}
              onClick={() => handleSelectVariant('composto')}
            >
              Uto Composto
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <main className="translator-screen">
      {/* Top #7587E9 Header */}
      <header className="translator-header">
        <button
          type="button"
          className="translator-header-icon-btn"
          onClick={() => setIsHistoryOpen((prev) => !prev)}
          aria-expanded={isHistoryOpen}
          aria-label="Abrir histórico de traduções"
        >
          <HeaderTranslatorIcon />
        </button>

        <h1 className="translator-header-title">TRADUTOR</h1>
      </header>

      {/* Scrollable Body */}
      <div className="translator-body">
        {isHistoryOpen ? (
          <section className="translator-history" aria-label="Histórico de traduções">
            <div className="translator-history-head">
              <h2 className="translator-history-title">Histórico recente</h2>
              <span className="translator-history-count">{history.length}/10</span>
            </div>

            {history.length === 0 ? (
              <p className="translator-history-empty">
                Nenhuma tradução recente por enquanto.
              </p>
            ) : (
              <ul className="translator-history-list">
                {history.map((item) => {
                  const from =
                    item.direction === 'uto-to-pt'
                      ? getUtoLabel(item.utoVariant)
                      : 'Português';
                  const to =
                    item.direction === 'uto-to-pt'
                      ? 'Português'
                      : getUtoLabel(item.utoVariant);
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        className="translator-history-item"
                        onClick={() => handleSelectHistoryItem(item)}
                      >
                        <span className="translator-history-meta">
                          {from} → {to}
                        </span>
                        <span className="translator-history-source">{item.sourceText}</span>
                        <span className="translator-history-target">{item.translatedText}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ) : (
          <>
            {/* Top Source Language Section */}
            <div className="translator-section">
              <div className="translator-lang-row">
                <span className="translator-lang-label">{topLabel}</span>
                {isUtoOnTop && renderUtoMenu()}
              </div>

              <div className="translator-input-card">
                <textarea
                  ref={inputRef}
                  className="translator-textarea"
                  value={sourceText}
                  onChange={(e) => setSourceText(e.target.value)}
                  rows={1}
                  aria-label={`Digite em ${topLabel}`}
                />
              </div>
            </div>

            {/* Swap Button */}
            <div className="translator-swap-row">
              <button
                type="button"
                className="translator-swap-btn"
                onClick={handleSwapLanguages}
                aria-label="Inverter idiomas"
              >
                <SwapArrowsIcon />
              </button>
            </div>

            {/* Bottom Target Language Section */}
            <div className="translator-section">
              <div className="translator-lang-row">
                <span className="translator-lang-label">{bottomLabel}</span>
                {!isUtoOnTop && renderUtoMenu()}
              </div>

              <div
                className="translator-output-card"
                aria-live="polite"
                aria-label={`Tradução em ${bottomLabel}`}
              >
                {translatedText}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Fixed Bottom X Button (always visible in the exact same spot) */}
      <footer className="translator-footer">
        <button
          type="button"
          className="translator-close-btn"
          onClick={handleBottomClose}
          aria-label={
            isHistoryOpen
              ? 'Fechar histórico'
              : sourceText.trim().length > 0
                ? 'Limpar texto'
                : 'Fechar Tradutor'
          }
        >
          <svg
            width="28"
            height="28"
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
              stroke="#7587E9"
              strokeWidth="3.6"
              strokeLinecap="round"
            />
            <line
              x1="24"
              y1="4"
              x2="4"
              y2="24"
              stroke="#7587E9"
              strokeWidth="3.6"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </footer>
    </main>
  );
}
