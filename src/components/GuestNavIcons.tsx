export function NavUserIcon() {
  return (
    <svg
      width="32"
      height="32"
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <circle cx="18" cy="11.2" r="5.6" fill="#6E7EDA" />
      <path
        d="M7.6 29.2C7.6 22.8 12.2 18.8 18 18.8C23.8 18.8 28.4 22.8 28.4 29.2C28.4 30.3 27.5 31.2 26.4 31.2H9.6C8.5 31.2 7.6 30.3 7.6 29.2Z"
        fill="#6E7EDA"
      />
    </svg>
  );
}

export function NavSearchIcon() {
  return (
    <svg
      width="32"
      height="32"
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <circle cx="16" cy="16" r="9.8" stroke="#6E7EDA" strokeWidth="2.3" />
      <line
        x1="23.2"
        y1="23.2"
        x2="30"
        y2="30"
        stroke="#6E7EDA"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function NavMapIcon() {
  return (
    <svg
      width="32"
      height="32"
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M5.5 11.2L13.8 8L22.2 11.2L30.5 8V24.8L22.2 28L13.8 24.8L5.5 28V11.2Z"
        stroke="#6E7EDA"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <line x1="13.8" y1="8" x2="13.8" y2="24.8" stroke="#6E7EDA" strokeWidth="2.6" />
      <line x1="22.2" y1="11.2" x2="22.2" y2="28" stroke="#6E7EDA" strokeWidth="2.6" />
    </svg>
  );
}

export function NavTranslateIcon() {
  return (
    <svg
      width="38"
      height="38"
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Rounded outer square frame */}
      <rect
        x="2.5"
        y="2.5"
        width="31"
        height="31"
        rx="3.5"
        fill="#FFFFFF"
        stroke="#6E7EDA"
        strokeWidth="1.9"
      />
      {/* Solid #6E7EDA bottom-right diagonal half */}
      <path
        d="M33.5 2.5L2.5 33.5H30C31.933 33.5 33.5 31.933 33.5 30V2.5Z"
        fill="#6E7EDA"
      />
      {/* Bold "T" in Kulim Park in top-left white half */}
      <text
        x="11.2"
        y="20.4"
        textAnchor="middle"
        fill="#6E7EDA"
        fontFamily="'Kulim Park', sans-serif"
        fontWeight="700"
        fontSize="18.5"
      >
        T
      </text>
      {/* White glyph in bottom-right #6E7EDA half: vertical stroke + same-length stroke rotated 45° about its center */}
      <g>
        <line
          x1="23.8"
          y1="16"
          x2="23.8"
          y2="29.4"
          stroke="#FFFFFF"
          strokeWidth="2.5"
          strokeLinecap="butt"
        />
        <line
          x1="23.8"
          y1="16"
          x2="23.8"
          y2="29.4"
          stroke="#FFFFFF"
          strokeWidth="2.5"
          strokeLinecap="butt"
          transform="rotate(45 23.8 22.7)"
        />
      </g>
    </svg>
  );
}

export function NavUpTriangle() {
  return (
    <svg
      width="40"
      height="32"
      viewBox="0 0 40 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M17.2 3.6C18.5 1.5 21.5 1.5 22.8 3.6L37.4 26.8C38.7 28.9 37.2 31.5 34.6 31.5H5.4C2.8 31.5 1.3 28.9 2.6 26.8L17.2 3.6Z"
        fill="#6E7EDA"
      />
    </svg>
  );
}
