import { CardRole, EnhancementSettings, FilterPreset, Point2D, QuadCorners, ScannedPage } from '../types';

export const DEFAULT_CORNERS: QuadCorners = [
  { x: 0.06, y: 0.06 },
  { x: 0.94, y: 0.06 },
  { x: 0.94, y: 0.94 },
  { x: 0.06, y: 0.94 },
];

export const FULL_CORNERS: QuadCorners = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

export const DEFAULT_ENHANCEMENTS: EnhancementSettings = {
  filter: 'enhanced_color',
  shadowRemoval: 28,
  glareReduction: 15,
  brightness: 2,
  contrast: 6,
  sharpness: 22,
};

export const CARD_SAFE_ENHANCEMENTS: EnhancementSettings = {
  filter: 'original',
  shadowRemoval: 18,
  glareReduction: 10,
  brightness: 1,
  contrast: 4,
  sharpness: 20,
};

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function releaseCanvas(canvas: HTMLCanvasElement): void {
  try {
    canvas.width = 1;
    canvas.height = 1;
  } catch {
    // ignore
  }
}

/**
 * Safely reads an imported image File and normalizes huge phone photos
 * (e.g. 12–50MP / 5–15MB) down to a crisp JPEG data URL so multi-image imports
 * (10, 20, 50+ photos) do not exhaust Android WebView memory or IndexedDB quota.
 */
export async function readAndNormalizeImageFile(
  file: File,
  maxDim = 2000,
  quality = 0.86
): Promise<string> {
  const shouldKeepRaw = file.type === 'image/png' && file.size > 0 && file.size <= 350_000;
  if (shouldKeepRaw) {
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error ?? new Error('FileReader failed'));
      reader.readAsDataURL(file);
    });
  }

  let bitmap: ImageBitmap | null = null;
  let objectUrl: string | null = null;
  let canvas: HTMLCanvasElement | null = null;

  try {
    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      } catch {
        bitmap = await createImageBitmap(file);
      }
      const srcW = bitmap.width || 1;
      const srcH = bitmap.height || 1;
      const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
      const outW = Math.max(1, Math.round(srcW * scale));
      const outH = Math.max(1, Math.round(srcH * scale));
      canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outW, outH);
      ctx.drawImage(bitmap, 0, 0, outW, outH);
      return canvas.toDataURL('image/jpeg', quality);
    }

    objectUrl = URL.createObjectURL(file);
    const img = await loadImage(objectUrl);
    const srcW = img.naturalWidth || 1;
    const srcH = img.naturalHeight || 1;
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const outW = Math.max(1, Math.round(srcW * scale));
    const outH = Math.max(1, Math.round(srcH * scale));
    canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(img, 0, 0, outW, outH);
    return canvas.toDataURL('image/jpeg', quality);
  } catch {
    // Fallback to raw FileReader when bitmap/canvas decoding fails
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error ?? new Error('FileReader failed'));
      reader.readAsDataURL(file);
    });
  } finally {
    if (canvas) releaseCanvas(canvas);
    if (bitmap) {
      try {
        bitmap.close();
      } catch {
        // ignore
      }
    }
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

/**
 * Solves an 8x8 linear system using Gaussian elimination with partial pivoting
 * to map 4 destination points (u,v) -> 4 source points (x,y).
 */
function solveLinear8(A: number[][], b: number[]): number[] {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let maxRow = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(M[row][col]) > Math.abs(M[maxRow][col])) {
        maxRow = row;
      }
    }
    [M[col], M[maxRow]] = [M[maxRow], M[col]];

    const pivot = M[col][col];
    if (Math.abs(pivot) < 1e-10) continue;

    for (let j = col; j <= n; j++) {
      M[col][j] /= pivot;
    }

    for (let row = 0; row < n; row++) {
      if (row !== col) {
        const factor = M[row][col];
        for (let j = col; j <= n; j++) {
          M[row][j] -= factor * M[col][j];
        }
      }
    }
  }

  return M.map((row) => row[n]);
}

export function computeHomography(
  dstPts: [Point2D, Point2D, Point2D, Point2D],
  srcPts: [Point2D, Point2D, Point2D, Point2D]
): number[] {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const u = dstPts[i].x;
    const v = dstPts[i].y;
    const x = srcPts[i].x;
    const y = srcPts[i].y;

    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    b.push(x);

    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    b.push(y);
  }

  const h = solveLinear8(A, b);
  return [...h, 1];
}

function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function quadArea(pts: QuadCorners): number {
  let area = 0;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    area += pts[i].x * pts[j].y - pts[j].x * pts[i].y;
  }
  return Math.abs(area) * 0.5;
}

function intersectLines(
  a1: Point2D,
  a2: Point2D,
  b1: Point2D,
  b2: Point2D
): Point2D | null {
  const x1 = a1.x,
    y1 = a1.y;
  const x2 = a2.x,
    y2 = a2.y;
  const x3 = b1.x,
    y3 = b1.y;
  const x4 = b2.x,
    y4 = b2.y;

  const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
  if (Math.abs(denom) < 1e-6) return null;

  const px =
    ((x1 * y2 - y1 * x2) * (x3 - x4) - (x1 - x2) * (x3 * y4 - y3 * x4)) / denom;
  const py =
    ((x1 * y2 - y1 * x2) * (y3 - y4) - (y1 - y2) * (x3 * y4 - y3 * x4)) / denom;
  if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
  return { x: px, y: py };
}

function fitEdgeLine(points: Point2D[], horizontal: boolean): [Point2D, Point2D] | null {
  if (points.length < 4) return null;
  // Robust trimmed linear regression: x -> y for top/bottom edges, y -> x for left/right edges
  const coords = points.map((p) => (horizontal ? { u: p.x, v: p.y } : { u: p.y, v: p.x }));
  let sumU = 0,
    sumV = 0,
    sumUU = 0,
    sumUV = 0;
  const n = coords.length;
  for (const c of coords) {
    sumU += c.u;
    sumV += c.v;
    sumUU += c.u * c.u;
    sumUV += c.u * c.v;
  }
  const meanU = sumU / n;
  const meanV = sumV / n;
  const denom = sumUU - n * meanU * meanU;
  if (Math.abs(denom) < 1e-5) {
    return horizontal
      ? [
          { x: 0, y: meanV },
          { x: 100, y: meanV },
        ]
      : [
          { x: meanV, y: 0 },
          { x: meanV, y: 100 },
        ];
  }
  const slope = (sumUV - n * meanU * meanV) / denom;
  const intercept = meanV - slope * meanU;

  // One pass outlier rejection against residual median
  const residuals = coords.map((c) => Math.abs(c.v - (slope * c.u + intercept)));
  const sortedRes = [...residuals].sort((a, b) => a - b);
  const mad = Math.max(1.8, sortedRes[Math.floor(sortedRes.length * 0.65)] * 1.6);

  const inliers = coords.filter((_, idx) => residuals[idx] <= mad);
  const finalSet = inliers.length >= 4 ? inliers : coords;

  let fu = 0,
    fv = 0,
    fuu = 0,
    fuv = 0;
  for (const c of finalSet) {
    fu += c.u;
    fv += c.v;
    fuu += c.u * c.u;
    fuv += c.u * c.v;
  }
  const fn = finalSet.length;
  const fMeanU = fu / fn;
  const fMeanV = fv / fn;
  const fDenom = fuu - fn * fMeanU * fMeanU;
  const fSlope = Math.abs(fDenom) < 1e-5 ? 0 : (fuv - fn * fMeanU * fMeanV) / fDenom;
  const fIntercept = fMeanV - fSlope * fMeanU;

  if (horizontal) {
    return [
      { x: 0, y: fIntercept },
      { x: 100, y: fSlope * 100 + fIntercept },
    ];
  }
  return [
    { x: fIntercept, y: 0 },
    { x: fSlope * 100 + fIntercept, y: 100 },
  ];
}

function medianOf(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) * 0.5 : sorted[mid];
}

/**
 * Orders any 4 arbitrary corners deterministically clockwise starting from Top-Left:
 * [0: Top-Left, 1: Top-Right, 2: Bottom-Right, 3: Bottom-Left].
 */
export function orderCornersClockwise(
  raw: [Point2D, Point2D, Point2D, Point2D]
): QuadCorners {
  const pts = raw.map((p) => ({
    x: Number.isFinite(p.x) ? Math.max(0.004, Math.min(0.996, p.x)) : 0.5,
    y: Number.isFinite(p.y) ? Math.max(0.004, Math.min(0.996, p.y)) : 0.5,
  }));

  const cx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) * 0.25;
  const cy = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) * 0.25;

  // Sort clockwise in image space (+x right, +y down)
  const cw = [...pts].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx)
  );

  // Rotate cyclic order so vertex nearest to Top-Left (minimum x + y) becomes index 0
  let tlIdx = 0;
  let minSum = Infinity;
  for (let i = 0; i < 4; i++) {
    const s = cw[i].x + cw[i].y;
    if (s < minSum) {
      minSum = s;
      tlIdx = i;
    }
  }

  return [
    cw[tlIdx],
    cw[(tlIdx + 1) % 4],
    cw[(tlIdx + 2) % 4],
    cw[(tlIdx + 3) % 4],
  ];
}

function isConvexQuad(q: QuadCorners): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    const c = q[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-6) return false;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (sign !== s) return false;
  }
  return true;
}

function interiorCosMax(q: QuadCorners): number {
  let maxAbsCos = 0;
  for (let i = 0; i < 4; i++) {
    const prev = q[(i + 3) % 4];
    const curr = q[i];
    const next = q[(i + 1) % 4];
    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 < 0.08 || l2 < 0.08) return 1;
    const cos = Math.abs((v1x * v2x + v1y * v2y) / (l1 * l2));
    if (cos > maxAbsCos) maxAbsCos = cos;
  }
  return maxAbsCos;
}

function perpendicularDistance(pt: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return Math.hypot(pt.x - a.x, pt.y - a.y);
  return Math.abs(dy * pt.x - dx * pt.y + b.x * a.y - b.y * a.x) / len;
}

function rdpOpen(pts: Point2D[], epsilon: number): Point2D[] {
  if (pts.length <= 2) return pts;
  let maxDist = 0;
  let maxIdx = 0;
  const start = pts[0];
  const end = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) {
    const d = perpendicularDistance(pts[i], start, end);
    if (d > maxDist) {
      maxDist = d;
      maxIdx = i;
    }
  }
  if (maxDist > epsilon) {
    const left = rdpOpen(pts.slice(0, maxIdx + 1), epsilon);
    const right = rdpOpen(pts.slice(maxIdx), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [start, end];
}

function simplifyClosedContourToQuad(contour: Point2D[]): QuadCorners | null {
  if (contour.length < 16) return null;
  let perim = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < contour.length; i++) {
    const p = contour[i];
    const q = contour[(i + 1) % contour.length];
    perim += Math.hypot(q.x - p.x, q.y - p.y);
    cx += p.x;
    cy += p.y;
  }
  cx /= contour.length;
  cy /= contour.length;

  // Find point farthest from centroid as a stable split anchor
  let splitIdx = 0;
  let maxD = -1;
  for (let i = 0; i < contour.length; i++) {
    const d = (contour[i].x - cx) ** 2 + (contour[i].y - cy) ** 2;
    if (d > maxD) {
      maxD = d;
      splitIdx = i;
    }
  }

  const rotated = [...contour.slice(splitIdx), ...contour.slice(0, splitIdx), contour[splitIdx]];

  for (const frac of [0.02, 0.03, 0.042, 0.056, 0.075]) {
    const poly = rdpOpen(rotated, perim * frac);
    const unique = poly.slice(0, -1);
    if (unique.length === 4) {
      return orderCornersClockwise(unique as [Point2D, Point2D, Point2D, Point2D]);
    }
    if (unique.length >= 5 && unique.length <= 7) {
      // Pick 4 vertices forming the largest quadrilateral
      let bestArea = 0;
      let bestFour: [Point2D, Point2D, Point2D, Point2D] | null = null;
      const m = unique.length;
      for (let a = 0; a < m - 3; a++) {
        for (let b = a + 1; b < m - 2; b++) {
          for (let c = b + 1; c < m - 1; c++) {
            for (let d = c + 1; d < m; d++) {
              const q = orderCornersClockwise([unique[a], unique[b], unique[c], unique[d]]);
              if (!isConvexQuad(q)) continue;
              const area = quadArea(q);
              if (area > bestArea) {
                bestArea = area;
                bestFour = q;
              }
            }
          }
        }
      }
      if (bestFour) return bestFour;
    }
  }
  return null;
}

