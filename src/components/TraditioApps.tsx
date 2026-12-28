import type { ReactNode } from 'react';
import {
  NavMapIcon,
  NavSearchIcon,
  NavTranslateIcon,
  NavUserIcon,
} from './GuestNavIcons';

export type AppId =
  | 'perfil'
  | 'banco'
  | 'mapas'
  | 'nutium'
  | 'consultatio'
  | 'jogos'
  | 'tradutor'
  | 'documentacao'
  | 'respublica';

export interface TraditioAppMeta {
  id: AppId;
  label: string;
  renderIcon: () => ReactNode;
}

export function NavBankIcon() {
  return (
    <span className="nav-bank-glyph" aria-hidden="true">
      S$
    </span>
  );
}

export function NavNutiumIcon() {
  return (
    <svg
      width="42"
      height="36"
      viewBox="0 0 46 38"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Rounded speech bubble with sharp top-right tail (matching Figma 86:18 + 86:19) */}
      <path
        d="M3 9.5C3 6.462 5.462 4 8.5 4H43.5L36.5 11.4V27.5C36.5 30.538 34.038 33 31 33H8.5C5.462 33 3 30.538 3 27.5V9.5Z"
        fill="#6E7EDA"
      />
      <text
        x="19.8"
        y="25.6"
        textAnchor="middle"
        fill="#FFFFFF"
        fontFamily="'Koulen', sans-serif"
        fontSize="19.5"
        letterSpacing="0.03em"
      >
        NUM
      </text>
    </svg>
  );
}

