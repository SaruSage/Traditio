import type { ParliamentAvatarId } from '../utils/parliamentStore';

export const PARLIAMENT_AVATAR_OPTIONS: {
  id: ParliamentAvatarId;
  label: string;
  gender: 'homem' | 'mulher';
}[] = [
  { id: 'm1', label: 'Homem 1', gender: 'homem' },
  { id: 'm2', label: 'Homem 2', gender: 'homem' },
  { id: 'm3', label: 'Homem 3', gender: 'homem' },
  { id: 'm4', label: 'Homem 4', gender: 'homem' },
  { id: 'w1', label: 'Mulher 1', gender: 'mulher' },
  { id: 'w2', label: 'Mulher 2', gender: 'mulher' },
  { id: 'w3', label: 'Mulher 3', gender: 'mulher' },
  { id: 'w4', label: 'Mulher 4', gender: 'mulher' },
];

interface AvatarPalette {
  skin: string;
  skinShadow: string;
  hair: string;
  suit: string;
  shirt: string;
  tie?: string;
  glasses?: boolean;
  beard?: boolean;
  style: 'man' | 'woman-bob' | 'woman-long' | 'woman-bun' | 'woman-curly';
}

const PALETTES: Record<ParliamentAvatarId, AvatarPalette> = {
  m1: {
    skin: '#F3C7A6',
    skinShadow: '#DFAC88',
    hair: '#646A73',
    suit: '#1B2D4F',
    shirt: '#FFFFFF',
    tie: '#15223C',
    glasses: true,
    style: 'man',
  },
  m2: {
    skin: '#EBB995',
    skinShadow: '#D49E78',
    hair: '#6B4833',
    suit: '#243A63',
    shirt: '#FFFFFF',
    tie: '#1E2A45',
    style: 'man',
  },
  m3: {
    skin: '#C48B62',
    skinShadow: '#A66F48',
    hair: '#232024',
    suit: '#2C3340',
    shirt: '#F5F7FA',
    tie: '#7D2332',
    beard: true,
    style: 'man',
  },
  m4: {
    skin: '#F7D2B6',
    skinShadow: '#E3B696',
    hair: '#B8894B',
    suit: '#1E3A6E',
    shirt: '#FFFFFF',
    tie: '#2E5AAC',
    style: 'man',
  },
  w1: {
    skin: '#F2C5A3',
    skinShadow: '#DCA985',
    hair: '#5B3A29',
    suit: '#4D5A68',
    shirt: '#F3F5F8',
    glasses: true,
    style: 'woman-bob',
  },
  w2: {
    skin: '#B5784E',
    skinShadow: '#945D39',
    hair: '#1D1B20',
    suit: '#1E335C',
    shirt: '#FFF6E0',
    style: 'woman-bun',
  },
  w3: {
    skin: '#F7D1B4',
    skinShadow: '#E2B493',
    hair: '#C9984A',
    suit: '#25447A',
    shirt: '#FFFFFF',
    style: 'woman-long',
  },
  w4: {
    skin: '#D69A72',
    skinShadow: '#B87D57',
    hair: '#2E1E19',
    suit: '#5B2A3E',
    shirt: '#FFFFFF',
    glasses: true,
    style: 'woman-curly',
  },
};

