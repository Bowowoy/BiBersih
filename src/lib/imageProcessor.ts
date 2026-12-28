import type { SourceImage, WatermarkRegion } from '../types';

const MAX_FILE_BYTES = 12 * 1024 * 1024; // 12 MB
const MAX_WORKING_DIMENSION = 2048;

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
    img.src = src;
  });
}

function normalizeMime(mime: string): 'image/png' | 'image/jpeg' | 'image/webp' {
  if (mime === 'image/png') return 'image/png';
  if (mime === 'image/webp') return 'image/webp';
  return 'image/jpeg';
}

export async function fileToSourceImage(file: File): Promise<SourceImage> {
  const validTypes = ['image/png', 'image/jpeg', 'image/webp'];
  if (!validTypes.includes(file.type)) {
    throw new Error('Format tidak didukung. Pilih foto PNG, JPG, atau WEBP.');
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('Ukuran file terlalu besar. Maksimal 12 MB.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Gagal membuka berkas gambar.'));
    reader.readAsDataURL(file);
  });

  const img = await loadImageElement(rawDataUrl);
  let width = img.naturalWidth;
  let height = img.naturalHeight;

  if (width > MAX_WORKING_DIMENSION || height > MAX_WORKING_DIMENSION) {
    const scale = MAX_WORKING_DIMENSION / Math.max(width, height);
    width = Math.round(width * scale);
    height = Math.round(height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, width, height);
      const mimeType = normalizeMime(file.type);
      const compressed = canvas.toDataURL(mimeType, mimeType === 'image/png' ? undefined : 0.92);
      return {
        dataUrl: compressed,
        mimeType,
        width,
        height,
        fileSizeBytes: Math.round((compressed.length * 3) / 4),
        fileName: file.name,
      };
    }
  }

  return {
    dataUrl: rawDataUrl,
    mimeType: normalizeMime(file.type),
    width,
    height,
    fileSizeBytes: file.size,
    fileName: file.name,
  };
}

export async function urlToSourceImage(src: string, fileName: string): Promise<SourceImage> {
  const response = await fetch(src);
  if (!response.ok) {
    throw new Error('Gagal memuat contoh foto.');
  }
  const blob = await response.blob();
  const file = new File([blob], fileName, { type: blob.type || 'image/jpeg' });
  return fileToSourceImage(file);
}

/** Resize dataUrl down to compact JPEG for fast watermark detection payload */
export async function createAiPayloadImage(
  dataUrl: string,
  maxSide = 512,
  quality = 0.78
): Promise<{ imageBase64: string; mimeType: 'image/jpeg' }> {
  const img = await loadImageElement(dataUrl);
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Kanvas browser tidak tersedia.');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const jpeg = canvas.toDataURL('image/jpeg', quality);
  return {
    imageBase64: jpeg.split(',')[1] ?? '',
    mimeType: 'image/jpeg',
  };
}

/* ---------------- Watermark Inpainting Engine ---------------- */

