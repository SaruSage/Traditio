export interface MemorialPhoto {
  id: string;
  dataUrl: string;
  authorName: string;
  createdAt: number;
}

const DB_NAME = 'traditio_memorial_db_v1';
const STORE_NAME = 'photos';
const CLOSED_KEY = 'traditio_memorial_closed_v1';

export function isMemorialClosed(): boolean {
  try {
    return window.localStorage.getItem(CLOSED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setMemorialClosed(closed: boolean): void {
  try {
    window.localStorage.setItem(CLOSED_KEY, closed ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

function openMemorialDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadMemorialPhotos(): Promise<MemorialPhoto[]> {
  try {
    const db = await openMemorialDb();
    return await new Promise<MemorialPhoto[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as MemorialPhoto[]) ?? [];
        items.sort((a, b) => b.createdAt - a.createdAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function addMemorialPhoto(input: {
  dataUrl: string;
  authorName: string;
}): Promise<MemorialPhoto> {
  const photo: MemorialPhoto = {
    id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    dataUrl: input.dataUrl,
    authorName: input.authorName.trim() || 'Visitante',
    createdAt: Date.now(),
  };
  const db = await openMemorialDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(photo);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return photo;
}

export async function deleteMemorialPhoto(photoId: string): Promise<void> {
  const db = await openMemorialDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(photoId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function compressImageFileToDataUrl(file: File, maxDimension = 1280): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.onerror = () => reject(new Error('Imagem inválida'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Falha ao ler arquivo'));
    reader.readAsDataURL(file);
  });
}

export function triggerDataUrlDownload(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function generateNewYearCardDataUrl(recipientName?: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Deep royal Traditio blue background
  const grad = ctx.createLinearGradient(0, 0, 0, 1350);
  grad.addColorStop(0, '#002776');
  grad.addColorStop(0.55, '#071b4c');
  grad.addColorStop(1, '#041236');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1080, 1350);

  // Subtle golden border frame
  ctx.strokeStyle = '#F6BE28';
  ctx.lineWidth = 6;
  ctx.strokeRect(48, 48, 984, 1254);
  ctx.strokeStyle = 'rgba(246, 190, 40, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(66, 66, 948, 1218);

  // Golden sun emblem at top
  const cx = 540;
  const cy = 240;
  ctx.fillStyle = '#FFDF00';
  ctx.beginPath();
  ctx.arc(cx, cy, 42, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 8; i += 1) {
    const angle = (i * Math.PI) / 4;
    const len = i % 2 === 0 ? 82 : 62;
    ctx.save();
    ctx.translate(cx + Math.cos(angle) * len, cy + Math.sin(angle) * len);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.lineTo(0, 10);
    ctx.lineTo(-16, 0);
    ctx.lineTo(0, -10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Title
  ctx.textAlign = 'center';
  ctx.fillStyle = '#F6BE28';
  ctx.font = 'bold 76px Georgia, serif';
  ctx.fillText('FELIZ ANO NOVO!', 540, 430);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 38px sans-serif';
  ctx.fillText('MEMORIAL DA TRADIÇÃO', 540, 500);

  // Greeting message
  ctx.fillStyle = '#E6EEFF';
  ctx.font = '34px sans-serif';
  const lines = [
    recipientName ? `Querido(a) ${recipientName},` : 'Querido(a) participante,',
    '',
    'Muito obrigado por fazer parte de mais',
    'uma edição inesquecível da Tradição!',
    '',
    'Cada sorriso, conversa e foto registrada',
    'aqui agora faz parte da nossa história.',
    '',
    'Que o novo ano seja repleto de saúde,',
    'alegria, união e novas conquistas!',
  ];
  let y = 615;
  for (const line of lines) {
    ctx.fillText(line, 540, y);
    y += 50;
  }

  // Footer signature
  ctx.fillStyle = '#F6BE28';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.fillText('TRADITIO', 540, 1210);

  return canvas.toDataURL('image/png');
}
