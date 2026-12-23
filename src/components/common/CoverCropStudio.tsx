import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Crop,
  Maximize2,
  Minimize2,
  Move,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Crosshair,
} from 'lucide-react';
import { CoverFocusY } from '../../types/story';
import { withBasePath } from '../../utils/assetUrl';
import {
  CoverCropTarget,
  NormalizedCropRect,
  TARGET_RATIO_1_1,
  TARGET_RATIO_235,
  WECHAT_MIN_CROP_1_1_PX,
  WECHAT_MIN_CROP_235_PX,
  buildDefaultCropRect,
  clampCropRect,
  focusYToObjectPositionClass,
  formatCropRect,
  getCropZoom,
  getCroppedImgStyle,
  getCroppedPixelSize,
  getMaxCropBoxSize,
  parseCropRect,
  reconcileCropRectForRatio,
  syncCropCenterToTarget,
  zoomCropRect,
} from '../../utils/coverCrop';

interface CroppedCoverPreviewProps {
  imageUrl: string;
  alt: string;
  cropStr?: string;
  focusY?: CoverFocusY;
  className?: string;
}

/**
 * Renders a cover image inside an aspect-ratio container (`aspect-[2.35/1]` or `aspect-square`)
 * using exact custom crop coordinates when present, falling back to `object-cover` + `focusY`.
 */
export const CroppedCoverPreview: React.FC<CroppedCoverPreviewProps> = ({
  imageUrl,
  alt,
  cropStr,
  focusY = 'center',
  className = '',
}) => {
  const cropStyle = useMemo(() => getCroppedImgStyle(cropStr), [cropStr]);
  if (cropStyle) {
    return (
      <img
        src={withBasePath(imageUrl)}
        alt={alt}
        draggable={false}
        style={cropStyle}
        className={`select-none pointer-events-none ${className}`}
      />
    );
  }
  return (
    <img
      src={withBasePath(imageUrl)}
      alt={alt}
      draggable={false}
      className={`w-full h-full object-cover select-none ${focusYToObjectPositionClass(focusY)} ${className}`}
    />
  );
};

interface CoverCropStudioProps {
  imageUrl: string;
  title?: string;
  picCrop235_1?: string;
  picCrop1_1?: string;
  focusY?: CoverFocusY;
  defaultExpanded?: boolean;
  compact?: boolean;
  onChange: (next: {
    picCrop235_1: string;
    picCrop1_1: string;
    coverFocusY: CoverFocusY;
    coverCropSourceUrl: string;
  }) => void;
}

type DragMode =
  | { type: 'move'; startX: number; startY: number; origin: NormalizedCropRect }
  | { type: 'resize'; corner: 'nw' | 'ne' | 'sw' | 'se'; startX: number; startY: number; origin: NormalizedCropRect };

function inferFocusYFromRect(rect: NormalizedCropRect): CoverFocusY {
  const cy = (rect.y1 + rect.y2) / 2;
  if (cy < 0.36) return 'top';
  if (cy > 0.64) return 'bottom';
  return 'center';
}