export interface EdgeDetectionResult {
  corners: QuadCorners;
  confidence: number;
  isFallback: boolean;
}

/**
 * Multi-cue Document & ID Card Edge Detector:
 * 1) Grayscale + contrast stretch + separable 5x5 Gaussian smoothing to suppress surface noise.
 * 2) Multi-channel (luminance + max-RGB) Sobel gradients + Non-Maximum Suppression (NMS) edges.
 * 3) Generates candidate quads via BOTH:
 *    (a) Foreground/background morphological region isolation + boundary contour tracing & RDP polygon approx
 *    (b) Orthogonal-family Hough line peak intersections on strong NMS edges (resilient to glare & partial edges)
 * 4) Scores every candidate by perpendicular Sobel edge support along all 4 sides + geometric sanity.
 * 5) Confidence Safety Gate: falls back to clean rectangular DEFAULT_CORNERS if no reliable quad exists.
 */
export function detectDocumentCornersLocal(
  img: HTMLImageElement | HTMLCanvasElement
): EdgeDetectionResult {
  const srcW = img instanceof HTMLCanvasElement ? img.width : img.naturalWidth;
  const srcH = img instanceof HTMLCanvasElement ? img.height : img.naturalHeight;
  const maxDim = 300;
  const scale = Math.min(maxDim / Math.max(1, srcW), maxDim / Math.max(1, srcH), 1);
  const w = Math.max(72, Math.round(srcW * scale));
  const h = Math.max(72, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { corners: DEFAULT_CORNERS, confidence: 0, isFallback: true };
  }

  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  const total = w * h;
  const rawR = new Float32Array(total);
  const rawG = new Float32Array(total);
  const rawB = new Float32Array(total);
  const rawGray = new Float32Array(total);

  // Histogram for fast 2%-98% contrast normalization
  const hist = new Uint32Array(256);
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    rawR[i] = r;
    rawG[i] = g;
    rawB[i] = b;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    rawGray[i] = lum;
    hist[Math.max(0, Math.min(255, lum | 0))]++;
  }

  let loLum = 0;
  let hiLum = 255;
  let acc = 0;
  const loTarget = total * 0.02;
  const hiTarget = total * 0.98;
  for (let b = 0; b < 256; b++) {
    acc += hist[b];
    if (acc >= loTarget) {
      loLum = b;
      break;
    }
  }
  acc = 0;
  for (let b = 0; b < 256; b++) {
    acc += hist[b];
    if (acc >= hiTarget) {
      hiLum = b;
      break;
    }
  }
  const lumRange = Math.max(24, hiLum - loLum);
  const normGray = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    normGray[i] = Math.max(0, Math.min(255, ((rawGray[i] - loLum) / lumRange) * 255));
  }

  // Separable 5x5 Gaussian smoothing [1, 4, 6, 4, 1]/16 to suppress table grain & noise
  const tmpBlur = new Float32Array(total);
  const gray = new Float32Array(total);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const xm2 = Math.max(0, x - 2);
      const xm1 = Math.max(0, x - 1);
      const xp1 = Math.min(w - 1, x + 1);
      const xp2 = Math.min(w - 1, x + 2);
      tmpBlur[row + x] =
        (normGray[row + xm2] +
          4 * normGray[row + xm1] +
          6 * normGray[row + x] +
          4 * normGray[row + xp1] +
          normGray[row + xp2]) /
        16;
    }
  }
  for (let y = 0; y < h; y++) {
    const ym2 = Math.max(0, y - 2) * w;
    const ym1 = Math.max(0, y - 1) * w;
    const y0 = y * w;
    const yp1 = Math.min(h - 1, y + 1) * w;
    const yp2 = Math.min(h - 1, y + 2) * w;
    for (let x = 0; x < w; x++) {
      gray[y0 + x] =
        (tmpBlur[ym2 + x] +
          4 * tmpBlur[ym1 + x] +
          6 * tmpBlur[y0 + x] +
          4 * tmpBlur[yp1 + x] +
          tmpBlur[yp2 + x]) /
        16;
    }
  }

  // Multi-channel Sobel gradient (Luminance + max RGB contrast)
  const gxSigned = new Float32Array(total);
  const gySigned = new Float32Array(total);
  const gradMag = new Float32Array(total);
  const magsSample: number[] = [];

  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const idx = y * w + x;
      const gxl =
        -gray[(y - 1) * w + (x - 1)] +
        gray[(y - 1) * w + (x + 1)] -
        2 * gray[y * w + (x - 1)] +
        2 * gray[y * w + (x + 1)] -
        gray[(y + 1) * w + (x - 1)] +
        gray[(y + 1) * w + (x + 1)];
      const gyl =
        -gray[(y - 1) * w + (x - 1)] -
        2 * gray[(y - 1) * w + x] -
        gray[(y - 1) * w + (x + 1)] +
        gray[(y + 1) * w + (x - 1)] +
        2 * gray[(y + 1) * w + x] +
        gray[(y + 1) * w + (x + 1)];

      // Chromatic gradient picks up colored ID cards/folders on gray/beige desks
      const cgx = Math.max(
        Math.abs(rawR[idx + 1] - rawR[idx - 1]),
        Math.abs(rawG[idx + 1] - rawG[idx - 1]),
        Math.abs(rawB[idx + 1] - rawB[idx - 1])
      ) * 1.4;
      const cgy = Math.max(
        Math.abs(rawR[idx + w] - rawR[idx - w]),
        Math.abs(rawG[idx + w] - rawG[idx - w]),
        Math.abs(rawB[idx + w] - rawB[idx - w])
      ) * 1.4;

      const ax = Math.max(Math.abs(gxl), cgx);
      const ay = Math.max(Math.abs(gyl), cgy);
      gxSigned[idx] = gxl;
      gySigned[idx] = gyl;
      const mag = Math.hypot(ax, ay);
      gradMag[idx] = mag;
      if ((x & 1) === 0 && (y & 1) === 0) {
        magsSample.push(mag);
      }
    }
  }

  magsSample.sort((a, b) => a - b);
  const p75Mag = magsSample[Math.floor(magsSample.length * 0.75)] || 35;
  const p90Mag = magsSample[Math.floor(magsSample.length * 0.9)] || 75;
  const highEdgeThresh = Math.max(58, Math.min(180, p90Mag * 0.85));
  const lowEdgeThresh = Math.max(26, Math.max(p75Mag * 0.75, highEdgeThresh * 0.42));

  // Non-Maximum Suppression (NMS) -> thin crisp 1px edge ridges
  const nmsMag = new Float32Array(total);
  const edgeStrong = new Uint8Array(total);
  const strongPoints: { x: number; y: number; gx: number; gy: number; mag: number }[] = [];

  for (let y = 3; y < h - 3; y++) {
    for (let x = 3; x < w - 3; x++) {
      const idx = y * w + x;
      const m = gradMag[idx];
      if (m < lowEdgeThresh) continue;

      let angle = (Math.atan2(gySigned[idx], gxSigned[idx]) * 180) / Math.PI;
      if (angle < 0) angle += 180;

      let m1 = 0;
      let m2 = 0;
      if (angle < 22.5 || angle >= 157.5) {
        m1 = gradMag[idx - 1];
        m2 = gradMag[idx + 1];
      } else if (angle < 67.5) {
        m1 = gradMag[(y - 1) * w + (x + 1)];
        m2 = gradMag[(y + 1) * w + (x - 1)];
      } else if (angle < 112.5) {
        m1 = gradMag[(y - 1) * w + x];
        m2 = gradMag[(y + 1) * w + x];
      } else {
        m1 = gradMag[(y - 1) * w + (x - 1)];
        m2 = gradMag[(y + 1) * w + (x + 1)];
      }

      if (m >= m1 && m >= m2) {
        nmsMag[idx] = m;
        if (m >= highEdgeThresh) {
          edgeStrong[idx] = 1;
          strongPoints.push({ x, y, gx: gxSigned[idx], gy: gySigned[idx], mag: m });
        }
      }
    }
  }

  // Hysteresis edge linking: promote weak NMS ridges adjacent to strong edges
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 3; y < h - 3; y++) {
      for (let x = 3; x < w - 3; x++) {
        const idx = y * w + x;
        if (edgeStrong[idx] || nmsMag[idx] < lowEdgeThresh) continue;
        if (
          edgeStrong[idx - 1] ||
          edgeStrong[idx + 1] ||
          edgeStrong[idx - w] ||
          edgeStrong[idx + w] ||
          edgeStrong[idx - w - 1] ||
          edgeStrong[idx - w + 1] ||
          edgeStrong[idx + w - 1] ||
          edgeStrong[idx + w + 1]
        ) {
          edgeStrong[idx] = 1;
        }
      }
    }
  }

  // Model outer 4px frame border vs center region to detect clean full-bleed white paper
  const bgRs: number[] = [];
  const bgGs: number[] = [];
  const bgBs: number[] = [];
  const bgLums: number[] = [];
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      if (x < 4 || x >= w - 4 || y < 4 || y >= h - 4) {
        const idx = y * w + x;
        bgRs.push(rawR[idx]);
        bgGs.push(rawG[idx]);
        bgBs.push(rawB[idx]);
        bgLums.push(rawGray[idx]);
      }
    }
  }
  const medBgR = medianOf(bgRs);
  const medBgG = medianOf(bgGs);
  const medBgB = medianOf(bgBs);
  const medBgLum = medianOf(bgLums);

  const cRs: number[] = [];
  const cGs: number[] = [];
  const cBs: number[] = [];
  const cLums: number[] = [];
  for (let y = Math.floor(h * 0.3); y < Math.floor(h * 0.7); y += 2) {
    for (let x = Math.floor(w * 0.3); x < Math.floor(w * 0.7); x += 2) {
      const idx = y * w + x;
      cRs.push(rawR[idx]);
      cGs.push(rawG[idx]);
      cBs.push(rawB[idx]);
      cLums.push(rawGray[idx]);
    }
  }
  const medCenterR = medianOf(cRs);
  const medCenterG = medianOf(cGs);
  const medCenterB = medianOf(cBs);
  const medCenterLum = medianOf(cLums);

  const centerBgColorDiff = Math.hypot(
    medCenterR - medBgR,
    medCenterG - medBgG,
    medCenterB - medBgB
  );
  const centerBgLumDiff = medCenterLum - medBgLum;

  // Helper to evaluate geometric sanity & true perpendicular edge gradient evidence for any quad (normalized 0..1)
  const scoreQuadCandidate = (
    rawQuad: [Point2D, Point2D, Point2D, Point2D]
  ): { quad: QuadCorners; score: number; avgCoverage: number } | null => {
    const q = orderCornersClockwise(rawQuad);
    if (!isConvexQuad(q)) return null;

    const area = quadArea(q);
    if (area < 0.09 || area > 0.975) return null;

    const topW = dist(q[0], q[1]);
    const rightH = dist(q[1], q[2]);
    const botW = dist(q[3], q[2]);
    const leftH = dist(q[0], q[3]);
    if (topW < 0.14 || botW < 0.14 || leftH < 0.14 || rightH < 0.14) return null;

    const widthRatio = Math.min(topW, botW) / Math.max(topW, botW);
    const heightRatio = Math.min(leftH, rightH) / Math.max(leftH, rightH);
    if (widthRatio < 0.42 || heightRatio < 0.42) return null;

    // Angles must be reasonably rectangular (approx 48..132 degrees)
    if (interiorCosMax(q) > 0.67) return null;

    // Sample perpendicular gradient support along all 4 sides in pixel space
    const sides: [Point2D, Point2D][] = [
      [q[0], q[1]],
      [q[1], q[2]],
      [q[2], q[3]],
      [q[3], q[0]],
    ];

    let minSideCov = 1;
    let totalCov = 0;
    let totalAlignStrength = 0;

    for (const [a, b] of sides) {
      const ax = a.x * w;
      const ay = a.y * h;
      const bx = b.x * w;
      const by = b.y * h;
      const dx = bx - ax;
      const dy = by - ay;
      const len = Math.hypot(dx, dy);
      if (len < 16) return null;
      const nx = -dy / len;
      const ny = dx / len;

      const samples = 28;
      let hits = 0;
      let sideStrength = 0;

      for (let s = 1; s < samples; s++) {
        const t = s / samples;
        const px = ax + dx * t;
        const py = ay + dy * t;
        let bestAlign = 0;
        for (let off = -3; off <= 3; off++) {
          const sx = Math.round(px + nx * off);
          const sy = Math.round(py + ny * off);
          if (sx < 2 || sx >= w - 2 || sy < 2 || sy >= h - 2) continue;
          const idx = sy * w + sx;
          // Combine raw directional gradient alignment + RGB magnitude
          const dirProj = Math.abs(gxSigned[idx] * nx + gySigned[idx] * ny);
          const support = Math.max(dirProj, gradMag[idx] * 0.72);
          if (support > bestAlign) bestAlign = support;
        }
        if (bestAlign >= Math.max(36, lowEdgeThresh * 0.9)) {
          hits++;
          sideStrength += Math.min(260, bestAlign) / 260;
        }
      }

      const cov = hits / (samples - 1);
      if (cov < minSideCov) minSideCov = cov;
      totalCov += cov;
      totalAlignStrength += sideStrength / (samples - 1);
    }

    const avgCov = totalCov * 0.25;
    const avgStrength = totalAlignStrength * 0.25;

    // Require strong edge evidence on at least 3 sides and some on the 4th
    if (avgCov < 0.28 || minSideCov < 0.14) return null;

    // Geometric regularization: favor balanced rectangles & central framing
    const rectRegularity = 0.65 + 0.35 * (widthRatio * heightRatio);
    const areaFactor = Math.min(1.08, 0.55 + area * 0.75);
    const qcx = (q[0].x + q[1].x + q[2].x + q[3].x) * 0.25;
    const qcy = (q[0].y + q[1].y + q[2].y + q[3].y) * 0.25;
    const centerBias = 1 - Math.hypot(qcx - 0.5, qcy - 0.5) * 0.35;

    const score = (avgCov * 0.52 + avgStrength * 0.48) * rectRegularity * areaFactor * centerBias * (0.75 + 0.25 * minSideCov);
    return { quad: q, score, avgCoverage: avgCov };
  };

  const candidates: [Point2D, Point2D, Point2D, Point2D][] = [];

  // =========================================================================
  // GENERATOR A: Center-Anchored Foreground Region -> Contour -> RDP & Edge-Line Fit
  // =========================================================================
  {
    const fgMask = new Uint8Array(total);
    const lumLiftThresh = Math.max(14, centerBgLumDiff * 0.4);
    const colorDiffThresh = Math.max(22, Math.min(50, centerBgColorDiff * 0.45));

    for (let y = 2; y < h - 2; y++) {
      for (let x = 2; x < w - 2; x++) {
        const idx = y * w + x;
        const lumDiff = gray[idx] - medBgLum;
        const colorDist = Math.hypot(rawR[idx] - medBgR, rawG[idx] - medBgG, rawB[idx] - medBgB);
        const isBright = centerBgLumDiff > 10 && lumDiff > lumLiftThresh;
        const isColored = centerBgColorDiff > 16 && colorDist > colorDiffThresh;
        const isEdge = edgeStrong[idx] === 1;
        if (isBright || isColored || isEdge) fgMask[idx] = 1;
      }
    }

    // Morphological open then close to eliminate speckles and bridge text along paper rim
    const opened = new Uint8Array(total);
    for (let y = 2; y < h - 2; y++) {
      for (let x = 2; x < w - 2; x++) {
        const idx = y * w + x;
        if (!fgMask[idx]) continue;
        let cnt = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (fgMask[(y + dy) * w + (x + dx)]) cnt++;
          }
        }
        if (cnt >= 5) opened[idx] = 1;
      }
    }

    const closed = new Uint8Array(total);
    for (let y = 2; y < h - 2; y++) {
      for (let x = 2; x < w - 2; x++) {
        const idx = y * w + x;
        if (opened[idx]) {
          closed[idx] = 1;
          continue;
        }
        let cnt = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (opened[(y + dy) * w + (x + dx)]) cnt++;
          }
        }
        if (cnt >= 5) closed[idx] = 1;
      }
    }

    const labels = new Int32Array(total);
    let bestLabel = 0;
    let bestCompScore = 0;
    let currentLabel = 0;
    const queue = new Int32Array(total);
    const cxMin = Math.floor(w * 0.25);
    const cxMax = Math.ceil(w * 0.75);
    const cyMin = Math.floor(h * 0.25);
    const cyMax = Math.ceil(h * 0.75);

    for (let y = 2; y < h - 2; y++) {
      for (let x = 2; x < w - 2; x++) {
        const startIdx = y * w + x;
        if (!closed[startIdx] || labels[startIdx] !== 0) continue;
        currentLabel++;
        let head = 0;
        let tail = 0;
        queue[tail++] = startIdx;
        labels[startIdx] = currentLabel;
        let compSize = 0;
        let centerHits = 0;

        while (head < tail) {
          const curr = queue[head++];
          compSize++;
          const cy = Math.floor(curr / w);
          const cx = curr - cy * w;
          if (cx >= cxMin && cx <= cxMax && cy >= cyMin && cy <= cyMax) centerHits++;

          const nbs = [curr - 1, curr + 1, curr - w, curr + w];
          for (let k = 0; k < 4; k++) {
            const nb = nbs[k];
            if (nb >= 0 && nb < total && closed[nb] && labels[nb] === 0) {
              labels[nb] = currentLabel;
              queue[tail++] = nb;
            }
          }
        }

        if (compSize >= total * 0.09 && centerHits > 0) {
          const score = compSize * (0.4 + centerHits / Math.max(1, compSize));
          if (score > bestCompScore) {
            bestCompScore = score;
            bestLabel = currentLabel;
          }
        }
      }
    }

    if (bestLabel !== 0) {
      let minX = w,
        maxX = 0,
        minY = h,
        maxY = 0;
      let sumX = 0,
        sumY = 0,
        cnt = 0;

      for (let y = 2; y < h - 2; y++) {
        for (let x = 2; x < w - 2; x++) {
          if (labels[y * w + x] === bestLabel) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
            sumX += x;
            sumY += y;
            cnt++;
          }
        }
      }

      if (cnt >= total * 0.09 && maxX - minX >= 24 && maxY - minY >= 24) {
        const snapGradY = (x: number, yApprox: number): number => {
          let bestY = yApprox;
          let bestG = Math.abs(gySigned[yApprox * w + x]);
          for (let yy = Math.max(2, yApprox - 4); yy <= Math.min(h - 3, yApprox + 4); yy++) {
            const g = Math.abs(gySigned[yy * w + x]);
            if (g > bestG * 1.15 && g > 44) {
              bestG = g;
              bestY = yy;
            }
          }
          return bestY;
        };
        const snapGradX = (xApprox: number, y: number): number => {
          let bestX = xApprox;
          let bestG = Math.abs(gxSigned[y * w + xApprox]);
          for (let xx = Math.max(2, xApprox - 4); xx <= Math.min(w - 3, xApprox + 4); xx++) {
            const g = Math.abs(gxSigned[y * w + xx]);
            if (g > bestG * 1.15 && g > 44) {
              bestG = g;
              bestX = xx;
            }
          }
          return bestX;
        };

        const topPts: Point2D[] = [];
        const botPts: Point2D[] = [];
        const leftPts: Point2D[] = [];
        const rightPts: Point2D[] = [];
        const xInset = Math.round((maxX - minX) * 0.12);
        const yInset = Math.round((maxY - minY) * 0.12);

        for (let x = minX + xInset; x <= maxX - xInset; x += 2) {
          for (let y = minY; y <= maxY; y++) {
            if (labels[y * w + x] === bestLabel) {
              topPts.push({ x, y: snapGradY(x, y) });
              break;
            }
          }
          for (let y = maxY; y >= minY; y--) {
            if (labels[y * w + x] === bestLabel) {
              botPts.push({ x, y: snapGradY(x, y) });
              break;
            }
          }
        }
        for (let y = minY + yInset; y <= maxY - yInset; y += 2) {
          for (let x = minX; x <= maxX; x++) {
            if (labels[y * w + x] === bestLabel) {
              leftPts.push({ x: snapGradX(x, y), y });
              break;
            }
          }
          for (let x = maxX; x >= minX; x--) {
            if (labels[y * w + x] === bestLabel) {
              rightPts.push({ x: snapGradX(x, y), y });
              break;
            }
          }
        }

        const topL = fitEdgeLine(topPts, true);
        const botL = fitEdgeLine(botPts, true);
        const leftL = fitEdgeLine(leftPts, false);
        const rightL = fitEdgeLine(rightPts, false);
        if (topL && botL && leftL && rightL) {
          const tl = intersectLines(topL[0], topL[1], leftL[0], leftL[1]);
          const tr = intersectLines(topL[0], topL[1], rightL[0], rightL[1]);
          const br = intersectLines(botL[0], botL[1], rightL[0], rightL[1]);
          const bl = intersectLines(botL[0], botL[1], leftL[0], leftL[1]);
          if (tl && tr && br && bl) {
            candidates.push([
              { x: tl.x / w, y: tl.y / h },
              { x: tr.x / w, y: tr.y / h },
              { x: br.x / w, y: br.y / h },
              { x: bl.x / w, y: bl.y / h },
            ]);
          }
        }

        // Also radial boundary polygon -> Douglas-Peucker for rotated/tilted docs
        const compCx = sumX / cnt;
        const compCy = sumY / cnt;
        const radialContour: Point2D[] = [];
        const maxRad = Math.hypot(w, h) * 0.7;
        for (let a = 0; a < 96; a++) {
          const theta = (a / 96) * Math.PI * 2;
          const cos = Math.cos(theta);
          const sin = Math.sin(theta);
          let hitX = -1;
          let hitY = -1;
          for (let r = maxRad; r >= 6; r -= 1.5) {
            const rx = Math.round(compCx + cos * r);
            const ry = Math.round(compCy + sin * r);
            if (rx >= 2 && rx < w - 2 && ry >= 2 && ry < h - 2 && labels[ry * w + rx] === bestLabel) {
              hitX = rx / w;
              hitY = ry / h;
              break;
            }
          }
          if (hitX >= 0) radialContour.push({ x: hitX, y: hitY });
        }
        const simplifiedQuad = simplifyClosedContourToQuad(radialContour);
        if (simplifiedQuad) {
          candidates.push(simplifiedQuad);
        }
      }
    }
  }

  // =========================================================================
  // GENERATOR B: Pure Gradient/Canny Closed-Edge Flood Fill -> Outer Quad Contour
  // (Works even on textured wood/marble desks where paper brightness ~= desk brightness!)
  // =========================================================================
  {
    const wall = new Uint8Array(total);
    for (let y = 3; y < h - 3; y++) {
      for (let x = 3; x < w - 3; x++) {
        const idx = y * w + x;
        if (edgeStrong[idx]) {
          // 1px dilation connects tiny corner gaps in edge walls
          wall[idx] = 1;
          wall[idx - 1] = 1;
          wall[idx + 1] = 1;
          wall[idx - w] = 1;
          wall[idx + w] = 1;
        }
      }
    }

    // Flood-fill outside background starting from outer image rim; anything blocked inside closed edges is candidate paper/card
    const outside = new Uint8Array(total);
    const bfs = new Int32Array(total);
    let qHead = 0;
    let qTail = 0;
    for (let x = 0; x < w; x++) {
      outside[x] = 1;
      bfs[qTail++] = x;
      const bIdx = (h - 1) * w + x;
      outside[bIdx] = 1;
      bfs[qTail++] = bIdx;
    }
    for (let y = 1; y < h - 1; y++) {
      const lIdx = y * w;
      outside[lIdx] = 1;
      bfs[qTail++] = lIdx;
      const rIdx = y * w + (w - 1);
      outside[rIdx] = 1;
      bfs[qTail++] = rIdx;
    }

    while (qHead < qTail) {
      const curr = bfs[qHead++];
      const cy = Math.floor(curr / w);
      const cx = curr - cy * w;
      if (cx > 0) {
        const nb = curr - 1;
        if (!outside[nb] && !wall[nb]) {
          outside[nb] = 1;
          bfs[qTail++] = nb;
        }
      }
      if (cx < w - 1) {
        const nb = curr + 1;
        if (!outside[nb] && !wall[nb]) {
          outside[nb] = 1;
          bfs[qTail++] = nb;
        }
      }
      if (cy > 0) {
        const nb = curr - w;
        if (!outside[nb] && !wall[nb]) {
          outside[nb] = 1;
          bfs[qTail++] = nb;
        }
      }
      if (cy < h - 1) {
        const nb = curr + w;
        if (!outside[nb] && !wall[nb]) {
          outside[nb] = 1;
          bfs[qTail++] = nb;
        }
      }
    }

    // Largest interior closed region containing center
    let sumX = 0,
      sumY = 0,
      insideCnt = 0;
    for (let y = 4; y < h - 4; y++) {
      for (let x = 4; x < w - 4; x++) {
        if (!outside[y * w + x]) {
          sumX += x;
          sumY += y;
          insideCnt++;
        }
      }
    }

    if (insideCnt >= total * 0.09 && insideCnt <= total * 0.94) {
      const iCx = sumX / insideCnt;
      const iCy = sumY / insideCnt;
      const radialContour: Point2D[] = [];
      const maxRad = Math.hypot(w, h) * 0.7;
      for (let a = 0; a < 96; a++) {
        const theta = (a / 96) * Math.PI * 2;
        const cos = Math.cos(theta);
        const sin = Math.sin(theta);
        for (let r = maxRad; r >= 6; r -= 1.5) {
          const rx = Math.round(iCx + cos * r);
          const ry = Math.round(iCy + sin * r);
          if (rx >= 2 && rx < w - 2 && ry >= 2 && ry < h - 2 && !outside[ry * w + rx]) {
            radialContour.push({ x: rx / w, y: ry / h });
            break;
          }
        }
      }
      const simplifiedQuad = simplifyClosedContourToQuad(radialContour);
      if (simplifiedQuad) {
        candidates.push(simplifiedQuad);
      }
    }
  }

  // =========================================================================
  // GENERATOR C: Orthogonal Hough Line Pair Finder on NMS Strong Edges
  // (Resilient to clipped corners, shadows across one edge, or low color contrast!)
  // =========================================================================
  if (strongPoints.length >= 24) {
    const thetaSteps = 90; // 2-degree angular resolution across [0, 180)
    const diag = Math.ceil(Math.hypot(w, h));
    const rhoSize = diag * 2 + 1;
    const accum = new Float32Array(thetaSteps * rhoSize);

    const cosTable = new Float32Array(thetaSteps);
    const sinTable = new Float32Array(thetaSteps);
    for (let t = 0; t < thetaSteps; t++) {
      const rad = (t * Math.PI) / thetaSteps;
      cosTable[t] = Math.cos(rad);
      sinTable[t] = Math.sin(rad);
    }

    // Subsample if huge, weight by gradient orientation consistency
    const stride = Math.max(1, Math.floor(strongPoints.length / 2600));
    for (let i = 0; i < strongPoints.length; i += stride) {
      const pt = strongPoints[i];
      // Edge tangent is perpendicular to gradient; normal matches gradient angle
      let gAng = Math.atan2(pt.gy, pt.gx);
      if (gAng < 0) gAng += Math.PI;
      if (gAng >= Math.PI) gAng -= Math.PI;
      const gBin = Math.round((gAng / Math.PI) * thetaSteps) % thetaSteps;

      // Vote within +/- 14 degrees (7 bins) around gradient normal for ultra-clean peaks
      for (let dt = -7; dt <= 7; dt++) {
        const t = (gBin + dt + thetaSteps) % thetaSteps;
        const rho = Math.round(pt.x * cosTable[t] + pt.y * sinTable[t]) + diag;
        if (rho >= 0 && rho < rhoSize) {
          accum[t * rhoSize + rho] += 1;
        }
      }
    }

    interface HoughLine {
      thetaIdx: number;
      rad: number;
      rho: number; // signed pixel offset from origin
      votes: number;
    }

    // Extract suppressed local peak lines (minimum separation 8 degrees & 12px)
    const peaks: HoughLine[] = [];
    for (let t = 0; t < thetaSteps; t++) {
      for (let r = 2; r < rhoSize - 2; r++) {
        const v = accum[t * rhoSize + r];
        if (v < 10) continue;
        // 3x5 local maximum check
        let isMax = true;
        for (let dt = -2; dt <= 2 && isMax; dt++) {
          const tt = (t + dt + thetaSteps) % thetaSteps;
          for (let dr = -4; dr <= 4; dr++) {
            const rr = r + dr;
            if (rr >= 0 && rr < rhoSize && accum[tt * rhoSize + rr] > v) {
              isMax = false;
              break;
            }
          }
        }
        if (isMax) {
          peaks.push({
            thetaIdx: t,
            rad: (t * Math.PI) / thetaSteps,
            rho: r - diag,
            votes: v,
          });
        }
      }
    }

    peaks.sort((a, b) => b.votes - a.votes);
    const topPeaks = peaks.slice(0, 26);

    const lineToSegment = (ln: HoughLine): [Point2D, Point2D] => {
      const c = Math.cos(ln.rad);
      const s = Math.sin(ln.rad);
      const x0 = c * ln.rho;
      const y0 = s * ln.rho;
      return [
        { x: x0 + 1000 * -s, y: y0 + 1000 * c },
        { x: x0 - 1000 * -s, y: y0 - 1000 * c },
      ];
    };

    // Group near-horizontal (~90 deg normal, i.e., |sin| > 0.6) vs near-vertical (~0 deg normal, |cos| > 0.6)
    const hLines = topPeaks.filter((l) => Math.abs(Math.sin(l.rad)) >= 0.68).slice(0, 8);
    const vLines = topPeaks.filter((l) => Math.abs(Math.cos(l.rad)) >= 0.68).slice(0, 8);

    const midY = h * 0.5;
    const midX = w * 0.5;
    const topGroup = hLines.filter((l) => {
      const yAtMid = (l.rho - midX * Math.cos(l.rad)) / Math.sin(l.rad);
      return yAtMid >= 1 && yAtMid < midY * 0.92;
    }).slice(0, 4);
    const botGroup = hLines.filter((l) => {
      const yAtMid = (l.rho - midX * Math.cos(l.rad)) / Math.sin(l.rad);
      return yAtMid > midY * 1.08 && yAtMid <= h - 1;
    }).slice(0, 4);
    const leftGroup = vLines.filter((l) => {
      const xAtMid = (l.rho - midY * Math.sin(l.rad)) / Math.cos(l.rad);
      return xAtMid >= 1 && xAtMid < midX * 0.92;
    }).slice(0, 4);
    const rightGroup = vLines.filter((l) => {
      const xAtMid = (l.rho - midY * Math.sin(l.rad)) / Math.cos(l.rad);
      return xAtMid > midX * 1.08 && xAtMid <= w - 1;
    }).slice(0, 4);

    for (const tlLine of topGroup) {
      const sT = lineToSegment(tlLine);
      for (const blLine of botGroup) {
        const sB = lineToSegment(blLine);
        for (const llLine of leftGroup) {
          const sL = lineToSegment(llLine);
          for (const rlLine of rightGroup) {
            const sR = lineToSegment(rlLine);
            const cTL = intersectLines(sT[0], sT[1], sL[0], sL[1]);
            const cTR = intersectLines(sT[0], sT[1], sR[0], sR[1]);
            const cBR = intersectLines(sB[0], sB[1], sR[0], sR[1]);
            const cBL = intersectLines(sB[0], sB[1], sL[0], sL[1]);
            if (!cTL || !cTR || !cBR || !cBL) continue;
            candidates.push([
              { x: cTL.x / w, y: cTL.y / h },
              { x: cTR.x / w, y: cTR.y / h },
              { x: cBR.x / w, y: cBR.y / h },
              { x: cBL.x / w, y: cBL.y / h },
            ]);
          }
        }
      }
    }
  }

  // Score all generated candidates objectively against Sobel edge support + geometric sanity
  let bestCandidate: { quad: QuadCorners; score: number; avgCoverage: number } | null = null;
  for (const cand of candidates) {
    const res = scoreQuadCandidate(cand);
    if (res && (!bestCandidate || res.score > bestCandidate.score)) {
      bestCandidate = res;
    }
  }

  const trimInward = (quad: QuadCorners, inset = 0.003): QuadCorners => {
    const cx = (quad[0].x + quad[1].x + quad[2].x + quad[3].x) * 0.25;
    const cy = (quad[0].y + quad[1].y + quad[2].y + quad[3].y) * 0.25;
    return quad.map((pt) => {
      const dx = cx - pt.x;
      const dy = cy - pt.y;
      const len = Math.hypot(dx, dy) || 1;
      return {
        x: Math.max(0.004, Math.min(0.996, pt.x + (dx / len) * inset)),
        y: Math.max(0.004, Math.min(0.996, pt.y + (dy / len) * inset)),
      };
    }) as QuadCorners;
  };

  // Confidence Safety Gate ("حد أمان"):
  // 1) If a confident quad was found, return it cleanly trimmed slightly inward
  if (bestCandidate && bestCandidate.score >= 0.24 && bestCandidate.avgCoverage >= 0.34) {
    return {
      corners: trimInward(bestCandidate.quad, 0.003),
      confidence: Math.min(1, bestCandidate.score),
      isFallback: false,
    };
  }

  // 2) If clean white paper already fills virtually the whole frame border-to-border
  if (medBgLum > 196 && centerBgColorDiff < 24 && Math.abs(centerBgLumDiff) < 20) {
    return {
      corners: [
        { x: 0.015, y: 0.015 },
        { x: 0.985, y: 0.015 },
        { x: 0.985, y: 0.985 },
        { x: 0.015, y: 0.985 },
      ],
      confidence: 0.72,
      isFallback: false,
    };
  }

  // 3) Safety Fallback: Unclear or low-contrast edges -> return symmetric rectangular frame
  return {
    corners: DEFAULT_CORNERS,
    confidence: bestCandidate?.score ?? 0,
    isFallback: true,
  };
}

