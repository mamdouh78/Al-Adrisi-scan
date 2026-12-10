import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { PDFDocument } from 'pdf-lib';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface RenderedPdfPage {
  pageNumber: number;
  dataUrl: string;
  width: number;
  height: number;
}

export function isPdfFile(file: File): boolean {
  return (
    file.type === 'application/pdf' ||
    file.name.toLowerCase().endsWith('.pdf')
  );
}

export async function renderPdfToImages(
  source: File | Blob | ArrayBuffer,
  opts?: {
    scale?: number;
    maxPages?: number;
    onProgress?: (done: number, total: number) => void;
  }
): Promise<RenderedPdfPage[]> {
  const buffer =
    source instanceof ArrayBuffer ? source : await source.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  const limit = Math.min(pdf.numPages, opts?.maxPages ?? 40);
  const scale = opts?.scale ?? 1.65;
  const results: RenderedPdfPage[] = [];

  try {
    for (let pageNum = 1; pageNum <= limit; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: ctx, viewport }).promise;
        results.push({
          pageNumber: pageNum,
          dataUrl: canvas.toDataURL('image/jpeg', 0.9),
          width: canvas.width,
          height: canvas.height,
        });
        // Clear canvas dimensions to release backing store buffer immediately
        canvas.width = 1;
        canvas.height = 1;
      }
      opts?.onProgress?.(pageNum, limit);
    }
  } finally {
    try {
      pdf.cleanup();
      await loadingTask.destroy();
    } catch {
      // ignore
    }
  }

  return results;
}

export async function mergePdfBlobs(
  sources: { name: string; blob: Blob }[]
): Promise<{ blob: Blob; sizeBytes: number; totalPages: number }> {
  const merged = await PDFDocument.create();

  for (const item of sources) {
    const bytes = new Uint8Array(await item.blob.arrayBuffer());
    const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const indices = srcDoc.getPageIndices();
    const copiedPages = await merged.copyPages(srcDoc, indices);
    for (const p of copiedPages) {
      merged.addPage(p);
    }
  }

  const outBytes = await merged.save();
  const safeBytes = new Uint8Array(outBytes);
  const blob = new Blob([safeBytes], { type: 'application/pdf' });
  return {
    blob,
    sizeBytes: blob.size,
    totalPages: merged.getPageCount(),
  };
}

export async function extractPdfPagesFromBlob(
  blob: Blob,
  oneBasedPages: number[]
): Promise<{ blob: Blob; sizeBytes: number; pageCount: number }> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = srcDoc.getPageCount();

  const validIndices = oneBasedPages
    .map((n) => n - 1)
    .filter((idx) => idx >= 0 && idx < total);

  if (validIndices.length === 0) {
    throw new Error('No valid pages selected');
  }

  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(srcDoc, validIndices);
  for (const p of copied) {
    outDoc.addPage(p);
  }

  const outBytes = await outDoc.save();
  const safeBytes = new Uint8Array(outBytes);
  const outBlob = new Blob([safeBytes], { type: 'application/pdf' });
  return {
    blob: outBlob,
    sizeBytes: outBlob.size,
    pageCount: outDoc.getPageCount(),
  };
}
