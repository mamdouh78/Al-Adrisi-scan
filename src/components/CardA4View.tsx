import React, { useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowLeftRight,
  CreditCard,
  FileDown,
  ImagePlus,
  Move,
  Printer,
  RotateCcw,
  Scissors,
} from 'lucide-react';
import { CardA4Config, CardLayoutPreset, Language, ScannedPage } from '../types';
import { TranslationSchema } from '../i18n/translations';
import { A4_HEIGHT_MM, A4_WIDTH_MM } from '../utils/exportUtils';
import { loadImage } from '../utils/imageProcessing';

interface CardA4ViewProps {
  lang: Language;
  t: TranslationSchema['cardA4'];
  pages: ScannedPage[];
  config: CardA4Config;
  onChangeConfig: (updater: (prev: CardA4Config) => CardA4Config) => void;
  onUploadCardSide: (side: 'front' | 'back', dataUrl: string) => Promise<void>;
  onExportCardPdf: () => void;
  onPrintCardA4: () => void;
}

export function getPresetPositions(
  preset: CardLayoutPreset,
  cardW: number,
  cardH: number,
  scalePct: number
): { frontPos: { xMm: number; yMm: number }; backPos: { xMm: number; yMm: number } } {
  const w = cardW * (scalePct / 100);
  const h = cardH * (scalePct / 100);

  if (preset === 'horizontal') {
    const gap = 12;
    const startX = Math.max(8, (A4_WIDTH_MM - (w * 2 + gap)) / 2);
    const y = (A4_HEIGHT_MM - h) / 2;
    return {
      frontPos: { xMm: startX, yMm: y },
      backPos: { xMm: startX + w + gap, yMm: y },
    };
  }

  // vertical default
  const gap = 18;
  const x = (A4_WIDTH_MM - w) / 2;
  const startY = Math.max(15, (A4_HEIGHT_MM - (h * 2 + gap)) / 2 - 20);
  return {
    frontPos: { xMm: x, yMm: startY },
    backPos: { xMm: x, yMm: startY + h + gap },
  };
}