export function autoDetectDocumentCorners(
  img: HTMLImageElement | HTMLCanvasElement
): QuadCorners {
  return detectDocumentCornersLocal(img).corners;
}

/**
 * Inspects color richness inside the cropped region to choose Document vs Card/Photo auto-enhancement profile
 * so colored ID cards, stamps, and personal photos retain rich colors without getting washed out.
 */
export function detectDocumentProfile(
  img: HTMLImageElement | HTMLCanvasElement,
  corners: QuadCorners,
  cardRole: CardRole = 'none'
): 'document' | 'card' {
  if (cardRole !== 'none') return 'card';

  const w = 80;
  const h = 80;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return 'document';

  const minX = Math.max(0, Math.min(...corners.map((c) => c.x)));
  const maxX = Math.min(1, Math.max(...corners.map((c) => c.x)));
  const minY = Math.max(0, Math.min(...corners.map((c) => c.y)));
  const maxY = Math.min(1, Math.max(...corners.map((c) => c.y)));

  const srcW = img instanceof HTMLCanvasElement ? img.width : img.naturalWidth;
  const srcH = img instanceof HTMLCanvasElement ? img.height : img.naturalHeight;
  const sx = Math.round(minX * srcW);
  const sy = Math.round(minY * srcH);
  const sw = Math.max(8, Math.round((maxX - minX) * srcW));
  const sh = Math.max(8, Math.round((maxY - minY) * srcH));

  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  let colorfulPixels = 0;
  let midtonePixels = 0;
  const total = w * h;

  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC - minC;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (sat > 26 && lum < 232 && lum > 30) colorfulPixels++;
    if (lum > 70 && lum < 200) midtonePixels++;
  }

  const colorfulRatio = colorfulPixels / total;
  const midtoneRatio = midtonePixels / total;
  // ID cards, passports, and colorful certificates have >= 18% saturated pixels or dense colored midtones
  if (colorfulRatio > 0.18 || (colorfulRatio > 0.11 && midtoneRatio > 0.35)) {
    return 'card';
  }
  return 'document';
}

