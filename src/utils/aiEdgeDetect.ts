import { Point2D, QuadCorners } from '../types';
import { buildApiUrl } from '../config/apiBase';
import { autoDetectDocumentCorners } from './imageProcessing';

function clampCoord(val: number): number {
  if (!Number.isFinite(val)) return 0.5;
  return Math.max(0.005, Math.min(0.995, val));
}

function quadArea(pts: QuadCorners): number {
  let area = 0;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    area += pts[i].x * pts[j].y - pts[j].x * pts[i].y;
  }
  return Math.abs(area) * 0.5;
}

function orderQuadCorners(raw: [Point2D, Point2D, Point2D, Point2D]): QuadCorners {
  const clamped = raw.map((p) => ({ x: clampCoord(p.x), y: clampCoord(p.y) }));
  // Sort by sum (TL smallest, BR largest) and diff (TR vs BL)
  const bySum = [...clamped].sort((a, b) => a.x + a.y - (b.x + b.y));
  const tl = bySum[0];
  const br = bySum[3];
  const remaining = [bySum[1], bySum[2]].sort((a, b) => a.x - a.y - (b.x - b.y));
  const bl = remaining[0];
  const tr = remaining[1];
  return [tl, tr, br, bl];
}

function isValidDocumentQuad(pts: QuadCorners): boolean {
  const area = quadArea(pts);
  if (area < 0.04 || area > 0.995) return false;
  // Ensure top is above bottom and left is left of right
  const topWidth = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  const bottomWidth = Math.hypot(pts[2].x - pts[3].x, pts[2].y - pts[3].y);
  const leftHeight = Math.hypot(pts[3].x - pts[0].x, pts[3].y - pts[0].y);
  const rightHeight = Math.hypot(pts[2].x - pts[1].x, pts[2].y - pts[1].y);
  if (topWidth < 0.1 || bottomWidth < 0.1 || leftHeight < 0.1 || rightHeight < 0.1) {
    return false;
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
  fallbackDataUrl?: string
): Promise<{ corners: QuadCorners; source: 'ai' | 'local' }> {
  const localFallback = () => ({
    corners: autoDetectDocumentCorners(img),
    source: 'local' as const,
  });

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return localFallback();
  }

  try {
    const payloadImage = downscaleForVision(img) ?? fallbackDataUrl;
    if (!payloadImage) return localFallback();

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8500);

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
      return localFallback();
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
      return localFallback();
    }

    const ordered = orderQuadCorners([
      data.topLeft,
      data.topRight,
      data.bottomRight,
      data.bottomLeft,
    ]);

    if (!isValidDocumentQuad(ordered)) {
      return localFallback();
    }

    return { corners: ordered, source: 'ai' };
  } catch {
    return localFallback();
  }
}
