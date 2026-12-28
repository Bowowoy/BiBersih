import type { LocalHistoryItem } from '../types';

const STORAGE_KEY = 'bibersih_local_history_v1';
const MAX_ITEMS = 8;

export function loadLocalHistory(): LocalHistoryItem[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

function makeThumbnail(
  dataUrl: string,
  maxSide: number,
  format: 'image/png' | 'image/jpeg'
): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      if (format === 'image/jpeg') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(format === 'image/jpeg' ? c.toDataURL('image/jpeg', 0.78) : c.toDataURL('image/png'));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export async function saveLocalHistoryItem(
  item: Omit<LocalHistoryItem, 'id' | 'createdAt'>
): Promise<LocalHistoryItem[]> {
  const existing = loadLocalHistory();
  const resultFormat = item.mode === 'remove_watermark' ? 'image/jpeg' : 'image/png';
  const [thumbResult, thumbOrig] = await Promise.all([
    makeThumbnail(item.resultDataUrl, 480, resultFormat),
    makeThumbnail(item.originalDataUrl, 480, 'image/jpeg'),
  ]);

  const entry: LocalHistoryItem = {
    ...item,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    resultDataUrl: thumbResult,
    originalDataUrl: thumbOrig,
    createdAt: Date.now(),
  };

  let next = [entry, ...existing].slice(0, MAX_ITEMS);
  while (next.length > 0) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    } catch {
      next = next.slice(0, next.length - 1);
    }
  }
  return existing;
}

export function deleteLocalHistoryItem(id: string): LocalHistoryItem[] {
  const next = loadLocalHistory().filter((item) => item.id !== id);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function clearLocalHistory(): LocalHistoryItem[] {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
  return [];
}
