import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

try {
  const savedFontScale = Number.parseInt(
    window.localStorage.getItem('traditio_font_scale_v1') ?? '',
    10,
  );
  if (!Number.isNaN(savedFontScale) && savedFontScale >= 50 && savedFontScale <= 150) {
    document.documentElement.style.fontSize = `${savedFontScale}%`;
  }
} catch {
  // Ignore storage errors
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
