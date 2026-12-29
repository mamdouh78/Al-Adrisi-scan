import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  FileDown,
  FilePlus2,
  Layers,
  Loader2,
  Scissors,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Language, SavedDocumentRecord, ScanBatchFolder } from '../types';
import { formatBytes, generatePdfBlob, resolveCardPairPages, triggerBlobDownload } from '../utils/exportUtils';
import {
  extractPdfPagesFromBlob,
  isPdfFile,
  mergePdfBlobs,
  RenderedPdfPage,
  renderPdfToImages,
} from '../utils/pdfImport';

interface PdfToolsModalProps {
  lang: Language;
  initialMode: 'merge' | 'extract';
  savedPdfs: SavedDocumentRecord[];
  scanBatches?: ScanBatchFolder[];
  onClose: () => void;
  onSaveMergedOrExtractedPdf: (
    filename: string,
    blob: Blob,
    sizeBytes: number,
    pageDataUrls?: string[]
  ) => Promise<void>;
  onSendRenderedImagesToBatch: (dataUrls: string[], baseTitle: string) => Promise<void>;
}

interface MergeItem {
  id: string;
  name: string;
  blob: Blob;
  sizeBytes: number;
}

export const PdfToolsModal: React.FC<PdfToolsModalProps> = ({
  lang,
  initialMode,
  savedPdfs,
  scanBatches = [],
  onClose,
  onSaveMergedOrExtractedPdf,
  onSendRenderedImagesToBatch,
}) => {
  const isRtl = lang === 'ar';
  const [mode, setMode] = useState<'merge' | 'extract'>(initialMode);
  const [mergeList, setMergeList] = useState<MergeItem[]>(() =>
    savedPdfs.slice(0, 2).map((d) => ({
      id: d.id,
      name: d.name,
      blob: d.blob,
      sizeBytes: d.sizeBytes,
    }))
  );
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Extract state
  const [extractSource, setExtractSource] = useState<{ name: string; blob: Blob } | null>(
    savedPdfs[0] ? { name: savedPdfs[0].name, blob: savedPdfs[0].blob } : null
  );
  const [renderedPages, setRenderedPages] = useState<RenderedPdfPage[]>([]);
  const [selectedPageNums, setSelectedPageNums] = useState<number[]>([]);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const mergeUploadRef = useRef<HTMLInputElement | null>(null);
  const extractUploadRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (mode !== 'extract' || !extractSource) {
      setRenderedPages([]);
      setSelectedPageNums([]);
      return;
    }

    setLoadingPreview(true);
    renderPdfToImages(extractSource.blob, { scale: 0.7, maxPages: 30 })
      .then((pages) => {
        if (cancelled) return;
        setRenderedPages(pages);
        setSelectedPageNums(pages.map((p) => p.pageNumber));
      })
      .finally(() => {
        if (!cancelled) setLoadingPreview(false);
      });

    return () => {
      cancelled = true;
    };
  }, [mode, extractSource]);

  const handleAddExternalForMerge = (files: FileList | null) => {
    if (!files) return;
    const added: MergeItem[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (!isPdfFile(f)) continue;
      added.push({
        id: `ext-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        name: f.name,
        blob: f,
        sizeBytes: f.size,
      });
    }
    if (added.length > 0) {
      setMergeList((prev) => [...prev, ...added]);
    }
  };

  const handleToggleScanBatchForMerge = async (batch: ScanBatchFolder) => {
    const itemId = `batch-${batch.id}`;
    if (mergeList.some((m) => m.id === itemId)) {
      setMergeList((prev) => prev.filter((m) => m.id !== itemId));
      return;
    }
    if (batch.pages.length === 0 || busy) return;
    setBusy(true);
    try {
      const { hasCardPair } = resolveCardPairPages(batch.pages, batch.cardConfig);
      const pdfRes = await generatePdfBlob(
        batch.pages,
        batch.cardConfig,
        hasCardPair ? 'card-a4' : 'pages',
        'medium'
      );
      setMergeList((prev) => [
        ...prev,
        {
          id: itemId,
          name: `${batch.name}.pdf`,
          blob: pdfRes.blob,
          sizeBytes: pdfRes.sizeBytes,
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const handleRunMerge = async () => {
    if (mergeList.length < 2 || busy) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await mergePdfBlobs(mergeList.map((m) => ({ name: m.name, blob: m.blob })));
      const filename = `al-idrisi-merged-${new Date().toISOString().slice(0, 10)}.pdf`;
      triggerBlobDownload(res.blob, filename);
      const thumbs = await renderPdfToImages(res.blob, { scale: 0.7, maxPages: 12 }).catch(
        () => []
      );
      await onSaveMergedOrExtractedPdf(
        filename,
        res.blob,
        res.sizeBytes,
        thumbs.map((t) => t.dataUrl)
      );
      setStatusMsg(
        isRtl
          ? `تم دمج ${mergeList.length} ملفات (${res.totalPages} صفحة) وحفظها`
          : `Merged ${mergeList.length} PDFs (${res.totalPages} pages)`
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRunExtractPdf = async () => {
    if (!extractSource || selectedPageNums.length === 0 || busy) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const sorted = [...selectedPageNums].sort((a, b) => a - b);
      const res = await extractPdfPagesFromBlob(extractSource.blob, sorted);
      const base = extractSource.name.replace(/\.pdf$/i, '');
      const filename = `${base}-extracted-${sorted.length}p.pdf`;
      triggerBlobDownload(res.blob, filename);
      const selectedThumbs = renderedPages
        .filter((p) => sorted.includes(p.pageNumber))
        .map((p) => p.dataUrl);
      await onSaveMergedOrExtractedPdf(filename, res.blob, res.sizeBytes, selectedThumbs);
      setStatusMsg(
        isRtl
          ? `تم استخراج ${sorted.length} صفحات في ملف PDF جديد`
          : `Extracted ${sorted.length} pages to new PDF`
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSendExtractToEditor = async () => {
    if (!extractSource || selectedPageNums.length === 0 || busy) return;
    setBusy(true);
    try {
      const hiRes = await renderPdfToImages(extractSource.blob, { scale: 1.75, maxPages: 30 });
      const chosen = hiRes
        .filter((p) => selectedPageNums.includes(p.pageNumber))
        .map((p) => p.dataUrl);
      if (chosen.length > 0) {
        onClose();
        await onSendRenderedImagesToBatch(
          chosen,
          extractSource.name.replace(/\.pdf$/i, '')
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-3xl p-4 sm:p-6 space-y-4 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setMode('merge');
                setStatusMsg(null);
              }}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                mode === 'merge'
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              <Layers className="w-4 h-4" />
              <span>{isRtl ? 'دمج ملفات PDF' : 'Merge PDFs'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('extract');
                setStatusMsg(null);
              }}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                mode === 'extract'
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              <Scissors className="w-4 h-4" />
              <span>{isRtl ? 'استخراج صفحات PDF' : 'Extract Pages'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isRtl ? 'إغلاق' : 'Close'}
            className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <input
          ref={mergeUploadRef}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          className="hidden"
          onChange={(e) => {
            handleAddExternalForMerge(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={extractUploadRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file && isPdfFile(file)) {
              setExtractSource({ name: file.name, blob: file });
            }
            e.target.value = '';
          }}
        />

        {/* Body */}
        <div className="flex-1 overflow-y-auto space-y-4 pe-1">
          {mode === 'merge' ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs sm:text-sm text-slate-600">
                  {isRtl
                    ? 'رتّب ملفات الـ PDF أو أضف ملفات من جهازك لدمجها في ملف واحد بجودة كاملة.'
                    : 'Order PDF files or import from your device to combine into a single PDF.'}
                </p>
                <button
                  type="button"
                  onClick={() => mergeUploadRef.current?.click()}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-900 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <FilePlus2 className="w-4 h-4 text-teal-700" />
                  <span>{isRtl ? 'إضافة PDF من الجهاز' : 'Add PDF File'}</span>
                </button>
              </div>

              {/* Quick pick from saved archive PDFs */}
              {savedPdfs.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-slate-500">
                    {isRtl ? 'ملفات PDF المحفوظة في أرشيفك:' : 'Saved Archive PDFs:'}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {savedPdfs.map((doc) => {
                      const exists = mergeList.some((m) => m.id === doc.id);
                      return (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => {
                            if (exists) {
                              setMergeList((prev) => prev.filter((m) => m.id !== doc.id));
                            } else {
                              setMergeList((prev) => [
                                ...prev,
                                {
                                  id: doc.id,
                                  name: doc.name,
                                  blob: doc.blob,
                                  sizeBytes: doc.sizeBytes,
                                },
                              ]);
                            }
                          }}
                          className={`min-h-[36px] px-3 py-1 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                            exists
                              ? 'bg-teal-700 text-white border-teal-700'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {exists && <Check className="w-3.5 h-3.5" />}
                          <span className="max-w-[160px] truncate">{doc.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quick pick from scan folders (merge multiple folders into 1 PDF!) */}
              {scanBatches.filter((b) => b.pages.length > 0).length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-slate-500">
                    {isRtl ? 'مجلدات المسح الضوئي (ادمج أكثر من مجلد معاً):' : 'Scan Folders (merge multiple folders):'}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {scanBatches
                      .filter((b) => b.pages.length > 0)
                      .map((batch) => {
                        const exists = mergeList.some((m) => m.id === `batch-${batch.id}`);
                        return (
                          <button
                            key={batch.id}
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggleScanBatchForMerge(batch)}
                            className={`min-h-[36px] px-3 py-1 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
                              exists
                                ? 'bg-teal-700 text-white border-teal-700'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {exists && <Check className="w-3.5 h-3.5" />}
                            <span className="max-w-[160px] truncate">{batch.name}</span>
                            <span className="text-[10px] opacity-75 font-mono-num">({batch.pages.length})</span>
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}

              {/* Ordered Merge Queue */}
              <div className="space-y-2">
                {mergeList.length === 0 ? (
                  <div className="py-10 text-center border border-dashed border-slate-200 rounded-2xl bg-slate-50 text-xs text-slate-500">
                    {isRtl
                      ? 'أضف ملفين PDF على الأقل للدمج'
                      : 'Select or upload at least 2 PDF files to merge'}
                  </div>
                ) : (
                  mergeList.map((item, idx) => (
                    <div
                      key={item.id}
                      className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-6 h-6 rounded-lg bg-teal-700 text-white text-xs font-mono-num font-bold flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                            {item.name}
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono-num">
                            {formatBytes(item.sizeBytes)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => {
                            const copy = [...mergeList];
                            const [moved] = copy.splice(idx, 1);
                            copy.splice(idx - 1, 0, moved);
                            setMergeList(copy);
                          }}
                          className="min-h-[36px] min-w-[36px] rounded-lg bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === mergeList.length - 1}
                          onClick={() => {
                            const copy = [...mergeList];
                            const [moved] = copy.splice(idx, 1);
                            copy.splice(idx + 1, 0, moved);
                            setMergeList(copy);
                          }}
                          className="min-h-[36px] min-w-[36px] rounded-lg bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setMergeList((prev) => prev.filter((m) => m.id !== item.id))
                          }
                          className="min-h-[36px] min-w-[36px] rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs sm:text-sm text-slate-600">
                  {isRtl
                    ? 'اختر ملف PDF ثم حدد الصفحات المطلوب استخراجها أو تعديلها بالذكاء الاصطناعي.'
                    : 'Choose a PDF and select which pages to extract or import into the scanner.'}
                </p>
                <button
                  type="button"
                  onClick={() => extractUploadRef.current?.click()}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-900 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <FilePlus2 className="w-4 h-4 text-teal-700" />
                  <span>{isRtl ? 'فتح ملف PDF من الجهاز' : 'Open Local PDF'}</span>
                </button>
              </div>

              {savedPdfs.length > 0 && (
                <select
                  value={
                    savedPdfs.find((d) => d.name === extractSource?.name)?.id ?? ''
                  }
                  onChange={(e) => {
                    const found = savedPdfs.find((d) => d.id === e.target.value);
                    if (found) setExtractSource({ name: found.name, blob: found.blob });
                  }}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900"
                >
                  <option value="">
                    {extractSource
                      ? extractSource.name
                      : isRtl
                        ? 'اختر ملف PDF من الأرشيف...'
                        : 'Select archive PDF...'}
                  </option>
                  {savedPdfs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({formatBytes(d.sizeBytes)})
                    </option>
                  ))}
                </select>
              )}

              {loadingPreview ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-600 text-xs">
                  <Loader2 className="w-6 h-6 animate-spin text-teal-700" />
                  <span>{isRtl ? 'جاري عرض صفحات الملف...' : 'Rendering PDF pages...'}</span>
                </div>
              ) : renderedPages.length > 0 ? (
                <>
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span className="font-mono-num font-semibold">
                      {selectedPageNums.length} / {renderedPages.length}{' '}
                      {isRtl ? 'صفحة محددة' : 'pages selected'}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedPageNums(renderedPages.map((p) => p.pageNumber))
                        }
                        className="text-teal-700 font-semibold hover:underline cursor-pointer"
                      >
                        {isRtl ? 'تحديد الكل' : 'Select All'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedPageNums([])}
                        className="text-slate-500 font-semibold hover:underline cursor-pointer"
                      >
                        {isRtl ? 'إلغاء التحديد' : 'Clear'}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
                    {renderedPages.map((pg) => {
                      const checked = selectedPageNums.includes(pg.pageNumber);
                      return (
                        <button
                          key={pg.pageNumber}
                          type="button"
                          onClick={() =>
                            setSelectedPageNums((prev) =>
                              prev.includes(pg.pageNumber)
                                ? prev.filter((n) => n !== pg.pageNumber)
                                : [...prev, pg.pageNumber]
                            )
                          }
                          className={`relative p-1.5 rounded-xl border transition-colors cursor-pointer text-center ${
                            checked
                              ? 'border-teal-700 bg-teal-50'
                              : 'border-slate-200 bg-white opacity-70 hover:opacity-100'
                          }`}
                        >
                          <img
                            src={pg.dataUrl}
                            alt={`Page ${pg.pageNumber}`}
                            className="w-full h-24 object-contain bg-white rounded-lg border border-slate-100"
                          />
                          <span className="mt-1 block text-[11px] font-mono-num font-bold text-slate-800">
                            {pg.pageNumber}
                          </span>
                          {checked && (
                            <span className="absolute top-2 end-2 w-5 h-5 rounded-full bg-teal-700 text-white flex items-center justify-center">
                              <Check className="w-3 h-3" />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="py-10 text-center border border-dashed border-slate-200 rounded-2xl bg-slate-50 text-xs text-slate-500">
                  {isRtl
                    ? 'افتح ملف PDF من جهازك أو اختر ملفاً محفوظاً لعرض صفحاته'
                    : 'Open a local PDF or select a saved PDF to inspect pages'}
                </div>
              )}
            </>
          )}
        </div>

        {statusMsg && (
          <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 text-xs font-semibold flex items-center gap-2 shrink-0">
            <Check className="w-4 h-4 text-teal-700 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {/* Footer CTAs */}
        <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2.5 shrink-0">
          {mode === 'merge' ? (
            <button
              type="button"
              disabled={mergeList.length < 2 || busy}
              onClick={handleRunMerge}
              className="min-h-[46px] px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-600 disabled:opacity-40 text-white text-sm font-bold flex items-center gap-2 cursor-pointer"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileDown className="w-4 h-4" />
              )}
              <span>
                {isRtl
                  ? `دمج وتصدير PDF (${mergeList.length})`
                  : `Merge & Download (${mergeList.length})`}
              </span>
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={!extractSource || selectedPageNums.length === 0 || busy}
                onClick={handleSendExtractToEditor}
                className="min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-teal-400" />
                <span>
                  {isRtl
                    ? 'إرسال الصفحات للمحرر والقص'
                    : 'Send Pages to Editor'}
                </span>
              </button>
              <button
                type="button"
                disabled={!extractSource || selectedPageNums.length === 0 || busy}
                onClick={handleRunExtractPdf}
                className="min-h-[46px] px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-600 disabled:opacity-40 text-white text-sm font-bold flex items-center gap-2 cursor-pointer"
              >
                {busy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileDown className="w-4 h-4" />
                )}
                <span>
                  {isRtl
                    ? `استخراج كـ PDF (${selectedPageNums.length})`
                    : `Extract PDF (${selectedPageNums.length})`}
                </span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
