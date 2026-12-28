export type EditMode = 'remove_bg' | 'remove_watermark' | 'both';

export type CutoutQuality = 'fast' | 'hq';

export type AppView = 'editor' | 'history' | 'install' | 'privacy';

export type BrushTool = 'none' | 'erase_bg' | 'restore_fg' | 'mark_watermark';

export type ProcessingStage =
  | 'idle'
  | 'preparing'
  | 'analyzing'
  | 'removing_bg'
  | 'removing_watermark'
  | 'done'
  | 'error';

export interface NormalizedBox {
  ymin: number;
  xmin: number;
  ymax: number;
  xmax: number;
}

export interface WatermarkRegion extends NormalizedBox {
  label: string;
  polarity: 'light' | 'dark' | 'mixed';
}

export interface WatermarkDetectionResult {
  hasWatermark: boolean;
  summary: string;
  watermarkRegions: WatermarkRegion[];
}

export interface SourceImage {
  dataUrl: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  width: number;
  height: number;
  fileSizeBytes: number;
  fileName: string;
}

export interface LocalHistoryItem {
  id: string;
  fileName: string;
  mode: EditMode;
  bgColor: string;
  width: number;
  height: number;
  resultDataUrl: string;
  originalDataUrl: string;
  createdAt: number;
}

export interface SamplePhoto {
  id: string;
  title: string;
  caption: string;
  src: string;
  defaultMode: EditMode;
  aspectClass: string;
}

export interface BgSwatch {
  id: string;
  label: string;
  value: string; // 'transparent' or hex
}
