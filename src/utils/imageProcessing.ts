import { EnhancementSettings, Point2D, QuadCorners, ScannedPage } from '../types';

export const DEFAULT_CORNERS: QuadCorners = [
  { x: 0.04, y: 0.04 },
  { x: 0.96, y: 0.04 },
  { x: 0.96, y: 0.96 },
  { x: 0.04, y: 0.96 },
];

export const FULL_CORNERS: QuadCorners = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

export const DEFAULT_ENHANCEMENTS: EnhancementSettings = {
  filter: 'original',
  shadowRemoval: 65,
  glareReduction: 25,
  brightness: 4,
  contrast: 8,
  sharpness: 22,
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

/**
 * Heuristic document corner detector:
 * Downsamples the image, evaluates luminance/edge contrast relative to border,
 * and locates the bounding quadrilateral of the bright paper region.
 */
export function autoDetectDocumentCorners(
  img: HTMLImageElement | HTMLCanvasElement
): QuadCorners {
  const srcW = img instanceof HTMLCanvasElement ? img.width : img.naturalWidth;
  const srcH = img instanceof HTMLCanvasElement ? img.height : img.naturalHeight;
  const maxDim = 220;
  const scale = Math.min(maxDim / Math.max(1, srcW), maxDim / Math.max(1, srcH), 1);
  const w = Math.max(48, Math.round(srcW * scale));
  const h = Math.max(48, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return DEFAULT_CORNERS;

  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  const rawGray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    rawGray[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  }

  // 3x3 box blur to suppress dust/noise specks
  const gray = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let cnt = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const ny = Math.max(0, Math.min(h - 1, y + dy));
          const nx = Math.max(0, Math.min(w - 1, x + dx));
          sum += rawGray[ny * w + nx];
          cnt++;
        }
      }
      gray[y * w + x] = sum / cnt;
    }
  }

  // Sample border luminance
  let borderSum = 0;
  let borderCount = 0;
  for (let x = 0; x < w; x++) {
    borderSum += gray[x] + gray[(h - 1) * w + x];
    borderCount += 2;
  }
  for (let y = 1; y < h - 1; y++) {
    borderSum += gray[y * w] + gray[y * w + (w - 1)];
    borderCount += 2;
  }
  const borderAvg = borderSum / Math.max(1, borderCount);

  // If border is bright paper filling frame, use tight inset
  if (borderAvg > 195) {
    return [
      { x: 0.02, y: 0.02 },
      { x: 0.98, y: 0.02 },
      { x: 0.98, y: 0.98 },
      { x: 0.02, y: 0.98 },
    ];
  }

  // Sample center region luminance to adapt threshold to paper brightness
  let centerSum = 0;
  let centerCount = 0;
  for (let y = Math.floor(h * 0.3); y < Math.floor(h * 0.7); y++) {
    for (let x = Math.floor(w * 0.3); x < Math.floor(w * 0.7); x++) {
      centerSum += gray[y * w + x];
      centerCount++;
    }
  }
  const centerAvg = centerSum / Math.max(1, centerCount);
  const brightThreshold = Math.max(
    borderAvg + 22,
    Math.min(208, borderAvg * 0.45 + centerAvg * 0.55)
  );

  // Collect candidate paper pixels (require 3x3 neighborhood consistency to ignore isolated glare specks)
  const candidates: Point2D[] = [];
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const idx = y * w + x;
      const lum = gray[idx];
      const gx = Math.abs(gray[idx + 1] - gray[idx - 1]);
      const gy = Math.abs(gray[idx + w] - gray[idx - w]);
      const edge = gx + gy;

      if (lum > brightThreshold || (edge > 42 && lum > borderAvg + 14)) {
        // Check 4-neighbor support
        const neighbors =
          (gray[idx - 1] > brightThreshold ? 1 : 0) +
          (gray[idx + 1] > brightThreshold ? 1 : 0) +
          (gray[idx - w] > brightThreshold ? 1 : 0) +
          (gray[idx + w] > brightThreshold ? 1 : 0);
        if (neighbors >= 2 || lum > brightThreshold + 18) {
          candidates.push({ x, y });
        }
      }
    }
  }

  if (candidates.length < w * h * 0.08) {
    return DEFAULT_CORNERS;
  }

  // Use 1st/99th percentile on x+y and x-y projections to resist stray edge artifacts
  const sums = candidates.map((p, i) => ({ val: p.x + p.y, i })).sort((a, b) => a.val - b.val);
  const diffs = candidates.map((p, i) => ({ val: p.x - p.y, i })).sort((a, b) => a.val - b.val);

  const trim = Math.floor(candidates.length * 0.004);
  const tl = candidates[sums[Math.min(trim, sums.length - 1)].i];
  const br = candidates[sums[Math.max(0, sums.length - 1 - trim)].i];
  const bl = candidates[diffs[Math.min(trim, diffs.length - 1)].i];
  const tr = candidates[diffs[Math.max(0, diffs.length - 1 - trim)].i];

  const normalize = (p: Point2D): Point2D => ({
    x: Math.max(0.01, Math.min(0.99, p.x / w)),
    y: Math.max(0.01, Math.min(0.99, p.y / h)),
  });

  const quad: QuadCorners = [normalize(tl), normalize(tr), normalize(br), normalize(bl)];
  const widthTop = dist(quad[0], quad[1]);
  const heightLeft = dist(quad[0], quad[3]);
  if (widthTop < 0.15 || heightLeft < 0.15) {
    return DEFAULT_CORNERS;
  }
  return quad;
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
 * Warps source image from 4 normalized quad corners to a flat rectangular canvas.
 */
