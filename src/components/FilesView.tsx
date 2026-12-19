import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckSquare,
  Cloud,
  CloudOff,
  CloudUpload,
  Download,
  FileDown,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  HardDrive,
  Layers,
  LayoutGrid,
  List,
  Lock,
  Minimize2,
  MoreVertical,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Scissors,
  Search,
  Share2,
  SlidersHorizontal,
  Square,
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
  keepLocalAfterSync?: boolean;
  isRefreshingCloud?: boolean;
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
  onSyncScanBatch?: (batchId: string) => Promise<void>;
  onDeleteScanBatch: (batchId: string) => Promise<void>;
  onPrintScanBatch: (batchId: string) => void;
  onPrintSavedDoc: (doc: SavedDocumentRecord) => Promise<void>;
  onEditSavedDoc: (doc: SavedDocumentRecord) => Promise<void>;
  onStartRetakePage: (pageId: string, batchId?: string) => void;
  onEditPage: (pageId: string) => void;
  onUploadSingleDoc: (docId: string) => Promise<void>;
  onRefreshCloud?: () => Promise<void>;
  onMakeDocCloudOnly?: (docId: string) => Promise<void>;
  onKeepDocLocally?: (doc: SavedDocumentRecord) => Promise<void>;
  onRecompressDoc: (docId: string, level: CompressionLevel) => Promise<void>;
  onDeleteDoc: (docId: string, scope?: 'everywhere' | 'local-only') => Promise<void>;
  onOpenSync: () => void;
  onOpenExport: () => void;
  onOpenPdfTools: (mode: 'merge' | 'extract') => void;
  onToggleLockDoc: (docId: string) => void;
  onProtectedDocAction: (doc: SavedDocumentRecord, action: 'download' | 'share') => void;
}

type FileFilterTab = 'all' | 'synced' | 'batches' | 'pdf' | 'docx' | 'csv' | 'id-card';

type UnifiedItem =
  | { kind: 'batch'; timestamp: number; batch: ScanBatchFolder }
  | { kind: 'doc'; timestamp: number; doc: SavedDocumentRecord };

