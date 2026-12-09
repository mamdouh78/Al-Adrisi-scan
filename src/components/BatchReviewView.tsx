import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Crop,
  Eye,
  FileDown,
  FileSpreadsheet,
  FileText,
  FolderCheck,
  FolderOpen,
  ImagePlus,
  Maximize2,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { EnhancementSettings, FilterPreset, Language, QuadCorners, ScannedPage } from '../types';
import {
  DEFAULT_ENHANCEMENTS,
  FULL_CORNERS,
  loadImage,
  processPagePipeline,
} from '../utils/imageProcessing';
import { detectDocumentCornersWithAI } from '../utils/aiEdgeDetect';
import { PerspectiveCropper } from './PerspectiveCropper';

interface BatchReviewViewProps {
  lang: Language;
  pages: ScannedPage[];
  activePageId: string | null;
  activeBatchName?: string | null;
  preferCardNext?: boolean;
  onSelectPage: (id: string) => void;
  onUpdatePage: (id: string, updater: (prev: ScannedPage) => ScannedPage) => void;
  onRotatePage: (id: string) => void;
  onDeletePage: (id: string) => void;
  onMovePage?: (id: string, delta: -1 | 1) => void;
  onReorderPage?: (fromId: string, toId: string) => void;
  onApplyFilterToAll?: (filter: FilterPreset) => void;
  onApplyEnhancementsToAll?: (enhancements: EnhancementSettings) => void;
  onRenameActiveBatch?: (newName: string) => Promise<void>;
  onSaveBatchToArchive?: () => void;
  onStartRetakePage?: (pageId: string) => void;
  onReplacePageFromFile?: (pageId: string, file: File) => Promise<void>;
  onPrintBatch?: () => void;
  onApproveAllAndContinue: (
    target: 'edit' | 'export' | 'card-a4' | 'word' | 'excel'
  ) => void;
  onBackToCapture: () => void;
}