function warpPerspective(
  img: HTMLImageElement,
  corners: QuadCorners,
  maxDim = 1500
): HTMLCanvasElement {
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

  let outW = Math.max(20, Math.round(Math.max(topW, botW)));
  let outH = Math.max(20, Math.round(Math.max(leftH, rightH)));

  const scale = Math.min(maxDim / outW, maxDim / outH, 1);
  outW = Math.max(20, Math.round(outW * scale));
  outH = Math.max(20, Math.round(outH * scale));

  // Draw source image at manageable resolution for pixel sampling
  const srcScale = Math.min(1800 / sw, 1800 / sh, 1);
  const sampleW = Math.max(1, Math.round(sw * srcScale));
  const sampleH = Math.max(1, Math.round(sh * srcScale));

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = sampleW;
  srcCanvas.height = sampleH;
  const srcCtx = srcCanvas.getContext('2d')!;
  srcCtx.drawImage(img, 0, 0, sampleW, sampleH);
  const srcData = srcCtx.getImageData(0, 0, sampleW, sampleH).data;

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

  for (let v = 0; v < outH; v++) {
    for (let u = 0; u < outW; u++) {
      const denom = H[6] * u + H[7] * v + H[8];
      const sx = (H[0] * u + H[1] * v + H[2]) / denom;
      const sy = (H[3] * u + H[4] * v + H[5]) / denom;

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const dx = sx - x0;
      const dy = sy - y0;

      const cx0 = Math.max(0, Math.min(sampleW - 1, x0));
      const cx1 = Math.max(0, Math.min(sampleW - 1, x0 + 1));
      const cy0 = Math.max(0, Math.min(sampleH - 1, y0));
      const cy1 = Math.max(0, Math.min(sampleH - 1, y0 + 1));

      const i00 = (cy0 * sampleW + cx0) * 4;
      const i10 = (cy0 * sampleW + cx1) * 4;
      const i01 = (cy1 * sampleW + cx0) * 4;
      const i11 = (cy1 * sampleW + cx1) * 4;

      const w00 = (1 - dx) * (1 - dy);
      const w10 = dx * (1 - dy);
      const w01 = (1 - dx) * dy;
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
  return out;
}

/**
 * Estimates local paper illumination field via coarse morphological dilation + box smoothing
 * to cleanly remove shadows and uneven lighting without erasing ink.
 */
function estimateIlluminationField(
  data: Uint8ClampedArray,
  w: number,
  h: number
): { bgR: Float32Array; bgG: Float32Array; bgB: Float32Array } {
  const gw = 48;
  const gh = Math.max(24, Math.round((48 * h) / w));

  const gridR = new Float32Array(gw * gh);
  const gridG = new Float32Array(gw * gh);
  const gridB = new Float32Array(gw * gh);

  // Sample local bright percentile (top max per cell)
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
      gridR[gIdx] = Math.max(70, bestR);
      gridG[gIdx] = Math.max(70, bestG);
      gridB[gIdx] = Math.max(70, bestB);
    }
  }

  // Morphological dilation + smoothing (2 passes) so large dark blocks/stamps don't create halos
  const smooth = (arr: Float32Array) => {
    const tmp = new Float32Array(arr.length);
    for (let gy = 0; gy < gh; gy++) {
      for (let gx = 0; gx < gw; gx++) {
        let maxVal = 0;
        let sum = 0;
        let cnt = 0;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const ny = Math.max(0, Math.min(gh - 1, gy + dy));
            const nx = Math.max(0, Math.min(gw - 1, gx + dx));
            const v = arr[ny * gw + nx];
            if (v > maxVal) maxVal = v;
            sum += v;
            cnt++;
          }
        }
        tmp[gy * gw + gx] = maxVal * 0.45 + (sum / cnt) * 0.55;
      }
    }
    return tmp;
  };

  const sR = smooth(smooth(gridR));
  const sG = smooth(smooth(gridG));
  const sB = smooth(smooth(gridB));

  // Upsample bilinearly to full w x h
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

