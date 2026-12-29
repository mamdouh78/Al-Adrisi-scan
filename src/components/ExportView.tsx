import React, { useEffect, useState } from 'react';
import {
  Check,
  CloudUpload,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  FileDown,
  FileText,
  Hash,
  Loader2,
  Lock,
  MessageCircle,
  Minimize2,
  Presentation,
  Printer,
  Share2,
} from 'lucide-react';
import {
  CardA4Config,
  CompressionLevel,
  Language,
  SavedDocumentRecord,
  ScannedPage,
} from '../types';
import { TranslationSchema } from '../i18n/translations';
import {
  exportPagesToPptx,
  formatBytes,
  generatePdfBlob,
  PdfGenerationResult,
  resolveCardPairPages,
  shareBlobOrDownload,
  shareBlobToTarget,
  triggerBlobDownload,
} from '../utils/exportUtils';
import { ShareSheetPayload } from './ShareSheetModal';

interface ExportViewProps {
  lang: Language;
  t: TranslationSchema['exportPdf'];
  pages: ScannedPage[];
  cardConfig: CardA4Config;
  source: 'pages' | 'card-a4';
  savedDocs: SavedDocumentRecord[];
  onChangeSource: (src: 'pages' | 'card-a4') => void;
  onPrintSource: (src: 'pages' | 'card-a4') => void;
  onSaveExportedPdf: (
    filename: string,
    result: PdfGenerationResult,
    compression: CompressionLevel
  ) => Promise<SavedDocumentRecord>;
  onRecompressDoc: (docId: string, level: CompressionLevel) => Promise<SavedDocumentRecord | null>;
  onOpenSyncView: () => void;
  onOpenShareSheet?: (payload: ShareSheetPayload) => void;
}

