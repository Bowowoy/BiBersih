import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MoveHorizontal } from 'lucide-react';
import type { BrushTool, WatermarkRegion } from '../types';

interface CompareCanvasProps {
  originalUrl: string;
  resultUrl: string | null;
  width: number;
  height: number;
  bgColor: string;
  hasTransparency: boolean;
  brushTool: BrushTool;
  brushSize: number;
  showBrushSizePreview?: boolean;
  watermarkRegions?: WatermarkRegion[];
  onBrushStroke?: (points: Array<{ x: number; y: number }>, tool: BrushTool, sizePx: number) => void;
  showOriginalOnly?: boolean;
}

export const CompareCanvas: React.FC<CompareCanvasProps> = ({
  originalUrl,
  resultUrl,
  width,
  height,
  bgColor,
  hasTransparency,
  brushTool,
  brushSize,
  showBrushSizePreview = false,
  watermarkRegions = [],
  onBrushStroke,
  showOriginalOnly = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [sliderPos, setSliderPos] = useState(50);
  const [isDraggingSlider, setIsDraggingSlider] = useState(false);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);
  const [displayScale, setDisplayScale] = useState(1);
  const isDrawingRef = useRef(false);
  const strokePointsRef = useRef<Array<{ x: number; y: number }>>([]);

  const showComparison = Boolean(resultUrl) && !showOriginalOnly && brushTool === 'none';

  useEffect(() => {
    // Clear live brush overlay when tool changes
    const canvas = overlayCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    if (brushTool === 'none') {
      setCursorPos(null);
    }
  }, [brushTool, resultUrl, originalUrl]);

  useEffect(() => {
    if (brushTool === 'none' || width <= 0) return;
    const el = containerRef.current;
    if (!el) return;

    const updateScale = () => {
      const target = overlayCanvasRef.current ?? el;
      const rect = target.getBoundingClientRect();
      if (rect.width > 0) {
        setDisplayScale(rect.width / width);
      }
    };

    updateScale();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateScale);
    ro.observe(el);
    return () => ro.disconnect();
  }, [brushTool, width, height]);

  const updateSliderFromClientX = useCallback((clientX: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSliderPos(Math.max(2, Math.min(98, pct)));
  }, []);

  const handleSliderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!showComparison) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingSlider(true);
    updateSliderFromClientX(e.clientX);
  };

  const handleSliderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingSlider || !showComparison) return;
    updateSliderFromClientX(e.clientX);
  };

  const handleSliderPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingSlider) return;
    setIsDraggingSlider(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if already released
    }
  };

  // Manual brush stroke mapping onto image pixel coordinates
  const getImageCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = ((e.clientX - rect.left) / rect.width) * width;
    const y = ((e.clientY - rect.top) / rect.height) * height;
    return { x, y };
  };

  const drawOverlayDot = (x: number, y: number, isFirst: boolean) => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const strokeColor =
      brushTool === 'erase_bg'
        ? 'rgba(220, 38, 38, 0.45)'
        : brushTool === 'restore_fg'
          ? 'rgba(22, 163, 74, 0.45)'
          : 'rgba(29, 78, 216, 0.45)';

    ctx.strokeStyle = strokeColor;
    ctx.fillStyle = strokeColor;
    ctx.lineWidth = brushSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const pts = strokePointsRef.current;
    if (isFirst || pts.length < 2) {
      ctx.beginPath();
      ctx.arc(x, y, brushSize / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const prev = pts[pts.length - 2];
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
  };

  const syncDisplayScale = useCallback(() => {
    const el = containerRef.current;
    const target = overlayCanvasRef.current ?? el;
    if (!target || width <= 0) return;
    const rect = target.getBoundingClientRect();
    if (rect.width > 0) {
      const next = rect.width / width;
      setDisplayScale((prev) => (Math.abs(prev - next) > 0.005 ? next : prev));
    }
  }, [width]);

  const updateCursorPreview = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const el = containerRef.current;
    if (!el) return;
    const elRect = el.getBoundingClientRect();
    setCursorPos({
      x: e.clientX - elRect.left,
      y: e.clientY - elRect.top,
    });
  };

  const handleBrushEnter = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (brushTool === 'none') return;
    syncDisplayScale();
    updateCursorPreview(e);
  };

  const handleBrushLeave = () => {
    if (!isDrawingRef.current) {
      setCursorPos(null);
    }
  };

  const handleBrushDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (brushTool === 'none' || !onBrushStroke) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    syncDisplayScale();
    updateCursorPreview(e);
    const pt = getImageCoords(e);
    if (!pt) return;
    isDrawingRef.current = true;
    strokePointsRef.current = [pt];
    drawOverlayDot(pt.x, pt.y, true);
  };

  const handleBrushMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (brushTool === 'none') return;
    updateCursorPreview(e);
    if (!isDrawingRef.current) return;
    const pt = getImageCoords(e);
    if (!pt) return;
    strokePointsRef.current.push(pt);
    drawOverlayDot(pt.x, pt.y, false);
  };

  const handleBrushUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    if (e.pointerType === 'touch') {
      setCursorPos(null);
    }
    const pts = strokePointsRef.current;
    strokePointsRef.current = [];
    if (pts.length > 0 && onBrushStroke) {
      onBrushStroke(pts, brushTool, brushSize);
    }
    const canvas = overlayCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
  };

  const isTransparentPreview = hasTransparency && bgColor === 'transparent';

  return (
    <div
      ref={containerRef}
      className={`relative w-full overflow-hidden rounded-xl border border-[#E6E8EC] select-none flex items-center justify-center ${
        isTransparentPreview ? 'checkerboard-bg' : 'bg-[#F8F9FA]'
      } ${showComparison ? 'touch-none cursor-ew-resize' : ''}`}
      style={{
        aspectRatio: width > 0 && height > 0 ? `${width} / ${height}` : '4 / 3',
        maxHeight: '62vh',
        backgroundColor: !isTransparentPreview && resultUrl ? bgColor : undefined,
      }}
      onPointerDown={showComparison ? handleSliderPointerDown : undefined}
      onPointerMove={showComparison ? handleSliderPointerMove : undefined}
      onPointerUp={showComparison ? handleSliderPointerUp : undefined}
      onPointerCancel={showComparison ? handleSliderPointerUp : undefined}
    >
      {/* Result layer (or original when not yet processed) */}
      <img
        src={showOriginalOnly ? originalUrl : resultUrl ?? originalUrl}
        alt={resultUrl && !showOriginalOnly ? 'Hasil edit foto BiBersih' : 'Pratinjau foto asli'}
        referrerPolicy="no-referrer"
        draggable={false}
        className="w-full h-full object-contain pointer-events-none"
      />

      {/* Watermark region preview hints before removal */}
      {!resultUrl &&
        watermarkRegions.map((region, idx) => (
          <div
            key={`${region.label}-${idx}`}
            className="absolute border border-dashed border-[#1D4ED8] bg-[#1D4ED8]/10 pointer-events-none"
            style={{
              top: `${region.ymin / 10}%`,
              left: `${region.xmin / 10}%`,
              height: `${Math.max(1.5, (region.ymax - region.ymin) / 10)}%`,
              width: `${Math.max(1.5, (region.xmax - region.xmin) / 10)}%`,
            }}
          />
        ))}

      {/* Before layer clipped by slider */}
      {showComparison && (
        <>
          <div
            className="absolute inset-0 overflow-hidden pointer-events-none bg-[#F8F9FA]"
            style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
          >
            <img
              src={originalUrl}
              alt="Foto sebelum diedit"
              referrerPolicy="no-referrer"
              draggable={false}
              className="w-full h-full object-contain"
            />
          </div>

          {/* Crisp vertical divider handle */}
          <div
            className="absolute top-0 bottom-0 w-px bg-white shadow-[0_0_0_1px_rgba(17,19,24,0.28)] pointer-events-none"
            style={{ left: `${sliderPos}%`, transform: 'translateX(-0.5px)' }}
          >
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white text-[#111318] border border-[#E6E8EC] shadow-md flex items-center justify-center">
              <MoveHorizontal className="w-4 h-4" aria-hidden="true" />
            </div>
          </div>

          {/* Quiet comparison labels */}
          <span className="absolute top-3 left-3 text-[11px] font-medium px-2 py-1 rounded-md bg-[#111318]/70 text-white pointer-events-none">
            Asli
          </span>
          <span className="absolute top-3 right-3 text-[11px] font-medium px-2 py-1 rounded-md bg-[#111318]/70 text-white pointer-events-none">
            Sesudah
          </span>
        </>
      )}

      {/* Manual brush canvas overlay + live circular preview */}
      {brushTool !== 'none' && (
        <>
          <canvas
            ref={overlayCanvasRef}
            width={width}
            height={height}
            onPointerEnter={handleBrushEnter}
            onPointerLeave={handleBrushLeave}
            onPointerDown={handleBrushDown}
            onPointerMove={handleBrushMove}
            onPointerUp={handleBrushUp}
            onPointerCancel={handleBrushUp}
            className="absolute inset-0 w-full h-full touch-none cursor-none"
          />

          {(cursorPos || showBrushSizePreview) && (() => {
            const diameterPx = Math.max(8, Math.round(brushSize * displayScale));
            const colors =
              brushTool === 'erase_bg'
                ? { border: '#DC2626', bg: 'rgba(220, 38, 38, 0.14)' }
                : brushTool === 'restore_fg'
                  ? { border: '#15803D', bg: 'rgba(21, 128, 61, 0.14)' }
                  : { border: '#1D4ED8', bg: 'rgba(29, 78, 216, 0.14)' };
            const posStyle = cursorPos
              ? { left: `${cursorPos.x}px`, top: `${cursorPos.y}px` }
              : { left: '50%', top: '50%' };

            return (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded-full flex items-center justify-center"
                style={{
                  ...posStyle,
                  width: `${diameterPx}px`,
                  height: `${diameterPx}px`,
                  border: `1.5px solid ${colors.border}`,
                  backgroundColor: colors.bg,
                  boxShadow:
                    '0 0 0 1.5px rgba(255, 255, 255, 0.92), inset 0 0 0 1px rgba(255, 255, 255, 0.45)',
                }}
              >
                <span
                  className="w-1 h-1 rounded-full"
                  style={{ backgroundColor: colors.border }}
                />
              </div>
            );
          })()}
        </>
      )}
    </div>
  );
};
