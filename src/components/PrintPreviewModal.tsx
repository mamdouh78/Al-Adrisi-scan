import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckSquare,
  Download,
  FileDown,
  Loader2,
  Printer,
  Square,
  X,
} from 'lucide-react';
import { CardA4Config, Language } from '../types';
import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  generatePdfFromImages,
  renderCardA4Canvas,
  shareBlobOrDownload,
  triggerBlobDownload,
} from '../utils/exportUtils';
import { hasAndroidNativeBridge, nativePrintHtml } from '../utils/nativeBridge';

export interface PrintablePageItem {
  id: string;
  title: string;
  url: string;
}

interface PrintPreviewModalProps {
  lang: Language;
  title: string;
  pages: PrintablePageItem[];
  initialSelectedIds?: string[];
  isCardA4?: boolean;
  cardConfig?: CardA4Config;
  cardFrontUrl?: string | null;
  cardBackUrl?: string | null;
  onSyncPrintOverride: (items: { title: string; url: string }[]) => void;
  onClose: () => void;
}

export const PrintPreviewModal: React.FC<PrintPreviewModalProps> = ({
  lang,
  title,
  pages,
  initialSelectedIds,
  isCardA4 = false,
  cardConfig,
  cardFrontUrl,
  cardBackUrl,
  onSyncPrintOverride,
  onClose,
}) => {
  const isRtl = lang === 'ar';
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    if (initialSelectedIds && initialSelectedIds.length > 0) {
      return initialSelectedIds;
    }
    return pages.map((p) => p.id);
  });
  const [fitMode, setFitMode] = useState<'margin' | 'full'>('margin');
  const [printingDirect, setPrintingDirect] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [sandboxNotice, setSandboxNotice] = useState<string | null>(null);
  const [cardSheetPreviewUrl, setCardSheetPreviewUrl] = useState<string | null>(null);
  const printFrameRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    if (!isCardA4 || !cardConfig) {
      setCardSheetPreviewUrl(null);
      return;
    }
    let cancelled = false;
    renderCardA4Canvas(cardConfig, cardFrontUrl ?? null, cardBackUrl ?? null, 180)
      .then((canvas) => {
        if (!cancelled) {
          setCardSheetPreviewUrl(canvas.toDataURL('image/jpeg', 0.92));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isCardA4, cardConfig, cardFrontUrl, cardBackUrl]);

  const selectedPages = useMemo(() => {
    if (isCardA4) return pages;
    const set = new Set(selectedIds);
    return pages.filter((p) => set.has(p.id));
  }, [isCardA4, pages, selectedIds]);

  useEffect(() => {
    if (isCardA4) return;
    onSyncPrintOverride(selectedPages.map((p) => ({ title: p.title, url: p.url })));
  }, [isCardA4, selectedPages, onSyncPrintOverride]);

  const togglePageId = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) return prev; // Keep at least 1 selected
        return prev.filter((x) => x !== id);
      }
      return [...prev, id];
    });
  };

  const handleSelectAll = () => {
    setSelectedIds(pages.map((p) => p.id));
  };

  const handleSelectSingleOnly = (id: string) => {
    setSelectedIds([id]);
  };

  const handleDirectPrint = async () => {
    if (printingDirect) return;
    if (!isCardA4 && selectedPages.length === 0) return;

    setPrintingDirect(true);
    setSandboxNotice(null);

    try {
      let targetImages: { title: string; url: string }[];
      if (isCardA4 && cardConfig) {
        const sheetCanvas = await renderCardA4Canvas(
          cardConfig,
          cardFrontUrl ?? null,
          cardBackUrl ?? null,
          280
        );
        const sheetUrl = sheetCanvas.toDataURL('image/jpeg', 0.94);
        targetImages = [{ title, url: sheetUrl }];
        onSyncPrintOverride(targetImages);
      } else if (isCardA4 && cardSheetPreviewUrl) {
        targetImages = [{ title, url: cardSheetPreviewUrl }];
        onSyncPrintOverride(targetImages);
      } else {
        targetImages = selectedPages.map((p) => ({ title: p.title, url: p.url }));
        onSyncPrintOverride(targetImages);
      }

      // Preload images cleanly
      await Promise.all(
        targetImages.map(
          (item) =>
            new Promise<void>((resolve) => {
              const img = new Image();
              img.onload = () => resolve();
              img.onerror = () => resolve();
              img.src = item.url;
            })
        )
      );

      // Build an isolated print HTML document inside a hidden iframe
      const paddingCss = fitMode === 'margin' && !isCardA4 ? '8mm' : '0';
      const pagesHtml = targetImages
        .map(
          (item) =>
            `<div class="sheet"><img src="${item.url}" alt="${item.title.replace(/"/g, '&quot;')}" /></div>`
        )
        .join('');

      const htmlDoc = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>${title.replace(/</g, '&lt;')}</title>
<style>
  @page { size: A4 portrait; margin: 0; }
  html, body { margin: 0; padding: 0; background: #ffffff; }
  .sheet {
    width: ${A4_WIDTH_MM}mm;
    height: ${A4_HEIGHT_MM}mm;
    box-sizing: border-box;
    padding: ${paddingCss};
    display: flex;
    align-items: center;
    justify-content: center;
    page-break-after: always;
    break-after: page;
    overflow: hidden;
  }
  .sheet:last-child {
    page-break-after: auto;
    break-after: auto;
  }
  .sheet img {
    max-width: 100%;
    max-height: 100%;
    width: auto;
    height: auto;
    object-fit: contain;
  }
</style>
</head>
<body>${pagesHtml}</body>
</html>`;

      if (hasAndroidNativeBridge()) {
        const printedNatively = nativePrintHtml(htmlDoc, title);
        if (printedNatively) {
          return;
        }
      }

      let beforePrintFired = false;
      const onBeforePrint = () => {
        beforePrintFired = true;
      };
      window.addEventListener('beforeprint', onBeforePrint, { once: true });

      let printedViaIframe = false;
      const iframe = printFrameRef.current;
      if (iframe) {
        await new Promise<void>((resolve) => {
          const onLoaded = () => resolve();
          iframe.onload = onLoaded;
          iframe.srcdoc = htmlDoc;
          setTimeout(resolve, 450);
        });

        try {
          const doc = iframe.contentDocument;
          if (doc && doc.images.length > 0) {
            await Promise.all(
              Array.from(doc.images).map(
                (im) =>
                  new Promise<void>((resolve) => {
                    if (im.complete) {
                      resolve();
                      return;
                    }
                    im.addEventListener('load', () => resolve(), { once: true });
                    im.addEventListener('error', () => resolve(), { once: true });
                    setTimeout(resolve, 600);
                  })
              )
            );
          }

          const win = iframe.contentWindow;
          if (win) {
            win.addEventListener('beforeprint', onBeforePrint, { once: true });
            const t0 = performance.now();
            win.focus();
            win.print();
            const dt = performance.now() - t0;
            if (beforePrintFired || dt > 45) {
              printedViaIframe = true;
            }
          }
        } catch {
          printedViaIframe = false;
        }
      }

      if (!printedViaIframe) {
        const t1 = performance.now();
        window.print();
        const dt1 = performance.now() - t1;
        if (!beforePrintFired && dt1 < 35) {
          setSandboxNotice(
            isRtl
              ? 'النافذة الحالية (معاينة أو تطبيق مدمج) تمنع فتح مربع الطباعة المباشر تلقائياً. اضغط "طباعة / مشاركة PDF" لإرسال الصفحات للطابعة فوراً.'
              : 'This embedded preview or WebView blocks native print dialogs. Tap "Print / Share PDF" below to send pages directly to any printer.'
          );
        }
      }

      window.removeEventListener('beforeprint', onBeforePrint);
    } finally {
      setPrintingDirect(false);
    }
  };

  const handlePrintViaPdf = async (action: 'share' | 'download') => {
    if (generatingPdf) return;
    setGeneratingPdf(true);
    try {
      let blob: Blob;
      if (isCardA4 && cardConfig) {
        const canvas = await renderCardA4Canvas(
          cardConfig,
          cardFrontUrl ?? null,
          cardBackUrl ?? null,
          280
        );
        const res = await generatePdfFromImages([canvas.toDataURL('image/jpeg', 0.95)], 'print');
        blob = res.blob;
      } else {
        const urls = selectedPages.map((p) => p.url);
        if (urls.length === 0) return;
        const res = await generatePdfFromImages(urls, 'print');
        blob = res.blob;
      }

      const safeName = `${title.replace(/[^\w\u0600-\u06FF\s.-]/g, '').trim() || 'al-idrisi-print'}.pdf`;
      if (action === 'share') {
        await shareBlobOrDownload(blob, safeName, isRtl ? 'طباعة المستند' : 'Print Document');
      } else {
        triggerBlobDownload(blob, safeName);
      }
    } finally {
      setGeneratingPdf(false);
    }
  };

  const allSelected = selectedIds.length === pages.length && pages.length > 0;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 no-print">
      {/* Offscreen isolated iframe for clean printing (not display:none so browsers render pages) */}
      <iframe
        ref={printFrameRef}
        title="Al-Idrisi Print Frame"
        className="fixed -left-[9999px] top-0 w-[210mm] h-[297mm] opacity-0 pointer-events-none border-0"
        aria-hidden="true"
      />

      <div className="bg-white w-full max-w-3xl max-h-[92vh] rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <Printer className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-display font-bold text-slate-900 truncate">
                {isRtl ? 'معاينة وتجهيز الطباعة' : 'Print Preview & Selection'}
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                {title} ·{' '}
                {isCardA4
                  ? isRtl
                    ? 'تنسيق بطاقة A4 بمقياس 1:1'
                    : '1:1 A4 Card Sheet'
                  : isRtl
                    ? `المحدد للطباعة: ${selectedPages.length} من ${pages.length}`
                    : `Selected: ${selectedPages.length} of ${pages.length} pages`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isRtl ? 'إغلاق' : 'Close'}
            className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Page Selector Strip (Allows printing whole file OR single image) */}
        {!isCardA4 && pages.length > 1 && (
          <div className="px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">
                {isRtl
                  ? 'اختر الصفحات للطباعة (صورة واحدة أو الملف بالكامل):'
                  : 'Select pages to print (single photo or entire file):'}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className={`min-h-[32px] px-2.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                    allSelected
                      ? 'bg-teal-700 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span>{isRtl ? `طباعة الكل (${pages.length})` : `Print All (${pages.length})`}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectSingleOnly(selectedPages[0]?.id || pages[0].id)}
                  className={`min-h-[32px] px-2.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                    selectedIds.length === 1
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'صورة واحدة فقط' : 'Single Page Only'}</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {pages.map((pg, idx) => {
                const checked = selectedIds.includes(pg.id);
                return (
                  <button
                    key={pg.id}
                    type="button"
                    onClick={() => togglePageId(pg.id)}
                    className={`relative shrink-0 p-1 rounded-xl border transition-all cursor-pointer ${
                      checked
                        ? 'border-teal-600 bg-teal-50 ring-2 ring-teal-500/20'
                        : 'border-slate-200 bg-white opacity-60 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={pg.url}
                      alt={pg.title}
                      className="w-12 h-16 object-cover rounded-lg bg-white"
                    />
                    <span
                      className={`absolute top-1.5 end-1.5 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shadow-xs ${
                        checked
                          ? 'bg-teal-700 text-white'
                          : 'bg-white/90 text-slate-500 border border-slate-300'
                      }`}
                    >
                      {checked ? <Check className="w-3 h-3" /> : idx + 1}
                    </span>
                    <span className="block text-[10px] font-mono-num font-bold text-slate-700 mt-0.5 text-center">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Live A4 Print Sheet Preview */}
        <div className="flex-1 overflow-y-auto bg-slate-100 p-4 space-y-4">
          {sandboxNotice && (
            <div className="rounded-2xl bg-amber-50 border border-amber-300 p-3 flex items-start gap-2.5 text-xs text-amber-950">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold">
                  {isRtl ? 'ملاحظة بخصوص الطباعة المباشرة هنا:' : 'Embedded Browser Print Notice:'}
                </p>
                <p className="leading-relaxed">{sandboxNotice}</p>
              </div>
            </div>
          )}

          {!isCardA4 && (
            <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-2xl px-3.5 py-2">
              <span className="text-xs font-semibold text-slate-700">
                {isRtl ? 'تخطيط الورقة (A4):' : 'A4 Paper Layout:'}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setFitMode('margin')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    fitMode === 'margin'
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {isRtl ? 'مع هامش مريح' : 'Clean Margin'}
                </button>
                <button
                  type="button"
                  onClick={() => setFitMode('full')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    fitMode === 'full'
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {isRtl ? 'ملء الصفحة' : 'Full Page'}
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isCardA4 ? (
              <div className="sm:col-span-2 flex justify-center">
                <div className="w-full max-w-[340px] aspect-[210/297] bg-white rounded-xl border border-slate-300 shadow-md overflow-hidden flex items-center justify-center">
                  {cardSheetPreviewUrl ? (
                    <img
                      src={cardSheetPreviewUrl}
                      alt={title}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <Loader2 className="w-6 h-6 animate-spin text-teal-700" />
                  )}
                </div>
              </div>
            ) : (
              selectedPages.map((pg, idx) => (
                <div key={pg.id} className="space-y-1.5">
                  <div
                    className={`w-full aspect-[210/297] bg-white rounded-xl border border-slate-300 shadow-sm overflow-hidden flex items-center justify-center ${
                      fitMode === 'margin' ? 'p-4' : 'p-0'
                    }`}
                  >
                    <img
                      src={pg.url}
                      alt={pg.title}
                      className="max-w-full max-h-full object-contain"
                    />
                  </div>
                  <p className="text-center text-[11px] font-mono-num text-slate-500">
                    {isRtl ? `صفحة ${idx + 1}` : `Page ${idx + 1}`} · A4
                  </p>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-3.5 sm:p-4 border-t border-slate-200 bg-white flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={printingDirect || (!isCardA4 && selectedPages.length === 0)}
            onClick={handleDirectPrint}
            className="flex-1 min-w-[160px] min-h-[46px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-600 disabled:opacity-50 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            {printingDirect ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Printer className="w-4 h-4" />
            )}
            <span>
              {isRtl
                ? selectedPages.length === 1 && !isCardA4
                  ? 'طباعة الصورة المحددة'
                  : 'طباعة مباشرة للطابعة'
                : 'Print Now'}
            </span>
          </button>

          <button
            type="button"
            disabled={generatingPdf || (!isCardA4 && selectedPages.length === 0)}
            onClick={() => handlePrintViaPdf('share')}
            className="min-h-[46px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {generatingPdf ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileDown className="w-4 h-4 text-teal-400" />
            )}
            <span>{isRtl ? 'طباعة / مشاركة PDF' : 'Print / Share PDF'}</span>
          </button>

          <button
            type="button"
            disabled={generatingPdf || (!isCardA4 && selectedPages.length === 0)}
            onClick={() => handlePrintViaPdf('download')}
            className="min-h-[46px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4 text-teal-700" />
            <span>{isRtl ? 'تحميل للطباعة' : 'Save PDF'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
