import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlignRight,
  Check,
  CloudUpload,
  Copy,
  Crop,
  FileSpreadsheet,
  FileText,
  ImagePlus,
  Languages,
  Loader2,
  ScanText,
  Table2,
  Trash2,
} from 'lucide-react';
import { Language, ScannedPage } from '../types';
import { TranslationSchema } from '../i18n/translations';
import { buildCsvBlob, buildDocxBlob, triggerBlobDownload } from '../utils/exportUtils';
import { buildXlsxBlob, parseTabularText, rowsToCsvText } from '../utils/xlsxExport';
import { loadImage } from '../utils/imageProcessing';
import { buildApiUrl } from '../config/apiBase';

interface OcrWordViewProps {
  lang: Language;
  t: TranslationSchema['ocr'];
  pages: ScannedPage[];
  activePage: ScannedPage | null;
  requestedOutputMode?: 'word' | 'excel';
  onSelectPage: (id: string) => void;
  onUpdatePageOcr: (id: string, text: string) => void;
  onImportPhotos?: (files: FileList) => Promise<void>;
  onOpenBatchReview?: () => void;
  onSaveWordDocument: (filename: string, blob: Blob, sizeBytes: number) => Promise<void>;
  onSaveCsvDocument: (filename: string, blob: Blob, sizeBytes: number) => Promise<void>;
  onOpenSyncView: () => void;
}

async function prepareOcrJpeg(dataUrl: string): Promise<string> {
  try {
    const img = await loadImage(dataUrl);
    const maxPx = 1600;
    const scale = Math.min(maxPx / Math.max(1, img.naturalWidth), maxPx / Math.max(1, img.naturalHeight), 1);
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return dataUrl;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.88);
  } catch {
    return dataUrl;
  }
}