export interface SmartEnhancementResult {
  enhancements: EnhancementSettings;
  profile: 'document' | 'card';
  metrics: {
    darkShadowPercent: number;
    illuminationSpread: number;
    medianBrightness: number;
    glarePercent: number;
  };
}

export function buildSmartAutoEnhancements(profile: 'document' | 'card'): EnhancementSettings {
  return profile === 'card' ? { ...CARD_SAFE_ENHANCEMENTS } : { ...DEFAULT_ENHANCEMENTS };
}

function clampNum(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function percentileFromSorted(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = clampNum(q, 0, 1) * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(sorted.length - 1, lo + 1);
  const frac = pos - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

/**
 * Inspects the active document crop's luminance distribution, uneven illumination spread,
 * dark cast shadows, and glare to compute tailored brightness, contrast, and shadow removal.
 */
export function analyzeSmartDocumentEnhancements(
  img: HTMLImageElement,
  corners: QuadCorners,
  profile: 'document' | 'card',
  options?: { mode?: 'auto' | 'enhance'; preserveFilter?: FilterPreset }
): SmartEnhancementResult {
  const sampleCanvas = warpPerspective(img, corners, 240);
  const w = sampleCanvas.width;
  const h = sampleCanvas.height;
  const ctx = sampleCanvas.getContext('2d');

  if (!ctx || w < 8 || h < 8) {
    return {
      enhancements: buildSmartAutoEnhancements(profile),
      profile,
      metrics: {
        darkShadowPercent: 0,
        illuminationSpread: 0,
        medianBrightness: 180,
        glarePercent: 0,
      },
    };
  }

  const { data } = ctx.getImageData(0, 0, w, h);
  const pixelLums: number[] = [];
  let glarePixels = 0;
  const totalPixels = w * h;

  for (let i = 0; i < totalPixels; i++) {
    const p = i * 4;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    pixelLums.push(lum);
    const sat = Math.max(r, g, b) - Math.min(r, g, b);
    if (lum > 246 && sat < 24) {
      glarePixels++;
    }
  }

  // Estimate local paper brightness across a 12x16 block grid
  const gw = 12;
  const gh = 16;
  const blockPaperLums: number[] = [];

  for (let gy = 0; gy < gh; gy++) {
    const y0 = Math.floor((gy * h) / gh);
    const y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * h) / gh));
    for (let gx = 0; gx < gw; gx++) {
      const x0 = Math.floor((gx * w) / gw);
      const x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * w) / gw));
      const cellLums: number[] = [];
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          cellLums.push(pixelLums[y * w + x]);
        }
      }
      cellLums.sort((a, b) => a - b);
      blockPaperLums.push(percentileFromSorted(cellLums, 0.88));
    }
  }

  pixelLums.sort((a, b) => a - b);
  const sortedBlocks = [...blockPaperLums].sort((a, b) => a - b);

  const p15Lum = percentileFromSorted(pixelLums, 0.15);
  const p50Lum = percentileFromSorted(pixelLums, 0.5);
  const p70Lum = percentileFromSorted(pixelLums, 0.7);
  const p90Lum = percentileFromSorted(pixelLums, 0.9);

  const blockP10 = percentileFromSorted(sortedBlocks, 0.1);
  const blockP90 = percentileFromSorted(sortedBlocks, 0.9);
  const brightPaperLum = Math.max(120, blockP90);
  const illuminationSpread = Math.max(0, blockP90 - blockP10);

  let darkShadowBlocks = 0;
  let deepShadowBlocks = 0;
  for (const bl of blockPaperLums) {
    if (bl < brightPaperLum * 0.82 || bl < 162) {
      darkShadowBlocks++;
    }
    if (bl < brightPaperLum * 0.62 || bl < 118) {
      deepShadowBlocks++;
    }
  }

  const darkShadowFraction = darkShadowBlocks / Math.max(1, blockPaperLums.length);
  const deepShadowFraction = deepShadowBlocks / Math.max(1, blockPaperLums.length);
  const glareFraction = glarePixels / Math.max(1, totalPixels);
  const contrastSpan = Math.max(20, p90Lum - p15Lum);

  const isEnhanceMode = options?.mode === 'enhance';
  const preservedFilter = options?.preserveFilter;

  let filter: FilterPreset = 'original';
  if (preservedFilter === 'grayscale' || preservedFilter === 'bw_contrast') {
    filter = preservedFilter;
  } else if (isEnhanceMode && profile === 'document') {
    // Magic Color sharpens faded ink and whitens uneven shadowed backgrounds on paper documents
    filter = 'enhanced_color';
  }

  let shadowRemoval: number;
  let glareReduction: number;
  let brightness: number;
  let contrast: number;
  let sharpness: number;

  if (profile === 'card') {
    const rawShadow =
      42 +
      darkShadowFraction * 54 +
      deepShadowFraction * 30 +
      (illuminationSpread / 115) * 26 +
      (isEnhanceMode ? 12 : 0);
    shadowRemoval = Math.round(clampNum(rawShadow, 40, 88));
    glareReduction = Math.round(clampNum(22 + glareFraction * 205 + (isEnhanceMode ? 8 : 0), 18, 70));

    // Gentle exposure correction that keeps ID portraits natural
    const targetMid = 192;
    const lumDelta = (targetMid - p70Lum) * 0.17;
    brightness = Math.round(clampNum(lumDelta + (isEnhanceMode ? 3 : 0) - glareFraction * 28, -8, 22));
    contrast = Math.round(
      clampNum(
        8 + Math.max(0, 150 - contrastSpan) * 0.16 + darkShadowFraction * 9 + (isEnhanceMode ? 4 : 0),
        8,
        24
      )
    );
    sharpness = isEnhanceMode ? 32 : 26;
  } else {
    const hasModerateOrHeavyShadow =
      deepShadowFraction > 0.06 || darkShadowFraction > 0.14 || illuminationSpread > 36;

    const rawShadow =
      (hasModerateOrHeavyShadow ? 72 : 62) +
      darkShadowFraction * 36 +
      deepShadowFraction * 30 +
      (illuminationSpread / 125) * 22 +
      (isEnhanceMode ? 12 : 0);
    shadowRemoval = Math.round(clampNum(rawShadow, isEnhanceMode ? 76 : 60, 96));

    glareReduction = Math.round(
      clampNum(20 + glareFraction * 210 + (isEnhanceMode ? 8 : 0), 18, 68)
    );

    // Since strong shadow removal lifts dark areas toward local white,
    // compensate global brightness carefully based on overall dimness & highlight headroom
    const dimnessBoost = Math.max(0, 214 - p70Lum) * 0.14;
    const medianLift = Math.max(0, 185 - p50Lum) * 0.08;
    const glarePullback = glareFraction > 0.08 ? -Math.min(10, (glareFraction - 0.08) * 65) : 0;
    const overBrightPullback = p50Lum > 234 ? -4 : 0;

    brightness = Math.round(
      clampNum(
        2 + dimnessBoost + medianLift + glarePullback + overBrightPullback + (isEnhanceMode ? 4 : 0),
        -10,
        26
      )
    );

    const lowContrastBoost = Math.max(0, 155 - contrastSpan) * 0.18;
    const shadowHazeBoost = darkShadowFraction * 12 + deepShadowFraction * 10;
    contrast = Math.round(
      clampNum(10 + lowContrastBoost + shadowHazeBoost + (isEnhanceMode ? 6 : 0), 8, 30)
    );

    sharpness = Math.round(
      clampNum(26 + Math.max(0, 140 - contrastSpan) * 0.08 + (isEnhanceMode ? 6 : 0), 24, 40)
    );
  }

  return {
    enhancements: {
      filter,
      shadowRemoval,
      glareReduction,
      brightness,
      contrast,
      sharpness,
    },
    profile,
    metrics: {
      darkShadowPercent: Math.round(darkShadowFraction * 100),
      illuminationSpread: Math.round(illuminationSpread),
      medianBrightness: Math.round(p50Lum),
      glarePercent: Math.round(glareFraction * 100),
    },
  };
}

