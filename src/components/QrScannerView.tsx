import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  ExternalLink,
  ImagePlus,
  QrCode,
  RefreshCw,
} from 'lucide-react';
import { Language } from '../types';
import { loadImage } from '../utils/imageProcessing';
import { decodeQrFromImage, decodeQrFromVideo } from '../utils/qrDecode';

interface DetectedCodeItem {
  id: string;
  rawValue: string;
  format: string;
  scannedAt: number;
}

interface QrScannerViewProps {
  lang: Language;
}

export const QrScannerView: React.FC<QrScannerViewProps> = ({ lang }) => {
  const isRtl = lang === 'ar';
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraStatus, setCameraStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [results, setResults] = useState<DetectedCodeItem[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [scanMessage, setScanMessage] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    stopCamera();
    setCameraStatus('loading');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraStatus('error');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraStatus('ready');
    } catch {
      setCameraStatus('error');
    }
  }, [stopCamera]);

  useEffect(() => {
    startCamera();
    return () => stopCamera();
  }, [startCamera, stopCamera]);

  const appendResult = useCallback((rawValue: string, format: string) => {
    if (!rawValue.trim()) return;
    setResults((prev) => {
      if (prev.length > 0 && prev[0].rawValue === rawValue) return prev;
      return [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          rawValue,
          format,
          scannedAt: Date.now(),
        },
        ...prev,
      ];
    });
  }, []);

  // Periodic detection loop on live camera frames (native BarcodeDetector + jsQR fallback)
  useEffect(() => {
    if (cameraStatus !== 'ready') return;

    const timer = setInterval(async () => {
      const video = videoRef.current;
      if (!video || video.readyState < 2) return;
      const decoded = await decodeQrFromVideo(video);
      if (decoded) {
        appendResult(decoded.rawValue, decoded.format);
      }
    }, 480);

    return () => clearInterval(timer);
  }, [appendResult, cameraStatus]);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanMessage(null);

    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const img = await loadImage(dataUrl);
      const decoded = await decodeQrFromImage(img);
      if (decoded) {
        appendResult(decoded.rawValue, decoded.format);
      } else {
        setScanMessage(
          isRtl
            ? 'لم يتم العثور على رمز QR أو باركود واضح في هذه الصورة.'
            : 'No QR code or barcode detected in this image.'
        );
      }
    } catch {
      setScanMessage(isRtl ? 'تعذّرت قراءة الصورة.' : 'Could not scan this image.');
    } finally {
      e.target.value = '';
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore
    }
  };

  const isUrl = (val: string) => /^https?:\/\//i.test(val.trim());

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div className="lg:col-span-6 bg-white border border-slate-200 rounded-3xl p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <QrCode className="w-5 h-5 text-teal-700" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {isRtl ? 'ماسح رمز QR والباركود' : 'QR & Barcode Scanner'}
              </h2>
              <p className="text-xs text-slate-500">
                {isRtl
                  ? 'وجّه الكاميرا نحو الرمز أو اختر صورة تحتوي على QR'
                  : 'Point camera at a code or upload an image containing a QR/barcode'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[42px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5"
          >
            <ImagePlus className="w-4 h-4 text-teal-700" />
            <span>{isRtl ? 'فحص صورة' : 'Scan Image'}</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleImageUpload}
          />
        </div>

        <div className="relative aspect-[4/3] bg-slate-950 rounded-2xl overflow-hidden border border-slate-200">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className={`w-full h-full object-cover ${cameraStatus === 'ready' ? 'opacity-100' : 'opacity-0'}`}
          />

          {cameraStatus === 'ready' && (
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <div className="w-52 h-52 border-2 border-teal-400 rounded-2xl shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]" />
            </div>
          )}

          {cameraStatus === 'error' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-white bg-slate-900">
              <Camera className="w-8 h-8 text-teal-400 mb-2" />
              <p className="text-sm font-semibold mb-3">
                {isRtl ? 'الكاميرا غير متاحة — يمكنك فحص صورة من جهازك' : 'Camera unavailable — scan an uploaded image'}
              </p>
              <button
                type="button"
                onClick={startCamera}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium flex items-center gap-1.5"
              >
                <RefreshCw className="w-4 h-4" />
                <span>{isRtl ? 'إعادة المحاولة' : 'Retry'}</span>
              </button>
            </div>
          )}
        </div>

        {scanMessage && (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
            {scanMessage}
          </p>
        )}
      </div>

      <div className="lg:col-span-6 bg-white border border-slate-200 rounded-3xl p-4 space-y-4">
        <h3 className="text-base font-bold text-slate-900">
          {isRtl ? 'الرموز المقروءة' : 'Scanned Results'}
        </h3>

        {results.length === 0 ? (
          <div className="py-12 text-center border border-dashed border-slate-200 rounded-2xl text-slate-500 text-sm">
            {isRtl ? 'لم يتم مسح أي رمز بعد.' : 'No codes detected yet.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {results.map((item) => (
              <div key={item.id} className="py-3 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500 font-mono-num">
                  <span>{item.format.toUpperCase()}</span>
                  <span>{new Date(item.scannedAt).toLocaleTimeString()}</span>
                </div>
                <p
                  dir="ltr"
                  className="text-sm font-semibold text-slate-900 break-all bg-slate-50 p-3 rounded-xl border border-slate-200"
                >
                  {item.rawValue}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopy(item.id, item.rawValue)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5"
                  >
                    {copiedId === item.id ? (
                      <Check className="w-3.5 h-3.5 text-teal-700" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedId === item.id
                        ? isRtl
                          ? 'تم النسخ'
                          : 'Copied'
                        : isRtl
                          ? 'نسخ النص'
                          : 'Copy'}
                    </span>
                  </button>

                  {isUrl(item.rawValue) && (
                    <a
                      href={item.rawValue.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-semibold flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{isRtl ? 'فتح الرابط' : 'Open Link'}</span>
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