export function ParliamentAvatarSvg({
  avatarId,
  size = 64,
}: {
  avatarId: ParliamentAvatarId;
  size?: number;
}) {
  const p = PALETTES[avatarId] ?? PALETTES.m1;
  const isMan = p.style === 'man';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 80 80"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Back hair for women */}
      {p.style === 'woman-bob' && (
        <path
          d="M23 30C23 17 31 12 40 12C49 12 57 17 57 30V47C57 50 54 52 50 52H30C26 52 23 50 23 47V30Z"
          fill={p.hair}
          stroke="#1C2434"
          strokeWidth="1.4"
        />
      )}
      {p.style === 'woman-long' && (
        <path
          d="M22 28C22 15 30 10 40 10C50 10 58 15 58 28V57C58 60 54 62 50 62H30C26 62 22 60 22 57V28Z"
          fill={p.hair}
          stroke="#1C2434"
          strokeWidth="1.4"
        />
      )}
      {p.style === 'woman-bun' && (
        <>
          <circle cx="40" cy="11" r="8" fill={p.hair} stroke="#1C2434" strokeWidth="1.4" />
          <path
            d="M25 27C25 17 31 13 40 13C49 13 55 17 55 27V38H25V27Z"
            fill={p.hair}
            stroke="#1C2434"
            strokeWidth="1.4"
          />
        </>
      )}
      {p.style === 'woman-curly' && (
        <path
          d="M20 31C18 22 24 12 33 11C37 9 43 9 47 11C56 12 62 22 60 31C62 39 59 50 52 52H28C21 50 18 39 20 31Z"
          fill={p.hair}
          stroke="#1C2434"
          strokeWidth="1.4"
        />
      )}

      {/* Shoulders & Suit */}
      <path
        d="M12 79C13 61 21 53 33 52H47C59 53 67 61 68 79H12Z"
        fill={p.suit}
        stroke="#1C2434"
        strokeWidth="1.5"
      />
      {/* Shirt V-neck */}
      <path d="M33 52L40 69L47 52H33Z" fill={p.shirt} />
      {/* Lapels */}
      <path
        d="M33 52L27 59L33 65L38 72"
        stroke="#1C2434"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path
        d="M47 52L53 59L47 65L42 72"
        stroke="#1C2434"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      {/* Tie for men */}
      {isMan && p.tie && (
        <path
          d="M38 56H42L43 75L40 78L37 75L38 56Z"
          fill={p.tie}
          stroke="#1C2434"
          strokeWidth="1"
        />
      )}

      {/* Neck */}
      <rect x="35" y="45" width="10" height="9" rx="3" fill={p.skinShadow} />

      {/* Ears */}
      <circle cx="26.5" cy="34" r="3.2" fill={p.skin} stroke="#1C2434" strokeWidth="1.2" />
      <circle cx="53.5" cy="34" r="3.2" fill={p.skin} stroke="#1C2434" strokeWidth="1.2" />

      {/* Face */}
      <path
        d="M27 29C27 20 32.5 16 40 16C47.5 16 53 20 53 29V36C53 43 47 48.5 40 48.5C33 48.5 27 43 27 36V29Z"
        fill={p.skin}
        stroke="#1C2434"
        strokeWidth="1.4"
      />

      {/* Hair top */}
      {isMan ? (
        <path
          d="M26 29C25.5 19 31.5 13 40 13C48.5 13 54.5 18.5 54 29C52 24 49 21.5 44 21C38 20.5 32 22 26 29Z"
          fill={p.hair}
          stroke="#1C2434"
          strokeWidth="1.4"
        />
      ) : (
        <path
          d="M26 29C27 19 33 14.5 40 14.5C47 14.5 53 19 54 29C50 23.5 45.5 22 40 22C34.5 22 30 23.5 26 29Z"
          fill={p.hair}
          stroke="#1C2434"
          strokeWidth="1.3"
        />
      )}

      {/* Beard if enabled */}
      {p.beard && (
        <path
          d="M28 36C28 43.5 33.5 48.5 40 48.5C46.5 48.5 52 43.5 52 36C50 39 46.5 41 40 41C33.5 41 30 39 28 36Z"
          fill={p.hair}
          opacity="0.88"
        />
      )}

      {/* Eyes & Brows */}
      <path d="M31.5 29.5Q34.5 28 37.5 29.5" stroke="#1C2434" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M42.5 29.5Q45.5 28 48.5 29.5" stroke="#1C2434" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="34.5" cy="33" r="1.6" fill="#1C2434" />
      <circle cx="45.5" cy="33" r="1.6" fill="#1C2434" />

      {/* Glasses */}
      {p.glasses && (
        <g stroke="#1C2434" strokeWidth="1.4" fill="none">
          <rect x="30.2" y="30.4" width="8.2" height="5.2" rx="2" />
          <rect x="41.6" y="30.4" width="8.2" height="5.2" rx="2" />
          <line x1="38.4" y1="32.8" x2="41.6" y2="32.8" />
        </g>
      )}

      {/* Nose & Smile */}
      <path d="M40 33.5V37.5L41.5 38" stroke="#9C6B4E" strokeWidth="1.2" strokeLinecap="round" />
      <path
        d="M36 42Q40 44.5 44 42"
        stroke={p.beard ? '#FFFFFF' : '#1C2434'}
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}