export async function smartEnhanceScannedPage(
  page: ScannedPage,
  options?: { mode?: 'auto' | 'enhance'; preserveFilter?: boolean }
): Promise<SmartEnhancementResult> {
  const img = await loadImage(page.originalDataUrl);
  const profile = detectDocumentProfile(img, page.corners, page.cardRole);
  return analyzeSmartDocumentEnhancements(img, page.corners, profile, {
    mode: options?.mode ?? 'enhance',
    preserveFilter: options?.preserveFilter ? page.enhancements.filter : undefined,
  });
}

function isFullFrame(corners: QuadCorners): boolean {
  const eps = 0.005;
  return (
    Math.abs(corners[0].x) < eps &&
    Math.abs(corners[0].y) < eps &&
    Math.abs(corners[1].x - 1) < eps &&
    Math.abs(corners[1].y) < eps &&
    Math.abs(corners[2].x - 1) < eps &&
    Math.abs(corners[2].y - 1) < eps &&
    Math.abs(corners[3].x) < eps &&
    Math.abs(corners[3].y - 1) < eps
  );
}

/**
 * Estimates true physical width/height aspect ratio of a perspective-foreshortened rectangle
 * using Zhang/Hartley focal-length recovery from the 4 corners around the image principal center.
 */
function estimateRectifiedAspectRatio(
  srcPts: [Point2D, Point2D, Point2D, Point2D],
  imgW: number,
  imgH: number
): number | null {
  const cx = imgW * 0.5;
  const cy = imgH * 0.5;

  const p0 = { x: srcPts[0].x - cx, y: srcPts[0].y - cy }; // TL (m1)
  const p1 = { x: srcPts[1].x - cx, y: srcPts[1].y - cy }; // TR (m2)
  const p2 = { x: srcPts[2].x - cx, y: srcPts[2].y - cy }; // BR (m4)
  const p3 = { x: srcPts[3].x - cx, y: srcPts[3].y - cy }; // BL (m3)

  const denomK2 =
    (p3.x - p2.x) * p1.y - (p3.y - p2.y) * p1.x + (p3.y * p2.x - p3.x * p2.y);
  const k2 =
    Math.abs(denomK2) < 1e-6
      ? 1
      : ((p0.x - p2.x) * p1.y - (p0.y - p2.y) * p1.x + (p0.y * p2.x - p0.x * p2.y)) /
        denomK2;

  const denomK3 =
    (p2.x - p1.x) * p3.y - (p2.y - p1.y) * p3.x + (p2.y * p1.x - p2.x * p1.y);
  const k3 =
    Math.abs(denomK3) < 1e-6
      ? 1
      : ((p0.x - p1.x) * p3.y - (p0.y - p1.y) * p3.x + (p0.y * p1.x - p0.x * p1.y)) /
        denomK3;

  // Approximate planar ratio when perspective tilt is moderate
  const n2x = k2 * p1.x - p0.x;
  const n2y = k2 * p1.y - p0.y;
  const n3x = k3 * p3.x - p0.x;
  const n3y = k3 * p3.y - p0.y;

  const denom = (k2 - 1) * (k3 - 1);
  if (Math.abs(denom) < 0.015) return null;

  const fSq = -(n2x * n3x + n2y * n3y) / denom;
  if (!Number.isFinite(fSq) || fSq <= imgW * imgW * 0.08 || fSq > imgW * imgW * 25) {
    return null;
  }

  const wLen = Math.sqrt(n2x * n2x + n2y * n2y + (k2 - 1) * (k2 - 1) * fSq);
  const hLen = Math.sqrt(n3x * n3x + n3y * n3y + (k3 - 1) * (k3 - 1) * fSq);
  if (!Number.isFinite(wLen) || !Number.isFinite(hLen) || hLen < 1) return null;

  const ratio = wLen / hLen;
  if (ratio < 0.32 || ratio > 3.2) return null;
  return ratio;
}

