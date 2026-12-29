import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileDown,
  FileSpreadsheet,
  FileText,
  FolderCheck,
  ImagePlus,
  MoreVertical,
  PenTool,
  Pencil,
  Plus,
  Printer,
  RotateCw,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { EnhancementSettings, FilterPreset, Language, ScannedPage } from '../types';

interface BatchReviewViewProps {
  lang: Language;
  pages: ScannedPage[];
  activePageId: string | null;
  activeBatchName?: string | null;
  preferCardNext?: boolean;
  canUndo?: boolean;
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
  onDeletePage: (id: string) => void;
  onMovePage?: (id: string, delta: -1 | 1) => void;
  onReorderPage?: (fromId: string, toId: string) => void;
  onApplyFilterToAll?: (filter: FilterPreset) => void;
  onApplyEnhancementsToAll?: (enhancements: EnhancementSettings) => void;
  onRenameActiveBatch?: (newName: string) => Promise<void>;
  onSaveBatchToArchive?: () => void;
  onBackToFiles?: () => void;
  onAppendPhotos?: (files: FileList) => Promise<void>;
  onShareFolderPdf?: (selectedIds?: string[]) => Promise<void>;
  onStartRetakePage?: (pageId: string) => void;
  onReplacePageFromFile?: (pageId: string, file: File) => Promise<void>;
  onPrintBatch?: (selectedPageIds?: string[]) => void;
  onApproveAllAndContinue: (
    target: 'edit' | 'export' | 'card-a4' | 'word' | 'excel' | 'signature'
  ) => void;
  onBackToCapture: () => void;
}