export const ExportView: React.FC<ExportViewProps> = ({
  lang,
  t,
  pages,
  cardConfig,
  source,
  savedDocs,
  onChangeSource,
  onPrintSource,
  onSaveExportedPdf,
  onRecompressDoc,
  onOpenSyncView,
  onOpenShareSheet,
}) => {
  const [compression, setCompression] = useState<CompressionLevel>('medium');
  const [customFilename, setCustomFilename] = useState<string>('');
  const [pdfPassword, setPdfPassword] = useState<string>('');
  const [showPdfPassword, setShowPdfPassword] = useState(false);
  const [showPageNumbers, setShowPageNumbers] = useState(false);
  const [headerText, setHeaderText] = useState<string>('');
  const [previewResult, setPreviewResult] = useState<PdfGenerationResult | null>(null);
  const [lastSavedResult, setLastSavedResult] = useState<{
    record: SavedDocumentRecord;
    baselineBytes: number;
  } | null>(null);
  const [calculating, setCalculating] = useState(false);
  const [recompressTargetLevel, setRecompressTargetLevel] = useState<CompressionLevel>('high');
  const [recompressingId, setRecompressingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const isRtl = lang === 'ar';
  const pdfOptions = {
    password: pdfPassword.trim() || undefined,
    showPageNumbers,
    headerText: headerText.trim() || undefined,
  };

  const { hasCardImages } = resolveCardPairPages(pages, cardConfig);
  const canExport = source === 'pages' ? pages.length > 0 : hasCardImages || pages.length > 0;

  const defaultFilename =
    source === 'card-a4' ? 'iscan-card-a4.pdf' : 'iscan.pdf';

  useEffect(() => {
    let cancelled = false;
    if (!canExport) {
      setPreviewResult(null);
      return;
    }

    const compute = async () => {
      setCalculating(true);
      try {
        const res = await generatePdfBlob(pages, cardConfig, source, compression, {
          password: pdfPassword.trim() || undefined,
          showPageNumbers,
          headerText: headerText.trim() || undefined,
        });
        if (!cancelled) {
          setPreviewResult(res);
        }
      } finally {
        if (!cancelled) setCalculating(false);
      }
    };

    compute();
    return () => {
      cancelled = true;
    };
  }, [pages, cardConfig, source, compression, canExport, pdfPassword, showPageNumbers, headerText]);

  const showTempStatus = (msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(null), 3200);
  };

  const resolveFilename = () => {
    const raw = customFilename.trim() || defaultFilename;
    return raw.toLowerCase().endsWith('.pdf') ? raw : `${raw}.pdf`;
  };

  const handleDownloadAndSave = async () => {
    if (!canExport) return;
    const res =
      previewResult ?? (await generatePdfBlob(pages, cardConfig, source, compression, pdfOptions));
    const filename = resolveFilename();
    triggerBlobDownload(res.blob, filename);
    const saved = await onSaveExportedPdf(filename, res, compression);
    setLastSavedResult({ record: saved, baselineBytes: res.baselineBytes });
    showTempStatus(t.exportSuccess);
  };

  const handleSaveOnly = async () => {
    if (!canExport) return;
    const res =
      previewResult ?? (await generatePdfBlob(pages, cardConfig, source, compression, pdfOptions));
    const filename = resolveFilename();
    const saved = await onSaveExportedPdf(filename, res, compression);
    setLastSavedResult({ record: saved, baselineBytes: res.baselineBytes });
    showTempStatus(t.exportSuccess);
  };

  const handleShare = async () => {
    if (!canExport) return;
    const res =
      previewResult ?? (await generatePdfBlob(pages, cardConfig, source, compression, pdfOptions));
    const filename = resolveFilename();
    const saved = await onSaveExportedPdf(filename, res, compression);
    if (onOpenShareSheet) {
      onOpenShareSheet({
        blob: res.blob,
        filename,
        title: 'I-Scan',
        driveWebLink: saved.driveWebLink,
        sizeBytes: res.blob.size,
        format: 'pdf',
      });
      return;
    }
    const outcome = await shareBlobOrDownload(
      res.blob,
      filename,
      'I-Scan'
    );
    if (outcome === 'downloaded') {
      showTempStatus(t.shareUnsupported);
    }
  };

  const handleQuickWhatsApp = async () => {
    if (!canExport) return;
    const res =
      previewResult ?? (await generatePdfBlob(pages, cardConfig, source, compression, pdfOptions));
    const filename = resolveFilename();
    const saved = await onSaveExportedPdf(filename, res, compression);
    const outcome = await shareBlobToTarget(res.blob, filename, 'whatsapp', {
      title: 'I-Scan',
      caption: filename.replace(/\.pdf$/i, ''),
      driveWebLink: saved.driveWebLink,
    });
    if (outcome.status === 'downloaded') {
      showTempStatus(
        lang === 'ar'
          ? 'تم تنزيل الملف وفتح واتساب — أرفقه من التحميلات'
          : 'PDF saved & WhatsApp opened — attach it from Downloads'
      );
    }
  };

  const handleExportPptx = async () => {
    if (pages.length === 0) return;
    const base = customFilename.trim().replace(/\.pdf$/i, '') || 'iscan-slides';
    const filename = base.toLowerCase().endsWith('.pptx') ? base : `${base}.pptx`;
    await exportPagesToPptx(pages, filename);
    showTempStatus(
      lang === 'ar'
        ? 'تم تصدير الشرائح كملف PowerPoint (.pptx)'
        : 'Exported presentation (.pptx)'
    );
  };

  const handleRecompressSaved = async (docId: string) => {
    setRecompressingId(docId);
    try {
      const updated = await onRecompressDoc(docId, recompressTargetLevel);
      if (updated) {
        showTempStatus(t.recompressedSuccess);
      }
    } finally {
      setRecompressingId(null);
    }
  };

  const levels: { id: CompressionLevel; title: string; desc: string }[] = [
    { id: 'high', title: t.levelHighTitle, desc: t.levelHighDesc },
    { id: 'medium', title: t.levelMedTitle, desc: t.levelMedDesc },
    { id: 'print', title: t.levelPrintTitle, desc: t.levelPrintDesc },
  ];

  const savedPdfs = savedDocs.filter(
    (d) => d.format === 'pdf' && d.pageDataUrls && d.pageDataUrls.length > 0
  );

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-5">
        <h2 className="text-lg font-bold text-slate-900">{t.title}</h2>

        {/* Source & Filename */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-7 space-y-1.5">
            <span className="text-xs font-semibold text-slate-600">{t.sourceLabel}</span>
            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => onChangeSource('pages')}
                className={`min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  source === 'pages'
                    ? 'bg-teal-700 text-white shadow-sm'
                    : 'text-slate-700 hover:text-slate-950'
                }`}
              >
                <FileText className="w-4 h-4" />
                <span className="truncate">
                  {t.sourcePages} ({pages.length})
                </span>
              </button>
              <button
                type="button"
                onClick={() => onChangeSource('card-a4')}
                className={`min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  source === 'card-a4'
                    ? 'bg-teal-700 text-white shadow-sm'
                    : 'text-slate-700 hover:text-slate-950'
                }`}
              >
                <CreditCard className="w-4 h-4" />
                <span className="truncate">{t.sourceCardA4}</span>
              </button>
            </div>
          </div>

          <div className="sm:col-span-5 space-y-1.5">
            <label className="block text-xs font-semibold text-slate-600">{t.fileNameLabel}</label>
            <input
              type="text"
              dir="ltr"
              value={customFilename}
              onChange={(e) => setCustomFilename(e.target.value)}
              placeholder={defaultFilename}
              className="w-full min-h-[48px] px-3.5 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm font-mono-num text-slate-900 focus:outline-none focus:border-teal-600"
            />
          </div>
        </div>

        {/* Compression Options */}
        <div className="space-y-2.5">
          <span className="text-xs font-semibold text-slate-600">{t.compressionTitle}</span>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {levels.map((lvl) => {
              const active = compression === lvl.id;
              return (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => setCompression(lvl.id)}
                  className={`p-3.5 rounded-xl border text-start transition-colors flex flex-col gap-1 cursor-pointer ${
                    active
                      ? 'border-teal-700 bg-teal-50/80 ring-2 ring-teal-600/20'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <span className="text-sm font-bold text-slate-900">{lvl.title}</span>
                  <span className="text-xs text-slate-500 leading-relaxed">{lvl.desc}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Advanced PDF Options: Password, Page Numbers & Header */}
        <div className="p-3.5 sm:p-4 rounded-xl bg-slate-50/80 border border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-700">
              {isRtl ? 'خيارات احترافية للـ PDF (اختياري)' : 'Advanced PDF Options (Optional)'}
            </span>
            <button
              type="button"
              onClick={() => setShowPageNumbers((v) => !v)}
              className={`min-h-[34px] px-3 rounded-lg border text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                showPageNumbers
                  ? 'bg-teal-700 text-white border-teal-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Hash className="w-3.5 h-3.5" />
              <span>{isRtl ? 'ترقيم الصفحات (1/N)' : 'Page Numbers (1/N)'}</span>
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 flex items-center gap-1">
                <Lock className="w-3 h-3 text-teal-700" />
                <span>{isRtl ? 'كلمة مرور لحماية الملف' : 'Password Protection'}</span>
              </label>
              <div className="relative">
                <input
                  type={showPdfPassword ? 'text' : 'password'}
                  dir="ltr"
                  value={pdfPassword}
                  onChange={(e) => setPdfPassword(e.target.value)}
                  placeholder={isRtl ? 'اتركها فارغة بدون قفل' : 'Leave blank for no password'}
                  className="w-full min-h-[42px] px-3 pe-10 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-teal-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPdfPassword((v) => !v)}
                  aria-label={isRtl ? 'إظهار/إخفاء كلمة المرور' : 'Toggle password visibility'}
                  className="absolute inset-y-0 end-2 flex items-center text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showPdfPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 flex items-center gap-1">
                <FileText className="w-3 h-3 text-teal-700" />
                <span>{isRtl ? 'ترويسة أعلى كل صفحة' : 'Header Text on Every Page'}</span>
              </label>
              <input
                type="text"
                dir="auto"
                value={headerText}
                onChange={(e) => setHeaderText(e.target.value)}
                placeholder={isRtl ? 'مثال: شركة النور — مستند رسمي' : 'e.g. Official Document'}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-teal-600"
              />
            </div>
          </div>
          {pdfPassword.trim() && (
            <p className="text-[11px] font-semibold text-teal-800 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isRtl
                  ? 'سيتم تشفير ملف الـ PDF وحمايته بكلمة المرور عند التحميل أو المشاركة.'
                  : 'This PDF will be encrypted with your password when downloaded or shared.'}
              </span>
            </p>
          )}
        </div>

        {/* Estimated File Size & Baseline Before Export */}
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
          <div>
            <span className="block text-xs text-slate-500">{t.estimatedSize}</span>
            <span className="text-lg font-mono-num font-bold text-teal-700">
              {!canExport
                ? '—'
                : calculating
                  ? t.calculating
                  : previewResult
                    ? formatBytes(previewResult.sizeBytes)
                    : '—'}
            </span>
          </div>
          <div>
            <span className="block text-xs text-slate-500">{t.baselineSize}</span>
            <span className="text-sm font-mono-num font-semibold text-slate-700">
              {previewResult ? formatBytes(previewResult.baselineBytes) : '—'}
            </span>
          </div>
          <div>
            <span className="block text-xs text-slate-500">{t.savingsLabel}</span>
            <span className="text-sm font-mono-num font-bold text-teal-700">
              {previewResult ? `${previewResult.savingsPercent}%` : '—'}
            </span>
          </div>
        </div>

        {!canExport && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs sm:text-sm">
            {t.noPagesWarning}
          </div>
        )}

        {/* Actual Size + Savings Summary Banner After Export */}
        {lastSavedResult && (
          <div className="p-4 rounded-xl bg-teal-50 border border-teal-200 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-teal-900 text-sm font-bold">
                <Check className="w-4 h-4 text-teal-700 shrink-0" />
                <span>{statusMessage || t.exportSuccess}</span>
              </div>
              <button
                type="button"
                onClick={onOpenSyncView}
                className="text-xs font-semibold text-teal-800 hover:underline flex items-center gap-1"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                <span>
                  {lastSavedResult.record.syncStatus === 'synced'
                    ? t.autoSyncedNote
                    : t.queuedSyncNote}
                </span>
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-teal-900 font-mono-num">
              <span>
                {t.actualSizeLabel}: <strong>{formatBytes(lastSavedResult.record.sizeBytes)}</strong>
              </span>
              <span>·</span>
              <span>
                {t.baselineSize}: {formatBytes(lastSavedResult.baselineBytes)}
              </span>
              <span>·</span>
              <span>
                {t.savingsLabel}:{' '}
                <strong>{lastSavedResult.record.savingsPercent ?? 0}%</strong>
              </span>
            </div>
          </div>
        )}

        {statusMessage && !lastSavedResult && (
          <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 text-xs sm:text-sm flex items-center gap-2">
            <Check className="w-4 h-4 text-teal-700 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        {/* Primary Action Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">
          <button
            type="button"
            disabled={!canExport || calculating}
            onClick={handleDownloadAndSave}
            className="min-h-[48px] px-4 py-3 rounded-xl bg-teal-700 hover:bg-teal-600 disabled:opacity-40 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <FileDown className="w-4 h-4 shrink-0" />
            <span className="truncate">{t.downloadPdf}</span>
          </button>

          <button
            type="button"
            disabled={!canExport || calculating}
            onClick={handleSaveOnly}
            className="min-h-[48px] px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-900 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <CloudUpload className="w-4 h-4 text-teal-700 shrink-0" />
            <span className="truncate">{t.saveToArchive}</span>
          </button>

          <button
            type="button"
            disabled={!canExport || calculating}
            onClick={handleShare}
            className="min-h-[48px] px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-900 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <Share2 className="w-4 h-4 shrink-0" />
            <span className="truncate">{t.sharePdf}</span>
          </button>

          <button
            type="button"
            disabled={!canExport}
            onClick={() => onPrintSource(source)}
            className="min-h-[48px] px-4 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span className="truncate">{t.printNow}</span>
          </button>
        </div>

        <button
          type="button"
          disabled={!canExport || calculating}
          onClick={() => void handleQuickWhatsApp()}
          className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors shadow-sm cursor-pointer"
        >
          <MessageCircle className="w-4 h-4 shrink-0" />
          <span>
            {lang === 'ar'
              ? 'إرسال مباشر عبر واتساب بضغطة واحدة'
              : 'Send via WhatsApp in One Tap'}
          </span>
        </button>

        {pages.length > 0 && (
          <button
            type="button"
            onClick={handleExportPptx}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Presentation className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              {lang === 'ar'
                ? 'تصدير الصفحات كعرض PowerPoint (.pptx)'
                : 'Export Pages as PowerPoint (.pptx)'}
            </span>
          </button>
        )}
      </div>

      {/* Recompress Previously Saved PDFs Panel */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">{t.recompressSectionTitle}</h3>
            <p className="text-xs text-slate-500 mt-0.5">{t.recompressDesc}</p>
          </div>
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setRecompressTargetLevel('high')}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                recompressTargetLevel === 'high'
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              {t.levelHighTitle.split('(')[0].trim()}
            </button>
            <button
              type="button"
              onClick={() => setRecompressTargetLevel('medium')}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                recompressTargetLevel === 'medium'
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              {t.levelMedTitle.split('(')[0].trim()}
            </button>
          </div>
        </div>

        {savedPdfs.length === 0 ? (
          <p className="text-xs sm:text-sm text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/70">
            {t.noSavedPdfs}
          </p>
        ) : (
          <div className="space-y-2.5">
            {savedPdfs.map((doc) => (
              <div
                key={doc.id}
                className="p-3 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">{doc.name}</p>
                  <p className="text-xs text-slate-500 font-mono-num mt-0.5">
                    {formatBytes(doc.sizeBytes)}
                    {typeof doc.savingsPercent === 'number' && doc.savingsPercent > 0
                      ? ` · -${doc.savingsPercent}%`
                      : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={recompressingId === doc.id}
                    onClick={() => handleRecompressSaved(doc.id)}
                    className="min-h-[40px] px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-600 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    {recompressingId === doc.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Minimize2 className="w-3.5 h-3.5" />
                    )}
                    <span>{t.recompressBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerBlobDownload(doc.blob, doc.name)}
                    className="min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium flex items-center gap-1.5 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
