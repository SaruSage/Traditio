export function NutiumUserAvatar({
  size = 64,
  activeStory = false,
  showAddBadge = false,
  imageUrl,
}: {
  size?: number;
  activeStory?: boolean;
  showAddBadge?: boolean;
  imageUrl?: string;
}) {
  return (
    <div
      className={`nutium-avatar ${activeStory ? 'nutium-avatar--active' : ''}`}
      style={{ width: size, height: size }}
    >
      {imageUrl ? (
        <img src={imageUrl} alt="" className="nutium-avatar-img" />
      ) : (
        <svg
          width={Math.round(size * 0.6)}
          height={Math.round(size * 0.6)}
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
      )}
      {showAddBadge && (
        <span className="nutium-avatar-add" aria-hidden="true">
          +
        </span>
      )}
    </div>
  );
}

export function NutiumHomeIcon() {
  return (
    <svg
      width="30"
      height="28"
      viewBox="0 0 32 30"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M3.5 13.5L16 3L28.5 13.5V26.5C28.5 27.6 27.6 28.5 26.5 28.5H19.5V19.5H12.5V28.5H5.5C4.4 28.5 3.5 27.6 3.5 26.5V13.5Z"
        stroke="#6E7EDA"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function NutiumHeartIcon({ filled = false, size = 28 }: { filled?: boolean; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 26"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M14 23.6L12.1 21.8C5.4 15.8 1 11.8 1 7C1 3.1 4.1 0.5 7.9 0.5C10.1 0.5 12.3 1.5 14 3.2C15.7 1.5 17.9 0.5 20.1 0.5C23.9 0.5 27 3.1 27 7C27 11.8 22.6 15.8 15.9 21.8L14 23.6Z"
        fill={filled ? '#FFFFFF' : 'none'}
        stroke={filled ? '#FFFFFF' : '#6E7EDA'}
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function NutiumMsgBubbleIcon() {
  return (
    <svg
      width="32"
      height="28"
      viewBox="0 0 36 30"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M2.5 7.5C2.5 4.7 4.7 2.5 7.5 2.5H33.5L28 8.4V22.5C28 25.3 25.8 27.5 23 27.5H7.5C4.7 27.5 2.5 25.3 2.5 22.5V7.5Z"
        stroke="#6E7EDA"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function NutiumSearchIcon() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <circle cx="14" cy="14" r="8.8" stroke="#6E7EDA" strokeWidth="2.5" />
      <line
        x1="20.4"
        y1="20.4"
        x2="27.5"
        y2="27.5"
        stroke="#6E7EDA"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function NutiumCameraIcon() {
  return (
    <svg
      width="34"
      height="28"
      viewBox="0 0 36 30"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M12.5 3L9.8 6.5H5C3.1 6.5 1.5 8.1 1.5 10V24C1.5 25.9 3.1 27.5 5 27.5H31C32.9 27.5 34.5 25.9 34.5 24V10C34.5 8.1 32.9 6.5 31 6.5H26.2L23.5 3H12.5Z"
        stroke="#6E7EDA"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <circle cx="18" cy="16.8" r="5.6" stroke="#6E7EDA" strokeWidth="2.4" />
    </svg>
  );
}

export function NutiumGalleryIcon() {
  return (
    <svg
      width="32"
      height="30"
      viewBox="0 0 34 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect
        x="2"
        y="2"
        width="30"
        height="28"
        rx="5"
        stroke="#6E7EDA"
        strokeWidth="2.4"
      />
      <circle cx="11" cy="10.5" r="3" stroke="#6E7EDA" strokeWidth="2.2" />
      <path
        d="M2.5 24.5L11.5 16L18 22L23 17.5L31.5 25.5"
        stroke="#6E7EDA"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function NutiumSendPlaneIcon() {
  return (
    <svg
      width="30"
      height="28"
      viewBox="0 0 32 30"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M29.5 2.5L2 13L13 17.2L17.2 28L29.5 2.5Z"
        fill="#6E7EDA"
        stroke="#6E7EDA"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function NutiumGroupPlusIcon() {
  return (
    <svg
      width="42"
      height="26"
      viewBox="0 0 46 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <line x1="6" y1="7" x2="6" y2="17" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
      <line x1="1" y1="12" x2="11" y2="12" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="29" cy="8.5" r="4.5" fill="#FFFFFF" />
      <path d="M20 24C20 18.8 24 15.5 29 15.5C34 15.5 38 18.8 38 24Z" fill="#FFFFFF" />
      <circle cx="19.5" cy="10.5" r="3.2" fill="rgba(255,255,255,0.8)" />
      <path d="M13 24C13 20.2 15.7 17.6 19.5 17.6" stroke="rgba(255,255,255,0.8)" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="38.5" cy="10.5" r="3.2" fill="rgba(255,255,255,0.8)" />
      <path d="M45 24C45 20.2 42.3 17.6 38.5 17.6" stroke="rgba(255,255,255,0.8)" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Arrow indicator in bottom-right of Nutium contact cards (Figma 122:34):
 * - direction='out' (sent by me): points LEFT (←). Gets 2 flanking ticks when delivered, turns blue (#6E7EDA) when read.
 * - direction='in' (received from other): points RIGHT (→). Never gets ticks, turns blue (#6E7EDA) when read inside chat.
 */
export function NutiumDeliveryArrow({
  direction,
  delivered,
  read,
}: {
  direction: 'in' | 'out';
  delivered: boolean;
  read: boolean;
}) {
  const color = read ? '#6E7EDA' : '#FFFFFF';

  if (direction === 'out') {
    return (
      <svg
        width="26"
        height="22"
        viewBox="0 0 28 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {delivered && (
          <>
            {/* Parallel upper & lower dashes strictly detached from arrow head and shaft */}
            <line
              x1="15.5"
              y1="5.2"
              x2="25.5"
              y2="5.2"
              stroke={color}
              strokeWidth="2"
              strokeLinecap="round"
            />
            <line
              x1="15.5"
              y1="18.8"
              x2="25.5"
              y2="18.8"
              stroke={color}
              strokeWidth="2"
              strokeLinecap="round"
            />
          </>
        )}
        <line
          x1="25.5"
          y1="12"
          x2="4.5"
          y2="12"
          stroke={color}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <polyline
          points="10,7.2 3.8,12 10,16.8"
          stroke={color}
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <svg
      width="26"
      height="22"
      viewBox="0 0 28 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <line
        x1="2.5"
        y1="12"
        x2="23.5"
        y2="12"
        stroke={color}
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <polyline
        points="18,7.2 24.2,12 18,16.8"
        stroke={color}
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
