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
} from 'lucide-react';
import {
  CompressionLevel,
  DocumentFolder,
  GoogleUserProfile,
  Language,
  SavedDocumentRecord,
  ScanBatchFolder,
} from '../types';

interface FileActionPopoverProps {
  lang: Language;
  itemKey: string;
  openMenuKey: string | null;
  anchorRect?: DOMRect | null;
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

export const FileActionPopover: React.FC<FileActionPopoverProps> = ({
  lang,
  itemKey,
  openMenuKey,
  anchorRect,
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
  if (openMenuKey !== itemKey) return null;
  const isRtl = lang === 'ar';

  const isBatch = itemKey.startsWith('batch:');
  const targetId = itemKey.slice(itemKey.indexOf(':') + 1);

  const batch = isBatch ? scanBatches.find((b) => b.id === targetId) : null;
  const doc = !isBatch ? savedDocs.find((d) => d.id === targetId) : null;

  if (!batch && !doc) return null;

  // Compute fixed position anchored to button rect so it never clips and opens upwards
  let style: React.CSSProperties = {
    position: 'fixed',
    zIndex: 9999,
    width: 240,
    maxHeight: '320px',
  };

  if (anchorRect) {
    const rect = anchorRect;
    const popoverHeight = 300;
    // Prefer opening above (upwards)
    let top = rect.top - popoverHeight - 6;
    if (top < 10) {
      // If not enough room above, open below
      top = rect.bottom + 6;
    }
    let left = isRtl ? rect.right - 240 : rect.left;
    if (left < 10) left = 10;
    if (left + 240 > window.innerWidth - 10) {
      left = window.innerWidth - 250;
    }
    style.top = `${Math.max(8, top)}px`;
    style.left = `${Math.max(8, left)}px`;
  } else {
    style.bottom = '80px';
    style.left = '50%';
    style.transform = 'translateX(-50%)';
  }

  return (
    <>
      {/* Invisible backdrop to close on outside click instantly */}
      <div className="fixed inset-0 z-[9998] bg-transparent" onClick={onClose} />

      {/* Upwards Fixed Popover Menu */}
      <div
        style={style}
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl py-2 overflow-y-auto animate-in fade-in zoom-in-95 duration-150"
        dir={isRtl ? 'rtl' : 'ltr'}
      >
        <div className="px-3 pb-2 border-b border-slate-100 mb-1">
          <p className="text-xs font-bold text-slate-900 truncate" dir="auto">
            {batch?.name || doc?.name}
          </p>
        </div>

        {batch && (
          <>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenScanBatch(batch.id, 'batch-review');
              }}
              className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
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
              className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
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
              className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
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
              className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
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
              className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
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
              className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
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
                className="w-full px-3 py-2 text-start text-xs font-semibold text-teal-900 hover:bg-teal-50 flex items-center gap-2 cursor-pointer"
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
              className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
            >
              <Pencil className="w-4 h-4 text-slate-600 shrink-0" />
              <span>{isRtl ? 'إعادة تسمية' : 'Rename'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onStartDelete(itemKey);
              }}
              className="w-full px-3 py-2 text-start text-xs font-semibold text-rose-700 hover:bg-rose-50 flex items-center gap-2 cursor-pointer"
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
                className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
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
                className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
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
              className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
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
              className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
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
                className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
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
                  className="w-full px-3 py-2 text-start text-xs font-semibold text-sky-900 hover:bg-sky-50 flex items-center gap-2 cursor-pointer"
                >
                  <Cloud className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>{isRtl ? 'إبقاء سحابي فقط' : 'Keep Cloud-Only'}</span>
                </button>
              )}
            {doc.blob.size === 0 && doc.driveFileId && onKeepDocLocally && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  void onKeepDocLocally(doc);
                }}
                className="w-full px-3 py-2 text-start text-xs font-semibold text-teal-900 hover:bg-teal-50 flex items-center gap-2 cursor-pointer"
              >
                <HardDrive className="w-4 h-4 text-teal-700 shrink-0" />
                <span>{isRtl ? 'حفظ نسخة على الجهاز' : 'Save Local Copy'}</span>
              </button>
            )}
            {doc.format === 'pdf' && doc.pageDataUrls && doc.pageDataUrls.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  void onRecompressDoc(doc.id, 'high');
                }}
                className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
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
              className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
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
                      ? 'قفل برمز PIN'
                      : 'Lock with PIN'
                    : isRtl
                      ? 'تعيين رمز PIN'
                      : 'Set PIN'}
              </span>
            </button>
            {folders.length > 0 && (
              <div className="px-3 py-1.5 border-t border-slate-100">
                <select
                  value={doc.folderId ?? ''}
                  onChange={(e) => {
                    onMoveDocToFolder(doc.id, e.target.value || null);
                    onClose();
                  }}
                  className="w-full min-h-[32px] px-2 rounded-lg border border-slate-200 text-xs bg-white text-slate-800"
                >
                  <option value="">{isRtl ? 'بدون مجلد' : 'No Folder'}</option>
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
              className="w-full px-3 py-2 text-start text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
            >
              <Pencil className="w-4 h-4 text-slate-600 shrink-0" />
              <span>{isRtl ? 'إعادة تسمية' : 'Rename'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onStartDelete(itemKey);
              }}
              className="w-full px-3 py-2 text-start text-xs font-semibold text-rose-700 hover:bg-rose-50 flex items-center gap-2 cursor-pointer"
            >
              <Trash2 className="w-4 h-4 shrink-0" />
              <span>{isRtl ? 'حذف المستند' : 'Delete Document'}</span>
            </button>
          </>
        )}
      </div>
    </>
  );
};