export const BatchReviewView: React.FC<BatchReviewViewProps> = ({
  lang,
  pages,
  activePageId,
  activeBatchName,
  onSelectPage,
  onRotatePage,
  onSmartEnhancePage,
  onDeletePage,
  onMovePage,
  onReorderPage,
  onRenameActiveBatch,
  onSaveBatchToArchive,
  onBackToFiles,
  onAppendPhotos,
  onShareFolderPdf,
  onStartRetakePage,
  onReplacePageFromFile,
  onPrintBatch,
  onApproveAllAndContinue,
  onBackToCapture,
}) => {
  const isRtl = lang === 'ar';
  const [editingBatchName, setEditingBatchName] = useState(false);
  const [batchNameDraft, setBatchNameDraft] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [viewerPageId, setViewerPageId] = useState<string | null>(null);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [draggedPageId, setDraggedPageId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [enhancingPageId, setEnhancingPageId] = useState<string | null>(null);

  const appendGalleryInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const replaceTargetIdRef = useRef<string | null>(null);

  const activeIndex = Math.max(
    0,
    pages.findIndex((p) => p.id === activePageId)
  );
  const activePage = pages[activeIndex] ?? pages[0] ?? null;

  const viewerIndex = viewerPageId
    ? pages.findIndex((p) => p.id === viewerPageId)
    : -1;
  const viewerPage = viewerIndex >= 0 ? pages[viewerIndex] : null;
  const idFrontPage = pages.find((p) => p.cardRole === 'front') ?? null;
  const idBackPage = pages.find((p) => p.cardRole === 'back') ?? null;
  const hasIdCardPair = Boolean(idFrontPage && idBackPage && idFrontPage.id !== idBackPage.id);

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const commitBatchRename = async () => {
    const trimmed = batchNameDraft.trim();
    if (trimmed && trimmed !== activeBatchName && onRenameActiveBatch) {
      await onRenameActiveBatch(trimmed);
    }
    setEditingBatchName(false);
  };

  const handleOpenEditPage = (pageId?: string) => {
    const targetId = pageId || selectedIds[0] || activePage?.id;
    if (targetId) {
      onSelectPage(targetId);
    }
    setViewerPageId(null);
    onApproveAllAndContinue('edit');
  };

  const handleOpenSignaturePage = () => {
    const targetId = selectedIds[0] || activePage?.id;
    if (targetId) {
      onSelectPage(targetId);
    }
    onApproveAllAndContinue('signature');
  };

  if (pages.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-3xl p-8 text-center max-w-lg mx-auto my-8 space-y-4 shadow-xs">
        <p className="text-base font-bold text-slate-900">
          {isRtl ? 'المجلد فارغ حالياً' : 'This folder is currently empty'}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={onBackToCapture}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
          >
            <Camera className="w-4 h-4" />
            <span>{isRtl ? 'التقاط صور بالكاميرا' : 'Capture Photos'}</span>
          </button>
          {onBackToFiles && (
            <button
              type="button"
              onClick={onBackToFiles}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold cursor-pointer"
            >
              {isRtl ? 'العودة للملفات' : 'Back to Files'}
            </button>
          )}
        </div>
      </div>
    );
  }

  const displayFolderTitle =
    activeBatchName ||
    (isRtl ? `مجلد المستندات (${pages.length})` : `Scan Folder (${pages.length})`);

  return (
    <div className="flex flex-col min-h-[calc(100vh-11rem)] bg-[#F4F6F9] rounded-3xl border border-slate-200/80 overflow-hidden shadow-xs relative">
      <input
        ref={appendGalleryInputRef}
        type="file"
        accept="image/*,application/pdf,.pdf"
        multiple
        className="hidden"
        onChange={async (e) => {
          if (e.target.files?.length && onAppendPhotos) {
            await onAppendPhotos(e.target.files);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/*,application/pdf,.pdf"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          const targetId = replaceTargetIdRef.current;
          if (file && targetId && onReplacePageFromFile) {
            await onReplacePageFromFile(targetId, file);
          }
          replaceTargetIdRef.current = null;
          e.target.value = '';
        }}
      />

      {/* Top Folder Header Bar (Matches Screenshot 1) */}
      <div className="bg-white border-b border-slate-200 px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2 relative z-20">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => {
              if (onBackToFiles) {
                onBackToFiles();
              } else if (onSaveBatchToArchive) {
                onSaveBatchToArchive();
              } else {
                onBackToCapture();
              }
            }}
            aria-label={isRtl ? 'رجوع' : 'Back'}
            className="w-9 h-9 rounded-xl hover:bg-slate-100 text-slate-800 flex items-center justify-center shrink-0 cursor-pointer"
          >
            {isRtl ? <ArrowRight className="w-5 h-5" /> : <ArrowLeft className="w-5 h-5" />}
          </button>

          {editingBatchName ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void commitBatchRename();
              }}
              className="flex items-center gap-1 flex-1 max-w-xs"
            >
              <input
                type="text"
                autoFocus
                value={batchNameDraft}
                onChange={(e) => setBatchNameDraft(e.target.value)}
                onBlur={() => void commitBatchRename()}
                className="w-full min-h-[34px] px-2.5 rounded-lg border border-teal-600 bg-white text-sm font-bold text-slate-900 focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-[34px] px-2.5 rounded-lg bg-teal-700 text-white text-xs font-bold cursor-pointer"
              >
                <Check className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (!onRenameActiveBatch) return;
                setBatchNameDraft(displayFolderTitle);
                setEditingBatchName(true);
              }}
              className="flex items-center gap-1.5 min-w-0 text-start group cursor-pointer"
              title={isRtl ? 'اضغط لتغيير اسم المجلد' : 'Tap to rename folder'}
            >
              <span className="text-sm sm:text-base font-display font-bold text-slate-900 truncate max-w-[170px] sm:max-w-sm">
                {displayFolderTitle}
              </span>
              {onRenameActiveBatch && (
                <Pencil className="w-3.5 h-3.5 text-slate-500 group-hover:text-teal-700 shrink-0" />
              )}
            </button>
          )}
        </div>

        {/* Right/End Toolbar Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onApproveAllAndContinue('card-a4')}
            className="min-h-[34px] px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <span>{isRtl ? 'بطاقة +' : 'Card +'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectMode((s) => !s);
              if (selectMode) setSelectedIds([]);
            }}
            title={isRtl ? 'تحديد صفحات' : 'Select pages'}
            className={`min-h-[34px] px-2.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
              selectMode
                ? 'bg-teal-700 text-white'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {selectMode
                ? isRtl
                  ? 'إلغاء التحديد'
                  : 'Done'
                : isRtl
                  ? 'تحديد'
                  : 'Select'}
            </span>
          </button>

          {onPrintBatch && (
            <button
              type="button"
              onClick={() =>
                onPrintBatch(selectedIds.length > 0 ? selectedIds : undefined)
              }
              title={
                selectedIds.length > 0
                  ? isRtl
                    ? `طباعة المحدد (${selectedIds.length})`
                    : `Print Selected (${selectedIds.length})`
                  : isRtl
                    ? 'طباعة الملف بالكامل'
                    : 'Print All'
              }
              className="min-h-[34px] px-2.5 rounded-lg bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {selectedIds.length > 0
                  ? isRtl
                    ? `طباعة (${selectedIds.length})`
                    : `Print (${selectedIds.length})`
                  : isRtl
                    ? 'طباعة'
                    : 'Print'}
              </span>
            </button>
          )}

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowMoreMenu((v) => !v)}
              aria-label={isRtl ? 'المزيد' : 'More'}
              className="w-9 h-9 rounded-xl hover:bg-slate-100 text-slate-700 flex items-center justify-center cursor-pointer"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
            {showMoreMenu && (
              <div className="absolute end-0 top-10 w-52 bg-white rounded-2xl border border-slate-200 shadow-xl py-1.5 z-30">
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    onApproveAllAndContinue('export');
                  }}
                  className="w-full px-3.5 py-2.5 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                >
                  <FileDown className="w-4 h-4 text-rose-600" />
                  <span>{isRtl ? 'تصدير PDF وحفظ' : 'Export & Save PDF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    onApproveAllAndContinue('excel');
                  }}
                  className="w-full px-3.5 py-2.5 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                  <span>{isRtl ? 'استخراج إلى Excel' : 'Extract to Excel'}</span>
                </button>
                {onSaveBatchToArchive && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      onSaveBatchToArchive();
                    }}
                    className="w-full px-3.5 py-2.5 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                  >
                    <FolderCheck className="w-4 h-4 text-teal-700" />
                    <span>{isRtl ? 'حفظ والعودة للملفات' : 'Save & Back to Files'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Sub-info / Quick Selection Action Strip */}
      {(selectMode || selectedIds.length > 0) && (
        <div className="bg-teal-50 border-b border-teal-200 px-4 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-teal-900">
            <span>
              {isRtl
                ? `تم تحديد ${selectedIds.length} من ${pages.length} صفحات`
                : `${selectedIds.length} of ${pages.length} selected`}
            </span>
            <button
              type="button"
              onClick={() =>
                setSelectedIds(
                  selectedIds.length === pages.length ? [] : pages.map((p) => p.id)
                )
              }
              className="underline text-teal-700 cursor-pointer"
            >
              {selectedIds.length === pages.length
                ? isRtl
                  ? 'إلغاء الكل'
                  : 'Deselect All'
                : isRtl
                  ? 'تحديد الكل'
                  : 'Select All'}
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            {onPrintBatch && (
              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={() => onPrintBatch(selectedIds)}
                className="min-h-[32px] px-3 rounded-lg bg-teal-700 hover:bg-teal-600 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{isRtl ? 'طباعة المحدد' : 'Print Selected'}</span>
              </button>
            )}
            {selectedIds.length === 1 && (
              <button
                type="button"
                onClick={() => handleOpenEditPage(selectedIds[0])}
                className="min-h-[32px] px-3 rounded-lg bg-white border border-teal-300 text-teal-900 text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{isRtl ? 'تعديل الصورة' : 'Edit Photo'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main 2-Column Clean Page Grid (Exact CamScanner Folder Gallery Layout) */}
      <div className="flex-1 p-3.5 sm:p-5 overflow-y-auto">
        {hasIdCardPair && idFrontPage && idBackPage && (
          <div className="max-w-5xl mx-auto mb-4 rounded-2xl border border-teal-200 bg-teal-50/70 p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {/* Mini A4 combined preview */}
              <div className="w-12 h-16 bg-white rounded-md border border-teal-300 shadow-xs p-1 flex flex-col items-center justify-center gap-1 shrink-0">
                <img
                  src={idFrontPage.processedDataUrl}
                  alt="Front"
                  className="w-full h-5 object-cover rounded-[2px] border border-slate-200"
                />
                <img
                  src={idBackPage.processedDataUrl}
                  alt="Back"
                  className="w-full h-5 object-cover rounded-[2px] border border-slate-200"
                />
              </div>
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold text-teal-950 truncate">
                  {isRtl
                    ? 'الوجه والظهر مدمجان في ورقة A4 واحدة'
                    : 'Front & Back combined on 1 A4 sheet'}
                </p>
                <p className="text-[11px] text-teal-800 mt-0.5 leading-relaxed">
                  {isRtl
                    ? 'عند الطباعة أو المشاركة أو تصدير PDF سيظهران معاً في صفحة واحدة.'
                    : 'Printing, sharing, or exporting PDF will keep both sides on one single page.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onApproveAllAndContinue('card-a4')}
              className="min-h-[38px] px-3.5 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <CreditCard className="w-4 h-4" />
              <span>{isRtl ? 'عرض الورقة A4' : 'Open A4 Sheet'}</span>
            </button>
          </div>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-5 max-w-5xl mx-auto">
          {pages.map((page, idx) => {
            const isSelected = selectedIds.includes(page.id);
            const isCurrent = page.id === activePage?.id;
            const pageNum = String(idx + 1).padStart(2, '0');
            return (
              <div
                key={page.id}
                draggable
                onDragStart={() => setDraggedPageId(page.id)}
                onDragOver={(e) => {
                  if (draggedPageId && draggedPageId !== page.id) e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (draggedPageId && draggedPageId !== page.id && onReorderPage) {
                    onReorderPage(draggedPageId, page.id);
                  }
                  setDraggedPageId(null);
                }}
                onDragEnd={() => setDraggedPageId(null)}
                className={`group flex flex-col items-center gap-2 transition-all ${
                  draggedPageId === page.id ? 'opacity-50' : ''
                }`}
              >
                <div
                  onClick={() => {
                    onSelectPage(page.id);
                    if (selectMode) {
                      toggleSelectId(page.id);
                    } else {
                      setViewerPageId(page.id);
                    }
                  }}
                  className={`relative w-full aspect-[3/4] rounded-xl bg-white overflow-hidden cursor-pointer transition-all shadow-sm hover:shadow-md ${
                    isSelected
                      ? 'ring-3 ring-teal-600 border border-teal-600'
                      : isCurrent
                        ? 'border-2 border-teal-600/60'
                        : 'border border-slate-200/90 hover:border-slate-300'
                  }`}
                >
                  <img
                    src={page.processedDataUrl}
                    alt={page.title}
                    className="w-full h-full object-contain bg-white p-1"
                  />

                  {/* Top-start Selection Checkbox */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSelectId(page.id);
                    }}
                    aria-label={isRtl ? 'تحديد للطباعة' : 'Select page'}
                    className={`absolute top-2 start-2 w-6 h-6 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-teal-600 text-white shadow-sm'
                        : selectMode
                          ? 'bg-white/95 border border-slate-400 text-transparent'
                          : 'bg-white/85 border border-slate-300 text-transparent opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>

                  {/* Top-end Quick Single-Page Print */}
                  {onPrintBatch && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onPrintBatch([page.id]);
                      }}
                      title={isRtl ? `طباعة صفحة ${pageNum}` : `Print page ${pageNum}`}
                      className="absolute top-2 end-2 w-7 h-7 rounded-lg bg-white/95 hover:bg-teal-700 text-slate-700 hover:text-white border border-slate-200 shadow-xs flex items-center justify-center opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-all cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {/* Quick Edit Corner Icon (only triggers Edit when user clicks it!) */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenEditPage(page.id);
                    }}
                    title={isRtl ? 'تحرير وقص هذه الصورة' : 'Edit this page'}
                    className="absolute bottom-2 end-2 w-7 h-7 rounded-lg bg-slate-900/80 hover:bg-teal-700 text-white shadow-xs flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Centered Page Number + Touch-Friendly Reorder Arrows */}
                <div className="flex items-center justify-center gap-1.5 select-none">
                  {onMovePage && pages.length > 1 && (
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={(e) => {
                        e.stopPropagation();
                        onMovePage(page.id, -1);
                      }}
                      aria-label={isRtl ? 'تقديم الصفحة' : 'Move page earlier'}
                      className="w-6 h-6 rounded-full bg-white border border-slate-200 text-slate-600 hover:bg-teal-50 hover:text-teal-700 hover:border-teal-300 disabled:opacity-30 flex items-center justify-center transition-colors cursor-pointer disabled:cursor-default"
                    >
                      {isRtl ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
                    </button>
                  )}
                  <span className="text-xs font-mono-num font-bold text-slate-600 min-w-[20px] text-center">
                    {pageNum}
                  </span>
                  {onMovePage && pages.length > 1 && (
                    <button
                      type="button"
                      disabled={idx === pages.length - 1}
                      onClick={(e) => {
                        e.stopPropagation();
                        onMovePage(page.id, 1);
                      }}
                      aria-label={isRtl ? 'تأخير الصفحة' : 'Move page later'}
                      className="w-6 h-6 rounded-full bg-white border border-slate-200 text-slate-600 hover:bg-teal-50 hover:text-teal-700 hover:border-teal-300 disabled:opacity-30 flex items-center justify-center transition-colors cursor-pointer disabled:cursor-default"
                    >
                      {isRtl ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Action Bar (Matches Screenshot 1: إضافة | تحرير | مشاركة | إلى Word | التوقيع | طباعة) */}
      <div className="bg-white border-t border-slate-200 px-2 sm:px-4 py-2 relative z-20">
        {showAddMenu && (
          <div className="absolute bottom-16 start-3 bg-white border border-slate-200 rounded-2xl shadow-xl p-1.5 flex flex-col gap-1 z-30 min-w-[180px]">
            <button
              type="button"
              onClick={() => {
                setShowAddMenu(false);
                onBackToCapture();
              }}
              className="px-3 py-2 rounded-xl hover:bg-slate-50 text-xs font-bold text-slate-800 flex items-center gap-2 cursor-pointer"
            >
              <Camera className="w-4 h-4 text-teal-700" />
              <span>{isRtl ? 'التقاط بالكاميرا' : 'Scan with Camera'}</span>
            </button>
            {onAppendPhotos && (
              <button
                type="button"
                onClick={() => {
                  setShowAddMenu(false);
                  appendGalleryInputRef.current?.click();
                }}
                className="px-3 py-2 rounded-xl hover:bg-slate-50 text-xs font-bold text-slate-800 flex items-center gap-2 cursor-pointer"
              >
                <ImagePlus className="w-4 h-4 text-sky-600" />
                <span>{isRtl ? 'إضافة صور من الجهاز' : 'Import Photos'}</span>
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-6 gap-1 max-w-2xl mx-auto">
          <button
            type="button"
            onClick={() => setShowAddMenu((v) => !v)}
            className="flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl hover:bg-slate-100 text-slate-800 cursor-pointer"
          >
            <Plus className="w-5 h-5 text-slate-800" />
            <span className="text-[11px] font-semibold">{isRtl ? 'إضافة' : 'Add'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenEditPage()}
            className="flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl hover:bg-slate-100 text-slate-800 cursor-pointer"
          >
            <SlidersHorizontal className="w-5 h-5 text-slate-800" />
            <span className="text-[11px] font-semibold">{isRtl ? 'تحرير' : 'Edit'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (onShareFolderPdf) {
                void onShareFolderPdf(selectedIds.length > 0 ? selectedIds : undefined);
              } else {
                onApproveAllAndContinue('export');
              }
            }}
            className="flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl hover:bg-slate-100 text-slate-800 cursor-pointer"
          >
            <Share2 className="w-5 h-5 text-slate-800" />
            <span className="text-[11px] font-semibold">{isRtl ? 'مشاركة' : 'Share'}</span>
          </button>

          <button
            type="button"
            onClick={() => onApproveAllAndContinue('word')}
            className="flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl hover:bg-slate-100 text-slate-800 cursor-pointer"
          >
            <FileText className="w-5 h-5 text-slate-800" />
            <span className="text-[11px] font-semibold">{isRtl ? 'إلى Word' : 'To Word'}</span>
          </button>

          <button
            type="button"
            onClick={handleOpenSignaturePage}
            className="flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl hover:bg-slate-100 text-slate-800 cursor-pointer"
          >
            <PenTool className="w-5 h-5 text-slate-800" />
            <span className="text-[11px] font-semibold">{isRtl ? 'التوقيع' : 'Sign'}</span>
          </button>

          <button
            type="button"
            onClick={() => onPrintBatch?.(selectedIds.length > 0 ? selectedIds : undefined)}
            className="flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl hover:bg-teal-50 text-teal-800 cursor-pointer"
          >
            <Printer className="w-5 h-5 text-teal-700" />
            <span className="text-[11px] font-bold">{isRtl ? 'طباعة' : 'Print'}</span>
          </button>
        </div>
      </div>

      {/* Full-Page Clean Preview Lightbox Modal (Opens on tap; Edit only when requested!) */}
      {viewerPage && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-xs flex flex-col">
          {/* Lightbox Header */}
          <div className="px-4 py-3 flex items-center justify-between text-white border-b border-white/10">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setViewerPageId(null)}
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <p className="text-sm font-bold truncate">{viewerPage.title}</p>
                <p className="text-[11px] text-slate-300 font-mono-num">
                  {String(viewerIndex + 1).padStart(2, '0')} /{' '}
                  {String(pages.length).padStart(2, '0')}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {onPrintBatch && (
                <button
                  type="button"
                  onClick={() => onPrintBatch([viewerPage.id])}
                  className="min-h-[38px] px-3 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>{isRtl ? 'طباعة هذه الصفحة' : 'Print Page'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleOpenEditPage(viewerPage.id)}
                className="min-h-[38px] px-3 rounded-xl bg-white text-slate-900 hover:bg-slate-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <SlidersHorizontal className="w-4 h-4 text-teal-700" />
                <span>{isRtl ? 'تحرير / قص' : 'Edit / Crop'}</span>
              </button>
            </div>
          </div>

          {/* Image Stage */}
          <div className="flex-1 relative flex items-center justify-center p-4 overflow-hidden">
            {viewerIndex > 0 && (
              <button
                type="button"
                onClick={() => setViewerPageId(pages[viewerIndex - 1].id)}
                className="absolute start-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                {isRtl ? <ChevronRight className="w-5 h-5" /> : <ChevronLeft className="w-5 h-5" />}
              </button>
            )}

            <img
              src={viewerPage.processedDataUrl}
              alt={viewerPage.title}
              className="max-w-full max-h-full object-contain rounded-lg shadow-2xl bg-white"
            />

            {viewerIndex < pages.length - 1 && (
              <button
                type="button"
                onClick={() => setViewerPageId(pages[viewerIndex + 1].id)}
                className="absolute end-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                {isRtl ? <ChevronLeft className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
              </button>
            )}
          </div>

          {/* Lightbox Bottom Bar */}
          <div className="px-4 py-3 border-t border-white/10 flex flex-wrap items-center justify-center gap-2 text-white">
            {onSmartEnhancePage && (
              <button
                type="button"
                disabled={enhancingPageId === viewerPage.id}
                onClick={async () => {
                  setEnhancingPageId(viewerPage.id);
                  try {
                    await onSmartEnhancePage(viewerPage.id);
                  } finally {
                    setEnhancingPageId(null);
                  }
                }}
                className="min-h-[38px] px-3 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles
                  className={`w-4 h-4 text-amber-300 ${
                    enhancingPageId === viewerPage.id ? 'animate-spin' : ''
                  }`}
                />
                <span>
                  {enhancingPageId === viewerPage.id
                    ? isRtl
                      ? 'جاري التحسين...'
                      : 'Enhancing...'
                    : isRtl
                      ? 'تحسين ذكي للظلال'
                      : 'Smart Shadow Fix'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onRotatePage(viewerPage.id, 90)}
              className="min-h-[38px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
              <span>{isRtl ? 'تدوير 90°' : 'Rotate 90°'}</span>
            </button>
            {onStartRetakePage && (
              <button
                type="button"
                onClick={() => {
                  const id = viewerPage.id;
                  setViewerPageId(null);
                  onStartRetakePage(id);
                }}
                className="min-h-[38px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-4 h-4 text-amber-400" />
                <span>{isRtl ? 'إعادة التقاط' : 'Retake'}</span>
              </button>
            )}
            {onReplacePageFromFile && (
              <button
                type="button"
                onClick={() => {
                  replaceTargetIdRef.current = viewerPage.id;
                  replaceInputRef.current?.click();
                }}
                className="min-h-[38px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <ImagePlus className="w-4 h-4 text-teal-400" />
                <span>{isRtl ? 'استبدال' : 'Replace'}</span>
              </button>
            )}
            {confirmDeleteId === viewerPage.id ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const nextPage = pages[viewerIndex + 1] ?? pages[viewerIndex - 1] ?? null;
                    onDeletePage(viewerPage.id);
                    setConfirmDeleteId(null);
                    setViewerPageId(nextPage ? nextPage.id : null);
                  }}
                  className="min-h-[38px] px-3 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
                >
                  {isRtl ? 'تأكيد الحذف' : 'Confirm Delete'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="min-h-[38px] px-3 rounded-xl bg-white/15 text-xs cursor-pointer"
                >
                  {isRtl ? 'إلغاء' : 'Cancel'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteId(viewerPage.id)}
                className="min-h-[38px] px-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>{isRtl ? 'حذف' : 'Delete'}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
