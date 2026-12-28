import { preload, removeBackground, type Config } from '@imgly/background-removal';
import type { CutoutQuality } from '../types';
import { loadImageElement } from './imageProcessor';

export interface NeuralProgressInfo {
  label: string;
  percent: number | null;
}

export interface NeuralCutoutOptions {
  quality: CutoutQuality;
  onProgress?: (info: NeuralProgressInfo) => void;
}

const CACHED_MODELS_KEY = 'bibersih_cached_ai_models_v1';
let cachedWebGpuSupport: boolean | null = null;
const configuredOrtTargets = new Set<'gpu' | 'cpu'>();

function readCachedModels(): Record<CutoutQuality, boolean> {
  try {
    const raw = window.localStorage.getItem(CACHED_MODELS_KEY);
    if (!raw) return { fast: false, hq: false };
    const parsed = JSON.parse(raw) as Partial<Record<CutoutQuality, boolean>>;
    return { fast: Boolean(parsed.fast), hq: Boolean(parsed.hq) };
  } catch {
    return { fast: false, hq: false };
  }
}

export function isModelMarkedCached(quality: CutoutQuality): boolean {
  return readCachedModels()[quality];
}

function markModelCached(quality: CutoutQuality): void {
  try {
    const current = readCachedModels();
    current[quality] = true;
    window.localStorage.setItem(CACHED_MODELS_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage quota issues
  }
}

export async function clearAiModelCache(): Promise<void> {
  try {
    window.localStorage.removeItem(CACHED_MODELS_KEY);
  } catch {
    // Ignore
  }
  if (typeof caches !== 'undefined') {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((k) => /imgly|onnx|background|model/i.test(k))
        .map((k) => caches.delete(k))
    );
  }
}

async function quietOnnxRuntimeWarnings(useGpu: boolean): Promise<void> {
  const key: 'gpu' | 'cpu' = useGpu ? 'gpu' : 'cpu';
  if (configuredOrtTargets.has(key)) return;
  configuredOrtTargets.add(key);

  try {
    const mod = useGpu
      ? await import('onnxruntime-web/webgpu')
      : await import('onnxruntime-web');
    const ort = mod.default;
    if (!ort) return;
    ort.env.logLevel = 'error';

    // @imgly/background-removal does not pass logSeverityLevel into
    // InferenceSession.create, so C++ ORT defaults to WARNING (2) and emits
    // harmless VerifyEachNodeIsAssignedToAnEp notices on WebGPU.
    const originalCreate = ort.InferenceSession.create.bind(ort.InferenceSession);
    const wrappedCreate = (...args: unknown[]) => {
      if (args.length >= 2 && typeof args[1] === 'object' && args[1] !== null) {
        const opts = args[1] as Record<string, unknown>;
        if (opts.logSeverityLevel === undefined) {
          args[1] = { ...opts, logSeverityLevel: 3 };
        }
      } else if (args.length === 1) {
        args.push({ logSeverityLevel: 3 });
      }
      return (originalCreate as (...a: unknown[]) => unknown)(...args);
    };
    ort.InferenceSession.create = wrappedCreate as typeof ort.InferenceSession.create;
  } catch {
    // Non-fatal: continue running background removal even if log config fails
  }
}

async function hasUsableWebGPU(): Promise<boolean> {
  if (cachedWebGpuSupport !== null) return cachedWebGpuSupport;
  try {
    const nav = navigator as Navigator & {
      gpu?: { requestAdapter: () => Promise<unknown | null> };
    };
    if (!nav.gpu) {
      cachedWebGpuSupport = false;
      return false;
    }
    const adapter = await nav.gpu.requestAdapter();
    cachedWebGpuSupport = Boolean(adapter);
    return cachedWebGpuSupport;
  } catch {
    cachedWebGpuSupport = false;
    return false;
  }
}

