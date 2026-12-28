import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CloudDownload,
  Download,
  Eraser,
  FolderOpen,
  History,
  Image as ImageIcon,
  Loader2,
  Paintbrush,
  RotateCcw,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AppView,
  BrushTool,
  CutoutQuality,
  EditMode,
  LocalHistoryItem,
  ProcessingStage,
  SourceImage,
  WatermarkDetectionResult,
  WatermarkRegion,
} from './types';
import {
  BG_SWATCHES,
  EDIT_MODES,
  MODEL_SIZE_ESTIMATES,
  SAMPLE_PHOTOS,
} from './lib/constants';
import {
  createAiPayloadImage,
  exportNativeImageBlob,
  fileToSourceImage,
  formatBytes,
  removeWatermarksFromImage,
  urlToSourceImage,
} from './lib/imageProcessor';
import {
  clearAiModelCache,
  composeCutoutWithBrushAndFeather,
  isModelMarkedCached,
  preloadNeuralModel,
  runNeuralBackgroundRemoval,
  type NeuralProgressInfo,
} from './lib/neuralCutout';
import {
  isNativeAppShell,
  sanitizeDownloadFilename,
  shareImageBlob,
  triggerBlobDownload,
} from './lib/nativeBridge';
import {
  clearLocalHistory,
  deleteLocalHistoryItem,
  loadLocalHistory,
  saveLocalHistoryItem,
} from './lib/historyStore';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { CompareCanvas } from './components/CompareCanvas';
import { HistoryView } from './components/HistoryView';
import { InstallGuideView } from './components/InstallGuideView';
import { PrivacyView } from './components/PrivacyView';
import { AdBanner } from './components/AdBanner';

const WATERMARK_API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') ?? '';

function drawStrokeOnMask(
  mask: Int8Array | Uint8Array,
  w: number,
  h: number,
  points: Array<{ x: number; y: number }>,
  sizePx: number,
  value: -1 | 1
) {
  const r = Math.max(2, sizePx / 2);
  const r2 = r * r;
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = i > 0 ? points[i - 1] : p1;
    const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
    const steps = Math.max(1, Math.ceil(dist / Math.max(2, r * 0.35)));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = p2.x + (p1.x - p2.x) * t;
      const cy = p2.y + (p1.y - p2.y) * t;
      const x0 = Math.max(0, Math.floor(cx - r));
      const x1 = Math.min(w - 1, Math.ceil(cx + r));
      const y0 = Math.max(0, Math.floor(cy - r));
      const y1 = Math.min(h - 1, Math.ceil(cy + r));
      for (let y = y0; y <= y1; y++) {
        const dy = y - cy;
        for (let x = x0; x <= x1; x++) {
          const dx = x - cx;
          if (dx * dx + dy * dy <= r2) {
            mask[y * w + x] = value;
          }
        }
      }
    }
  }
}

const STAGE_LABEL: Record<ProcessingStage, string> = {
  idle: '',
  preparing: 'Menyiapkan foto...',
  analyzing: 'Menganalisis objek & watermark...',
  removing_bg: 'Memisahkan latar belakang...',
  removing_watermark: 'Membersihkan watermark...',
  done: 'Selesai',
  error: 'Terjadi kendala',
};

