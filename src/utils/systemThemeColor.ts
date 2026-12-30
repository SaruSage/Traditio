import { useEffect } from 'react';

export const TRADITIO_BLUE = '#002776';

/**
 * Dynamically synchronizes mobile browser/PWA status bar (`theme-color`),
 * navigation bar background, and root chrome color with the active screen.
 */
export function setSystemThemeColor(color: string): void {
  if (typeof document === 'undefined' || !color) return;

  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  meta.setAttribute('content', color);

  document.documentElement.style.setProperty('--system-chrome-bg', color);
  document.documentElement.style.backgroundColor = color;
  document.body.style.backgroundColor = color;
}

export function useSystemThemeColor(color: string): void {
  useEffect(() => {
    setSystemThemeColor(color);
  }, [color]);
}