function formatProgress(key: string, current: number, total: number): NeuralProgressInfo {
  const ratio = total > 0 ? Math.max(0, Math.min(1, current / total)) : null;
  const percent = ratio !== null ? Math.round(ratio * 100) : null;

  if (key.startsWith('fetch:')) {
    return {
      label:
        percent !== null
          ? `Menyiapkan model AI... ${percent}%`
          : 'Menyiapkan model AI...',
      percent,
    };
  }
  if (key.includes('inference') || key.startsWith('compute:')) {
    return {
      label: 'Mendeteksi objek utama...',
      percent: null,
    };
  }
  return {
    label: 'Memisahkan latar belakang...',
    percent,
  };
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Gagal membaca hasil gambar transparan.'));
    reader.readAsDataURL(blob);
  });
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

export async function preloadNeuralModel(
  quality: CutoutQuality,
  onProgress?: (info: NeuralProgressInfo) => void
): Promise<void> {
  const model = quality === 'hq' ? 'isnet_fp16' : 'isnet_quint8';
  const useGpu = await hasUsableWebGPU();
  const device: 'gpu' | 'cpu' = useGpu ? 'gpu' : 'cpu';

  await quietOnnxRuntimeWarnings(useGpu);

  const config: Config = {
    model,
    device,
    proxyToWorker: false,
    progress: (key, current, total) => {
      const ratio = total > 0 ? Math.max(0, Math.min(1, current / total)) : null;
      const percent = ratio !== null ? Math.round(ratio * 100) : null;
      onProgress?.({
        label:
          percent !== null
            ? `Mengunduh model offline... ${percent}%`
            : 'Menyiapkan model offline...',
        percent,
      });
    },
  };

  await preload(config);
  markModelCached(quality);
  onProgress?.({ label: 'Model siap digunakan offline.', percent: 100 });
}

export async function runNeuralBackgroundRemoval(
  sourceUrl: string,
  options: NeuralCutoutOptions
): Promise<{ dataUrl: string; width: number; height: number }> {
  const inputBlob = await dataUrlToBlob(sourceUrl);
  const model = options.quality === 'hq' ? 'isnet_fp16' : 'isnet_quint8';
  const useGpu = await hasUsableWebGPU();

  await quietOnnxRuntimeWarnings(useGpu);

  const buildConfig = (device: 'gpu' | 'cpu'): Config => ({
    model,
    device,
    proxyToWorker: false,
    rescale: true,
    output: {
      format: 'image/png',
      quality: 1,
    },
    progress: (key, current, total) => {
      options.onProgress?.(formatProgress(key, current, total));
    },
  });

  let resultBlob: Blob;
  if (useGpu) {
    try {
      resultBlob = await removeBackground(inputBlob, buildConfig('gpu'));
    } catch {
      options.onProgress?.({ label: 'Beralih ke mode CPU yang stabil...', percent: null });
      await quietOnnxRuntimeWarnings(false);
      resultBlob = await removeBackground(inputBlob, buildConfig('cpu'));
    }
  } else {
    resultBlob = await removeBackground(inputBlob, buildConfig('cpu'));
  }

  markModelCached(options.quality);
  options.onProgress?.({ label: 'Merapikan tepi transparan...', percent: 100 });
  const dataUrl = await blobToDataUrl(resultBlob);
  const img = await loadImageElement(dataUrl);

  return {
    dataUrl,
    width: img.naturalWidth,
    height: img.naturalHeight,
  };
}

/**
 * Non-destructive post-composition over the real neural cutout PNG.
 * Never re-runs color flood fill — preserves full face, hair, and clothing detail.
 */
