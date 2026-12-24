import { useEffect, useRef, useState } from 'react';

export interface SelectOption {
  value: string;
  label: string;
}

interface CustomSelectProps {
  id?: string;
  ariaLabel?: string;
  placeholder: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  align?: 'left' | 'right';
}

export function CustomSelect({
  id,
  ariaLabel,
  placeholder,
  value,
  options,
  onChange,
  align = 'left',
}: CustomSelectProps) {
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

  const selected = options.find((opt) => opt.value === value);

  return (
    <div className="custom-select" ref={containerRef}>
      <button
        id={id}
        type="button"
        className={`custom-select-trigger ${open ? 'custom-select-trigger--open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="custom-select-value">{selected ? selected.label : placeholder}</span>
        <svg
          className={`custom-select-arrow ${open ? 'custom-select-arrow--open' : ''}`}
          width="15"
          height="13"
          viewBox="0 0 18 15"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path
            d="M10.7 13.3C9.9 14.6 8.1 14.6 7.3 13.3L1.1 3.1C0.3 1.8 1.2 0.2 2.8 0.2H15.2C16.8 0.2 17.7 1.8 16.9 3.1L10.7 13.3Z"
            fill="#6E7EDA"
          />
        </svg>
      </button>

      {open && (
        <ul
          className={`custom-select-menu ${align === 'right' ? 'custom-select-menu--right' : ''}`}
          role="listbox"
          aria-label={ariaLabel ?? placeholder}
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <li key={opt.value} role="option" aria-selected={isSelected}>
                <button
                  type="button"
                  className={`custom-select-option ${
                    isSelected ? 'custom-select-option--selected' : ''
                  }`}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                >
                  {opt.label}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
