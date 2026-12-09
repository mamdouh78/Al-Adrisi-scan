import React, { useEffect, useRef, useState } from 'react';
import { Check, Eraser, PenTool, X } from 'lucide-react';
import { Language } from '../types';

interface SignatureModalProps {
  lang: Language;
  onSave: (dataUrl: string) => void;
  onClose: () => void;
}

const INK_COLORS = [
  { id: 'black', hex: '#0f172a', labelAr: 'أسود', labelEn: 'Black' },
  { id: 'blue', hex: '#1d4ed8', labelAr: 'أزرق رسمي', labelEn: 'Royal Blue' },
  { id: 'teal', hex: '#0f766e', labelAr: 'أخضر داكن', labelEn: 'Teal Ink' },
];

export const SignatureModal: React.FC<SignatureModalProps> = ({ lang, onSave, onClose }) => {
  const isRtl = lang === 'ar';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [inkColor, setInkColor] = useState('#0f172a');
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [hasInk, setHasInk] = useState(false);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }, []);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getCoords(e);
    lastPtRef.current = pt;

    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      ctx.fillStyle = inkColor;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, strokeWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      setHasInk(true);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastPtRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const pt = getCoords(e);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = strokeWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(lastPtRef.current.x, lastPtRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();

    lastPtRef.current = pt;
    setHasInk(true);
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
    lastPtRef.current = null;
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasInk(false);
  };

  const handleApply = () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasInk) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Trim transparent margins so signature stamps crisply at chosen ratio
    const { width, height } = canvas;
    const data = ctx.getImageData(0, 0, width, height).data;
    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const alpha = data[(y * width + x) * 4 + 3];
        if (alpha > 10) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX <= minX || maxY <= minY) return;
    const pad = 12;
    const sx = Math.max(0, minX - pad);
    const sy = Math.max(0, minY - pad);
    const sw = Math.min(width - sx, maxX - minX + pad * 2);
    const sh = Math.min(height - sy, maxY - minY + pad * 2);

    const trimmed = document.createElement('canvas');
    trimmed.width = Math.max(1, sw);
    trimmed.height = Math.max(1, sh);
    const tCtx = trimmed.getContext('2d')!;
    tCtx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);

    onSave(trimmed.toDataURL('image/png'));
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-lg overflow-hidden shadow-xl">
        <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PenTool className="w-5 h-5 text-teal-700" />
            <h3 className="text-base font-bold text-slate-900">
              {isRtl ? 'رسم التوقيع الإلكتروني' : 'Draw Handwritten Signature'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isRtl ? 'إغلاق' : 'Close'}
            className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-slate-100 text-slate-600 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {INK_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setInkColor(c.hex)}
                  aria-label={isRtl ? c.labelAr : c.labelEn}
                  className={`min-h-[36px] px-2.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors ${
                    inkColor === c.hex
                      ? 'border-teal-700 bg-teal-50 text-teal-900'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full shrink-0"
                    style={{ backgroundColor: c.hex }}
                  />
                  <span>{isRtl ? c.labelAr : c.labelEn}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              {[3, 5, 7].map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setStrokeWidth(w)}
                  aria-label={`${w}px`}
                  className={`min-h-[36px] min-w-[36px] rounded-xl border flex items-center justify-center ${
                    strokeWidth === w
                      ? 'border-teal-700 bg-teal-50'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <span
                    className="rounded-full bg-slate-800 block"
                    style={{ width: `${w + 3}px`, height: `${w + 3}px` }}
                  />
                </button>
              ))}
            </div>
          </div>

          <div className="relative bg-slate-50 border-2 border-dashed border-slate-300 rounded-2xl overflow-hidden">
            <canvas
              ref={canvasRef}
              width={720}
              height={320}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="w-full h-52 sm:h-60 touch-none cursor-crosshair block"
            />
            {!hasInk && (
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                <span className="text-xs sm:text-sm text-slate-400 font-medium">
                  {isRtl ? 'وقّع هنا بإصبعك أو المؤشر' : 'Sign here with finger or mouse'}
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleClear}
              className="min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <Eraser className="w-4 h-4" />
              <span>{isRtl ? 'مسح وإعادة' : 'Clear Pad'}</span>
            </button>

            <button
              type="button"
              disabled={!hasInk}
              onClick={handleApply}
              className="min-h-[46px] px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-600 disabled:opacity-40 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <Check className="w-4 h-4" />
              <span>{isRtl ? 'اعتماد التوقيع' : 'Apply Signature'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
