import { jsPDF } from 'jspdf';
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import PptxGenJS from 'pptxgenjs';
import { CardA4Config, CompressionLevel, ScannedPage } from '../types';
import { loadImage } from './imageProcessing';
import {
  hasAndroidNativeBridge,
  nativeSaveBlob,
  nativeShareBlob,
  nativeShareBlobToApp,
  openExternalUrl,
} from './nativeBridge';

export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;

export const COMPRESSION_SETTINGS: Record<
  CompressionLevel,
  { dpi: number; jpegQuality: number; maxPx: number }
> = {
  high: { dpi: 96, jpegQuality: 0.42, maxPx: 920 },
  medium: { dpi: 155, jpegQuality: 0.72, maxPx: 1450 },
  print: { dpi: 280, jpegQuality: 0.93, maxPx: 2300 },
};

function drawCutGuides(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  pxPerMm: number
) {
  const tick = 4.5 * pxPerMm;
  ctx.save();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = Math.max(1, 0.32 * pxPerMm);
  ctx.setLineDash([2.2 * pxPerMm, 1.8 * pxPerMm]);
  ctx.strokeRect(x, y, w, h);

  ctx.setLineDash([]);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = Math.max(1.2, 0.38 * pxPerMm);
  const corners: [number, number, number, number][] = [
    [x, y, -1, -1],
    [x + w, y, 1, -1],
    [x + w, y + h, 1, 1],
    [x, y + h, -1, 1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + dx * tick, cy);
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx, cy + dy * tick);
    ctx.stroke();
  }
  ctx.restore();
}

export async function renderCardA4Canvas(
  config: CardA4Config,
  frontSrc: string | null,
  backSrc: string | null,
  dpi = 200
): Promise<HTMLCanvasElement> {
  const pxPerMm = dpi / 25.4;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(A4_WIDTH_MM * pxPerMm);
  canvas.height = Math.round(A4_HEIGHT_MM * pxPerMm);
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const scale = config.scalePercent / 100;
  const cwMm = config.cardWidthMm * scale;
  const chMm = config.cardHeightMm * scale;
  const cwPx = cwMm * pxPerMm;
  const chPx = chMm * pxPerMm;

  const drawSlot = async (src: string | null, posMm: { xMm: number; yMm: number }) => {
    const x = posMm.xMm * pxPerMm;
    const y = posMm.yMm * pxPerMm;
    if (src) {
      const img = await loadImage(src);
      ctx.drawImage(img, x, y, cwPx, chPx);
    } else {
      ctx.save();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = Math.max(1, 0.35 * pxPerMm);
      ctx.strokeRect(x, y, cwPx, chPx);
      ctx.restore();
    }
    if (config.showCutGuides) {
      drawCutGuides(ctx, x, y, cwPx, chPx, pxPerMm);
    }
  };

  await drawSlot(frontSrc, config.frontPos);
  await drawSlot(backSrc, config.backPos);

  return canvas;
}

/**
 * Resolves the front and back ID card pages for a batch/page list.
 * Checks explicit cardConfig IDs first, then falls back to page.cardRole tags
 * so front and back never get separated onto different pages when printing, sharing, or exporting.
 */
