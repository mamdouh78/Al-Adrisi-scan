import React from 'react';
import { MoreVertical, Pencil, Share2, Trash2, X } from 'lucide-react';
import { Language } from '../types';

interface CamScannerMultiSelectBarProps {
  lang: Language;
  selectedCount: number;
  totalCount: number;
  isAllSelected: boolean;
  onSelectAllToggle: () => void;
  onClose: () => void;
  onShare: () => void;
  onRename?: () => void;
  onDelete: () => void;
  onMore: () => void;
}

export const CamScannerMultiSelectBar: React.FC<CamScannerMultiSelectBarProps> = ({
  lang,
  selectedCount,
  totalCount,
  isAllSelected,
  onSelectAllToggle,
  onClose,
  onShare,
  onRename,
  onDelete,
  onMore,
}) => {
  const isRtl = lang === 'ar';

  return (
    <>
      {/* Top Selection Header Bar */}
      <div className="sticky top-0 z-30 bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-lg flex items-center justify-between mb-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            aria-label={isRtl ? 'إغلاق' : 'Close'}
            className="w-8 h-8 rounded-full hover:bg-slate-800 text-slate-300 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <span className="text-sm font-bold">
            {isRtl ? `تم تحديد ${selectedCount}` : `${selectedCount} selected`}
          </span>
        </div>

        <button
          type="button"
          onClick={onSelectAllToggle}
          className="text-xs font-bold text-teal-400 hover:text-teal-300 px-3 py-1.5 rounded-lg hover:bg-slate-800 cursor-pointer"
        >
          {isAllSelected
            ? isRtl
              ? 'إلغاء الكل'
              : 'Deselect All'
            : isRtl
              ? `اختر الكل (${totalCount})`
              : `Select All (${totalCount})`}
        </button>
      </div>

      {/* Bottom Floating CamScanner Action Bar */}
      <div className="fixed bottom-20 left-4 right-4 z-40 max-w-lg mx-auto bg-slate-900/95 backdrop-blur-md text-white rounded-2xl shadow-2xl px-4 py-2.5 flex items-center justify-around border border-slate-700">
        <button
          type="button"
          disabled={selectedCount === 0}
          onClick={onShare}
          className="flex flex-col items-center gap-1 text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer py-1 px-3 rounded-xl hover:bg-slate-800 transition"
        >
          <Share2 className="w-5 h-5 text-sky-400" />
          <span className="text-[11px] font-semibold">{isRtl ? 'مشاركة' : 'Share'}</span>
        </button>

        {selectedCount === 1 && onRename && (
          <button
            type="button"
            onClick={onRename}
            className="flex flex-col items-center gap-1 text-slate-300 hover:text-white cursor-pointer py-1 px-3 rounded-xl hover:bg-slate-800 transition"
          >
            <Pencil className="w-5 h-5 text-amber-400" />
            <span className="text-[11px] font-semibold">{isRtl ? 'إعادة التسمية' : 'Rename'}</span>
          </button>
        )}

        <button
          type="button"
          disabled={selectedCount === 0}
          onClick={onDelete}
          className="flex flex-col items-center gap-1 text-rose-400 hover:text-rose-300 disabled:opacity-40 cursor-pointer py-1 px-3 rounded-xl hover:bg-slate-800 transition"
        >
          <Trash2 className="w-5 h-5" />
          <span className="text-[11px] font-semibold">{isRtl ? 'حذف' : 'Delete'}</span>
        </button>

        <button
          type="button"
          disabled={selectedCount === 0}
          onClick={onMore}
          className="flex flex-col items-center gap-1 text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer py-1 px-3 rounded-xl hover:bg-slate-800 transition"
        >
          <MoreVertical className="w-5 h-5 text-teal-400" />
          <span className="text-[11px] font-semibold">{isRtl ? 'المزيد' : 'More'}</span>
        </button>
      </div>
    </>
  );
};
