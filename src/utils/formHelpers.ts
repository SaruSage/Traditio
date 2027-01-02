const CURRENT_YEAR = new Date().getFullYear();

export const DAY_OPTIONS = Array.from({ length: 31 }, (_, i) => {
  const day = String(i + 1).padStart(2, '0');
  return { value: day, label: day };
});

export const MONTH_OPTIONS = [
  { value: '01', label: 'Jan' },
  { value: '02', label: 'Fev' },
  { value: '03', label: 'Mar' },
  { value: '04', label: 'Abr' },
  { value: '05', label: 'Mai' },
  { value: '06', label: 'Jun' },
  { value: '07', label: 'Jul' },
  { value: '08', label: 'Ago' },
  { value: '09', label: 'Set' },
  { value: '10', label: 'Out' },
  { value: '11', label: 'Nov' },
  { value: '12', label: 'Dez' },
];

export const BIRTH_YEAR_OPTIONS = Array.from({ length: CURRENT_YEAR - 1919 }, (_, i) => {
  const year = String(CURRENT_YEAR - i);
  return { value: year, label: year };
});

export const MIN_TRADITION_YEAR = 2014;

export const TRADITION_YEAR_OPTIONS = Array.from(
  { length: Math.max(1, CURRENT_YEAR - MIN_TRADITION_YEAR + 1) },
  (_, i) => {
    const year = String(CURRENT_YEAR - i);
    return { value: year, label: year };
  },
);

export function formatBirthDateDisplay(isoDate: string, fallback = '—'): string {
  if (!isoDate || !isoDate.includes('-')) return fallback;
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const [year, month, day] = parts;
  if (!year || !month || !day) return fallback;
  return `${day.padStart(2, '0')}/${month.padStart(2, '0')}/${year}`;
}

export function splitIsoDate(isoDate: string): { year: string; month: string; day: string } {
  if (!isoDate || !isoDate.includes('-')) {
    return { year: '', month: '', day: '' };
  }
  const [year = '', month = '', day = ''] = isoDate.split('-');
  return { year, month, day };
}

export function compressImageToDataUrl(file: File, maxDim = 480): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve(null);
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        resolve(null);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(null);
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}