export function resolveCardPairPages(
  pages: ScannedPage[],
  cardConfig?: CardA4Config | null
): {
  frontPage: ScannedPage | null;
  backPage: ScannedPage | null;
  hasCardImages: boolean;
  hasCardPair: boolean;
  effectiveConfig: CardA4Config;
} {
  const explicitFront = cardConfig?.frontPageId
    ? pages.find((p) => p.id === cardConfig.frontPageId) ?? null
    : null;
  const explicitBack = cardConfig?.backPageId
    ? pages.find((p) => p.id === cardConfig.backPageId) ?? null
    : null;

  const frontPage = explicitFront ?? pages.find((p) => p.cardRole === 'front') ?? null;
  const backCandidate = explicitBack ?? pages.find((p) => p.cardRole === 'back') ?? null;
  const backPage = backCandidate && backCandidate.id !== frontPage?.id ? backCandidate : null;

  const cardWidthMm = cardConfig?.cardWidthMm ?? 85.6;
  const cardHeightMm = cardConfig?.cardHeightMm ?? 54.0;
  const scalePercent = cardConfig?.scalePercent ?? 100;
  const layout = cardConfig?.layout ?? 'vertical';
  const w = cardWidthMm * (scalePercent / 100);
  const h = cardHeightMm * (scalePercent / 100);
  const defaultGap = layout === 'horizontal' ? 12 : 18;
  const defaultFrontPos =
    layout === 'horizontal'
      ? { xMm: Math.max(8, (A4_WIDTH_MM - (w * 2 + defaultGap)) / 2), yMm: (A4_HEIGHT_MM - h) / 2 }
      : {
          xMm: (A4_WIDTH_MM - w) / 2,
          yMm: Math.max(15, (A4_HEIGHT_MM - (h * 2 + defaultGap)) / 2 - 20),
        };
  const defaultBackPos =
    layout === 'horizontal'
      ? { xMm: defaultFrontPos.xMm + w + defaultGap, yMm: defaultFrontPos.yMm }
      : { xMm: defaultFrontPos.xMm, yMm: defaultFrontPos.yMm + h + defaultGap };

  const effectiveConfig: CardA4Config = {
    frontPageId: frontPage?.id ?? null,
    backPageId: backPage?.id ?? null,
    layout,
    cardWidthMm,
    cardHeightMm,
    scalePercent,
    showCutGuides: cardConfig?.showCutGuides ?? true,
    frontPos: cardConfig?.frontPos ?? defaultFrontPos,
    backPos: cardConfig?.backPos ?? defaultBackPos,
  };

  return {
    frontPage,
    backPage,
    hasCardImages: Boolean(frontPage || backPage),
    hasCardPair: Boolean(frontPage && backPage),
    effectiveConfig,
  };
}

async function compressDataUrl(
  src: string,
  maxPx: number,
  quality: number
): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadImage(src);
  const scale = Math.min(maxPx / img.naturalWidth, maxPx / img.naturalHeight, 1);
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  const outDataUrl = c.toDataURL('image/jpeg', quality);
  c.width = 1;
  c.height = 1;

  return {
    dataUrl: outDataUrl,
    width: w,
    height: h,
  };
}

export interface PdfGenerationResult {
  blob: Blob;
  sizeBytes: number;
  baselineBytes: number;
  savingsPercent: number;
  pageDataUrls: string[];
}

export interface PdfExportOptions {
  password?: string;
  showPageNumbers?: boolean;
  headerText?: string;
}

function buildJsPdfWithEncryption(password?: string): jsPDF {
  const trimmed = password?.trim();
  if (trimmed) {
    return new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
      encryption: {
        userPassword: trimmed,
        ownerPassword: trimmed,
        userPermissions: ['print', 'copy'],
      },
    });
  }
  return new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });
}

function renderTextBannerDataUrl(
  text: string,
  opts: { align: 'center' | 'right' | 'left'; color?: string; fontSizePx?: number; heightPx?: number }
): { dataUrl: string; widthPx: number; heightPx: number } {
  const widthPx = 1400;
  const heightPx = opts.heightPx ?? 64;
  const c = document.createElement('canvas');
  c.width = widthPx;
  c.height = heightPx;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, widthPx, heightPx);
  ctx.fillStyle = opts.color ?? '#475569';
  ctx.font = `600 ${opts.fontSizePx ?? 28}px "Cairo", "Segoe UI", Arial, sans-serif`;
  ctx.textBaseline = 'middle';
  const hasArabic = /[\u0600-\u06FF]/.test(text);
  ctx.direction = hasArabic ? 'rtl' : 'ltr';
  if (opts.align === 'center') {
    ctx.textAlign = 'center';
    ctx.fillText(text, widthPx / 2, heightPx / 2, widthPx - 40);
  } else if (opts.align === 'right') {
    ctx.textAlign = 'right';
    ctx.fillText(text, widthPx - 20, heightPx / 2, widthPx - 40);
  } else {
    ctx.textAlign = 'left';
    ctx.fillText(text, 20, heightPx / 2, widthPx - 40);
  }
  const dataUrl = c.toDataURL('image/jpeg', 0.85);
  c.width = 1;
  c.height = 1;
  return { dataUrl, widthPx, heightPx };
}

