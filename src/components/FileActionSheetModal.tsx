import React from 'react';
import {
  Camera,
  Cloud,
  CloudUpload,
  Download,
  FileDown,
  FolderOpen,
  HardDrive,
  Lock,
  Minimize2,
  Pencil,
  Plus,
  Printer,
  Share2,
  SlidersHorizontal,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  CompressionLevel,
  DocumentFolder,
  GoogleUserProfile,
  Language,
  SavedDocumentRecord,
  ScanBatchFolder,
} from '../types';

interface FileActionSheetModalProps {
  lang: Language;
  openMenuKey: string | null;
  scanBatches: ScanBatchFolder[];
  savedDocs: SavedDocumentRecord[];
  folders: DocumentFolder[];
  googleUser: GoogleUserProfile | null;
  effectiveOnline: boolean;
  pinConfigured: boolean;
  onClose: () => void;
  onOpenScanBatch: (batchId: string, view: 'batch-review' | 'edit' | 'capture' | 'export') => void;
  onSyncScanBatch: (batchId: string) => Promise<void>;
  onPrintScanBatch: (batchId: string) => void;
  onPrintSavedDoc: (doc: SavedDocumentRecord) => Promise<void>;
  onEditSavedDoc: (doc: SavedDocumentRecord) => Promise<void>;
  onUploadSingleDoc: (docId: string) => Promise<void>;
  onMakeDocCloudOnly?: (docId: string) => Promise<void>;
  onKeepDocLocally?: (doc: SavedDocumentRecord) => Promise<void>;
  onRecompressDoc: (docId: string, level: CompressionLevel) => Promise<void>;
  onToggleLockDoc: (docId: string) => void;
  onMoveDocToFolder: (docId: string, folderId: string | null) => void;
  onProtectedDocAction: (doc: SavedDocumentRecord, action: 'download' | 'share') => void;
  onStartRenameBatch: (batchId: string, currentName: string) => void;
  onStartRenameDoc: (docId: string, currentName: string) => void;
  onStartDelete: (itemKey: string) => void;
  onAppendPhotos: (batchId: string) => void;
}

