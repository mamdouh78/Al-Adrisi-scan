import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  CreditCard,
  ExternalLink,
  Flashlight,
  FolderInput,
  FolderPlus,
  ImagePlus,
  Layers,
  LayoutGrid,
  QrCode,
  RefreshCw,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
  Zap,
  ZapOff,
} from 'lucide-react';
import { CaptureMode, EnhancementSettings, Language, QuadCorners, ScannedPage } from '../types';
import { TranslationSchema } from '../i18n/translations';
import { loadImage, readAndNormalizeImageFile } from '../utils/imageProcessing';
import { generateSampleDocument, generateSampleIdCard } from '../utils/sampleGenerator';
import { decodeQrFromImage, decodeQrFromVideo } from '../utils/qrDecode';
import { isPdfFile, renderPdfToImages } from '../utils/pdfImport';
import { isNativeTorchAvailable, nativeSetTorchMode } from '../utils/nativeBridge';

type FlashMode = 'auto' | 'on' | 'off';

interface ImageCaptureLike {
  takePhoto: (settings?: { fillLightMode?: 'auto' | 'flash' | 'off' }) => Promise<Blob>;
}

const FLASH_MODE_STORAGE_KEY = 'iscan_camera_flash_mode';

function readInitialFlashMode(): FlashMode {
  try {
    const saved = localStorage.getItem(FLASH_MODE_STORAGE_KEY);
    if (saved === 'auto' || saved === 'on' || saved === 'off') return saved;
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

function measureVideoBrightness(video: HTMLVideoElement): number {
  try {
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 24;
    const ctx = c.getContext('2d');
    if (!ctx) return 140;
    ctx.drawImage(video, 0, 0, 32, 24);
    const data = ctx.getImageData(0, 0, 32, 24).data;
    let sum = 0;
    const count = 32 * 24;
    for (let i = 0; i < data.length; i += 4) {
      sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }
    return sum / count;
  } catch {
    return 140;
  }
}

async function blobToJpegDataUrl(blob: Blob, quality: number, maxDim = 2400): Promise<string> {
  const url = URL.createObjectURL(blob);
  let canvas: HTMLCanvasElement | null = null;
  try {
    const img = await loadImage(url);
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
    canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    if (canvas) {
      canvas.width = 1;
      canvas.height = 1;
    }
    URL.revokeObjectURL(url);
  }
}

interface CaptureViewProps {
  lang: Language;
  t: TranslationSchema['capture'];
  pages: ScannedPage[];
  activePageId: string | null;
  activeBatchName?: string | null;
  retakeTargetPage?: ScannedPage | null;
  captureMode: CaptureMode;
  onChangeMode: (mode: CaptureMode) => void;
  onAddImage: (
    dataUrl: string,
    opts?: {
      autoCorners?: boolean;
      suggestedCorners?: ScannedPage['corners'];
      cardRole?: 'none' | 'front' | 'back';
      title?: string;
      defaultEnhancements?: Partial<EnhancementSettings>;
      timestampWatermark?: boolean;
      replacePageId?: string;
      batchName?: string;
      preferFastLocal?: boolean;
      deferBatchSave?: boolean;
    }
  ) => Promise<ScannedPage>;
  onStartNewBatch?: () => void;
  onStartRetakePage?: (id: string) => void;
  onCancelRetake?: () => void;
  onRetakeCompleted?: () => void;
  onSelectPage: (id: string) => void;
  onRotatePage: (id: string) => void;
  onDeletePage: (id: string) => void;
  onMovePage: (id: string, delta: -1 | 1) => void;
  onNavigateEdit: (
    pageId: string,
    subTab?: 'perspective' | 'clean' | 'retouch' | 'watermark' | 'signature',
    retouchTool?: 'erase' | 'blur'
  ) => void;
  onNavigateBatchReview: (pageId?: string, preferCard?: boolean) => void;
  onNavigateCardA4: () => void;
  onSelectIdPreset?: (widthMm: number, heightMm: number) => void;
  onNavigateOcr: (mode: 'word' | 'excel') => void;
  onOpenTools: () => void;
  onCloseCamera: () => void;
  onLoadSampleIdPair: () => Promise<void>;
}

const CAROUSEL_MODES: { id: CaptureMode; labelAr: string; labelEn: string }[] = [
  { id: 'id-card', labelAr: 'بطاقة ID', labelEn: 'ID Card' },
  { id: 'smart-erase', labelAr: 'المحو الذكي', labelEn: 'Smart Erase' },
  { id: 'batch', labelAr: 'دفعة', labelEn: 'Batch' },
  { id: 'single', labelAr: 'فردي', labelEn: 'Single' },
  { id: 'signature', labelAr: 'التوقيع', labelEn: 'Signature' },
  { id: 'to-word', labelAr: 'إلى Word', labelEn: 'To Word' },
  { id: 'ocr', labelAr: 'استخراج النص', labelEn: 'OCR Text' },
  { id: 'timestamp', labelAr: 'الطابع الزمني', labelEn: 'Timestamp' },
  { id: 'to-excel', labelAr: 'إلى Excel', labelEn: 'To Excel' },
  { id: 'whiteboard', labelAr: 'سبورة بيضاء', labelEn: 'Whiteboard' },
  { id: 'qr', labelAr: 'مسح الرمز', labelEn: 'QR Code' },
];

export const CaptureView: React.FC<CaptureViewProps> = ({
  lang,
  t,
  pages,
  activePageId,
  activeBatchName,
  retakeTargetPage,
  captureMode,
  onChangeMode,
  onAddImage,
  onStartNewBatch,
  onStartRetakePage,
  onCancelRetake,
  onRetakeCompleted,
  onSelectPage,
  onRotatePage,
  onDeletePage,
  onMovePage,
  onNavigateEdit,
  onNavigateBatchReview,
  onNavigateCardA4,
  onSelectIdPreset,
  onNavigateOcr,
  onOpenTools,
  onCloseCamera,
  onLoadSampleIdPair,
}) => {
  const isRtl = lang === 'ar';
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const carouselRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const [cameraStatus, setCameraStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [activeDeviceIndex, setActiveDeviceIndex] = useState<number>(0);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [flashMode, setFlashMode] = useState<FlashMode>(() => readInitialFlashMode());
  const [showFlashMenu, setShowFlashMenu] = useState(false);
  const flashModeRef = useRef<FlashMode>(flashMode);
  flashModeRef.current = flashMode;
  const torchOnRef = useRef(false);
  torchOnRef.current = torchOn;
  const [hdEnabled, setHdEnabled] = useState(true);
  const [showAlignGrid, setShowAlignGrid] = useState(true);
  const [idSideStep, setIdSideStep] = useState<'front' | 'back'>('front');
  const [idCardPreset, setIdCardPreset] = useState<'general' | 'id' | 'passport'>('id');
  const [idCardIntroDismissed, setIdCardIntroDismissed] = useState(false);
  const [lastCapturedFrontUrl, setLastCapturedFrontUrl] = useState<string | null>(null);
  const [subShootStyle, setSubShootStyle] = useState<'single' | 'batch'>('single');
  const [showSamples, setShowSamples] = useState(false);
  const [showBatchSheet, setShowBatchSheet] = useState(false);
  const [flashEffect, setFlashEffect] = useState(false);
  const [screenFillFlash, setScreenFillFlash] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);

  // Silent Frame Steadiness for Optional Auto-Snap (no moving contour borders shown during aim)
  const [autoSnap, setAutoSnap] = useState(false);
  const [autoSnapStep, setAutoSnapStep] = useState(0);
  const prevLumaSampleRef = useRef<Uint8Array | null>(null);
  const steadyTicksRef = useRef(0);
  const lastAutoSnapAtRef = useRef(0);

  // QR Scanner live state when captureMode === 'qr'
  const [qrResult, setQrResult] = useState<{ rawValue: string; format: string } | null>(null);
  const [qrCopied, setQrCopied] = useState(false);

  const applyHardwareTorch = useCallback(async (desired: boolean): Promise<boolean> => {
    const track = streamRef.current?.getVideoTracks()[0];
    // 1. Standard Chromium / Android WebView advanced constraint
    if (track && typeof track.applyConstraints === 'function') {
      try {
        await track.applyConstraints({
          advanced: [{ torch: desired } as MediaTrackConstraintSet],
        });
        setTorchOn(desired);
        torchOnRef.current = desired;
        if (desired) setTorchSupported(true);
        return true;
      } catch {
        // 2. Direct constraint fallback for older WebViews
        try {
          await track.applyConstraints({ torch: desired } as unknown as MediaTrackConstraints);
          setTorchOn(desired);
          torchOnRef.current = desired;
          if (desired) setTorchSupported(true);
          return true;
        } catch {
          // continue to Android native bridge fallback
        }
      }
    }

    // 3. Android Native Camera2 CameraManager torch bridge
    const nativeResult = nativeSetTorchMode(desired);
    if (nativeResult === 'ok') {
      setTorchOn(desired);
      torchOnRef.current = desired;
      if (desired) setTorchSupported(true);
      return true;
    }

    if (!desired) {
      setTorchOn(false);
      torchOnRef.current = false;
    }
    return false;
  }, []);

  const stopStream = useCallback(() => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (torchOnRef.current && track && typeof track.applyConstraints === 'function') {
      void track
        .applyConstraints({ advanced: [{ torch: false } as MediaTrackConstraintSet] })
        .catch(() => {});
    }
    nativeSetTorchMode(false);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setTorchOn(false);
    torchOnRef.current = false;
    setTorchSupported(false);
  }, []);

  const startCamera = useCallback(
    async (preferredFacing: 'environment' | 'user', deviceId?: string, hd = true) => {
      stopStream();
      setCameraStatus('loading');

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraStatus('error');
        return;
      }

      const idealW = hd ? 1920 : 1280;
      const idealH = hd ? 1080 : 720;

      try {
        const videoConstraints: MediaTrackConstraints = deviceId
          ? { deviceId: { exact: deviceId }, width: { ideal: idealW }, height: { ideal: idealH } }
          : {
              facingMode: { ideal: preferredFacing },
              width: { ideal: idealW },
              height: { ideal: idealH },
            };

        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false,
        });

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        const detectTorch = () => {
          const activeTrack = streamRef.current?.getVideoTracks()[0];
          let supported = false;
          if (activeTrack && typeof activeTrack.getCapabilities === 'function') {
            try {
              const caps = activeTrack.getCapabilities() as MediaTrackCapabilities & {
                torch?: boolean;
              };
              supported = Boolean(caps?.torch);
            } catch {
              supported = false;
            }
          }
          if (!supported && preferredFacing === 'environment' && isNativeTorchAvailable()) {
            supported = true;
          }
          setTorchSupported(supported);
        };

        detectTorch();
        // Android WebView often populates torch capabilities shortly after playback starts
        window.setTimeout(detectTorch, 380);

        const allDevices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        const videoInputs = allDevices.filter((d) => d.kind === 'videoinput');
        setDevices(videoInputs);

        setCameraStatus('ready');
        if (flashModeRef.current === 'on' && preferredFacing === 'environment') {
          window.setTimeout(() => {
            void applyHardwareTorch(true);
          }, 220);
        }
      } catch {
        setCameraStatus('error');
      }
    },
    [applyHardwareTorch, stopStream]
  );

  useEffect(() => {
    startCamera(facingMode, undefined, hdEnabled);
    return () => {
      stopStream();
    };
  }, [facingMode, hdEnabled, startCamera, stopStream]);

  // Center selected mode button smoothly inside horizontal carousel
  useEffect(() => {
    const el = carouselRefs.current[captureMode];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [captureMode]);

  // Live QR/Barcode detection (BarcodeDetector + pure-JS jsQR fallback)
  useEffect(() => {
    if (captureMode !== 'qr' || cameraStatus !== 'ready') return;

    const timer = setInterval(async () => {
      const video = videoRef.current;
      if (!video || video.readyState < 2) return;
      const found = await decodeQrFromVideo(video);
      if (found) {
        setQrResult(found);
      }
    }, 450);

    return () => clearInterval(timer);
  }, [captureMode, cameraStatus]);

  const handleSwitchCamera = async () => {
    if (devices.length > 1) {
      const nextIdx = (activeDeviceIndex + 1) % devices.length;
      setActiveDeviceIndex(nextIdx);
      await startCamera(facingMode, devices[nextIdx].deviceId, hdEnabled);
    } else {
      setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
    }
  };

  const handleSelectFlashMode = async (nextMode: FlashMode) => {
    setFlashMode(nextMode);
    setShowFlashMenu(false);
    try {
      localStorage.setItem(FLASH_MODE_STORAGE_KEY, nextMode);
    } catch {
      // ignore storage errors
    }

    if (nextMode === 'on') {
      if (facingMode === 'user') {
        await applyHardwareTorch(false);
        showToast(
          isRtl
            ? 'سيتم استخدام إضاءة الشاشة عند التقاط الصورة بالكاميرا الأمامية'
            : 'Screen flash will illuminate the shot on the front camera'
        );
        return;
      }
      const ok = await applyHardwareTorch(true);
      showToast(
        ok
          ? isRtl
            ? 'تم تشغيل الفلاش المستمر'
            : 'Flash torch turned ON'
          : isRtl
            ? 'سيتم محاولة تشغيل الفلاش تلقائياً عند لحظة التصوير'
            : 'Hardware flash will trigger on shutter capture'
      );
    } else {
      await applyHardwareTorch(false);
      showToast(
        nextMode === 'auto'
          ? isRtl
            ? 'وضع الفلاش: تلقائي عند الإضاءة الضعيفة'
            : 'Flash mode: Auto in low light'
          : isRtl
            ? 'تم إيقاف الفلاش'
            : 'Flash turned OFF'
      );
    }
  };

  const handleToggleTorch = async () => {
    if (torchOn) {
      await handleSelectFlashMode('off');
    } else {
      await handleSelectFlashMode('on');
    }
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  };

  const routeAfterAdding = useCallback(
    (addedId: string, countAdded = 1, fromUpload = false, addedPreviewUrl?: string) => {
      if (captureMode === 'id-card') {
        setIdCardIntroDismissed(true);
        if (countAdded >= 2) {
          setIdSideStep('front');
          setLastCapturedFrontUrl(null);
          onNavigateCardA4();
        } else if (idSideStep === 'front') {
          if (addedPreviewUrl) setLastCapturedFrontUrl(addedPreviewUrl);
          showToast(
            isRtl
              ? 'تم حفظ وجه البطاقة — صوّر ظهر البطاقة الآن ليُدمجا في ورقة A4 واحدة'
              : 'Front saved — now capture the back to combine on 1 A4 sheet'
          );
          setIdSideStep('back');
        } else {
          showToast(
            isRtl
              ? 'تم دمج وجه وظهر البطاقة في ورقة A4 واحدة'
              : 'Both sides combined on a single A4 sheet'
          );
          setIdSideStep('front');
          setLastCapturedFrontUrl(null);
          onNavigateCardA4();
        }
        return;
      }

      if (fromUpload || countAdded > 1) {
        onNavigateBatchReview(addedId, false);
        return;
      }

      if (captureMode === 'batch' || (subShootStyle === 'batch' && captureMode !== 'single')) {
        showToast(t.capturedToast);
        return;
      }

      switch (captureMode) {
        case 'signature':
          onNavigateEdit(addedId, 'signature');
          break;
        case 'smart-erase':
          onNavigateEdit(addedId, 'retouch', 'erase');
          break;
        case 'timestamp':
          onNavigateEdit(addedId, 'watermark');
          break;
        case 'to-word':
        case 'ocr':
          onNavigateOcr('word');
          break;
        case 'to-excel':
          onNavigateOcr('excel');
          break;
        default:
          onNavigateBatchReview(addedId, false);
          break;
      }
    },
    [
      captureMode,
      idSideStep,
      isRtl,
      onNavigateBatchReview,
      onNavigateCardA4,
      onNavigateEdit,
      onNavigateOcr,
      subShootStyle,
      t.capturedToast,
    ]
  );

  const buildEnhancementsForMode = (): Partial<EnhancementSettings> | undefined => {
    if (captureMode === 'whiteboard') {
      return { filter: 'bw_contrast', shadowRemoval: 90, glareReduction: 60, contrast: 22 };
    }
    return undefined;
  };

  const handleCapture = async () => {
    if (captureMode === 'qr') {
      photoInputRef.current?.click();
      return;
    }

    const video = videoRef.current;
    if (!video || cameraStatus !== 'ready' || busy) return;

    setShowFlashMenu(false);
    const track = streamRef.current?.getVideoTracks()[0] ?? null;
    const quality = hdEnabled ? 0.94 : 0.86;
    const avgLuma = flashMode === 'auto' ? measureVideoBrightness(video) : 140;
    const needsFlash = flashMode === 'on' || (flashMode === 'auto' && avgLuma < 88);

    setBusy(true);
    let dataUrl: string | null = null;
    let pulsedTorch = false;

    try {
      if (needsFlash && facingMode === 'environment' && track) {
        // 1. Prefer real Camera2 shutter flash via ImageCapture API when supported
        const ImageCaptureCtor = (
          window as unknown as { ImageCapture?: new (t: MediaStreamTrack) => ImageCaptureLike }
        ).ImageCapture;
        if (ImageCaptureCtor) {
          try {
            const ic = new ImageCaptureCtor(track);
            const photoBlob = await ic.takePhoto({
              fillLightMode: flashMode === 'on' ? 'flash' : 'auto',
            });
            dataUrl = await blobToJpegDataUrl(photoBlob, quality, hdEnabled ? 2400 : 1600);
          } catch {
            dataUrl = null;
          }
        }

        // 2. Fallback: temporarily turn hardware torch ON and wait for auto-exposure to settle
        if (!dataUrl && !torchOnRef.current) {
          pulsedTorch = await applyHardwareTorch(true);
          if (pulsedTorch) {
            await new Promise((r) => setTimeout(r, 300));
          }
        }
      }

      // 3. Soft white screen-fill flash fallback when no hardware LED could fire
      if (!dataUrl && needsFlash && !torchOnRef.current && !pulsedTorch) {
        setScreenFillFlash(true);
        await new Promise((r) => setTimeout(r, 180));
      }

      if (!dataUrl) {
        const w = video.videoWidth || 1280;
        const h = video.videoHeight || 720;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(video, 0, 0, w, h);
        dataUrl = canvas.toDataURL('image/jpeg', quality);
      }

      setFlashEffect(true);
      setTimeout(() => setFlashEffect(false), 160);
    } finally {
      setScreenFillFlash(false);
      if (pulsedTorch) {
        await applyHardwareTorch(false);
      }
    }

    const wasRetake = Boolean(retakeTargetPage);
    try {
      const role = captureMode === 'id-card' ? idSideStep : 'none';
      const added = await onAddImage(dataUrl, {
        autoCorners: true,
        cardRole: role,
        defaultEnhancements: buildEnhancementsForMode(),
        timestampWatermark: captureMode === 'timestamp',
        replacePageId: retakeTargetPage?.id,
      });
      if (wasRetake) {
        onRetakeCompleted?.();
      } else {
        routeAfterAdding(added.id, 1, false, added.processedDataUrl);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCaptureRef = useRef<() => void>(() => {});
  handleCaptureRef.current = () => {
    void handleCapture();
  };

  // Silent frame-stability check ONLY when optional Auto-Snap is toggled on (never draws moving edges)
  useEffect(() => {
    if (!autoSnap || cameraStatus !== 'ready' || captureMode === 'qr' || showSamples || busy) {
      setAutoSnapStep(0);
      prevLumaSampleRef.current = null;
      steadyTicksRef.current = 0;
      return;
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const timer = setInterval(() => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
      const sampleW = 64;
      const sampleH = 48;
      if (canvas.width !== sampleW || canvas.height !== sampleH) {
        canvas.width = sampleW;
        canvas.height = sampleH;
      }
      ctx.drawImage(video, 0, 0, sampleW, sampleH);
      const { data } = ctx.getImageData(0, 0, sampleW, sampleH);
      const curr = new Uint8Array(sampleW * sampleH);
      for (let i = 0; i < curr.length; i++) {
        const p = i * 4;
        curr[i] = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
      }

      const prev = prevLumaSampleRef.current;
      if (prev) {
        let diffSum = 0;
        for (let i = 0; i < curr.length; i++) {
          diffSum += Math.abs(curr[i] - prev[i]);
        }
        const meanDiff = diffSum / curr.length;
        if (meanDiff < 3.8) {
          steadyTicksRef.current += 1;
        } else {
          steadyTicksRef.current = 0;
        }
      } else {
        steadyTicksRef.current = 1;
      }

      prevLumaSampleRef.current = curr;
      setAutoSnapStep(Math.min(3, steadyTicksRef.current));

      const now = Date.now();
      if (steadyTicksRef.current >= 3 && now - lastAutoSnapAtRef.current > 2400) {
        steadyTicksRef.current = 0;
        setAutoSnapStep(0);
        prevLumaSampleRef.current = null;
        lastAutoSnapAtRef.current = now;
        handleCaptureRef.current();
      }
    }, 320);

    return () => clearInterval(timer);
  }, [cameraStatus, captureMode, showSamples, busy, autoSnap]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    if (captureMode === 'qr') {
      try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = reject;
          reader.readAsDataURL(files[0]);
        });
        const img = await loadImage(dataUrl);
        const found = await decodeQrFromImage(img);
        if (found) {
          setQrResult(found);
        } else {
          showToast(isRtl ? 'لم يُعثر على رمز QR في الصورة' : 'No QR code detected');
        }
      } finally {
        e.target.value = '';
      }
      return;
    }

    setBusy(true);
    const wasRetake = Boolean(retakeTargetPage);
    const effectiveFiles = wasRetake ? [files[0]] : Array.from(files);
    const isMultiBatch = effectiveFiles.length > 1;
    const preferFastLocal = effectiveFiles.length > 2;
    setUploadProgress({ done: 0, total: effectiveFiles.length });
    let firstAddedId: string | null = null;
    let lastAddedPreviewUrl: string | undefined;
    let totalAddedCount = 0;
    let failedCount = 0;
    try {
      for (let i = 0; i < effectiveFiles.length; i++) {
        const file = effectiveFiles[i];
        try {
          if (isPdfFile(file)) {
            const rendered = await renderPdfToImages(file, {
              scale: 1.65,
              maxPages: wasRetake ? 1 : 30,
            });
            for (let pIdx = 0; pIdx < rendered.length; pIdx++) {
              const added = await onAddImage(rendered[pIdx].dataUrl, {
                autoCorners: true,
                title: `${file.name.replace(/\.pdf$/i, '')} - ${pIdx + 1}`,
                defaultEnhancements: buildEnhancementsForMode(),
                timestampWatermark: captureMode === 'timestamp',
                replacePageId: wasRetake ? retakeTargetPage?.id : undefined,
                preferFastLocal: preferFastLocal || rendered.length > 2,
                deferBatchSave: rendered.length > 1 && pIdx < rendered.length - 1,
              });
              if (!firstAddedId) firstAddedId = added.id;
              lastAddedPreviewUrl = added.processedDataUrl;
              totalAddedCount += 1;
            }
          } else {
            const dataUrl = await readAndNormalizeImageFile(file);
            const role =
              captureMode === 'id-card'
                ? i === 0
                  ? idSideStep
                  : idSideStep === 'front'
                    ? 'back'
                    : 'front'
                : 'none';
            const added = await onAddImage(dataUrl, {
              autoCorners: true,
              cardRole: role,
              defaultEnhancements: buildEnhancementsForMode(),
              timestampWatermark: captureMode === 'timestamp',
              replacePageId: wasRetake ? retakeTargetPage?.id : undefined,
              preferFastLocal,
              deferBatchSave: isMultiBatch && i < effectiveFiles.length - 1,
            });
            if (!firstAddedId) firstAddedId = added.id;
            lastAddedPreviewUrl = added.processedDataUrl;
            totalAddedCount += 1;
          }
        } catch (err) {
          failedCount += 1;
          console.warn('Skipped unreadable file in CaptureView:', file?.name, err);
        }
        setUploadProgress({ done: i + 1, total: effectiveFiles.length });
        if (isMultiBatch) {
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      if (firstAddedId) {
        if (failedCount > 0) {
          showToast(
            isRtl
              ? `تم استيراد ${totalAddedCount} صفحة (تعذّرت قراءة ${failedCount} ملف)`
              : `Imported ${totalAddedCount} page(s) (${failedCount} skipped)`
          );
        }
        if (wasRetake) {
          onRetakeCompleted?.();
        } else {
          routeAfterAdding(firstAddedId, Math.max(1, totalAddedCount), true, lastAddedPreviewUrl);
        }
      } else if (failedCount > 0) {
        showToast(
          isRtl
            ? 'تعذّرت قراءة الصور المختارة'
            : 'Could not read the selected image(s)'
        );
      }
    } finally {
      setBusy(false);
      setUploadProgress(null);
      e.target.value = '';
    }
  };

  const handleLoadSampleDoc = async () => {
    setBusy(true);
    try {
      const sample = generateSampleDocument();
      const added = await onAddImage(sample.dataUrl, {
        suggestedCorners: sample.suggestedCorners,
        title: isRtl ? 'مستند تجريبي' : 'Sample Document',
        defaultEnhancements: buildEnhancementsForMode(),
        timestampWatermark: captureMode === 'timestamp',
      });
      setShowSamples(false);
      routeAfterAdding(added.id, 1);
    } finally {
      setBusy(false);
    }
  };

  const handleLoadSampleCard = async (side: 'front' | 'back') => {
    setBusy(true);
    try {
      const sample = generateSampleIdCard(side);
      const added = await onAddImage(sample.dataUrl, {
        suggestedCorners: sample.suggestedCorners,
        cardRole: side,
        title:
          side === 'front'
            ? isRtl
              ? 'وجه البطاقة'
              : 'ID Card Front'
            : isRtl
              ? 'ظهر البطاقة'
              : 'ID Card Back',
      });
      setShowSamples(false);
      setIdCardIntroDismissed(true);
      if (side === 'front') {
        setLastCapturedFrontUrl(added.processedDataUrl);
        setIdSideStep('back');
        showToast(
          isRtl
            ? 'تم إضافة وجه البطاقة — التقط أو اختر الظهر الآن'
            : 'Front added — capture or select back side now'
        );
      } else {
        setIdSideStep('front');
        setLastCapturedFrontUrl(null);
        onNavigateCardA4();
      }
    } finally {
      setBusy(false);
    }
  };

  const modeHint = (() => {
    switch (captureMode) {
      case 'qr':
        return isRtl
          ? 'مسح رمز QR / الرمز الشريطي'
          : 'Scan QR Code / Barcode';
      case 'ocr':
        return isRtl ? 'استخراج النصوص العربية والإنجليزية' : 'Bilingual Text Extraction';
      case 'to-word':
        return isRtl ? 'التصوير والتحويل المباشر إلى Word' : 'Scan directly to Word (.docx)';
      case 'to-excel':
        return isRtl ? 'استخراج الجداول إلى Excel (.xlsx)' : 'Extract Tables to Excel (.xlsx)';
      case 'signature':
        return isRtl ? 'التقاط المستند لإضافة توقيعك' : 'Capture document to sign';
      case 'timestamp':
        return isRtl ? 'إضافة التاريخ والوقت تلقائياً' : 'Auto Timestamp Watermark';
      case 'whiteboard':
        return isRtl ? 'تصوير السبورة وإزالة اللمعان' : 'Whiteboard & Glare Cleanup';
      case 'smart-erase':
        return isRtl ? 'التقاط لمحو الشوائب والعلامات' : 'Capture for Spot Eraser';
      default:
        return null;
    }
  })();

  const showSingleBatchToggle =
    captureMode === 'ocr' ||
    captureMode === 'to-word' ||
    captureMode === 'to-excel' ||
    captureMode === 'timestamp';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Immersive Dark Camera Studio (Full-Screen on Mobile matching Screenshots 1-5) */}
      <div className="fixed inset-0 z-50 lg:static lg:inset-auto lg:z-auto lg:col-span-8 bg-slate-950 text-white lg:rounded-3xl overflow-hidden flex flex-col justify-between lg:min-h-[680px]">
        {/* Hidden File Inputs */}
        <input
          ref={photoInputRef}
          type="file"
          accept="image/*"
          multiple={captureMode !== 'qr'}
          className="hidden"
          onChange={handleFileUpload}
        />
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,application/pdf,.pdf"
          multiple
          className="hidden"
          onChange={handleFileUpload}
        />

        {/* Top Camera Controls Bar (Matches Screenshots 1-5: Close, HD, Torch, Flip Camera, Auto-Snap, Samples) */}
        <div className="px-4 py-3 flex items-center justify-between gap-2 bg-slate-950/90 z-20 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSwitchCamera}
              aria-label={t.switchCamera}
              className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-white/10 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <RefreshCw className="w-5 h-5" />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowFlashMenu((open) => !open)}
                aria-label={
                  flashMode === 'auto'
                    ? isRtl
                      ? 'الفلاش تلقائي'
                      : 'Flash Auto'
                    : flashMode === 'on'
                      ? t.flashOn
                      : t.flashOff
                }
                aria-expanded={showFlashMenu}
                className={`relative min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                  flashMode === 'on'
                    ? 'bg-amber-400 text-slate-950 shadow-sm'
                    : flashMode === 'auto'
                      ? 'bg-white/10 hover:bg-white/20 text-white'
                      : 'hover:bg-white/10 text-slate-300'
                }`}
              >
                {flashMode === 'off' ? (
                  <ZapOff className="w-5 h-5" />
                ) : (
                  <Zap
                    className={`w-5 h-5 ${flashMode === 'on' ? 'fill-slate-950' : 'fill-white/20'}`}
                  />
                )}
                {flashMode === 'auto' && (
                  <span className="absolute bottom-1 end-1 text-[9px] font-black leading-none text-teal-300">
                    A
                  </span>
                )}
              </button>

              {showFlashMenu && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setShowFlashMenu(false)}
                    aria-hidden="true"
                  />
                  <div
                    dir={isRtl ? 'rtl' : 'ltr'}
                    className="absolute top-12 start-0 z-40 flex items-center gap-1 bg-slate-900/95 border border-white/15 backdrop-blur-md rounded-2xl p-1.5 shadow-2xl whitespace-nowrap"
                  >
                    <button
                      type="button"
                      onClick={() => void handleSelectFlashMode('auto')}
                      className={`min-h-[38px] px-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                        flashMode === 'auto'
                          ? 'bg-teal-500 text-slate-950'
                          : 'text-white hover:bg-white/10'
                      }`}
                    >
                      <span className="relative inline-flex">
                        <Zap className="w-4 h-4" />
                        <span className="text-[8px] font-black -ms-0.5 mt-1.5">A</span>
                      </span>
                      <span>{isRtl ? 'تلقائي' : 'Auto'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSelectFlashMode('on')}
                      className={`min-h-[38px] px-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                        flashMode === 'on'
                          ? 'bg-amber-400 text-slate-950'
                          : 'text-white hover:bg-white/10'
                      }`}
                    >
                      <Zap className="w-4 h-4 fill-current" />
                      <span>{isRtl ? 'تشغيل' : 'On'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSelectFlashMode('off')}
                      className={`min-h-[38px] px-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                        flashMode === 'off'
                          ? 'bg-white text-slate-950'
                          : 'text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      <ZapOff className="w-4 h-4" />
                      <span>{isRtl ? 'إيقاف' : 'Off'}</span>
                    </button>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setHdEnabled((h) => !h)}
              className={`min-h-[34px] px-2 rounded-lg border text-[11px] font-bold tracking-wider transition-colors cursor-pointer ${
                hdEnabled
                  ? 'border-white text-white bg-white/15'
                  : 'border-slate-600 text-slate-400'
              }`}
            >
              HD
            </button>

            {captureMode !== 'qr' && (
              <>
                <button
                  type="button"
                  onClick={() => setAutoSnap((a) => !a)}
                  className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                    autoSnap
                      ? 'border-teal-400 bg-teal-600 text-white'
                      : 'border-slate-600 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {isRtl ? 'التقاط تلقائي' : 'Auto Snap'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAlignGrid((g) => !g)}
                  title={isRtl ? 'شبكة محاذاة لاستقامة المستند' : 'Alignment guide grid'}
                  aria-pressed={showAlignGrid}
                  className={`min-h-[34px] px-2 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer ${
                    showAlignGrid
                      ? 'border-teal-400/80 bg-teal-500/20 text-teal-200'
                      : 'border-slate-600 text-slate-400 hover:bg-white/10'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{isRtl ? 'شبكة' : 'Grid'}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setShowSamples((s) => !s)}
              className={`min-h-[36px] px-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                showSamples ? 'bg-teal-600 text-white' : 'bg-white/10 hover:bg-white/15 text-teal-300'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              <span className="hidden sm:inline">{t.sampleBtn}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onCloseCamera}
            aria-label={isRtl ? 'إغلاق الكاميرا' : 'Close Camera'}
            className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-white/10 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Camera Viewfinder Area */}
        <div className="relative flex-1 bg-slate-950 overflow-hidden flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className={`w-full h-full object-cover ${cameraStatus === 'ready' ? 'opacity-100' : 'opacity-0'}`}
          />

          {screenFillFlash && (
            <div className="fixed inset-0 bg-white pointer-events-none z-50" />
          )}

          {flashEffect && <div className="absolute inset-0 bg-white/80 pointer-events-none z-20" />}

          {/* Retake Mode Banner */}
          {retakeTargetPage && (
            <div className="absolute top-3 inset-x-3 z-20 flex items-center justify-between gap-2 bg-amber-500 text-slate-950 px-3.5 py-2 rounded-2xl shadow-lg">
              <div className="min-w-0 flex items-center gap-2 text-xs sm:text-sm font-extrabold">
                <Camera className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {isRtl
                    ? `إعادة التقاط / استبدال: ${retakeTargetPage.title}`
                    : `Retake / Replace: ${retakeTargetPage.title}`}
                </span>
              </div>
              {onCancelRetake && (
                <button
                  type="button"
                  onClick={onCancelRetake}
                  className="min-h-[30px] px-2.5 rounded-xl bg-slate-950 text-white text-[11px] font-bold shrink-0 cursor-pointer"
                >
                  {isRtl ? 'إلغاء' : 'Cancel'}
                </button>
              )}
            </div>
          )}

          {/* Top Floating Context Hint (Matches Screenshot 1 & 5) */}
          {!retakeTargetPage && modeHint && cameraStatus === 'ready' && (
            <div className="absolute top-3 inset-x-4 flex justify-center pointer-events-none z-10">
              <div className="bg-slate-950/75 backdrop-blur-md border border-white/15 text-white text-xs sm:text-sm font-medium px-4 py-2 rounded-2xl text-center">
                {modeHint}
              </div>
            </div>
          )}

          {/* Mode-Specific Viewfinder Overlays */}
          {cameraStatus === 'ready' && (
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center p-6">
              {captureMode === 'qr' ? (
                <div className="flex flex-col items-center gap-5">
                  <div className="w-56 h-56 sm:w-64 sm:h-64 relative">
                    <div className="absolute top-0 left-0 w-9 h-9 border-t-4 border-l-4 border-white" />
                    <div className="absolute top-0 right-0 w-9 h-9 border-t-4 border-r-4 border-white" />
                    <div className="absolute bottom-0 left-0 w-9 h-9 border-b-4 border-l-4 border-white" />
                    <div className="absolute bottom-0 right-0 w-9 h-9 border-b-4 border-r-4 border-white" />
                    <div className="absolute inset-x-2 top-1/2 h-0.5 bg-gradient-to-r from-transparent via-teal-400 to-transparent shadow-[0_0_12px_#2dd4bf]" />
                  </div>
                  {(torchSupported || facingMode === 'environment') && (
                    <button
                      type="button"
                      onClick={handleToggleTorch}
                      className={`pointer-events-auto min-h-[40px] px-4 py-1.5 rounded-2xl backdrop-blur-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                        torchOn
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-white/20 hover:bg-white/30 text-white'
                      }`}
                    >
                      <Flashlight className="w-4 h-4" />
                      <span>
                        {torchOn
                          ? isRtl
                            ? 'إطفاء الضوء'
                            : 'Turn Off Torch'
                          : isRtl
                            ? 'إشعال الضوء'
                            : 'Turn On Torch'}
                      </span>
                    </button>
                  )}
                </div>
              ) : captureMode === 'id-card' ? (
                <div
                  className={`w-full max-w-[330px] aspect-[85.6/54] border-2 rounded-xl relative shadow-[0_0_0_9999px_rgba(2,6,23,0.48)] transition-colors duration-200 ${
                    autoSnap && autoSnapStep >= 2
                      ? 'border-amber-400 ring-4 ring-amber-400/25'
                      : 'border-teal-400/90'
                  }`}
                >
                  <div className="absolute -top-9 inset-x-0 text-center">
                    <span className="inline-block bg-slate-950/85 text-white text-xs font-medium px-3 py-1 rounded-xl">
                      {idSideStep === 'front' ? t.idStepFront : t.idStepBack}
                    </span>
                  </div>
                  {/* Auto-snap 3-step stability bars inside ID frame */}
                  {autoSnap && (
                    <div className="absolute bottom-2 inset-x-0 flex items-center justify-center gap-1.5">
                      {[1, 2, 3].map((step) => (
                        <span
                          key={step}
                          className={`h-1.5 w-6 rounded-full transition-colors ${
                            autoSnapStep >= step ? 'bg-amber-400' : 'bg-white/25'
                          }`}
                        />
                      ))}
                    </div>
                  )}
                  {idSideStep === 'back' &&
                    (lastCapturedFrontUrl ||
                      pages.find((p) => p.cardRole === 'front')?.processedDataUrl) && (
                      <div className="absolute -bottom-16 inset-x-0 flex justify-center">
                        <div className="flex items-center gap-2 bg-slate-950/90 border border-teal-400/50 rounded-xl px-2.5 py-1.5 shadow-lg">
                          <img
                            src={
                              lastCapturedFrontUrl ||
                              pages.find((p) => p.cardRole === 'front')?.processedDataUrl ||
                              ''
                            }
                            alt="Front"
                            className="w-10 h-6.5 object-cover rounded border border-white/40 bg-white"
                          />
                          <span className="text-[11px] font-bold text-teal-300">
                            {isRtl
                              ? 'الوجه ✓ · سيُدمج مع الظهر في ورقة A4 واحدة'
                              : 'Front ✓ · merging onto 1 A4 sheet'}
                          </span>
                        </div>
                      </div>
                    )}
                  {showAlignGrid && (
                    <div className="absolute inset-0 pointer-events-none">
                      <div className="absolute inset-y-0 left-1/3 w-px bg-white/20" />
                      <div className="absolute inset-y-0 left-2/3 w-px bg-white/20" />
                      <div className="absolute inset-x-0 top-1/3 h-px bg-white/20" />
                      <div className="absolute inset-x-0 top-2/3 h-px bg-white/20" />
                      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-5 border border-teal-300/45 rounded-full" />
                    </div>
                  )}
                </div>
              ) : (
                <div className="w-[84%] h-[82%] border border-white/25 rounded-xl relative">
                  <div className="absolute -top-0.5 -left-0.5 w-6 h-6 border-t-4 border-l-4 border-teal-400 rounded-tl-lg" />
                  <div className="absolute -top-0.5 -right-0.5 w-6 h-6 border-t-4 border-r-4 border-teal-400 rounded-tr-lg" />
                  <div className="absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-4 border-l-4 border-teal-400 rounded-bl-lg" />
                  <div className="absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-4 border-r-4 border-teal-400 rounded-br-lg" />
                  {showAlignGrid && (
                    <div className="absolute inset-0 pointer-events-none">
                      <div className="absolute inset-y-0 left-1/3 w-px bg-white/20" />
                      <div className="absolute inset-y-0 left-2/3 w-px bg-white/20" />
                      <div className="absolute inset-x-0 top-1/3 h-px bg-white/20" />
                      <div className="absolute inset-x-0 top-2/3 h-px bg-white/20" />
                      <div className="absolute inset-x-6 top-1/2 h-px border-t border-dashed border-teal-300/30" />
                      <div className="absolute inset-y-6 left-1/2 w-px border-l border-dashed border-teal-300/30" />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {cameraStatus === 'ready' && autoSnap && autoSnapStep > 0 && captureMode !== 'qr' && (
            <div className="pointer-events-none absolute top-14 inset-x-0 flex justify-center z-20">
              <div className="bg-amber-400 text-slate-950 text-[11px] font-extrabold px-3 py-1 rounded-full shadow-md">
                {isRtl ? 'لا تتحرك — جاري الالتقاط التلقائي...' : 'Hold steady — Auto-snapping...'}
              </div>
            </div>
          )}

          {cameraStatus === 'ready' && !modeHint && !retakeTargetPage && captureMode !== 'qr' && (
            <div className="pointer-events-none absolute top-3 inset-x-4 flex justify-center z-10">
              <div className="bg-slate-950/70 backdrop-blur-md border border-white/15 text-slate-100 text-[11px] sm:text-xs font-medium px-3.5 py-1.5 rounded-2xl text-center">
                {isRtl
                  ? 'ضع المستند داخل الإطار والتقط — سيتم قص الحواف وإزالة الخلفية تلقائياً'
                  : 'Place document inside the frame & snap — edges and background auto-trim'}
              </div>
            </div>
          )}

          {busy && !uploadProgress && (
            <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-xs z-30 flex flex-col items-center justify-center p-6 text-center text-white">
              <div className="w-10 h-10 border-4 border-teal-400 border-t-transparent rounded-full animate-spin mb-3" />
              <p className="text-sm font-bold">
                {isRtl
                  ? 'جاري مسح المستند، تحديد الحواف وإزالة الخلفية...'
                  : 'Scanning document, trimming edges & removing background...'}
              </p>
            </div>
          )}

          {/* CamScanner-style ID Card A4 Setup Overlay (Front + Back on 1 A4 Sheet) */}
          {captureMode === 'id-card' &&
            !idCardIntroDismissed &&
            !retakeTargetPage &&
            !busy &&
            !showSamples && (
              <div className="absolute inset-0 z-20 bg-black/92 backdrop-blur-sm flex flex-col items-center justify-center px-5 py-4 gap-4 overflow-y-auto">
                {/* A4 Example Card showing Front & Back stacked together on ONE sheet */}
                <div className="relative w-full max-w-[260px] sm:max-w-[290px] aspect-[4/4.3] rounded-2xl bg-slate-50 shadow-2xl border border-white/20 flex items-center justify-center gap-4 p-4">
                  <span className="absolute top-2.5 end-2.5 px-2.5 py-0.5 rounded-full bg-slate-500/85 text-white text-[10px] font-bold">
                    {isRtl ? 'مثال ورقة A4' : 'A4 Example'}
                  </span>

                  {/* Mini phone scanning illustration */}
                  <div className="w-[74px] h-[126px] rounded-[14px] bg-slate-900 border-2 border-slate-700 p-1 flex flex-col items-center justify-between shadow-lg shrink-0">
                    <div className="w-6 h-1 rounded-full bg-slate-700" />
                    <div className="w-full flex-1 my-1 rounded-md bg-gradient-to-b from-amber-100 to-sky-100 flex items-center justify-center p-1">
                      <div className="w-full h-9 rounded-sm border border-teal-500 bg-white shadow-xs flex items-center gap-1 px-1">
                        <div className="w-3.5 h-4.5 rounded-[2px] bg-sky-200 shrink-0" />
                        <div className="flex-1 space-y-0.5">
                          <div className="h-0.5 w-full bg-slate-300 rounded" />
                          <div className="h-0.5 w-3/4 bg-slate-300 rounded" />
                          <div className="h-0.5 w-2/3 bg-teal-400/70 rounded" />
                        </div>
                      </div>
                    </div>
                    <div className="w-3.5 h-3.5 rounded-full border-2 border-teal-400" />
                  </div>

                  {/* Single A4 Sheet with Front + Back TOGETHER */}
                  <div className="w-[116px] h-[164px] bg-white rounded-sm shadow-md border border-slate-200 flex flex-col items-center justify-center gap-3 p-2.5 shrink-0">
                    {/* Front Card */}
                    <div className="w-full h-[54px] rounded-[3px] border border-sky-200 bg-gradient-to-br from-sky-50 to-white p-1.5 flex items-center gap-1.5 shadow-xs">
                      <div className="w-6 h-8 rounded-[2px] bg-sky-200/90 shrink-0" />
                      <div className="flex-1 space-y-1">
                        <div className="h-1 w-full bg-sky-600/40 rounded" />
                        <div className="h-1 w-4/5 bg-slate-300 rounded" />
                        <div className="h-1 w-3/5 bg-slate-200 rounded" />
                      </div>
                    </div>
                    {/* Back Card */}
                    <div className="w-full h-[54px] rounded-[3px] border border-slate-200 bg-gradient-to-br from-slate-50 to-white p-1.5 flex flex-col justify-between shadow-xs">
                      <div className="h-2.5 w-full bg-slate-700/80 rounded-[1px]" />
                      <div className="space-y-1">
                        <div className="h-1 w-full bg-slate-300 rounded" />
                        <div className="h-1 w-5/6 bg-slate-200 rounded" />
                      </div>
                      <div className="h-1.5 w-3/4 bg-slate-400/50 rounded" />
                    </div>
                  </div>
                </div>

                <p className="text-xs sm:text-sm text-slate-200 text-center max-w-xs leading-relaxed">
                  {isRtl
                    ? 'يمكنك إنشاء نسخ الهوية بوضع الوجه والظهر معاً في ورقة A4 واحدة ومشاركتها أو طباعتها فوراً.'
                    : 'Scan front & back and place both sides together on one single A4 sheet ready to print or share.'}
                </p>

                {/* Preset cards: عام | بطاقة الهوية | جواز السفر */}
                <div className="grid grid-cols-3 gap-2 w-full max-w-xs">
                  {(
                    [
                      { id: 'general', labelAr: 'عام', labelEn: 'General', w: 85.6, h: 54 },
                      { id: 'id', labelAr: 'بطاقة الهوية', labelEn: 'ID Card', w: 85.6, h: 54 },
                      { id: 'passport', labelAr: 'جواز السفر', labelEn: 'Passport', w: 125, h: 88 },
                    ] as const
                  ).map((preset) => {
                    const active = idCardPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setIdCardPreset(preset.id);
                          onSelectIdPreset?.(preset.w, preset.h);
                        }}
                        className={`min-h-[52px] px-2 py-2 rounded-xl text-xs font-bold flex items-center justify-center text-center leading-tight transition-colors cursor-pointer ${
                          active
                            ? 'bg-white text-slate-950 shadow-md'
                            : 'bg-zinc-900 border border-white/10 text-slate-200 hover:bg-zinc-800'
                        }`}
                      >
                        {isRtl ? preset.labelAr : preset.labelEn}
                      </button>
                    );
                  })}
                </div>

                {/* Primary Teal CTA: اصنع الآن */}
                <button
                  type="button"
                  onClick={() => {
                    if (idCardPreset === 'passport') {
                      onSelectIdPreset?.(125, 88);
                    } else {
                      onSelectIdPreset?.(85.6, 54);
                    }
                    setIdSideStep('front');
                    setAutoSnap(true);
                    setIdCardIntroDismissed(true);
                  }}
                  className="w-full max-w-xs min-h-[48px] rounded-full bg-teal-500 hover:bg-teal-400 active:scale-[0.98] text-slate-950 font-extrabold text-sm sm:text-base shadow-lg shadow-teal-500/20 transition-all cursor-pointer"
                >
                  {isRtl ? 'اصنع الآن' : 'Create Now'}
                </button>
              </div>
            )}

          {/* Front/Back Switcher for ID Card Mode */}
          {captureMode === 'id-card' && cameraStatus === 'ready' && idCardIntroDismissed && (
            <div className="absolute bottom-4 inset-x-0 flex justify-center z-10">
              <div className="bg-slate-950/80 backdrop-blur-md rounded-2xl p-1 flex items-center gap-1 border border-white/10">
                <button
                  type="button"
                  onClick={() => setIdSideStep('front')}
                  className={`min-h-[36px] px-4 rounded-xl text-xs font-semibold transition-colors ${
                    idSideStep === 'front' ? 'bg-teal-600 text-white' : 'text-slate-300'
                  }`}
                >
                  {isRtl ? 'الوجه' : 'Front'}
                </button>
                <button
                  type="button"
                  onClick={() => setIdSideStep('back')}
                  className={`min-h-[36px] px-4 rounded-xl text-xs font-semibold transition-colors ${
                    idSideStep === 'back' ? 'bg-teal-600 text-white' : 'text-slate-300'
                  }`}
                >
                  {isRtl ? 'الظهر' : 'Back'}
                </button>
              </div>
            </div>
          )}

          {/* Single / Batch Sub-toggle inside OCR / Word / Excel / Timestamp (Screenshot 5) */}
          {showSingleBatchToggle && cameraStatus === 'ready' && (
            <div className="absolute bottom-4 inset-x-0 flex justify-center z-10">
              <div className="bg-slate-950/80 backdrop-blur-md rounded-2xl p-1 flex items-center gap-1 border border-white/10">
                <button
                  type="button"
                  onClick={() => setSubShootStyle('batch')}
                  className={`min-h-[34px] px-4 rounded-xl text-xs font-semibold transition-colors ${
                    subShootStyle === 'batch' ? 'bg-white/25 text-white' : 'text-slate-300'
                  }`}
                >
                  {isRtl ? 'دفعة' : 'Batch'}
                </button>
                <button
                  type="button"
                  onClick={() => setSubShootStyle('single')}
                  className={`min-h-[34px] px-4 rounded-xl text-xs font-semibold transition-colors ${
                    subShootStyle === 'single' ? 'bg-white/25 text-white' : 'text-slate-300'
                  }`}
                >
                  {isRtl ? 'فردي' : 'Single'}
                </button>
              </div>
            </div>
          )}

          {/* Scanned QR Result Floating Card */}
          {captureMode === 'qr' && qrResult && (
            <div className="absolute bottom-4 inset-x-4 z-20 bg-slate-900/95 backdrop-blur-md border border-teal-500/40 rounded-2xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-xs text-teal-300 font-mono-num">
                <span>{qrResult.format.toUpperCase()}</span>
                <button
                  type="button"
                  onClick={() => setQrResult(null)}
                  className="text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p dir="ltr" className="text-sm font-semibold text-white break-all">
                {qrResult.rawValue}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(qrResult.rawValue).catch(() => {});
                    setQrCopied(true);
                    setTimeout(() => setQrCopied(false), 1800);
                  }}
                  className="min-h-[38px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  {qrCopied ? <Check className="w-3.5 h-3.5 text-teal-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{qrCopied ? (isRtl ? 'تم النسخ' : 'Copied') : isRtl ? 'نسخ' : 'Copy'}</span>
                </button>
                {/^https?:\/\//i.test(qrResult.rawValue) && (
                  <a
                    href={qrResult.rawValue.trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] px-3 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{isRtl ? 'فتح الرابط' : 'Open Link'}</span>
                  </a>
                )}
              </div>
            </div>
          )}

          {/* Camera Error / Unavailable Fallback */}
          {cameraStatus === 'error' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-slate-900 text-white">
              <div className="w-14 h-14 rounded-2xl bg-slate-800 flex items-center justify-center mb-3 text-teal-400">
                <Camera className="w-7 h-7" />
              </div>
              <h3 className="text-base font-bold mb-1.5">{t.cameraUnavailableTitle}</h3>
              <p className="text-xs sm:text-sm text-slate-300 max-w-sm leading-relaxed mb-5">
                {t.cameraUnavailableDesc}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-sm font-medium flex items-center gap-2 transition-colors"
                >
                  <ImagePlus className="w-4 h-4" />
                  <span>{t.uploadFiles}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowSamples(true)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-sm font-medium flex items-center gap-2 transition-colors"
                >
                  <Sparkles className="w-4 h-4 text-teal-400" />
                  <span>{t.sampleBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => startCamera(facingMode, undefined, hdEnabled)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-200 text-sm font-medium flex items-center gap-2 transition-colors"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>{t.retryCamera}</span>
                </button>
              </div>
            </div>
          )}

          {/* Toast feedback */}
          {toast && (
            <div className="absolute top-16 inset-x-0 flex justify-center z-20 pointer-events-none">
              <div className="bg-teal-700 text-white text-xs font-medium px-4 py-2 rounded-xl shadow-lg flex items-center gap-1.5">
                <Check className="w-4 h-4" />
                <span>{toast}</span>
              </div>
            </div>
          )}

          {/* Auto-cropping & enhancement progress overlay */}
          {uploadProgress && (
            <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-sm z-30 flex flex-col items-center justify-center p-6 text-center text-white">
              <div className="w-10 h-10 border-4 border-teal-400 border-t-transparent rounded-full animate-spin mb-3" />
              <p className="text-sm font-bold">
                {isRtl
                  ? 'جاري تحديد الحواف بالذكاء الاصطناعي والمعاينة...'
                  : 'Detecting document edges with AI...'}
              </p>
              <p className="text-xs text-slate-300 mt-1 font-mono-num">
                {uploadProgress.done} / {uploadProgress.total}
              </p>
            </div>
          )}

          {/* Sample Images Modal Drawer inside Viewfinder */}
          {showSamples && (
            <div className="absolute inset-0 z-30 bg-slate-950/90 backdrop-blur-md p-4 flex flex-col justify-end sm:justify-center">
              <div className="bg-slate-900 border border-slate-700 rounded-3xl p-4 space-y-3 max-w-lg mx-auto w-full">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white">{t.samplesTitle}</h3>
                  <button
                    type="button"
                    onClick={() => setShowSamples(false)}
                    className="min-h-[36px] min-w-[36px] rounded-xl bg-slate-800 text-slate-300 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={handleLoadSampleDoc}
                    disabled={busy}
                    className="p-3 rounded-xl border border-slate-700 hover:border-teal-500 bg-slate-800/70 text-start transition-colors"
                  >
                    <span className="block text-sm font-semibold text-white">{t.sampleDocName}</span>
                    <span className="block text-xs text-slate-400 mt-0.5">{t.sampleDocDesc}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoadSampleCard('front')}
                    disabled={busy}
                    className="p-3 rounded-xl border border-slate-700 hover:border-teal-500 bg-slate-800/70 text-start transition-colors"
                  >
                    <span className="block text-sm font-semibold text-white">{t.sampleIdFrontName}</span>
                    <span className="block text-xs text-slate-400 mt-0.5">{t.sampleIdFrontDesc}</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await onLoadSampleIdPair();
                        setShowSamples(false);
                      } finally {
                        setBusy(false);
                      }
                    }}
                    disabled={busy}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-semibold"
                  >
                    {t.loadBothIdSamples}
                  </button>
                </div>
              </div>
            </div>
          )}
          {/* Live Batch Preview Action Bar after capturing batch shots */}
          {pages.length > 0 && captureMode !== 'qr' && (captureMode === 'batch' || subShootStyle === 'batch') && (
            <div className="absolute bottom-4 inset-x-4 flex justify-center z-20 pointer-events-none">
              <button
                type="button"
                onClick={() => onNavigateBatchReview(pages[pages.length - 1].id, false)}
                className="pointer-events-auto min-h-[44px] px-4 py-2 rounded-2xl bg-teal-600 hover:bg-teal-500 text-white text-xs sm:text-sm font-bold shadow-xl flex items-center gap-2.5 border border-teal-300/40 cursor-pointer"
              >
                <img
                  src={pages[pages.length - 1].processedDataUrl}
                  alt="Batch Preview"
                  className="w-7 h-7 rounded-lg object-cover border border-white/50 bg-white"
                />
                <span>
                  {isRtl
                    ? `معاينة حية وتحديد الحدود (${pages.length}) ✓`
                    : `Live Batch Preview (${pages.length}) ✓`}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Horizontal Scrollable Mode Carousel (Matches Screenshots 1-5) */}
        <div className="bg-slate-950 border-t border-white/10 pt-2 pb-1 px-2 shrink-0">
          <div className="flex items-center gap-5 overflow-x-auto no-scrollbar px-4">
            {CAROUSEL_MODES.map((item) => {
              const active = captureMode === item.id;
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    carouselRefs.current[item.id] = el;
                  }}
                  type="button"
                  onClick={() => {
                    setQrResult(null);
                    onChangeMode(item.id);
                    if (item.id === 'id-card') {
                      setIdSideStep('front');
                      setIdCardIntroDismissed(false);
                    }
                  }}
                  className={`flex flex-col items-center gap-1 py-1.5 px-1 shrink-0 transition-colors cursor-pointer ${
                    active ? 'text-amber-300 font-bold' : 'text-slate-200 hover:text-white'
                  }`}
                >
                  <span
                    className={`w-5 h-0.5 rounded-full transition-opacity ${
                      active ? 'bg-amber-300 opacity-100' : 'opacity-0'
                    }`}
                  />
                  <span className="text-xs sm:text-sm font-semibold whitespace-nowrap">
                    {isRtl ? item.labelAr : item.labelEn}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Bottom Dark Shutter Action Dock (Matches Screenshots 1, 3, 4, 5) */}
        <div className="bg-slate-950 px-4 pt-2 pb-5 pb-safe flex items-center justify-between gap-2 shrink-0">
          {/* End-side on LTR / Start-side on RTL: Import Files & Photos */}
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={busy}
              className="flex flex-col items-center gap-1 text-slate-200 hover:text-white min-w-[54px] cursor-pointer"
            >
              <FolderInput className="w-5 h-5" />
              <span className="text-[10px] font-medium whitespace-nowrap">
                {isRtl ? 'استيراد ملفات' : 'Import Files'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              disabled={busy}
              className="flex flex-col items-center gap-1 text-slate-200 hover:text-white min-w-[54px] cursor-pointer"
            >
              <ImagePlus className="w-5 h-5" />
              <span className="text-[10px] font-medium whitespace-nowrap">
                {isRtl ? 'استيراد صور' : 'Import Photos'}
              </span>
            </button>
          </div>

          {/* Center Shutter Button */}
          {captureMode === 'qr' ? (
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              className="min-h-[54px] px-5 rounded-full bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold flex items-center gap-2 shadow-lg cursor-pointer"
            >
              <QrCode className="w-5 h-5" />
              <span>{isRtl ? 'فحص صورة QR' : 'Scan QR Image'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleCapture}
              disabled={cameraStatus !== 'ready' || busy}
              aria-label={t.shutter}
              className={`w-[68px] h-[68px] rounded-full flex items-center justify-center transition-transform active:scale-95 shrink-0 p-1 border-[3px] ${
                cameraStatus === 'ready'
                  ? 'border-teal-400 cursor-pointer'
                  : 'border-slate-700 opacity-50 cursor-not-allowed'
              }`}
            >
              <span className="w-full h-full rounded-full bg-white block" />
            </button>
          )}

          {/* Pages Stack + All Features */}
          <div className="flex items-center gap-4">
            {pages.length > 0 && (
              <button
                type="button"
                onClick={() => setShowBatchSheet(true)}
                className="lg:hidden relative flex flex-col items-center gap-1 text-slate-200 hover:text-white min-w-[50px] cursor-pointer"
              >
                <img
                  src={pages[pages.length - 1].processedDataUrl}
                  alt="Batch"
                  className="w-6 h-6 rounded object-cover border border-teal-400"
                />
                <span className="text-[10px] font-mono-num text-teal-300 font-bold">
                  {pages.length} {isRtl ? 'صفحة' : 'pg'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenTools}
              className="flex flex-col items-center gap-1 text-slate-200 hover:text-white min-w-[54px] cursor-pointer"
            >
              <LayoutGrid className="w-5 h-5" />
              <span className="text-[10px] font-medium whitespace-nowrap">
                {isRtl ? 'كل المميزات' : 'All Tools'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Desktop Batch Management Side Panel / Mobile Slide-Up Batch Sheet */}
      <div
        className={`${
          showBatchSheet
            ? 'fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-end lg:static lg:bg-transparent lg:block'
            : 'hidden lg:block'
        } lg:col-span-4`}
      >
        <div className="w-full bg-white border border-slate-200 rounded-t-3xl lg:rounded-3xl p-4 space-y-4 max-h-[82vh] lg:max-h-[680px] flex flex-col text-slate-900">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate">
                {activeBatchName || t.batchStripTitle}
              </h2>
              <p className="text-xs text-slate-500 font-mono-num">
                {pages.length} {isRtl ? 'صفحة محفوظة تلقائياً' : 'pages auto-saved'}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {pages.length > 0 && onStartNewBatch && (
                <button
                  type="button"
                  onClick={onStartNewBatch}
                  title={isRtl ? 'بدء مجلد مسح جديد' : 'New Scan Folder'}
                  className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5 text-teal-700" />
                  <span className="hidden sm:inline">{isRtl ? 'مجلد جديد' : 'New'}</span>
                </button>
              )}
              {pages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setShowBatchSheet(false);
                    onNavigateBatchReview(activePageId ?? pages[0].id, captureMode === 'id-card');
                  }}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isRtl ? `عرض المجلد (${pages.length})` : `Open Folder (${pages.length})`}</span>
                </button>
              )}
              {pages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setShowBatchSheet(false);
                    onNavigateEdit(activePageId ?? pages[0].id, 'clean');
                  }}
                  className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                </button>
              )}
              {pages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setShowBatchSheet(false);
                    onNavigateCardA4();
                  }}
                  className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium flex items-center gap-1 cursor-pointer"
                >
                  <CreditCard className="w-3.5 h-3.5 text-teal-700" />
                </button>
              )}
              {showBatchSheet && (
                <button
                  type="button"
                  onClick={() => setShowBatchSheet(false)}
                  className="lg:hidden min-h-[38px] min-w-[38px] rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {pages.length === 0 ? (
            <div className="py-12 px-4 text-center border border-dashed border-slate-200 rounded-2xl bg-slate-50/70">
              <Layers className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-700">
                {isRtl ? 'لم يتم التقاط صفحات بعد' : 'No scanned pages yet'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {isRtl
                  ? 'اختر الوضع من شريط الكاميرا أو استورد صوراً أو جرّب الصور الجاهزة.'
                  : 'Pick a mode in the camera bar, import gallery photos, or try built-in samples.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 overflow-y-auto pe-1 flex-1">
              {pages.map((page, index) => {
                const isActive = page.id === activePageId;
                return (
                  <div
                    key={page.id}
                    onClick={() => onSelectPage(page.id)}
                    className={`p-2.5 rounded-xl border transition-colors cursor-pointer flex items-center gap-3 ${
                      isActive
                        ? 'border-teal-600 bg-teal-50/40'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <img
                      src={page.processedDataUrl}
                      alt={page.title}
                      className="w-14 h-18 object-cover rounded-lg border border-slate-200 shrink-0 bg-slate-100"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono-num font-semibold text-teal-700">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <p className="text-sm font-semibold text-slate-900 truncate">{page.title}</p>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 font-mono-num">
                        {page.processedWidth}×{page.processedHeight}
                        {page.cardRole !== 'none' && (
                          <>
                            {' · '}
                            <span className="text-teal-700 font-medium">
                              {page.cardRole === 'front'
                                ? isRtl
                                  ? 'وجه البطاقة'
                                  : 'Card Front'
                                : isRtl
                                  ? 'ظهر البطاقة'
                                  : 'Card Back'}
                            </span>
                          </>
                        )}
                      </p>

                      <div
                        className="flex items-center gap-1 mt-2 flex-wrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setShowBatchSheet(false);
                            onNavigateEdit(page.id, 'clean');
                          }}
                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-teal-700 hover:bg-teal-600 text-white text-xs font-medium flex items-center gap-1 transition-colors"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          <span>{t.goToEdit}</span>
                        </button>

                        {onStartRetakePage && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowBatchSheet(false);
                              onStartRetakePage(page.id);
                            }}
                            title={isRtl ? 'إعادة التقاط هذه الصورة' : 'Retake photo'}
                            className="min-h-[34px] min-w-[34px] p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 flex items-center justify-center"
                          >
                            <Camera className="w-3.5 h-3.5" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onRotatePage(page.id)}
                          aria-label={t.rotate}
                          className="min-h-[34px] min-w-[34px] p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onMovePage(page.id, -1)}
                          disabled={index === 0}
                          aria-label={t.moveEarlier}
                          className="min-h-[34px] min-w-[34px] p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-35 text-slate-700 flex items-center justify-center"
                        >
                          {isRtl ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
                        </button>

                        <button
                          type="button"
                          onClick={() => onMovePage(page.id, 1)}
                          disabled={index === pages.length - 1}
                          aria-label={t.moveLater}
                          className="min-h-[34px] min-w-[34px] p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-35 text-slate-700 flex items-center justify-center"
                        >
                          {isRtl ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                        </button>

                        <button
                          type="button"
                          onClick={() => onDeletePage(page.id)}
                          aria-label={t.delete}
                          className="min-h-[34px] min-w-[34px] p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 flex items-center justify-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