function stampPdfHeaderAndFooter(
  pdf: jsPDF,
  pageIndex: number,
  totalPages: number,
  options?: PdfExportOptions
): void {
  const header = options?.headerText?.trim();
  if (header) {
    const banner = renderTextBannerDataUrl(header, {
      align: 'center',
      color: '#334155',
      fontSizePx: 28,
      heightPx: 60,
    });
    pdf.addImage(banner.dataUrl, 'JPEG', 10, 3.5, A4_WIDTH_MM - 20, 8, undefined, 'FAST');
    pdf.setDrawColor(226, 232, 240);
    pdf.setLineWidth(0.25);
    pdf.line(10, 12.2, A4_WIDTH_MM - 10, 12.2);
  }
  if (options?.showPageNumbers) {
    const footer = renderTextBannerDataUrl(`${pageIndex + 1} / ${totalPages}`, {
      align: 'center',
      color: '#64748b',
      fontSizePx: 24,
      heightPx: 48,
    });
    pdf.addImage(footer.dataUrl, 'JPEG', 60, A4_HEIGHT_MM - 10.5, A4_WIDTH_MM - 120, 6.5, undefined, 'FAST');
  }
}

export async function generatePdfFromImages(
  imageSources: string[],
  compression: CompressionLevel,
  options?: PdfExportOptions
): Promise<PdfGenerationResult> {
  const settings = COMPRESSION_SETTINGS[compression];
  const pdf = buildJsPdfWithEncryption(options?.password);

  const hasHeader = Boolean(options?.headerText?.trim());
  const hasFooter = Boolean(options?.showPageNumbers);
  const topMarginMm = hasHeader ? 15 : 10;
  const bottomMarginMm = hasFooter ? 13 : 10;
  const sideMarginMm = 10;
  const maxW = A4_WIDTH_MM - sideMarginMm * 2;
  const maxH = A4_HEIGHT_MM - topMarginMm - bottomMarginMm;

  let baselineBytes = 0;

  for (let i = 0; i < imageSources.length; i++) {
    if (i > 0) pdf.addPage('a4', 'portrait');
    const src = imageSources[i];
    // Estimate raw/high-quality baseline size from source data URL bytes
    const rawPart = src.includes(',') ? src.split(',')[1] : src;
    baselineBytes += Math.max(20000, Math.round((rawPart.length * 3) / 4) * 1.15);

    const compressed = await compressDataUrl(src, settings.maxPx, settings.jpegQuality);
    const ratio = Math.min(maxW / compressed.width, maxH / compressed.height);
    const drawW = compressed.width * ratio;
    const drawH = compressed.height * ratio;
    const x = (A4_WIDTH_MM - drawW) / 2;
    const y = topMarginMm + (maxH - drawH) / 2;
    pdf.addImage(compressed.dataUrl, 'JPEG', x, y, drawW, drawH, undefined, 'FAST');
    if (hasHeader || hasFooter) {
      stampPdfHeaderAndFooter(pdf, i, imageSources.length, options);
    }
  }

  const blob = pdf.output('blob');
  const sizeBytes = blob.size;
  const effectiveBaseline = Math.max(sizeBytes, Math.round(baselineBytes));
  const savingsPercent =
    effectiveBaseline > 0
      ? Math.max(0, Math.round(((effectiveBaseline - sizeBytes) / effectiveBaseline) * 100))
      : 0;

  return {
    blob,
    sizeBytes,
    baselineBytes: effectiveBaseline,
    savingsPercent,
    pageDataUrls: imageSources,
  };
}

