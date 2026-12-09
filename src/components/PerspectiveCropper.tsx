import React, { useEffect, useId, useRef, useState } from 'react';
import { Point2D, QuadCorners } from '../types';

interface PerspectiveCropperProps {
  imageSrc: string;
  corners: QuadCorners;
  onChange: (next: QuadCorners) => void;
  edgeSource?: 'ai' | 'local' | 'manual';
  maxHeightClass?: string;
}

type DragTarget =
  | { type: 'corner'; idx: number }
  | { type: 'edge'; idxA: number; idxB: number; startPointer: Point2D; startCorners: QuadCorners };

const EDGE_PAIRS: [number, number][] = [
  [0, 1], // top
  [1, 2], // right
  [2, 3], // bottom
  [3, 0], // left
];

function clampPt(val: number): number {
  return Math.max(0.005, Math.min(0.995, val));
}

export const PerspectiveCropper: React.FC<PerspectiveCropperProps> = ({
  imageSrc,
  corners,
  onChange,
  edgeSource,
  maxHeightClass = 'max-h-[56vh]',
}) => {
  const maskId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImgRef = useRef<HTMLImageElement | null>(null);

  const [dragTarget, setDragTarget] = useState<DragTarget | null>(null);
  const [loupePoint, setLoupePoint] = useState<Point2D | null>(null);

  useEffect(() => {
    let active = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (active) loadedImgRef.current = img;
    };
    img.src = imageSrc;
    return () => {
      active = false;
    };
  }, [imageSrc]);

  // Render magnified loupe around the currently dragged point
  useEffect(() => {
    const canvas = loupeCanvasRef.current;
    const img = loadedImgRef.current;
    if (!canvas || !img || !loupePoint) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = canvas.width;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, size, size);

    const sampleSpan = Math.min(img.naturalWidth, img.naturalHeight) * 0.16;
    const cx = loupePoint.x * img.naturalWidth;
    const cy = loupePoint.y * img.naturalHeight;
    const sx = cx - sampleSpan / 2;
    const sy = cy - sampleSpan / 2;

    ctx.drawImage(img, sx, sy, sampleSpan, sampleSpan, 0, 0, size, size);

    // Crosshair reticle
    const mid = size / 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mid - 14, mid);
    ctx.lineTo(mid + 14, mid);
    ctx.moveTo(mid, mid - 14);
    ctx.lineTo(mid, mid + 14);
    ctx.stroke();

    ctx.strokeStyle = '#14b8a6';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(mid, mid, 6, 0, Math.PI * 2);
    ctx.stroke();
  }, [loupePoint]);

  const toNormalized = (clientX: number, clientY: number): Point2D | null => {
    const el = containerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return {
      x: clampPt((clientX - rect.left) / Math.max(1, rect.width)),
      y: clampPt((clientY - rect.top) / Math.max(1, rect.height)),
    };
  };

  const handleCornerDown = (e: React.PointerEvent, idx: number) => {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragTarget({ type: 'corner', idx });
    const pt = toNormalized(e.clientX, e.clientY);
    if (pt) {
      setLoupePoint(pt);
      const next: QuadCorners = [...corners] as QuadCorners;
      next[idx] = pt;
      onChange(next);
    }
  };

  const handleCornerMove = (e: React.PointerEvent, idx: number) => {
    if (!dragTarget || dragTarget.type !== 'corner' || dragTarget.idx !== idx) return;
    const pt = toNormalized(e.clientX, e.clientY);
    if (!pt) return;
    setLoupePoint(pt);
    const next: QuadCorners = [...corners] as QuadCorners;
    next[idx] = pt;
    onChange(next);
  };

  const handleEdgeDown = (e: React.PointerEvent, idxA: number, idxB: number) => {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const pt = toNormalized(e.clientX, e.clientY);
    if (!pt) return;
    const cloned = corners.map((c) => ({ ...c })) as QuadCorners;
    setDragTarget({
      type: 'edge',
      idxA,
      idxB,
      startPointer: pt,
      startCorners: cloned,
    });
    setLoupePoint({
      x: (cloned[idxA].x + cloned[idxB].x) / 2,
      y: (cloned[idxA].y + cloned[idxB].y) / 2,
    });
  };

  const handleEdgeMove = (e: React.PointerEvent, idxA: number, idxB: number) => {
    if (
      !dragTarget ||
      dragTarget.type !== 'edge' ||
      dragTarget.idxA !== idxA ||
      dragTarget.idxB !== idxB
    ) {
      return;
    }
    const pt = toNormalized(e.clientX, e.clientY);
    if (!pt) return;

    const dx = pt.x - dragTarget.startPointer.x;
    const dy = pt.y - dragTarget.startPointer.y;
    const next: QuadCorners = dragTarget.startCorners.map((c) => ({ ...c })) as QuadCorners;
    next[idxA] = {
      x: clampPt(dragTarget.startCorners[idxA].x + dx),
      y: clampPt(dragTarget.startCorners[idxA].y + dy),
    };
    next[idxB] = {
      x: clampPt(dragTarget.startCorners[idxB].x + dx),
      y: clampPt(dragTarget.startCorners[idxB].y + dy),
    };
    setLoupePoint({
      x: (next[idxA].x + next[idxB].x) / 2,
      y: (next[idxA].y + next[idxB].y) / 2,
    });
    onChange(next);
  };

  const handlePointerUp = () => {
    setDragTarget(null);
    setLoupePoint(null);
  };

  const polygonPoints = corners.map((p) => `${p.x * 100},${p.y * 100}`).join(' ');

  // Compute 3x3 internal guide lines via bilinear interpolation
  const lerp = (a: Point2D, b: Point2D, t: number): Point2D => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  });

  const gridLines = [1 / 3, 2 / 3].flatMap((t) => {
    const top = lerp(corners[0], corners[1], t);
    const bot = lerp(corners[3], corners[2], t);
    const left = lerp(corners[0], corners[3], t);
    const right = lerp(corners[1], corners[2], t);
    return [
      { x1: top.x * 100, y1: top.y * 100, x2: bot.x * 100, y2: bot.y * 100 },
      { x1: left.x * 100, y1: left.y * 100, x2: right.x * 100, y2: right.y * 100 },
    ];
  });

  return (
    <div className="relative w-full flex items-center justify-center bg-slate-950 rounded-2xl p-3 sm:p-4 overflow-hidden select-none">
      {/* Live 2.5x Corner Magnifier Loupe during dragging */}
      {loupePoint && (
        <div
          className={`pointer-events-none absolute top-3 z-30 w-24 h-24 rounded-full overflow-hidden border-2 border-teal-400 shadow-2xl bg-slate-900 ${
            loupePoint.x < 0.5 ? 'end-3' : 'start-3'
          }`}
        >
          <canvas ref={loupeCanvasRef} width={96} height={96} className="w-full h-full block" />
        </div>
      )}

      {/* Subtle Edge Source Indicator */}
      {edgeSource && !loupePoint && (
        <div className="pointer-events-none absolute top-2.5 start-2.5 z-20 px-2.5 py-1 rounded-lg bg-slate-900/80 border border-white/15 text-[11px] font-medium text-teal-300 backdrop-blur-sm">
          {edgeSource === 'ai'
            ? 'AI Edge Detection'
            : edgeSource === 'local'
              ? 'Auto Edges'
              : 'Manual Crop'}
        </div>
      )}

      <div ref={containerRef} className="relative inline-block max-w-full touch-none">
        <img
          src={imageSrc}
          alt="Original document for perspective cropping"
          draggable={false}
          className={`block max-w-full ${maxHeightClass} w-auto h-auto rounded-lg object-contain pointer-events-none`}
        />

        {/* High-Contrast SVG Mask, Inner Alignment Grid & Glowing Document Borders */}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          <defs>
            <mask id={maskId}>
              <rect x="0" y="0" width="100" height="100" fill="white" />
              <polygon points={polygonPoints} fill="black" />
            </mask>
          </defs>

          {/* Darken excluded background outside the detected edges */}
          <rect
            x="0"
            y="0"
            width="100"
            height="100"
            fill="rgba(2, 6, 23, 0.64)"
            mask={`url(#${maskId})`}
          />

          {/* 3x3 alignment grid inside document area */}
          {gridLines.map((ln, idx) => (
            <line
              key={idx}
              x1={ln.x1}
              y1={ln.y1}
              x2={ln.x2}
              y2={ln.y2}
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="1"
              strokeDasharray="3 3"
              vectorEffect="non-scaling-stroke"
            />
          ))}

          {/* Outer white contrast outline + vivid teal border */}
          <polygon
            points={polygonPoints}
            fill="none"
            stroke="rgba(255,255,255,0.85)"
            strokeWidth="3.5"
            vectorEffect="non-scaling-stroke"
          />
          <polygon
            points={polygonPoints}
            fill="none"
            stroke="#14b8a6"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        </svg>

        {/* 4 Edge Midpoint Grab Bars for Straight Edge Shifting */}
        {EDGE_PAIRS.map(([a, b], edgeIdx) => {
          const midX = ((corners[a].x + corners[b].x) / 2) * 100;
          const midY = ((corners[a].y + corners[b].y) / 2) * 100;
          const angleDeg =
            (Math.atan2(corners[b].y - corners[a].y, corners[b].x - corners[a].x) * 180) /
            Math.PI;
          const isActive =
            dragTarget?.type === 'edge' &&
            dragTarget.idxA === a &&
            dragTarget.idxB === b;

          return (
            <div
              key={`edge-${edgeIdx}`}
              role="slider"
              aria-label={`Edge ${edgeIdx + 1}`}
              aria-valuenow={Math.round(midX)}
              tabIndex={0}
              onPointerDown={(e) => handleEdgeDown(e, a, b)}
              onPointerMove={(e) => handleEdgeMove(e, a, b)}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{
                left: `${midX}%`,
                top: `${midY}%`,
                transform: `translate(-50%, -50%) rotate(${angleDeg}deg)`,
              }}
              className="absolute w-11 h-11 flex items-center justify-center cursor-grab active:cursor-grabbing touch-none z-10"
            >
              <div
                className={`h-2.5 rounded-full border border-white shadow-md transition-all ${
                  isActive ? 'w-8 bg-amber-400 scale-110' : 'w-6 bg-teal-400'
                }`}
              />
            </div>
          );
        })}

        {/* 4 Corner Handles with >= 44px touch hitboxes */}
        {corners.map((pt, idx) => {
          const isActive = dragTarget?.type === 'corner' && dragTarget.idx === idx;
          return (
            <div
              key={`corner-${idx}`}
              role="slider"
              aria-label={`Corner ${idx + 1}`}
              aria-valuenow={Math.round(pt.x * 100)}
              tabIndex={0}
              onPointerDown={(e) => handleCornerDown(e, idx)}
              onPointerMove={(e) => handleCornerMove(e, idx)}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{
                left: `${pt.x * 100}%`,
                top: `${pt.y * 100}%`,
              }}
              className="absolute -translate-x-1/2 -translate-y-1/2 w-12 h-12 flex items-center justify-center cursor-grab active:cursor-grabbing touch-none z-20"
            >
              <div
                className={`rounded-full border-2 border-white shadow-lg flex items-center justify-center transition-transform ${
                  isActive
                    ? 'w-8 h-8 bg-amber-400 scale-110'
                    : 'w-6 h-6 bg-teal-500'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-white" />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