export const CardA4View: React.FC<CardA4ViewProps> = ({
  lang,
  t,
  pages,
  config,
  onChangeConfig,
  onUploadCardSide,
  onExportCardPdf,
  onPrintCardA4,
}) => {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const frontInputRef = useRef<HTMLInputElement | null>(null);
  const backInputRef = useRef<HTMLInputElement | null>(null);

  const [draggingCard, setDraggingCard] = useState<{
    side: 'front' | 'back';
    offsetXMm: number;
    offsetYMm: number;
  } | null>(null);

  const frontPage = pages.find((p) => p.id === config.frontPageId) ?? null;
  const backPage = pages.find((p) => p.id === config.backPageId) ?? null;

  const scale = config.scalePercent / 100;
  const effectiveW = config.cardWidthMm * scale;
  const effectiveH = config.cardHeightMm * scale;

  const applyPresetLayout = (preset: CardLayoutPreset) => {
    if (preset === 'custom') {
      onChangeConfig((prev) => ({ ...prev, layout: 'custom' }));
      return;
    }
    const positions = getPresetPositions(
      preset,
      config.cardWidthMm,
      config.cardHeightMm,
      config.scalePercent
    );
    onChangeConfig((prev) => ({
      ...prev,
      layout: preset,
      ...positions,
    }));
  };

  const handleCardFile = async (
    side: 'front' | 'back',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    await onUploadCardSide(side, dataUrl);
    e.target.value = '';
  };

  const handleExportSingleCardImage = async () => {
    if (!frontPage && !backPage) return;
    const canvas = document.createElement('canvas');
    canvas.width = 1240;
    canvas.height = 1754;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const pxPerMm = canvas.width / A4_WIDTH_MM;
    const scale = config.scalePercent / 100;
    const w = config.cardWidthMm * scale * pxPerMm;
    const h = config.cardHeightMm * scale * pxPerMm;

    if (frontPage?.processedDataUrl) {
      const imgFront = await loadImage(frontPage.processedDataUrl);
      const fx = config.frontPos.xMm * pxPerMm;
      const fy = config.frontPos.yMm * pxPerMm;
      ctx.drawImage(imgFront, fx, fy, w, h);
    }
    if (backPage?.processedDataUrl) {
      const imgBack = await loadImage(backPage.processedDataUrl);
      const bx = config.backPos.xMm * pxPerMm;
      const by = config.backPos.yMm * pxPerMm;
      ctx.drawImage(imgBack, bx, by, w, h);
    }

    const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `iscan-id-card-combined-${Date.now()}.jpg`;
    link.click();
  };

  const clientToMm = (clientX: number, clientY: number) => {
    const el = sheetRef.current;
    if (!el) return { xMm: 0, yMm: 0 };
    const rect = el.getBoundingClientRect();
    return {
      xMm: ((clientX - rect.left) / rect.width) * A4_WIDTH_MM,
      yMm: ((clientY - rect.top) / rect.height) * A4_HEIGHT_MM,
    };
  };

  const handleCardPointerDown = (e: React.PointerEvent, side: 'front' | 'back') => {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const pt = clientToMm(e.clientX, e.clientY);
    const pos = side === 'front' ? config.frontPos : config.backPos;
    setDraggingCard({
      side,
      offsetXMm: pt.xMm - pos.xMm,
      offsetYMm: pt.yMm - pos.yMm,
    });
  };

  const handleCardPointerMove = (e: React.PointerEvent) => {
    if (!draggingCard) return;
    const pt = clientToMm(e.clientX, e.clientY);
    const rawX = pt.xMm - draggingCard.offsetXMm;
    const rawY = pt.yMm - draggingCard.offsetYMm;

    const clampedX = Math.max(4, Math.min(A4_WIDTH_MM - effectiveW - 4, rawX));
    const clampedY = Math.max(4, Math.min(A4_HEIGHT_MM - effectiveH - 4, rawY));

    onChangeConfig((prev) => ({
      ...prev,
      layout: 'custom',
      [draggingCard.side === 'front' ? 'frontPos' : 'backPos']: {
        xMm: Number(clampedX.toFixed(1)),
        yMm: Number(clampedY.toFixed(1)),
      },
    }));
  };

  const handleCardPointerUp = () => {
    setDraggingCard(null);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left / Interactive A4 1:1 Paper Sheet Preview */}
      <div className="lg:col-span-7 flex flex-col items-center gap-3">
        <div className="w-full flex items-center justify-between text-xs text-slate-600 px-1">
          <span className="font-medium">{t.a4Label}</span>
          <span className="font-mono-num">
            {effectiveW.toFixed(1)} × {effectiveH.toFixed(1)} mm ({config.scalePercent}%)
          </span>
        </div>

        <div className="w-full bg-slate-200/80 rounded-2xl p-4 sm:p-6 flex items-center justify-center">
          <div
            ref={sheetRef}
            onPointerMove={handleCardPointerMove}
            onPointerUp={handleCardPointerUp}
            onPointerCancel={handleCardPointerUp}
            className="relative w-full max-w-[440px] aspect-[210/297] bg-white shadow-xl border border-slate-300 overflow-hidden select-none touch-none"
          >
            {/* Front Card on A4 */}
            <DraggableCardSlot
              side="front"
              label={t.frontSlot}
              imageSrc={frontPage?.processedDataUrl ?? null}
              pos={config.frontPos}
              widthMm={effectiveW}
              heightMm={effectiveH}
              showCutGuides={config.showCutGuides}
              onPointerDown={(e) => handleCardPointerDown(e, 'front')}
            />

            {/* Back Card on A4 */}
            <DraggableCardSlot
              side="back"
              label={t.backSlot}
              imageSrc={backPage?.processedDataUrl ?? null}
              pos={config.backPos}
              widthMm={effectiveW}
              heightMm={effectiveH}
              showCutGuides={config.showCutGuides}
              onPointerDown={(e) => handleCardPointerDown(e, 'back')}
            />
          </div>
        </div>

        <p className="text-xs text-slate-500 text-center max-w-md">{t.dragTip}</p>
      </div>

      {/* Right / Controls & Calibration Panel */}
      <div className="lg:col-span-5 space-y-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">{t.title}</h2>
            <p className="text-xs text-slate-500 mt-0.5">{t.subtitle}</p>
          </div>

          {/* Front & Back Selectors */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
            <input
              ref={frontInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleCardFile('front', e)}
            />
            <input
              ref={backInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleCardFile('back', e)}
            />

            {/* Front slot selector */}
            <div className="p-3 rounded-xl border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">{t.frontSlot}</span>
                <button
                  type="button"
                  onClick={() => frontInputRef.current?.click()}
                  className="min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-teal-800 text-xs font-medium flex items-center gap-1"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{t.captureFront}</span>
                </button>
              </div>
              <select
                value={config.frontPageId ?? ''}
                onChange={(e) =>
                  onChangeConfig((prev) => ({
                    ...prev,
                    frontPageId: e.target.value || null,
                  }))
                }
                className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 text-xs text-slate-800 bg-white"
              >
                <option value="">{t.noneSelected}</option>
                {pages.map((p, idx) => (
                  <option key={p.id} value={p.id}>
                    {idx + 1}. {p.title}
                  </option>
                ))}
              </select>
            </div>

            {/* Back slot selector */}
            <div className="p-3 rounded-xl border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">{t.backSlot}</span>
                <button
                  type="button"
                  onClick={() => backInputRef.current?.click()}
                  className="min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-teal-800 text-xs font-medium flex items-center gap-1"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{t.captureBack}</span>
                </button>
              </div>
              <select
                value={config.backPageId ?? ''}
                onChange={(e) =>
                  onChangeConfig((prev) => ({
                    ...prev,
                    backPageId: e.target.value || null,
                  }))
                }
                className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 text-xs text-slate-800 bg-white"
              >
                <option value="">{t.noneSelected}</option>
                {pages.map((p, idx) => (
                  <option key={p.id} value={p.id}>
                    {idx + 1}. {p.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Layout Presets */}
          <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => applyPresetLayout('vertical')}
              className={`min-h-[42px] px-2 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                config.layout === 'vertical'
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              <ArrowDownToLine className="w-3.5 h-3.5" />
              <span className="truncate">{t.layoutVertical}</span>
            </button>
            <button
              type="button"
              onClick={() => applyPresetLayout('horizontal')}
              className={`min-h-[42px] px-2 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                config.layout === 'horizontal'
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span className="truncate">{t.layoutHorizontal}</span>
            </button>
            <button
              type="button"
              onClick={() => applyPresetLayout('custom')}
              className={`min-h-[42px] px-2 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                config.layout === 'custom'
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              <Move className="w-3.5 h-3.5" />
              <span className="truncate">{t.layoutCustom}</span>
            </button>
          </div>

          {/* Cut Guides Toggle */}
          <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 cursor-pointer min-h-[46px]">
            <span className="text-xs sm:text-sm font-medium text-slate-800 flex items-center gap-2">
              <Scissors className="w-4 h-4 text-teal-700" />
              <span>{t.cutGuides}</span>
            </span>
            <input
              type="checkbox"
              checked={config.showCutGuides}
              onChange={(e) =>
                onChangeConfig((prev) => ({ ...prev, showCutGuides: e.target.checked }))
              }
              className="w-5 h-5 accent-teal-700 cursor-pointer"
            />
          </label>
        </div>

        {/* 1:1 Size Calibration Box + ID Photo Presets */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">{t.calibrationTitle}</h3>
            <button
              type="button"
              onClick={() => {
                const positions = getPresetPositions(
                  config.layout === 'custom' ? 'vertical' : config.layout,
                  85.6,
                  54.0,
                  100
                );
                onChangeConfig((prev) => ({
                  ...prev,
                  cardWidthMm: 85.6,
                  cardHeightMm: 54.0,
                  scalePercent: 100,
                  ...positions,
                }));
              }}
              className="text-xs font-medium text-teal-700 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'افتراضي' : 'Reset'}</span>
            </button>
          </div>

          {/* Standard ID & Passport Photo Size Presets */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-1.5">
            {[
              {
                labelAr: 'بطاقة ID (85.6×54)',
                labelEn: 'ID Card 85.6×54',
                w: 85.6,
                h: 54.0,
              },
              {
                labelAr: 'جواز سفر (35×45)',
                labelEn: 'Passport 35×45',
                w: 35,
                h: 45,
              },
              {
                labelAr: 'شخصية 3×4 (30×40)',
                labelEn: 'Photo 30×40',
                w: 30,
                h: 40,
              },
              {
                labelAr: 'شخصية 4×6 (40×60)',
                labelEn: 'Photo 40×60',
                w: 40,
                h: 60,
              },
            ].map((preset) => {
              const active =
                Math.abs(config.cardWidthMm - preset.w) < 0.2 &&
                Math.abs(config.cardHeightMm - preset.h) < 0.2;
              return (
                <button
                  key={preset.labelEn}
                  type="button"
                  onClick={() => {
                    const layoutForPos =
                      config.layout === 'custom' ? 'horizontal' : config.layout;
                    const positions = getPresetPositions(
                      layoutForPos,
                      preset.w,
                      preset.h,
                      config.scalePercent
                    );
                    onChangeConfig((prev) => ({
                      ...prev,
                      cardWidthMm: preset.w,
                      cardHeightMm: preset.h,
                      ...positions,
                    }));
                  }}
                  className={`min-h-[36px] px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'border-teal-700 bg-teal-50 text-teal-900'
                      : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  {lang === 'ar' ? preset.labelAr : preset.labelEn}
                </button>
              );
            })}
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-600">{t.scalePercent}</span>
              <span className="font-mono-num font-semibold text-teal-700">
                {config.scalePercent}%
              </span>
            </div>
            <input
              type="range"
              min={90}
              max={110}
              step={0.5}
              value={config.scalePercent}
              onChange={(e) =>
                onChangeConfig((prev) => ({ ...prev, scalePercent: Number(e.target.value) }))
              }
              className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-teal-700"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">{t.cardWidthMm}</label>
              <input
                type="number"
                step={0.1}
                min={20}
                max={180}
                value={config.cardWidthMm}
                onChange={(e) =>
                  onChangeConfig((prev) => ({
                    ...prev,
                    cardWidthMm: Math.max(20, Number(e.target.value) || 85.6),
                  }))
                }
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">{t.cardHeightMm}</label>
              <input
                type="number"
                step={0.1}
                min={20}
                max={180}
                value={config.cardHeightMm}
                onChange={(e) =>
                  onChangeConfig((prev) => ({
                    ...prev,
                    cardHeightMm: Math.max(20, Number(e.target.value) || 54.0),
                  }))
                }
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 text-xs font-mono-num"
              />
            </div>
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed">{t.actualSizeNote}</p>
        </div>

        {/* Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onExportCardPdf}
            className="min-h-[48px] px-4 py-3 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            <span>{t.exportCardPdf}</span>
          </button>
          <button
            type="button"
            onClick={onPrintCardA4}
            className="min-h-[48px] px-4 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>{t.printCardA4}</span>
          </button>
          <button
            type="button"
            onClick={handleExportSingleCardImage}
            className="sm:col-span-2 min-h-[48px] px-4 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            <span>{lang === 'ar' ? 'تصدير الوجهين في صورة واحدة (JPG)' : 'Export Both Sides as 1 Image'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface DraggableCardSlotProps {
  side: 'front' | 'back';
  label: string;
  imageSrc: string | null;
  pos: { xMm: number; yMm: number };
  widthMm: number;
  heightMm: number;
  showCutGuides: boolean;
  onPointerDown: (e: React.PointerEvent) => void;
}

const DraggableCardSlot: React.FC<DraggableCardSlotProps> = ({
  label,
  imageSrc,
  pos,
  widthMm,
  heightMm,
  showCutGuides,
  onPointerDown,
}) => {
  const leftPct = (pos.xMm / A4_WIDTH_MM) * 100;
  const topPct = (pos.yMm / A4_HEIGHT_MM) * 100;
  const wPct = (widthMm / A4_WIDTH_MM) * 100;
  const hPct = (heightMm / A4_HEIGHT_MM) * 100;

  return (
    <div
      onPointerDown={onPointerDown}
      style={{
        left: `${leftPct}%`,
        top: `${topPct}%`,
        width: `${wPct}%`,
        height: `${hPct}%`,
      }}
      className={`absolute cursor-grab active:cursor-grabbing touch-none group ${
        showCutGuides ? 'outline-1 outline-dashed outline-slate-400' : ''
      }`}
    >
      {imageSrc ? (
        <img
          src={imageSrc}
          alt={label}
          draggable={false}
          className="w-full h-full object-fill pointer-events-none"
        />
      ) : (
        <div className="w-full h-full bg-slate-50 border border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400 p-2 text-center">
          <CreditCard className="w-5 h-5 mb-1" />
          <span className="text-[10px] font-medium">{label}</span>
        </div>
      )}
    </div>
  );
};