/**
 * Warps source image from 4 normalized quad corners to a flat rectangular canvas.
 */
function warpPerspective(
  img: HTMLImageElement,
  rawCorners: QuadCorners,
  maxDim = 1500
): HTMLCanvasElement {
  const corners = orderCornersClockwise(rawCorners);
  const sw = img.naturalWidth;
  const sh = img.naturalHeight;

  if (isFullFrame(corners)) {
    const scale = Math.min(maxDim / sw, maxDim / sh, 1);
    const cw = Math.max(1, Math.round(sw * scale));
    const ch = Math.max(1, Math.round(sh * scale));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0, cw, ch);
    return canvas;
  }

  const srcPts: [Point2D, Point2D, Point2D, Point2D] = [
    { x: corners[0].x * sw, y: corners[0].y * sh },
    { x: corners[1].x * sw, y: corners[1].y * sh },
    { x: corners[2].x * sw, y: corners[2].y * sh },
    { x: corners[3].x * sw, y: corners[3].y * sh },
  ];

  const topW = dist(srcPts[0], srcPts[1]);
  const botW = dist(srcPts[3], srcPts[2]);
  const leftH = dist(srcPts[0], srcPts[3]);
  const rightH = dist(srcPts[1], srcPts[2]);

  const rawW = Math.max(20, Math.round(Math.max(topW, botW)));
  const rawH = Math.max(20, Math.round(Math.max(leftH, rightH)));

  const recoveredRatio = estimateRectifiedAspectRatio(srcPts, sw, sh);
  let outW = rawW;
  let outH = rawH;
  if (recoveredRatio) {
    const rawRatio = rawW / rawH;
    const ratioDelta = recoveredRatio / rawRatio;
    if (ratioDelta > 0.72 && ratioDelta < 1.38) {
      if (recoveredRatio >= rawRatio) {
        outH = Math.max(20, Math.round(rawW / recoveredRatio));
      } else {
        outW = Math.max(20, Math.round(rawH * recoveredRatio));
      }
    }
  }

  const scale = Math.min(maxDim / outW, maxDim / outH, 1);
  outW = Math.max(20, Math.round(outW * scale));
  outH = Math.max(20, Math.round(outH * scale));

  // Scale source image proportionally to target output for fast, high-clarity sampling
  const sampleMax = Math.max(maxDim + 240, 1200);
  const srcScale = Math.min(sampleMax / sw, sampleMax / sh, 1);
  const sampleW = Math.max(1, Math.round(sw * srcScale));
  const sampleH = Math.max(1, Math.round(sh * srcScale));

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = sampleW;
  srcCanvas.height = sampleH;
  const srcCtx = srcCanvas.getContext('2d')!;
  srcCtx.drawImage(img, 0, 0, sampleW, sampleH);
  const srcData = srcCtx.getImageData(0, 0, sampleW, sampleH).data;
  releaseCanvas(srcCanvas);

  const scaledSrcPts: [Point2D, Point2D, Point2D, Point2D] = [
    { x: corners[0].x * sampleW, y: corners[0].y * sampleH },
    { x: corners[1].x * sampleW, y: corners[1].y * sampleH },
    { x: corners[2].x * sampleW, y: corners[2].y * sampleH },
    { x: corners[3].x * sampleW, y: corners[3].y * sampleH },
  ];

  const dstPts: [Point2D, Point2D, Point2D, Point2D] = [
    { x: 0, y: 0 },
    { x: outW - 1, y: 0 },
    { x: outW - 1, y: outH - 1 },
    { x: 0, y: outH - 1 },
  ];

  const H = computeHomography(dstPts, scaledSrcPts);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d')!;
  const outImage = outCtx.createImageData(outW, outH);
  const outData = outImage.data;

  const h0 = H[0],
    h1 = H[1],
    h2 = H[2];
  const h3 = H[3],
    h4 = H[4],
    h5 = H[5];
  const h6 = H[6],
    h7 = H[7],
    h8 = H[8];

  for (let v = 0; v < outH; v++) {
    const v1 = h1 * v + h2;
    const v4 = h4 * v + h5;
    const v7 = h7 * v + h8;
    for (let u = 0; u < outW; u++) {
      const denom = h6 * u + v7;
      const sx = (h0 * u + v1) / denom;
      const sy = (h3 * u + v4) / denom;

      const x0 = sx | 0;
      const y0 = sy | 0;
      const dx = sx - x0;
      const dy = sy - y0;

      const cx0 = x0 < 0 ? 0 : x0 >= sampleW ? sampleW - 1 : x0;
      const cx1 = x0 + 1 >= sampleW ? sampleW - 1 : x0 + 1 < 0 ? 0 : x0 + 1;
      const cy0 = y0 < 0 ? 0 : y0 >= sampleH ? sampleH - 1 : y0;
      const cy1 = y0 + 1 >= sampleH ? sampleH - 1 : y0 + 1 < 0 ? 0 : y0 + 1;

      const i00 = (cy0 * sampleW + cx0) * 4;
      const i10 = (cy0 * sampleW + cx1) * 4;
      const i01 = (cy1 * sampleW + cx0) * 4;
      const i11 = (cy1 * sampleW + cx1) * 4;

      const invDx = 1 - dx;
      const invDy = 1 - dy;
      const w00 = invDx * invDy;
      const w10 = dx * invDy;
      const w01 = invDx * dy;
      const w11 = dx * dy;

      const outIdx = (v * outW + u) * 4;
      outData[outIdx] =
        srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11;
      outData[outIdx + 1] =
        srcData[i00 + 1] * w00 +
        srcData[i10 + 1] * w10 +
        srcData[i01 + 1] * w01 +
        srcData[i11 + 1] * w11;
      outData[outIdx + 2] =
        srcData[i00 + 2] * w00 +
        srcData[i10 + 2] * w10 +
        srcData[i01 + 2] * w01 +
        srcData[i11 + 2] * w11;
      outData[outIdx + 3] = 255;
    }
  }

  outCtx.putImageData(outImage, 0, 0);
  return outCanvas;
}

function rotateCanvas(canvas: HTMLCanvasElement, rotation: 0 | 90 | 180 | 270): HTMLCanvasElement {
  if (rotation === 0) return canvas;
  const out = document.createElement('canvas');
  const swap = rotation === 90 || rotation === 270;
  out.width = swap ? canvas.height : canvas.width;
  out.height = swap ? canvas.width : canvas.height;
  const ctx = out.getContext('2d')!;
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  releaseCanvas(canvas);
  return out;
}

/**
 * Estimates local paper illumination field via fine morphological dilation + box smoothing
 * to cleanly remove shadows and uneven lighting without erasing ink, stamps, or card colors.
 */
function estimateIlluminationField(
  data: Uint8ClampedArray,
  w: number,
  h: number
): { bgR: Float32Array; bgG: Float32Array; bgB: Float32Array } {
  const gw = 60;
  const gh = Math.max(28, Math.round((60 * h) / w));

  const gridR = new Float32Array(gw * gh);
  const gridG = new Float32Array(gw * gh);
  const gridB = new Float32Array(gw * gh);

  for (let gy = 0; gy < gh; gy++) {
    const yStart = Math.floor((gy * h) / gh);
    const yEnd = Math.max(yStart + 1, Math.floor(((gy + 1) * h) / gh));
    for (let gx = 0; gx < gw; gx++) {
      const xStart = Math.floor((gx * w) / gw);
      const xEnd = Math.max(xStart + 1, Math.floor(((gx + 1) * w) / gw));

      let maxLum = -1;
      let bestR = 245;
      let bestG = 245;
      let bestB = 245;

      const stepY = Math.max(1, Math.floor((yEnd - yStart) / 6));
      const stepX = Math.max(1, Math.floor((xEnd - xStart) / 6));

      for (let y = yStart; y < yEnd; y += stepY) {
        for (let x = xStart; x < xEnd; x += stepX) {
          const i = (y * w + x) * 4;
          const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          if (lum > maxLum) {
            maxLum = lum;
            bestR = data[i];
            bestG = data[i + 1];
            bestB = data[i + 2];
          }
        }
      }

      const gIdx = gy * gw + gx;
      gridR[gIdx] = Math.max(52, bestR);
      gridG[gIdx] = Math.max(52, bestG);
      gridB[gIdx] = Math.max(52, bestB);
    }
  }

  // Pass 1: compact 3x3 morphological dilation+mean bridges thin dark text/lines without bleeding bright surroundings into shadows
  const smoothPass = (arr: Float32Array, radius: number, maxWeight: number) => {
    const tmp = new Float32Array(arr.length);
    for (let gy = 0; gy < gh; gy++) {
      for (let gx = 0; gx < gw; gx++) {
        let maxVal = 0;
        let sum = 0;
        let cnt = 0;
        for (let dy = -radius; dy <= radius; dy++) {
          for (let dx = -radius; dx <= radius; dx++) {
            const ny = Math.max(0, Math.min(gh - 1, gy + dy));
            const nx = Math.max(0, Math.min(gw - 1, gx + dx));
            const v = arr[ny * gw + nx];
            if (v > maxVal) maxVal = v;
            sum += v;
            cnt++;
          }
        }
        tmp[gy * gw + gx] = maxVal * maxWeight + (sum / cnt) * (1 - maxWeight);
      }
    }
    return tmp;
  };

  const sR = smoothPass(smoothPass(gridR, 1, 0.52), 2, 0.14);
  const sG = smoothPass(smoothPass(gridG, 1, 0.52), 2, 0.14);
  const sB = smoothPass(smoothPass(gridB, 1, 0.52), 2, 0.14);

  const bgR = new Float32Array(w * h);
  const bgG = new Float32Array(w * h);
  const bgB = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    const fy = (y / Math.max(1, h - 1)) * (gh - 1);
    const y0 = Math.floor(fy);
    const y1 = Math.min(gh - 1, y0 + 1);
    const ty = fy - y0;

    for (let x = 0; x < w; x++) {
      const fx = (x / Math.max(1, w - 1)) * (gw - 1);
      const x0 = Math.floor(fx);
      const x1 = Math.min(gw - 1, x0 + 1);
      const tx = fx - x0;

      const i00 = y0 * gw + x0;
      const i10 = y0 * gw + x1;
      const i01 = y1 * gw + x0;
      const i11 = y1 * gw + x1;

      const w00 = (1 - tx) * (1 - ty);
      const w10 = tx * (1 - ty);
      const w01 = (1 - tx) * ty;
      const w11 = tx * ty;

      const idx = y * w + x;
      bgR[idx] = sR[i00] * w00 + sR[i10] * w10 + sR[i01] * w01 + sR[i11] * w11;
      bgG[idx] = sG[i00] * w00 + sG[i10] * w10 + sG[i01] * w01 + sG[i11] * w11;
      bgB[idx] = sB[i00] * w00 + sB[i10] * w10 + sB[i01] * w01 + sB[i11] * w11;
    }
  }

  return { bgR, bgG, bgB };
}

