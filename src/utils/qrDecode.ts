import jsQR from 'jsqr';

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue: string; format: string }>>;
}

function getNativeDetector(): BarcodeDetectorLike | null {
  if (typeof window === 'undefined' || !('BarcodeDetector' in window)) return null;
  try {
    const Ctor = (
      window as unknown as {
        BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike;
      }
    ).BarcodeDetector;
    if (!Ctor) return null;
    return new Ctor({
      formats: ['qr_code', 'ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a'],
    });
  } catch {
    return null;
  }
}

export async function decodeQrFromVideo(
  video: HTMLVideoElement
): Promise<{ rawValue: string; format: string } | null> {
  if (!video || video.readyState < 2) return null;

  const native = getNativeDetector();
  if (native) {
    try {
      const codes = await native.detect(video);
      if (codes.length > 0 && codes[0].rawValue) {
        return { rawValue: codes[0].rawValue, format: codes[0].format };
      }
    } catch {
      // fall through to jsQR
    }
  }

  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 480;
  const scale = Math.min(640 / Math.max(1, vw), 1);
  const w = Math.max(64, Math.round(vw * scale));
  const h = Math.max(64, Math.round(vh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(video, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const qr = jsQR(imgData.data, w, h, { inversionAttempts: 'dontInvert' });
  if (qr && qr.data) {
    return { rawValue: qr.data, format: 'qr_code' };
  }
  return null;
}

export async function decodeQrFromImage(
  img: HTMLImageElement
): Promise<{ rawValue: string; format: string } | null> {
  const native = getNativeDetector();
  if (native) {
    try {
      const codes = await native.detect(img);
      if (codes.length > 0 && codes[0].rawValue) {
        return { rawValue: codes[0].rawValue, format: codes[0].format };
      }
    } catch {
      // fall through to jsQR
    }
  }

  const maxDim = 960;
  const scale = Math.min(
    maxDim / Math.max(1, img.naturalWidth),
    maxDim / Math.max(1, img.naturalHeight),
    1
  );
  const w = Math.max(32, Math.round(img.naturalWidth * scale));
  const h = Math.max(32, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const qr = jsQR(imgData.data, w, h, { inversionAttempts: 'attemptBoth' });
  if (qr && qr.data) {
    return { rawValue: qr.data, format: 'qr_code' };
  }
  return null;
}
