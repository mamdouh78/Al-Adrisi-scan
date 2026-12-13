import React, { useEffect, useRef, useState } from 'react';
import {
  Brush,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Crop,
  Eraser,
  Eye,
  EyeOff,
  FileDown,
  FolderOpen,
  ImagePlus,
  Maximize2,
  PenTool,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  RotateCw,
  ScanText,
  Sliders,
  Sparkles,
  Stamp,
  Trash2,
  Undo2,
  Wand2,
} from 'lucide-react';
import {
  BrushStroke,
  EnhancementSettings,
  FilterPreset,
  Language,
  Point2D,
  QuadCorners,
  ScannedPage,
  WatermarkSettings,
} from '../types';
import { TranslationSchema } from '../i18n/translations';
import {
  DEFAULT_CORNERS,
  DEFAULT_ENHANCEMENTS,
  FULL_CORNERS,
  loadImage,
  processPagePipeline,
  smartEnhanceScannedPage,
} from '../utils/imageProcessing';
import { detectDocumentCornersWithAI } from '../utils/aiEdgeDetect';
import { PerspectiveCropper } from './PerspectiveCropper';
import { SignatureModal } from './SignatureModal';

export type EditorSubTab = 'perspective' | 'clean' | 'retouch' | 'watermark' | 'signature';

interface EditorViewProps {
  lang: Language;
  t: TranslationSchema['edit'];
  pages: ScannedPage[];
  activePage: ScannedPage | null;
  activeBatchName?: string | null;
  canUndo?: boolean;
  requestedSubTab?: EditorSubTab | null;
  requestedRetouchTool?: 'erase' | 'blur' | null;
  onClearEditorIntent?: () => void;
  onSelectPage: (id: string) => void;
  onUpdatePage: (
    id: string,
    updater: (prev: ScannedPage) => ScannedPage,
    historyOpts?: { skipHistory?: boolean; groupKey?: string }
  ) => void;
  onRotatePage: (id: string, delta?: 90 | -90) => void;
  onUndoPage?: (id: string) => void;
  onResetPageToAuto?: (id: string) => void | Promise<void>;
  onSmartEnhancePage?: (id: string) => void | Promise<void>;
  onRecordSnapshot?: (id: string) => void;
  onAssignCardRole: (id: string, role: 'front' | 'back') => void;
  onApplyEnhancementsToAll?: (enhancements: EnhancementSettings) => void;
  onRenameActiveBatch?: (newName: string) => Promise<void>;
  onStartRetakePage?: (id: string) => void;
  onReplacePageFromFile?: (id: string, file: File) => Promise<void>;
  onPrintPages?: () => void;
  onGoCapture: () => void;
  onGoCardA4?: () => void;
  onGoExport: () => void;
  onGoOcr: () => void;
  isProcessing: boolean;
}