export const CoverCropStudio: React.FC<CoverCropStudioProps> = ({
  imageUrl,
  title,
  picCrop235_1,
  picCrop1_1,
  focusY = 'center',
  defaultExpanded = false,
  compact = false,
  onChange,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [activeTarget, setActiveTarget] = useState<CoverCropTarget>('235_1');
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 1600, h: 900 });
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragMode | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Immediately probe the real cover image dimensions on mount / imageUrl change
  // so aspect ratio calculations never rely on a placeholder before expanding the editor.
  useEffect(() => {
    if (!imageUrl) return;
    let cancelled = false;
    const probe = new Image();
    probe.onload = () => {
      if (!cancelled && probe.naturalWidth > 0 && probe.naturalHeight > 0) {
        setNaturalSize({ w: probe.naturalWidth, h: probe.naturalHeight });
      }
    };
    probe.src = withBasePath(imageUrl);
    return () => {
      cancelled = true;
    };
  }, [imageUrl]);

  const srcRatio = naturalSize.w / Math.max(1, naturalSize.h);

  const rect235 = useMemo(() => {
    const parsed = parseCropRect(picCrop235_1);
    if (parsed) return reconcileCropRectForRatio(parsed, srcRatio, TARGET_RATIO_235);
    return buildDefaultCropRect(srcRatio, TARGET_RATIO_235, focusY, 1);
  }, [picCrop235_1, srcRatio, focusY]);

  const rect11 = useMemo(() => {
    const parsed = parseCropRect(picCrop1_1);
    if (parsed) return reconcileCropRectForRatio(parsed, srcRatio, TARGET_RATIO_1_1);
    return buildDefaultCropRect(srcRatio, TARGET_RATIO_1_1, focusY, 1);
  }, [picCrop1_1, srcRatio, focusY]);

  const activeRect = activeTarget === '235_1' ? rect235 : rect11;
  const activeRatio = activeTarget === '235_1' ? TARGET_RATIO_235 : TARGET_RATIO_1_1;
  const activeZoom = useMemo(
    () => getCropZoom(activeRect, srcRatio, activeRatio),
    [activeRect, srcRatio, activeRatio]
  );

  // Local smooth rect while actively dragging so UI updates at 60fps
  const [liveRect, setLiveRect] = useState<NormalizedCropRect | null>(null);
  const displayRect = liveRect || activeRect;
  const display235Str =
    liveRect && activeTarget === '235_1'
      ? formatCropRect(liveRect)
      : picCrop235_1 || formatCropRect(rect235);
  const display11Str =
    liveRect && activeTarget === '1_1'
      ? formatCropRect(liveRect)
      : picCrop1_1 || formatCropRect(rect11);

  useEffect(() => {
    setLiveRect(null);
  }, [imageUrl, activeTarget]);

  const emitRects = (next235: NormalizedCropRect, next11: NormalizedCropRect) => {
    onChange({
      picCrop235_1: formatCropRect(next235),
      picCrop1_1: formatCropRect(next11),
      coverFocusY: inferFocusYFromRect(next235),
      coverCropSourceUrl: imageUrl,
    });
  };

  const commitActiveRect = (next: NormalizedCropRect) => {
    const clamped = clampCropRect(next, srcRatio, activeRatio);
    if (activeTarget === '235_1') {
      emitRects(clamped, rect11);
    } else {
      emitRects(rect235, clamped);
    }
  };

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
    }
  };

  const handleApplyPreset = (preset: 'center' | 'top' | 'bottom' | 'left' | 'right') => {
    const next = buildDefaultCropRect(srcRatio, activeRatio, preset, activeZoom);
    commitActiveRect(next);
  };

  const handleResetAll = () => {
    const def235 = buildDefaultCropRect(srcRatio, TARGET_RATIO_235, 'center', 1);
    const def11 = buildDefaultCropRect(srcRatio, TARGET_RATIO_1_1, 'center', 1);
    emitRects(def235, def11);
  };

  const handleSyncOtherCenter = () => {
    if (activeTarget === '235_1') {
      const next11 = syncCropCenterToTarget(rect235, srcRatio, TARGET_RATIO_1_1, getCropZoom(rect11, srcRatio, TARGET_RATIO_1_1));
      emitRects(rect235, next11);
    } else {
      const next235 = syncCropCenterToTarget(rect11, srcRatio, TARGET_RATIO_235, getCropZoom(rect235, srcRatio, TARGET_RATIO_235));
      emitRects(next235, rect11);
    }
  };

  const handleZoomChange = (nextZoom: number) => {
    const zoomed = zoomCropRect(activeRect, nextZoom, srcRatio, activeRatio);
    commitActiveRect(zoomed);
  };

  const handleStageBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isDragging || !stageRef.current) return;
    if (e.target !== e.currentTarget) return;
    const bounds = stageRef.current.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    const clickX = (e.clientX - bounds.left) / bounds.width;
    const clickY = (e.clientY - bounds.top) / bounds.height;
    const w = activeRect.x2 - activeRect.x1;
    const h = activeRect.y2 - activeRect.y1;
    const next = clampCropRect(
      {
        x1: clickX - w / 2,
        y1: clickY - h / 2,
        x2: clickX + w / 2,
        y2: clickY + h / 2,
      },
      srcRatio,
      activeRatio
    );
    commitActiveRect(next);
  };

  const startMove = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      type: 'move',
      startX: e.clientX,
      startY: e.clientY,
      origin: { ...activeRect },
    };
    setIsDragging(true);
    setLiveRect({ ...activeRect });
  };

  const startResize = (
    corner: 'nw' | 'ne' | 'sw' | 'se',
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      type: 'resize',
      corner,
      startX: e.clientX,
      startY: e.clientY,
      origin: { ...activeRect },
    };
    setIsDragging(true);
    setLiveRect({ ...activeRect });
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    const stage = stageRef.current;
    if (!drag || !stage) return;

    const bounds = stage.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;

    const dx = (e.clientX - drag.startX) / bounds.width;
    const dy = (e.clientY - drag.startY) / bounds.height;

    if (drag.type === 'move') {
      const w = drag.origin.x2 - drag.origin.x1;
      const h = drag.origin.y2 - drag.origin.y1;
      const x1 = Math.max(0, Math.min(1 - w, drag.origin.x1 + dx));
      const y1 = Math.max(0, Math.min(1 - h, drag.origin.y1 + dy));
      setLiveRect({ x1, y1, x2: x1 + w, y2: y1 + h });
      return;
    }

    // Corner resize: keep opposite corner anchored while preserving exact target aspect ratio
    const { maxW, maxH } = getMaxCropBoxSize(srcRatio, activeRatio);
    const minW = maxW / 4;
    const o = drag.origin;
    const origW = o.x2 - o.x1;

    // Anchor point is the opposite corner
    const anchorX = drag.corner === 'nw' || drag.corner === 'sw' ? o.x2 : o.x1;
    const anchorY = drag.corner === 'nw' || drag.corner === 'ne' ? o.y2 : o.y1;

    // Raw proposed width from horizontal drag (falling back to vertical scale if vertical moved more)
    const dirX = drag.corner === 'ne' || drag.corner === 'se' ? 1 : -1;
    const dirY = drag.corner === 'sw' || drag.corner === 'se' ? 1 : -1;
    const deltaFromX = dx * dirX;
    const deltaFromY = (dy * dirY) * (maxW / maxH);
    const chosenDelta = Math.abs(deltaFromX) >= Math.abs(deltaFromY) ? deltaFromX : deltaFromY;

    let nextW = Math.max(minW, Math.min(maxW, origW + chosenDelta));
    let nextH = nextW * (maxH / maxW);

    // Constrain so the anchored box never overflows [0, 1]
    const availW = dirX > 0 ? 1 - anchorX : anchorX;
    const availH = dirY > 0 ? 1 - anchorY : anchorY;
    const maxScale = Math.min(availW / nextW, availH / nextH, 1);
    nextW *= maxScale;
    nextH *= maxScale;

    if (nextW < minW) {
      nextW = minW;
      nextH = minW * (maxH / maxW);
    }

    const x1 = dirX > 0 ? anchorX : anchorX - nextW;
    const y1 = dirY > 0 ? anchorY : anchorY - nextH;
    setLiveRect(
      clampCropRect({ x1, y1, x2: x1 + nextW, y2: y1 + nextH }, srcRatio, activeRatio)
    );
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const finalRect = liveRect || activeRect;
    dragRef.current = null;
    setIsDragging(false);
    setLiveRect(null);
    commitActiveRect(finalRect);
  };

  const boxLeftPct = displayRect.x1 * 100;
  const boxTopPct = displayRect.y1 * 100;
  const boxWidthPct = (displayRect.x2 - displayRect.x1) * 100;
  const boxHeightPct = (displayRect.y2 - displayRect.y1) * 100;

  return (
    <div className="space-y-3">
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setActiveTarget('235_1');
              setExpanded(true);
            }}
            className={`px-2.5 py-1 text-xs rounded-md border font-medium transition-colors ${
              expanded && activeTarget === '235_1'
                ? 'bg-amber-600 text-white border-amber-600'
                : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-amber-500'
            }`}
          >
            2.35:1 头条裁剪
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTarget('1_1');
              setExpanded(true);
            }}
            className={`px-2.5 py-1 text-xs rounded-md border font-medium transition-colors ${
              expanded && activeTarget === '1_1'
                ? 'bg-amber-600 text-white border-amber-600'
                : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-amber-500'
            }`}
          >
            1:1 转发方图裁剪
          </button>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 hover:border-amber-500 transition-colors"
        >
          {expanded ? (
            <>
              <Minimize2 className="w-3.5 h-3.5" />
              <span>收起裁剪框</span>
            </>
          ) : (
            <>
              <Crop className="w-3.5 h-3.5 text-amber-600" />
              <span>自由拖动裁剪</span>
            </>
          )}
        </button>
      </div>

      {/* Interactive Drag & Zoom Stage */}
      {expanded && (
        <div className="rounded-xl border border-amber-200/80 dark:border-amber-900/60 bg-stone-950/95 p-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-300">
            <span className="inline-flex items-center gap-1.5">
              <Move className="w-3.5 h-3.5 text-amber-400" />
              <span>
                拖动取景框自由选区，拖动四角可缩放（当前：
                <strong className="text-amber-300">
                  {activeTarget === '235_1' ? '2.35:1 订阅号头条' : '1:1 聊天转发方图'}
                </strong>
                ）
              </span>
            </span>
            <span className="font-mono text-stone-400 tabular-nums">
              {(() => {
                const px = getCroppedPixelSize(displayRect, naturalSize.w, naturalSize.h);
                const minReq = activeTarget === '235_1' ? WECHAT_MIN_CROP_235_PX : WECHAT_MIN_CROP_1_1_PX;
                const willUpscale = px.width < minReq.width || px.height < minReq.height;
                return (
                  <>
                    缩放 {activeZoom.toFixed(2)}× · 裁切区 {px.width}×{px.height}
                    {willUpscale ? '（推送时自动高清适配）' : ''}
                  </>
                );
              })()}
            </span>
          </div>

          {/* Full Original Image + Draggable Aspect-Locked Frame */}
          <div className="flex justify-center">
            <div
              ref={stageRef}
              onClick={handleStageBackdropClick}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="relative inline-block max-w-full overflow-hidden rounded-lg select-none touch-none bg-stone-900 cursor-crosshair"
            >
              <img
                src={withBasePath(imageUrl)}
                alt="封面原图裁剪画布"
                draggable={false}
                onLoad={handleImageLoad}
                className={`block max-w-full w-auto object-contain select-none pointer-events-none ${
                  compact ? 'max-h-[240px]' : 'max-h-[320px]'
                }`}
              />

              {/* Dimmed overlay outside the active crop frame (4 surrounding masks) */}
              <div
                className="absolute inset-x-0 top-0 bg-black/60 pointer-events-none"
                style={{ height: `${boxTopPct}%` }}
              />
              <div
                className="absolute inset-x-0 bottom-0 bg-black/60 pointer-events-none"
                style={{ height: `${Math.max(0, 100 - boxTopPct - boxHeightPct)}%` }}
              />
              <div
                className="absolute left-0 bg-black/60 pointer-events-none"
                style={{
                  top: `${boxTopPct}%`,
                  height: `${boxHeightPct}%`,
                  width: `${boxLeftPct}%`,
                }}
              />
              <div
                className="absolute right-0 bg-black/60 pointer-events-none"
                style={{
                  top: `${boxTopPct}%`,
                  height: `${boxHeightPct}%`,
                  width: `${Math.max(0, 100 - boxLeftPct - boxWidthPct)}%`,
                }}
              />

              {/* Active Draggable Crop Box */}
              <div
                onPointerDown={startMove}
                style={{
                  left: `${boxLeftPct}%`,
                  top: `${boxTopPct}%`,
                  width: `${boxWidthPct}%`,
                  height: `${boxHeightPct}%`,
                }}
                className={`absolute border-2 border-amber-400 shadow-[0_0_0_1px_rgba(0,0,0,0.45)] ${
                  isDragging ? 'cursor-grabbing' : 'cursor-grab'
                }`}
              >
                {/* Rule-of-thirds guide lines */}
                <div className="absolute inset-0 pointer-events-none">
                  <div className="absolute inset-y-0 left-1/3 w-px bg-white/35" />
                  <div className="absolute inset-y-0 left-2/3 w-px bg-white/35" />
                  <div className="absolute inset-x-0 top-1/3 h-px bg-white/35" />
                  <div className="absolute inset-x-0 top-2/3 h-px bg-white/35" />
                </div>

                {/* Ratio badge */}
                <div className="absolute top-1 left-1.5 px-1.5 py-0.5 rounded bg-black/65 text-[10px] font-mono text-amber-300 pointer-events-none">
                  {activeTarget === '235_1' ? '2.35:1' : '1:1'}
                </div>

                {/* 4 Corner Resize Handles */}
                {(
                  [
                    { corner: 'nw', pos: '-top-1.5 -left-1.5 cursor-nwse-resize' },
                    { corner: 'ne', pos: '-top-1.5 -right-1.5 cursor-nesw-resize' },
                    { corner: 'sw', pos: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
                    { corner: 'se', pos: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
                  ] as const
                ).map((h) => (
                  <button
                    key={h.corner}
                    type="button"
                    aria-label={`缩放裁剪框 ${h.corner}`}
                    onPointerDown={(e) => startResize(h.corner, e)}
                    className={`absolute ${h.pos} w-3.5 h-3.5 rounded-full bg-amber-400 border-2 border-stone-950 shadow-sm hover:scale-125 transition-transform`}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Zoom Slider & Quick Shortcuts */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1 border-t border-stone-800">
            <div className="flex items-center gap-2 min-w-[180px] flex-1 max-w-xs">
              <button
                type="button"
                onClick={() => handleZoomChange(activeZoom - 0.15)}
                className="p-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-200"
                title="缩小"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <input
                type="range"
                min={1}
                max={3}
                step={0.05}
                value={Number(activeZoom.toFixed(2))}
                onChange={(e) => handleZoomChange(Number(e.target.value))}
                className="flex-1 accent-amber-500 h-1.5 cursor-pointer"
              />
              <button
                type="button"
                onClick={() => handleZoomChange(activeZoom + 0.15)}
                className="p-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-200"
                title="放大"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'top', label: '偏上' },
                  { id: 'center', label: '居中' },
                  { id: 'bottom', label: '偏下' },
                  { id: 'left', label: '偏左' },
                  { id: 'right', label: '偏右' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleApplyPreset(p.id)}
                  className="px-2 py-0.5 rounded bg-stone-800 hover:bg-stone-700 text-[11px] text-stone-200 transition-colors"
                >
                  {p.label}
                </button>
              ))}
              <button
                type="button"
                onClick={handleSyncOtherCenter}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-900/50 hover:bg-amber-800/60 border border-amber-700/60 text-[11px] text-amber-200 transition-colors"
                title="将另一比例的裁剪框中心同步到当前焦点"
              >
                <Crosshair className="w-3 h-3" />
                <span>同步焦点到{activeTarget === '235_1' ? '1:1' : '2.35:1'}</span>
              </button>
              <button
                type="button"
                onClick={handleResetAll}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-800 hover:bg-stone-700 text-[11px] text-stone-300 transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>重置</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dual-Ratio Live Previews (Click either card to focus its crop box) */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
        <div className="sm:col-span-8 space-y-1">
          <button
            type="button"
            onClick={() => {
              setActiveTarget('235_1');
              setExpanded(true);
            }}
            className={`group relative block w-full aspect-[2.35/1] rounded-lg overflow-hidden border text-left transition-all bg-stone-100 dark:bg-stone-800 ${
              expanded && activeTarget === '235_1'
                ? 'border-amber-500 ring-2 ring-amber-500/25'
                : 'border-stone-200 dark:border-stone-700 hover:border-amber-500'
            }`}
          >
            <CroppedCoverPreview
              imageUrl={imageUrl}
              alt="2.35:1 头条封面预览"
              cropStr={display235Str}
              focusY={focusY}
            />
            {title && (
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent px-3 py-2 pointer-events-none">
                <p className="text-white text-xs font-medium line-clamp-1">{title}</p>
              </div>
            )}
            <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/55 text-[10px] text-white opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-1">
              <Maximize2 className="w-2.5 h-2.5" />
              点此调 2.35:1
            </span>
          </button>
          <p className="text-[11px] text-stone-500 dark:text-stone-400">
            订阅号头条封面 (2.35:1) · 推送自动写入 pic_crop_235_1
          </p>
        </div>

        <div className="sm:col-span-4 space-y-1">
          <button
            type="button"
            onClick={() => {
              setActiveTarget('1_1');
              setExpanded(true);
            }}
            className={`group relative block w-24 h-24 rounded-lg overflow-hidden border text-left transition-all bg-stone-100 dark:bg-stone-800 ${
              expanded && activeTarget === '1_1'
                ? 'border-amber-500 ring-2 ring-amber-500/25'
                : 'border-stone-200 dark:border-stone-700 hover:border-amber-500'
            }`}
          >
            <CroppedCoverPreview
              imageUrl={imageUrl}
              alt="1:1 聊天转发封面预览"
              cropStr={display11Str}
              focusY={focusY}
            />
            <span className="absolute bottom-1 inset-x-1 px-1 py-0.5 rounded bg-black/60 text-[9px] text-center text-white opacity-0 group-hover:opacity-100 transition-opacity">
              点此调 1:1
            </span>
          </button>
          <p className="text-[11px] text-stone-500 dark:text-stone-400">
            转发 / 次条方图 (1:1) · pic_crop_1_1
          </p>
        </div>
      </div>
    </div>
  );
};