export async function generatePdfBlob(
  pages: ScannedPage[],
  cardConfig: CardA4Config,
  source: 'pages' | 'card-a4',
  compression: CompressionLevel,
  options?: PdfExportOptions
): Promise<PdfGenerationResult> {
  const settings = COMPRESSION_SETTINGS[compression];

  if (source === 'card-a4') {
    const { frontPage, backPage, effectiveConfig } = resolveCardPairPages(pages, cardConfig);

    // Render high-res reference sheet for future recompression & baseline calculation
    const printCanvas = await renderCardA4Canvas(
      effectiveConfig,
      frontPage?.processedDataUrl ?? null,
      backPage?.processedDataUrl ?? null,
      COMPRESSION_SETTINGS.print.dpi
    );
    const highResDataUrl = printCanvas.toDataURL('image/jpeg', 0.95);
    const rawPart = highResDataUrl.split(',')[1] ?? '';
    const baselineBytes = Math.max(80000, Math.round((rawPart.length * 3) / 4));

    const a4Canvas =
      compression === 'print'
        ? printCanvas
        : await renderCardA4Canvas(
            effectiveConfig,
            frontPage?.processedDataUrl ?? null,
            backPage?.processedDataUrl ?? null,
            settings.dpi
          );

    const pdf = buildJsPdfWithEncryption(options?.password);
    const jpegUrl = a4Canvas.toDataURL('image/jpeg', settings.jpegQuality);
    a4Canvas.width = 1;
    a4Canvas.height = 1;
    if (printCanvas !== a4Canvas) {
      printCanvas.width = 1;
      printCanvas.height = 1;
    }

    pdf.addImage(jpegUrl, 'JPEG', 0, 0, A4_WIDTH_MM, A4_HEIGHT_MM, undefined, 'FAST');
    if (options?.headerText?.trim() || options?.showPageNumbers) {
      stampPdfHeaderAndFooter(pdf, 0, 1, options);
    }

    const blob = pdf.output('blob');
    const sizeBytes = blob.size;
    const effectiveBaseline = Math.max(sizeBytes, baselineBytes);
    const savingsPercent = Math.max(
      0,
      Math.round(((effectiveBaseline - sizeBytes) / effectiveBaseline) * 100)
    );

    return {
      blob,
      sizeBytes,
      baselineBytes: effectiveBaseline,
      savingsPercent,
      pageDataUrls: [highResDataUrl],
    };
  }

  return generatePdfFromImages(
    pages.map((p) => p.processedDataUrl),
    compression,
    options
  );
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  if (hasAndroidNativeBridge()) {
    void nativeSaveBlob(blob, filename).then((status) => {
      if (typeof window !== 'undefined' && status) {
        window.dispatchEvent(
          new CustomEvent('idrisi-file-feedback', {
            detail: { status, filename },
          })
        );
      }
    });
    return;
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function dataUrlToUint8Array(dataUrl: string): { bytes: Uint8Array; type: 'jpg' | 'png' } | null {
  try {
    const [header, b64] = dataUrl.split(',');
    if (!b64) return null;
    const isPng = /image\/png/i.test(header);
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return { bytes, type: isPng ? 'png' : 'jpg' };
  } catch {
    return null;
  }
}

function buildFormattedRuns(text: string, isRtl: boolean, baseSize = 24, forceBold = false): TextRun[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  if (parts.length === 0) {
    return [new TextRun({ text: ' ', size: baseSize, bold: forceBold, rightToLeft: isRtl })];
  }
  return parts.map((part) => {
    const isBoldSpan = part.startsWith('**') && part.endsWith('**') && part.length > 4;
    const clean = isBoldSpan ? part.slice(2, -2) : part;
    return new TextRun({
      text: clean,
      size: baseSize,
      bold: forceBold || isBoldSpan,
      rightToLeft: isRtl,
    });
  });
}

function isPipeTableRow(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.includes('|') && trimmed.split('|').length >= 3;
}

function isPipeDividerRow(line: string): boolean {
  const stripped = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return /^[\s|:\-]+$/.test(stripped) && stripped.includes('-');
}

function parsePipeCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

function createWordTableFromRows(tableRows: string[][], defaultRtl: boolean): Table {
  const colCount = Math.max(1, ...tableRows.map((r) => r.length));
  const combinedText = tableRows.flat().join(' ');
  const tableRtl = /[\u0600-\u06FF]/.test(combinedText) || defaultRtl;
  const colPercent = Math.max(8, Math.floor(100 / colCount));

  const borderStyle = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: 'CBD5E1',
  };

  const docxRows = tableRows.map((rawRow, rIdx) => {
    const isHeader = rIdx === 0 && tableRows.length > 1;
    const padded = Array.from({ length: colCount }, (_, i) => rawRow[i] ?? '');
    const cells = padded.map((cellText) => {
      const cellRtl = /[\u0600-\u06FF]/.test(cellText) || tableRtl;
      return new TableCell({
        width: { size: colPercent, type: WidthType.PERCENTAGE },
        shading: isHeader
          ? { fill: 'E6F4F1', type: ShadingType.CLEAR, color: 'auto' }
          : rIdx % 2 === 1
            ? { fill: 'F8FAFC', type: ShadingType.CLEAR, color: 'auto' }
            : undefined,
        margins: { top: 90, bottom: 90, left: 120, right: 120 },
        children: [
          new Paragraph({
            bidirectional: cellRtl,
            alignment: cellRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
            spacing: { before: 20, after: 20 },
            children: buildFormattedRuns(cellText, cellRtl, isHeader ? 22 : 21, isHeader),
          }),
        ],
      });
    });

    return new TableRow({
      tableHeader: isHeader,
      cantSplit: true,
      children: cells,
    });
  });

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    visuallyRightToLeft: tableRtl,
    borders: {
      top: borderStyle,
      bottom: borderStyle,
      left: borderStyle,
      right: borderStyle,
      insideHorizontal: borderStyle,
      insideVertical: borderStyle,
    },
    rows: docxRows,
  });
}