export const BatchReviewView: React.FC<BatchReviewViewProps> = ({
  lang,
  pages,
  activePageId,
  activeBatchName,
  preferCardNext = false,
  onSelectPage,
  onUpdatePage,
  onRotatePage,
  onDeletePage,
  onMovePage,
  onReorderPage,
  onApplyFilterToAll,
  onApplyEnhancementsToAll,
  onRenameActiveBatch,
  onSaveBatchToArchive,
  onStartRetakePage,
  onReplacePageFromFile,
  onPrintBatch,
  onApproveAllAndContinue,
  onBackToCapture,
}) => {
  const isRtl = lang === 'ar';
  const activeIndex = Math.max(
    0,
    pages.findIndex((p) => p.id === activePageId)
  );
  const activePage = pages[activeIndex] ?? pages[0] ?? null;

  const [draftCorners, setDraftCorners] = useState<QuadCorners | null>(
    activePage?.corners ?? null
  );
  const [livePreviewUrl, setLivePreviewUrl] = useState<string>(
    activePage?.processedDataUrl ?? ''
  );
  const [liveDimensions, setLiveDimensions] = useState<{ w: number; h: number }>({
    w: activePage?.processedWidth ?? 0,
    h: activePage?.processedHeight ?? 0,
  });
  const [renderingLive, setRenderingLive] = useState(false);
  const [mobileMode, setMobileMode] = useState<'crop' | 'preview'>('crop');
  const [detectingAi, setDetectingAi] = useState(false);
  const [detectingAllAi, setDetectingAllAi] = useState(false);
  const [draggedPageId, setDraggedPageId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [editingBatchName, setEditingBatchName] = useState(false);
  const [batchNameDraft, setBatchNameDraft] = useState('');
  const [showSliders, setShowSliders] = useState(false);

  const previewSeqRef = useRef(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);

  // Sync draftCorners when switching active page
  useEffect(() => {
    if (activePage) {
      setDraftCorners(activePage.corners);
      setLivePreviewUrl(activePage.processedDataUrl);
      setLiveDimensions({
        w: activePage.processedWidth,
        h: activePage.processedHeight,
      });
    } else {
      setDraftCorners(null);
      setLivePreviewUrl('');
    }
  }, [activePage?.id]);

  // Live cropped & cleaned preview whenever corners, rotation, or enhancements change
  useEffect(() => {
    if (!activePage || !draftCorners) return;
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);

    const seq = ++previewSeqRef.current;
    setRenderingLive(true);

    debounceTimerRef.current = setTimeout(() => {
      processPagePipeline({
        ...activePage,
        corners: draftCorners,
      })
        .then((res) => {
          if (previewSeqRef.current !== seq) return;
          setLivePreviewUrl(res.dataUrl);
          setLiveDimensions({ w: res.width, h: res.height });
        })
        .finally(() => {
          if (previewSeqRef.current === seq) {
            setRenderingLive(false);
          }
        });
    }, 85);

    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [
    activePage?.id,
    activePage?.rotation,
    activePage?.enhancements,
    draftCorners,
  ]);

  if (!activePage || !draftCorners) {
    return (
      <div className="bg-white border border-slate-200 rounded-3xl p-8 text-center max-w-lg mx-auto my-8 space-y-4 shadow-xs">
        <p className="text-base font-bold text-slate-900">
          {isRtl ? 'لا توجد صور في الدفعة للمراجعة' : 'No images in batch to review'}
        </p>
        <button
          type="button"
          onClick={onBackToCapture}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-sm font-semibold cursor-pointer"
        >
          {isRtl ? 'العودة إلى الكاميرا' : 'Back to Camera'}
        </button>
      </div>
    );
  }

  const handleRunAiDetectCurrent = async () => {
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

  const handleRunAiDetectAll = async () => {
    if (detectingAllAi) return;
    setDetectingAllAi(true);
    try {
      for (const page of pages) {
        const img = await loadImage(page.originalDataUrl);
        const { corners, source } = await detectDocumentCornersWithAI(
          img,
          page.originalDataUrl
        );
        if (page.id === activePage.id) {
          setDraftCorners(corners);
        }
        onUpdatePage(page.id, (prev) => ({
          ...prev,
          corners,
          edgeSource: source,
        }));
      }
    } finally {
      setDetectingAllAi(false);
    }
  };

  const handleApproveCurrentPage = () => {
    onUpdatePage(activePage.id, (prev) => ({
      ...prev,
      corners: draftCorners,
      cropApproved: true,
    }));

    const nextUnapproved = pages.find(
      (p, idx) => idx !== activeIndex && !p.cropApproved
    );
    if (nextUnapproved) {
      onSelectPage(nextUnapproved.id);
    } else if (activeIndex < pages.length - 1) {
      onSelectPage(pages[activeIndex + 1].id);
    } else {
      onApproveAllAndContinue(preferCardNext ? 'card-a4' : 'edit');
    }
  };

  const handleApproveAll = (
    target: 'edit' | 'export' | 'card-a4' | 'word' | 'excel'
  ) => {
    onUpdatePage(activePage.id, (prev) => ({
      ...prev,
      corners: draftCorners,
      cropApproved: true,
    }));
    for (const p of pages) {
      if (p.id !== activePage.id && !p.cropApproved) {
        onUpdatePage(p.id, (prev) => ({ ...prev, cropApproved: true }));
      }
    }
    onApproveAllAndContinue(target);
  };

  const handleFilterChange = (filter: FilterPreset) => {
    onUpdatePage(activePage.id, (prev) => ({
      ...prev,
      enhancements: { ...prev.enhancements, filter },
    }));
  };

  const updateEnhancement = <K extends keyof EnhancementSettings>(
    key: K,
    val: EnhancementSettings[K]
  ) => {
    onUpdatePage(activePage.id, (prev) => ({
      ...prev,
      enhancements: { ...prev.enhancements, [key]: val },
    }));
  };

  const commitBatchRename = async () => {
    const trimmed = batchNameDraft.trim();
    if (trimmed && trimmed !== activeBatchName && onRenameActiveBatch) {
      await onRenameActiveBatch(trimmed);
    }
    setEditingBatchName(false);
  };

  const approvedCount = pages.filter((p) => p.cropApproved).length;

  return (
    <div className="space-y-4">
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/*,application/pdf,.pdf"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (file && activePage && onReplacePageFromFile) {
            await onReplacePageFromFile(activePage.id, file);
          }
          e.target.value = '';
        }}
      />

      {/* Top Batch Review Header with Auto-Created Timestamped Folder + Inline Rename */}
      <div className="bg-white border border-slate-200/80 rounded-3xl p-3.5 sm:p-4 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base sm:text-lg font-display font-extrabold text-slate-900">
                {isRtl ? 'مراجعة وتجهيز الصور قبل الحفظ' : 'Review & Tune Before Saving'}
              </h1>
              <span className="text-xs font-mono-num font-bold text-teal-700 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-lg">
                {activeIndex + 1} / {pages.length}
              </span>
              {editingTitle ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = titleDraft.trim();
                    if (trimmed) {
                      onUpdatePage(activePage.id, (prev) => ({ ...prev, title: trimmed }));
                    }
                    setEditingTitle(false);
                  }}
                  className="flex items-center gap-1"
                >
                  <input
                    type="text"
                    autoFocus
                    value={titleDraft}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    onBlur={() => {
                      const trimmed = titleDraft.trim();
                      if (trimmed) {
                        onUpdatePage(activePage.id, (prev) => ({ ...prev, title: trimmed }));
                      }
                      setEditingTitle(false);
                    }}
                    className="min-h-[30px] px-2 rounded-lg border border-teal-600 text-xs font-bold text-slate-900 focus:outline-none"
                  />
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setTitleDraft(activePage.title);
                    setEditingTitle(true);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                  title={isRtl ? 'تسمية الصفحة' : 'Rename page'}
                >
                  <span className="max-w-[140px] truncate">{activePage.title}</span>
                  <Pencil className="w-3 h-3 text-slate-500" />
                </button>
              )}
            </div>

            {/* Folder Bar: Auto-saved folder named after app + date/time, renamable inline */}
            {activeBatchName && (
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-teal-50/80 border border-teal-200 text-teal-900 text-xs font-semibold">
                  <FolderOpen className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                  <span className="text-teal-700/90 hidden sm:inline">
                    {isRtl ? 'مجلد الحفظ التلقائي:' : 'Auto Folder:'}
                  </span>
                  {editingBatchName ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void commitBatchRename();
                      }}
                      className="flex items-center gap-1"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={batchNameDraft}
                        onChange={(e) => setBatchNameDraft(e.target.value)}
                        onBlur={() => void commitBatchRename()}
                        className="min-h-[28px] min-w-[200px] px-2 rounded-lg border border-teal-600 bg-white text-xs font-bold text-slate-900 focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="min-h-[28px] px-2 rounded-lg bg-teal-700 text-white text-[11px] font-bold cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (!onRenameActiveBatch) return;
                        setBatchNameDraft(activeBatchName);
                        setEditingBatchName(true);
                      }}
                      className="inline-flex items-center gap-1.5 font-bold text-teal-950 hover:text-teal-700 cursor-pointer"
                      title={isRtl ? 'اضغط لتغيير اسم المجلد' : 'Click to rename folder'}
                    >
                      <span className="max-w-[260px] sm:max-w-md truncate">{activeBatchName}</span>
                      {onRenameActiveBatch && <Pencil className="w-3 h-3 text-teal-700 shrink-0" />}
                    </button>
                  )}
                </div>

                <span className="text-[11px] text-slate-500 font-mono-num">
                  {approvedCount}/{pages.length} {isRtl ? 'مراجعة' : 'checked'}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={detectingAi}
              onClick={handleRunAiDetectCurrent}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-900 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Wand2 className={`w-4 h-4 text-teal-700 ${detectingAi ? 'animate-spin' : ''}`} />
              <span>
                {detectingAi
                  ? isRtl
                    ? 'جاري تحديد الحواف...'
                    : 'Detecting...'
                  : isRtl
                    ? 'تحديد حواف ذكي'
                    : 'AI Detect Edges'}
              </span>
            </button>

            {pages.length > 1 && (
              <button
                type="button"
                disabled={detectingAllAi}
                onClick={handleRunAiDetectAll}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4 text-teal-700" />
                <span>
                  {detectingAllAi
                    ? isRtl
                      ? 'جاري فحص الدفعة...'
                      : 'Scanning...'
                    : isRtl
                      ? 'ضبط الكل'
                      : 'AI All'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setDraftCorners(FULL_CORNERS);
                onUpdatePage(activePage.id, (prev) => ({
                  ...prev,
                  corners: FULL_CORNERS,
                  edgeSource: 'manual',
                }));
              }}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Maximize2 className="w-4 h-4" />
              <span>{isRtl ? 'كامل الصورة' : 'Full Frame'}</span>
            </button>

            <button
              type="button"
              onClick={() => onRotatePage(activePage.id)}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
              <span className="hidden sm:inline">{isRtl ? 'تدوير' : 'Rotate'}</span>
            </button>

            {onStartRetakePage && (
              <button
                type="button"
                onClick={() => onStartRetakePage(activePage.id)}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                <span>{isRtl ? 'إعادة التقاط' : 'Retake'}</span>
              </button>
            )}

            {onReplacePageFromFile && (
              <button
                type="button"
                onClick={() => replaceInputRef.current?.click()}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <ImagePlus className="w-4 h-4 text-teal-700" />
                <span className="hidden sm:inline">{isRtl ? 'استبدال' : 'Replace'}</span>
              </button>
            )}

            {pages.length > 0 && (
              <button
                type="button"
                onClick={() => onDeletePage(activePage.id)}
                aria-label={isRtl ? 'حذف الصفحة' : 'Delete page'}
                className="min-h-[40px] min-w-[40px] px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Mobile View Switcher (Crop Borders vs Live Flattened Result & Filters) */}
      <div className="lg:hidden grid grid-cols-2 gap-1.5 p-1 bg-slate-200/80 rounded-2xl">
        <button
          type="button"
          onClick={() => setMobileMode('crop')}
          className={`min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            mobileMode === 'crop'
              ? 'bg-teal-700 text-white shadow-sm'
              : 'text-slate-800 hover:text-slate-950'
          }`}
        >
          <Crop className="w-4 h-4" />
          <span>{isRtl ? 'تعديل الحدود والقص' : 'Adjust Borders'}</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileMode('preview')}
          className={`min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            mobileMode === 'preview'
              ? 'bg-teal-700 text-white shadow-sm'
              : 'text-slate-800 hover:text-slate-950'
          }`}
        >
          <Eye className="w-4 h-4" />
          <span>{isRtl ? 'المعاينة والنمط والضبط' : 'Preview & Filters'}</span>
        </button>
      </div>

      {/* Main Split Workspace: Left = Precision Cropper, Right = Live Result + Filters + Quick Sliders */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Boundary Cropper */}
        <div
          className={`lg:col-span-7 flex flex-col gap-2 ${
            mobileMode === 'crop' ? 'block' : 'hidden lg:flex'
          }`}
        >
          <PerspectiveCropper
            imageSrc={activePage.originalDataUrl}
            corners={draftCorners}
            edgeSource={activePage.edgeSource}
            maxHeightClass="max-h-[54vh]"
            onChange={(next) => {
              setDraftCorners(next);
              onUpdatePage(activePage.id, (prev) => ({
                ...prev,
                corners: next,
                edgeSource: 'manual',
              }));
            }}
          />

          {/* Mobile mini live thumbnail bar when editing borders */}
          <div className="lg:hidden bg-white border border-slate-200 rounded-2xl p-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              {livePreviewUrl && (
                <img
                  src={livePreviewUrl}
                  alt="Live crop preview"
                  className="w-11 h-14 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
                />
              )}
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 truncate">
                  {renderingLive
                    ? isRtl
                      ? 'جاري تحديث المعاينة...'
                      : 'Updating preview...'
                    : isRtl
                      ? 'المعاينة جاهزة — اضغط لتغيير النمط'
                      : 'Preview ready — tap for filters'}
                </p>
                <p className="text-[11px] text-slate-500 font-mono-num">
                  {liveDimensions.w} × {liveDimensions.h} px
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMode('preview')}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-900 text-xs font-bold shrink-0 cursor-pointer"
            >
              {isRtl ? 'الفلتر والإضاءة' : 'Style & Tune'}
            </button>
          </div>
        </div>

        {/* Live Cropped & Cleaned Result Preview + Filter + Sliders */}
        <div
          className={`lg:col-span-5 bg-white border border-slate-200/80 rounded-3xl p-3.5 sm:p-4 flex flex-col justify-between gap-3 shadow-xs ${
            mobileMode === 'preview' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {isRtl ? 'المعاينة الحية وتغيير النمط' : 'Live Preview & Document Style'}
              </h2>
              <p className="text-[11px] text-slate-500 font-mono-num">
                {liveDimensions.w} × {liveDimensions.h} px
                {renderingLive ? (isRtl ? ' · جاري التحديث...' : ' · Updating...') : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSliders((s) => !s)}
              className={`min-h-[36px] px-2.5 py-1 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                showSliders
                  ? 'bg-teal-700 text-white border-teal-700'
                  : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-800'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{isRtl ? 'ضبط الإضاءة والحدة' : 'Fine-Tune'}</span>
            </button>
          </div>

          <div className="flex-1 min-h-[240px] max-h-[42vh] bg-slate-100 border border-slate-200 rounded-2xl p-3 flex items-center justify-center overflow-hidden">
            {livePreviewUrl ? (
              <img
                src={livePreviewUrl}
                alt={activePage.title}
                className="max-w-full max-h-[38vh] w-auto h-auto rounded-lg shadow-md bg-white object-contain"
              />
            ) : (
              <span className="text-xs text-slate-400">
                {isRtl ? 'جاري التجهيز...' : 'Preparing...'}
              </span>
            )}
          </div>

          {/* 4-Filter Preset Strip */}
          <div className="space-y-2">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'original', label: isRtl ? 'الأصلي + الظل' : 'Original Clean' },
                  { id: 'enhanced_color', label: isRtl ? 'ألوان محسّنة' : 'Enhanced' },
                  { id: 'grayscale', label: isRtl ? 'رمادي للأرشيف' : 'Grayscale' },
                  { id: 'bw_contrast', label: isRtl ? 'أبيض وأسود' : 'B&W Print' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleFilterChange(opt.id)}
                  className={`min-h-[38px] px-2 py-1.5 rounded-xl border text-[11px] font-bold transition-colors cursor-pointer ${
                    activePage.enhancements.filter === opt.id
                      ? 'bg-teal-700 text-white border-teal-700 shadow-xs'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Smooth Inline Sliders Drawer */}
            {showSliders && (
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                <MiniSlider
                  label={isRtl ? 'إزالة الظلال' : 'Shadow Removal'}
                  value={activePage.enhancements.shadowRemoval}
                  min={0}
                  max={100}
                  suffix="%"
                  onChange={(v) => updateEnhancement('shadowRemoval', v)}
                />
                <MiniSlider
                  label={isRtl ? 'السطوع' : 'Brightness'}
                  value={activePage.enhancements.brightness}
                  min={-40}
                  max={40}
                  onChange={(v) => updateEnhancement('brightness', v)}
                />
                <MiniSlider
                  label={isRtl ? 'التباين' : 'Contrast'}
                  value={activePage.enhancements.contrast}
                  min={-40}
                  max={50}
                  onChange={(v) => updateEnhancement('contrast', v)}
                />
                <MiniSlider
                  label={isRtl ? 'الحدة والوضوح' : 'Sharpness'}
                  value={activePage.enhancements.sharpness}
                  min={0}
                  max={100}
                  suffix="%"
                  onChange={(v) => updateEnhancement('sharpness', v)}
                />
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdatePage(activePage.id, (prev) => ({
                        ...prev,
                        enhancements: DEFAULT_ENHANCEMENTS,
                      }))
                    }
                    className="min-h-[32px] px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{isRtl ? 'إعادة ضبط' : 'Reset'}</span>
                  </button>
                  {pages.length > 1 && onApplyEnhancementsToAll && (
                    <button
                      type="button"
                      onClick={() => onApplyEnhancementsToAll(activePage.enhancements)}
                      className="flex-1 min-h-[32px] px-2.5 rounded-lg bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-900 text-[11px] font-bold cursor-pointer"
                    >
                      {isRtl
                        ? `تطبيق هذا النمط على الكل (${pages.length})`
                        : `Apply style to all (${pages.length})`}
                    </button>
                  )}
                </div>
              </div>
            )}

            {!showSliders && pages.length > 1 && onApplyFilterToAll && (
              <button
                type="button"
                onClick={() => onApplyFilterToAll(activePage.enhancements.filter)}
                className="w-full min-h-[34px] px-3 py-1 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-900 text-[11px] font-semibold transition-colors cursor-pointer"
              >
                {isRtl
                  ? `تطبيق هذا النمط على كل الصفحات (${pages.length})`
                  : `Apply filter to all ${pages.length} pages`}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Batch Thumbnails Strip + Mode Switcher & Explicit Approval/Save Actions */}
      <div className="bg-white border border-slate-200/80 rounded-3xl p-3.5 sm:p-4 space-y-3 shadow-xs">
        {pages.length > 1 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={activeIndex <= 0}
              onClick={() => onSelectPage(pages[activeIndex - 1].id)}
              aria-label={isRtl ? 'السابق' : 'Previous'}
              className="min-h-[44px] min-w-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-35 flex items-center justify-center text-slate-700 cursor-pointer shrink-0"
            >
              {isRtl ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>

            <div className="flex-1 flex items-center gap-2 overflow-x-auto pb-1">
              {pages.map((p, idx) => {
                const isSelected = p.id === activePage.id;
                return (
                  <div
                    key={p.id}
                    draggable
                    onDragStart={() => setDraggedPageId(p.id)}
                    onDragOver={(e) => {
                      if (draggedPageId && draggedPageId !== p.id) {
                        e.preventDefault();
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (draggedPageId && draggedPageId !== p.id && onReorderPage) {
                        onReorderPage(draggedPageId, p.id);
                      }
                      setDraggedPageId(null);
                    }}
                    onDragEnd={() => setDraggedPageId(null)}
                    className={`relative p-1.5 rounded-xl border flex items-center gap-2 shrink-0 transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-teal-700 bg-teal-50 ring-2 ring-teal-600/20'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    } ${draggedPageId === p.id ? 'opacity-50' : ''}`}
                    onClick={() => onSelectPage(p.id)}
                  >
                    <img
                      src={p.id === activePage.id && livePreviewUrl ? livePreviewUrl : p.processedDataUrl}
                      alt={p.title}
                      className="w-10 h-12 rounded-lg object-cover bg-white border border-slate-200"
                    />
                    <div className="text-start pe-1">
                      <span className="block text-xs font-mono-num font-bold text-slate-900">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="block text-[10px] font-semibold text-teal-700">
                        {p.cropApproved
                          ? isRtl
                            ? 'تمت المراجعة'
                            : 'Ready'
                          : isRtl
                            ? 'مراجعة'
                            : 'Review'}
                      </span>
                      {onMovePage && (
                        <div className="flex items-center gap-1 mt-1" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => onMovePage(p.id, -1)}
                            aria-label={isRtl ? 'تقديم' : 'Move earlier'}
                            className="w-5 h-5 rounded bg-slate-100 hover:bg-slate-200 disabled:opacity-30 flex items-center justify-center text-slate-700"
                          >
                            {isRtl ? <ChevronRight className="w-3 h-3" /> : <ChevronLeft className="w-3 h-3" />}
                          </button>
                          <button
                            type="button"
                            disabled={idx === pages.length - 1}
                            onClick={() => onMovePage(p.id, 1)}
                            aria-label={isRtl ? 'تأخير' : 'Move later'}
                            className="w-5 h-5 rounded bg-slate-100 hover:bg-slate-200 disabled:opacity-30 flex items-center justify-center text-slate-700"
                          >
                            {isRtl ? <ChevronLeft className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              disabled={activeIndex >= pages.length - 1}
              onClick={() => onSelectPage(pages[activeIndex + 1].id)}
              aria-label={isRtl ? 'التالي' : 'Next'}
              className="min-h-[44px] min-w-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-35 flex items-center justify-center text-slate-700 cursor-pointer shrink-0"
            >
              {isRtl ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
          </div>
        )}

        {/* Primary Approval + Save in Timestamped Folder */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleApproveCurrentPage}
            className="flex-1 min-w-[180px] min-h-[48px] px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Check className="w-5 h-5 shrink-0" />
            <span>
              {pages.length > 1 && activeIndex < pages.length - 1
                ? isRtl
                  ? 'موافق على الصفحة ← التالية'
                  : 'Approve Page → Next'
                : isRtl
                  ? 'اعتماد التعديل والمتابعة'
                  : 'Approve & Continue'}
            </span>
          </button>

          {pages.length > 1 && (
            <button
              type="button"
              onClick={() => handleApproveAll(preferCardNext ? 'card-a4' : 'edit')}
              className="min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <CheckCheck className="w-4 h-4 text-teal-400" />
              <span>
                {isRtl
                  ? `اعتماد الكل (${pages.length})`
                  : `Approve All (${pages.length})`}
              </span>
            </button>
          )}

          {onSaveBatchToArchive && (
            <button
              type="button"
              onClick={onSaveBatchToArchive}
              className="min-h-[48px] px-3.5 py-2.5 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-900 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <FolderCheck className="w-4 h-4 text-teal-700" />
              <span>{isRtl ? 'حفظ في المجلد' : 'Save Folder'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onBackToCapture}
            className="min-h-[48px] px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4 text-teal-700" />
            <span>{isRtl ? 'إضافة صور للمجلد' : 'Add Photos'}</span>
          </button>
        </div>

        {/* Direct Mode-Switch Strip: PDF, Card A4, Word, Excel, Print */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold text-slate-500 me-1">
            {isRtl ? 'تحويل أو متابعة كـ:' : 'Switch mode to:'}
          </span>
          <button
            type="button"
            onClick={() => handleApproveAll('export')}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>{isRtl ? 'ملف PDF' : 'PDF'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleApproveAll('word')}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{isRtl ? 'ملف Word' : 'Word (.docx)'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleApproveAll('excel')}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{isRtl ? 'جدول Excel' : 'Excel (.xlsx)'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleApproveAll('card-a4')}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>{isRtl ? 'بطاقة A4 1:1' : 'Card A4'}</span>
          </button>
          {onPrintBatch && (
            <button
              type="button"
              onClick={onPrintBatch}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-teal-700" />
              <span>{isRtl ? 'طباعة' : 'Print'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

interface MiniSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  suffix?: string;
  onChange: (val: number) => void;
}

const MiniSlider: React.FC<MiniSliderProps> = ({
  label,
  value,
  min,
  max,
  suffix = '',
  onChange,
}) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-[11px]">
      <span className="font-semibold text-slate-700">{label}</span>
      <span className="font-mono-num text-teal-700 font-bold" dir="ltr">
        {value > 0 && min < 0 ? `+${value}` : value}
        {suffix}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-teal-700"
    />
  </div>
);