export async function composeCutoutWithBrushAndFeather(
  originalUrl: string,
  aiCutoutUrl: string,
  manualMask: Int8Array | null,
  featherPx: number
): Promise<{ dataUrl: string; width: number; height: number }> {
  const [origImg, cutImg] = await Promise.all([
    loadImageElement(originalUrl),
    loadImageElement(aiCutoutUrl),
  ]);

  const w = origImg.naturalWidth;
  const h = origImg.naturalHeight;
  const total = w * h;

  let hasManual = false;
  let hasRestore = false;
  if (manualMask && manualMask.length === total) {
    for (let i = 0; i < total; i++) {
      const m = manualMask[i];
      if (m !== 0) {
        hasManual = true;
        if (m === 1) {
          hasRestore = true;
          break;
        }
      }
    }
  }
  const needsFeather = featherPx > 0;

  if (!hasManual && !needsFeather) {
    return { dataUrl: aiCutoutUrl, width: w, height: h };
  }

  const cutCanvas = document.createElement('canvas');
  cutCanvas.width = w;
  cutCanvas.height = h;
  const cutCtx = cutCanvas.getContext('2d', { willReadFrequently: true });
  if (!cutCtx) throw new Error('Kanvas browser tidak tersedia.');

  cutCtx.drawImage(cutImg, 0, 0, w, h);

  const outData = cutCtx.getImageData(0, 0, w, h);
  const outPixels = outData.data;

  // Apply non-destructive alpha feathering strictly along transparent/opaque boundary
  if (needsFeather) {
    const r = Math.min(3, Math.max(1, Math.round(featherPx)));
    const alphaSrc = new Uint8Array(total);
    for (let i = 0; i < total; i++) {
      alphaSrc[i] = outPixels[i * 4 + 3];
    }

    const temp = new Uint8Array(total);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let sum = 0;
      let count = 0;
      for (let x = 0; x <= Math.min(w - 1, r); x++) {
        sum += alphaSrc[row + x];
        count++;
      }
      for (let x = 0; x < w; x++) {
        temp[row + x] = (sum / count) | 0;
        const addIdx = x + r + 1;
        const remIdx = x - r;
        if (addIdx < w) {
          sum += alphaSrc[row + addIdx];
          count++;
        }
        if (remIdx >= 0) {
          sum -= alphaSrc[row + remIdx];
          count--;
        }
      }
    }

    for (let x = 0; x < w; x++) {
      let sum = 0;
      let count = 0;
      for (let y = 0; y <= Math.min(h - 1, r); y++) {
        sum += temp[y * w + x];
        count++;
      }
      for (let y = 0; y < h; y++) {
        const idx = y * w + x;
        const origA = alphaSrc[idx];
        // Only soften boundary pixels so solid interiors stay 100% crisp
        if (origA > 0 && origA < 255) {
          outPixels[idx * 4 + 3] = (sum / count) | 0;
        } else {
          const avg = (sum / count) | 0;
          if (Math.abs(avg - origA) > 12) {
            outPixels[idx * 4 + 3] = avg;
          }
        }
        const addY = y + r + 1;
        const remY = y - r;
        if (addY < h) {
          sum += temp[addY * w + x];
          count++;
        }
        if (remY >= 0) {
          sum -= temp[remY * w + x];
          count--;
        }
      }
    }
  }

  // Apply crisp full-resolution manual brush edits (-1 = erase bg, 1 = restore original pixels)
  if (hasManual && manualMask) {
    let origPixels: Uint8ClampedArray | null = null;
    if (hasRestore) {
      const tmp = document.createElement('canvas');
      tmp.width = w;
      tmp.height = h;
      const tCtx = tmp.getContext('2d');
      if (tCtx) {
        tCtx.drawImage(origImg, 0, 0, w, h);
        origPixels = tCtx.getImageData(0, 0, w, h).data;
      }
    }

    for (let i = 0; i < total; i++) {
      const m = manualMask[i];
      if (m === -1) {
        outPixels[i * 4 + 3] = 0;
      } else if (m === 1 && origPixels) {
        const p = i * 4;
        outPixels[p] = origPixels[p];
        outPixels[p + 1] = origPixels[p + 1];
        outPixels[p + 2] = origPixels[p + 2];
        outPixels[p + 3] = 255;
      }
    }
  }

  cutCtx.putImageData(outData, 0, 0);
  return {
    dataUrl: cutCanvas.toDataURL('image/png'),
    width: w,
    height: h,
  };
}