export async function buildDocxBlob(
  sections: { title: string; text: string; imageDataUrl?: string }[],
  isRtl: boolean
): Promise<{ blob: Blob; sizeBytes: number }> {
  const children: (Paragraph | Table)[] = [];

  for (let idx = 0; idx < sections.length; idx++) {
    const sec = sections[idx];
    const shouldBreakPage = idx > 0;
    if (sections.length > 1 || sec.title) {
      const titleRtl = /[\u0600-\u06FF]/.test(sec.title) || isRtl;
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          pageBreakBefore: shouldBreakPage,
          bidirectional: titleRtl,
          alignment: titleRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          spacing: { before: idx === 0 ? 0 : 120, after: 140 },
          children: [
            new TextRun({
              text: sec.title,
              bold: true,
              size: 28,
              color: '0F766E',
              rightToLeft: titleRtl,
            }),
          ],
        })
      );
    }

    if (sec.imageDataUrl) {
      const parsed = dataUrlToUint8Array(sec.imageDataUrl);
      if (parsed) {
        try {
          const img = await loadImage(sec.imageDataUrl);
          const maxW = 540;
          const aspect = Math.max(0.25, img.naturalHeight / Math.max(1, img.naturalWidth));
          const w = maxW;
          const h = Math.min(720, Math.round(maxW * aspect));
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              pageBreakBefore: shouldBreakPage && !(sections.length > 1 || sec.title),
              spacing: { before: 80, after: 160 },
              children: [
                new ImageRun({
                  data: parsed.bytes,
                  transformation: { width: w, height: h },
                  type: parsed.type,
                }),
              ],
            })
          );
        } catch {
          // ignore image embed failure and fall back to text
        }
      }
    }

    const lines = sec.text.split(/\r?\n/);
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed && sec.imageDataUrl && !sec.text.trim()) {
        i++;
        continue;
      }

      // Collect contiguous Markdown pipe table block
      if (isPipeTableRow(line)) {
        const tableRows: string[][] = [];
        while (i < lines.length && isPipeTableRow(lines[i])) {
          if (!isPipeDividerRow(lines[i])) {
            tableRows.push(parsePipeCells(lines[i]));
          }
          i++;
        }
        if (tableRows.length > 0) {
          children.push(createWordTableFromRows(tableRows, isRtl));
          children.push(new Paragraph({ spacing: { after: 100 }, children: [] }));
        }
        continue;
      }

      // Skip standalone horizontal divider rules like ---
      if (/^[-_*]{3,}$/.test(trimmed)) {
        i++;
        continue;
      }

      const hasArabic = /[\u0600-\u06FF]/.test(line);
      const lineRtl = hasArabic || (isRtl && trimmed.length > 0);

      // Markdown headings (#, ##, ###)
      const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const headingText = headingMatch[2].trim();
        children.push(
          new Paragraph({
            heading:
              level === 1
                ? HeadingLevel.HEADING_1
                : level === 2
                  ? HeadingLevel.HEADING_2
                  : HeadingLevel.HEADING_3,
            bidirectional: lineRtl,
            alignment: lineRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
            spacing: { before: 160, after: 90 },
            children: buildFormattedRuns(
              headingText,
              lineRtl,
              level === 1 ? 30 : level === 2 ? 26 : 24,
              true
            ),
          })
        );
        i++;
        continue;
      }

      // Bullet items (- , * , • )
      const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
      if (bulletMatch) {
        children.push(
          new Paragraph({
            bidirectional: lineRtl,
            alignment: lineRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
            indent: lineRtl ? { right: 360 } : { left: 360 },
            spacing: { after: 80, line: 340 },
            children: [
              new TextRun({ text: '•  ', bold: true, size: 24, rightToLeft: lineRtl }),
              ...buildFormattedRuns(bulletMatch[1].trim(), lineRtl, 24),
            ],
          })
        );
        i++;
        continue;
      }

      // Normal paragraph line
      children.push(
        new Paragraph({
          bidirectional: lineRtl,
          alignment: lineRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          spacing: { after: 90, line: 340 },
          children: buildFormattedRuns(line || ' ', lineRtl, 24),
        })
      );
      i++;
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {},
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  return { blob, sizeBytes: blob.size };
}

