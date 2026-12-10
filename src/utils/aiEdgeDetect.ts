import { Point2D, QuadCorners } from '../types';
import { buildApiUrl } from '../config/apiBase';
import { detectDocumentCornersLocal, orderCornersClockwise } from './imageProcessing';

function quadArea(pts: QuadCorners): number {
  let area = 0;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    area += pts[i].x * pts[j].y - pts[j].x * pts[i].y;
  }
  return Math.abs(area) * 0.5;
}

function isValidDocumentQuad(pts: QuadCorners): boolean {
  const area = quadArea(pts);
  if (area < 0.06 || area > 0.992) return false;
  const topWidth = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  const bottomWidth = Math.hypot(pts[2].x - pts[3].x, pts[2].y - pts[3].y);
  const leftHeight = Math.hypot(pts[3].x - pts[0].x, pts[3].y - pts[0].y);
  const rightHeight = Math.hypot(pts[2].x - pts[1].x, pts[2].y - pts[1].y);
  if (topWidth < 0.12 || bottomWidth < 0.12 || leftHeight < 0.12 || rightHeight < 0.12) {
    return false;
  }
  // Check strict convexity + avoid twisted bowties
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % 4];
    const c = pts[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-5) return false;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (sign !== s) return false;
  }
  return true;
}

function downscaleForVision(img: HTMLImageElement, maxDim = 960): string | null {
  const scale = Math.min(maxDim / img.naturalWidth, maxDim / img.naturalHeight, 1);
  const w = Math.max(64, Math.round(img.naturalWidth * scale));
  const h = Math.max(64, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', 0.82);
}

export async function detectDocumentCornersWithAI(
  img: HTMLImageElement,
  fallbackDataUrl?: string,
  opts?: { preferFastLocal?: boolean }
): Promise<{ corners: QuadCorners; source: 'ai' | 'local'; isFallback?: boolean }> {
  const local = detectDocumentCornersLocal(img);
  const localResult = () => ({
    corners: local.corners,
    source: 'local' as const,
    isFallback: local.isFallback,
  });

  if (opts?.preferFastLocal || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return localResult();
  }

  // If local multi-cue detector found very crisp document borders, avoid unnecessary network delay
  if (!local.isFallback && local.confidence >= 0.62) {
    return localResult();
  }

  try {
    const payloadImage = downscaleForVision(img) ?? fallbackDataUrl;
    if (!payloadImage) return localResult();

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3200);

    const res = await fetch(buildApiUrl('/api/detect-edges'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: payloadImage,
        mimeType: 'image/jpeg',
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      return localResult();
    }

    const data = (await res.json()) as {
      topLeft?: Point2D;
      topRight?: Point2D;
      bottomRight?: Point2D;
      bottomLeft?: Point2D;
      foundDocument?: boolean;
    };

    if (
      !data.topLeft ||
      !data.topRight ||
      !data.bottomRight ||
      !data.bottomLeft ||
      data.foundDocument === false
    ) {
      return localResult();
    }

    const ordered = orderCornersClockwise([
      data.topLeft,
      data.topRight,
      data.bottomRight,
      data.bottomLeft,
    ]);

    if (!isValidDocumentQuad(ordered)) {
      return localResult();
    }

    return { corners: ordered, source: 'ai', isFallback: false };
  } catch {
    return localResult();
  }
}
