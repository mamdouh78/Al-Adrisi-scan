import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlignRight,
  Check,
  CloudUpload,
  Copy,
  FileSpreadsheet,
  FileText,
  Languages,
  Loader2,
  ScanText,
  Trash2,
} from 'lucide-react';
import { Language, ScannedPage } from '../types';
import { TranslationSchema } from '../i18n/translations';
import { buildCsvBlob, buildDocxBlob, triggerBlobDownload } from '../utils/exportUtils';
import { buildApiUrl } from '../config/apiBase';

interface OcrWordViewProps {
  lang: Language;
  t: TranslationSchema['ocr'];
  pages: ScannedPage[];
  activePage: ScannedPage | null;
  requestedOutputMode?: 'word' | 'excel';
  onSelectPage: (id: string) => void;
  onUpdatePageOcr: (id: string, text: string) => void;
  onSaveWordDocument: (filename: string, blob: Blob, sizeBytes: number) => Promise<void>;
  onSaveCsvDocument: (filename: string, blob: Blob, sizeBytes: number) => Promise<void>;
  onOpenSyncView: () => void;
}

export const OcrWordView: React.FC<OcrWordViewProps> = ({
  lang,
  t,
  pages,
  activePage,
  requestedOutputMode = 'word',
  onSelectPage,
  onUpdatePageOcr,
  onSaveWordDocument,
  onSaveCsvDocument,
  onOpenSyncView,
}) => {
  const isRtl = lang === 'ar';
  const [outputMode, setOutputMode] = useState<'word' | 'excel'>(requestedOutputMode);
  const [editorText, setEditorText] = useState<string>('');
  const [textDir, setTextDir] = useState<'rtl' | 'ltr'>(lang === 'ar' ? 'rtl' : 'ltr');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [targetLang, setTargetLang] = useState<'ar' | 'en' | 'fr' | 'de' | 'es' | 'tr'>(
    lang === 'ar' ? 'en' : 'ar'
  );
  const [translating, setTranslating] = useState(false);

  useEffect(() => {
    setOutputMode(requestedOutputMode);
  }, [requestedOutputMode]);

  useEffect(() => {
    if (activePage) {
      setEditorText(activePage.ocrText ?? '');
    }
  }, [activePage?.id]);

  const handleTextChange = (val: string) => {
    setEditorText(val);
    if (activePage) {
      onUpdatePageOcr(activePage.id, val);
    }
  };

  const runOcrOnImage = async (dataUrl: string): Promise<string> => {
    const res = await fetch(buildApiUrl('/api/ocr'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: dataUrl,
        mimeType: 'image/jpeg',
        languageHint: 'auto',
        outputFormat: outputMode === 'excel' ? 'csv' : 'text',
      }),
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (json.error === 'API_KEY_NOT_CONFIGURED') {
        throw new Error(t.errorNoKey);
      }
      throw new Error(json.message || t.errorGeneric);
    }
    return String(json.text ?? '');
  };

  const handleExtractCurrent = async () => {
    if (!activePage || loading) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const text = await runOcrOnImage(activePage.processedDataUrl);
      handleTextChange(text);
      if (/[\u0600-\u06FF]/.test(text)) {
        setTextDir('rtl');
      } else if (text.trim().length > 0) {
        setTextDir('ltr');
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : t.errorGeneric);
    } finally {
      setLoading(false);
    }
  };

  const handleExtractAll = async () => {
    if (pages.length === 0 || loading) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const combined: string[] = [];
      for (let i = 0; i < pages.length; i++) {
        const p = pages[i];
        const text = await runOcrOnImage(p.processedDataUrl);
        onUpdatePageOcr(p.id, text);
        combined.push(`--- ${p.title} ---\n${text}`);
      }
      const joined = combined.join('\n\n');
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
        sourceText = await runOcrOnImage(activePage.processedDataUrl);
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

  const handleExportWord = async () => {
    const content = editorText.trim();
    if (!content) return;
    if (outputMode === 'excel') {
      const filename = `al-idrisi-table-${new Date().toISOString().slice(0, 10)}.csv`;
      const { blob, sizeBytes } = buildCsvBlob(content);
      triggerBlobDownload(blob, filename);
      await onSaveCsvDocument(filename, blob, sizeBytes);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 3200);
      return;
    }

    const hasArabic = /[\u0600-\u06FF]/.test(content) || textDir === 'rtl';
    const filename = `al-idrisi-doc-${new Date().toISOString().slice(0, 10)}.docx`;
    const { blob, sizeBytes } = await buildDocxBlob(
      [
        {
          title: activePage?.title || (lang === 'ar' ? 'مستند مستخرج' : 'Extracted Document'),
          text: content,
        },
      ],
      hasArabic
    );

    triggerBlobDownload(blob, filename);
    await onSaveWordDocument(filename, blob, sizeBytes);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 3200);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left / Source Image & Extraction Triggers */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
        <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setOutputMode('word')}
            className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
              outputMode === 'word' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>{isRtl ? 'نص / Word' : 'Text & Word'}</span>
          </button>
          <button
            type="button"
            onClick={() => setOutputMode('excel')}
            className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
              outputMode === 'excel' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>{isRtl ? 'جدول Excel' : 'Table / Excel'}</span>
          </button>
        </div>

        <div>
          <h2 className="text-base font-bold text-slate-900">
            {outputMode === 'excel'
              ? isRtl
                ? 'استخراج الجداول إلى Excel (.csv)'
                : 'Extract Table to Excel (.csv)'
              : t.title}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{t.subtitle}</p>
        </div>

        {pages.length > 0 && (
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-600">
              {t.selectPageLabel}
            </label>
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
        )}

        {activePage && (
          <div className="bg-slate-100 rounded-xl p-2 flex items-center justify-center max-h-[280px] overflow-hidden border border-slate-200">
            <img
              src={activePage.processedDataUrl}
              alt={t.previewImage}
              className="max-h-[260px] w-auto object-contain rounded"
            />
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
          <button
            type="button"
            disabled={!activePage || loading}
            onClick={handleExtractCurrent}
            className="min-h-[48px] px-4 py-3 rounded-xl bg-teal-700 hover:bg-teal-600 disabled:opacity-40 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ScanText className="w-4 h-4" />
            )}
            <span>{loading ? t.extracting : t.extractCurrent}</span>
          </button>

          {pages.length > 1 && (
            <button
              type="button"
              disabled={loading}
              onClick={handleExtractAll}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-800 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <span>
                {t.extractAll} ({pages.length})
              </span>
            </button>
          )}
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs space-y-1">
            <div className="flex items-center gap-1.5 font-bold">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>{t.errorTitle}</span>
            </div>
            <p className="leading-relaxed text-amber-900">{errorMsg}</p>
            <p className="text-amber-800">{t.manualFallbackHint}</p>
          </div>
        )}
      </div>

      {/* Right / Quick Review & Edit Textarea + Export */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTextDir((d) => (d === 'rtl' ? 'ltr' : 'rtl'))}
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium flex items-center gap-1.5 transition-colors"
            >
              <AlignRight className="w-3.5 h-3.5" />
              <span>
                {t.rtlToggle}: {textDir.toUpperCase()}
              </span>
            </button>
            <span className="text-xs text-slate-500 font-mono-num">
              {t.charCount(editorText.length)}
            </span>
          </div>

          <button
            type="button"
            onClick={() => handleTextChange('')}
            disabled={!editorText}
            className="min-h-[40px] px-3 py-1.5 rounded-lg text-rose-700 hover:bg-rose-50 disabled:opacity-35 text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{t.clearText}</span>
          </button>
        </div>

        {/* AI Instant Document Translation Bar */}
        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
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
              className="min-h-[38px] px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800"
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
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              {translating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{translating ? (isRtl ? 'جاري الترجمة...' : 'Translating...') : isRtl ? 'ترجمة الآن' : 'Translate'}</span>
            </button>
          </div>
        </div>

        <textarea
          dir={textDir}
          value={editorText}
          onChange={(e) => handleTextChange(e.target.value)}
          placeholder={t.editorPlaceholder}
          rows={14}
          className="w-full p-4 rounded-xl border border-slate-300 bg-slate-50/40 text-sm sm:text-base text-slate-900 leading-relaxed focus:outline-none focus:border-teal-600 focus:bg-white resize-y"
        />

        {savedToast && (
          <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 text-xs flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-semibold">
              <Check className="w-4 h-4 text-teal-700" />
              <span>{t.savedWordToast}</span>
            </span>
            <button
              type="button"
              onClick={onOpenSyncView}
              className="text-teal-800 font-semibold hover:underline flex items-center gap-1"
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
            className="min-h-[48px] px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-900 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            {copied ? <Check className="w-4 h-4 text-teal-700" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? t.copied : t.copyText}</span>
          </button>

          <button
            type="button"
            disabled={!editorText.trim()}
            onClick={handleExportWord}
            className="min-h-[48px] px-4 py-3 rounded-xl bg-teal-700 hover:bg-teal-600 disabled:opacity-40 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            {outputMode === 'excel' ? (
              <FileSpreadsheet className="w-4 h-4" />
            ) : (
              <FileText className="w-4 h-4" />
            )}
            <span>
              {outputMode === 'excel'
                ? isRtl
                  ? 'تصدير وحفظ Excel (.csv)'
                  : 'Export & Save Excel (.csv)'
                : t.exportDocx}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