export const FileActionSheetModal: React.FC<FileActionSheetModalProps> = ({
  lang,
  openMenuKey,
  scanBatches,
  savedDocs,
  folders,
  googleUser,
  effectiveOnline,
  pinConfigured,
  onClose,
  onOpenScanBatch,
  onSyncScanBatch,
  onPrintScanBatch,
  onPrintSavedDoc,
  onEditSavedDoc,
  onUploadSingleDoc,
  onMakeDocCloudOnly,
  onKeepDocLocally,
  onRecompressDoc,
  onToggleLockDoc,
  onMoveDocToFolder,
  onProtectedDocAction,
  onStartRenameBatch,
  onStartRenameDoc,
  onStartDelete,
  onAppendPhotos,
}) => {
  if (!openMenuKey) return null;
  const isRtl = lang === 'ar';

  const isBatch = openMenuKey.startsWith('batch:');
  const targetId = openMenuKey.slice(openMenuKey.indexOf(':') + 1);

  const batch = isBatch ? scanBatches.find((b) => b.id === targetId) : null;
  const doc = !isBatch ? savedDocs.find((d) => d.id === targetId) : null;

  if (!batch && !doc) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      dir={isRtl ? 'rtl' : 'ltr'}
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden flex justify-center pt-2.5">
          <div className="w-10 h-1.5 rounded-full bg-slate-200" />
        </div>

        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 truncate" dir="auto">
              {batch?.name || doc?.name}
            </h3>
            <p className="text-[11px] text-slate-500 truncate mt-0.5">
              {isBatch
                ? isRtl
                  ? `مجلد مسح (${batch?.pages.length || 0} صفحات)`
                  : `Scan Folder (${batch?.pages.length || 0} pages)`
                : `${(doc?.format || 'PDF').toUpperCase()} • ${doc?.isLocked ? (isRtl ? 'مقفل برمز' : 'Locked') : (isRtl ? 'مستند محفوظ' : 'Saved Document')}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isRtl ? 'إغلاق' : 'Close'}
            className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 overflow-y-auto space-y-1">
          {batch && (
            <>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenScanBatch(batch.id, 'batch-review');
                }}
                className="w-full min-h-[46px] px-3.5 rounded-xl hover:bg-slate-50 text-slate-900 text-xs font-semibold flex items-center gap-3 cursor-pointer"
              >
                <FolderOpen className="w-4 h-4 text-teal-700 shrink-0" />
                <span>{isRtl ? 'فتح وعرض الصفحات' : 'Open Folder'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenScanBatch(batch.id, 'edit');
                }}
                className="w-full min-h-[46px] px-3.5 rounded-xl hover:bg-slate-50 text-slate-900 text-xs font-semibold flex items-center gap-3 cursor-pointer"
              >
                <SlidersHorizontal className="w-4 h-4 text-teal-700 shrink-0" />
                <span>{isRtl ? 'تعديل الصور' : 'Edit Photos'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenScanBatch(batch.id, 'capture');
                }}
                className="w-full min-h-[46px] px-3.5 rounded-xl hover:bg-slate-50 text-slate-900 text-xs font-semibold flex items-center gap-3 cursor-pointer"
              >
                <Camera className="w-4 h-4 text-teal-700 shrink-0" />
                <span>{isRtl ? 'التقاط المزيد بالكاميرا' : 'Capture More'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onAppendPhotos(batch.id);
                }}
                className="w-full min-h-[46px] px-3.5 rounded-xl hover:bg-slate-50 text-slate-900 text-xs font-semibold flex items-center gap-3 cursor-pointer"
              >
                <Plus className="w-4 h-4 text-sky-600 shrink-0" />
                <span>{isRtl ? 'إضافة صور من الجهاز' : 'Add Photos'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenScanBatch(batch.id, 'export');
                }}
                className="w-full min-h-[46px] px-3.5 rounded-xl hover:bg-slate-50 text-slate-900 text-xs font-semibold flex items-center gap-3 cursor-pointer"
              >
                <FileDown className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{isRtl ? 'تصدير PDF' : 'Export PDF'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onPrintScanBatch(batch.id);
                }}
                className="w-full min-h-[46px] px-3.5 rounded-xl hover:bg-slate-50 text-slate-900 text-xs font-semibold flex items-center gap-3 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-teal-700 shrink-0" />
                <span>{isRtl ? 'طباعة المجلد' : 'Print Folder'}</span>
              </button>

              {googleUser && effectiveOnline && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    void onSyncScanBatch(batch.id);
                  }}
                  className="w-full min-h-[46px] px-3.5 rounded-xl hover:bg-teal-50 text-teal-900 text-xs font-semibold flex items-center gap-3 cursor-pointer"
                >
                  <CloudUpload className="w-4 h-4 text-teal-700 shrink-0" />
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
                  onClose();
                  onStartRenameBatch(batch.id, batch.name);
                }}
                className="w-full min-h-[46px] px-3.5 rounded-xl hover:bg-slate-50 text-slate-900 text-xs font-semibold flex items-center gap-3 cursor-pointer"
              >
                <Pencil className="w-4 h-4 text-slate-600 shrink-0" />
                <span>{isRtl ? 'إعادة تسمية' : 'Rename'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartDelete(openMenuKey);
                }}
                className="w-full min-h-[46px] px-3.5 rounded-xl hover:bg-rose-50 text-rose-700 text-xs font-semibold flex items-center gap-3 cursor-pointer"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>{isRtl ? 'حذف المجلد' : 'Delete Folder'}</span>
              </button>
            </>
          )}

          {doc && (
            <>
              {doc.format === 'pdf' && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    void onEditSavedDoc(doc);
                  }}
                  className="w-full min-h-[46px] px-3.5 rounded-xl hover:bg-slate-50 text-slate-900 text-xs font-semibold flex items-center gap-3 cursor-pointer"
                >
                  <SlidersHorizontal className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>{isRtl ? 'فتح وتحرير الصفحات' : 'Open & Edit Pages'}</span>
                </button>
              )}

              {doc.format === 'pdf' && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    void onPrintSavedDoc(doc);
                  }}
                  className="w-full min-h-[46px] px-3.5 rounded-xl hover:bg-slate-50 text-slate-900 text-xs font-semibold flex items-center gap-3 cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>{isRtl ? 'طباعة' : 'Print'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onProtectedDocAction(doc, 'download');
                }}
                className="w-full min-h-[46px] px-3.5 rounded-xl hover:bg-slate-50 text-slate-900 text-xs font-semibold flex items-center gap-3 cursor-pointer"
              >
                <Download className="w-4 h-4 text-teal-700 shrink-0" />
                <span>{isRtl ? 'تحميل' : 'Download'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onProtectedDocAction(doc, 'share');
                }}
                className="w-full min-h-[46px] px-3.5 rounded-xl hover:bg-slate-50 text-slate-900 text-xs font-semibold flex items-center gap-3 cursor-pointer"
              >
                <Share2 className="w-4 h-4 text-sky-600 shrink-0" />
                <span>{isRtl ? 'مشاركة' : 'Share'}</span>
              </button>

              {doc.syncStatus !== 'synced' && googleUser && effectiveOnline && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    void onUploadSingleDoc(doc.id);
                  }}
                  className="w-full min-h-[46px] px-3.5 rounded-xl hover:bg-slate-50 text-slate-900 text-xs font-semibold flex items-center gap-3 cursor-pointer"
                >
                  <CloudUpload className="w-4 h-4 text-teal-700 shrink-0" />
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
                      onClose();
                      void onMakeDocCloudOnly(doc.id);
                    }}
                    className="w-full min-h-[46px] px-3.5 rounded-xl hover:bg-sky-50 text-sky-900 text-xs font-semibold flex items-center gap-3 cursor-pointer"
                  >
                    <Cloud className="w-4 h-4 text-sky-600 shrink-0" />
                    <span>
                      {isRtl ? 'إبقاء سحابي فقط (توفير المساحة)' : 'Keep Cloud-Only (Free Space)'}
                    </span>
                  </button>
                )}

              {doc.blob.size === 0 && doc.driveFileId && onKeepDocLocally && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    void onKeepDocLocally(doc);
                  }}
                  className="w-full min-h-[46px] px-3.5 rounded-xl hover:bg-teal-50 text-teal-900 text-xs font-semibold flex items-center gap-3 cursor-pointer"
                >
                  <HardDrive className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>{isRtl ? 'حفظ نسخة على الجهاز (أوفلاين)' : 'Save Local Copy'}</span>
                </button>
              )}

              {doc.format === 'pdf' && doc.pageDataUrls && doc.pageDataUrls.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    void onRecompressDoc(doc.id, 'high');
                  }}
                  className="w-full min-h-[46px] px-3.5 rounded-xl hover:bg-slate-50 text-slate-900 text-xs font-semibold flex items-center gap-3 cursor-pointer"
                >
                  <Minimize2 className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>{isRtl ? 'ضغط بحجم أصغر' : 'Recompress Smaller'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onToggleLockDoc(doc.id);
                }}
                className="w-full min-h-[46px] px-3.5 rounded-xl hover:bg-slate-50 text-slate-900 text-xs font-semibold flex items-center gap-3 cursor-pointer"
              >
                {doc.isLocked ? (
                  <Unlock className="w-4 h-4 text-amber-600 shrink-0" />
                ) : (
                  <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                )}
                <span>
                  {doc.isLocked
                    ? isRtl
                      ? 'فك قفل الحماية'
                      : 'Unlock Document'
                    : pinConfigured
                      ? isRtl
                        ? 'قفل برمز PIN سري'
                        : 'Lock with PIN'
                      : isRtl
                        ? 'تعيين رمز PIN'
                        : 'Set PIN'}
                </span>
              </button>

              {folders.length > 0 && (
                <div className="px-3.5 py-2 border-y border-slate-100 my-1 space-y-1">
                  <span className="text-[10px] font-bold text-slate-400 block">
                    {isRtl ? 'نقل إلى مجلد' : 'Move to folder'}
                  </span>
                  <select
                    value={doc.folderId ?? ''}
                    onChange={(e) => {
                      onMoveDocToFolder(doc.id, e.target.value || null);
                      onClose();
                    }}
                    className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 text-xs bg-white text-slate-800 font-semibold"
                  >
                    <option value="">{isRtl ? 'بدون مجلد (الرئيسية)' : 'No Folder (Root)'}</option>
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
                  onClose();
                  onStartRenameDoc(doc.id, doc.name);
                }}
                className="w-full min-h-[46px] px-3.5 rounded-xl hover:bg-slate-50 text-slate-900 text-xs font-semibold flex items-center gap-3 cursor-pointer"
              >
                <Pencil className="w-4 h-4 text-slate-600 shrink-0" />
                <span>{isRtl ? 'إعادة تسمية' : 'Rename'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartDelete(openMenuKey);
                }}
                className="w-full min-h-[46px] px-3.5 rounded-xl hover:bg-rose-50 text-rose-700 text-xs font-semibold flex items-center gap-3 cursor-pointer"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>{isRtl ? 'حذف المستند' : 'Delete Document'}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
