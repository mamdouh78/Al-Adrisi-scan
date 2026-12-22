import React, { useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { Language } from '../types';
import { ToolIcon } from './ToolIcon';

export type ToolActionId =
  | 'to-word'
  | 'to-excel'
  | 'to-ppt'
  | 'to-pdf'
  | 'long-image'
  | 'import-photos'
  | 'import-files'
  | 'signature'
  | 'watermark'
  | 'merge-pdf'
  | 'extract-pdf'
  | 'reorder-pages'
  | 'compress-pdf'
  | 'app-lock'
  | 'erase-marks'
  | 'smart-erase'
  | 'enhance-docs'
  | 'translate'
  | 'restore-original'
  | 'id-card'
  | 'id-photo'
  | 'extract-text'
  | 'scan-books'
  | 'whiteboard'
  | 'timestamp-stamp'
  | 'qr-scan'
  | 'print-doc'
  | 'scan-device';

interface ToolsViewProps {
  lang: Language;
  onTriggerTool: (tool: ToolActionId) => void;
  onImportPhotos: (files: FileList) => Promise<void>;
}

export const ToolsView: React.FC<ToolsViewProps> = ({
  lang,
  onTriggerTool,
  onImportPhotos,
}) => {
  const isRtl = lang === 'ar';
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');

  const sections: {
    title: string;
    items: {
      id: ToolActionId;
      label: string;
      keywords: string;
    }[];
  }[] = [
    {
      title: isRtl ? 'التحويل' : 'Convert',
      items: [
        { id: 'to-word', label: isRtl ? 'إلى Word' : 'To Word', keywords: 'word docx وورد مستند' },
        { id: 'to-excel', label: isRtl ? 'إلى Excel' : 'To Excel', keywords: 'excel csv جدول إكسل' },
        { id: 'to-ppt', label: isRtl ? 'تحويل إلى PPT' : 'To PowerPoint', keywords: 'ppt powerpoint عرض تقديمي' },
        { id: 'to-pdf', label: isRtl ? 'إلى PDF مضغوط' : 'To PDF', keywords: 'pdf تصدير ملف' },
        { id: 'long-image', label: isRtl ? 'PDF إلى صورة طويلة' : 'Long Vertical Image', keywords: 'long image صورة طويلة' },
      ],
    },
    {
      title: isRtl ? 'استيراد' : 'Import',
      items: [
        { id: 'import-photos', label: isRtl ? 'استيراد صور' : 'Import Photos', keywords: 'import photos gallery معرض صور' },
        { id: 'import-files', label: isRtl ? 'استيراد ملفات' : 'Import Files', keywords: 'import files pdf ملفات' },
        { id: 'scan-device', label: isRtl ? 'سحب من الماسح (WIA)' : 'Scanner (WIA)', keywords: 'scanner twain wia مسح ضوئي خارجي طابعة سحب كمبيوتر' },
      ],
    },
    {
      title: isRtl ? 'التحرير' : 'Edit',
      items: [
        { id: 'signature', label: isRtl ? 'التوقيع' : 'Signature', keywords: 'sign signature توقيع إمضاء' },
        { id: 'watermark', label: isRtl ? 'إضافة علامة مائية' : 'Watermark', keywords: 'watermark علامة مائية ختم' },
        { id: 'merge-pdf', label: isRtl ? 'دمج الملفات PDF' : 'Merge PDFs', keywords: 'merge combine دمج pdf' },
        { id: 'extract-pdf', label: isRtl ? 'استخراج صفحات PDF' : 'Extract PDF', keywords: 'extract split فصل استخراج pdf' },
        { id: 'reorder-pages', label: isRtl ? 'إعادة ترتيب الصفحات' : 'Reorder Pages', keywords: 'reorder sort ترتيب صفحات' },
        { id: 'compress-pdf', label: isRtl ? 'ضغط وتصغير PDF' : 'Compress PDF', keywords: 'compress shrink ضغط تصغير حجم' },
        { id: 'print-doc', label: isRtl ? 'طباعة المستندات' : 'Print Pages', keywords: 'print printer طباعة ورق' },
        { id: 'app-lock', label: isRtl ? 'قفل PIN' : 'PIN Lock', keywords: 'lock pin password قفل حماية' },
      ],
    },
    {
      title: isRtl ? 'أدوات الذكاء والتنظيف' : 'Smart Cleanup & AI',
      items: [
        { id: 'erase-marks', label: isRtl ? 'تمويه وإخفاء' : 'Privacy Redact', keywords: 'blur redact privacy تمويه إخفاء' },
        { id: 'smart-erase', label: isRtl ? 'المحو الذكي' : 'Spot Eraser', keywords: 'erase clean محو تنظيف إزالة' },
        { id: 'enhance-docs', label: isRtl ? 'تحسين المستندات' : 'Enhance HD', keywords: 'enhance hd filter تحسين فلاتر إضاءة' },
        { id: 'translate', label: isRtl ? 'ترجمة بالذكاء' : 'AI Translate', keywords: 'translate ترجمة لغة' },
        { id: 'restore-original', label: isRtl ? 'استعادة الصورة' : 'Restore Original', keywords: 'restore original استعادة الأصل' },
      ],
    },
    {
      title: isRtl ? 'المسح الضوئي' : 'Scanning Modes',
      items: [
        { id: 'id-card', label: isRtl ? 'بطاقة ID (1:1 A4)' : 'ID Card (1:1 A4)', keywords: 'id card a4 بطاقة هوية رقم قومي' },
        { id: 'id-photo', label: isRtl ? 'صانع الصور ID' : 'ID Photo 3×4', keywords: 'id photo 3x4 صورة شخصية' },
        { id: 'extract-text', label: isRtl ? 'استخراج النص' : 'OCR Text', keywords: 'ocr text نص كتابة' },
        { id: 'scan-books', label: isRtl ? 'الكتب (تصوير متعدد)' : 'Books (Batch)', keywords: 'books batch كتب تصوير متعدد' },
        { id: 'whiteboard', label: isRtl ? 'سبورة بيضاء' : 'Whiteboard', keywords: 'whiteboard سبورة' },
        { id: 'timestamp-stamp', label: isRtl ? 'الطابع الزمني' : 'Timestamp Stamp', keywords: 'timestamp date طابع زمني تاريخ' },
      ],
    },
    {
      title: isRtl ? 'غير ذلك' : 'Other Tools',
      items: [
        { id: 'qr-scan', label: isRtl ? 'مسح الرمز (QR)' : 'QR & Barcode', keywords: 'qr barcode باركود رمز' },
      ],
    },
  ];

  const normalizedQuery = query.trim().toLowerCase();
  const visibleSections = sections
    .map((sec) => ({
      ...sec,
      items: normalizedQuery
        ? sec.items.filter(
            (it) =>
              it.label.toLowerCase().includes(normalizedQuery) ||
              it.keywords.toLowerCase().includes(normalizedQuery)
          )
        : sec.items,
    }))
    .filter((sec) => sec.items.length > 0);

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

      {/* Quick Tool Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={isRtl ? 'ابحث داخل الأدوات (Word، Excel، طباعة، ضغط، بطاقة...)' : 'Search tools (Word, Excel, Print, Compress, ID...)'}
          className="w-full min-h-[46px] ps-10 pe-10 rounded-2xl bg-white border border-slate-200/90 shadow-xs text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label={isRtl ? 'مسح البحث' : 'Clear search'}
            className="absolute top-1/2 -translate-y-1/2 end-2.5 w-7 h-7 rounded-full hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200/80 rounded-3xl p-4 sm:p-6 space-y-7 shadow-xs">
        {visibleSections.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <p className="text-sm font-bold text-slate-800">
              {isRtl ? 'لا توجد أداة مطابقة للبحث' : 'No matching tool found'}
            </p>
            <button
              type="button"
              onClick={() => setQuery('')}
              className="min-h-[38px] px-4 rounded-xl bg-teal-50 text-teal-800 text-xs font-semibold cursor-pointer"
            >
              {isRtl ? 'عرض جميع الأدوات' : 'Show all tools'}
            </button>
          </div>
        ) : (
          visibleSections.map((section) => (
            <section key={section.title} className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h2 className="text-base sm:text-lg font-display font-extrabold text-slate-900">
                  {section.title}
                </h2>
                <span className="text-xs font-mono-num text-slate-400">{section.items.length}</span>
              </div>
              <div className="grid grid-cols-3 min-[360px]:grid-cols-4 sm:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-y-4 sm:gap-y-5 gap-x-1.5 sm:gap-x-4">
                {section.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.id === 'import-photos') {
                        photoInputRef.current?.click();
                      } else if (item.id === 'import-files') {
                        fileInputRef.current?.click();
                      } else {
                        onTriggerTool(item.id);
                      }
                    }}
                    className="flex flex-col items-center gap-1.5 sm:gap-2 group cursor-pointer min-h-[76px] sm:min-h-[82px] py-1 px-0.5 rounded-2xl hover:bg-slate-50/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 min-w-0"
                  >
                    <ToolIcon id={item.id} />
                    <span className="text-[10px] sm:text-xs font-semibold text-slate-800 text-center leading-tight line-clamp-2 w-full">
                      {item.label}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  );
};