/**
 * Computes fast 2D integral image of grayscale values for local adaptive document binarization
 * so faint text inside deep shadows turns crisp black on pure white paper.
 */
function computeLocalMeanField(lums: Float32Array, w: number, h: number): Float32Array {
  const integral = new Float64Array((w + 1) * (h + 1));
  const stride = w + 1;

  for (let y = 1; y <= h; y++) {
    let rowSum = 0;
    const srcRow = (y - 1) * w;
    const dstRow = y * stride;
    const prevRow = (y - 1) * stride;
    for (let x = 1; x <= w; x++) {
      rowSum += lums[srcRow + (x - 1)];
      integral[dstRow + x] = integral[prevRow + x] + rowSum;
    }
  }

  const radius = Math.max(9, Math.min(28, Math.round(Math.min(w, h) * 0.025)));
  const means = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h - 1, y + radius);
    const r0 = y0 * stride;
    const r1 = (y1 + 1) * stride;
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w - 1, x + radius);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      const sum =
        integral[r1 + (x1 + 1)] -
        integral[r0 + (x1 + 1)] -
        integral[r1 + x0] +
        integral[r0 + x0];
      means[y * w + x] = sum / area;
    }
  }

  return means;
}

function applyEnhancements(canvas: HTMLCanvasElement, settings: EnhancementSettings): void {
  const { filter, shadowRemoval, glareReduction, brightness, contrast, sharpness } = settings;
  if (
    (filter === 'original' || filter === 'pure_original') &&
    shadowRemoval === 0 &&
    glareReduction === 0 &&
    brightness === 0 &&
    contrast === 0 &&
    sharpness === 0
  ) {
    return;
  }

  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  const shadowAmt = filter === 'pure_original' ? 0 : (shadowRemoval / 100) * 0.45;
  const glareAmt = glareReduction / 100;
  const bgField = shadowAmt > 0.02 ? estimateIlluminationField(data, w, h) : null;

  const contrastFactor = Math.pow((100 + contrast * 1.35) / 100, 2);
  const brightOffset = brightness * 2.0;

  const totalPixels = w * h;
  const normalizedLums = filter === 'bw_contrast' ? new Float32Array(totalPixels) : null;

  for (let i = 0; i < totalPixels; i++) {
    const p = i * 4;
    let r = data[p];
    let g = data[p + 1];
    let b = data[p + 2];

    // 1. Chroma-safe shadow removal / paper illumination normalization with deep-shadow boost & ink preservation
    if (bgField && shadowAmt > 0.02) {
      const bgR = bgField.bgR[i];
      const bgG = bgField.bgG[i];
      const bgB = bgField.bgB[i];
      const nr = Math.min(255, (r / bgR) * 255);
      const ng = Math.min(255, (g / bgG) * 255);
      const nb = Math.min(255, (b / bgB) * 255);

      const bgLum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
      const origLum = 0.299 * r + 0.587 * g + 0.114 * b;

      // Protect rich ink/stamps/ID photo tones while lifting shadowed paper cleanly
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const chromaRatio = (maxC - minC) / 255;
      const baseShadow =
        filter === 'pure_original'
          ? 0
          : filter === 'original'
          ? shadowAmt * Math.max(0.38, 1 - chromaRatio * 0.72)
          : shadowAmt;

      // Inside genuine dark shadows (bgLum < 210), push paper lift closer to 100% so shadows don't stay muddy gray
      const shadowDepth = Math.max(0, (210 - bgLum) / 140);
      const effectiveShadow =
        shadowDepth > 0 && shadowAmt > 0.2
          ? Math.min(1, baseShadow + (1 - baseShadow) * Math.min(0.88, shadowDepth * shadowAmt * 1.15))
          : baseShadow;

      let outR = r * (1 - effectiveShadow) + nr * effectiveShadow;
      let outG = g * (1 - effectiveShadow) + ng * effectiveShadow;
      let outB = b * (1 - effectiveShadow) + nb * effectiveShadow;

      // Restore crisp dark ink contrast inside shadowed zones so text isn't washed gray by division
      const relToPaper = origLum / Math.max(1, bgLum);
      if (shadowAmt > 0.15 && bgLum < 205 && relToPaper < 0.76) {
        const inkWeight = Math.min(1, (0.76 - relToPaper) / 0.42);
        const depthPenalty = Math.min(1, (205 - bgLum) / 120);
        const inkPull = 1 - shadowAmt * inkWeight * depthPenalty * 0.55;
        outR *= inkPull;
        outG *= inkPull;
        outB *= inkPull;
      }

      r = outR;
      g = outG;
      b = outB;
    }

    // 2. Glare / flash hotspot recovery
    if (glareAmt > 0.02) {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum > 205) {
        const excess = (lum - 205) / 50;
        const compress = 1 - glareAmt * 0.26 * excess;
        const avg = (r + g + b) / 3;
        r = avg + (r - avg) * (1 + glareAmt * 0.55) * compress;
        g = avg + (g - avg) * (1 + glareAmt * 0.55) * compress;
        b = avg + (b - avg) * (1 + glareAmt * 0.55) * compress;
        r = Math.min(252, r * (1 - glareAmt * 0.05 * excess));
        g = Math.min(252, g * (1 - glareAmt * 0.05 * excess));
        b = Math.min(252, b * (1 - glareAmt * 0.05 * excess));
      }
    }

    // 3. Preset Curves
    if (filter === 'enhanced_color') {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      // Clean white background without destroying colored stamps or ID badges
      if (lum > 202 && sat < 36) {
        const t = Math.min(1, (lum - 202) / 34);
        r = r + (255 - r) * t * 0.92;
        g = g + (255 - g) * t * 0.92;
        b = b + (255 - b) * t * 0.92;
      } else {
        const avg = (r + g + b) / 3;
        r = avg + (r - avg) * 1.24;
        g = avg + (g - avg) * 1.24;
        b = avg + (b - avg) * 1.24;
        if (lum < 142) {
          r *= 0.86;
          g *= 0.86;
          b *= 0.86;
        }
      }
    } else if (filter === 'grayscale') {
      let lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum > 206) {
        const t = Math.min(1, (lum - 206) / 36);
        lum = lum + (255 - lum) * t * 0.88;
      } else if (lum < 124) {
        lum = Math.max(0, lum * 0.82);
      }
      r = lum;
      g = lum;
      b = lum;
    } else if (filter === 'bw_contrast' && normalizedLums) {
      normalizedLums[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    }

    if (filter !== 'bw_contrast') {
      r = (r - 128) * contrastFactor + 128 + brightOffset;
      g = (g - 128) * contrastFactor + 128 + brightOffset;
      b = (b - 128) * contrastFactor + 128 + brightOffset;

      data[p] = Math.max(0, Math.min(255, r));
      data[p + 1] = Math.max(0, Math.min(255, g));
      data[p + 2] = Math.max(0, Math.min(255, b));
    }
  }

  // Adaptive local thresholding pass for crisp B&W print mode
  if (filter === 'bw_contrast' && normalizedLums) {
    const localMeans = computeLocalMeanField(normalizedLums, w, h);
    const thresholdBias = 11 - brightness * 0.25 + contrast * 0.12;
    for (let i = 0; i < totalPixels; i++) {
      const p = i * 4;
      const lum = normalizedLums[i];
      const localThresh = Math.min(225, Math.max(60, localMeans[i] - thresholdBias));
      let outLum: number;
      if (lum > localThresh + 14 && lum > 155) {
        outLum = 255;
      } else if (lum < localThresh - 10) {
        outLum = Math.max(0, lum * 0.22);
      } else {
        const t = Math.max(0, Math.min(1, (lum - (localThresh - 10)) / 24));
        const s = t * t * (3 - 2 * t);
        outLum = 24 + s * (255 - 24);
      }
      outLum = (outLum - 128) * contrastFactor + 128 + brightOffset * 0.7;
      const clamped = Math.max(0, Math.min(255, outLum));
      data[p] = clamped;
      data[p + 1] = clamped;
      data[p + 2] = clamped;
    }
  }

  // 4. Crisp text-aware unsharp mask with small noise deadband
  if (sharpness > 4) {
    const amount = (sharpness / 100) * 0.92;
    const copy = new Uint8ClampedArray(data);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = (y * w + x) * 4;
        const up = ((y - 1) * w + x) * 4;
        const dn = ((y + 1) * w + x) * 4;
        const lf = (y * w + (x - 1)) * 4;
        const rt = (y * w + (x + 1)) * 4;

        for (let c = 0; c < 3; c++) {
          const avg = (copy[up + c] + copy[dn + c] + copy[lf + c] + copy[rt + c]) * 0.25;
          const diff = copy[p + c] - avg;
          if (Math.abs(diff) > 2.5) {
            const sharpened = copy[p + c] + diff * amount;
            data[p + c] = Math.max(0, Math.min(255, sharpened));
          }
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

function applyBrushStrokes(canvas: HTMLCanvasElement, page: ScannedPage): void {
  if (!page.strokes || page.strokes.length === 0) return;
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  const minDim = Math.min(w, h);

  for (const stroke of page.strokes) {
    if (stroke.points.length === 0) continue;
    const radius = Math.max(6, stroke.size * minDim);

    if (stroke.tool === 'erase') {
      const p0x = Math.round(stroke.points[0].x * w);
      const p0y = Math.round(stroke.points[0].y * h);
      const sampleR = Math.round(radius * 2.2);
      const sx = Math.max(0, p0x - sampleR);
      const sy = Math.max(0, p0y - sampleR);
      const sw = Math.min(w - sx, sampleR * 2);
      const sh = Math.min(h - sy, sampleR * 2);

      let fillColor = 'rgb(252, 252, 252)';
      if (sw > 4 && sh > 4) {
        const patch = ctx.getImageData(sx, sy, sw, sh).data;
        let bestLum = -1;
        let br = 252,
          bg = 252,
          bb = 252;
        for (let i = 0; i < patch.length; i += 16) {
          const lum = 0.299 * patch[i] + 0.587 * patch[i + 1] + 0.114 * patch[i + 2];
          if (lum > bestLum) {
            bestLum = lum;
            br = patch[i];
            bg = patch[i + 1];
            bb = patch[i + 2];
          }
        }
        fillColor = `rgb(${br}, ${bg}, ${bb})`;
      }

      ctx.save();
      ctx.strokeStyle = fillColor;
      ctx.fillStyle = fillColor;
      ctx.lineWidth = radius * 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x * w, stroke.points[0].y * h);
      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i].x * w, stroke.points[i].y * h);
      }
      if (stroke.points.length === 1) {
        ctx.arc(stroke.points[0].x * w, stroke.points[0].y * h, radius, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.stroke();
      }
      ctx.restore();
    } else if (stroke.tool === 'blur') {
      const blockSize = Math.max(8, Math.round(minDim * 0.016));
      const xs = stroke.points.map((pt) => pt.x * w);
      const ys = stroke.points.map((pt) => pt.y * h);
      const minX = Math.max(0, Math.floor(Math.min(...xs) - radius));
      const maxX = Math.min(w, Math.ceil(Math.max(...xs) + radius));
      const minY = Math.max(0, Math.floor(Math.min(...ys) - radius));
      const maxY = Math.min(h, Math.ceil(Math.max(...ys) + radius));

      const regionW = maxX - minX;
      const regionH = maxY - minY;
      if (regionW <= 0 || regionH <= 0) continue;

      const maskCanvas = document.createElement('canvas');
      maskCanvas.width = w;
      maskCanvas.height = h;
      const mCtx = maskCanvas.getContext('2d')!;
      mCtx.strokeStyle = '#000';
      mCtx.fillStyle = '#000';
      mCtx.lineWidth = radius * 2;
      mCtx.lineCap = 'round';
      mCtx.lineJoin = 'round';
      mCtx.beginPath();
      mCtx.moveTo(stroke.points[0].x * w, stroke.points[0].y * h);
      for (let i = 1; i < stroke.points.length; i++) {
        mCtx.lineTo(stroke.points[i].x * w, stroke.points[i].y * h);
      }
      if (stroke.points.length === 1) {
        mCtx.arc(stroke.points[0].x * w, stroke.points[0].y * h, radius, 0, Math.PI * 2);
        mCtx.fill();
      } else {
        mCtx.stroke();
      }

      const maskData = mCtx.getImageData(minX, minY, regionW, regionH).data;
      const imgData = ctx.getImageData(minX, minY, regionW, regionH);
      const pixels = imgData.data;

      for (let by = 0; by < regionH; by += blockSize) {
        for (let bx = 0; bx < regionW; bx += blockSize) {
          let rSum = 0,
            gSum = 0,
            bSum = 0,
            cnt = 0;
          let hasMask = false;

          const bw = Math.min(blockSize, regionW - bx);
          const bh = Math.min(blockSize, regionH - by);

          for (let dy = 0; dy < bh; dy++) {
            for (let dx = 0; dx < bw; dx++) {
              const p = ((by + dy) * regionW + (bx + dx)) * 4;
              if (maskData[p + 3] > 80) hasMask = true;
              rSum += pixels[p];
              gSum += pixels[p + 1];
              bSum += pixels[p + 2];
              cnt++;
            }
          }

          if (hasMask && cnt > 0) {
            const ar = Math.round(rSum / cnt);
            const ag = Math.round(gSum / cnt);
            const ab = Math.round(bSum / cnt);
            for (let dy = 0; dy < bh; dy++) {
              for (let dx = 0; dx < bw; dx++) {
                const p = ((by + dy) * regionW + (bx + dx)) * 4;
                if (maskData[p + 3] > 80) {
                  pixels[p] = ar;
                  pixels[p + 1] = ag;
                  pixels[p + 2] = ab;
                }
              }
            }
          }
        }
      }

      ctx.putImageData(imgData, minX, minY);
    }
  }
}