export default function App() {
  const isOnline = useOnlineStatus();

  const [view, setView] = useState<AppView>('editor');
  const [source, setSource] = useState<SourceImage | null>(null);
  const [mode, setMode] = useState<EditMode>('remove_bg');

  const [stage, setStage] = useState<ProcessingStage>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoNote, setInfoNote] = useState<string | null>(null);

  // Result state
  const [cleanedBaseUrl, setCleanedBaseUrl] = useState<string | null>(null);
  const [aiCutoutUrl, setAiCutoutUrl] = useState<string | null>(null);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [resultWidth, setResultWidth] = useState(0);
  const [resultHeight, setResultHeight] = useState(0);
  const [completedMode, setCompletedMode] = useState<EditMode | null>(null);
  const [bgColor, setBgColor] = useState<string>('transparent');
  const [customHex, setCustomHex] = useState<string>('#E8EEF5');

  // Neural cutout options & offline cache tracking
  const [cutoutQuality, setCutoutQuality] = useState<CutoutQuality>('fast');
  const [cachedModels, setCachedModels] = useState<{ fast: boolean; hq: boolean }>(() => ({
    fast: isModelMarkedCached('fast'),
    hq: isModelMarkedCached('hq'),
  }));
  const [isPreloadingModel, setIsPreloadingModel] = useState(false);
  const [preloadProgress, setPreloadProgress] = useState<NeuralProgressInfo | null>(null);
  const [progressInfo, setProgressInfo] = useState<NeuralProgressInfo | null>(null);
  const [watermarkResult, setWatermarkResult] = useState<WatermarkDetectionResult | null>(null);
  const [feather, setFeather] = useState(0);

  // Brush tools
  const [brushTool, setBrushTool] = useState<BrushTool>('none');
  const [brushSize, setBrushSize] = useState(34);
  const [isPreviewingBrushSize, setIsPreviewingBrushSize] = useState(false);
  const manualBgMaskRef = useRef<Int8Array | null>(null);
  const manualWmMaskRef = useRef<Uint8Array | null>(null);
  const brushPreviewTimerRef = useRef<number | null>(null);

  // Undo history (max 10 steps)
  const MAX_UNDO_STEPS = 10;
  const undoStackRef = useRef<
    Array<{
      cleanedBaseUrl: string | null;
      aiCutoutUrl: string | null;
      resultUrl: string | null;
      resultWidth: number;
      resultHeight: number;
      completedMode: EditMode | null;
      feather: number;
      manualBgMask: Int8Array | null;
    }>
  >([]);
  const [undoCount, setUndoCount] = useState(0);
  const featherSnapshotPendingRef = useRef(true);

  // Drag & drop + modals + toast
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [history, setHistory] = useState<LocalHistoryItem[]>(() => loadLocalHistory());

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const refineRafRef = useRef<number | null>(null);
  const refineSeqRef = useRef(0);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (brushPreviewTimerRef.current) window.clearTimeout(brushPreviewTimerRef.current);
      if (refineRafRef.current) window.cancelAnimationFrame(refineRafRef.current);
      abortRef.current?.abort();
    };
  }, []);

  const triggerBrushSizePreview = useCallback((durationMs = 900) => {
    setIsPreviewingBrushSize(true);
    if (brushPreviewTimerRef.current) {
      window.clearTimeout(brushPreviewTimerRef.current);
    }
    if (durationMs > 0) {
      brushPreviewTimerRef.current = window.setTimeout(() => {
        setIsPreviewingBrushSize(false);
      }, durationMs);
    }
  }, []);

  const captureSnapshot = useCallback(
    () => {
      const mask = manualBgMaskRef.current;
      const hasMaskEdits = Boolean(mask && mask.some((v) => v !== 0));
      return {
        cleanedBaseUrl,
        aiCutoutUrl,
        resultUrl,
        resultWidth,
        resultHeight,
        completedMode,
        feather,
        manualBgMask: hasMaskEdits && mask ? new Int8Array(mask) : null,
      };
    },
    [aiCutoutUrl, cleanedBaseUrl, completedMode, feather, resultHeight, resultUrl, resultWidth]
  );

  const pushSnapshotObject = useCallback(
    (snap: ReturnType<typeof captureSnapshot>) => {
      const next = [...undoStackRef.current, snap];
      undoStackRef.current = next.length > MAX_UNDO_STEPS ? next.slice(next.length - MAX_UNDO_STEPS) : next;
      setUndoCount(undoStackRef.current.length);
    },
    []
  );

  const pushUndoSnapshot = useCallback(() => {
    pushSnapshotObject(captureSnapshot());
  }, [captureSnapshot, pushSnapshotObject]);

  const handleUndo = useCallback(() => {
    if (undoStackRef.current.length === 0) return;
    refineSeqRef.current += 1;
    if (refineRafRef.current) {
      window.cancelAnimationFrame(refineRafRef.current);
      refineRafRef.current = null;
    }
    const prev = undoStackRef.current.pop();
    if (!prev) return;
    setUndoCount(undoStackRef.current.length);
    setCleanedBaseUrl(prev.cleanedBaseUrl);
    setAiCutoutUrl(prev.aiCutoutUrl);
    setResultUrl(prev.resultUrl);
    setResultWidth(prev.resultWidth);
    setResultHeight(prev.resultHeight);
    setCompletedMode(prev.completedMode);
    setFeather(prev.feather);
    manualBgMaskRef.current = prev.manualBgMask ? new Int8Array(prev.manualBgMask) : null;
    setErrorMsg(null);
    setStage(prev.resultUrl ? 'done' : 'idle');
    showToast('Langkah terakhir diurungkan.');
  }, [showToast]);

  const resetResults = useCallback(() => {
    abortRef.current?.abort();
    refineSeqRef.current += 1;
    if (refineRafRef.current) {
      window.cancelAnimationFrame(refineRafRef.current);
      refineRafRef.current = null;
    }
    setStage('idle');
    setErrorMsg(null);
    setInfoNote(null);
    setProgressInfo(null);
    setCleanedBaseUrl(null);
    setAiCutoutUrl(null);
    setResultUrl(null);
    setResultWidth(0);
    setResultHeight(0);
    setCompletedMode(null);
    setWatermarkResult(null);
    setBrushTool('none');
    setIsPreviewingBrushSize(false);
    setFeather(0);
    manualBgMaskRef.current = null;
    manualWmMaskRef.current = null;
    undoStackRef.current = [];
    setUndoCount(0);
    featherSnapshotPendingRef.current = true;
  }, []);

  const loadSourceImage = useCallback(
    (img: SourceImage, suggestedMode?: EditMode) => {
      resetResults();
      setSource(img);
      if (suggestedMode) {
        setMode(suggestedMode);
      }
      setBgColor('transparent');
      setView('editor');
    },
    [resetResults]
  );

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    try {
      setErrorMsg(null);
      const parsed = await fileToSourceImage(file);
      loadSourceImage(parsed);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal membaca foto.';
      setErrorMsg(message);
      showToast(message);
    }
  };

  const handleSampleClick = async (sample: (typeof SAMPLE_PHOTOS)[number]) => {
    try {
      setErrorMsg(null);
      const parsed = await urlToSourceImage(sample.src, `${sample.id}.jpg`);
      loadSourceImage(parsed, sample.defaultMode);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal memuat foto contoh.';
      showToast(message);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFileChange(file);
    }
  };

  const runProcessing = useCallback(
    async (useAiWatermark: boolean) => {
      if (!source) return;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setErrorMsg(null);
      setInfoNote(null);
      setProgressInfo(null);
      setBrushTool('none');

      const wantsBg = mode === 'remove_bg' || mode === 'both';
      const wantsWm = mode === 'remove_watermark' || mode === 'both';
      const prevSnapshot = captureSnapshot();

      try {
        setStage('preparing');
        let workingUrl = source.dataUrl;
        let activeWmResult: WatermarkDetectionResult | null = watermarkResult;
        const notes: string[] = [];

        if (wantsWm && useAiWatermark) {
          if (isNativeAppShell() && !WATERMARK_API_BASE_URL) {
            notes.push(
              'Deteksi watermark otomatis belum dikonfigurasi untuk aplikasi Android. Gunakan Kuas Hapus Watermark atau hubungkan server API.'
            );
          } else if (!isOnline) {
            notes.push(
              'Perangkat sedang offline. Gunakan Kuas Hapus Watermark untuk menandai area secara manual.'
            );
          } else {
            setStage('analyzing');
            setProgressInfo({ label: 'Mendeteksi posisi watermark...', percent: null });
            const wmPayload = await createAiPayloadImage(source.dataUrl, 512, 0.78);
            const wmResp = await fetch(`${WATERMARK_API_BASE_URL}/api/images/detect-watermarks`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(wmPayload),
              signal: controller.signal,
            });
            const wmJson = (await wmResp.json()) as WatermarkDetectionResult & { error?: string };
            if (!wmResp.ok) {
              throw new Error(wmJson.error || 'Deteksi watermark gagal.');
            }
            activeWmResult = wmJson;
            setWatermarkResult(wmJson);
            notes.push(wmJson.summary);
          }
        }

        if (controller.signal.aborted) return;

        // Step 1: Remove Watermarks if requested
        if (wantsWm) {
          setStage('removing_watermark');
          setProgressInfo({ label: 'Membersihkan area watermark...', percent: null });
          const regions: WatermarkRegion[] = activeWmResult?.watermarkRegions ?? [];
          const hasManualWm = manualWmMaskRef.current?.some((v) => v > 0) ?? false;
          if (regions.length > 0 || hasManualWm) {
            const wmOut = await removeWatermarksFromImage(
              workingUrl,
              regions,
              manualWmMaskRef.current
            );
            workingUrl = wmOut.dataUrl;
          } else if (!useAiWatermark) {
            notes.push(
              'Gunakan Kuas Hapus Watermark di panel kanan untuk menandai area teks/logo yang ingin dihapus.'
            );
          }
        }

        setCleanedBaseUrl(workingUrl);

        let finalUrl = workingUrl;
        let finalW = source.width;
        let finalH = source.height;

        // Step 2: True neural semantic segmentation (ISNet) for background removal
        if (wantsBg) {
          setStage('removing_bg');
          setProgressInfo({ label: 'Menyiapkan model AI...', percent: null });
          const neuralOut = await runNeuralBackgroundRemoval(workingUrl, {
            quality: cutoutQuality,
            onProgress: (info) => {
              if (!controller.signal.aborted) {
                setProgressInfo(info);
              }
            },
          });

          if (controller.signal.aborted) return;

          setAiCutoutUrl(neuralOut.dataUrl);
          const hasManualBg = manualBgMaskRef.current?.some((v) => v !== 0) ?? false;

          if (hasManualBg || feather > 0) {
            const composed = await composeCutoutWithBrushAndFeather(
              workingUrl,
              neuralOut.dataUrl,
              manualBgMaskRef.current,
              feather
            );
            finalUrl = composed.dataUrl;
            finalW = composed.width;
            finalH = composed.height;
          } else {
            finalUrl = neuralOut.dataUrl;
            finalW = neuralOut.width;
            finalH = neuralOut.height;
          }
          notes.push(
            cutoutQuality === 'hq'
              ? 'Dipotong dengan model AI Detail.'
              : 'Dipotong dengan model AI Cepat.'
          );
        }

        if (controller.signal.aborted) return;

        // Only record previous state once the new edit succeeds
        if (prevSnapshot.resultUrl || finalUrl !== source.dataUrl) {
          pushSnapshotObject(prevSnapshot);
        }

        setResultUrl(finalUrl);
        setResultWidth(finalW);
        setResultHeight(finalH);
        setCompletedMode(mode);
        setProgressInfo(null);
        setStage('done');
        if (wantsBg) {
          setCachedModels({
            fast: isModelMarkedCached('fast'),
            hq: isModelMarkedCached('hq'),
          });
        }
        if (notes.length > 0) {
          setInfoNote(notes.join(' '));
        }

        // Persist compact copy into local history
        const updatedHistory = await saveLocalHistoryItem({
          fileName: source.fileName,
          mode,
          bgColor: wantsBg ? bgColor : 'transparent',
          width: finalW,
          height: finalH,
          resultDataUrl: finalUrl,
          originalDataUrl: source.dataUrl,
        });
        setHistory(updatedHistory);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') {
          setProgressInfo(null);
          setStage('idle');
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : 'Gagal memproses foto. Pastikan koneksi internet aktif saat pertama kali mengunduh model AI.';
        setProgressInfo(null);
        setErrorMsg(message);
        setStage('error');
      }
    },
    [bgColor, captureSnapshot, cutoutQuality, feather, isOnline, mode, pushSnapshotObject, source, watermarkResult]
  );

  // Non-destructive boundary feathering over the saved neural cutout PNG
  const applyBgRefinement = useCallback(
    async (nextFeather: number) => {
      if (!source || !aiCutoutUrl) return;
      if (completedMode !== 'remove_bg' && completedMode !== 'both') return;
      const base = cleanedBaseUrl ?? source.dataUrl;
      const seq = ++refineSeqRef.current;
      try {
        const out = await composeCutoutWithBrushAndFeather(
          base,
          aiCutoutUrl,
          manualBgMaskRef.current,
          nextFeather
        );
        if (seq !== refineSeqRef.current) return;
        setResultUrl(out.dataUrl);
        setResultWidth(out.width);
        setResultHeight(out.height);
      } catch {
        // Keep previous valid result
      }
    },
    [aiCutoutUrl, cleanedBaseUrl, completedMode, source]
  );

  const scheduleBgRefinement = useCallback(
    (nextFeather: number) => {
      if (refineRafRef.current) {
        window.cancelAnimationFrame(refineRafRef.current);
      }
      refineRafRef.current = window.requestAnimationFrame(() => {
        void applyBgRefinement(nextFeather);
      });
    },
    [applyBgRefinement]
  );

  const handleFeatherChange = (val: number) => {
    if (aiCutoutUrl && featherSnapshotPendingRef.current && val !== feather) {
      pushUndoSnapshot();
      featherSnapshotPendingRef.current = false;
    }
    setFeather(val);
    scheduleBgRefinement(val);
  };

  const handleBrushStroke = useCallback(
    async (points: Array<{ x: number; y: number }>, tool: BrushTool, sizePx: number) => {
      if (!source) return;
      const w = source.width;
      const h = source.height;
      const total = w * h;
      let operationSeq: number | null = null;

      try {
        if (tool === 'erase_bg' || tool === 'restore_fg') {
          operationSeq = ++refineSeqRef.current;
          pushUndoSnapshot();
          if (!manualBgMaskRef.current || manualBgMaskRef.current.length !== total) {
            manualBgMaskRef.current = new Int8Array(total);
          }
          drawStrokeOnMask(
            manualBgMaskRef.current,
            w,
            h,
            points,
            sizePx,
            tool === 'erase_bg' ? -1 : 1
          );
          const base = cleanedBaseUrl ?? source.dataUrl;
          const cutoutRef = aiCutoutUrl ?? resultUrl ?? source.dataUrl;
          const out = await composeCutoutWithBrushAndFeather(
            base,
            cutoutRef,
            manualBgMaskRef.current,
            feather
          );
          if (operationSeq !== refineSeqRef.current) return;
          setResultUrl(out.dataUrl);
          setResultWidth(out.width);
          setResultHeight(out.height);
          setCompletedMode((prev) => prev ?? 'remove_bg');
          setStage('done');
          return;
        }

        if (tool === 'mark_watermark') {
          operationSeq = ++refineSeqRef.current;
          pushUndoSnapshot();
          if (!manualWmMaskRef.current || manualWmMaskRef.current.length !== total) {
            manualWmMaskRef.current = new Uint8Array(total);
          }
          drawStrokeOnMask(manualWmMaskRef.current, w, h, points, sizePx, 1);
          setStage('removing_watermark');
          setProgressInfo({ label: 'Membersihkan area watermark...', percent: null });
          const wmOut = await removeWatermarksFromImage(
            cleanedBaseUrl ?? source.dataUrl,
            [],
            manualWmMaskRef.current
          );
          if (operationSeq !== refineSeqRef.current) return;
          manualWmMaskRef.current = null;
          setCleanedBaseUrl(wmOut.dataUrl);

          if (completedMode === 'both' && aiCutoutUrl) {
            const composed = await composeCutoutWithBrushAndFeather(
              wmOut.dataUrl,
              aiCutoutUrl,
              manualBgMaskRef.current,
              feather
            );
            if (operationSeq !== refineSeqRef.current) return;
            setResultUrl(composed.dataUrl);
            setResultWidth(composed.width);
            setResultHeight(composed.height);
          } else {
            setResultUrl(wmOut.dataUrl);
            setResultWidth(wmOut.width);
            setResultHeight(wmOut.height);
            setCompletedMode('remove_watermark');
          }
          setProgressInfo(null);
          setStage('done');
          showToast('Area watermark berhasil dibersihkan.');
        }
      } catch (err) {
        if (operationSeq !== refineSeqRef.current) return;
        const message = err instanceof Error ? err.message : 'Gagal memproses kuas.';
        setProgressInfo(null);
        setErrorMsg(message);
        setStage('error');
      }
    },
    [aiCutoutUrl, cleanedBaseUrl, completedMode, feather, pushUndoSnapshot, resultUrl, showToast, source]
  );

  const handlePreloadModel = async () => {
    if (isPreloadingModel) return;
    if (!isOnline) {
      showToast('Sambungkan internet sekali untuk mengunduh model AI offline.');
      return;
    }
    setIsPreloadingModel(true);
    setPreloadProgress({ label: 'Menyiapkan model offline...', percent: 0 });
    try {
      await preloadNeuralModel(cutoutQuality, (info) => setPreloadProgress(info));
      setCachedModels({
        fast: isModelMarkedCached('fast'),
        hq: isModelMarkedCached('hq'),
      });
      showToast(
        cutoutQuality === 'hq'
          ? 'Model AI Detail siap digunakan offline.'
          : 'Model AI Cepat siap digunakan offline.'
      );
    } catch {
      showToast('Gagal mengunduh model AI. Periksa koneksi lalu coba lagi.');
    } finally {
      setIsPreloadingModel(false);
      setPreloadProgress(null);
    }
  };

  const handleClearModelCache = async () => {
    await clearAiModelCache();
    setCachedModels({ fast: false, hq: false });
    showToast('Cache model AI dihapus dari perangkat.');
  };

  const handleDownload = async () => {
    if (!resultUrl || !source) return;
    setIsExporting(true);
    try {
      const effectiveBg =
        completedMode === 'remove_watermark' ? 'transparent' : bgColor;
      const exported = await exportNativeImageBlob(resultUrl, effectiveBg);
      const filename = sanitizeDownloadFilename(source.fileName);
      triggerBlobDownload(exported.blob, filename);
      showToast(`Tersimpan: ${exported.width} × ${exported.height} px`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal mengekspor gambar.';
      showToast(message);
    } finally {
      setIsExporting(false);
    }
  };

  const handleShare = async () => {
    if (!resultUrl || !source) return;
    setIsExporting(true);
    try {
      const effectiveBg =
        completedMode === 'remove_watermark' ? 'transparent' : bgColor;
      const exported = await exportNativeImageBlob(resultUrl, effectiveBg);
      const filename = sanitizeDownloadFilename(source.fileName);
      const shared = await shareImageBlob(exported.blob, filename, 'Hasil Edit BiBersih');
      if (!shared) {
        triggerBlobDownload(exported.blob, filename);
        showToast(`Tersimpan: ${exported.width} × ${exported.height} px`);
      }
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        showToast('Gagal membuka menu berbagi.');
      }
    } finally {
      setIsExporting(false);
    }
  };

  const handleReopenHistory = (item: LocalHistoryItem) => {
    resetResults();
    setSource({
      dataUrl: item.originalDataUrl,
      mimeType: item.originalDataUrl.startsWith('data:image/jpeg') ? 'image/jpeg' : 'image/png',
      width: item.width,
      height: item.height,
      fileSizeBytes: Math.round((item.originalDataUrl.length * 3) / 4),
      fileName: item.fileName,
    });
    setMode(item.mode);
    setBgColor(item.bgColor);
    setResultUrl(item.resultDataUrl);
    setResultWidth(item.width);
    setResultHeight(item.height);
    setCompletedMode(item.mode);
    setCleanedBaseUrl(item.mode === 'remove_watermark' ? item.resultDataUrl : item.originalDataUrl);
    setAiCutoutUrl(item.mode !== 'remove_watermark' ? item.resultDataUrl : null);
    setStage('done');
    setView('editor');
  };

  const isBusy =
    stage === 'preparing' ||
    stage === 'analyzing' ||
    stage === 'removing_bg' ||
    stage === 'removing_watermark';

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (view !== 'editor' || !source || isBusy) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, isBusy, source, view]);

  const hasTransparency = completedMode === 'remove_bg' || completedMode === 'both';
  const canShareFiles = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const nativeW = resultWidth || source?.width || 0;
  const nativeH = resultHeight || source?.height || 0;
  const currentModelCached = cachedModels[cutoutQuality];

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#111318]">
      {/* Hidden file inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          void handleFileChange(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          void handleFileChange(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Sticky 3-Zone Top Bar (safe-area aware for notched iOS/Android shells) */}
      <header className="sticky top-0 z-30 pt-safe bg-white/95 backdrop-blur-md border-b border-[#E6E8EC]">
        <div className="max-w-6xl mx-auto h-14 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <button
            type="button"
            onClick={() => setView('editor')}
            className="font-display text-lg font-bold tracking-tight text-[#111318] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1D4ED8] rounded"
          >
            BiBersih
          </button>

          {/* Zone 2: Clean single-line text nav (desktop) */}
          <nav
            aria-label="Navigasi utama"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {(
              [
                { id: 'editor', label: 'Editor' },
                { id: 'history', label: 'Riwayat' },
                { id: 'install', label: 'Instalasi' },
              ] as const
            ).map((tab) => {
              const active = view === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setView(tab.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active ? 'text-[#111318]' : 'text-[#5F6672] hover:text-[#111318]'
                  }`}
                >
                  {tab.label}
                  {active && (
                    <span className="absolute left-0 right-0 -bottom-[17px] h-[2px] bg-[#111318]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <PWAInstallButton onOpenInstallGuide={() => setView('install')} compact />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 pb-20 md:pb-8">
        {view === 'editor' && !source && (
          <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:pt-16 pb-6">
            <div className="max-w-2xl mx-auto text-center">
              <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-[#111318] leading-[1.12] text-balance">
                Hapus latar belakang dan watermark dalam sekali ketuk
              </h1>
              <p className="mt-4 text-sm sm:text-base text-[#5F6672] leading-relaxed max-w-xl mx-auto">
                Proses cepat langsung dari perangkat Android, iOS, atau desktop. Ganti latar ke
                warna solid secara instan dan unduh PNG resolusi tinggi tanpa distorsi.
              </p>
            </div>

            {/* Clean Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingFile(true);
              }}
              onDragLeave={() => setIsDraggingFile(false)}
              onDrop={handleDrop}
              className={`mt-9 max-w-2xl mx-auto rounded-2xl border border-dashed px-6 py-10 sm:py-12 text-center transition-colors ${
                isDraggingFile
                  ? 'border-[#1D4ED8] bg-[#1D4ED8]/[0.04]'
                  : 'border-[#CFD4DC] bg-[#F8F9FA]/70'
              }`}
            >
              <div className="mx-auto w-12 h-12 rounded-xl bg-white border border-[#E6E8EC] flex items-center justify-center text-[#111318]">
                <Upload className="w-5 h-5" aria-hidden="true" />
              </div>
              <p className="mt-4 font-display text-base font-medium text-[#111318]">
                Pilih foto untuk mulai membersihkan
              </p>
              <p className="mt-1 text-xs text-[#5F6672]">
                PNG, JPG, atau WEBP · Maksimal 12 MB
              </p>

              <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full sm:w-auto min-h-[46px] px-6 py-2.5 inline-flex items-center justify-center gap-2 rounded-lg bg-[#111318] text-white text-sm font-medium hover:bg-[#232730] active:scale-[0.98] transition-[background-color,transform] cursor-pointer"
                >
                  <FolderOpen className="w-4 h-4" aria-hidden="true" />
                  <span>Pilih dari Galeri</span>
                </button>

                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="w-full sm:w-auto min-h-[46px] px-5 py-2.5 inline-flex items-center justify-center gap-2 rounded-lg bg-white border border-[#E6E8EC] text-[#111318] text-sm font-medium hover:bg-[#F8F9FA] active:scale-[0.98] transition-[background-color,transform] cursor-pointer sm:hidden"
                >
                  <Camera className="w-4 h-4" aria-hidden="true" />
                  <span>Ambil Foto</span>
                </button>
              </div>
            </div>

            {/* Sample Photos Row */}
            <div className="mt-12 pt-8 border-t border-[#E6E8EC]">
              <p className="text-xs font-medium text-[#5F6672] mb-4">
                Atau coba langsung dengan contoh foto
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                {SAMPLE_PHOTOS.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => void handleSampleClick(sample)}
                    className="group text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] rounded-xl"
                  >
                    <div
                      className={`w-full overflow-hidden rounded-xl border border-[#E6E8EC] bg-[#F8F9FA] ${sample.aspectClass}`}
                    >
                      <img
                        src={sample.src}
                        alt={sample.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                      />
                    </div>
                    <p className="mt-2.5 text-sm font-medium text-[#111318]">{sample.title}</p>
                    <p className="text-xs text-[#5F6672]">{sample.caption}</p>
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {view === 'editor' && source && (
          <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left Canvas Column */}
              <div className="lg:col-span-7 xl:col-span-8 flex flex-col">
                <div className="relative">
                  <CompareCanvas
                    originalUrl={source.dataUrl}
                    resultUrl={resultUrl}
                    width={source.width}
                    height={source.height}
                    bgColor={hasTransparency ? bgColor : 'transparent'}
                    hasTransparency={hasTransparency}
                    brushTool={brushTool}
                    brushSize={brushSize}
                    showBrushSizePreview={isPreviewingBrushSize}
                    watermarkRegions={watermarkResult?.watermarkRegions ?? []}
                    onBrushStroke={(pts, tool, sz) => void handleBrushStroke(pts, tool, sz)}
                  />

                  {isBusy && (
                    <div className="absolute inset-0 z-20 rounded-xl bg-white/88 backdrop-blur-xs flex flex-col items-center justify-center p-6 text-center">
                      <Loader2 className="w-6 h-6 text-[#1D4ED8] animate-spin" aria-hidden="true" />
                      <p className="mt-3 font-display text-sm font-medium text-[#111318]">
                        {progressInfo?.label || STAGE_LABEL[stage]}
                      </p>
                      {progressInfo?.percent !== null && progressInfo?.percent !== undefined && (
                        <div className="mt-3 w-48 max-w-full">
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E6E8EC]">
                            <div
                              className="h-full rounded-full bg-[#1D4ED8] transition-[width] duration-150"
                              style={{ width: `${Math.max(4, Math.min(100, progressInfo.percent))}%` }}
                            />
                          </div>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => abortRef.current?.abort()}
                        className="mt-4 min-h-[38px] px-4 py-1.5 rounded-lg border border-[#E6E8EC] bg-white text-xs font-medium text-[#5F6672] hover:text-[#111318] transition-colors cursor-pointer"
                      >
                        Batalkan
                      </button>
                    </div>
                  )}
                </div>

                {/* Unboxed quiet metadata row */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5F6672]">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="truncate max-w-[180px] sm:max-w-xs font-medium text-[#111318]">
                      {source.fileName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums whitespace-nowrap">
                      {resultWidth || source.width}×{resultHeight || source.height}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums whitespace-nowrap">
                      {formatBytes(source.fileSizeBytes)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#111318] hover:text-[#1D4ED8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Ganti Foto</span>
                  </button>
                </div>

                {/* Instant solid background swatches when cutout is ready */}
                {resultUrl && hasTransparency && (
                  <div className="mt-5 pt-4 border-t border-[#E6E8EC]">
                    <div className="flex items-center justify-between gap-3 mb-2.5">
                      <span className="text-xs font-medium text-[#111318]">
                        Warna latar belakang
                      </span>
                      <span className="font-mono text-xs text-[#5F6672]">
                        {bgColor === 'transparent' ? 'Transparan' : bgColor.toUpperCase()}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      {BG_SWATCHES.map((swatch) => {
                        const active = bgColor === swatch.value;
                        const isTrans = swatch.value === 'transparent';
                        return (
                          <button
                            key={swatch.id}
                            type="button"
                            onClick={() => setBgColor(swatch.value)}
                            title={swatch.label}
                            aria-label={`Latar ${swatch.label}`}
                            className={`relative w-10 h-10 rounded-lg border transition-transform active:scale-95 cursor-pointer flex items-center justify-center ${
                              isTrans ? 'checkerboard-bg' : ''
                            } ${
                              active
                                ? 'border-[#1D4ED8] ring-2 ring-[#1D4ED8]/25'
                                : 'border-[#D5D9E0] hover:border-[#111318]/40'
                            }`}
                            style={!isTrans ? { backgroundColor: swatch.value } : undefined}
                          >
                            {active && (
                              <Check
                                className={`w-4 h-4 ${
                                  swatch.value === '#111318' || swatch.value === '#1D4ED8'
                                    ? 'text-white'
                                    : 'text-[#111318]'
                                }`}
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        );
                      })}

                      {/* Custom solid color picker */}
                      <label
                        className="relative w-10 h-10 rounded-lg border border-dashed border-[#CFD4DC] hover:border-[#111318] flex items-center justify-center cursor-pointer overflow-hidden"
                        title="Pilih warna kustom"
                      >
                        <input
                          type="color"
                          value={customHex}
                          onChange={(e) => {
                            setCustomHex(e.target.value);
                            setBgColor(e.target.value);
                          }}
                          className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                          aria-label="Warna latar kustom"
                        />
                        <span
                          className="w-6 h-6 rounded-sm border border-[#E6E8EC]"
                          style={{ backgroundColor: customHex }}
                        />
                      </label>
                    </div>
                  </div>
                )}

                {infoNote && (
                  <p className="mt-4 text-xs text-[#5F6672] leading-relaxed">{infoNote}</p>
                )}

                {errorMsg && (
                  <div className="mt-4 rounded-xl border border-red-200 bg-red-50/70 px-4 py-3 text-sm text-[#DC2626] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <span>{errorMsg}</span>
                    <button
                      type="button"
                      onClick={() => void runProcessing(mode !== 'remove_bg' && isOnline)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-white border border-red-200 text-xs font-medium text-[#111318] hover:bg-red-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Coba Lagi
                    </button>
                  </div>
                )}
              </div>

              {/* Right Control Column (flat hairline-divided, zero nested cards) */}
              <div className="lg:col-span-5 xl:col-span-4 flex flex-col gap-6 lg:border-l lg:border-[#E6E8EC] lg:pl-8">
                {/* Mode selector */}
                <div>
                  <label className="text-xs font-medium text-[#5F6672] block mb-2.5">
                    Pilih aksi otomatis
                  </label>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#F1F3F5]">
                    {EDIT_MODES.map((m) => {
                      const active = mode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setMode(m.id);
                            setErrorMsg(null);
                          }}
                          className={`min-h-[40px] px-2 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap truncate cursor-pointer ${
                            active
                              ? 'bg-white text-[#111318] shadow-xs'
                              : 'text-[#5F6672] hover:text-[#111318]'
                          }`}
                        >
                          {m.id === 'remove_watermark' ? 'Watermark' : m.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-2 text-xs text-[#5F6672] leading-relaxed">
                    {EDIT_MODES.find((m) => m.id === mode)?.desc}
                  </p>

                  {(mode === 'remove_bg' || mode === 'both') && (
                    <div className="mt-4">
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-medium text-[#111318]">Kualitas potongan</span>
                        <span className="text-[11px] text-[#5F6672]">
                          {cutoutQuality === 'hq' ? 'Tepi rambut halus' : 'Lebih cepat'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#F1F3F5]">
                        {(
                          [
                            { id: 'fast', label: 'Cepat' },
                            { id: 'hq', label: 'Detail' },
                          ] as const
                        ).map((q) => {
                          const active = cutoutQuality === q.id;
                          return (
                            <button
                              key={q.id}
                              type="button"
                              onClick={() => setCutoutQuality(q.id)}
                              className={`min-h-[36px] px-2 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                                active
                                  ? 'bg-white text-[#111318] shadow-xs'
                                  : 'text-[#5F6672] hover:text-[#111318]'
                              }`}
                            >
                              {q.label}
                            </button>
                          );
                        })}
                      </div>
                      <div className="mt-2.5">
                        {currentModelCached ? (
                          <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#15803D]">
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              Siap offline ({MODEL_SIZE_ESTIMATES[cutoutQuality]})
                            </span>
                          </p>
                        ) : (
                          <div className="space-y-1.5">
                            <button
                              type="button"
                              disabled={isPreloadingModel || isBusy}
                              onClick={() => void handlePreloadModel()}
                              className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[#E6E8EC] text-xs font-medium text-[#111318] inline-flex items-center justify-center gap-1.5 hover:bg-[#F8F9FA] disabled:opacity-50 transition-colors cursor-pointer"
                            >
                              {isPreloadingModel ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1D4ED8]" aria-hidden="true" />
                              ) : (
                                <CloudDownload className="w-3.5 h-3.5 text-[#1D4ED8]" aria-hidden="true" />
                              )}
                              <span>
                                {isPreloadingModel
                                  ? preloadProgress?.label || 'Mengunduh model...'
                                  : `Siapkan Offline (${MODEL_SIZE_ESTIMATES[cutoutQuality]})`}
                              </span>
                            </button>
                            {isPreloadingModel &&
                              preloadProgress?.percent !== null &&
                              preloadProgress?.percent !== undefined && (
                                <div className="h-1 w-full overflow-hidden rounded-full bg-[#E6E8EC]">
                                  <div
                                    className="h-full rounded-full bg-[#1D4ED8] transition-[width] duration-150"
                                    style={{
                                      width: `${Math.max(4, Math.min(100, preloadProgress.percent))}%`,
                                    }}
                                  />
                                </div>
                              )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="mt-4 flex flex-col gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void runProcessing(mode === 'remove_bg' ? false : isOnline)
                      }
                      className="w-full min-h-[46px] px-5 py-2.5 rounded-lg bg-[#111318] text-white text-sm font-medium hover:bg-[#232730] disabled:opacity-50 active:scale-[0.98] transition-[background-color,transform] cursor-pointer"
                    >
                      {isBusy
                        ? progressInfo?.label || STAGE_LABEL[stage]
                        : mode === 'remove_bg'
                          ? resultUrl
                            ? 'Potong Ulang'
                            : 'Hapus Latar'
                          : mode === 'remove_watermark'
                            ? isOnline
                              ? 'Deteksi & Hapus Watermark'
                              : 'Hapus Watermark (Kuas Lokal)'
                            : isOnline
                              ? 'Bersihkan Keduanya'
                              : 'Hapus Latar (Offline)'}
                    </button>

                    {mode === 'remove_watermark' && !resultUrl && isOnline && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void runProcessing(false)}
                        className="w-full min-h-[40px] px-4 py-2 rounded-lg text-xs font-medium text-[#5F6672] hover:text-[#111318] hover:bg-[#F8F9FA] transition-colors cursor-pointer"
                      >
                        Pakai kuas manual tanpa deteksi otomatis
                      </button>
                    )}
                  </div>
                </div>

                {/* Fine-tuning & manual brush controls */}
                <div className="border-t border-[#E6E8EC] pt-5">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h2 className="text-xs font-medium text-[#111318] flex items-center gap-1.5 min-w-0">
                      <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">Penyesuaian &amp; Kuas</span>
                    </h2>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={undoCount === 0 || isBusy}
                        onClick={handleUndo}
                        title="Urungkan (Ctrl+Z)"
                        aria-label={`Urungkan langkah terakhir (${undoCount} dari ${MAX_UNDO_STEPS})`}
                        className="min-h-[32px] px-2.5 py-1 rounded-md border border-[#E6E8EC] bg-white text-[11px] font-medium text-[#111318] inline-flex items-center gap-1 hover:bg-[#F8F9FA] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      >
                        <Undo2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Urungkan</span>
                        {undoCount > 0 && (
                          <span className="font-mono tabular-nums text-[#5F6672]">
                            {undoCount}/{MAX_UNDO_STEPS}
                          </span>
                        )}
                      </button>
                      {brushTool !== 'none' && (
                        <button
                          type="button"
                          onClick={() => setBrushTool('none')}
                          className="text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap cursor-pointer"
                        >
                          Selesai
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Non-destructive boundary smoothing slider */}
                  {(mode !== 'remove_watermark' || hasTransparency) && (
                    <div className="mb-4">
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="text-[#5F6672]">Haluskan tepi</span>
                        <span className="font-mono tabular-nums text-[#111318]">{feather} px</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={3}
                        step={1}
                        value={feather}
                        onPointerDown={() => {
                          featherSnapshotPendingRef.current = true;
                        }}
                        onPointerUp={() => {
                          featherSnapshotPendingRef.current = true;
                        }}
                        onPointerCancel={() => {
                          featherSnapshotPendingRef.current = true;
                        }}
                        onBlur={() => {
                          featherSnapshotPendingRef.current = true;
                        }}
                        onChange={(e) => handleFeatherChange(Number(e.target.value))}
                        className="w-full accent-[#1D4ED8] cursor-pointer"
                      />
                    </div>
                  )}

                  {/* Manual brush action buttons */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setBrushTool((t) => (t === 'erase_bg' ? 'none' : 'erase_bg'))
                      }
                      className={`min-h-[42px] px-3 py-2 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        brushTool === 'erase_bg'
                          ? 'border-[#DC2626] bg-red-50 text-[#DC2626]'
                          : 'border-[#E6E8EC] text-[#111318] hover:bg-[#F8F9FA]'
                      }`}
                    >
                      <Eraser className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Hapus Latar</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setBrushTool((t) => (t === 'restore_fg' ? 'none' : 'restore_fg'))
                      }
                      className={`min-h-[42px] px-3 py-2 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        brushTool === 'restore_fg'
                          ? 'border-[#15803D] bg-green-50 text-[#15803D]'
                          : 'border-[#E6E8EC] text-[#111318] hover:bg-[#F8F9FA]'
                      }`}
                    >
                      <Paintbrush className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Pulihkan Objek</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setBrushTool((t) => (t === 'mark_watermark' ? 'none' : 'mark_watermark'))
                      }
                      className={`col-span-2 min-h-[42px] px-3 py-2 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        brushTool === 'mark_watermark'
                          ? 'border-[#1D4ED8] bg-[#1D4ED8]/10 text-[#1D4ED8]'
                          : 'border-[#E6E8EC] text-[#111318] hover:bg-[#F8F9FA]'
                      }`}
                    >
                      <Eraser className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Kuas Hapus Watermark</span>
                    </button>
                  </div>

                  {brushTool !== 'none' && (
                    <div className="mt-3">
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="text-[#5F6672]">Ukuran kuas</span>
                        <span className="font-mono tabular-nums text-[#111318]">{brushSize} px</span>
                      </div>
                      <input
                        type="range"
                        min={12}
                        max={96}
                        value={brushSize}
                        onPointerDown={() => triggerBrushSizePreview(0)}
                        onPointerUp={() => triggerBrushSizePreview(650)}
                        onPointerCancel={() => setIsPreviewingBrushSize(false)}
                        onBlur={() => setIsPreviewingBrushSize(false)}
                        onChange={(e) => {
                          setBrushSize(Number(e.target.value));
                          triggerBrushSizePreview(900);
                        }}
                        className="w-full accent-[#1D4ED8] cursor-pointer"
                      />
                      <p className="mt-1.5 text-[11px] text-[#5F6672]">
                        Usap langsung pada foto untuk memperbaiki area yang dipilih.
                      </p>
                    </div>
                  )}
                </div>

                {/* Native-Resolution PNG Export */}
                <div className="border-t border-[#E6E8EC] pt-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#111318]">
                      Resolusi asli PNG
                    </span>
                    <span className="font-mono tabular-nums text-xs text-[#5F6672]">
                      {nativeW}×{nativeH} px
                    </span>
                  </div>

                  <div className="mt-3.5 flex flex-col gap-2">
                    <button
                      type="button"
                      disabled={!resultUrl || isExporting || isBusy}
                      onClick={() => void handleDownload()}
                      className="w-full min-h-[46px] px-5 py-2.5 rounded-lg bg-[#1D4ED8] text-white text-sm font-medium inline-flex items-center justify-center gap-2 hover:bg-[#1E40AF] disabled:bg-[#E6E8EC] disabled:text-[#8C939F] active:scale-[0.98] transition-[background-color,transform] cursor-pointer"
                    >
                      {isExporting ? (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Download className="w-4 h-4" aria-hidden="true" />
                      )}
                      <span>
                        {resultUrl ? 'Unduh PNG Resolusi Asli' : 'Proses foto dahulu'}
                      </span>
                    </button>

                    <div className="flex items-center gap-2">
                      {canShareFiles && resultUrl && (
                        <button
                          type="button"
                          disabled={isExporting}
                          onClick={() => void handleShare()}
                          className="flex-1 min-h-[42px] px-4 py-2 rounded-lg border border-[#E6E8EC] text-xs font-medium text-[#111318] inline-flex items-center justify-center gap-1.5 hover:bg-[#F8F9FA] transition-colors cursor-pointer"
                        >
                          <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Bagikan</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          resetResults();
                          setSource(null);
                        }}
                        className="flex-1 min-h-[42px] px-4 py-2 rounded-lg border border-[#E6E8EC] text-xs font-medium text-[#5F6672] inline-flex items-center justify-center gap-1.5 hover:text-[#111318] hover:bg-[#F8F9FA] transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Foto Baru</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {view === 'history' && (
          <HistoryView
            items={history}
            onReopen={handleReopenHistory}
            onDelete={(id) => {
              setHistory(deleteLocalHistoryItem(id));
              showToast('Item dihapus dari riwayat lokal.');
            }}
            onClearAll={() => {
              setHistory(clearLocalHistory());
              showToast('Semua riwayat lokal dibersihkan.');
            }}
            onGoToEditor={() => setView('editor')}
          />
        )}

        {view === 'install' && (
          <InstallGuideView onOpenPrivacy={() => setView('privacy')} />
        )}

        {view === 'privacy' && (
          <PrivacyView
            historyCount={history.length}
            cachedModels={cachedModels}
            onClearHistory={() => {
              setHistory(clearLocalHistory());
              showToast('Semua riwayat lokal dibersihkan.');
            }}
            onClearModelCache={handleClearModelCache}
            onBackToEditor={() => setView('editor')}
          />
        )}

        {/* Non-intrusive labeled Google AdSense slot (web only; hidden in native Capacitor shell) */}
        <AdBanner />
      </main>

      {/* Quiet Desktop Footer */}
      <footer className="hidden md:block border-t border-[#E6E8EC] bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex items-center justify-between gap-4 text-xs text-[#5F6672]">
          <span>© 2026 BiBersih</span>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setView('install')}
              className="hover:text-[#111318] transition-colors cursor-pointer"
            >
              Panduan Instalasi
            </button>
            <button
              type="button"
              onClick={() => setView('privacy')}
              className="hover:text-[#111318] transition-colors cursor-pointer"
            >
              Privasi &amp; Ketentuan
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile Thumb-Zone Bottom Tab Bar (56px compact <= 15% cap combined with 56px header) */}
      <nav
        aria-label="Navigasi bawah"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E6E8EC] pb-safe"
      >
        <div className="grid grid-cols-4 h-14">
          {(
            [
              { id: 'editor', label: 'Editor', Icon: ImageIcon },
              { id: 'history', label: 'Riwayat', Icon: History },
              { id: 'install', label: 'Instalasi', Icon: Smartphone },
              { id: 'privacy', label: 'Privasi', Icon: ShieldCheck },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = view === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setView(id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                  active ? 'text-[#111318]' : 'text-[#5F6672]'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2.2 : 1.8} aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Non-intrusive offline indicator */}
      <OfflineIndicator />

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 right-4 z-50 max-w-xs flex items-center gap-2.5 rounded-lg bg-[#111318] px-4 py-2.5 text-xs font-medium text-white shadow-lg"
        >
          <span className="flex-1">{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-white/70 hover:text-white cursor-pointer"
            aria-label="Tutup notifikasi"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
