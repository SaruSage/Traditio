export type LanguageCode = 'pt' | 'en' | 'es' | 'fr';

interface FlagIconProps {
  code: LanguageCode;
  width?: number;
  height?: number;
}

export function FlagIcon({ code, width = 32, height = 22 }: FlagIconProps) {
  switch (code) {
    case 'pt':
      return (
        <svg
          width={width}
          height={height}
          viewBox="0 0 32 22"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <rect width="32" height="22" rx="2" fill="#009C3B" />
          <polygon points="16,2.5 29,11 16,19.5 3,11" fill="#FFDF00" />
          <circle cx="16" cy="11" r="5" fill="#002776" />
          <path
            d="M11.3 10.2C14.2 9.2 17.8 9.8 20.8 12"
            stroke="#FFFFFF"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'en':
      return (
        <svg
          width={width}
          height={height}
          viewBox="0 0 32 22"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <rect width="32" height="22" rx="2" fill="#FFFFFF" />
          <rect y="0" width="32" height="2.2" fill="#B22234" />
          <rect y="4.4" width="32" height="2.2" fill="#B22234" />
          <rect y="8.8" width="32" height="2.2" fill="#B22234" />
          <rect y="13.2" width="32" height="2.2" fill="#B22234" />
          <rect y="17.6" width="32" height="2.2" fill="#B22234" />
          <rect y="19.8" width="32" height="2.2" fill="#B22234" />
          <rect width="14" height="11.5" fill="#3C3B6E" />
          <circle cx="3.5" cy="3" r="0.9" fill="#FFFFFF" />
          <circle cx="7" cy="3" r="0.9" fill="#FFFFFF" />
          <circle cx="10.5" cy="3" r="0.9" fill="#FFFFFF" />
          <circle cx="5.2" cy="5.8" r="0.9" fill="#FFFFFF" />
          <circle cx="8.8" cy="5.8" r="0.9" fill="#FFFFFF" />
          <circle cx="3.5" cy="8.6" r="0.9" fill="#FFFFFF" />
          <circle cx="7" cy="8.6" r="0.9" fill="#FFFFFF" />
          <circle cx="10.5" cy="8.6" r="0.9" fill="#FFFFFF" />
        </svg>
      );

    case 'es':
      return (
        <svg
          width={width}
          height={height}
          viewBox="0 0 32 22"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <rect width="32" height="22" rx="2" fill="#AA151B" />
          <rect y="5.5" width="32" height="11" fill="#F1BF00" />
          <rect x="7" y="8" width="3.5" height="5" rx="0.8" fill="#AA151B" />
        </svg>
      );

    case 'fr':
      return (
        <svg
          width={width}
          height={height}
          viewBox="0 0 32 22"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <rect width="32" height="22" rx="2" fill="#FFFFFF" />
          <path d="M0 2C0 0.9 0.9 0 2 0H10.7V22H2C0.9 22 0 21.1 0 20V2Z" fill="#002395" />
          <path d="M21.3 0H30C31.1 0 32 0.9 32 2V20C32 21.1 31.1 22 30 22H21.3V0Z" fill="#ED2939" />
        </svg>
      );
  }
}