function applyWatermark(canvas: HTMLCanvasElement, page: ScannedPage): void {
  if (!page.watermark.enabled || !page.watermark.text.trim()) return;
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  const minDim = Math.min(w, h);
  const fontSize = Math.max(18, Math.round(minDim * 0.045));

  ctx.save();
  ctx.globalAlpha = Math.max(0.05, Math.min(0.6, page.watermark.opacity));
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 ${fontSize}px "IBM Plex Sans Arabic", "Cairo", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const stepX = Math.max(fontSize * 5.5, w * 0.45);
  const stepY = Math.max(fontSize * 4, h * 0.28);

  ctx.translate(w / 2, h / 2);
  ctx.rotate(-Math.PI / 6);

  const diag = Math.hypot(w, h);
  for (let y = -diag * 0.6; y <= diag * 0.6; y += stepY) {
    for (let x = -diag * 0.6; x <= diag * 0.6; x += stepX) {
      ctx.fillText(page.watermark.text, x, y);
    }
  }
  ctx.restore();
}

async function applySignature(canvas: HTMLCanvasElement, page: ScannedPage): Promise<void> {
  if (!page.signature?.dataUrl) return;
  try {
    const sigImg = await loadImage(page.signature.dataUrl);
    const ctx = canvas.getContext('2d')!;
    const drawW = canvas.width * Math.max(0.1, Math.min(0.6, page.signature.widthRatio));
    const aspect = sigImg.naturalHeight / Math.max(1, sigImg.naturalWidth);
    const drawH = drawW * aspect;
    const x = page.signature.x * canvas.width - drawW / 2;
    const y = page.signature.y * canvas.height - drawH / 2;
    ctx.drawImage(sigImg, x, y, drawW, drawH);
  } catch {
    // ignore broken signature image
  }
}

/**
 * Post-dewarp residual border trimmer ("تهذيب الحواف"):
 * Inspects the outermost <= 3.5% rim of an auto-cropped page and cleanly trims away
 * any thin leftover dark shadow or contrasting background border without touching document content.
 */
function trimResidualBackgroundBorders(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const w = canvas.width;
  const h = canvas.height;
  if (w < 80 || h < 80) return canvas;

  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const { data } = ctx.getImageData(0, 0, w, h);

  const sampleEdgeStats = (x0: number, x1: number, y0: number, y1: number) => {
    const rs: number[] = [];
    const gs: number[] = [];
    const bs: number[] = [];
    const lums: number[] = [];
    const stepX = Math.max(1, Math.floor((x1 - x0) / 30));
    const stepY = Math.max(1, Math.floor((y1 - y0) / 30));
    for (let y = y0; y < y1; y += stepY) {
      for (let x = x0; x < x1; x += stepX) {
        const p = (y * w + x) * 4;
        rs.push(data[p]);
        gs.push(data[p + 1]);
        bs.push(data[p + 2]);
        lums.push(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
      }
    }
    return {
      r: medianOf(rs),
      g: medianOf(gs),
      b: medianOf(bs),
      lum: medianOf(lums),
    };
  };

  const maxTrimY = Math.min(16, Math.round(h * 0.016));
  const maxTrimX = Math.min(16, Math.round(w * 0.016));
  const innerRefTop = sampleEdgeStats(Math.round(w * 0.15), Math.round(w * 0.85), maxTrimY + 4, Math.min(h - 1, maxTrimY + 24));
  const innerRefBot = sampleEdgeStats(Math.round(w * 0.15), Math.round(w * 0.85), Math.max(0, h - maxTrimY - 24), h - maxTrimY - 4);
  const innerRefLeft = sampleEdgeStats(maxTrimX + 4, Math.min(w - 1, maxTrimX + 24), Math.round(h * 0.15), Math.round(h * 0.85));
  const innerRefRight = sampleEdgeStats(Math.max(0, w - maxTrimX - 24), w - maxTrimX - 4, Math.round(h * 0.15), Math.round(h * 0.85));

  // Only trim genuinely uniform low-variance dark shadow/table rim; never clip headers, barcodes or text!
  const isBackgroundRow = (y: number, ref: { r: number; g: number; b: number; lum: number }) => {
    let diffCnt = 0;
    let lumSum = 0;
    let lumSqSum = 0;
    let total = 0;
    const step = Math.max(2, Math.floor(w / 80));
    for (let x = Math.round(w * 0.12); x < Math.round(w * 0.88); x += step) {
      const p = (y * w + x) * 4;
      const lum = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
      const colorDiff = Math.hypot(data[p] - ref.r, data[p + 1] - ref.g, data[p + 2] - ref.b);
      if (lum < ref.lum - 34 || colorDiff > 48) {
        diffCnt++;
      }
      lumSum += lum;
      lumSqSum += lum * lum;
      total++;
    }
    if (total === 0) return false;
    const mean = lumSum / total;
    const std = Math.sqrt(Math.max(0, lumSqSum / total - mean * mean));
    return std < 24 && diffCnt / total >= 0.72;
  };

  const isBackgroundCol = (x: number, ref: { r: number; g: number; b: number; lum: number }) => {
    let diffCnt = 0;
    let lumSum = 0;
    let lumSqSum = 0;
    let total = 0;
    const step = Math.max(2, Math.floor(h / 80));
    for (let y = Math.round(h * 0.12); y < Math.round(h * 0.88); y += step) {
      const p = (y * w + x) * 4;
      const lum = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
      const colorDiff = Math.hypot(data[p] - ref.r, data[p + 1] - ref.g, data[p + 2] - ref.b);
      if (lum < ref.lum - 34 || colorDiff > 48) {
        diffCnt++;
      }
      lumSum += lum;
      lumSqSum += lum * lum;
      total++;
    }
    if (total === 0) return false;
    const mean = lumSum / total;
    const std = Math.sqrt(Math.max(0, lumSqSum / total - mean * mean));
    return std < 24 && diffCnt / total >= 0.72;
  };

  let trimTop = 0;
  while (trimTop < maxTrimY && isBackgroundRow(trimTop, innerRefTop)) trimTop++;
  let trimBot = 0;
  while (trimBot < maxTrimY && isBackgroundRow(h - 1 - trimBot, innerRefBot)) trimBot++;
  let trimLeft = 0;
  while (trimLeft < maxTrimX && isBackgroundCol(trimLeft, innerRefLeft)) trimLeft++;
  let trimRight = 0;
  while (trimRight < maxTrimX && isBackgroundCol(w - 1 - trimRight, innerRefRight)) trimRight++;

  if (trimTop === 0 && trimBot === 0 && trimLeft === 0 && trimRight === 0) {
    return canvas;
  }

  const nw = Math.max(40, w - trimLeft - trimRight);
  const nh = Math.max(40, h - trimTop - trimBot);
  const out = document.createElement('canvas');
  out.width = nw;
  out.height = nh;
  out.getContext('2d')!.drawImage(canvas, trimLeft, trimTop, nw, nh, 0, 0, nw, nh);
  return out;
}

export async function processPagePipeline(
  page: ScannedPage,
  maxDim = 1500
): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadImage(page.originalDataUrl);
  let canvas = warpPerspective(img, page.corners, maxDim);
  if (page.edgeSource !== 'manual') {
    canvas = trimResidualBackgroundBorders(canvas);
  }
  canvas = rotateCanvas(canvas, page.rotation);
  applyEnhancements(canvas, page.enhancements);
  applyBrushStrokes(canvas, page);
  applyWatermark(canvas, page);
  await applySignature(canvas, page);

  const outDataUrl = canvas.toDataURL('image/jpeg', maxDim <= 960 ? 0.88 : 0.92);
  const outWidth = canvas.width;
  const outHeight = canvas.height;
  releaseCanvas(canvas);

  return {
    dataUrl: outDataUrl,
    width: outWidth,
    height: outHeight,
  };
}
