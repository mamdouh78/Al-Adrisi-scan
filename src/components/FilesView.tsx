import React, { useRef, useState } from 'react';
import {
  Camera,
  Check,
  Cloud,
  CloudOff,
  CloudUpload,
  Download,
  FileDown,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  Layers,
  LayoutGrid,
  List,
  Lock,
  Minimize2,
  Pencil,
  Plus,
  Printer,
  Scissors,
  Search,
  Share2,
  SlidersHorizontal,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  CompressionLevel,
  DocumentFolder,
  GoogleUserProfile,
  Language,
  SavedDocumentRecord,
  ScanBatchFolder,
  ScannedPage,
} from '../types';
import { formatBytes } from '../utils/exportUtils';
import { ToolIcon } from './ToolIcon';

interface FilesViewProps {
  lang: Language;
  pages: ScannedPage[];
  scanBatches: ScanBatchFolder[];
  activeBatchId: string | null;
  savedDocs: SavedDocumentRecord[];
  folders: DocumentFolder[];
  googleUser: GoogleUserProfile | null;
  effectiveOnline: boolean;
  initialSearch?: string;
  pinConfigured: boolean;
  onImportPhotos: (files: FileList) => Promise<void>;
  onCreateFolder: (name: string) => void;
  onMoveDocToFolder: (docId: string, folderId: string | null) => void;
  onRenameDoc: (docId: string, newName: string) => Promise<void>;
  onOpenScanBatch: (
    batchId: string,
    nextView?: 'batch-review' | 'edit' | 'capture' | 'export'
  ) => void;
  onAppendPhotosToBatch: (batchId: string, files: FileList) => Promise<void>;
  onRenameScanBatch: (batchId: string, newName: string) => Promise<void>;
  onDeleteScanBatch: (batchId: string) => Promise<void>;
  onPrintScanBatch: (batchId: string) => void;
  onPrintSavedDoc: (doc: SavedDocumentRecord) => Promise<void>;
  onStartRetakePage: (pageId: string, batchId?: string) => void;
  onEditPage: (pageId: string) => void;
  onUploadSingleDoc: (docId: string) => Promise<void>;
  onRecompressDoc: (docId: string, level: CompressionLevel) => Promise<void>;
  onDeleteDoc: (docId: string) => Promise<void>;
  onOpenSync: () => void;
  onOpenExport: () => void;
  onOpenPdfTools: (mode: 'merge' | 'extract') => void;
  onToggleLockDoc: (docId: string) => void;
  onProtectedDocAction: (doc: SavedDocumentRecord, action: 'download' | 'share') => void;
}

type FileFilterTab = 'all' | 'pdf' | 'docx' | 'csv' | 'id-card';

