export type LanguageCode = 'pt' | 'uto';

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

    case 'uto':
      return (
        <svg
          width={width}
          height={height}
          viewBox="0 0 32 22"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <rect width="32" height="22" rx="2" fill="#002776" />
          <g transform="translate(16, 11)">
            <circle cx="0" cy="0" r="2.9" fill="#FFDF00" />
            <polygon points="0,-7.8 1.3,-5.4 0,-3.4 -1.3,-5.4" fill="#FFDF00" />
            <polygon points="7.8,0 5.4,1.3 3.4,0 5.4,-1.3" fill="#FFDF00" />
            <polygon points="0,7.8 1.3,5.4 0,3.4 -1.3,5.4" fill="#FFDF00" />
            <polygon points="-7.8,0 -5.4,1.3 -3.4,0 -5.4,-1.3" fill="#FFDF00" />
            <polygon
              points="0,-5.8 0.7,-4.3 0,-3.2 -0.7,-4.3"
              fill="#FFDF00"
              transform="rotate(45)"
            />
            <polygon
              points="0,-5.8 0.7,-4.3 0,-3.2 -0.7,-4.3"
              fill="#FFDF00"
              transform="rotate(135)"
            />
            <polygon
              points="0,-5.8 0.7,-4.3 0,-3.2 -0.7,-4.3"
              fill="#FFDF00"
              transform="rotate(225)"
            />
            <polygon
              points="0,-5.8 0.7,-4.3 0,-3.2 -0.7,-4.3"
              fill="#FFDF00"
              transform="rotate(315)"
            />
            <polygon
              points="0,-1.6 0.4,-0.5 1.6,-0.5 0.6,0.2 1,1.3 0,0.7 -1,1.3 -0.6,0.2 -1.6,-0.5 -0.4,-0.5"
              fill="#FFFFFF"
              transform="translate(9.5, -5.8)"
            />
            <polygon
              points="0,-1.6 0.4,-0.5 1.6,-0.5 0.6,0.2 1,1.3 0,0.7 -1,1.3 -0.6,0.2 -1.6,-0.5 -0.4,-0.5"
              fill="#FFFFFF"
              transform="translate(-9.5, 5.8)"
            />
          </g>
        </svg>
      );
  }
}