export const EditorView: React.FC<EditorViewProps> = ({
  lang,
  t,
  pages,
  activePage,
  activeBatchName,
  canUndo = false,
  requestedSubTab,
  requestedRetouchTool,
  onClearEditorIntent,
  onSelectPage,
  onUpdatePage,
  onRotatePage,
  onUndoPage,
  onResetPageToAuto,
  onSmartEnhancePage,
  onRecordSnapshot,
  onAssignCardRole,
  onApplyEnhancementsToAll,
  onRenameActiveBatch,
  onStartRetakePage,
  onReplacePageFromFile,
  onPrintPages,
  onGoCapture,
  onGoCardA4,
  onGoExport,
  onGoOcr,
  isProcessing,
}) => {
  const [subTab, setSubTab] = useState<EditorSubTab>('clean');
  const [showOriginal, setShowOriginal] = useState(false);
  const [draftCorners, setDraftCorners] = useState<QuadCorners | null>(null);
  const [retouchTool, setRetouchTool] = useState<'erase' | 'blur'>('erase');
  const [brushSize, setBrushSize] = useState<number>(0.035);
  const [liveStroke, setLiveStroke] = useState<Point2D[] | null>(null);
  const [showSigModal, setShowSigModal] = useState(false);
  const [detectingAi, setDetectingAi] = useState(false);
  const [liveCropPreviewUrl, setLiveCropPreviewUrl] = useState<string>('');
  const [renderingLiveCrop, setRenderingLiveCrop] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [editingBatchName, setEditingBatchName] = useState(false);
  const [batchNameDraft, setBatchNameDraft] = useState('');
  const [resettingAuto, setResettingAuto] = useState(false);
  const [smartEnhancing, setSmartEnhancing] = useState(false);

  const retouchOverlayRef = useRef<HTMLDivElement | null>(null);
  const liveCropTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liveCropSeqRef = useRef(0);
  const replaceFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (requestedSubTab) {
      setSubTab(requestedSubTab);
      if (requestedSubTab === 'signature' && activePage && !activePage.signature) {
        setShowSigModal(true);
      }
      if (requestedRetouchTool) {
        setRetouchTool(requestedRetouchTool);
      }
      onClearEditorIntent?.();
    }
  }, [requestedSubTab, requestedRetouchTool, activePage, onClearEditorIntent]);

  useEffect(() => {
    setShowOriginal(false);
    if (activePage) {
      setDraftCorners(activePage.corners);
      setLiveCropPreviewUrl(activePage.processedDataUrl);
    } else {
      setDraftCorners(null);
      setLiveCropPreviewUrl('');
    }
  }, [activePage?.id]);

  // Sync draftCorners if Undo or Reset to Auto modifies corners externally
  useEffect(() => {
    if (!activePage) return;
    setDraftCorners((curr) => {
      if (!curr) return activePage.corners;
      const same = curr.every(
        (pt, idx) =>
          Math.abs(pt.x - activePage.corners[idx].x) < 1e-4 &&
          Math.abs(pt.y - activePage.corners[idx].y) < 1e-4
      );
      return same ? curr : activePage.corners;
    });
  }, [activePage?.corners]);

  // Listen to global Space / C keyboard toggle for Before/After comparison
  useEffect(() => {
    const onToggleCompare = () => setShowOriginal((v) => !v);
    window.addEventListener('idrisi-toggle-compare', onToggleCompare);
    return () => window.removeEventListener('idrisi-toggle-compare', onToggleCompare);
  }, []);

  // Live cropped mini-preview when user adjusts borders inside Perspective tab
  useEffect(() => {
    if (subTab !== 'perspective' || !activePage || !draftCorners) return;
    if (liveCropTimerRef.current) clearTimeout(liveCropTimerRef.current);

    const seq = ++liveCropSeqRef.current;
    setRenderingLiveCrop(true);
    liveCropTimerRef.current = setTimeout(() => {
      processPagePipeline(
        {
          ...activePage,
          corners: draftCorners,
        },
        760
      )
        .then((res) => {
          if (liveCropSeqRef.current === seq) {
            setLiveCropPreviewUrl(res.dataUrl);
          }
        })
        .finally(() => {
          if (liveCropSeqRef.current === seq) {
            setRenderingLiveCrop(false);
          }
        });
    }, 45);

    return () => {
      if (liveCropTimerRef.current) clearTimeout(liveCropTimerRef.current);
    };
  }, [subTab, activePage?.id, activePage?.rotation, activePage?.enhancements, draftCorners]);

  if (!activePage) {
    return (
      <div className="bg-white border border-slate-200 rounded-3xl p-8 sm:p-12 text-center max-w-xl mx-auto my-6">
        <div className="w-14 h-14 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center mx-auto mb-4">
          <Sliders className="w-7 h-7" />
        </div>
        <h2 className="text-lg font-bold text-slate-900 mb-2">{t.noPageTitle}</h2>
        <p className="text-sm text-slate-600 mb-6 leading-relaxed">{t.noPageDesc}</p>
        <button
          type="button"
          onClick={onGoCapture}
          className="min-h-[48px] px-6 py-3 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-sm font-semibold transition-colors"
        >
          {t.goCapture}
        </button>
      </div>
    );
  }

  const updateEnhancement = <K extends keyof EnhancementSettings>(
    key: K,
    val: EnhancementSettings[K]
  ) => {
    onUpdatePage(
      activePage.id,
      (prev) => ({
        ...prev,
        enhancements: { ...prev.enhancements, [key]: val },
      }),
      key === 'filter' ? undefined : { groupKey: `slider-${String(key)}` }
    );
  };

  const updateWatermark = <K extends keyof WatermarkSettings>(
    key: K,
    val: WatermarkSettings[K]
  ) => {
    onUpdatePage(
      activePage.id,
      (prev) => ({
        ...prev,
        watermark: { ...prev.watermark, [key]: val },
      }),
      { groupKey: `wm-${String(key)}` }
    );
  };

  const handleResetAuto = async () => {
    if (resettingAuto) return;
    if (onResetPageToAuto) {
      setResettingAuto(true);
      try {
        await onResetPageToAuto(activePage.id);
      } finally {
        setResettingAuto(false);
      }
      return;
    }
    const targetCorners = activePage.autoDefaults?.corners ?? DEFAULT_CORNERS;
    const targetEnhancements = activePage.autoDefaults?.enhancements ?? DEFAULT_ENHANCEMENTS;
    setDraftCorners(targetCorners);
    onUpdatePage(activePage.id, (prev) => ({
      ...prev,
      corners: targetCorners,
      enhancements: targetEnhancements,
      rotation: 0,
      strokes: [],
      edgeSource: prev.autoDefaults?.edgeSource ?? prev.edgeSource,
    }));
  };

  const handleSmartEnhance = async () => {
    if (smartEnhancing) return;
    setSmartEnhancing(true);
    try {
      if (onSmartEnhancePage) {
        await onSmartEnhancePage(activePage.id);
      } else {
        const res = await smartEnhanceScannedPage(activePage, {
          mode: 'enhance',
          preserveFilter: true,
        });
        onUpdatePage(activePage.id, (prev) => ({
          ...prev,
          enhancements: res.enhancements,
        }));
      }
      setShowOriginal(false);
    } finally {
      setSmartEnhancing(false);
    }
  };

  const handleAutoDetect = async () => {
    if (detectingAi) return;
    setDetectingAi(true);
    try {
      const img = await loadImage(activePage.originalDataUrl);
      const { corners, source } = await detectDocumentCornersWithAI(
        img,
        activePage.originalDataUrl
      );
      setDraftCorners(corners);
      onUpdatePage(activePage.id, (prev) => ({
        ...prev,
        corners,
        edgeSource: source,
      }));
    } finally {
      setDetectingAi(false);
    }
  };

  const handleApplyPerspective = () => {
    if (!draftCorners) return;
    onUpdatePage(activePage.id, (prev) => ({
      ...prev,
      corners: draftCorners,
      cropApproved: true,
    }));
    setSubTab('clean');
  };

  const pointerToNormalized = (clientX: number, clientY: number): Point2D | null => {
    const el = retouchOverlayRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
    };
  };

  const handleRetouchDown = (e: React.PointerEvent) => {
    if (subTab === 'signature' && activePage?.signature && !showOriginal) {
      const pt = pointerToNormalized(e.clientX, e.clientY);
      if (pt) {
        onUpdatePage(activePage.id, (prev) => ({
          ...prev,
          signature: prev.signature ? { ...prev.signature, x: pt.x, y: pt.y } : prev.signature,
        }));
      }
      return;
    }
    if (subTab !== 'retouch') return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const pt = pointerToNormalized(e.clientX, e.clientY);
    if (pt) setLiveStroke([pt]);
  };

  const handleRetouchMove = (e: React.PointerEvent) => {
    if (subTab !== 'retouch' || !liveStroke) return;
    const pt = pointerToNormalized(e.clientX, e.clientY);
    if (pt) setLiveStroke((prev) => (prev ? [...prev, pt] : [pt]));
  };

  const handleRetouchUp = () => {
    if (!liveStroke || liveStroke.length === 0) {
      setLiveStroke(null);
      return;
    }
    const newStroke: BrushStroke = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      tool: retouchTool,
      size: brushSize,
      points: liveStroke,
    };
    setLiveStroke(null);
    onUpdatePage(activePage.id, (prev) => ({
      ...prev,
      strokes: [...prev.strokes, newStroke],
    }));
  };

  const handleUndoStroke = () => {
    onUpdatePage(activePage.id, (prev) => ({
      ...prev,
      strokes: prev.strokes.slice(0, -1),
    }));
  };

  const handleClearStrokes = () => {
    onUpdatePage(activePage.id, (prev) => ({
      ...prev,
      strokes: [],
    }));
  };

  const filterOptions: { id: FilterPreset; label: string }[] = [
    { id: 'pure_original', label: t.filterPureOriginal },
    { id: 'original', label: t.filterOriginal },
    { id: 'enhanced_color', label: t.filterEnhanced },
    { id: 'grayscale', label: t.filterGrayscale },
    { id: 'bw_contrast', label: t.filterBW },
  ];

  const commitTitleEdit = () => {
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== activePage.title) {
      onUpdatePage(activePage.id, (prev) => ({ ...prev, title: trimmed }));
    }
    setEditingTitle(false);
  };

  return (
    <div className="space-y-4">
      <input
        ref={replaceFileInputRef}
        type="file"
        accept="image/*,application/pdf,.pdf"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (file && onReplacePageFromFile) {
            await onReplacePageFromFile(activePage.id, file);
          }
          e.target.value = '';
        }}
      />

      {/* Quick Page Title & Folder Rename + Desktop Keyboard Shortcut Hint Bar */}
      <div className="bg-white border border-slate-200/80 rounded-2xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-xs">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {activeBatchName && (
            editingBatchName ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const trimmed = batchNameDraft.trim();
                  if (trimmed && trimmed !== activeBatchName && onRenameActiveBatch) {
                    await onRenameActiveBatch(trimmed);
                  }
                  setEditingBatchName(false);
                }}
                className="flex items-center gap-1"
              >
                <input
                  type="text"
                  autoFocus
                  value={batchNameDraft}
                  onChange={(e) => setBatchNameDraft(e.target.value)}
                  onBlur={async () => {
                    const trimmed = batchNameDraft.trim();
                    if (trimmed && trimmed !== activeBatchName && onRenameActiveBatch) {
                      await onRenameActiveBatch(trimmed);
                    }
                    setEditingBatchName(false);
                  }}
                  className="min-h-[30px] min-w-[170px] px-2 rounded-lg border border-teal-600 text-xs font-bold text-slate-900 focus:outline-none"
                />
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (!onRenameActiveBatch) return;
                  setBatchNameDraft(activeBatchName);
                  setEditingBatchName(true);
                }}
                title={lang === 'ar' ? 'تغيير اسم المجلد' : 'Rename folder'}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-900 text-[11px] font-bold shrink-0 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5 text-teal-700" />
                <span className="max-w-[200px] truncate">{activeBatchName}</span>
                {onRenameActiveBatch && <Pencil className="w-3 h-3 text-teal-700" />}
              </button>
            )
          )}
          {editingTitle ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                commitTitleEdit();
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                autoFocus
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={commitTitleEdit}
                className="min-h-[34px] px-2.5 rounded-lg border border-teal-600 text-xs sm:text-sm font-bold text-slate-900 focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-[34px] px-2.5 rounded-lg bg-teal-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setTitleDraft(activePage.title);
                setEditingTitle(true);
              }}
              className="flex items-center gap-1.5 text-sm font-bold text-slate-900 hover:text-teal-700 cursor-pointer truncate"
              title={lang === 'ar' ? 'إعادة تسمية الصفحة' : 'Rename page'}
            >
              <span className="truncate">{activePage.title}</span>
              <Pencil className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>
          )}
        </div>
        <span className="hidden lg:inline-flex items-center gap-2 text-[11px] text-slate-500 font-mono-num">
          <span>[1-4] {lang === 'ar' ? 'فلاتر' : 'Filters'}</span>
          <span>·</span>
          <span>[Space/C] {lang === 'ar' ? 'مقارنة' : 'Compare'}</span>
          <span>·</span>
          <span>[R] {lang === 'ar' ? 'تدوير' : 'Rotate'}</span>
          <span>·</span>
          <span>[Ctrl+Z] {lang === 'ar' ? 'تراجع' : 'Undo'}</span>
          <span>·</span>
          <span>[Ctrl+P] {lang === 'ar' ? 'طباعة' : 'Print'}</span>
        </span>
      </div>
      {/* Page Selector Bar when multiple pages exist */}
      {pages.length > 1 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            {pages.map((p, idx) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setShowOriginal(false);
                  onSelectPage(p.id);
                }}
                className={`min-h-[44px] px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-2 shrink-0 transition-colors ${
                  p.id === activePage.id
                    ? 'border-teal-700 bg-teal-50 text-teal-950 ring-1 ring-teal-600/25 font-bold'
                    : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                }`}
              >
                <img
                  src={p.processedDataUrl}
                  alt={p.title}
                  className="w-6 h-8 object-cover rounded border border-slate-200"
                />
                <span className="font-mono-num">{String(idx + 1).padStart(2, '0')}</span>
                <span className="max-w-[100px] truncate">{p.title}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {(() => {
              const curIdx = pages.findIndex((p) => p.id === activePage.id);
              const isRtl = lang === 'ar';
              return (
                <>
                  <button
                    type="button"
                    disabled={curIdx <= 0}
                    onClick={() => onSelectPage(pages[curIdx - 1].id)}
                    aria-label={isRtl ? 'السابق' : 'Previous'}
                    className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-35 flex items-center justify-center text-slate-700"
                  >
                    {isRtl ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                  </button>
                  <span className="text-xs font-mono-num text-slate-600 px-1.5">
                    {curIdx + 1}/{pages.length}
                  </span>
                  <button
                    type="button"
                    disabled={curIdx >= pages.length - 1}
                    onClick={() => onSelectPage(pages[curIdx + 1].id)}
                    aria-label={isRtl ? 'التالي' : 'Next'}
                    className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-35 flex items-center justify-center text-slate-700"
                  >
                    {isRtl ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                  </button>
                </>
              );
            })()}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left / Preview Canvas */}
        <div className="lg:col-span-7 space-y-3">
          {subTab === 'perspective' && draftCorners ? (
            <PerspectiveCropper
              imageSrc={activePage.originalDataUrl}
              corners={draftCorners}
              edgeSource={activePage.edgeSource}
              lang={lang}
              onInteractionStart={() => onRecordSnapshot?.(activePage.id)}
              onChange={(next) => {
                setDraftCorners(next);
                onUpdatePage(
                  activePage.id,
                  (prev) => ({
                    ...prev,
                    corners: next,
                    edgeSource: 'manual',
                  }),
                  { skipHistory: true }
                );
              }}
            />
          ) : (
            <div className="relative bg-slate-900 rounded-2xl p-3 sm:p-5 flex items-center justify-center min-h-[340px] max-h-[62vh] overflow-hidden">
              <div
                ref={retouchOverlayRef}
                onPointerDown={handleRetouchDown}
                onPointerMove={handleRetouchMove}
                onPointerUp={handleRetouchUp}
                onPointerCancel={handleRetouchUp}
                className={`relative inline-block max-w-full max-h-[56vh] select-none ${
                  (subTab === 'retouch' || (subTab === 'signature' && activePage.signature)) &&
                  !showOriginal
                    ? 'cursor-crosshair touch-none'
                    : ''
                }`}
              >
                <img
                  src={showOriginal ? activePage.originalDataUrl : activePage.processedDataUrl}
                  alt={activePage.title}
                  draggable={false}
                  className="block max-w-full max-h-[56vh] w-auto h-auto rounded-lg shadow-lg bg-white object-contain pointer-events-none"
                />

                {/* Top-start view indicator */}
                <div
                  className={`absolute top-2 start-2 text-[11px] font-bold px-2.5 py-1 rounded-lg backdrop-blur-sm pointer-events-none ${
                    showOriginal
                      ? 'bg-amber-500/95 text-slate-950'
                      : 'bg-slate-950/75 text-white'
                  }`}
                >
                  {showOriginal
                    ? lang === 'ar'
                      ? 'قبل — الصورة الأصلية'
                      : 'Before — Original Photo'
                    : lang === 'ar'
                      ? 'بعد التهذيب والقص'
                      : 'After — Auto-Cropped & Cleaned'}
                </div>

                {/* Live brush preview SVG */}
                {subTab === 'retouch' && liveStroke && liveStroke.length > 0 && (
                  <svg
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className="absolute inset-0 w-full h-full pointer-events-none"
                  >
                    <polyline
                      points={liveStroke.map((pt) => `${pt.x * 100},${pt.y * 100}`).join(' ')}
                      fill="none"
                      stroke={retouchTool === 'erase' ? '#14b8a6' : '#f59e0b'}
                      strokeOpacity="0.65"
                      strokeWidth={brushSize * 180}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </div>

              {isProcessing && (
                <div className="absolute top-3 end-3 bg-slate-950/80 text-white text-xs px-3 py-1.5 rounded-lg backdrop-blur-sm">
                  {t.processing}
                </div>
              )}
            </div>
          )}

          {/* Quick Bottom Bar Under Canvas */}
          <div className="bg-white border border-slate-200 rounded-2xl px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {onUndoPage && (
                <button
                  type="button"
                  disabled={!canUndo}
                  onClick={() => onUndoPage(activePage.id)}
                  title={lang === 'ar' ? 'تراجع عن آخر خطوة (Ctrl+Z)' : 'Undo (Ctrl+Z)'}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-800 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  <Undo2 className="w-4 h-4 text-teal-700" />
                  <span>{lang === 'ar' ? 'تراجع' : 'Undo'}</span>
                </button>
              )}

              {subTab !== 'perspective' && (
                <>
                  <button
                    type="button"
                    disabled={smartEnhancing}
                    onClick={() => void handleSmartEnhance()}
                    title={
                      lang === 'ar'
                        ? 'تحسين ذكي لسطوع وتباين المستند وإزالة أي ظلال داكنة'
                        : 'Smart brightness, contrast & dark shadow removal'
                    }
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-600 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Sparkles className={`w-4 h-4 shrink-0 ${smartEnhancing ? 'animate-spin' : ''}`} />
                    <span>
                      {smartEnhancing
                        ? lang === 'ar'
                          ? 'جاري التحسين...'
                          : 'Enhancing...'
                        : lang === 'ar'
                          ? 'تحسين ذكي للظلال'
                          : 'Smart Fix'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowOriginal((prev) => !prev)}
                    onPointerDown={() => {}}
                    title={lang === 'ar' ? 'مقارنة قبل / بعد (Space أو C)' : 'Compare Before / After (Space or C)'}
                    className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                      showOriginal
                        ? 'bg-amber-500 text-slate-950 font-bold'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                    }`}
                  >
                    <Eye className="w-4 h-4" />
                    <span>
                      {showOriginal
                        ? lang === 'ar'
                          ? 'عرض النتيجة (بعد)'
                          : 'Show After'
                        : lang === 'ar'
                          ? 'قبل / بعد'
                          : 'Before / After'}
                    </span>
                  </button>
                </>
              )}

              <div className="inline-flex items-center rounded-xl bg-slate-100 p-0.5">
                <button
                  type="button"
                  onClick={() => onRotatePage(activePage.id, -90)}
                  title={lang === 'ar' ? 'تدوير 90° يسار (Shift+R)' : 'Rotate 90° Left (Shift+R)'}
                  aria-label={lang === 'ar' ? 'تدوير يسار' : 'Rotate Left'}
                  className="min-h-[36px] px-2.5 py-1 rounded-lg hover:bg-white text-slate-800 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span className="hidden sm:inline">-90°</span>
                </button>
                <button
                  type="button"
                  onClick={() => onRotatePage(activePage.id, 90)}
                  title={lang === 'ar' ? 'تدوير 90° يمين (R)' : 'Rotate 90° Right (R)'}
                  aria-label={lang === 'ar' ? 'تدوير يمين' : 'Rotate Right'}
                  className="min-h-[36px] px-2.5 py-1 rounded-lg hover:bg-white text-slate-800 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <RotateCw className="w-4 h-4" />
                  <span className="hidden sm:inline">+90°</span>
                </button>
              </div>

              {onStartRetakePage && (
                <button
                  type="button"
                  onClick={() => onStartRetakePage(activePage.id)}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>{lang === 'ar' ? 'إعادة التقاط' : 'Retake'}</span>
                </button>
              )}
              {onReplacePageFromFile && (
                <button
                  type="button"
                  onClick={() => replaceFileInputRef.current?.click()}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4 text-teal-700" />
                  <span className="hidden sm:inline">{lang === 'ar' ? 'استبدال' : 'Replace'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onGoCapture}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-800 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{lang === 'ar' ? 'إضافة صفحة' : 'Add Page'}</span>
              </button>
              <span className="text-xs text-slate-500 font-mono-num hidden sm:inline">
                {activePage.processedWidth} × {activePage.processedHeight} px
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-xs text-slate-500 hidden sm:inline">{t.pageActions}</span>
              <button
                type="button"
                onClick={() => onAssignCardRole(activePage.id, 'front')}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 border transition-colors ${
                  activePage.cardRole === 'front'
                    ? 'bg-teal-700 text-white border-teal-700'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>{t.assignFront}</span>
              </button>
              <button
                type="button"
                onClick={() => onAssignCardRole(activePage.id, 'back')}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 border transition-colors ${
                  activePage.cardRole === 'back'
                    ? 'bg-teal-700 text-white border-teal-700'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>{t.assignBack}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right / Tool Controls Panel */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          {/* Sub-tool tabs */}
          <div className="grid grid-cols-5 border-b border-slate-200 bg-slate-50/70 p-1 gap-1">
            {(
              [
                { id: 'perspective', label: t.tabPerspective, icon: Crop },
                { id: 'clean', label: t.tabClean, icon: Sparkles },
                { id: 'retouch', label: t.tabRetouch, icon: Brush },
                { id: 'watermark', label: t.tabWatermark, icon: Stamp },
                {
                  id: 'signature',
                  label: lang === 'ar' ? 'التوقيع' : 'Sign',
                  icon: PenTool,
                },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = subTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSubTab(item.id)}
                  className={`min-h-[48px] px-1.5 py-2 rounded-xl text-[10px] sm:text-xs font-bold flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                    active
                      ? 'bg-teal-700 text-white shadow-sm'
                      : 'text-slate-700 hover:text-slate-950 hover:bg-white/70'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate max-w-full">{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="p-4 space-y-5">
            {/* 1. Perspective Tab */}
            {subTab === 'perspective' && (
              <div className="space-y-4">
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {t.dragCornersHint}
                </p>

                {/* Live Cropped Result Mini-Preview */}
                {liveCropPreviewUrl && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 flex items-center gap-3">
                    <img
                      src={liveCropPreviewUrl}
                      alt="Live crop preview"
                      className="w-16 h-20 object-contain rounded-lg border border-slate-200 bg-white shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900">
                        {lang === 'ar' ? 'المعاينة الحية للقص' : 'Live Crop Preview'}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {renderingLiveCrop
                          ? lang === 'ar'
                            ? 'جاري التحديث الفوري...'
                            : 'Updating live...'
                          : lang === 'ar'
                            ? 'اسحب الزوايا أو منتصف الضلع وشاهد النتيجة قبل الموافقة.'
                            : 'Drag corners or edge midpoints and preview before approving.'}
                      </p>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={detectingAi}
                    onClick={handleAutoDetect}
                    className="min-h-[44px] px-2.5 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-900 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Wand2 className={`w-4 h-4 text-teal-700 shrink-0 ${detectingAi ? 'animate-spin' : ''}`} />
                    <span className="truncate">
                      {detectingAi
                        ? lang === 'ar'
                          ? 'جاري التحديد...'
                          : 'Detecting...'
                        : lang === 'ar'
                          ? 'إعادة التحديد التلقائي'
                          : 'Re-Detect Auto'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRotatePage(activePage.id, 90)}
                    className="min-h-[44px] px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <RotateCw className="w-4 h-4 text-teal-700 shrink-0" />
                    <span className="truncate">{lang === 'ar' ? 'تدوير 90°' : 'Rotate 90°'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onRecordSnapshot?.(activePage.id);
                      setDraftCorners(FULL_CORNERS);
                      onUpdatePage(
                        activePage.id,
                        (prev) => ({
                          ...prev,
                          corners: FULL_CORNERS,
                          edgeSource: 'manual',
                        }),
                        { skipHistory: true }
                      );
                    }}
                    className="min-h-[44px] px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Maximize2 className="w-4 h-4 shrink-0" />
                    <span className="truncate">{lang === 'ar' ? 'كامل الصورة' : 'Full Frame'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={resettingAuto}
                    onClick={handleResetAuto}
                    className="min-h-[44px] px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      {lang === 'ar' ? 'إعادة التلقائي' : t.resetCorners}
                    </span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleApplyPerspective}
                  className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Check className="w-5 h-5" />
                  <span>{lang === 'ar' ? 'اعتماد القص والمتابعة' : t.applyCrop}</span>
                </button>
              </div>
            )}

            {/* 2. Clean & Filters Tab */}
            {subTab === 'clean' && (
              <div className="space-y-4">
                <button
                  type="button"
                  disabled={smartEnhancing}
                  onClick={() => void handleSmartEnhance()}
                  className="w-full min-h-[48px] px-3.5 py-2.5 rounded-2xl bg-gradient-to-l from-teal-700 to-teal-800 hover:from-teal-600 hover:to-teal-700 disabled:opacity-60 text-white text-start flex items-center justify-between gap-3 shadow-xs transition-all cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                      <Sparkles className={`w-5 h-5 text-amber-300 ${smartEnhancing ? 'animate-spin' : ''}`} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold truncate">
                        {smartEnhancing
                          ? lang === 'ar'
                            ? 'جاري تحليل الإضاءة وإزالة الظلال...'
                            : 'Analyzing lighting & removing shadows...'
                          : lang === 'ar'
                            ? 'تحسين ذكي للسطوع والتباين وإزالة الظلال'
                            : 'Smart Brightness, Contrast & Shadow Removal'}
                      </p>
                      <p className="text-[11px] text-teal-100 truncate">
                        {lang === 'ar'
                          ? 'يحلل إضاءة المستند النشط تلقائياً لتبييض الظلال الداكنة وتوضيح النص'
                          : 'Analyzes active page lighting to lift dark shadows & sharpen ink'}
                      </p>
                    </div>
                  </div>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  {filterOptions.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateEnhancement('filter', opt.id)}
                      className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                        activePage.enhancements.filter === opt.id
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Sliders */}
                <div className="space-y-3.5 pt-1">
                  <SliderRow
                    label={t.shadowRemoval}
                    value={activePage.enhancements.shadowRemoval}
                    min={0}
                    max={100}
                    suffix="%"
                    onChange={(v) => updateEnhancement('shadowRemoval', v)}
                  />
                  <SliderRow
                    label={t.glareReduction}
                    value={activePage.enhancements.glareReduction}
                    min={0}
                    max={100}
                    suffix="%"
                    onChange={(v) => updateEnhancement('glareReduction', v)}
                  />
                  <SliderRow
                    label={t.brightness}
                    value={activePage.enhancements.brightness}
                    min={-40}
                    max={40}
                    onChange={(v) => updateEnhancement('brightness', v)}
                  />
                  <SliderRow
                    label={t.contrast}
                    value={activePage.enhancements.contrast}
                    min={-40}
                    max={50}
                    onChange={(v) => updateEnhancement('contrast', v)}
                  />
                  <SliderRow
                    label={t.sharpness}
                    value={activePage.enhancements.sharpness}
                    min={0}
                    max={100}
                    suffix="%"
                    onChange={(v) => updateEnhancement('sharpness', v)}
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={resettingAuto}
                    onClick={handleResetAuto}
                    className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>{lang === 'ar' ? 'إعادة التلقائي' : t.resetAdjustments}</span>
                  </button>
                  {pages.length > 1 && onApplyEnhancementsToAll && (
                    <button
                      type="button"
                      onClick={() => onApplyEnhancementsToAll(activePage.enhancements)}
                      className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-900 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4 text-teal-700" />
                      <span>
                        {lang === 'ar' ? `تطبيق على الكل (${pages.length})` : `Apply All (${pages.length})`}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* 3. Retouch & Privacy Blur Tab */}
            {subTab === 'retouch' && (
              <div className="space-y-4">
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{t.retouchHint}</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRetouchTool('erase')}
                    className={`min-h-[48px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
                      retouchTool === 'erase'
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Eraser className="w-4 h-4" />
                    <span>{t.toolErase}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRetouchTool('blur')}
                    className={`min-h-[48px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
                      retouchTool === 'blur'
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <EyeOff className="w-4 h-4" />
                    <span>{t.toolBlur}</span>
                  </button>
                </div>

                <SliderRow
                  label={t.brushSize}
                  value={Math.round(brushSize * 1000)}
                  min={15}
                  max={90}
                  onChange={(v) => setBrushSize(v / 1000)}
                />

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleUndoStroke}
                    disabled={activePage.strokes.length === 0}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-800 text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Undo2 className="w-4 h-4" />
                    <span>{t.undoStroke}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClearStrokes}
                    disabled={activePage.strokes.length === 0}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 disabled:opacity-40 text-rose-700 text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span>{t.clearStrokes}</span>
                  </button>
                </div>
              </div>
            )}

            {/* 4. Watermark Tab */}
            {subTab === 'watermark' && (
              <div className="space-y-4">
                <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 cursor-pointer min-h-[48px]">
                  <span className="text-sm font-semibold text-slate-900">{t.watermarkEnable}</span>
                  <input
                    type="checkbox"
                    checked={activePage.watermark.enabled}
                    onChange={(e) => updateWatermark('enabled', e.target.checked)}
                    className="w-5 h-5 accent-teal-700 rounded cursor-pointer"
                  />
                </label>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-600">
                    {t.watermarkText}
                  </label>
                  <input
                    type="text"
                    value={activePage.watermark.text}
                    onChange={(e) => {
                      updateWatermark('text', e.target.value);
                      if (!activePage.watermark.enabled) updateWatermark('enabled', true);
                    }}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-teal-600"
                  />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[t.watermarkPreset1, t.watermarkPreset2, t.watermarkPreset3].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        onUpdatePage(activePage.id, (prev) => ({
                          ...prev,
                          watermark: { ...prev.watermark, enabled: true, text: preset },
                        }));
                      }}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition-colors"
                    >
                      {preset}
                    </button>
                  ))}
                </div>

                <SliderRow
                  label={t.watermarkOpacity}
                  value={Math.round(activePage.watermark.opacity * 100)}
                  min={5}
                  max={45}
                  suffix="%"
                  onChange={(v) => updateWatermark('opacity', v / 100)}
                />
              </div>
            )}

            {/* 5. Handwritten Signature Tab */}
            {subTab === 'signature' && (
              <div className="space-y-4">
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {lang === 'ar'
                    ? 'ارسم توقيعك بخط اليد ثم اضغط على أي مكان فوق الورقة لتحديد موضعه.'
                    : 'Draw your handwritten signature, then tap anywhere on the document preview to position it.'}
                </p>

                <button
                  type="button"
                  onClick={() => setShowSigModal(true)}
                  className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <PenTool className="w-4 h-4" />
                  <span>
                    {activePage.signature
                      ? lang === 'ar'
                        ? 'تغيير أو رسم توقيع جديد'
                        : 'Draw New Signature'
                      : lang === 'ar'
                        ? 'رسم توقيع باليد الآن'
                        : 'Draw Signature Now'}
                  </span>
                </button>

                {activePage.signature && (
                  <div className="space-y-4 pt-1">
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-center justify-between">
                      <img
                        src={activePage.signature.dataUrl}
                        alt="Signature"
                        className="h-12 w-auto object-contain"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          onUpdatePage(activePage.id, (prev) => ({
                            ...prev,
                            signature: null,
                          }))
                        }
                        className="min-h-[38px] px-3 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{lang === 'ar' ? 'حذف' : 'Remove'}</span>
                      </button>
                    </div>

                    <SliderRow
                      label={lang === 'ar' ? 'حجم التوقيع' : 'Signature Size'}
                      value={Math.round(activePage.signature.widthRatio * 100)}
                      min={12}
                      max={55}
                      suffix="%"
                      onChange={(v) =>
                        onUpdatePage(activePage.id, (prev) => ({
                          ...prev,
                          signature: prev.signature
                            ? { ...prev.signature, widthRatio: v / 100 }
                            : prev.signature,
                        }))
                      }
                    />

                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { label: lang === 'ar' ? 'أسفل يمين' : 'Bottom Right', x: 0.78, y: 0.84 },
                          { label: lang === 'ar' ? 'أسفل وسط' : 'Bottom Center', x: 0.5, y: 0.84 },
                          { label: lang === 'ar' ? 'أسفل يسار' : 'Bottom Left', x: 0.22, y: 0.84 },
                        ] as const
                      ).map((pos) => (
                        <button
                          key={pos.label}
                          type="button"
                          onClick={() =>
                            onUpdatePage(activePage.id, (prev) => ({
                              ...prev,
                              signature: prev.signature
                                ? { ...prev.signature, x: pos.x, y: pos.y }
                                : prev.signature,
                            }))
                          }
                          className="min-h-[40px] px-2 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium transition-colors"
                        >
                          {pos.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Quick Finish Actions */}
            <div className="pt-4 border-t border-slate-200 space-y-2">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {onGoCardA4 && (
                  <button
                    type="button"
                    onClick={onGoCardA4}
                    className="min-h-[46px] px-2.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <CreditCard className="w-4 h-4 shrink-0" />
                    <span className="truncate">{lang === 'ar' ? 'بطاقة A4' : 'Card A4'}</span>
                  </button>
                )}
                {onPrintPages && (
                  <button
                    type="button"
                    onClick={onPrintPages}
                    className="min-h-[46px] px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Printer className="w-4 h-4 shrink-0 text-teal-700" />
                    <span className="truncate">{lang === 'ar' ? 'طباعة' : 'Print'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onUpdatePage(
                      activePage.id,
                      (prev) => ({ ...prev, cropApproved: true }),
                      { skipHistory: true }
                    );
                    onGoExport();
                  }}
                  className="min-h-[46px] px-2.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <FileDown className="w-4 h-4 shrink-0" />
                  <span className="truncate">{lang === 'ar' ? 'اعتماد وPDF' : 'Approve & PDF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUpdatePage(
                      activePage.id,
                      (prev) => ({ ...prev, cropApproved: true }),
                      { skipHistory: true }
                    );
                    onGoOcr();
                  }}
                  className="min-h-[46px] px-2.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ScanText className="w-4 h-4 shrink-0" />
                  <span className="truncate">{lang === 'ar' ? 'OCR وWord' : 'OCR & Word'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {showSigModal && (
        <SignatureModal
          lang={lang}
          onClose={() => setShowSigModal(false)}
          onSave={(dataUrl) => {
            onUpdatePage(activePage.id, (prev) => ({
              ...prev,
              signature: {
                dataUrl,
                x: prev.signature?.x ?? (lang === 'ar' ? 0.25 : 0.75),
                y: prev.signature?.y ?? 0.84,
                widthRatio: prev.signature?.widthRatio ?? 0.28,
              },
            }));
            setShowSigModal(false);
          }}
        />
      )}
    </div>
  );
};

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  suffix?: string;
  onChange: (val: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  value,
  min,
  max,
  suffix = '',
  onChange,
}) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-xs">
      <span className="font-medium text-slate-700">{label}</span>
      <span className="font-mono-num font-semibold text-teal-700">
        {value}
        {suffix}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-teal-700"
    />
  </div>
);