export const OcrWordView: React.FC<OcrWordViewProps> = ({
  lang,
  t,
  pages,
  activePage,
  requestedOutputMode = 'word',
  onSelectPage,
  onUpdatePageOcr,
  onImportPhotos,
  onOpenBatchReview,
  onSaveWordDocument,
  onSaveCsvDocument,
  onOpenSyncView,
}) => {
  const isRtl = lang === 'ar';
  const [outputMode, setOutputMode] = useState<'word' | 'excel'>(requestedOutputMode);
  const [editorText, setEditorText] = useState<string>('');
  const [excelViewMode, setExcelViewMode] = useState<'table' | 'raw'>('table');
  const [textDir, setTextDir] = useState<'rtl' | 'ltr'>(lang === 'ar' ? 'rtl' : 'ltr');
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [targetLang, setTargetLang] = useState<'ar' | 'en' | 'fr' | 'de' | 'es' | 'tr'>(
    lang === 'ar' ? 'en' : 'ar'
  );
  const [translating, setTranslating] = useState(false);

  // Separate mode-scoped local cache so switching Word <-> Excel retains each format cleanly
  const modeCacheRef = useRef<Record<string, string>>({});
  const autoAttemptedRef = useRef<Set<string>>(new Set());
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setOutputMode(requestedOutputMode);
  }, [requestedOutputMode]);

  useEffect(() => {
    if (!activePage) {
      setEditorText('');
      return;
    }
    const cacheKey = `${activePage.id}:${outputMode}`;
    const cached = modeCacheRef.current[cacheKey];
    if (cached !== undefined) {
      setEditorText(cached);
    } else if (outputMode === 'word') {
      setEditorText(activePage.ocrText ?? '');
    } else {
      setEditorText('');
    }
  }, [activePage?.id, outputMode]);

  const handleTextChange = useCallback(
    (val: string) => {
      setEditorText(val);
      if (activePage) {
        modeCacheRef.current[`${activePage.id}:${outputMode}`] = val;
        if (outputMode === 'word') {
          onUpdatePageOcr(activePage.id, val);
        }
      }
    },
    [activePage, onUpdatePageOcr, outputMode]
  );

  const runOcrOnImage = useCallback(
    async (dataUrl: string, mode: 'word' | 'excel'): Promise<string> => {
      const prepared = await prepareOcrJpeg(dataUrl);
      const res = await fetch(buildApiUrl('/api/ocr'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: prepared,
          mimeType: 'image/jpeg',
          languageHint: 'auto',
          outputFormat: mode === 'excel' ? 'csv' : 'text',
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (json.error === 'API_KEY_NOT_CONFIGURED') {
          throw new Error(t.errorNoKey);
        }
        throw new Error(json.message || t.errorGeneric);
      }
      return String(json.text ?? '').trim();
    },
    [t.errorGeneric, t.errorNoKey]
  );

  const handleExtractCurrent = useCallback(
    async (overrideMode?: 'word' | 'excel'): Promise<string> => {
      const mode = overrideMode ?? outputMode;
      if (!activePage) return '';
      setLoading(true);
      setErrorMsg(null);
      try {
        const text = await runOcrOnImage(activePage.processedDataUrl, mode);
        setEditorText(text);
        modeCacheRef.current[`${activePage.id}:${mode}`] = text;
        if (mode === 'word') {
          onUpdatePageOcr(activePage.id, text);
        }
        if (/[\u0600-\u06FF]/.test(text)) {
          setTextDir('rtl');
        } else if (text.trim().length > 0) {
          setTextDir('ltr');
        }
        return text;
      } catch (err: unknown) {
        setErrorMsg(err instanceof Error ? err.message : t.errorGeneric);
        return '';
      } finally {
        setLoading(false);
      }
    },
    [activePage, onUpdatePageOcr, outputMode, runOcrOnImage, t.errorGeneric]
  );

  // Auto-run extraction when opening Word/Excel with an un-extracted page so it works on first tap
  useEffect(() => {
    if (!activePage || loading) return;
    const key = `${activePage.id}:${outputMode}`;
    const alreadyHasText =
      outputMode === 'word'
        ? Boolean((modeCacheRef.current[key] ?? activePage.ocrText ?? '').trim())
        : Boolean((modeCacheRef.current[key] ?? '').trim());

    if (!alreadyHasText && !autoAttemptedRef.current.has(key)) {
      autoAttemptedRef.current.add(key);
      void handleExtractCurrent(outputMode);
    }
  }, [activePage, handleExtractCurrent, loading, outputMode]);

  const handleExtractAll = async () => {
    if (pages.length === 0 || loading) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const combined: string[] = [];
      for (let i = 0; i < pages.length; i++) {
        const p = pages[i];
        const text = await runOcrOnImage(p.processedDataUrl, outputMode);
        modeCacheRef.current[`${p.id}:${outputMode}`] = text;
        if (outputMode === 'word') {
          onUpdatePageOcr(p.id, text);
          combined.push(`--- ${p.title} ---\n${text}`);
        } else {
          combined.push(text);
        }
      }
      const joined = combined.filter(Boolean).join(outputMode === 'excel' ? '\n' : '\n\n');
      setEditorText(joined);
      if (/[\u0600-\u06FF]/.test(joined)) {
        setTextDir('rtl');
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : t.errorGeneric);
    } finally {
      setLoading(false);
    }
  };

  const handleTranslate = async () => {
    if (translating || loading) return;
    setTranslating(true);
    setErrorMsg(null);
    try {
      let sourceText = editorText.trim();
      if (!sourceText && activePage) {
        sourceText = await runOcrOnImage(activePage.processedDataUrl, outputMode);
      }
      if (!sourceText) {
        setErrorMsg(isRtl ? 'لا يوجد نص للترجمة، استخرج النص أولاً.' : 'No text to translate yet.');
        return;
      }

      const res = await fetch(buildApiUrl('/api/translate'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: sourceText, targetLang }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (json.error === 'API_KEY_NOT_CONFIGURED') {
          throw new Error(t.errorNoKey);
        }
        throw new Error(json.message || t.errorGeneric);
      }
      const translated = String(json.translatedText ?? '').trim();
      if (translated) {
        handleTextChange(translated);
        setTextDir(targetLang === 'ar' ? 'rtl' : 'ltr');
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : t.errorGeneric);
    } finally {
      setTranslating(false);
    }
  };

  const handleCopy = async () => {
    if (!editorText.trim()) return;
    try {
      await navigator.clipboard.writeText(editorText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleExportPrimary = async (exportAllPages = false) => {
    if (exporting || loading) return;
    setExporting(true);
    setErrorMsg(null);

    try {
      let content = editorText.trim();

      if (outputMode === 'excel') {
        if (!content && activePage) {
          content = (await handleExtractCurrent('excel')).trim();
        }
        if (!content) {
          setErrorMsg(
            isRtl
              ? 'تعذر قراءة جدول تلقائياً. يمكنك كتابة صفوف البيانات مفصولة بفاصلة أو مسافتين ثم التصدير.'
              : 'Could not detect table automatically. You can type rows separated by commas or tabs and export.'
          );
          return;
        }
        const rows = parseTabularText(content);
        const filename = `al-idrisi-excel-${new Date().toISOString().slice(0, 10)}.xlsx`;
        const { blob, sizeBytes } = buildXlsxBlob(rows, {
          sheetName: activePage?.title || (isRtl ? 'بيانات الإدريسي' : 'Al-Idrisi Data'),
          isRtl: /[\u0600-\u06FF]/.test(content) || textDir === 'rtl',
        });
        triggerBlobDownload(blob, filename);
        await onSaveCsvDocument(filename, blob, sizeBytes);
        setSavedToast(
          isRtl
            ? 'تم إنشاء وتحويل الملف إلى Excel (.xlsx) وحفظه في السجل'
            : 'Exported & saved native Excel (.xlsx) workbook'
        );
        setTimeout(() => setSavedToast(null), 3500);
        return;
      }

      // Word (.docx)
      if (exportAllPages && pages.length > 1) {
        const sections: { title: string; text: string; imageDataUrl?: string }[] = [];
        for (const p of pages) {
          let txt = (modeCacheRef.current[`${p.id}:word`] ?? p.ocrText ?? '').trim();
          if (!txt) {
            try {
              txt = await runOcrOnImage(p.processedDataUrl, 'word');
              modeCacheRef.current[`${p.id}:word`] = txt;
              onUpdatePageOcr(p.id, txt);
            } catch {
              txt = '';
            }
          }
          sections.push({
            title: p.title,
            text: txt,
            imageDataUrl: txt ? undefined : p.processedDataUrl,
          });
        }
        const combinedText = sections.map((s) => s.text).join('\n');
        const hasArabic = /[\u0600-\u06FF]/.test(combinedText) || textDir === 'rtl';
        const filename = `al-idrisi-word-${new Date().toISOString().slice(0, 10)}.docx`;
        const { blob, sizeBytes } = await buildDocxBlob(sections, hasArabic);
        triggerBlobDownload(blob, filename);
        await onSaveWordDocument(filename, blob, sizeBytes);
        setSavedToast(t.savedWordToast);
        setTimeout(() => setSavedToast(null), 3500);
        return;
      }

      if (!content && activePage) {
        content = (await handleExtractCurrent('word')).trim();
      }

      // If OCR returned nothing or user is offline, embed the scanned page into .docx cleanly
      const hasArabic = /[\u0600-\u06FF]/.test(content) || textDir === 'rtl';
      const filename = `al-idrisi-word-${new Date().toISOString().slice(0, 10)}.docx`;
      const { blob, sizeBytes } = await buildDocxBlob(
        [
          {
            title: activePage?.title || (isRtl ? 'مستند الإدريسي سكان' : 'Al-Idrisi Document'),
            text: content,
            imageDataUrl: !content && activePage ? activePage.processedDataUrl : undefined,
          },
        ],
        hasArabic
      );

      triggerBlobDownload(blob, filename);
      await onSaveWordDocument(filename, blob, sizeBytes);
      setSavedToast(t.savedWordToast);
      setTimeout(() => setSavedToast(null), 3500);
    } finally {
      setExporting(false);
    }
  };

  const handleExportWordImageFallback = async () => {
    if (!activePage || exporting) return;
    setExporting(true);
    try {
      const filename = `al-idrisi-scan-doc-${new Date().toISOString().slice(0, 10)}.docx`;
      const { blob, sizeBytes } = await buildDocxBlob(
        [
          {
            title: activePage.title,
            text: editorText.trim(),
            imageDataUrl: activePage.processedDataUrl,
          },
        ],
        isRtl
      );
      triggerBlobDownload(blob, filename);
      await onSaveWordDocument(filename, blob, sizeBytes);
      setSavedToast(
        isRtl
          ? 'تم تصدير الصفحة داخل ملف Word (.docx) بالصورة والنص بنجاح'
          : 'Exported Word (.docx) with embedded scan image'
      );
      setTimeout(() => setSavedToast(null), 3500);
    } finally {
      setExporting(false);
    }
  };

  const handleExportCsvFallback = async () => {
    const content = editorText.trim();
    if (!content) return;
    const normalizedCsv = rowsToCsvText(parseTabularText(content));
    const filename = `al-idrisi-table-${new Date().toISOString().slice(0, 10)}.csv`;
    const { blob, sizeBytes } = buildCsvBlob(normalizedCsv);
    triggerBlobDownload(blob, filename);
    await onSaveCsvDocument(filename, blob, sizeBytes);
    setSavedToast(isRtl ? 'تم حفظ نسخة CSV المتوافقة مع الجداول' : 'Saved CSV spreadsheet copy');
    setTimeout(() => setSavedToast(null), 3200);
  };

  const parsedTableRows = useMemo(() => {
    if (outputMode !== 'excel' || !editorText.trim()) return [];
    return parseTabularText(editorText);
  }, [editorText, outputMode]);

  const exportButtonDisabled = exporting || loading || (!activePage && !editorText.trim());

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/*,application/pdf,.pdf"
        multiple
        className="hidden"
        onChange={async (e) => {
          if (e.target.files?.length && onImportPhotos) {
            await onImportPhotos(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Left / Source Image & Extraction Triggers */}
      <div className="lg:col-span-5 bg-white border border-slate-200/80 rounded-3xl p-4 sm:p-5 space-y-4 shadow-xs">
        <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-2xl">
          <button
            type="button"
            onClick={() => setOutputMode('word')}
            className={`min-h-[42px] px-3 py-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              outputMode === 'word'
                ? 'bg-teal-700 text-white shadow-sm'
                : 'text-slate-700 hover:text-slate-950'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>{isRtl ? 'تحويل إلى Word' : 'Convert to Word'}</span>
          </button>
          <button
            type="button"
            onClick={() => setOutputMode('excel')}
            className={`min-h-[42px] px-3 py-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              outputMode === 'excel'
                ? 'bg-emerald-700 text-white shadow-sm'
                : 'text-slate-700 hover:text-slate-950'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>{isRtl ? 'تحويل إلى Excel' : 'Convert to Excel'}</span>
          </button>
        </div>

        <div>
          <h2 className="text-base sm:text-lg font-display font-extrabold text-slate-900">
            {outputMode === 'excel'
              ? isRtl
                ? 'تحويل الجداول والفواتير إلى Excel (.xlsx)'
                : 'Convert Tables to Excel (.xlsx)'
              : t.title}
          </h2>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            {outputMode === 'excel'
              ? isRtl
                ? 'يستخرج الجداول والفواتير والأرقام بدقة عالية إلى ملف Excel حقيقي (.xlsx) مع دعم اللغة العربية واتجاه الجداول.'
                : 'Automatically extracts tables, invoices & rows into a native Excel (.xlsx) workbook with full Arabic & tabular support.'
              : isRtl
                ? 'استخراج النصوص العربية والإنجليزية بدقة فائقة من الصور والمستندات وتنسيقها لملفات Word (.docx).'
                : 'High-precision OCR extraction for Arabic and English documents formatted for Word (.docx).'}
          </p>
          <div className="mt-2.5 px-3 py-2 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 text-[11px] font-medium flex items-center gap-1.5">
            <ScanText className="w-4 h-4 text-teal-700 shrink-0" />
            <span>
              {isRtl
                ? 'محرك ذكاء اصطناعي متطور لقراءة النصوص وضبط الاتجاه والتنسيق تلقائياً'
                : 'Advanced AI OCR engine automatically aligns text direction, tables & formatting.'}
            </span>
          </div>
        </div>

        {pages.length > 0 ? (
          <>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-slate-700">
                  {t.selectPageLabel}
                </label>
                {onOpenBatchReview && (
                  <button
                    type="button"
                    onClick={onOpenBatchReview}
                    className="text-[11px] font-semibold text-teal-700 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Crop className="w-3 h-3" />
                    <span>{isRtl ? 'مراجعة الحدود والفلتر' : 'Adjust Crop'}</span>
                  </button>
                )}
              </div>
              <select
                value={activePage?.id ?? ''}
                onChange={(e) => onSelectPage(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-xs sm:text-sm bg-white text-slate-900"
              >
                {pages.map((p, idx) => (
                  <option key={p.id} value={p.id}>
                    {idx + 1}. {p.title}
                  </option>
                ))}
              </select>
            </div>

            {activePage && (
              <div className="bg-slate-100 rounded-2xl p-2 flex items-center justify-center max-h-[260px] overflow-hidden border border-slate-200">
                <img
                  src={activePage.processedDataUrl}
                  alt={t.previewImage}
                  className="max-h-[240px] w-auto object-contain rounded-lg"
                />
              </div>
            )}
          </>
        ) : (
          <div className="p-6 rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 text-center space-y-3">
            <ImagePlus className="w-8 h-8 text-teal-700 mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-900">
                {isRtl ? 'اختر صورة أو ملف PDF للتحويل' : 'Pick an image or PDF to convert'}
              </p>
              <p className="text-xs text-slate-500">
                {isRtl
                  ? 'أو اكتب النص يدوياً في المحرر الجانبي وصدّره مباشرة.'
                  : 'Or type/paste content directly in the editor and export.'}
              </p>
            </div>
            {onImportPhotos && (
              <button
                type="button"
                onClick={() => uploadInputRef.current?.click()}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <ImagePlus className="w-4 h-4" />
                <span>{isRtl ? 'استيراد صورة الآن' : 'Import Image Now'}</span>
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
          <button
            type="button"
            disabled={!activePage || loading}
            onClick={() => void handleExtractCurrent()}
            className="min-h-[46px] px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-600 disabled:opacity-40 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ScanText className="w-4 h-4" />
            )}
            <span>
              {loading
                ? t.extracting
                : outputMode === 'excel'
                  ? isRtl
                    ? 'إعادة استخراج الجدول تلقائياً'
                    : 'Re-Extract Table'
                  : isRtl
                    ? 'استخراج / إعادة قراءة النص'
                    : t.extractCurrent}
            </span>
          </button>

          {pages.length > 1 && (
            <button
              type="button"
              disabled={loading}
              onClick={handleExtractAll}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-800 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>
                {t.extractAll} ({pages.length})
              </span>
            </button>
          )}

          {onImportPhotos && pages.length > 0 && (
            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5 text-teal-700" />
              <span>{isRtl ? 'رفع صورة جديدة للتحويل' : 'Import Another Image'}</span>
            </button>
          )}
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 text-xs space-y-2">
            <div className="flex items-center gap-1.5 font-bold">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>{t.errorTitle}</span>
            </div>
            <p className="leading-relaxed text-amber-900">{errorMsg}</p>
            {activePage && outputMode === 'word' && (
              <button
                type="button"
                onClick={handleExportWordImageFallback}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer"
              >
                {isRtl
                  ? 'تصدير الصورة داخل ملف Word (.docx) دون إنترنت'
                  : 'Embed Scan into Word (.docx) Offline'}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Right / Review, Table Preview & Export */}
      <div className="lg:col-span-7 bg-white border border-slate-200/80 rounded-3xl p-4 sm:p-5 space-y-3.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTextDir((d) => (d === 'rtl' ? 'ltr' : 'rtl'))}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <AlignRight className="w-3.5 h-3.5" />
              <span>
                {t.rtlToggle}: {textDir.toUpperCase()}
              </span>
            </button>

            {outputMode === 'excel' && parsedTableRows.length > 0 && (
              <button
                type="button"
                onClick={() => setExcelViewMode((m) => (m === 'table' ? 'raw' : 'table'))}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Table2 className="w-3.5 h-3.5" />
                <span>
                  {excelViewMode === 'table'
                    ? isRtl
                      ? 'تعديل النص الخام CSV'
                      : 'Edit Raw CSV'
                    : isRtl
                      ? 'معاينة الجدول'
                      : 'Table Preview'}
                </span>
              </button>
            )}

            <span className="text-xs text-slate-500 font-mono-num">
              {outputMode === 'excel' && parsedTableRows.length > 0
                ? `${parsedTableRows.length} ${isRtl ? 'صف' : 'rows'}`
                : t.charCount(editorText.length)}
            </span>
          </div>

          <button
            type="button"
            onClick={() => handleTextChange('')}
            disabled={!editorText}
            className="min-h-[38px] px-3 py-1.5 rounded-xl text-rose-700 hover:bg-rose-50 disabled:opacity-35 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{t.clearText}</span>
          </button>
        </div>

        {/* AI Instant Document Translation Bar */}
        <div className="p-2.5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <Languages className="w-4 h-4 text-teal-700 shrink-0" />
            <span>{isRtl ? 'ترجمة ذكية للنص:' : 'AI Translate:'}</span>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={targetLang}
              onChange={(e) =>
                setTargetLang(e.target.value as 'ar' | 'en' | 'fr' | 'de' | 'es' | 'tr')
              }
              className="min-h-[38px] px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800"
            >
              <option value="ar">{isRtl ? 'العربية' : 'Arabic'}</option>
              <option value="en">{isRtl ? 'الإنجليزية' : 'English'}</option>
              <option value="fr">{isRtl ? 'الفرنسية' : 'French'}</option>
              <option value="de">{isRtl ? 'الألمانية' : 'German'}</option>
              <option value="es">{isRtl ? 'الإسبانية' : 'Spanish'}</option>
              <option value="tr">{isRtl ? 'التركية' : 'Turkish'}</option>
            </select>
            <button
              type="button"
              disabled={translating || loading || (!editorText.trim() && !activePage)}
              onClick={handleTranslate}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              {translating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>
                {translating
                  ? isRtl
                    ? 'جاري الترجمة...'
                    : 'Translating...'
                  : isRtl
                    ? 'ترجمة الآن'
                    : 'Translate'}
              </span>
            </button>
          </div>
        </div>

        {loading && !editorText.trim() ? (
          <div className="min-h-[260px] rounded-2xl border border-slate-200 bg-slate-50 flex flex-col items-center justify-center gap-2.5 text-slate-600 p-6">
            <Loader2 className="w-7 h-7 animate-spin text-teal-700" />
            <p className="text-sm font-bold text-slate-800">
              {outputMode === 'excel'
                ? isRtl
                  ? 'جاري قراءة الجدول وتجهيز صفوف Excel...'
                  : 'Extracting table rows for Excel...'
                : t.extracting}
            </p>
          </div>
        ) : outputMode === 'excel' && excelViewMode === 'table' && parsedTableRows.length > 0 ? (
          <div className="border border-slate-200 rounded-2xl overflow-auto max-h-[340px] bg-white">
            <table dir={textDir} className="w-full text-xs sm:text-sm border-collapse">
              <tbody>
                {parsedTableRows.map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    className={
                      rIdx === 0 && parsedTableRows.length > 1
                        ? 'bg-teal-50 font-bold text-slate-900 border-b border-teal-200'
                        : 'border-b border-slate-100 hover:bg-slate-50/70'
                    }
                  >
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className="px-3 py-2 border-e border-slate-100 last:border-e-0 whitespace-nowrap"
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <textarea
            dir={textDir}
            value={editorText}
            onChange={(e) => handleTextChange(e.target.value)}
            placeholder={
              outputMode === 'excel'
                ? isRtl
                  ? 'ستظهر صفوف الجدول المستخرجة هنا بصيغة CSV، أو اكتب الأعمدة مفصولة بفاصلة أو مسافتين ثم اضغط تحويل إلى Excel...'
                  : 'Extracted table rows appear here, or type comma/tab-separated rows to export as Excel (.xlsx)...'
                : t.editorPlaceholder
            }
            rows={13}
            className="w-full p-4 rounded-2xl border border-slate-300 bg-slate-50/50 text-sm sm:text-base text-slate-900 leading-relaxed focus:outline-none focus:border-teal-600 focus:bg-white resize-y"
          />
        )}

        {savedToast && (
          <div className="p-3 rounded-2xl bg-teal-50 border border-teal-200 text-teal-900 text-xs flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-semibold">
              <Check className="w-4 h-4 text-teal-700" />
              <span>{savedToast}</span>
            </span>
            <button
              type="button"
              onClick={onOpenSyncView}
              className="text-teal-800 font-semibold hover:underline flex items-center gap-1 cursor-pointer"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              <span>{t.saveWordOffline}</span>
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            disabled={!editorText.trim()}
            onClick={handleCopy}
            className="min-h-[48px] px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-900 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4 text-teal-700" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? t.copied : t.copyText}</span>
          </button>

          <button
            type="button"
            disabled={exportButtonDisabled}
            onClick={() => void handleExportPrimary(false)}
            className={`min-h-[48px] px-4 py-3 rounded-xl disabled:opacity-40 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              outputMode === 'excel'
                ? 'bg-emerald-700 hover:bg-emerald-600'
                : 'bg-teal-700 hover:bg-teal-600'
            }`}
          >
            {exporting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : outputMode === 'excel' ? (
              <FileSpreadsheet className="w-4 h-4" />
            ) : (
              <FileText className="w-4 h-4" />
            )}
            <span>
              {exporting
                ? isRtl
                  ? 'جاري التحويل...'
                  : 'Converting...'
                : outputMode === 'excel'
                  ? isRtl
                    ? 'تحويل وحفظ Excel (.xlsx)'
                    : 'Convert & Save Excel (.xlsx)'
                  : isRtl
                    ? 'تحويل وحفظ Word (.docx)'
                    : t.exportDocx}
            </span>
          </button>
        </div>

        {/* Secondary Actions: Multi-Page Word / Image-Embedded Word / CSV */}
        <div className="flex flex-wrap items-center gap-2">
          {outputMode === 'word' && pages.length > 1 && (
            <button
              type="button"
              disabled={exporting || loading}
              onClick={() => void handleExportPrimary(true)}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-teal-400" />
              <span>
                {isRtl
                  ? `تحويل كل الصفحات (${pages.length}) إلى Word واحد`
                  : `Convert All ${pages.length} Pages to Word`}
              </span>
            </button>
          )}

          {outputMode === 'word' && activePage && (
            <button
              type="button"
              disabled={exporting}
              onClick={handleExportWordImageFallback}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-teal-700" />
              <span>{isRtl ? 'تضمين الصورة داخل Word' : 'Embed Scan Image in Word'}</span>
            </button>
          )}

          {outputMode === 'excel' && editorText.trim() && (
            <button
              type="button"
              onClick={handleExportCsvFallback}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              <span>{isRtl ? 'تنزيل نسخة CSV' : 'Download CSV Copy'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