function formatDateTimeCompact(ts: number, isRtl: boolean): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  const datePart = `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
  const timePart = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return isRtl ? `${datePart} ${timePart}` : `${datePart} ${timePart}`;
}

export const FilesView: React.FC<FilesViewProps> = ({
  lang,
  pages,
  scanBatches,
  activeBatchId,
  savedDocs,
  folders,
  googleUser,
  effectiveOnline,
  keepLocalAfterSync = true,
  isRefreshingCloud = false,
  initialSearch = '',
  pinConfigured,
  onImportPhotos,
  onCreateFolder,
  onMoveDocToFolder,
  onRenameDoc,
  onOpenScanBatch,
  onAppendPhotosToBatch,
  onRenameScanBatch,
  onSyncScanBatch,
  onDeleteScanBatch,
  onPrintScanBatch,
  onPrintSavedDoc,
  onEditSavedDoc,
  onEditPage,
  onUploadSingleDoc,
  onRefreshCloud,
  onMakeDocCloudOnly,
  onKeepDocLocally,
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
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [sortNewest, setSortNewest] = useState(true);
  const [showNewFolderBox, setShowNewFolderBox] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [renamingDocId, setRenamingDocId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [renamingBatchId, setRenamingBatchId] = useState<string | null>(null);
  const [renameBatchDraft, setRenameBatchDraft] = useState('');
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const [multiSelect, setMultiSelect] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);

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

  const syncedBatchesCount = useMemo(
    () =>
      scanBatches.filter(
        (b) =>
          b.pages.length > 0 &&
          (b.syncStatus === 'synced' ||
            b.syncStatus === 'queued' ||
            b.syncStatus === 'syncing' ||
            Boolean(b.driveFileId))
      ).length,
    [scanBatches]
  );

  const syncedDocsStats = useMemo(() => {
    const synced = savedDocs.filter(
      (d) =>
        d.syncStatus === 'synced' ||
        d.syncStatus === 'queued' ||
        d.syncStatus === 'syncing' ||
        Boolean(d.driveFileId)
    );
    const cloudOnlyCount = synced.filter((d) => d.blob.size === 0 && Boolean(d.driveFileId)).length;
    const bothCopiesCount = synced.filter((d) => d.blob.size > 0 && d.syncStatus === 'synced').length;
    return {
      total: synced.length,
      cloudOnlyCount,
      bothCopiesCount,
    };
  }, [savedDocs]);

  const filteredDocs = useMemo(
    () =>
      savedDocs.filter((d) => {
        if (filter === 'batches') return false;
        if (
          filter === 'synced' &&
          d.syncStatus !== 'synced' &&
          d.syncStatus !== 'queued' &&
          d.syncStatus !== 'syncing' &&
          !d.driveFileId
        ) {
          return false;
        }
        if (selectedFolderId && d.folderId !== selectedFolderId) return false;
        if (filter === 'pdf' && d.format !== 'pdf') return false;
        if (filter === 'docx' && d.format !== 'docx') return false;
        if (filter === 'csv' && d.format !== 'csv' && d.format !== 'xlsx') return false;
        if (filter === 'id-card' && d.category !== 'id-card') return false;
        if (search.trim() && !d.name.toLowerCase().includes(search.trim().toLowerCase())) {
          return false;
        }
        return true;
      }),
    [filter, savedDocs, search, selectedFolderId]
  );

  const filteredBatches = useMemo(
    () =>
      scanBatches.filter((b) => {
        if (b.pages.length === 0) return false;
        if (selectedFolderId && b.folderId !== selectedFolderId) return false;
        if (
          filter === 'synced' &&
          b.syncStatus !== 'synced' &&
          b.syncStatus !== 'queued' &&
          b.syncStatus !== 'syncing' &&
          !b.driveFileId
        ) {
          return false;
        }
        if (filter !== 'all' && filter !== 'batches' && filter !== 'synced' && filter !== 'id-card') {
          return false;
        }
        if (filter === 'id-card' && !b.pages.some((p) => p.cardRole !== 'none')) return false;
        if (search.trim() && !b.name.toLowerCase().includes(search.trim().toLowerCase())) {
          return false;
        }
        return true;
      }),
    [filter, scanBatches, search, selectedFolderId]
  );

  const unifiedItems = useMemo<UnifiedItem[]>(() => {
    const list: UnifiedItem[] = [
      ...filteredBatches.map(
        (batch): UnifiedItem => ({ kind: 'batch', timestamp: batch.updatedAt, batch })
      ),
      ...filteredDocs.map(
        (doc): UnifiedItem => ({ kind: 'doc', timestamp: doc.createdAt, doc })
      ),
    ];
    list.sort((a, b) => (sortNewest ? b.timestamp - a.timestamp : a.timestamp - b.timestamp));
    return list;
  }, [filteredBatches, filteredDocs, sortNewest]);

  const formatCounts = useMemo(() => {
    let pdf = 0;
    let docx = 0;
    let spreadsheet = 0;
    for (const d of savedDocs) {
      if (selectedFolderId && d.folderId !== selectedFolderId) continue;
      if (d.format === 'pdf') pdf += 1;
      else if (d.format === 'docx') docx += 1;
      else if (d.format === 'csv' || d.format === 'xlsx') spreadsheet += 1;
    }
    return { pdf, docx, spreadsheet };
  }, [savedDocs, selectedFolderId]);

  const filterButtons: { id: FileFilterTab; label: string }[] = [
    { id: 'all', label: isRtl ? 'الكل' : 'All' },
    {
      id: 'synced',
      label: isRtl
        ? `الملفات المتزامنة (${syncedDocsStats.total + syncedBatchesCount})`
        : `Synced Files (${syncedDocsStats.total + syncedBatchesCount})`,
    },
    { id: 'batches', label: isRtl ? 'مجلدات المسح' : 'Scan Folders' },
    { id: 'pdf', label: 'PDF' },
    { id: 'docx', label: 'Word' },
    { id: 'csv', label: isRtl ? 'جداول' : 'Spreadsheet' },
    { id: 'id-card', label: isRtl ? 'بطاقة هوية' : 'ID Card' },
  ];

  const toggleSelectKey = (key: string) => {
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]
    );
  };

  const handleBulkDeleteSelected = async () => {
    for (const key of selectedKeys) {
      if (key.startsWith('batch:')) {
        await onDeleteScanBatch(key.slice(6));
      } else if (key.startsWith('doc:')) {
        await onDeleteDoc(key.slice(4));
      }
    }
    setSelectedKeys([]);
    setMultiSelect(false);
  };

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

      {/* Search + Cloud Sync Header (Matches Screenshot 2) */}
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
        {googleUser && !googleUser.isDemo && effectiveOnline && onRefreshCloud && (
          <button
            type="button"
            disabled={isRefreshingCloud}
            onClick={() => void onRefreshCloud()}
            title={isRtl ? 'تحديث الملفات من السحابة' : 'Refresh Cloud Files'}
            className="min-h-[44px] min-w-[44px] px-2.5 rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`w-4 h-4 text-teal-700 ${isRefreshingCloud ? 'animate-spin' : ''}`}
            />
          </button>
        )}
        <button
          type="button"
          onClick={onOpenSync}
          className="min-h-[44px] px-3 rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          {googleUser && effectiveOnline ? (
            <Cloud className="w-5 h-5 text-sky-600" />
          ) : (
            <CloudOff className="w-5 h-5 text-amber-500" />
          )}
          <span className="text-xs font-semibold text-slate-700 hidden sm:inline">
            {isRtl ? 'المزامنة' : 'Sync'}
          </span>
        </button>
      </div>

      {/* Quick Format Filter Buttons (PDF / Word / Spreadsheet) */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => setFilter((prev) => (prev === 'pdf' ? 'all' : 'pdf'))}
          aria-pressed={filter === 'pdf'}
          className={`min-h-[42px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            filter === 'pdf'
              ? 'bg-rose-600 border-rose-600 text-white shadow-xs'
              : 'bg-white border-slate-200 hover:border-rose-300 text-slate-800'
          }`}
        >
          <FileText
            className={`w-4 h-4 shrink-0 ${filter === 'pdf' ? 'text-white' : 'text-rose-600'}`}
          />
          <span className="truncate">PDF</span>
          <span
            className={`text-[11px] font-mono-num ${
              filter === 'pdf' ? 'text-rose-100' : 'text-slate-400'
            }`}
          >
            ({formatCounts.pdf})
          </span>
        </button>

        <button
          type="button"
          onClick={() => setFilter((prev) => (prev === 'docx' ? 'all' : 'docx'))}
          aria-pressed={filter === 'docx'}
          className={`min-h-[42px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            filter === 'docx'
              ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
              : 'bg-white border-slate-200 hover:border-blue-300 text-slate-800'
          }`}
        >
          <FileText
            className={`w-4 h-4 shrink-0 ${filter === 'docx' ? 'text-white' : 'text-blue-600'}`}
          />
          <span className="truncate">Word</span>
          <span
            className={`text-[11px] font-mono-num ${
              filter === 'docx' ? 'text-blue-100' : 'text-slate-400'
            }`}
          >
            ({formatCounts.docx})
          </span>
        </button>

        <button
          type="button"
          onClick={() => setFilter((prev) => (prev === 'csv' ? 'all' : 'csv'))}
          aria-pressed={filter === 'csv'}
          className={`min-h-[42px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            filter === 'csv'
              ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
              : 'bg-white border-slate-200 hover:border-emerald-300 text-slate-800'
          }`}
        >
          <FileSpreadsheet
            className={`w-4 h-4 shrink-0 ${filter === 'csv' ? 'text-white' : 'text-emerald-600'}`}
          />
          <span className="truncate">{isRtl ? 'جداول' : 'Spreadsheet'}</span>
          <span
            className={`text-[11px] font-mono-num ${
              filter === 'csv' ? 'text-emerald-100' : 'text-slate-400'
            }`}
          >
            ({formatCounts.spreadsheet})
          </span>
        </button>
      </div>

      {/* 3 Quick Top Cards: Create Folder, Import Photos, Import Files (Matches Screenshot 2) */}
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
            className="min-h-[42px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-semibold cursor-pointer"
          >
            {isRtl ? 'إنشاء' : 'Create'}
          </button>
        </form>
      )}

      {/* Main Clean Files List Container (Matches Screenshot 2) */}
      <div className="bg-white border border-slate-200/80 rounded-3xl p-4 space-y-3.5 shadow-xs">
        {/* Header Row: Total Count + Toolbar Icons */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base sm:text-lg font-display font-bold text-slate-900">
              {selectedFolderId
                ? folders.find((f) => f.id === selectedFolderId)?.name ||
                  (isRtl ? 'المجلد' : 'Folder')
                : isRtl
                  ? 'الكل'
                  : 'All'}
            </h2>
            <span className="text-xs font-mono-num text-slate-500 font-semibold">
              ({unifiedItems.length})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onOpenPdfTools('merge')}
              className="min-h-[36px] px-2.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-semibold hidden sm:flex items-center gap-1 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{isRtl ? 'دمج PDF' : 'Merge PDF'}</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenPdfTools('extract')}
              className="min-h-[36px] px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold hidden sm:flex items-center gap-1 cursor-pointer"
            >
              <Scissors className="w-3.5 h-3.5 text-teal-700" />
              <span>{isRtl ? 'استخراج' : 'Extract'}</span>
            </button>

            <button
              type="button"
              onClick={() => setSortNewest((s) => !s)}
              title={sortNewest ? (isRtl ? 'الأحدث أولاً' : 'Newest') : isRtl ? 'الأقدم أولاً' : 'Oldest'}
              className="min-h-[36px] px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 cursor-pointer"
            >
              {sortNewest
                ? isRtl
                  ? 'الأحدث'
                  : 'Newest'
                : isRtl
                  ? 'الأقدم'
                  : 'Oldest'}
            </button>

            <button
              type="button"
              onClick={() => setViewMode((v) => (v === 'list' ? 'grid' : 'list'))}
              aria-label={isRtl ? 'تبديل العرض' : 'Toggle View'}
              className="min-h-[36px] min-w-[36px] rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
            >
              {viewMode === 'list' ? (
                <LayoutGrid className="w-4 h-4" />
              ) : (
                <List className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setMultiSelect((m) => !m);
                if (multiSelect) setSelectedKeys([]);
              }}
              aria-label={isRtl ? 'تحديد متعدد' : 'Multi-select'}
              className={`min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                multiSelect
                  ? 'bg-teal-700 text-white'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              <CheckSquare className="w-4 h-4" />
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
              className={`min-h-[36px] px-3.5 py-1 rounded-xl text-xs font-bold shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer ${
                filter === btn.id
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              {btn.id === 'synced' && <Cloud className="w-3.5 h-3.5 shrink-0" />}
              <span>{btn.label}</span>
            </button>
          ))}
        </div>

        {/* Dedicated Synced Files Section Summary Banner */}
        {filter === 'synced' && (
          <div className="p-3.5 rounded-2xl bg-sky-50/80 border border-sky-200 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-900">
                <Cloud className="w-4 h-4 text-sky-600 shrink-0" />
                <span>
                  {isRtl
                    ? 'قسم الملفات المتزامنة (Google Drive + السحابة)'
                    : 'Synced Files Section (Google Drive + Cloud)'}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-600 leading-relaxed">
                {isRtl
                  ? `محفوظ على الجهاز + السحابة: ${syncedDocsStats.bothCopiesCount} · سحابي فقط: ${syncedDocsStats.cloudOnlyCount} · الوضع الحالي: ${
                      keepLocalAfterSync
                        ? 'الاحتفاظ بالأصل على الجهاز (موصى به)'
                        : 'سحابي فقط لتوفير المساحة'
                    }`
                  : `Local + Cloud: ${syncedDocsStats.bothCopiesCount} · Cloud-only: ${syncedDocsStats.cloudOnlyCount} · Mode: ${
                      keepLocalAfterSync ? 'Keep local copy (Recommended)' : 'Cloud-only after sync'
                    }`}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {googleUser && !googleUser.isDemo && effectiveOnline && onRefreshCloud && (
                <button
                  type="button"
                  disabled={isRefreshingCloud}
                  onClick={() => void onRefreshCloud()}
                  className="min-h-[36px] px-3 rounded-xl bg-white hover:bg-slate-50 border border-sky-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-teal-700 ${isRefreshingCloud ? 'animate-spin' : ''}`}
                  />
                  <span>{isRtl ? 'تحديث السحابة' : 'Refresh'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpenSync}
                className="min-h-[36px] px-3 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-bold cursor-pointer"
              >
                {isRtl ? 'خيارات التخزين' : 'Sync Policy'}
              </button>
            </div>
          </div>
        )}

        {/* Custom Folders Strip (if user created custom folders) */}
        {folders.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedFolderId(null)}
              className={`min-h-[38px] px-3 py-1 rounded-xl border text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer ${
                selectedFolderId === null
                  ? 'border-teal-700 bg-teal-50 text-teal-950 font-bold'
                  : 'border-slate-200 text-slate-800 hover:bg-slate-50'
              }`}
            >
              <Folder className="w-3.5 h-3.5" />
              <span>{isRtl ? 'الكل' : 'All'}</span>
            </button>
            {folders.map((folder) => {
              const count = savedDocs.filter((d) => d.folderId === folder.id).length;
              return (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => setSelectedFolderId(folder.id)}
                  className={`min-h-[38px] px-3 py-1 rounded-xl border text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer ${
                    selectedFolderId === folder.id
                      ? 'border-teal-700 bg-teal-50 text-teal-950 font-bold'
                      : 'border-slate-200 text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <Folder className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                  <span className="truncate max-w-[120px]">{folder.name}</span>
                  <span className="font-mono-num text-[11px] text-slate-500">({count})</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Multi-select Bulk Actions Bar */}
        {multiSelect && selectedKeys.length > 0 && (
          <div className="rounded-2xl bg-teal-50 border border-teal-200 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-teal-900">
              {isRtl
                ? `تم تحديد ${selectedKeys.length} عنصر`
                : `${selectedKeys.length} selected`}
            </span>
            <div className="flex items-center gap-1.5">
              {selectedKeys.length === 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const only = selectedKeys[0];
                    if (only.startsWith('batch:')) {
                      onPrintScanBatch(only.slice(6));
                    } else if (only.startsWith('doc:')) {
                      const d = savedDocs.find((x) => x.id === only.slice(4));
                      if (d) void onPrintSavedDoc(d);
                    }
                  }}
                  className="min-h-[34px] px-3 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'طباعة المحدد' : 'Print'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleBulkDeleteSelected}
                className="min-h-[34px] px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isRtl ? 'حذف المحدد' : 'Delete'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Active Unlinked Scan Session Fallback Row */}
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
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-semibold shrink-0 cursor-pointer"
            >
              {isRtl ? 'تصدير PDF' : 'Export PDF'}
            </button>
          </div>
        )}

        {/* Unified CamScanner-style File & Folder List/Grid (Matches Screenshot 2!) */}
        {unifiedItems.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-2xl">
            {isRtl ? 'لا توجد ملفات أو مجلدات مطابقة حالياً.' : 'No matching files or folders found.'}
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {unifiedItems.map((item) => {
              if (item.kind === 'batch') {
                const batch = item.batch;
                const itemKey = `batch:${batch.id}`;
                const isSelected = selectedKeys.includes(itemKey);
                const coverUrl = batch.pages[0]?.processedDataUrl;
                return (
                  <div
                    key={itemKey}
                    className={`rounded-2xl border bg-white p-2.5 flex flex-col justify-between gap-2 transition-all hover:shadow-sm ${
                      isSelected ? 'border-teal-600 ring-2 ring-teal-500/25' : 'border-slate-200'
                    }`}
                  >
                    <div
                      onClick={() => {
                        if (multiSelect) {
                          toggleSelectKey(itemKey);
                        } else {
                          onOpenScanBatch(batch.id, 'batch-review');
                        }
                      }}
                      className="relative aspect-[3/4] rounded-xl overflow-hidden border border-slate-200 bg-slate-50 cursor-pointer"
                    >
                      {coverUrl && (
                        <img
                          src={coverUrl}
                          alt={batch.name}
                          className="w-full h-full object-cover"
                        />
                      )}
                      <span className="absolute bottom-1.5 start-1.5 px-1.5 py-0.5 rounded-md bg-slate-900/80 text-white text-[10px] font-mono-num font-bold flex items-center gap-1">
                        <FolderOpen className="w-3 h-3 text-teal-400" />
                        <span>{batch.pages.length}</span>
                      </span>
                    </div>

                    <div className="min-w-0">
                      <p
                        onClick={() => onOpenScanBatch(batch.id, 'batch-review')}
                        className="text-xs font-bold text-slate-900 truncate cursor-pointer"
                      >
                        {batch.name}
                      </p>
                      <p className="text-[10px] text-slate-500 font-mono-num mt-0.5">
                        {formatDateTimeCompact(batch.updatedAt, isRtl)}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => onPrintScanBatch(batch.id)}
                        className="flex-1 min-h-[32px] rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>{isRtl ? 'طباعة' : 'Print'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenScanBatch(batch.id, 'batch-review')}
                        className="min-h-[32px] px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer"
                      >
                        {isRtl ? 'فتح' : 'Open'}
                      </button>
                    </div>
                  </div>
                );
              }

              const doc = item.doc;
              const itemKey = `doc:${doc.id}`;
              const isSelected = selectedKeys.includes(itemKey);
              return (
                <div
                  key={itemKey}
                  className={`rounded-2xl border bg-white p-2.5 flex flex-col justify-between gap-2 ${
                    isSelected ? 'border-teal-600 ring-2 ring-teal-500/25' : 'border-slate-200'
                  }`}
                >
                  <div
                    onClick={() => {
                      if (multiSelect) {
                        toggleSelectKey(itemKey);
                      } else if (doc.format === 'pdf') {
                        void onPrintSavedDoc(doc);
                      } else {
                        onProtectedDocAction(doc, 'download');
                      }
                    }}
                    className="relative aspect-[3/4] rounded-xl overflow-hidden border border-slate-200 bg-slate-50 flex items-center justify-center cursor-pointer"
                  >
                    {doc.isLocked ? (
                      <Lock className="w-7 h-7 text-amber-600" />
                    ) : doc.thumbnailUrl ? (
                      <img src={doc.thumbnailUrl} alt={doc.name} className="w-full h-full object-cover" />
                    ) : doc.format === 'pdf' ? (
                      <FileDown className="w-8 h-8 text-rose-500" />
                    ) : doc.format === 'csv' || doc.format === 'xlsx' ? (
                      <FileSpreadsheet className="w-8 h-8 text-emerald-600" />
                    ) : (
                      <FileText className="w-8 h-8 text-sky-600" />
                    )}
                    <span className="absolute bottom-1.5 start-1.5 px-1.5 py-0.5 rounded bg-slate-900/75 text-white text-[10px] font-mono-num uppercase">
                      {doc.format}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">{doc.name}</p>
                    <p className="text-[10px] text-slate-500 font-mono-num mt-0.5 flex items-center gap-1">
                      <span>{formatBytes(doc.sizeBytes)}</span>
                      {doc.syncStatus === 'synced' && (
                        <Cloud className="w-3 h-3 text-sky-600 shrink-0" />
                      )}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-100">
                    {doc.format === 'pdf' && (
                      <>
                        <button
                          type="button"
                          onClick={() => void onEditSavedDoc(doc)}
                          className="min-h-[32px] px-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5 text-teal-700" />
                          <span>{isRtl ? 'تعديل' : 'Edit'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onPrintSavedDoc(doc)}
                          className="flex-1 min-h-[32px] rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>{isRtl ? 'طباعة' : 'Print'}</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => onProtectedDocAction(doc, 'download')}
                      className="min-h-[32px] px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold flex items-center justify-center cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* Clean CamScanner List View (Exact Match to Screenshot 2) */
          <div className="divide-y divide-slate-100">
            {unifiedItems.map((item) => {
              if (item.kind === 'batch') {
                const batch = item.batch;
                const itemKey = `batch:${batch.id}`;
                const isActive = batch.id === activeBatchId;
                const isSelected = selectedKeys.includes(itemKey);
                const isMenuOpen = openMenuKey === itemKey;
                const isConfirmingDelete = confirmDeleteKey === itemKey;
                const coverUrl = batch.pages[0]?.processedDataUrl;

                return (
                  <div
                    key={itemKey}
                    className={`py-3 px-1 flex items-center justify-between gap-3 relative transition-colors ${
                      isActive ? 'bg-teal-50/40 rounded-xl px-2' : ''
                    }`}
                  >
                    {/* Start: Thumbnail + Title + Date & Page Count */}
                    <div
                      onClick={() => {
                        if (renamingBatchId === batch.id) return;
                        if (multiSelect) {
                          toggleSelectKey(itemKey);
                        } else {
                          onOpenScanBatch(batch.id, 'batch-review');
                        }
                      }}
                      className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                    >
                      <div className="relative w-14 h-16 rounded-xl overflow-hidden border border-slate-200 bg-white shrink-0">
                        {coverUrl && (
                          <img
                            src={coverUrl}
                            alt={batch.name}
                            className="w-full h-full object-cover"
                          />
                        )}
                        <span className="absolute bottom-1 start-1 w-4 h-4 rounded-full bg-teal-600 text-white flex items-center justify-center shadow-xs">
                          <FolderOpen className="w-2.5 h-2.5" />
                        </span>
                      </div>

                      <div className="min-w-0 flex-1">
                        {renamingBatchId === batch.id ? (
                          <form
                            onClick={(e) => e.stopPropagation()}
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
                          <p className="text-sm sm:text-base font-bold text-slate-900 truncate">
                            {batch.name}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1 font-mono-num">
                          <span>{formatDateTimeCompact(batch.updatedAt, isRtl)}</span>
                          <span>|</span>
                          <span className="inline-flex items-center gap-1 text-slate-600 font-semibold">
                            <Layers className="w-3 h-3 text-slate-400" />
                            <span>{batch.pages.length}</span>
                          </span>
                          {(batch.syncStatus === 'synced' ||
                            batch.syncStatus === 'queued' ||
                            batch.syncStatus === 'syncing') && (
                            <>
                              <span>|</span>
                              <span
                                className={`inline-flex items-center gap-1 font-sans font-semibold ${
                                  batch.syncStatus === 'synced'
                                    ? 'text-sky-700'
                                    : 'text-amber-700'
                                }`}
                              >
                                <Cloud className="w-3 h-3 shrink-0" />
                                <span>
                                  {batch.syncStatus === 'synced'
                                    ? isRtl
                                      ? 'متزامن Sync'
                                      : 'Synced'
                                    : isRtl
                                      ? 'في الانتظار'
                                      : 'Queued'}
                                </span>
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Trailing: Direct Print + More Menu / Checkbox (Matches Screenshot 2) */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      {isConfirmingDelete ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={async () => {
                              setConfirmDeleteKey(null);
                              await onDeleteScanBatch(batch.id);
                            }}
                            className="min-h-[34px] px-2.5 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                          >
                            {isRtl ? 'حذف' : 'Delete'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKey(null)}
                            className="min-h-[34px] px-2 rounded-lg bg-slate-200 text-slate-800 text-xs cursor-pointer"
                          >
                            {isRtl ? 'إلغاء' : 'Cancel'}
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onPrintScanBatch(batch.id)}
                            title={isRtl ? 'طباعة المجلد' : 'Print Folder'}
                            className="w-9 h-9 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-700 flex items-center justify-center cursor-pointer"
                          >
                            <Printer className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => toggleSelectKey(itemKey)}
                            aria-label={isRtl ? 'تحديد' : 'Select'}
                            className="w-9 h-9 rounded-xl hover:bg-slate-100 text-slate-400 flex items-center justify-center cursor-pointer"
                          >
                            {isSelected ? (
                              <CheckSquare className="w-4 h-4 text-teal-700" />
                            ) : (
                              <Square className="w-4 h-4" />
                            )}
                          </button>

                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => setOpenMenuKey(isMenuOpen ? null : itemKey)}
                              aria-label={isRtl ? 'خيارات المجلد' : 'Folder options'}
                              className="w-8 h-9 rounded-xl hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>
                            {isMenuOpen && (
                              <div className="absolute end-0 bottom-full mb-1 w-56 bg-white rounded-2xl border border-slate-200 shadow-2xl py-1.5 z-50 max-h-64 overflow-y-auto">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuKey(null);
                                    onOpenScanBatch(batch.id, 'batch-review');
                                  }}
                                  className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                >
                                  <FolderOpen className="w-3.5 h-3.5 text-teal-700" />
                                  <span>{isRtl ? 'فتح وعرض الصفحات' : 'Open Folder'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuKey(null);
                                    onOpenScanBatch(batch.id, 'edit');
                                  }}
                                  className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                >
                                  <SlidersHorizontal className="w-3.5 h-3.5 text-teal-700" />
                                  <span>{isRtl ? 'تعديل الصور' : 'Edit Photos'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuKey(null);
                                    onOpenScanBatch(batch.id, 'capture');
                                  }}
                                  className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                >
                                  <Camera className="w-3.5 h-3.5 text-teal-700" />
                                  <span>{isRtl ? 'التقاط المزيد بالكاميرا' : 'Capture More'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuKey(null);
                                    appendTargetBatchIdRef.current = batch.id;
                                    appendBatchInputRef.current?.click();
                                  }}
                                  className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5 text-sky-600" />
                                  <span>{isRtl ? 'إضافة صور من الجهاز' : 'Add Photos'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuKey(null);
                                    onOpenScanBatch(batch.id, 'export');
                                  }}
                                  className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                >
                                  <FileDown className="w-3.5 h-3.5 text-rose-600" />
                                  <span>{isRtl ? 'تصدير PDF' : 'Export PDF'}</span>
                                </button>
                                {googleUser && effectiveOnline && onSyncScanBatch && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuKey(null);
                                      void onSyncScanBatch(batch.id);
                                    }}
                                    className="w-full px-3 py-2 text-start text-xs font-semibold text-teal-800 hover:bg-teal-50 flex items-center gap-2 cursor-pointer"
                                  >
                                    <CloudUpload className="w-3.5 h-3.5 text-teal-700" />
                                    <span>
                                      {batch.syncStatus === 'synced'
                                        ? isRtl
                                          ? 'إعادة مزامنة المجلد'
                                          : 'Re-sync Folder'
                                        : isRtl
                                          ? 'مزامنة المجلد مع Drive'
                                          : 'Sync Folder to Drive'}
                                    </span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuKey(null);
                                    setRenameBatchDraft(batch.name);
                                    setRenamingBatchId(batch.id);
                                  }}
                                  className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5 text-slate-600" />
                                  <span>{isRtl ? 'إعادة تسمية' : 'Rename'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuKey(null);
                                    setConfirmDeleteKey(itemKey);
                                  }}
                                  className="w-full px-3 py-2 text-start text-xs font-semibold text-rose-700 hover:bg-rose-50 flex items-center gap-2 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>{isRtl ? 'حذف المجلد' : 'Delete Folder'}</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                );
              }

              // Saved Document Row (Matches Screenshot 2)
              const doc = item.doc;
              const itemKey = `doc:${doc.id}`;
              const isSelected = selectedKeys.includes(itemKey);
              const isMenuOpen = openMenuKey === itemKey;
              const isConfirmingDelete = confirmDeleteKey === itemKey;

              return (
                <div
                  key={itemKey}
                  className="py-3 px-1 flex items-center justify-between gap-3 relative"
                >
                  <div
                    onClick={() => {
                      if (renamingDocId === doc.id) return;
                      if (multiSelect) {
                        toggleSelectKey(itemKey);
                      } else if (doc.format === 'pdf') {
                        void onPrintSavedDoc(doc);
                      } else {
                        onProtectedDocAction(doc, 'download');
                      }
                    }}
                    className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                  >
                    {doc.isLocked ? (
                      <div className="w-14 h-16 rounded-xl flex items-center justify-center shrink-0 border border-amber-200 bg-amber-50 text-amber-700">
                        <Lock className="w-5 h-5" />
                      </div>
                    ) : doc.thumbnailUrl ? (
                      <div className="relative w-14 h-16 rounded-xl overflow-hidden border border-slate-200 bg-white shrink-0">
                        <img
                          src={doc.thumbnailUrl}
                          alt={doc.name}
                          className="w-full h-full object-cover"
                        />
                        <span
                          className={`absolute bottom-1 start-1 px-1 rounded text-[9px] font-bold uppercase text-white ${
                            doc.format === 'pdf'
                              ? 'bg-rose-600'
                              : doc.format === 'csv' || doc.format === 'xlsx'
                                ? 'bg-emerald-600'
                                : 'bg-sky-600'
                          }`}
                        >
                          {doc.format}
                        </span>
                      </div>
                    ) : (
                      <div
                        className={`w-14 h-16 rounded-xl flex items-center justify-center shrink-0 border border-slate-200 ${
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
                          onClick={(e) => e.stopPropagation()}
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
                            className="w-full min-h-[32px] px-2 rounded-lg border border-teal-600 text-xs font-bold text-slate-900 focus:outline-none bg-white"
                          />
                        </form>
                      ) : (
                        <p className="text-sm sm:text-base font-bold text-slate-900 truncate">
                          {doc.name}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 mt-1 font-mono-num">
                        <span>{formatDateTimeCompact(doc.createdAt, isRtl)}</span>
                        <span>|</span>
                        <span>{formatBytes(doc.sizeBytes)}</span>
                        {doc.syncStatus === 'synced' && (
                          <>
                            <span>|</span>
                            <span className="inline-flex items-center gap-1 text-sky-700 font-sans font-semibold">
                              <Cloud className="w-3 h-3 shrink-0" />
                              <span>
                                {doc.blob.size === 0 && doc.driveFileId
                                  ? isRtl
                                    ? 'سحابي فقط · اضغط للفتح'
                                    : 'Cloud-only · Tap to open'
                                  : isRtl
                                    ? 'محلي + سحابي'
                                    : 'Local + Cloud'}
                              </span>
                            </span>
                          </>
                        )}
                        {doc.pageDataUrls && doc.pageDataUrls.length > 0 && (
                          <>
                            <span>|</span>
                            <span className="inline-flex items-center gap-0.5">
                              <Layers className="w-3 h-3 text-slate-400" />
                              <span>{doc.pageDataUrls.length}</span>
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Trailing Controls */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isConfirmingDelete ? (
                      <div className="flex flex-wrap items-center gap-1">
                        {doc.syncStatus === 'synced' && doc.driveFileId && doc.blob.size > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteKey(null);
                              void onDeleteDoc(doc.id, 'local-only');
                            }}
                            className="min-h-[34px] px-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold cursor-pointer"
                          >
                            {isRtl ? 'من الجهاز فقط' : 'Device Only'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteKey(null);
                            void onDeleteDoc(doc.id, 'everywhere');
                          }}
                          className="min-h-[34px] px-2.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                        >
                          {doc.syncStatus === 'synced' && doc.driveFileId
                            ? isRtl
                              ? 'حذف نهائي'
                              : 'Delete All'
                            : isRtl
                              ? 'حذف'
                              : 'Delete'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteKey(null)}
                          className="min-h-[34px] px-2 rounded-lg bg-slate-200 text-slate-800 text-[11px] cursor-pointer"
                        >
                          {isRtl ? 'إلغاء' : 'Cancel'}
                        </button>
                      </div>
                    ) : (
                      <>
                        {doc.format === 'pdf' && (
                          <>
                            <button
                              type="button"
                              onClick={() => void onEditSavedDoc(doc)}
                              title={isRtl ? 'تعديل الصفحات والقص' : 'Edit Pages'}
                              className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
                            >
                              <SlidersHorizontal className="w-4 h-4 text-teal-700" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onPrintSavedDoc(doc)}
                              title={isRtl ? 'طباعة PDF' : 'Print PDF'}
                              className="w-9 h-9 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-700 flex items-center justify-center cursor-pointer"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => toggleSelectKey(itemKey)}
                          aria-label={isRtl ? 'تحديد' : 'Select'}
                          className="w-9 h-9 rounded-xl hover:bg-slate-100 text-slate-400 flex items-center justify-center cursor-pointer"
                        >
                          {isSelected ? (
                            <CheckSquare className="w-4 h-4 text-teal-700" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>

                        <div className="relative">
                          <button
                            type="button"
                            onClick={() => setOpenMenuKey(isMenuOpen ? null : itemKey)}
                            aria-label={isRtl ? 'خيارات الملف' : 'File options'}
                            className="w-8 h-9 rounded-xl hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>
                          {isMenuOpen && (
                            <div className="absolute end-0 top-10 w-56 bg-white rounded-2xl border border-slate-200 shadow-xl py-1.5 z-30">
                              {doc.format === 'pdf' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuKey(null);
                                    void onEditSavedDoc(doc);
                                  }}
                                  className="w-full px-3 py-2 text-start text-xs font-bold text-teal-900 hover:bg-teal-50 flex items-center gap-2 cursor-pointer"
                                >
                                  <SlidersHorizontal className="w-3.5 h-3.5 text-teal-700" />
                                  <span>
                                    {isRtl ? 'فتح وتحرير الصفحات' : 'Open & Edit Pages'}
                                  </span>
                                </button>
                              )}
                              {doc.format === 'pdf' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuKey(null);
                                    void onPrintSavedDoc(doc);
                                  }}
                                  className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                >
                                  <Printer className="w-3.5 h-3.5 text-teal-700" />
                                  <span>{isRtl ? 'طباعة' : 'Print'}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuKey(null);
                                  onProtectedDocAction(doc, 'download');
                                }}
                                className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5 text-teal-700" />
                                <span>{isRtl ? 'تحميل' : 'Download'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuKey(null);
                                  onProtectedDocAction(doc, 'share');
                                }}
                                className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                              >
                                <Share2 className="w-3.5 h-3.5 text-sky-600" />
                                <span>{isRtl ? 'مشاركة' : 'Share'}</span>
                              </button>
                              {doc.syncStatus !== 'synced' && googleUser && effectiveOnline && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuKey(null);
                                    void onUploadSingleDoc(doc.id);
                                  }}
                                  className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                >
                                  <CloudUpload className="w-3.5 h-3.5 text-teal-700" />
                                  <span>{isRtl ? 'رفع إلى Google Drive' : 'Upload to Drive'}</span>
                                </button>
                              )}
                              {doc.syncStatus === 'synced' &&
                                doc.driveFileId &&
                                doc.blob.size > 0 &&
                                onMakeDocCloudOnly && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuKey(null);
                                      void onMakeDocCloudOnly(doc.id);
                                    }}
                                    className="w-full px-3 py-2 text-start text-xs font-semibold text-sky-800 hover:bg-sky-50 flex items-center gap-2 cursor-pointer"
                                  >
                                    <Cloud className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                    <span>
                                      {isRtl
                                        ? 'إبقاء سحابي فقط (حذف من الجهاز)'
                                        : 'Keep Cloud-Only (Free Space)'}
                                    </span>
                                  </button>
                                )}
                              {doc.blob.size === 0 && doc.driveFileId && onKeepDocLocally && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuKey(null);
                                    void onKeepDocLocally(doc);
                                  }}
                                  className="w-full px-3 py-2 text-start text-xs font-semibold text-teal-800 hover:bg-teal-50 flex items-center gap-2 cursor-pointer"
                                >
                                  <HardDrive className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                                  <span>
                                    {isRtl
                                      ? 'حفظ نسخة على الجهاز (أوفلاين)'
                                      : 'Save Local Copy (Offline)'}
                                  </span>
                                </button>
                              )}
                              {doc.format === 'pdf' && doc.pageDataUrls && doc.pageDataUrls.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuKey(null);
                                    void onRecompressDoc(doc.id, 'high');
                                  }}
                                  className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                >
                                  <Minimize2 className="w-3.5 h-3.5 text-teal-700" />
                                  <span>{isRtl ? 'ضغط بحجم أصغر' : 'Recompress Smaller'}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuKey(null);
                                  onToggleLockDoc(doc.id);
                                }}
                                className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                              >
                                {doc.isLocked ? (
                                  <Unlock className="w-3.5 h-3.5 text-amber-600" />
                                ) : (
                                  <Lock className="w-3.5 h-3.5 text-amber-600" />
                                )}
                                <span>
                                  {doc.isLocked
                                    ? isRtl
                                      ? 'فك القفل'
                                      : 'Unlock'
                                    : pinConfigured
                                      ? isRtl
                                        ? 'قفل برمز PIN'
                                        : 'Lock with PIN'
                                      : isRtl
                                        ? 'تعيين PIN'
                                        : 'Set PIN'}
                                </span>
                              </button>
                              {folders.length > 0 && (
                                <div className="px-3 py-1.5 border-t border-slate-100">
                                  <select
                                    value={doc.folderId ?? ''}
                                    onChange={(e) => {
                                      onMoveDocToFolder(doc.id, e.target.value || null);
                                      setOpenMenuKey(null);
                                    }}
                                    className="w-full min-h-[32px] px-2 rounded-lg border border-slate-200 text-xs bg-white text-slate-700"
                                  >
                                    <option value="">
                                      {isRtl ? 'نقل لمجلد: بدون مجلد' : 'Folder: None'}
                                    </option>
                                    {folders.map((f) => (
                                      <option key={f.id} value={f.id}>
                                        {f.name}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuKey(null);
                                  setRenameDraft(doc.name);
                                  setRenamingDocId(doc.id);
                                }}
                                className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5 text-slate-600" />
                                <span>{isRtl ? 'إعادة تسمية' : 'Rename'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuKey(null);
                                  setConfirmDeleteKey(itemKey);
                                }}
                                className="w-full px-3 py-2 text-start text-xs font-semibold text-rose-700 hover:bg-rose-50 flex items-center gap-2 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>{isRtl ? 'حذف' : 'Delete'}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </>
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