export async function exportLongVerticalImage(
  pages: ScannedPage[],
  filename = 'iscan-long-scan.jpg'
): Promise<void> {
  if (pages.length === 0) return;
  const targetWidth = 1200;
  const loaded = await Promise.all(pages.map((p) => loadImage(p.processedDataUrl)));
  const heights = loaded.map((img) =>
    Math.round((img.naturalHeight / Math.max(1, img.naturalWidth)) * targetWidth)
  );
  const gap = 18;
  const totalHeight =
    heights.reduce((sum, h) => sum + h, 0) + Math.max(0, pages.length - 1) * gap;

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = Math.min(16000, Math.max(100, totalHeight));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  let y = 0;
  for (let i = 0; i < loaded.length; i++) {
    ctx.drawImage(loaded[i], 0, y, targetWidth, heights[i]);
    y += heights[i] + gap;
  }

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
  );
  if (blob) {
    triggerBlobDownload(blob, filename);
  }
}

export function buildCsvBlob(csvText: string): { blob: Blob; sizeBytes: number } {
  const bom = '\uFEFF';
  const blob = new Blob([bom + csvText], { type: 'text/csv;charset=utf-8;' });
  return { blob, sizeBytes: blob.size };
}

export async function exportPagesToPptx(
  pages: ScannedPage[],
  filename = 'iscan-slides.pptx'
): Promise<{ blob: Blob; sizeBytes: number }> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  pptx.author = 'Eng. Mamdouh Idris - I-Scan';
  pptx.title = 'iSCAN Presentation';

  const slideW = 10;
  const slideH = 5.625;
  const pad = 0.28;
  const maxW = slideW - pad * 2;
  const maxH = slideH - pad * 2;

  for (const page of pages) {
    const slide = pptx.addSlide();
    slide.background = { color: 'F8FAFC' };
    const img = await loadImage(page.processedDataUrl);
    const ratio = Math.min(maxW / Math.max(1, img.naturalWidth), maxH / Math.max(1, img.naturalHeight));
    const drawW = img.naturalWidth * ratio;
    const drawH = img.naturalHeight * ratio;
    const x = (slideW - drawW) / 2;
    const y = (slideH - drawH) / 2;

    slide.addImage({
      data: page.processedDataUrl,
      x,
      y,
      w: drawW,
      h: drawH,
    });
  }

  const out = (await pptx.write({ outputType: 'blob' })) as Blob;
  triggerBlobDownload(out, filename);
  return { blob: out, sizeBytes: out.size };
}

export async function shareBlobOrDownload(
  blob: Blob,
  filename: string,
  title = 'I-Scan'
): Promise<'shared' | 'downloaded'> {
  if (hasAndroidNativeBridge()) {
    const sharedNatively = await nativeShareBlob(blob, filename, title);
    if (sharedNatively) {
      return 'shared';
    }
  }

  try {
    const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      await navigator.share({ files: [file], title });
      return 'shared';
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return 'shared';
    }
    // Fallback to direct download below
  }
  triggerBlobDownload(blob, filename);
  return 'downloaded';
}

