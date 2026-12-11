import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlignRight,
  Check,
  CloudUpload,
  Columns3,
  Copy,
  Crop,
  FileSpreadsheet,
  FileText,
  ImagePlus,
  Languages,
  Loader2,
  Plus,
  ScanText,
  Share2,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { Language, ScannedPage } from '../types';
import { TranslationSchema } from '../i18n/translations';
import {
  buildCsvBlob,
  buildDocxBlob,
  shareBlobOrDownload,
  triggerBlobDownload,
} from '../utils/exportUtils';
import {
  buildMultiSheetXlsxBlob,
  buildXlsxBlob,
  parseTabularText,
  rowsToCsvText,
} from '../utils/xlsxExport';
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
    const maxPx = 2400;
    const scale = Math.min(
      maxPx / Math.max(1, img.naturalWidth),
      maxPx / Math.max(1, img.naturalHeight),
      1
    );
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
    return canvas.toDataURL('image/jpeg', 0.92);
  } catch {
    return dataUrl;
  }
}

function sanitizeExportBaseName(raw: string, fallback: string): string {
  const cleaned = raw
    .trim()
    .replace(/\.(docx|xlsx|csv)$/i, '')
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, '-');
  return cleaned || fallback;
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
  const [ocrLanguageHint, setOcrLanguageHint] = useState<'auto' | 'ar' | 'en'>('auto');
  const [editorText, setEditorText] = useState<string>('');
  const [customFilename, setCustomFilename] = useState<string>('');
  const [excelViewMode, setExcelViewMode] = useState<'table' | 'raw'>('table');
  const [textDir, setTextDir] = useState<'rtl' | 'ltr'>(lang === 'ar' ? 'rtl' : 'ltr');
  const [loading, setLoading] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [targetLang, setTargetLang] = useState<'ar' | 'en' | 'fr' | 'de' | 'es' | 'tr'>(
    lang === 'ar' ? 'en' : 'ar'
  );
  const [translating, setTranslating] = useState(false);

  const modeCacheRef = useRef<Record<string, string>>({});
  const sheetTitleCacheRef = useRef<Record<string, string>>({});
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
    setCustomFilename((prev) =>
      prev.trim() ? prev : activePage.title || ''
    );
  }, [activePage?.id, activePage?.title, outputMode]);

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
    async (
      dataUrl: string,
      mode: 'word' | 'excel',
      pageId?: string
    ): Promise<{ text: string; rows?: string[][]; sheetTitle?: string }> => {
      const prepared = await prepareOcrJpeg(dataUrl);
      const res = await fetch(buildApiUrl('/api/ocr'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: prepared,
          mimeType: 'image/jpeg',
          languageHint: ocrLanguageHint,
          outputFormat: mode === 'excel' ? 'csv' : 'text',
        }),
      });

      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
        text?: string;
        rows?: string[][];
        sheetTitle?: string;
      };
      if (!res.ok) {
        if (json.error === 'API_KEY_NOT_CONFIGURED') {
          throw new Error(t.errorNoKey);
        }
        throw new Error(json.message || t.errorGeneric);
      }

      if (mode === 'excel' && Array.isArray(json.rows) && json.rows.length > 0) {
        const csv = rowsToCsvText(json.rows);
        if (pageId && json.sheetTitle) {
          sheetTitleCacheRef.current[pageId] = json.sheetTitle;
        }
        return { text: csv, rows: json.rows, sheetTitle: json.sheetTitle };
      }

      return {
        text: String(json.text ?? '').trim(),
        sheetTitle: json.sheetTitle,
      };
    },
    [ocrLanguageHint, t.errorGeneric, t.errorNoKey]
  );

  const handleExtractCurrent = useCallback(
    async (overrideMode?: 'word' | 'excel'): Promise<string> => {
      const mode = overrideMode ?? outputMode;
      if (!activePage) return '';
      setLoading(true);
      setErrorMsg(null);
      try {
        const result = await runOcrOnImage(activePage.processedDataUrl, mode, activePage.id);
        setEditorText(result.text);
        modeCacheRef.current[`${activePage.id}:${mode}`] = result.text;
        if (mode === 'word') {
          onUpdatePageOcr(activePage.id, result.text);
        }
        if (/[\u0600-\u06FF]/.test(result.text)) {
          setTextDir('rtl');
        } else if (result.text.trim().length > 0) {
          setTextDir('ltr');
        }
        return result.text;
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
    setBatchProgress({ current: 0, total: pages.length });
    setErrorMsg(null);
    try {
      const combined: string[] = [];
      for (let i = 0; i < pages.length; i++) {
        const p = pages[i];
        setBatchProgress({ current: i + 1, total: pages.length });
        const { text } = await runOcrOnImage(p.processedDataUrl, outputMode, p.id);
        modeCacheRef.current[`${p.id}:${outputMode}`] = text;
        if (outputMode === 'word') {
          onUpdatePageOcr(p.id, text);
          combined.push(`# ${p.title}\n${text}`);
        } else if (text) {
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
      setBatchProgress(null);
    }
  };

  const handleTranslate = async () => {
    if (translating || loading) return;
    setTranslating(true);
    setErrorMsg(null);
    try {
      let sourceText = editorText.trim();
      if (!sourceText && activePage) {
        const res = await runOcrOnImage(activePage.processedDataUrl, outputMode, activePage.id);
        sourceText = res.text;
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

  const parsedTableRows = useMemo(() => {
    if (outputMode !== 'excel' || !editorText.trim()) return [];
    const parsed = parseTabularText(editorText);
    const maxCols = Math.max(1, ...parsed.map((r) => r.length));
    return parsed.map((row) => Array.from({ length: maxCols }, (_, i) => row[i] ?? ''));
  }, [editorText, outputMode]);

  const updateTableCell = (rIdx: number, cIdx: number, value: string) => {
    const next = parsedTableRows.map((row, ri) =>
      ri === rIdx ? row.map((cell, ci) => (ci === cIdx ? value : cell)) : [...row]
    );
    handleTextChange(rowsToCsvText(next));
  };

  const handleAddRow = () => {
    const cols = Math.max(1, parsedTableRows[0]?.length || 2);
    const next =
      parsedTableRows.length === 0
        ? [
            [isRtl ? 'البيان' : 'Item', isRtl ? 'القيمة' : 'Value'],
            ['', ''],
          ]
        : [...parsedTableRows, Array.from({ length: cols }, () => '')];
    handleTextChange(rowsToCsvText(next));
    setExcelViewMode('table');
  };

  const handleAddColumn = () => {
    if (parsedTableRows.length === 0) {
      handleAddRow();
      return;
    }
    const colLabel = isRtl ? `عمود ${parsedTableRows[0].length + 1}` : `Col ${parsedTableRows[0].length + 1}`;
    const next = parsedTableRows.map((row, ri) => [...row, ri === 0 ? colLabel : '']);
    handleTextChange(rowsToCsvText(next));
  };

  const handleDeleteRow = (rIdx: number) => {
    const next = parsedTableRows.filter((_, i) => i !== rIdx);
    handleTextChange(rowsToCsvText(next));
  };

  const showToast = (msg: string) => {
    setSavedToast(msg);
    setTimeout(() => setSavedToast(null), 3500);
  };

  const handleExportPrimary = async (exportAllPages = false, useShare = false) => {
    if (exporting || loading) return;
    setExporting(true);
    setErrorMsg(null);

    const dateTag = new Date().toISOString().slice(0, 10);
    const defaultBase =
      outputMode === 'excel' ? `al-idrisi-excel-${dateTag}` : `al-idrisi-word-${dateTag}`;
    const baseName = sanitizeExportBaseName(customFilename, defaultBase);

    try {
      let content = editorText.trim();

      if (outputMode === 'excel') {
        if (exportAllPages && pages.length > 1) {
          const sheets: { name: string; rows: string[][]; isRtl?: boolean }[] = [];
          for (let i = 0; i < pages.length; i++) {
            const p = pages[i];
            setBatchProgress({ current: i + 1, total: pages.length });
            let csv = (modeCacheRef.current[`${p.id}:excel`] ?? '').trim();
            if (!csv) {
              try {
                const res = await runOcrOnImage(p.processedDataUrl, 'excel', p.id);
                csv = res.text;
                modeCacheRef.current[`${p.id}:excel`] = csv;
              } catch {
                csv = '';
              }
            }
            const sheetRows = csv ? parseTabularText(csv) : [[isRtl ? 'صفحة بدون جدول' : 'No table detected']];
            sheets.push({
              name: sheetTitleCacheRef.current[p.id] || p.title || `Sheet ${i + 1}`,
              rows: sheetRows,
              isRtl: /[\u0600-\u06FF]/.test(csv) || textDir === 'rtl',
            });
          }
          setBatchProgress(null);
          const filename = `${baseName}.xlsx`;
          const { blob, sizeBytes } = buildMultiSheetXlsxBlob(sheets, {
            isRtl: textDir === 'rtl',
          });
          if (useShare) {
            await shareBlobOrDownload(blob, filename, baseName);
          } else {
            triggerBlobDownload(blob, filename);
          }
          await onSaveCsvDocument(filename, blob, sizeBytes);
          showToast(
            isRtl
              ? `تم تصدير ${pages.length} صفحات داخل ملف Excel متعدد الأوراق (.xlsx)`
              : `Exported ${pages.length} pages into multi-sheet Excel (.xlsx)`
          );
          return;
        }

        if (!content && activePage) {
          content = (await handleExtractCurrent('excel')).trim();
        }
        if (!content) {
          setErrorMsg(
            isRtl
              ? 'تعذر قراءة جدول تلقائياً. يمكنك الضغط على "+ إضافة صف" لبناء الجدول يدوياً ثم التصدير.'
              : 'Could not detect table automatically. Click "+ Add Row" to enter table cells and export.'
          );
          return;
        }
        const rows = parseTabularText(content);
        const filename = `${baseName}.xlsx`;
        const sheetName =
          (activePage && sheetTitleCacheRef.current[activePage.id]) ||
          activePage?.title ||
          (isRtl ? 'بيانات الإدريسي' : 'Al-Idrisi Data');
        const { blob, sizeBytes } = buildXlsxBlob(rows, {
          sheetName,
          isRtl: /[\u0600-\u06FF]/.test(content) || textDir === 'rtl',
        });
        if (useShare) {
          await shareBlobOrDownload(blob, filename, baseName);
        } else {
          triggerBlobDownload(blob, filename);
        }
        await onSaveCsvDocument(filename, blob, sizeBytes);
        showToast(
          isRtl
            ? 'تم إنشاء وتحويل الملف إلى Excel (.xlsx) وحفظه في السجل'
            : 'Exported & saved native Excel (.xlsx) workbook'
        );
        return;
      }

      // Word (.docx)
      if (exportAllPages && pages.length > 1) {
        const sections: { title: string; text: string; imageDataUrl?: string }[] = [];
        for (let i = 0; i < pages.length; i++) {
          const p = pages[i];
          setBatchProgress({ current: i + 1, total: pages.length });
          let txt = (modeCacheRef.current[`${p.id}:word`] ?? p.ocrText ?? '').trim();
          if (!txt) {
            try {
              const res = await runOcrOnImage(p.processedDataUrl, 'word', p.id);
              txt = res.text;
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
        setBatchProgress(null);
        const combinedText = sections.map((s) => s.text).join('\n');
        const hasArabic = /[\u0600-\u06FF]/.test(combinedText) || textDir === 'rtl';
        const filename = `${baseName}.docx`;
        const { blob, sizeBytes } = await buildDocxBlob(sections, hasArabic);
        if (useShare) {
          await shareBlobOrDownload(blob, filename, baseName);
        } else {
          triggerBlobDownload(blob, filename);
        }
        await onSaveWordDocument(filename, blob, sizeBytes);
        showToast(t.savedWordToast);
        return;
      }

      if (!content && activePage) {
        content = (await handleExtractCurrent('word')).trim();
      }

      const hasArabic = /[\u0600-\u06FF]/.test(content) || textDir === 'rtl';
      const filename = `${baseName}.docx`;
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

      if (useShare) {
        await shareBlobOrDownload(blob, filename, baseName);
      } else {
        triggerBlobDownload(blob, filename);
      }
      await onSaveWordDocument(filename, blob, sizeBytes);
      showToast(t.savedWordToast);
    } finally {
      setExporting(false);
      setBatchProgress(null);
    }
  };

  const handleExportWordImageFallback = async () => {
    if (!activePage || exporting) return;
    setExporting(true);
    try {
      const dateTag = new Date().toISOString().slice(0, 10);
      const baseName = sanitizeExportBaseName(customFilename, `al-idrisi-scan-doc-${dateTag}`);
      const filename = `${baseName}.docx`;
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
      showToast(
        isRtl
          ? 'تم تصدير الصفحة داخل ملف Word (.docx) بالصورة والنص بنجاح'
          : 'Exported Word (.docx) with embedded scan image'
      );
    } finally {
      setExporting(false);
    }
  };

  const handleExportCsvFallback = async () => {
    const content = editorText.trim();
    if (!content) return;
    const dateTag = new Date().toISOString().slice(0, 10);
    const baseName = sanitizeExportBaseName(customFilename, `al-idrisi-table-${dateTag}`);
    const normalizedCsv = rowsToCsvText(parseTabularText(content));
    const filename = `${baseName}.csv`;
    const { blob, sizeBytes } = buildCsvBlob(normalizedCsv);
    triggerBlobDownload(blob, filename);
    await onSaveCsvDocument(filename, blob, sizeBytes);
    showToast(isRtl ? 'تم حفظ نسخة CSV المتوافقة مع الجداول' : 'Saved CSV spreadsheet copy');
  };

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
                ? 'استخراج دقيق للأعمدة والصفوف والأرقام والفواتير مع إمكانية تعديل كل خلية قبل التحويل لملف Excel (.xlsx).'
                : 'Extracts structured rows, headers & numbers into editable cells and native Excel (.xlsx) sheets.'
              : isRtl
                ? 'قراءة ذكية للنصوص العربية والإنجليزية مع حفظ العناوين والقوائم والجداول داخل مستند Word (.docx).'
                : 'High-precision bilingual OCR preserving headings, lists & embedded tables into Word (.docx).'}
          </p>
        </div>

        {/* Language Hint Selector */}
        <div className="space-y-1">
          <label className="block text-[11px] font-semibold text-slate-600">
            {isRtl ? 'لغة المستند لتحسين دقة القراءة:' : 'Document language focus:'}
          </label>
          <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl">
            {(
              [
                { id: 'auto', label: isRtl ? 'تلقائي' : 'Auto' },
                { id: 'ar', label: isRtl ? 'عربي + أرقام' : 'Arabic' },
                { id: 'en', label: isRtl ? 'إنجليزي' : 'English' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setOcrLanguageHint(opt.id)}
                className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                  ocrLanguageHint === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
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
                  ? 'أو اكتب النص أو الجدول يدوياً في المحرر الجانبي وصدّره مباشرة.'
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
                ? batchProgress
                  ? `${isRtl ? 'جاري قراءة صفحة' : 'Extracting'} ${batchProgress.current}/${batchProgress.total}...`
                  : t.extracting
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

      {/* Right / Review, Editable Table Preview & Export */}
      <div className="lg:col-span-7 bg-white border border-slate-200/80 rounded-3xl p-4 sm:p-5 space-y-3.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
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

            {outputMode === 'excel' && (
              <>
                {parsedTableRows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setExcelViewMode((m) => (m === 'table' ? 'raw' : 'table'))}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    <span>
                      {excelViewMode === 'table'
                        ? isRtl
                          ? 'نص خام CSV'
                          : 'Raw CSV'
                        : isRtl
                          ? 'جدول تفاعلي'
                          : 'Table Grid'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleAddRow}
                  className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'صف' : 'Row'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleAddColumn}
                  className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Columns3 className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'عمود' : 'Col'}</span>
                </button>
              </>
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
              {batchProgress
                ? `${isRtl ? 'جاري استخراج صفحة' : 'Extracting page'} ${batchProgress.current}/${batchProgress.total}...`
                : outputMode === 'excel'
                  ? isRtl
                    ? 'جاري تحليل الجدول وتجهيز خلايا Excel...'
                    : 'Extracting table cells for Excel...'
                  : t.extracting}
            </p>
          </div>
        ) : outputMode === 'excel' && excelViewMode === 'table' && parsedTableRows.length > 0 ? (
          <div className="border border-slate-200 rounded-2xl overflow-auto max-h-[360px] bg-white">
            <table dir={textDir} className="w-full text-xs sm:text-sm border-collapse">
              <tbody>
                {parsedTableRows.map((row, rIdx) => {
                  const isHeader = rIdx === 0 && parsedTableRows.length > 1;
                  return (
                    <tr
                      key={rIdx}
                      className={
                        isHeader
                          ? 'bg-emerald-50 font-bold text-slate-900 border-b border-emerald-200'
                          : 'border-b border-slate-100 hover:bg-slate-50/70'
                      }
                    >
                      <td className="w-8 px-1.5 py-1 text-center text-[10px] text-slate-400 border-e border-slate-100 select-none">
                        {rIdx + 1}
                      </td>
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className="p-0 border-e border-slate-100 last:border-e-0 min-w-[100px]"
                        >
                          <input
                            type="text"
                            dir={textDir}
                            value={cell}
                            onChange={(e) => updateTableCell(rIdx, cIdx, e.target.value)}
                            className={`w-full px-2.5 py-2 bg-transparent focus:bg-teal-50/60 focus:outline-none text-xs sm:text-sm ${
                              isHeader ? 'font-bold text-slate-900' : 'text-slate-800'
                            }`}
                          />
                        </td>
                      ))}
                      <td className="w-8 px-1 py-1 text-center">
                        <button
                          type="button"
                          onClick={() => handleDeleteRow(rIdx)}
                          title={isRtl ? 'حذف الصف' : 'Delete row'}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded-md cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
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
                  ? 'ستظهر صفوف الجدول المستخرجة هنا، أو اضغط "+ صف" أعلاه لإنشاء جدول تفاعلي وتحويله لملف Excel...'
                  : 'Extracted table rows appear here, or click "+ Row" above to build an interactive sheet...'
                : t.editorPlaceholder
            }
            rows={13}
            className="w-full p-4 rounded-2xl border border-slate-300 bg-slate-50/50 text-sm sm:text-base text-slate-900 leading-relaxed focus:outline-none focus:border-teal-600 focus:bg-white resize-y"
          />
        )}

        {/* Export filename input */}
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <label className="text-xs font-semibold text-slate-600 shrink-0">
            {isRtl ? 'اسم الملف:' : 'File name:'}
          </label>
          <div className="flex-1 min-w-[180px] flex items-center border border-slate-300 rounded-xl bg-slate-50/70 px-3 min-h-[40px] focus-within:border-teal-600 focus-within:bg-white">
            <input
              type="text"
              value={customFilename}
              onChange={(e) => setCustomFilename(e.target.value)}
              placeholder={
                outputMode === 'excel'
                  ? `al-idrisi-excel-${new Date().toISOString().slice(0, 10)}`
                  : `al-idrisi-word-${new Date().toISOString().slice(0, 10)}`
              }
              className="w-full bg-transparent text-xs sm:text-sm text-slate-900 focus:outline-none"
            />
            <span className="text-xs font-mono text-slate-400 shrink-0 ms-1.5">
              {outputMode === 'excel' ? '.xlsx' : '.docx'}
            </span>
          </div>
        </div>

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

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
          <button
            type="button"
            disabled={!editorText.trim()}
            onClick={handleCopy}
            className="min-h-[48px] px-3 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-900 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4 text-teal-700" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? t.copied : t.copyText}</span>
          </button>

          <button
            type="button"
            disabled={exportButtonDisabled}
            onClick={() => void handleExportPrimary(false, false)}
            className={`sm:col-span-2 min-h-[48px] px-4 py-3 rounded-xl disabled:opacity-40 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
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
                ? batchProgress
                  ? `${isRtl ? 'جاري تحويل' : 'Converting'} ${batchProgress.current}/${batchProgress.total}...`
                  : isRtl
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

        {/* Secondary Actions: Multi-Page Word / Multi-Sheet Excel / Share / Image-Embedded Word / CSV */}
        <div className="flex flex-wrap items-center gap-2">
          {pages.length > 1 && (
            <button
              type="button"
              disabled={exporting || loading}
              onClick={() => void handleExportPrimary(true, false)}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              {outputMode === 'excel' ? (
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <FileText className="w-3.5 h-3.5 text-teal-400" />
              )}
              <span>
                {outputMode === 'excel'
                  ? isRtl
                    ? `تحويل كل الصفحات (${pages.length}) إلى ملف Excel متعدد الأوراق`
                    : `Convert All ${pages.length} Pages to Multi-Sheet Excel`
                  : isRtl
                    ? `تحويل كل الصفحات (${pages.length}) إلى Word واحد`
                    : `Convert All ${pages.length} Pages to Word`}
              </span>
            </button>
          )}

          <button
            type="button"
            disabled={exportButtonDisabled}
            onClick={() => void handleExportPrimary(pages.length > 1, true)}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5 text-teal-700" />
            <span>{isRtl ? 'مشاركة الملف مباشرة' : 'Share File'}</span>
          </button>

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
