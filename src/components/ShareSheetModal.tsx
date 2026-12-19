import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  Mail,
  MessageCircle,
  Send,
  Share2,
  X,
} from 'lucide-react';
import { Language } from '../types';
import {
  formatBytes,
  shareBlobToTarget,
  ShareTargetApp,
} from '../utils/exportUtils';

export interface ShareSheetPayload {
  blob: Blob;
  filename: string;
  title?: string;
  driveWebLink?: string;
  sizeBytes?: number;
  format?: string;
}

interface ShareSheetModalProps {
  lang: Language;
  payload: ShareSheetPayload | null;
  onClose: () => void;
  onFeedback?: (message: string) => void;
}

export const ShareSheetModal: React.FC<ShareSheetModalProps> = ({
  lang,
  payload,
  onClose,
  onFeedback,
}) => {
  const isRtl = lang === 'ar';
  const [caption, setCaption] = useState('');
  const [busyTarget, setBusyTarget] = useState<ShareTargetApp | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (payload) {
      setCaption(payload.filename.replace(/\.[^.]+$/, ''));
      setBusyTarget(null);
      setCopied(false);
    }
  }, [payload]);

  if (!payload) return null;

  const displaySize = formatBytes(payload.sizeBytes ?? payload.blob.size ?? 0);
  const formatLabel = (
    payload.format ||
    payload.filename.split('.').pop() ||
    'PDF'
  ).toUpperCase();

  const handleSelectTarget = async (target: ShareTargetApp) => {
    if (busyTarget) return;
    setBusyTarget(target);
    try {
      const result = await shareBlobToTarget(payload.blob, payload.filename, target, {
        title: payload.title || payload.filename,
        caption: caption.trim() || payload.filename,
        driveWebLink: payload.driveWebLink,
      });

      if (target === 'copy_link') {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
        onFeedback?.(
          payload.driveWebLink
            ? isRtl
              ? 'تم نسخ رابط المستند'
              : 'Document link copied'
            : isRtl
              ? 'تم نسخ تفاصيل المستند'
              : 'Document details copied'
        );
        return;
      }

      if (target === 'download') {
        onFeedback?.(isRtl ? 'تم حفظ نسخة من المستند على جهازك' : 'Saved copy to device');
        onClose();
        return;
      }

      if (result.status === 'downloaded') {
        onFeedback?.(
          isRtl
            ? 'تم تنزيل الملف وفتح التطبيق — أرفقه مباشرة من التحميلات'
            : 'File saved & app opened — attach it from Downloads'
        );
      } else if (result.status === 'opened_app') {
        onFeedback?.(isRtl ? 'تم فتح التطبيق مع رابط المستند' : 'Opened app with document link');
      }
      onClose();
    } finally {
      setBusyTarget(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      dir={isRtl ? 'rtl' : 'ltr'}
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden flex justify-center pt-2.5">
          <div className="w-10 h-1.5 rounded-full bg-slate-200" />
        </div>

        <div className="px-5 pt-4 pb-3 flex items-start justify-between gap-3 border-b border-slate-100">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-teal-50 border border-teal-200 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5 text-teal-700" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 truncate">
                {isRtl ? 'مشاركة المستند بسرعة' : 'Quick Share Document'}
              </h3>
              <p className="text-[11px] text-slate-500 truncate mt-0.5" dir="auto">
                {payload.filename} • {formatLabel} • {displaySize}
              </p>
            </div>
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

        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-slate-600 block">
              {isRtl ? 'رسالة مرفقة (اختياري)' : 'Caption (optional)'}
            </label>
            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder={isRtl ? 'اكتب وصفاً مختصراً للمستند...' : 'Short note for the recipient...'}
              className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <button
            type="button"
            disabled={busyTarget !== null}
            onClick={() => void handleSelectTarget('whatsapp')}
            className="w-full min-h-[52px] px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] disabled:opacity-70 text-white font-bold text-sm flex items-center justify-center gap-2.5 shadow-sm transition cursor-pointer"
          >
            <MessageCircle className="w-5 h-5 shrink-0" />
            <span>
              {isRtl ? 'إرسال مباشر عبر واتساب' : 'Send via WhatsApp'}
            </span>
          </button>

          <div className="grid grid-cols-3 gap-2.5">
            <button
              type="button"
              disabled={busyTarget !== null}
              onClick={() => void handleSelectTarget('telegram')}
              className="min-h-[76px] p-2.5 rounded-2xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-900 flex flex-col items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-60"
            >
              <div className="w-9 h-9 rounded-xl bg-sky-500 text-white flex items-center justify-center">
                <Send className="w-4 h-4" />
              </div>
              <span className="text-[11px] font-bold">
                {isRtl ? 'تيليجرام' : 'Telegram'}
              </span>
            </button>

            <button
              type="button"
              disabled={busyTarget !== null}
              onClick={() => void handleSelectTarget('messenger')}
              className="min-h-[76px] p-2.5 rounded-2xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-950 flex flex-col items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-60"
            >
              <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
                <MessageCircle className="w-4 h-4" />
              </div>
              <span className="text-[11px] font-bold">
                {isRtl ? 'ماسنجر' : 'Messenger'}
              </span>
            </button>

            <button
              type="button"
              disabled={busyTarget !== null}
              onClick={() => void handleSelectTarget('email')}
              className="min-h-[76px] p-2.5 rounded-2xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-950 flex flex-col items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-60"
            >
              <div className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center">
                <Mail className="w-4 h-4" />
              </div>
              <span className="text-[11px] font-bold">
                {isRtl ? 'البريد' : 'Email'}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={busyTarget !== null}
              onClick={() => void handleSelectTarget('system')}
              className="min-h-[44px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
            >
              <Share2 className="w-4 h-4 text-slate-700 shrink-0" />
              <span>{isRtl ? 'تطبيقات أخرى' : 'More Apps'}</span>
            </button>

            <button
              type="button"
              disabled={busyTarget !== null}
              onClick={() => void handleSelectTarget('download')}
              className="min-h-[44px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
            >
              <Download className="w-4 h-4 text-teal-700 shrink-0" />
              <span>{isRtl ? 'حفظ على الجهاز' : 'Save Copy'}</span>
            </button>
          </div>

          {payload.driveWebLink && (
            <button
              type="button"
              onClick={() => void handleSelectTarget('copy_link')}
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer"
            >
              {copied ? (
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <Copy className="w-4 h-4 text-slate-500 shrink-0" />
              )}
              <span>
                {copied
                  ? isRtl
                    ? 'تم نسخ رابط Drive'
                    : 'Drive link copied'
                  : isRtl
                    ? 'نسخ رابط Google Drive'
                    : 'Copy Google Drive Link'}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