export const FilesView: React.FC<FilesViewProps> = ({
  lang,
  pages,
  scanBatches,
  activeBatchId,
  savedDocs,
  folders,
  googleUser,
  effectiveOnline,
  initialSearch = '',
  pinConfigured,
  onImportPhotos,
  onCreateFolder,
  onMoveDocToFolder,
  onRenameDoc,
  onOpenScanBatch,
  onAppendPhotosToBatch,
  onRenameScanBatch,
  onDeleteScanBatch,
  onPrintScanBatch,
  onPrintSavedDoc,
  onStartRetakePage,
  onEditPage,
  onUploadSingleDoc,
  onRecompressDoc,
  onDeleteDoc,
  onOpenSync,
  onOpenExport,
  onOpenPdfTools,
  onToggleLockDoc,
  onProtectedDocAction,
}) => {
  const isRtl = lang === 'ar';
  const [search, setSearch] = useState(initialSearch);
  const [filter, setFilter] = useState<FileFilterTab>('all');
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('grid');
  const [sortNewest, setSortNewest] = useState(true);
  const [showNewFolderBox, setShowNewFolderBox] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteBatchId, setConfirmDeleteBatchId] = useState<string | null>(null);
  const [renamingDocId, setRenamingDocId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [renamingBatchId, setRenamingBatchId] = useState<string | null>(null);
  const [renameBatchDraft, setRenameBatchDraft] = useState('');

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const appendBatchInputRef = useRef<HTMLInputElement | null>(null);
  const appendTargetBatchIdRef = useRef<string | null>(null);

  const handleCreateFolderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    onCreateFolder(newFolderName.trim());
    setNewFolderName('');
    setShowNewFolderBox(false);
  };

  const filteredDocs = savedDocs
    .filter((d) => {
      if (selectedFolderId && d.folderId !== selectedFolderId) return false;
      if (filter === 'pdf' && d.format !== 'pdf') return false;
      if (filter === 'docx' && d.format !== 'docx') return false;
      if (filter === 'csv' && d.format !== 'csv' && d.format !== 'xlsx') return false;
      if (filter === 'id-card' && d.category !== 'id-card') return false;
      if (search.trim() && !d.name.toLowerCase().includes(search.trim().toLowerCase())) {
        return false;
      }
      return true;
    })
    .sort((a, b) => (sortNewest ? b.createdAt - a.createdAt : a.createdAt - b.createdAt));

  const filteredBatches = scanBatches
    .filter((b) => {
      if (b.pages.length === 0) return false;
      if (search.trim() && !b.name.toLowerCase().includes(search.trim().toLowerCase())) {
        return false;
      }
      return true;
    })
    .sort((a, b) => (sortNewest ? b.updatedAt - a.updatedAt : a.updatedAt - b.updatedAt));

  const filterButtons: { id: FileFilterTab; label: string }[] = [
    { id: 'all', label: isRtl ? 'الكل' : 'All' },
    { id: 'pdf', label: 'PDF' },
    { id: 'docx', label: 'Word' },
    { id: 'csv', label: 'Excel' },
    { id: 'id-card', label: isRtl ? 'بطاقة هوية' : 'ID Card' },
  ];

  return (
    <div className="space-y-4">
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
          const targetId = appendTargetBatchIdRef.current;
          if (e.target.files?.length && targetId) {
            await onAppendPhotosToBatch(targetId, e.target.files);
          }
          appendTargetBatchIdRef.current = null;
          e.target.value = '';
        }}
      />

      {/* Search + Cloud Sync Header (Matches Screenshot 3) */}
      <div className="flex items-center gap-2.5">
        <div className="flex-1 relative">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
          <input
            id="files-search-input"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isRtl ? 'البحث في الملفات... (Ctrl+K)' : 'Search files... (Ctrl+K)'}
            className="w-full min-h-[44px] ps-10 pe-4 rounded-2xl bg-white border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
          />
        </div>
        <button
          type="button"
          onClick={onOpenSync}
          className="min-h-[44px] px-3 rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          {googleUser && effectiveOnline ? (
            <Cloud className="w-5 h-5 text-sky-600" />
          ) : (
            <CloudOff className="w-5 h-5 text-slate-500" />
          )}
          <span className="text-xs font-semibold text-slate-700 hidden sm:inline">
            {isRtl ? 'المزامنة' : 'Sync'}
          </span>
        </button>
      </div>

      {/* 3 Quick Top Cards: Create Folder, Import Photos, Import Files */}
      <div className="grid grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => setShowNewFolderBox((v) => !v)}
          className="bg-white border border-slate-200 hover:border-teal-600 rounded-2xl p-3 flex flex-col items-center justify-center gap-2 min-h-[88px] transition-colors cursor-pointer group"
        >
          <ToolIcon id="new-folder" size="sm" />
          <span className="text-xs font-semibold text-slate-800">
            {isRtl ? 'إنشاء مجلد' : 'New Folder'}
          </span>
        </button>
        <button
          type="button"
          onClick={() => photoInputRef.current?.click()}
          className="bg-white border border-slate-200 hover:border-teal-600 rounded-2xl p-3 flex flex-col items-center justify-center gap-2 min-h-[88px] transition-colors cursor-pointer group"
        >
          <ToolIcon id="import-photos" size="sm" />
          <span className="text-xs font-semibold text-slate-800">
            {isRtl ? 'استيراد صور' : 'Import Photos'}
          </span>
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="bg-white border border-slate-200 hover:border-teal-600 rounded-2xl p-3 flex flex-col items-center justify-center gap-2 min-h-[88px] transition-colors cursor-pointer group"
        >
          <ToolIcon id="import-files" size="sm" />
          <span className="text-xs font-semibold text-slate-800">
            {isRtl ? 'استيراد ملفات' : 'Import Files'}
          </span>
        </button>
      </div>

      {/* New Folder Input Bar */}
      {showNewFolderBox && (
        <form
          onSubmit={handleCreateFolderSubmit}
          className="bg-white border border-slate-200 rounded-2xl p-3 flex items-center gap-2"
        >
          <input
            type="text"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder={isRtl ? 'اسم المجلد الجديد (مثال: عقود العمل)' : 'Folder name'}
            className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-teal-600"
          />
          <button
            type="submit"
            className="min-h-[42px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-semibold"
          >
            {isRtl ? 'إنشاء' : 'Create'}
          </button>
        </form>
      )}

      {/* Auto-Saved Scan Batch Folders Section */}
      {filteredBatches.length > 0 && selectedFolderId === null && filter === 'all' && (
        <section className="bg-white border border-slate-200/80 rounded-3xl p-4 space-y-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FolderOpen className="w-5 h-5 text-teal-700 shrink-0" />
              <h2 className="text-base font-bold text-slate-900">
                {isRtl ? 'مجلدات الصور الملتقطة والمستوردة' : 'Auto-Saved Scan Folders'}
              </h2>
              <span className="text-xs font-mono-num text-teal-700 font-bold">
                ({filteredBatches.length})
              </span>
            </div>
            <span className="text-[11px] text-slate-500 hidden sm:inline">
              {isRtl
                ? 'يمكنك التعديل أو إضافة صور أو إعادة التقاط أي صورة أو الطباعة مباشرة'
                : 'Open to edit, append photos, retake any page, or print anytime'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredBatches.map((batch) => {
              const isActive = batch.id === activeBatchId;
              const isDeleting = confirmDeleteBatchId === batch.id;
              return (
                <div
                  key={batch.id}
                  className={`p-3.5 rounded-2xl border flex flex-col justify-between gap-3 transition-colors ${
                    isActive
                      ? 'border-teal-600 bg-teal-50/75 ring-1 ring-teal-500/25'
                      : 'border-slate-200 bg-slate-50/50 hover:border-slate-300'
                  }`}
                >
                  {/* Folder Top Header + Rename */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      {renamingBatchId === batch.id ? (
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const trimmed = renameBatchDraft.trim();
                            if (trimmed && trimmed !== batch.name) {
                              await onRenameScanBatch(batch.id, trimmed);
                            }
                            setRenamingBatchId(null);
                          }}
                          className="flex items-center gap-1"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={renameBatchDraft}
                            onChange={(e) => setRenameBatchDraft(e.target.value)}
                            onBlur={async () => {
                              const trimmed = renameBatchDraft.trim();
                              if (trimmed && trimmed !== batch.name) {
                                await onRenameScanBatch(batch.id, trimmed);
                              }
                              setRenamingBatchId(null);
                            }}
                            className="w-full min-h-[32px] px-2 rounded-lg border border-teal-600 text-xs font-bold text-slate-900 focus:outline-none bg-white"
                          />
                        </form>
                      ) : (
                        <div className="flex items-center gap-1.5 min-w-0">
                          <p className="text-sm font-bold text-slate-900 truncate">{batch.name}</p>
                          <button
                            type="button"
                            onClick={() => {
                              setRenameBatchDraft(batch.name);
                              setRenamingBatchId(batch.id);
                            }}
                            aria-label={isRtl ? 'إعادة تسمية المجلد' : 'Rename folder'}
                            className="text-slate-400 hover:text-teal-700 shrink-0 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                      <p className="text-[11px] text-slate-500 mt-0.5 font-mono-num">
                        {batch.pages.length}{' '}
                        {isRtl ? (batch.pages.length === 1 ? 'صفحة' : 'صفحات') : 'pages'} ·{' '}
                        {new Date(batch.updatedAt).toLocaleDateString(isRtl ? 'ar-EG' : 'en-US')}
                        {isActive && (
                          <span className="text-teal-700 font-bold">
                            {' '}
                            · {isRtl ? 'مفتوح الآن' : 'Active'}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Mini Page Strip (Click thumbnail to edit, Camera icon to retake specific page!) */}
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {batch.pages.slice(0, 8).map((pg, idx) => (
                      <div key={pg.id} className="relative shrink-0 group">
                        <button
                          type="button"
                          onClick={() => {
                            onOpenScanBatch(batch.id, 'edit');
                            onEditPage(pg.id);
                          }}
                          title={`${pg.title} (${idx + 1})`}
                          className="block rounded-xl overflow-hidden border border-slate-200 bg-white cursor-pointer"
                        >
                          <img
                            src={pg.processedDataUrl}
                            alt={pg.title}
                            className="w-12 h-16 object-cover"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartRetakePage(pg.id, batch.id)}
                          title={isRtl ? `إعادة التقاط: ${pg.title}` : `Retake ${pg.title}`}
                          className="absolute -bottom-1 -end-1 w-6 h-6 rounded-full bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-sm flex items-center justify-center cursor-pointer"
                        >
                          <Camera className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                    {batch.pages.length > 8 && (
                      <button
                        type="button"
                        onClick={() => onOpenScanBatch(batch.id, 'batch-review')}
                        className="w-12 h-16 rounded-xl border border-dashed border-slate-300 bg-white text-xs font-mono-num font-bold text-slate-600 flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        +{batch.pages.length - 8}
                      </button>
                    )}
                  </div>

                  {/* Batch Folder Actions */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-200/70">
                    <button
                      type="button"
                      onClick={() => onOpenScanBatch(batch.id, 'edit')}
                      className="min-h-[36px] px-2.5 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>{isRtl ? 'تعديل' : 'Edit'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenScanBatch(batch.id, 'capture')}
                      title={isRtl ? 'التقاط صور إضافية لهذا المجلد' : 'Capture more to folder'}
                      className="min-h-[36px] px-2.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5 text-teal-700" />
                      <span>{isRtl ? 'كاميرا' : 'Camera'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        appendTargetBatchIdRef.current = batch.id;
                        appendBatchInputRef.current?.click();
                      }}
                      title={isRtl ? 'إضافة صور من الجهاز لهذا المجلد' : 'Add gallery photos'}
                      className="min-h-[36px] px-2.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-teal-700" />
                      <span>{isRtl ? 'إضافة صور' : 'Add'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onPrintScanBatch(batch.id)}
                      title={isRtl ? 'طباعة المجلد' : 'Print Folder'}
                      className="min-h-[36px] min-w-[36px] px-2.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-teal-700" />
                      <span>{isRtl ? 'طباعة' : 'Print'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenScanBatch(batch.id, 'export')}
                      title={isRtl ? 'تصدير PDF' : 'Export PDF'}
                      className="min-h-[36px] px-2.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <FileDown className="w-3.5 h-3.5 text-rose-600" />
                      <span>PDF</span>
                    </button>

                    {isDeleting ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            setConfirmDeleteBatchId(null);
                            await onDeleteScanBatch(batch.id);
                          }}
                          className="min-h-[34px] px-2 rounded-lg bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          {isRtl ? 'حذف' : 'Delete'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteBatchId(null)}
                          className="min-h-[34px] px-2 rounded-lg bg-slate-200 text-slate-800 text-[11px] cursor-pointer"
                        >
                          {isRtl ? 'إلغاء' : 'Cancel'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteBatchId(batch.id)}
                        aria-label={isRtl ? 'حذف المجلد' : 'Delete folder'}
                        className="min-h-[36px] min-w-[36px] rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Main Files List Container */}
      <div className="bg-white border border-slate-200/80 rounded-3xl p-4 space-y-4 shadow-xs">
        {/* Header Row: Total Count + View Mode & Sort */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-slate-900">
              {selectedFolderId
                ? folders.find((f) => f.id === selectedFolderId)?.name ||
                  (isRtl ? 'المجلد' : 'Folder')
                : isRtl
                  ? 'الكل'
                  : 'All Files'}
            </h2>
            <span className="text-xs font-mono-num text-slate-500">
              ({filteredDocs.length + (selectedFolderId ? 0 : pages.length > 0 ? 1 : 0)})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onOpenPdfTools('merge')}
              className="min-h-[38px] px-2.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{isRtl ? 'دمج PDF' : 'Merge PDF'}</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenPdfTools('extract')}
              className="min-h-[38px] px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Scissors className="w-3.5 h-3.5 text-teal-700" />
              <span>{isRtl ? 'استخراج PDF' : 'Extract'}</span>
            </button>
            <button
              type="button"
              onClick={() => setSortNewest((s) => !s)}
              className="min-h-[38px] px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700"
            >
              {sortNewest
                ? isRtl
                  ? 'الأحدث أولاً'
                  : 'Newest'
                : isRtl
                  ? 'الأقدم أولاً'
                  : 'Oldest'}
            </button>
            <button
              type="button"
              onClick={() => setViewMode((v) => (v === 'list' ? 'grid' : 'list'))}
              aria-label={isRtl ? 'تبديل العرض' : 'Toggle View'}
              className="min-h-[38px] min-w-[38px] rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center"
            >
              {viewMode === 'list' ? (
                <LayoutGrid className="w-4 h-4" />
              ) : (
                <List className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {/* Category Segmented Filters */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {filterButtons.map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setFilter(btn.id)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-colors cursor-pointer ${
                filter === btn.id
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        {/* Folder Grid / Strip */}
        {folders.length > 0 && (
          <div
            className={
              viewMode === 'grid' && selectedFolderId === null
                ? 'grid grid-cols-2 sm:grid-cols-4 gap-2'
                : 'flex items-center gap-2 overflow-x-auto pb-1'
            }
          >
            <button
              type="button"
              onClick={() => setSelectedFolderId(null)}
              className={`min-h-[42px] px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-1.5 shrink-0 cursor-pointer ${
                selectedFolderId === null
                  ? 'border-teal-700 bg-teal-50 text-teal-950 font-bold ring-1 ring-teal-600/20'
                  : 'border-slate-200 text-slate-800 hover:bg-slate-50'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Folder className="w-4 h-4" />
                <span>{isRtl ? 'كل المجلدات' : 'All Folders'}</span>
              </span>
              <span className="font-mono-num text-[11px] text-slate-500">{savedDocs.length}</span>
            </button>
            {folders.map((folder) => {
              const count = savedDocs.filter((d) => d.folderId === folder.id).length;
              return (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => setSelectedFolderId(folder.id)}
                  className={`min-h-[42px] px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-1.5 shrink-0 cursor-pointer ${
                    selectedFolderId === folder.id
                      ? 'border-teal-700 bg-teal-50 text-teal-950 font-bold ring-1 ring-teal-600/20'
                      : 'border-slate-200 text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <Folder className="w-4 h-4 text-sky-600 shrink-0" />
                    <span className="truncate">{folder.name}</span>
                  </span>
                  <span className="font-mono-num text-[11px] text-slate-500">{count}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Active Unlinked Scan Session Fallback Row (only if not represented in scanBatches) */}
        {!selectedFolderId && filter === 'all' && pages.length > 0 && !activeBatchId && (
          <div className="p-3 rounded-2xl border border-teal-200 bg-teal-50/40 flex items-center justify-between gap-3">
            <div
              onClick={() => onEditPage(pages[0].id)}
              className="flex items-center gap-3 min-w-0 cursor-pointer flex-1"
            >
              <img
                src={pages[0].processedDataUrl}
                alt={pages[0].title}
                className="w-12 h-16 object-cover rounded-xl border border-slate-200 bg-white shrink-0"
              />
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 truncate">
                  {isRtl
                    ? `مسودة المسح الحالية (${pages.length} صفحات)`
                    : `Current Scan Draft (${pages.length} pages)`}
                </p>
                <p className="text-xs text-teal-800 mt-0.5">
                  {isRtl ? 'اضغط للمراجعة أو التصدير كملف PDF' : 'Tap to review or export as PDF'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenExport}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-semibold shrink-0"
            >
              {isRtl ? 'تصدير PDF' : 'Export PDF'}
            </button>
          </div>
        )}

        {/* Saved Files List / Grid */}
        {filteredDocs.length === 0 && (pages.length === 0 || selectedFolderId !== null || filter !== 'all') ? (
          <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-2xl">
            {isRtl ? 'لا توجد ملفات مطابقة حالياً.' : 'No matching files found.'}
          </div>
        ) : (
          <div
            className={
              viewMode === 'grid'
                ? 'grid grid-cols-2 sm:grid-cols-3 gap-3'
                : 'divide-y divide-slate-100'
            }
          >
            {filteredDocs.map((doc) => {
              const isConfirming = confirmDeleteId === doc.id;
              return (
                <div
                  key={doc.id}
                  className={
                    viewMode === 'grid'
                      ? 'p-3 rounded-2xl border border-slate-200 flex flex-col justify-between gap-2.5'
                      : 'py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3'
                  }
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {doc.isLocked ? (
                      <div className="w-12 h-14 rounded-xl flex items-center justify-center shrink-0 border border-amber-200 bg-amber-50 text-amber-700">
                        <Lock className="w-5 h-5" />
                      </div>
                    ) : doc.thumbnailUrl ? (
                      <img
                        src={doc.thumbnailUrl}
                        alt={doc.name}
                        className="w-12 h-14 object-cover rounded-xl border border-slate-200 shrink-0 bg-white"
                      />
                    ) : (
                      <div
                        className={`w-12 h-14 rounded-xl flex items-center justify-center shrink-0 border border-slate-200 ${
                          doc.format === 'pdf'
                            ? 'bg-rose-50 text-rose-600'
                            : doc.format === 'csv' || doc.format === 'xlsx'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-sky-50 text-sky-600'
                        }`}
                      >
                        {doc.format === 'pdf' ? (
                          <FileDown className="w-5 h-5" />
                        ) : doc.format === 'csv' || doc.format === 'xlsx' ? (
                          <FileSpreadsheet className="w-5 h-5" />
                        ) : (
                          <FileText className="w-5 h-5" />
                        )}
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      {renamingDocId === doc.id ? (
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const trimmed = renameDraft.trim();
                            if (trimmed && trimmed !== doc.name) {
                              await onRenameDoc(doc.id, trimmed);
                            }
                            setRenamingDocId(null);
                          }}
                          className="flex items-center gap-1"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onBlur={async () => {
                              const trimmed = renameDraft.trim();
                              if (trimmed && trimmed !== doc.name) {
                                await onRenameDoc(doc.id, trimmed);
                              }
                              setRenamingDocId(null);
                            }}
                            className="w-full min-h-[32px] px-2 rounded-lg border border-teal-600 text-xs font-bold text-slate-900 focus:outline-none"
                          />
                        </form>
                      ) : (
                        <div className="flex items-center gap-1.5 min-w-0">
                          <p className="text-sm font-bold text-slate-900 truncate">{doc.name}</p>
                          <button
                            type="button"
                            onClick={() => {
                              setRenameDraft(doc.name);
                              setRenamingDocId(doc.id);
                            }}
                            aria-label={isRtl ? 'إعادة تسمية الملف' : 'Rename file'}
                            className="text-slate-400 hover:text-teal-700 shrink-0 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                      <p className="text-xs text-slate-500 mt-0.5 font-mono-num">
                        {new Date(doc.createdAt).toLocaleDateString(isRtl ? 'ar-EG' : 'en-US')} ·{' '}
                        {formatBytes(doc.sizeBytes)}
                        {typeof doc.savingsPercent === 'number' && doc.savingsPercent > 0
                          ? ` · -${doc.savingsPercent}%`
                          : ''}
                        {' · '}
                        {doc.syncStatus === 'synced' ? (
                          <span className="text-teal-700 font-semibold">
                            {isRtl ? 'تمت المزامنة' : 'Synced'}
                          </span>
                        ) : doc.syncStatus === 'queued' ? (
                          <span className="text-amber-700 font-medium">
                            {isRtl ? 'قيد الانتظار' : 'Queued'}
                          </span>
                        ) : (
                          <span>{isRtl ? 'محلي' : 'Local'}</span>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Row Actions */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {folders.length > 0 && (
                      <select
                        value={doc.folderId ?? ''}
                        onChange={(e) => onMoveDocToFolder(doc.id, e.target.value || null)}
                        aria-label={isRtl ? 'نقل لمجلد' : 'Move to folder'}
                        className="min-h-[36px] px-2 rounded-lg border border-slate-200 text-xs bg-white text-slate-700"
                      >
                        <option value="">{isRtl ? 'بدون مجلد' : 'No folder'}</option>
                        {folders.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                      </select>
                    )}

                    {doc.syncStatus !== 'synced' && googleUser && effectiveOnline && (
                      <button
                        type="button"
                        onClick={() => onUploadSingleDoc(doc.id)}
                        title={isRtl ? 'رفع إلى Drive' : 'Upload to Drive'}
                        className="min-h-[38px] min-w-[38px] px-2.5 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-medium flex items-center gap-1"
                      >
                        <CloudUpload className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {doc.syncStatus === 'synced' && (
                      <span className="min-h-[38px] px-2 rounded-xl bg-teal-50 text-teal-700 text-xs flex items-center">
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    )}

                    {doc.format === 'pdf' && doc.pageDataUrls && doc.pageDataUrls.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onRecompressDoc(doc.id, 'high')}
                        title={isRtl ? 'ضغط أصغر' : 'Recompress Smaller'}
                        className="min-h-[38px] min-w-[38px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center"
                      >
                        <Minimize2 className="w-3.5 h-3.5 text-teal-700" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onToggleLockDoc(doc.id)}
                      title={
                        doc.isLocked
                          ? isRtl
                            ? 'فك قفل الملف'
                            : 'Unlock File'
                          : pinConfigured
                            ? isRtl
                              ? 'قفل برمز PIN'
                              : 'Lock with PIN'
                            : isRtl
                              ? 'تعيين PIN لقفل الملف'
                              : 'Set PIN to Lock'
                      }
                      className={`min-h-[38px] min-w-[38px] px-2.5 rounded-xl flex items-center justify-center cursor-pointer ${
                        doc.isLocked
                          ? 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                      }`}
                    >
                      {doc.isLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                    </button>

                    {doc.format === 'pdf' && (
                      <button
                        type="button"
                        onClick={() => onPrintSavedDoc(doc)}
                        title={isRtl ? 'طباعة PDF' : 'Print PDF'}
                        className="min-h-[38px] min-w-[38px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5 text-teal-700" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onProtectedDocAction(doc, 'share')}
                      title={isRtl ? 'مشاركة' : 'Share'}
                      className="min-h-[38px] min-w-[38px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onProtectedDocAction(doc, 'download')}
                      title={isRtl ? 'تحميل' : 'Download'}
                      className="min-h-[38px] min-w-[38px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>

                    {isConfirming ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDeleteDoc(doc.id);
                          }}
                          className="min-h-[36px] px-2.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                        >
                          {isRtl ? 'حذف' : 'Delete'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[36px] px-2 rounded-lg bg-slate-100 text-slate-700 text-xs"
                        >
                          {isRtl ? 'إلغاء' : 'Cancel'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(doc.id)}
                        title={isRtl ? 'حذف' : 'Delete'}
                        className="min-h-[38px] min-w-[38px] px-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
