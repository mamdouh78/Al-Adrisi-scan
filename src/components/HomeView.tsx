import React, { useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudOff,
  ExternalLink,
  Eye,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  ImagePlus,
  Lock,
  Plus,
  Printer,
  ScanLine,
  Search,
  Share2,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { ToolIcon, VisualToolIconId } from './ToolIcon';
import appIconUrl from '../assets/images/al_idrisi_icon.png';
import rafiqIconUrl from '../assets/images/rafiq_quran_icon_1796767379946.jpg';
import {
  AL_IDRISI_FACEBOOK_URL,
  APP_VERSION,
  DESIGNER_CREDIT_AR,
  DESIGNER_CREDIT_EN,
} from '../config/appInfo';
import {
  GoogleUserProfile,
  Language,
  SavedDocumentRecord,
  ScanBatchFolder,
  ScannedPage,
} from '../types';
import { formatBytes } from '../utils/exportUtils';

interface HomeViewProps {
  lang: Language;
  pages: ScannedPage[];
  scanBatches: ScanBatchFolder[];
  activeBatchId: string | null;
  savedDocs: SavedDocumentRecord[];
  googleUser: GoogleUserProfile | null;
  effectiveOnline: boolean;
  rafiqQuranUrl: string;
  onSearchFiles: (q: string) => void;
  onOpenCapture: () => void;
  onContinueCurrentCapture: () => void;
  onOpenScanBatch: (
    batchId: string,
    nextView?: 'batch-review' | 'edit' | 'capture' | 'export'
  ) => void;
  onAppendPhotosToBatch: (batchId: string, files: FileList) => Promise<void>;
  onPrintPages: () => void;
  onPrintScanBatch: (batchId: string) => void;
  onPrintSavedDoc: (doc: SavedDocumentRecord) => Promise<void>;
  onEditSavedDoc: (doc: SavedDocumentRecord) => Promise<void>;
  onShareSavedDoc: (doc: SavedDocumentRecord) => void;
  onOpenIdCard: () => void;
  onOpenOcr: () => void;
  onOpenExport: () => void;
  onOpenTools: () => void;
  onOpenFiles: () => void;
  onOpenSync: () => void;
  onEditPage: (pageId: string) => void;
  onScanHardware?: () => Promise<void>;
  onImportPhotos: (files: FileList) => Promise<void>;
  onLoadSampleDoc: () => Promise<void>;
}

export const HomeView: React.FC<HomeViewProps> = ({
  lang,
  pages,
  scanBatches,
  activeBatchId,
  savedDocs,
  googleUser,
  effectiveOnline,
  rafiqQuranUrl,
  onSearchFiles,
  onOpenCapture,
  onContinueCurrentCapture,
  onOpenScanBatch,
  onAppendPhotosToBatch,
  onPrintPages,
  onPrintScanBatch,
  onPrintSavedDoc,
  onEditSavedDoc,
  onShareSavedDoc,
  onOpenIdCard,
  onOpenOcr,
  onOpenExport,
  onOpenTools,
  onOpenFiles,
  onOpenSync,
  onEditPage,
  onImportPhotos,
  onLoadSampleDoc,
  onScanHardware,
}) => {
  const isRtl = lang === 'ar';
  const [searchQuery, setSearchQuery] = useState('');
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const appendBatchInputRef = useRef<HTMLInputElement | null>(null);
  const appendBatchIdRef = useRef<string | null>(null);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchFiles(searchQuery);
  };

  const quickActions: {
    id: string;
    iconId: VisualToolIconId;
    label: string;
    onClick: () => void;
  }[] = [
    {
      id: 'scan',
      iconId: 'smart-scan',
      label: isRtl ? 'المسح الضوئي' : 'Smart Scan',
      onClick: onOpenCapture,
    },
    {
      id: 'pdf-tools',
      iconId: 'to-pdf',
      label: isRtl ? 'أدوات PDF' : 'PDF Tools',
      onClick: onOpenExport,
    },
    {
      id: 'import-photos',
      iconId: 'import-photos',
      label: isRtl ? 'استيراد صور' : 'Import Photos',
      onClick: () => photoInputRef.current?.click(),
    },
    {
      id: 'import-files',
      iconId: 'import-files',
      label: isRtl ? 'استيراد ملفات' : 'Import Files',
      onClick: () => fileInputRef.current?.click(),
    },
    {
      id: 'id-card',
      iconId: 'id-card',
      label: isRtl ? 'بطاقة ID' : 'ID Card 1:1',
      onClick: onOpenIdCard,
    },
    {
      id: 'ocr',
      iconId: 'extract-text',
      label: isRtl ? 'استخراج النص' : 'Extract Text',
      onClick: onOpenOcr,
    },
    {
      id: 'ai-clean',
      iconId: 'sample-doc',
      label: isRtl ? 'مستند تجريبي' : 'Try Sample',
      onClick: onLoadSampleDoc,
    },
    {
      id: 'all-tools',
      iconId: 'all-tools',
      label: isRtl ? 'الكل' : 'All Tools',
      onClick: onOpenTools,
    },
  ];

  // Combine current active workspace batch + saved archived documents for "Recent"
  const filteredPages = pages.filter((p) =>
    !searchQuery.trim()
      ? true
      : p.title.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );
  const filteredBatches = scanBatches.filter((b) => {
    if (b.pages.length === 0 || b.id === activeBatchId) return false;
    if (searchQuery.trim() && !b.name.toLowerCase().includes(searchQuery.trim().toLowerCase())) {
      return false;
    }
    return true;
  });
  const filteredDocs = savedDocs.filter((d) =>
    !searchQuery.trim()
      ? true
      : d.name.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );
  const activeBatchName = scanBatches.find((b) => b.id === activeBatchId)?.name ?? null;

  const handleShareDoc = (doc: SavedDocumentRecord) => {
    if (doc.isLocked) {
      onOpenFiles();
      return;
    }
    onShareSavedDoc(doc);
  };

  return (
    <div className="space-y-5">
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={async (e) => {
          if (e.target.files?.length) {
            await onImportPhotos(e.target.files);
            e.target.value = '';
          }
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,application/pdf,.pdf"
        multiple
        className="hidden"
        onChange={async (e) => {
          if (e.target.files?.length) {
            await onImportPhotos(e.target.files);
            e.target.value = '';
          }
        }}
      />
      <input
        ref={appendBatchInputRef}
        type="file"
        accept="image/*,application/pdf,.pdf"
        multiple
        className="hidden"
        onChange={async (e) => {
          const targetId = appendBatchIdRef.current;
          if (e.target.files?.length && targetId) {
            await onAppendPhotosToBatch(targetId, e.target.files);
          }
          appendBatchIdRef.current = null;
          e.target.value = '';
        }}
      />

      {/* Chic Hero Command Card (Midnight Navy -> Deep Jade with Warm Amber Glow) */}
      <section className="hero-dark-surface relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0B253C] via-[#0E4D5D] to-[#0F766E] text-white p-4 sm:p-6 shadow-md border border-teal-900/30 mt-2 sm:mt-0">
        <div className="pointer-events-none absolute -top-20 -end-16 w-64 h-64 rounded-full bg-amber-400/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -start-12 w-56 h-56 rounded-full bg-teal-300/15 blur-3xl" />
        <div className="relative flex flex-col gap-3.5">
          <div className="flex items-center gap-3.5 min-w-0">
            <img
              src={appIconUrl}
              alt="I-Scan"
              referrerPolicy="no-referrer"
              className="w-20 h-20 sm:w-24 sm:h-24 object-contain shrink-0 drop-shadow-md"
            />
            <div className="min-w-0 space-y-0.5 sm:space-y-1">
              <h1 className="text-base sm:text-2xl font-display font-black tracking-tight text-white leading-snug">
                {isRtl ? 'I-Scan — مسح ذكي فائق السرعة' : 'I-Scan — Fast Smart Scanner'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-100 leading-relaxed line-clamp-2">
                {isRtl
                  ? 'قص تلقائي للحواف، فلاتر احترافية، بطاقة 1:1، وتحويل مباشر إلى PDF و Word و Excel.'
                  : 'Auto edge crop, clean filters, 1:1 ID A4 layout, and instant PDF, Word & Excel export.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 sm:gap-2 pt-1">
            <button
              type="button"
              onClick={onOpenCapture}
              className="min-h-[44px] sm:min-h-[46px] px-2 sm:px-3.5 py-2 sm:py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 active:scale-95 text-slate-950 text-[11px] sm:text-sm font-extrabold flex items-center justify-center gap-1.5 sm:gap-2 shadow-sm transition-all duration-300 cursor-pointer group hover:shadow-md"
            >
              <Camera className="w-4 h-4 shrink-0 transition-transform duration-300 group-hover:scale-125 group-hover:-rotate-12" />
              <span className="truncate">{isRtl ? 'التقاط مستند' : 'Scan Document'}</span>
            </button>
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              className="min-h-[44px] sm:min-h-[46px] px-2 sm:px-3.5 py-2 sm:py-2.5 rounded-xl bg-white/15 hover:bg-white/25 active:scale-95 border border-white/30 text-white text-[11px] sm:text-sm font-bold flex items-center justify-center gap-1.5 sm:gap-2 backdrop-blur-sm transition-all duration-300 cursor-pointer group hover:shadow-md"
            >
              <ImagePlus className="w-4 h-4 shrink-0 transition-transform duration-300 group-hover:scale-125 group-hover:rotate-6" />
              <span className="truncate">{isRtl ? 'استيراد صور' : 'Import Photos'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Top Search Bar + Sync Trigger */}
      <div className="flex items-center gap-2.5">
        <form onSubmit={handleSearchSubmit} className="flex-1 relative">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isRtl ? 'بحث في المستندات والمجلدات...' : 'Search scans and folders...'}
            className="w-full min-h-[46px] ps-10 pe-4 rounded-2xl bg-white border border-slate-200/90 shadow-xs text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
          />
        </form>

        <button
          type="button"
          onClick={onOpenSync}
          aria-label={isRtl ? 'حالة المزامنة السحابية' : 'Cloud Sync Status'}
          className="min-h-[46px] px-3.5 rounded-2xl bg-white border border-slate-200/90 shadow-xs hover:bg-slate-50 flex items-center gap-2 shrink-0 transition-colors cursor-pointer group"
        >
          {googleUser?.picture ? (
            <img
              src={googleUser.picture}
              alt={googleUser.name}
              referrerPolicy="no-referrer"
              className="w-6 h-6 rounded-full object-cover shrink-0 border border-teal-500 transition-transform duration-300 group-hover:scale-110"
            />
          ) : googleUser && effectiveOnline ? (
            <Cloud className="w-5 h-5 text-sky-600 shrink-0 transition-transform duration-300 group-hover:scale-115" />
          ) : (
            <CloudOff className="w-5 h-5 text-slate-500 shrink-0 transition-transform duration-300 group-hover:scale-115" />
          )}
          <span className="hidden sm:inline text-xs font-semibold text-slate-700 truncate max-w-[140px]" dir="auto">
            {googleUser
              ? googleUser.name
              : isRtl
                ? 'دخول Google / Drive'
                : 'Sign in Google'}
          </span>
        </button>
      </div>

      {/* 2x4 Quick Service Icon Grid (Custom Multi-Tone Tool Icons) */}
      <section className="bg-white border border-slate-200/80 rounded-3xl p-3 sm:p-5 shadow-xs">
        <div className="grid grid-cols-4 gap-y-4 sm:gap-y-5 gap-x-1 sm:gap-x-4">
          {quickActions.map((act, idx) => (
            <button
              key={act.id}
              type="button"
              onClick={act.onClick}
              className="flex flex-col items-center gap-1.5 sm:gap-2 group cursor-pointer min-h-[72px] sm:min-h-[78px] py-1 px-0.5 rounded-2xl hover:bg-slate-50/80 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 active:scale-95 min-w-0"
            >
              <div
                className="animate-icon-breath"
                style={{ animationDelay: `${(idx % 4) * 0.35}s` }}
              >
                <ToolIcon id={act.iconId} />
              </div>
              <span className="text-[10px] sm:text-xs font-semibold text-slate-800 text-center leading-tight line-clamp-2 w-full transition-colors duration-200 group-hover:text-teal-700">
                {act.label}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Recent Section ("الأخيرة") */}
      <section className="bg-white border border-slate-200/80 rounded-3xl p-4 sm:p-5 space-y-4 shadow-xs">
        <div className="flex items-center justify-between">
          <h2 className="text-base sm:text-lg font-display font-extrabold text-slate-900">
            {isRtl ? 'الأخيرة' : 'Recent'}
          </h2>
          <button
            type="button"
            onClick={onOpenFiles}
            className="min-h-[36px] px-2 text-xs sm:text-sm font-semibold text-teal-800 hover:text-teal-950 flex items-center gap-1 cursor-pointer"
          >
            <span>{isRtl ? 'عرض الكل' : 'View All'}</span>
            {isRtl ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        </div>

        {/* Empty State */}
        {filteredPages.length === 0 && filteredBatches.length === 0 && filteredDocs.length === 0 ? (
          <div className="py-10 px-4 text-center border border-dashed border-slate-200 rounded-2xl bg-slate-50/60 space-y-3">
            <FilePlus2 className="w-9 h-9 text-teal-700 mx-auto" />
            <div>
              <p className="text-sm font-bold text-slate-800">
                {isRtl ? 'ابدأ بمسح أول مستند أو بطاقة' : 'Scan or import your first document'}
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto leading-relaxed">
                {isRtl
                  ? 'التقط بالكاميرا أو استورد صوراً من المعرض ليتم قصها وتنظيفها تلقائياً في ثوانٍ.'
                  : 'Capture with camera or import gallery photos for instant auto-crop and shadow cleanup.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={onOpenCapture}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5"
              >
                <ScanLine className="w-4 h-4" />
                <span>{isRtl ? 'بدء المسح الضوئي' : 'Start Scanning'}</span>
              </button>
              <button
                type="button"
                onClick={onLoadSampleDoc}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs sm:text-sm font-semibold flex items-center gap-1.5"
              >
                <Sparkles className="w-4 h-4 text-teal-700" />
                <span>{isRtl ? 'تجربة مستند جاهز' : 'Try Sample Scan'}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Active Workspace Batch Card */}
            {filteredPages.length > 0 && (
              <div className="p-3.5 rounded-2xl border border-teal-400 bg-teal-50/75 space-y-3">
                <div
                  onClick={() =>
                    activeBatchId
                      ? onOpenScanBatch(activeBatchId, 'batch-review')
                      : onEditPage(filteredPages[0].id)
                  }
                  className="flex items-center gap-3.5 cursor-pointer"
                >
                  <img
                    src={filteredPages[0].processedDataUrl}
                    alt={filteredPages[0].title}
                    className="w-16 h-20 object-cover rounded-xl border border-slate-200 bg-white shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <FolderOpen className="w-4 h-4 text-teal-700 shrink-0" />
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                        {activeBatchName ||
                          (filteredPages.length === 1
                            ? filteredPages[0].title
                            : isRtl
                              ? `مجموعة مسح نشطة (${filteredPages.length} صفحات)`
                              : `Active Scan (${filteredPages.length} pages)`)}
                      </h3>
                    </div>
                    <p className="text-xs text-slate-500 mt-1 font-mono-num">
                      {new Date(filteredPages[0].createdAt).toLocaleDateString(
                        isRtl ? 'ar-EG' : 'en-US'
                      )}{' '}
                      · {filteredPages.length}{' '}
                      {isRtl ? (filteredPages.length === 1 ? 'صفحة' : 'صفحات') : 'pages'}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      activeBatchId
                        ? onOpenScanBatch(activeBatchId, 'batch-review')
                        : onEditPage(filteredPages[0].id)
                    }
                    className="min-h-[40px] px-2 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-800 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5 text-teal-700" />
                    <span>{isRtl ? 'فتح المجلد' : 'Open Folder'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onContinueCurrentCapture}
                    className="min-h-[40px] px-2 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-800 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-teal-700" />
                    <span>{isRtl ? 'إضافة صور' : 'Add Photos'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onPrintPages}
                    className="min-h-[40px] px-2 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-800 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-teal-700" />
                    <span>{isRtl ? 'طباعة' : 'Print'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenOcr}
                    className="min-h-[40px] px-2 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-800 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-sky-700" />
                    <span>{isRtl ? 'إلى Word' : 'To Word'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenExport}
                    className="col-span-2 sm:col-span-1 min-h-[40px] px-2 py-2 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>{isRtl ? 'تصدير PDF' : 'Export'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Previous Auto-Saved Scan Batch Folders */}
            {filteredBatches.slice(0, 4).map((batch) => (
              <div
                key={batch.id}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5 px-3 rounded-2xl border border-slate-200 bg-white"
              >
                <div
                  onClick={() => onOpenScanBatch(batch.id, 'batch-review')}
                  className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                >
                  <img
                    src={batch.pages[0].processedDataUrl}
                    alt={batch.name}
                    className="w-12 h-14 object-cover rounded-lg border border-slate-200 shrink-0 bg-white"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <FolderOpen className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                      <p className="text-sm font-bold text-slate-900 truncate">{batch.name}</p>
                      {batch.syncStatus === 'synced' && (
                        <Cloud className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 font-mono-num">
                      {batch.pages.length}{' '}
                      {isRtl ? (batch.pages.length === 1 ? 'صفحة' : 'صفحات') : 'pages'} ·{' '}
                      {new Date(batch.updatedAt).toLocaleDateString(isRtl ? 'ar-EG' : 'en-US')}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenScanBatch(batch.id, 'edit')}
                    className="min-h-[36px] px-2.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-semibold cursor-pointer"
                  >
                    {isRtl ? 'تعديل' : 'Edit'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenScanBatch(batch.id, 'capture')}
                    aria-label={isRtl ? 'التقاط للمجلد' : 'Capture to folder'}
                    className="min-h-[36px] min-w-[36px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5 text-teal-700" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      appendBatchIdRef.current = batch.id;
                      appendBatchInputRef.current?.click();
                    }}
                    aria-label={isRtl ? 'إضافة صور' : 'Add photos'}
                    className="min-h-[36px] min-w-[36px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-teal-700" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onPrintScanBatch(batch.id)}
                    aria-label={isRtl ? 'طباعة' : 'Print'}
                    className="min-h-[36px] min-w-[36px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-teal-700" />
                  </button>
                </div>
              </div>
            ))}

            {/* Saved Files List Rows */}
            {filteredDocs.slice(0, 6).map((doc) => (
              <div
                key={doc.id}
                className="flex items-center justify-between gap-3 py-2.5 border-b border-slate-100 last:border-b-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {doc.isLocked ? (
                    <div className="w-12 h-14 rounded-lg flex items-center justify-center shrink-0 border border-amber-200 bg-amber-50 text-amber-700">
                      <Lock className="w-5 h-5" />
                    </div>
                  ) : doc.thumbnailUrl ? (
                    <img
                      src={doc.thumbnailUrl}
                      alt={doc.name}
                      className="w-12 h-14 object-cover rounded-lg border border-slate-200 shrink-0 bg-white"
                    />
                  ) : (
                    <div
                      className={`w-12 h-14 rounded-lg flex items-center justify-center shrink-0 border border-slate-200 ${
                        doc.format === 'pdf'
                          ? 'bg-rose-50 text-rose-600'
                          : doc.format === 'csv' || doc.format === 'xlsx'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-sky-50 text-sky-600'
                      }`}
                    >
                      {doc.format === 'csv' || doc.format === 'xlsx' ? (
                        <FileSpreadsheet className="w-5 h-5" />
                      ) : (
                        <FileText className="w-5 h-5" />
                      )}
                    </div>
                  )}

                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 truncate">{doc.name}</p>
                    <p className="text-xs text-slate-500 mt-0.5 font-mono-num">
                      {new Date(doc.createdAt).toLocaleDateString(isRtl ? 'ar-EG' : 'en-US')} ·{' '}
                      {formatBytes(doc.sizeBytes)}
                      {doc.syncStatus === 'synced'
                        ? doc.blob.size === 0 && doc.driveFileId
                          ? isRtl
                            ? ' · متزامن (سحابي)'
                            : ' · Cloud Synced'
                          : isRtl
                            ? ' · في Drive'
                            : ' · Synced'
                        : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {doc.format === 'pdf' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void onEditSavedDoc(doc)}
                        aria-label={isRtl ? 'تعديل الصفحات' : 'Edit Pages'}
                        title={isRtl ? 'تعديل الصفحات' : 'Edit Pages'}
                        className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <SlidersHorizontal className="w-4 h-4 text-teal-700" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onPrintSavedDoc(doc)}
                        aria-label={isRtl ? 'طباعة' : 'Print'}
                        title={isRtl ? 'طباعة' : 'Print'}
                        className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Printer className="w-4 h-4 text-teal-700" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => handleShareDoc(doc)}
                    aria-label={isRtl ? 'مشاركة' : 'Share'}
                    className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Version, Designer Credit, Facebook Page & Rafiq Al-Quran Companion Link */}
      <footer className="bg-white border border-slate-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-600 font-medium">
          <span className="font-bold text-slate-900">
            I-Scan
          </span>
          {' · '}
          <span className="font-mono-num text-teal-700 font-semibold">
            {isRtl ? `الإصدار ${APP_VERSION}` : APP_VERSION}
          </span>
          {' · '}
          <span className="font-semibold text-slate-800">
            {isRtl ? DESIGNER_CREDIT_AR : DESIGNER_CREDIT_EN}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={AL_IDRISI_FACEBOOK_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-900 text-xs font-bold flex items-center gap-2 transition-colors"
          >
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
              className="w-4 h-4 fill-[#1877F2] shrink-0"
            >
              <path d="M22.675 0h-21.35C.595 0 0 .593 0 1.326v21.348C0 23.406.595 24 1.325 24h11.495v-9.294H9.692v-3.622h3.128V8.413c0-3.1 1.893-4.788 4.659-4.788 1.325 0 2.463.099 2.795.143v3.24l-1.918.001c-1.504 0-1.796.715-1.796 1.763v2.313h3.587l-.467 3.622h-3.12V24h6.116C23.405 24 24 23.406 24 22.674V1.326C24 .593 23.405 0 22.675 0z" />
            </svg>
            <span>{isRtl ? 'صفحة برامج الإدريسي' : 'Al-Idrisi Programs'}</span>
            <ExternalLink className="w-3.5 h-3.5 text-blue-700" />
          </a>

          <a
            href={rafiqQuranUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center gap-2 transition-colors"
          >
            <img
              src={rafiqIconUrl}
              alt={isRtl ? 'رفيق القرآن' : 'Rafiq Al-Quran'}
              referrerPolicy="no-referrer"
              className="w-5 h-5 rounded-md object-cover shrink-0"
            />
            <span>{isRtl ? 'تطبيق رفيق القرآن' : 'Rafiq Al-Quran App'}</span>
            <ExternalLink className="w-3.5 h-3.5 text-emerald-700" />
          </a>
        </div>
      </footer>
    </div>
  );
};