function applyEnhancements(canvas: HTMLCanvasElement, settings: EnhancementSettings): void {
  const { filter, shadowRemoval, glareReduction, brightness, contrast, sharpness } = settings;
  if (
    filter === 'original' &&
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

  const shadowAmt = shadowRemoval / 100;
  const glareAmt = glareReduction / 100;
  const bgField = shadowAmt > 0.02 ? estimateIlluminationField(data, w, h) : null;

  const contrastFactor = Math.pow((100 + contrast * 1.4) / 100, 2);
  const brightOffset = brightness * 2.1;

  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    let r = data[p];
    let g = data[p + 1];
    let b = data[p + 2];

    // 1. Shadow removal / paper background normalization
    if (bgField && shadowAmt > 0.02) {
      const nr = (r / bgField.bgR[i]) * 255;
      const ng = (g / bgField.bgG[i]) * 255;
      const nb = (b / bgField.bgB[i]) * 255;
      r = r * (1 - shadowAmt) + Math.min(255, nr) * shadowAmt;
      g = g * (1 - shadowAmt) + Math.min(255, ng) * shadowAmt;
      b = b * (1 - shadowAmt) + Math.min(255, nb) * shadowAmt;
    }

    // 2. Glare / flash hotspot recovery
    if (glareAmt > 0.02) {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum > 205) {
        const excess = (lum - 205) / 50;
        const compress = 1 - glareAmt * 0.28 * excess;
        // Pull washed-out text/midtones slightly down and add saturation recovery
        const avg = (r + g + b) / 3;
        r = avg + (r - avg) * (1 + glareAmt * 0.6) * compress;
        g = avg + (g - avg) * (1 + glareAmt * 0.6) * compress;
        b = avg + (b - avg) * (1 + glareAmt * 0.6) * compress;
        r = Math.min(252, r * (1 - glareAmt * 0.06 * excess));
        g = Math.min(252, g * (1 - glareAmt * 0.06 * excess));
        b = Math.min(252, b * (1 - glareAmt * 0.06 * excess));
      }
    }

    // 3. Preset curves
    if (filter === 'enhanced_color') {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      // Clean near-white paper to crisp white while keeping stamps & ink saturated
      if (lum > 205) {
        const t = Math.min(1, (lum - 205) / 35);
        r = r + (255 - r) * t * 0.9;
        g = g + (255 - g) * t * 0.9;
        b = b + (255 - b) * t * 0.9;
      } else {
        // Boost ink depth & color vibrancy
        const avg = (r + g + b) / 3;
        r = avg + (r - avg) * 1.18;
        g = avg + (g - avg) * 1.18;
        b = avg + (b - avg) * 1.18;
        if (lum < 145) {
          r *= 0.88;
          g *= 0.88;
          b *= 0.88;
        }
      }
    } else if (filter === 'grayscale') {
      let lum = 0.299 * r + 0.587 * g + 0.114 * b;
      // Clean archival grayscale: brighten off-white paper slightly while preserving halftone ink depth
      if (lum > 208) {
        const t = Math.min(1, (lum - 208) / 36);
        lum = lum + (255 - lum) * t * 0.85;
      } else if (lum < 120) {
        lum = Math.max(0, lum * 0.84);
      }
      r = lum;
      g = lum;
      b = lum;
    } else if (filter === 'bw_contrast') {
      let lum = 0.299 * r + 0.587 * g + 0.114 * b;
      // High-contrast document S-curve
      if (lum > 182) {
        lum = 255;
      } else if (lum < 115) {
        lum = Math.max(0, lum * 0.45);
      } else {
        const t = (lum - 115) / (182 - 115);
        const s = t * t * (3 - 2 * t);
        lum = 52 + s * (255 - 52);
      }
      r = lum;
      g = lum;
      b = lum;
    }

    // 4. Brightness & contrast
    r = (r - 128) * contrastFactor + 128 + brightOffset;
    g = (g - 128) * contrastFactor + 128 + brightOffset;
    b = (b - 128) * contrastFactor + 128 + brightOffset;

    data[p] = Math.max(0, Math.min(255, r));
    data[p + 1] = Math.max(0, Math.min(255, g));
    data[p + 2] = Math.max(0, Math.min(255, b));
  }

  // 5. Optional crisp unsharp mask
  if (sharpness > 5) {
    const amount = (sharpness / 100) * 0.95;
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
          const sharpened = copy[p + c] + (copy[p + c] - avg) * amount;
          data[p + c] = Math.max(0, Math.min(255, sharpened));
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
      // Sample nearby bright paper color around the first stroke point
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
      // Pixelate / redact masked region cleanly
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

      // Create pixelation mask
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

export async function processPagePipeline(
  page: ScannedPage,
  maxDim = 1500
): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadImage(page.originalDataUrl);
  let canvas = warpPerspective(img, page.corners, maxDim);
  canvas = rotateCanvas(canvas, page.rotation);
  applyEnhancements(canvas, page.enhancements);
  applyBrushStrokes(canvas, page);
  applyWatermark(canvas, page);
  await applySignature(canvas, page);

  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.92),
    width: canvas.width,
    height: canvas.height,
  };
}
