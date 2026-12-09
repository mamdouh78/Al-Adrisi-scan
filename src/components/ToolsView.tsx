import React, { useRef } from 'react';
import {
  BookOpen,
  CalendarClock,
  CreditCard,
  Eraser,
  EyeOff,
  FileDown,
  FileImage,
  FileSpreadsheet,
  FileText,
  FolderInput,
  ImagePlus,
  Languages,
  Layers,
  Lock,
  Minimize2,
  PenTool,
  Presentation,
  Printer,
  QrCode,
  RotateCcw,
  ScanText,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Stamp,
  UserSquare2,
} from 'lucide-react';
import { Language } from '../types';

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
  | 'print-doc';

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

  const sections: {
    title: string;
    items: {
      id: ToolActionId;
      label: string;
      icon: typeof FileText;
      bg: string;
      fg: string;
    }[];
  }[] = [
    {
      title: isRtl ? 'التحويل' : 'Convert',
      items: [
        {
          id: 'to-word',
          label: isRtl ? 'إلى Word' : 'To Word',
          icon: FileText,
          bg: 'bg-indigo-50',
          fg: 'text-indigo-600',
        },
        {
          id: 'to-excel',
          label: isRtl ? 'إلى Excel' : 'To Excel',
          icon: FileSpreadsheet,
          bg: 'bg-emerald-50',
          fg: 'text-emerald-600',
        },
        {
          id: 'to-ppt',
          label: isRtl ? 'تحويل إلى PPT' : 'To PowerPoint',
          icon: Presentation,
          bg: 'bg-orange-50',
          fg: 'text-orange-600',
        },
        {
          id: 'to-pdf',
          label: isRtl ? 'إلى PDF مضغوط' : 'To PDF',
          icon: FileDown,
          bg: 'bg-rose-50',
          fg: 'text-rose-600',
        },
        {
          id: 'long-image',
          label: isRtl ? 'PDF إلى صورة طويلة' : 'Long Vertical Image',
          icon: FileImage,
          bg: 'bg-sky-50',
          fg: 'text-sky-600',
        },
      ],
    },
    {
      title: isRtl ? 'استيراد' : 'Import',
      items: [
        {
          id: 'import-photos',
          label: isRtl ? 'استيراد صور' : 'Import Photos',
          icon: ImagePlus,
          bg: 'bg-teal-50',
          fg: 'text-teal-700',
        },
        {
          id: 'import-files',
          label: isRtl ? 'استيراد ملفات' : 'Import Files',
          icon: FolderInput,
          bg: 'bg-indigo-50',
          fg: 'text-indigo-600',
        },
      ],
    },
    {
      title: isRtl ? 'التحرير' : 'Edit',
      items: [
        {
          id: 'signature',
          label: isRtl ? 'التوقيع' : 'Signature',
          icon: PenTool,
          bg: 'bg-teal-50',
          fg: 'text-teal-700',
        },
        {
          id: 'watermark',
          label: isRtl ? 'إضافة علامة مائية' : 'Watermark',
          icon: Stamp,
          bg: 'bg-indigo-50',
          fg: 'text-indigo-600',
        },
        {
          id: 'merge-pdf',
          label: isRtl ? 'دمج الملفات PDF' : 'Merge PDFs',
          icon: Layers,
          bg: 'bg-sky-50',
          fg: 'text-sky-600',
        },
        {
          id: 'extract-pdf',
          label: isRtl ? 'استخراج صفحات PDF' : 'Extract PDF',
          icon: Scissors,
          bg: 'bg-indigo-50',
          fg: 'text-indigo-600',
        },
        {
          id: 'reorder-pages',
          label: isRtl ? 'إعادة ترتيب الصفحات' : 'Reorder Pages',
          icon: SlidersHorizontal,
          bg: 'bg-emerald-50',
          fg: 'text-emerald-600',
        },
        {
          id: 'compress-pdf',
          label: isRtl ? 'ضغط وتصغير PDF' : 'Compress PDF',
          icon: Minimize2,
          bg: 'bg-amber-50',
          fg: 'text-amber-600',
        },
        {
          id: 'print-doc',
          label: isRtl ? 'طباعة المستندات' : 'Print Pages',
          icon: Printer,
          bg: 'bg-slate-100',
          fg: 'text-slate-800',
        },
        {
          id: 'app-lock',
          label: isRtl ? 'قفل PIN' : 'PIN Lock',
          icon: Lock,
          bg: 'bg-emerald-50',
          fg: 'text-emerald-700',
        },
      ],
    },
    {
      title: isRtl ? 'أدوات الذكاء والتنظيف' : 'Smart Cleanup & AI',
      items: [
        {
          id: 'erase-marks',
          label: isRtl ? 'تمويه وإخفاء' : 'Privacy Redact',
          icon: EyeOff,
          bg: 'bg-indigo-50',
          fg: 'text-indigo-600',
        },
        {
          id: 'smart-erase',
          label: isRtl ? 'المحو الذكي' : 'Spot Eraser',
          icon: Eraser,
          bg: 'bg-sky-50',
          fg: 'text-sky-600',
        },
        {
          id: 'enhance-docs',
          label: isRtl ? 'تحسين المستندات' : 'Enhance HD',
          icon: Sparkles,
          bg: 'bg-teal-50',
          fg: 'text-teal-700',
        },
        {
          id: 'translate',
          label: isRtl ? 'ترجمة بالذكاء' : 'AI Translate',
          icon: Languages,
          bg: 'bg-sky-50',
          fg: 'text-sky-700',
        },
        {
          id: 'restore-original',
          label: isRtl ? 'استعادة الصورة' : 'Restore Original',
          icon: RotateCcw,
          bg: 'bg-rose-50',
          fg: 'text-rose-600',
        },
      ],
    },
    {
      title: isRtl ? 'المسح الضوئي' : 'Scanning Modes',
      items: [
        {
          id: 'id-card',
          label: isRtl ? 'بطاقة ID (1:1 A4)' : 'ID Card (1:1 A4)',
          icon: CreditCard,
          bg: 'bg-sky-50',
          fg: 'text-sky-600',
        },
        {
          id: 'id-photo',
          label: isRtl ? 'صانع الصور ID' : 'ID Photo 3×4',
          icon: UserSquare2,
          bg: 'bg-indigo-50',
          fg: 'text-indigo-600',
        },
        {
          id: 'extract-text',
          label: isRtl ? 'استخراج النص' : 'OCR Text',
          icon: ScanText,
          bg: 'bg-teal-50',
          fg: 'text-teal-700',
        },
        {
          id: 'scan-books',
          label: isRtl ? 'الكتب (تصوير متعدد)' : 'Books (Batch)',
          icon: BookOpen,
          bg: 'bg-emerald-50',
          fg: 'text-emerald-600',
        },
        {
          id: 'whiteboard',
          label: isRtl ? 'سبورة بيضاء' : 'Whiteboard',
          icon: Presentation,
          bg: 'bg-indigo-50',
          fg: 'text-indigo-600',
        },
        {
          id: 'timestamp-stamp',
          label: isRtl ? 'الطابع الزمني' : 'Timestamp Stamp',
          icon: CalendarClock,
          bg: 'bg-amber-50',
          fg: 'text-amber-600',
        },
      ],
    },
    {
      title: isRtl ? 'غير ذلك' : 'Other Tools',
      items: [
        {
          id: 'qr-scan',
          label: isRtl ? 'مسح الرمز (QR)' : 'QR & Barcode',
          icon: QrCode,
          bg: 'bg-indigo-50',
          fg: 'text-indigo-600',
        },
      ],
    },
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

      <div className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-6 space-y-7">
        {sections.map((section) => (
          <section key={section.title} className="space-y-3.5">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">{section.title}</h2>
            <div className="grid grid-cols-4 sm:grid-cols-5 lg:grid-cols-6 gap-y-5 gap-x-2 sm:gap-x-4">
              {section.items.map((item) => {
                const Icon = item.icon;
                return (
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
                    className="flex flex-col items-center gap-2 group cursor-pointer min-h-[76px]"
                  >
                    <div
                      className={`w-12 h-12 sm:w-14 sm:h-14 rounded-full ${item.bg} ${item.fg} flex items-center justify-center transition-transform group-hover:scale-105 group-active:scale-95`}
                    >
                      <Icon className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <span className="text-[11px] sm:text-xs font-semibold text-slate-800 text-center leading-tight">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
};