export type ShareTargetApp =
  | 'whatsapp'
  | 'telegram'
  | 'messenger'
  | 'email'
  | 'system'
  | 'copy_link'
  | 'download';

export interface ShareTargetResult {
  status: 'shared' | 'downloaded' | 'copied' | 'opened_app';
}

export async function shareBlobToTarget(
  blob: Blob,
  filename: string,
  target: ShareTargetApp,
  options?: {
    title?: string;
    caption?: string;
    driveWebLink?: string;
  }
): Promise<ShareTargetResult> {
  const title = options?.title || 'I-Scan';
  const caption = (options?.caption || filename).trim();
  const driveWebLink = options?.driveWebLink?.trim() || '';
  const combinedText = driveWebLink ? `${caption}\n${driveWebLink}` : caption;

  if (target === 'download') {
    if (hasAndroidNativeBridge()) {
      const saved = await nativeSaveBlob(blob, filename);
      if (saved) {
        return { status: saved === 'saved' ? 'downloaded' : 'shared' };
      }
    }
    triggerBlobDownload(blob, filename);
    return { status: 'downloaded' };
  }

  if (target === 'copy_link') {
    const textToCopy = driveWebLink || `${caption} (iSCAN)`;
    try {
      await navigator.clipboard.writeText(textToCopy);
      return { status: 'copied' };
    } catch {
      const ta = document.createElement('textarea');
      ta.value = textToCopy;
      ta.setAttribute('readonly', '');
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      return { status: 'copied' };
    }
  }

  // Android Native: attach the actual file directly inside the chosen app
  if (hasAndroidNativeBridge()) {
    const nativeTarget =
      target === 'whatsapp' ||
      target === 'telegram' ||
      target === 'messenger' ||
      target === 'email'
        ? target
        : 'system';
    const ok = await nativeShareBlobToApp(blob, filename, title, nativeTarget, combinedText);
    if (ok) {
      return { status: 'shared' };
    }
  }

  // Mobile/Desktop Web Share API (attaches the real file directly when supported)
  const canWebShareFile = (() => {
    try {
      const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
      return (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      );
    } catch {
      return false;
    }
  })();

  if (target === 'system' || (canWebShareFile && !driveWebLink)) {
    if (canWebShareFile) {
      try {
        const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
        await navigator.share({ files: [file], title, text: combinedText });
        return { status: 'shared' };
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return { status: 'shared' };
        }
      }
    }
    triggerBlobDownload(blob, filename);
    return { status: 'downloaded' };
  }

  // Web/Desktop direct social app targets:
  // If no Drive link exists, save the file locally first so the user can drop it immediately.
  if (!driveWebLink) {
    triggerBlobDownload(blob, filename);
  }

  if (target === 'whatsapp') {
    const waUrl = `https://wa.me/?text=${encodeURIComponent(combinedText)}`;
    openExternalUrl(waUrl);
    return { status: driveWebLink ? 'opened_app' : 'downloaded' };
  }
  if (target === 'telegram') {
    const tgUrl = driveWebLink
      ? `https://t.me/share/url?url=${encodeURIComponent(driveWebLink)}&text=${encodeURIComponent(caption)}`
      : `https://t.me/share/url?url=${encodeURIComponent(' ')}&text=${encodeURIComponent(caption)}`;
    openExternalUrl(tgUrl);
    return { status: driveWebLink ? 'opened_app' : 'downloaded' };
  }
  if (target === 'messenger') {
    const msgUrl = driveWebLink
      ? `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(driveWebLink)}`
      : 'https://www.messenger.com/';
    openExternalUrl(msgUrl);
    return { status: driveWebLink ? 'opened_app' : 'downloaded' };
  }
  if (target === 'email') {
    const mailUrl = `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(combinedText)}`;
    const link = document.createElement('a');
    link.href = mailUrl;
    link.click();
    return { status: driveWebLink ? 'opened_app' : 'downloaded' };
  }

  triggerBlobDownload(blob, filename);
  return { status: 'downloaded' };
}