export async function removeWatermarksFromImage(
  dataUrl: string,
  regions: WatermarkRegion[],
  manualWatermarkMask?: Uint8Array | null
): Promise<{ dataUrl: string; width: number; height: number; removedPixels: number }> {
  const img = await loadImageElement(dataUrl);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const total = w * h;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Kanvas browser tidak tersedia.');

  ctx.drawImage(img, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;

  const mask = new Uint8Array(total);

  // Adaptive stroke detection strictly inside detected watermark regions
  if (regions.length > 0) {
    const luma = new Float32Array(total);
    for (let i = 0; i < total; i++) {
      const p = i * 4;
      luma[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    }

    const rad = 5;
    for (const r of regions) {
      const x0 = Math.max(0, Math.floor((r.xmin / 1000) * w) - 4);
      const y0 = Math.max(0, Math.floor((r.ymin / 1000) * h) - 4);
      const x1 = Math.min(w - 1, Math.ceil((r.xmax / 1000) * w) + 4);
      const y1 = Math.min(h - 1, Math.ceil((r.ymax / 1000) * h) + 4);

      const boxArea = (x1 - x0) * (y1 - y0);
      // Small corner logo stamp: cover box completely for clean removal
      if (boxArea < total * 0.035) {
        for (let y = y0; y <= y1; y++) {
          const row = y * w;
          for (let x = x0; x <= x1; x++) {
            mask[row + x] = 1;
          }
        }
        continue;
      }

      for (let y = y0; y <= y1; y++) {
        const row = y * w;
        for (let x = x0; x <= x1; x++) {
          let sum = 0;
          let cnt = 0;
          for (let dy = -rad; dy <= rad; dy += 2) {
            const ny = y + dy;
            if (ny < 0 || ny >= h) continue;
            const nrow = ny * w;
            for (let dx = -rad; dx <= rad; dx += 2) {
              const nx = x + dx;
              if (nx < 0 || nx >= w) continue;
              sum += luma[nrow + nx];
              cnt++;
            }
          }
          const idx = row + x;
          const diff = luma[idx] - (cnt > 0 ? sum / cnt : luma[idx]);
          if (r.polarity === 'light' ? diff > 9 : r.polarity === 'dark' ? diff < -9 : Math.abs(diff) > 10) {
            mask[idx] = 1;
          }
        }
      }
    }
  }

  // Merge user-painted watermark brush mask
  if (manualWatermarkMask && manualWatermarkMask.length === total) {
    for (let i = 0; i < total; i++) {
      if (manualWatermarkMask[i] > 0) {
        mask[i] = 1;
      }
    }
  }

  // Dilate mask by 1-2px so semi-transparent anti-aliased halos disappear cleanly
  const dilated = new Uint8Array(mask);
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const i = row + x;
      if (mask[i]) {
        dilated[i - 1] = 1;
        dilated[i + 1] = 1;
        dilated[i - w] = 1;
        dilated[i + w] = 1;
        dilated[i - w - 1] = 1;
        dilated[i - w + 1] = 1;
        dilated[i + w - 1] = 1;
        dilated[i + w + 1] = 1;
      }
    }
  }

  const targetIndices: number[] = [];
  for (let i = 0; i < total; i++) {
    if (dilated[i]) {
      targetIndices.push(i);
    }
  }
  const removedPixels = targetIndices.length;

  if (removedPixels === 0) {
    return { dataUrl, width: w, height: h, removedPixels: 0 };
  }

  const known = new Uint8Array(total);
  const outR = new Float32Array(total);
  const outG = new Float32Array(total);
  const outB = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    known[i] = dilated[i] ? 0 : 1;
    const p = i * 4;
    outR[i] = data[p];
    outG[i] = data[p + 1];
    outB[i] = data[p + 2];
  }

  // Onion-peel weighted diffusion inpainting
  let remaining = targetIndices;
  const maxPasses = 48;
  for (let pass = 0; pass < maxPasses && remaining.length > 0; pass++) {
    const nextRemaining: number[] = [];
    const filledThisPass: number[] = [];

    for (let k = 0; k < remaining.length; k++) {
      const idx = remaining[k];
      const x = idx % w;
      const y = (idx / w) | 0;

      let sumW = 0;
      let sR = 0;
      let sG = 0;
      let sB = 0;

      for (let dy = -2; dy <= 2; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        const nrow = ny * w;
        for (let dx = -2; dx <= 2; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          const ni = nrow + nx;
          if (known[ni]) {
            const wt = 1 / (dx * dx + dy * dy);
            sumW += wt;
            sR += outR[ni] * wt;
            sG += outG[ni] * wt;
            sB += outB[ni] * wt;
          }
        }
      }

      if (sumW > 0) {
        outR[idx] = sR / sumW;
        outG[idx] = sG / sumW;
        outB[idx] = sB / sumW;
        filledThisPass.push(idx);
      } else {
        nextRemaining.push(idx);
      }
    }

    if (filledThisPass.length === 0) break;
    for (let k = 0; k < filledThisPass.length; k++) {
      known[filledThisPass[k]] = 1;
    }
    remaining = nextRemaining;
  }

  // Harmonic smoothing strictly inside filled mask
  for (let iter = 0; iter < 4; iter++) {
    for (let k = 0; k < targetIndices.length; k++) {
      const idx = targetIndices[k];
      const x = idx % w;
      const y = (idx / w) | 0;
      if (x <= 0 || x >= w - 1 || y <= 0 || y >= h - 1) continue;
      outR[idx] = (outR[idx - 1] + outR[idx + 1] + outR[idx - w] + outR[idx + w]) * 0.25;
      outG[idx] = (outG[idx - 1] + outG[idx + 1] + outG[idx - w] + outG[idx + w]) * 0.25;
      outB[idx] = (outB[idx - 1] + outB[idx + 1] + outB[idx - w] + outB[idx + w]) * 0.25;
    }
  }

  for (let k = 0; k < targetIndices.length; k++) {
    const idx = targetIndices[k];
    const p = idx * 4;
    data[p] = Math.max(0, Math.min(255, Math.round(outR[idx])));
    data[p + 1] = Math.max(0, Math.min(255, Math.round(outG[idx])));
    data[p + 2] = Math.max(0, Math.min(255, Math.round(outB[idx])));
  }

  ctx.putImageData(imageData, 0, 0);

  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: w,
    height: h,
    removedPixels,
  };
}

/* ---------------- Native-Resolution PNG Export (Single Encode) ---------------- */

export async function exportNativeImageBlob(
  resultDataUrl: string,
  bgColor: string
): Promise<{ blob: Blob; width: number; height: number }> {
  const img = await loadImageElement(resultDataUrl);
  const width = img.naturalWidth;
  const height = img.naturalHeight;

  // Fast path: transparent result with no solid fill can be exported directly
  if (bgColor === 'transparent' && resultDataUrl.startsWith('data:image/png')) {
    const res = await fetch(resultDataUrl);
    const blob = await res.blob();
    return { blob, width, height };
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Gagal menyiapkan kanvas ekspor.');

  if (bgColor !== 'transparent') {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(img, 0, 0, width, height);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Gagal membuat file PNG.'))),
      'image/png'
    );
  });

  return { blob, width, height };
}
