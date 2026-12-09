import React from 'react';
import { X } from 'lucide-react';
import { TranslationSchema } from '../i18n/translations';

interface GuideModalProps {
  t: TranslationSchema['guide'];
  onClose: () => void;
}

export const GuideModal: React.FC<GuideModalProps> = ({ t, onClose }) => {
  const steps = [
    { title: t.step1Title, desc: t.step1Desc },
    { title: t.step2Title, desc: t.step2Desc },
    { title: t.step3Title, desc: t.step3Desc },
    { title: t.step4Title, desc: t.step4Desc },
    { title: t.step5Title, desc: t.step5Desc },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto sm:hidden" />
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">{t.title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3">
          {steps.map((s) => (
            <div key={s.title} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
              <h3 className="text-sm font-bold text-teal-800 mb-1">{s.title}</h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{s.desc}</p>
            </div>
          ))}
          <div className="p-3.5 rounded-2xl bg-teal-50/70 border border-teal-200">
            <h3 className="text-xs sm:text-sm font-bold text-teal-900 mb-1.5">
              اختصارات لوحة المفاتيح للكمبيوتر / Desktop Shortcuts
            </h3>
            <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono-num text-slate-700">
              <span><strong>Ctrl + K</strong> : البحث في الملفات</span>
              <span><strong>Ctrl + S</strong> : تصدير PDF سريع</span>
              <span><strong>R</strong> : تدوير الصفحة 90°</span>
              <span><strong>1 – 4</strong> : تبديل الفلاتر</span>
              <span><strong>← / →</strong> : التنقل بين الصفحات</span>
              <span><strong>Esc</strong> : إغلاق النوافذ</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-sm font-semibold transition-colors"
        >
          {t.close}
        </button>
      </div>
    </div>
  );
};
