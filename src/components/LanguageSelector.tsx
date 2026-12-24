import { useEffect, useRef, useState } from 'react';
import { FlagIcon, type LanguageCode } from './FlagIcons';

export interface LanguageOption {
  code: LanguageCode;
  label: string;
}

export const LANGUAGES: LanguageOption[] = [
  { code: 'pt', label: 'Português' },
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español' },
  { code: 'fr', label: 'Français' },
];

interface LanguageSelectorProps {
  value: LanguageCode;
  onChange: (lang: LanguageCode) => void;
}

export function LanguageSelector({ value, onChange }: LanguageSelectorProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handleOutsideClick(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const current = LANGUAGES.find((lang) => lang.code === value) ?? LANGUAGES[0];

  return (
    <div className="lang-selector" ref={containerRef}>
      {open && (
        <div className="lang-menu" role="listbox" aria-label="Selecionar idioma">
          {LANGUAGES.map((lang) => (
            <button
              key={lang.code}
              type="button"
              role="option"
              aria-selected={lang.code === value}
              className={`lang-option ${lang.code === value ? 'lang-option--active' : ''}`}
              onClick={() => {
                onChange(lang.code);
                setOpen(false);
              }}
            >
              <FlagIcon code={lang.code} width={26} height={18} />
              <span>{lang.label}</span>
            </button>
          ))}
        </div>
      )}

      <button
        type="button"
        className="lang-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Idioma atual: ${current.label}`}
        onClick={() => setOpen((prev) => !prev)}
      >
        <FlagIcon code={current.code} width={32} height={22} />
        <svg
          className={`lang-chevron ${open ? 'lang-chevron--open' : ''}`}
          viewBox="0 0 12 10"
          aria-hidden="true"
        >
          <polygon points="1,1 11,1 6,9" />
        </svg>
      </button>
    </div>
  );
}
