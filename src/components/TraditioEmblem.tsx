export function TraditioEmblem() {
  return (
    <svg
      className="welcome-emblem"
      viewBox="0 0 320 230"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Brasão solar de Traditio com estrelas"
    >
      {/* Sun Group (#FFDF00) */}
      <g className="welcome-emblem-sun">
        {/* Central circle */}
        <circle cx="160" cy="115" r="34" fill="#FFDF00" />

        {/* 4 Main Cardinal Diamonds (North, East, South, West) */}
        <polygon points="160,21 174.5,48 160,74 145.5,48" fill="#FFDF00" />
        <polygon points="254,115 227,129.5 201,115 227,100.5" fill="#FFDF00" />
        <polygon points="160,209 174.5,182 160,156 145.5,182" fill="#FFDF00" />
        <polygon points="66,115 93,129.5 119,115 93,100.5" fill="#FFDF00" />

        {/* 4 Secondary Diagonal Diamonds (NE, SE, SW, NW) */}
        <polygon
          points="160,44 167.5,58 160,72 152.5,58"
          fill="#FFDF00"
          transform="rotate(45 160 115)"
        />
        <polygon
          points="160,44 167.5,58 160,72 152.5,58"
          fill="#FFDF00"
          transform="rotate(135 160 115)"
        />
        <polygon
          points="160,44 167.5,58 160,72 152.5,58"
          fill="#FFDF00"
          transform="rotate(225 160 115)"
        />
        <polygon
          points="160,44 167.5,58 160,72 152.5,58"
          fill="#FFDF00"
          transform="rotate(315 160 115)"
        />
      </g>

      {/* Upper-Right White 5-Pointed Star (#FFFFFF) */}
      <polygon
        points="0,-13 3.4,-4.2 12.8,-4.2 5.2,1.6 8,10.6 0,5.2 -8,10.6 -5.2,1.6 -12.8,-4.2 -3.4,-4.2"
        fill="#FFFFFF"
        transform="translate(274, 44)"
      />

      {/* Lower-Left White 5-Pointed Star (#FFFFFF) */}
      <polygon
        points="0,-13 3.4,-4.2 12.8,-4.2 5.2,1.6 8,10.6 0,5.2 -8,10.6 -5.2,1.6 -12.8,-4.2 -3.4,-4.2"
        fill="#FFFFFF"
        transform="translate(46, 184)"
      />
    </svg>
  );
}