export function NavGamesIcon() {
  return (
    <svg
      width="46"
      height="42"
      viewBox="0 0 48 44"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Sloped base top surface (#5C6ABB dark detail) */}
      <path d="M9.5 27.5H38.5L42.5 33.5H5.5L9.5 27.5Z" fill="#5C6ABB" />
      {/* Raised fire button on top-right of base (Figma 88:86) */}
      <rect x="29.5" y="25.5" width="7" height="3.2" rx="1.4" fill="#6E7EDA" />
      {/* Base front face (#6E7EDA) */}
      <rect x="5.5" y="32.8" width="37" height="6.2" rx="2.8" fill="#6E7EDA" />
      {/* Socket ellipse under joystick lever (#5C6ABB) */}
      <ellipse cx="19" cy="30.2" rx="5.2" ry="2.1" fill="#5C6ABB" />
      {/* Joystick shaft (#6E7EDA) */}
      <rect x="17.2" y="14.5" width="3.6" height="15.4" rx="1.6" fill="#6E7EDA" />
      {/* Joystick ball knob (#6E7EDA with subtle #5C6ABB underside shadow) */}
      <circle cx="19" cy="10.8" r="7.4" fill="#6E7EDA" />
      <path
        d="M12.8 14.8C14.2 17 16.5 18.2 19 18.2C21.5 18.2 23.8 17 25.2 14.8C23.5 15.8 21.3 16.4 19 16.4C16.7 16.4 14.5 15.8 12.8 14.8Z"
        fill="#5C6ABB"
      />
    </svg>
  );
}

export function NavDocsIcon() {
  return (
    <svg
      width="48"
      height="39"
      viewBox="0 0 50 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Outer ID card border (matching Figma 86:104) */}
      <rect
        x="2"
        y="2"
        width="46"
        height="36"
        rx="4"
        fill="#FFFFFF"
        stroke="#6E7EDA"
        strokeWidth="2.1"
      />
      {/* Photo square top-left (Figma 86:105) */}
      <rect
        x="6.8"
        y="7.2"
        width="12.5"
        height="13.5"
        rx="3.2"
        fill="#FFFFFF"
        stroke="#6E7EDA"
        strokeWidth="2.1"
      />
      {/* 3 lines next to photo: long, long, half-length (Figma 86:112, 86:114, 86:116) */}
      <line
        x1="23.2"
        y1="9.6"
        x2="43.5"
        y2="9.6"
        stroke="#6E7EDA"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <line
        x1="23.2"
        y1="13.9"
        x2="43.5"
        y2="13.9"
        stroke="#6E7EDA"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <line
        x1="23.2"
        y1="18.2"
        x2="33.4"
        y2="18.2"
        stroke="#6E7EDA"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      {/* 3 full-width lines below (Figma 86:107, 86:108, 86:110) */}
      <line
        x1="6.4"
        y1="25.2"
        x2="43.5"
        y2="25.2"
        stroke="#6E7EDA"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <line
        x1="6.4"
        y1="29.6"
        x2="43.5"
        y2="29.6"
        stroke="#6E7EDA"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <line
        x1="6.4"
        y1="33.8"
        x2="43.5"
        y2="33.8"
        stroke="#6E7EDA"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function NavResPublicaIcon() {
  return (
    <svg
      width="46"
      height="38"
      viewBox="0 0 48 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Left member silhouette (collectivity) */}
      <circle cx="11.5" cy="14" r="4.3" fill="#5C6ABB" />
      <path
        d="M3.5 29.8C3.5 24.6 7 21.4 11.5 21.4C14.2 21.4 16.5 22.6 18 24.6C16.2 26.2 15 28.4 14.8 31.2H5C4.2 31.2 3.5 30.6 3.5 29.8Z"
        fill="#5C6ABB"
      />
      {/* Right member silhouette */}
      <circle cx="36.5" cy="14" r="4.3" fill="#5C6ABB" />
      <path
        d="M44.5 29.8C44.5 24.6 41 21.4 36.5 21.4C33.8 21.4 31.5 22.6 30 24.6C31.8 26.2 33 28.4 33.2 31.2H43C43.8 31.2 44.5 30.6 44.5 29.8Z"
        fill="#5C6ABB"
      />
      {/* Center lead silhouette */}
      <circle cx="24" cy="11.2" r="5.5" fill="#6E7EDA" />
      <path
        d="M14 31.8C14 25.4 18.4 21.2 24 21.2C29.6 21.2 34 25.4 34 31.8C34 32.9 33.1 33.8 32 33.8H16C14.9 33.8 14 32.9 14 31.8Z"
        fill="#6E7EDA"
      />
    </svg>
  );
}

export const ALL_APPS: Record<AppId, TraditioAppMeta> = {
  perfil: {
    id: 'perfil',
    label: 'Perfil',
    renderIcon: () => <NavUserIcon />,
  },
  banco: {
    id: 'banco',
    label: 'Banco Nacional\nde Traditio',
    renderIcon: () => <NavBankIcon />,
  },
  mapas: {
    id: 'mapas',
    label: 'Mapas',
    renderIcon: () => <NavMapIcon />,
  },
  nutium: {
    id: 'nutium',
    label: 'Nutium\n(Mensagens)',
    renderIcon: () => <NavNutiumIcon />,
  },
  consultatio: {
    id: 'consultatio',
    label: 'Consultatio',
    renderIcon: () => <NavSearchIcon />,
  },
  jogos: {
    id: 'jogos',
    label: 'Jogos',
    renderIcon: () => <NavGamesIcon />,
  },
  tradutor: {
    id: 'tradutor',
    label: 'Tradutor',
    renderIcon: () => <NavTranslateIcon />,
  },
  documentacao: {
    id: 'documentacao',
    label: 'Documentação',
    renderIcon: () => <NavDocsIcon />,
  },
  respublica: {
    id: 'respublica',
    label: 'Res Publica',
    renderIcon: () => <NavResPublicaIcon />,
  },
};

export const ALL_APP_IDS: AppId[] = [
  'perfil',
  'banco',
  'mapas',
  'nutium',
  'consultatio',
  'jogos',
  'tradutor',
  'documentacao',
  'respublica',
];
