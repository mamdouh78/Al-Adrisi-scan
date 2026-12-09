import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Cloud,
  Download,
  FolderOpen,
  Globe,
  HelpCircle,
  Home,
  LayoutGrid,
  RefreshCw,
  User,
  X,
} from 'lucide-react';
import {
  CaptureMode,
  CardA4Config,
  CompressionLevel,
  DocumentFolder,
  EnhancementSettings,
  GoogleUserProfile,
  Language,
  MainTab,
  SavedDocumentRecord,
  ScannedPage,
  SyncSettings,
  WorkspaceView,
} from './types';
import { translations } from './i18n/translations';
import {
  DEFAULT_CORNERS,
  DEFAULT_ENHANCEMENTS,
  loadImage,
  processPagePipeline,
} from './utils/imageProcessing';
import { detectDocumentCornersWithAI } from './utils/aiEdgeDetect';
import { generateSampleDocument, generateSampleIdCard } from './utils/sampleGenerator';
import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  exportLongVerticalImage,
  exportPagesToPptx,
  generatePdfFromImages,
  PdfGenerationResult,
  shareBlobOrDownload,
  triggerBlobDownload,
} from './utils/exportUtils';
import {
  clearActiveDraft,
  getAllSavedDocuments,
  loadActiveDraft,
  putSavedDocument,
  removeSavedDocument,
  saveActiveDraft,
} from './utils/offlineStorage';
import { isPdfFile, renderPdfToImages } from './utils/pdfImport';
import { isPinConfigured, removePinLock } from './utils/securityLock';
import { loadFolders, saveFolders } from './utils/folderStorage';
import { loadRafiqQuranUrl, saveRafiqQuranUrl } from './config/appInfo';
import { useAppUpdaterAndInstall } from './hooks/useAppUpdaterAndInstall';
import { BrandLogo } from './components/BrandLogo';
import {
  clearGoogleSession,
  createDemoGoogleProfile,
  DRIVE_FOLDER_NAME,
  ensureDriveAppFolder,
  loadSyncSettings,
  saveSyncSettings,
  signInWithGoogleOAuth,
  uploadDocumentToDrive,
} from './utils/googleDriveSync';
import { HomeView } from './components/HomeView';
import { FilesView } from './components/FilesView';
import { ToolActionId, ToolsView } from './components/ToolsView';
import { MeView } from './components/MeView';
import { CaptureView } from './components/CaptureView';
import { EditorSubTab, EditorView } from './components/EditorView';
import { BatchReviewView } from './components/BatchReviewView';
import { CardA4View, getPresetPositions } from './components/CardA4View';
import { ExportView } from './components/ExportView';
import { OcrWordView } from './components/OcrWordView';
import { QrScannerView } from './components/QrScannerView';
import { SyncSettingsView } from './components/SyncSettingsView';
import { GuideModal } from './components/GuideModal';
import { LockScreenModal } from './components/LockScreenModal';
import { PdfToolsModal } from './components/PdfToolsModal';

const INITIAL_CARD_POS = getPresetPositions('vertical', 85.6, 54.0, 100);

const MAIN_TABS: MainTab[] = ['home', 'files', 'tools', 'me'];

export default function App() {
  const [lang, setLang] = useState<Language>('ar');
  const [activeView, setActiveView] = useState<WorkspaceView>('home');
  const [lastMainTab, setLastMainTab] = useState<MainTab>('home');
  const [captureMode, setCaptureMode] = useState<CaptureMode>('single');
  const [pages, setPages] = useState<ScannedPage[]>([]);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [exportSource, setExportSource] = useState<'pages' | 'card-a4'>('pages');
  const [printSource, setPrintSource] = useState<'pages' | 'card-a4'>('pages');
  const [showGuide, setShowGuide] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [filesSearchSeed, setFilesSearchSeed] = useState('');
  const [importProgress, setImportProgress] = useState<{ done: number; total: number } | null>(null);
  const [bannerToast, setBannerToast] = useState<string | null>(null);

  // Tool intents passed down to Editor / OCR / Batch Review
  const [editorSubTabIntent, setEditorSubTabIntent] = useState<EditorSubTab | null>(null);
  const [editorRetouchIntent, setEditorRetouchIntent] = useState<'erase' | 'blur' | null>(null);
  const [ocrOutputMode, setOcrOutputMode] = useState<'word' | 'excel'>('word');
  const [batchPreferCardNext, setBatchPreferCardNext] = useState<boolean>(false);

  // Offline Archive, Folders & Google Drive Sync State
  const [savedDocs, setSavedDocs] = useState<SavedDocumentRecord[]>([]);
  const [folders, setFolders] = useState<DocumentFolder[]>(() => loadFolders());
  const [rafiqQuranUrl, setRafiqQuranUrl] = useState<string>(() => loadRafiqQuranUrl());
  const [syncSettings, setSyncSettings] = useState<SyncSettings>(() => loadSyncSettings());
  const [googleUser, setGoogleUser] = useState<GoogleUserProfile | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const appUpdater = useAppUpdaterAndInstall();

  // Security PIN Lock, PDF Tools Modal & Global Drag-Drop State
  const [pinConfigured, setPinConfigured] = useState<boolean>(() => isPinConfigured());
  const [appLocked, setAppLocked] = useState<boolean>(() => isPinConfigured());
  const [pinModal, setPinModal] = useState<{
    mode: 'unlock-app' | 'setup' | 'disable' | 'unlock-action';
    title?: string;
    onUnlocked: () => void;
  } | null>(null);
  const [pdfToolsModal, setPdfToolsModal] = useState<'merge' | 'extract' | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const draftHydratedRef = useRef(false);

  const [cardConfig, setCardConfig] = useState<CardA4Config>({
    frontPageId: null,
    backPageId: null,
    layout: 'vertical',
    cardWidthMm: 85.6,
    cardHeightMm: 54.0,
    scalePercent: 100,
    showCutGuides: true,
    frontPos: INITIAL_CARD_POS.frontPos,
    backPos: INITIAL_CARD_POS.backPos,
  });

  const pagesRef = useRef<ScannedPage[]>(pages);
  pagesRef.current = pages;

  const savedDocsRef = useRef<SavedDocumentRecord[]>(savedDocs);
  savedDocsRef.current = savedDocs;

  const syncSettingsRef = useRef<SyncSettings>(syncSettings);
  syncSettingsRef.current = syncSettings;

  const googleUserRef = useRef<GoogleUserProfile | null>(googleUser);
  googleUserRef.current = googleUser;

  const processSeqRef = useRef<Record<string, number>>({});
  const processTimerRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const t = translations[lang];
  const isRtl = lang === 'ar';

  const openWorkspace = useCallback(
    (target: WorkspaceView) => {
      if (MAIN_TABS.includes(target as MainTab)) {
        setLastMainTab(target as MainTab);
      } else if (MAIN_TABS.includes(activeView as MainTab)) {
        setLastMainTab(activeView as MainTab);
      }
      setActiveView(target);
    },
    [activeView]
  );

  const showNotice = useCallback((msg: string) => {
    setBannerToast(msg);
    setTimeout(() => {
      setBannerToast((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  // Load persisted offline documents + auto-saved active scan draft from IndexedDB on mount
  useEffect(() => {
    getAllSavedDocuments().then((docs) => {
      setSavedDocs(docs);
    });
    loadActiveDraft().then((draft) => {
      if (draft && Array.isArray(draft.pages) && draft.pages.length > 0) {
        setPages(draft.pages);
        setActivePageId(draft.activePageId ?? draft.pages[0].id);
        if (draft.cardConfig) {
          setCardConfig(draft.cardConfig);
        }
      }
      draftHydratedRef.current = true;
    });
  }, []);

  // Debounced auto-save of active scan session so pages survive page reload / accidental close
  useEffect(() => {
    if (!draftHydratedRef.current) return;
    const timer = setTimeout(() => {
      if (pages.length === 0) {
        clearActiveDraft();
      } else {
        saveActiveDraft(pages, activePageId, cardConfig);
      }
    }, 550);
    return () => clearTimeout(timer);
  }, [pages, activePageId, cardConfig]);

  // Network online/offline listeners
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const updateSyncSettings = useCallback((updater: (prev: SyncSettings) => SyncSettings) => {
    setSyncSettings((prev) => {
      const next = updater(prev);
      saveSyncSettings(next);
      return next;
    });
  }, []);

  const effectiveOnline = isOnline && !syncSettings.simulatedOffline;

  const uploadSingleDoc = useCallback(
    async (docId: string) => {
      const user = googleUserRef.current;
      const settings = syncSettingsRef.current;
      const online =
        (typeof navigator === 'undefined' || navigator.onLine) && !settings.simulatedOffline;
      if (!user || !online) return;

      const target = savedDocsRef.current.find((d) => d.id === docId);
      if (!target) return;

      const markSyncing: SavedDocumentRecord = {
        ...target,
        syncStatus: 'syncing',
        lastError: undefined,
      };
      await putSavedDocument(markSyncing);
      setSavedDocs((prev) => prev.map((d) => (d.id === docId ? markSyncing : d)));

      try {
        let folderId = settings.driveFolderId;
        if (
          !folderId ||
          (user.isDemo && !folderId.startsWith('demo-')) ||
          (!user.isDemo && folderId.startsWith('demo-'))
        ) {
          folderId = await ensureDriveAppFolder(DRIVE_FOLDER_NAME, user.isDemo);
          updateSyncSettings((prev) => ({ ...prev, driveFolderId: folderId }));
        }

        const result = await uploadDocumentToDrive(markSyncing, folderId, user.isDemo);
        const syncedDoc: SavedDocumentRecord = {
          ...markSyncing,
          syncStatus: 'synced',
          driveFileId: result.driveFileId,
          driveWebLink: result.driveWebLink,
        };
        await putSavedDocument(syncedDoc);
        setSavedDocs((prev) => prev.map((d) => (d.id === docId ? syncedDoc : d)));
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Upload failed';
        const errDoc: SavedDocumentRecord = {
          ...markSyncing,
          syncStatus: 'error',
          lastError: msg,
        };
        await putSavedDocument(errDoc);
        setSavedDocs((prev) => prev.map((d) => (d.id === docId ? errDoc : d)));
      }
    },
    [updateSyncSettings]
  );

  const syncAllQueued = useCallback(async () => {
    const user = googleUserRef.current;
    const settings = syncSettingsRef.current;
    const online =
      (typeof navigator === 'undefined' || navigator.onLine) && !settings.simulatedOffline;
    if (!user || !online || isSyncingQueue) return;

    const pending = savedDocsRef.current.filter(
      (d) => d.syncStatus === 'queued' || d.syncStatus === 'error'
    );
    if (pending.length === 0) return;

    setIsSyncingQueue(true);
    try {
      for (const item of pending) {
        await uploadSingleDoc(item.id);
      }
    } finally {
      setIsSyncingQueue(false);
    }
  }, [isSyncingQueue, uploadSingleDoc]);

  useEffect(() => {
    if (effectiveOnline && googleUser && syncSettings.autoSync) {
      const hasQueued = savedDocs.some((d) => d.syncStatus === 'queued');
      if (hasQueued && !isSyncingQueue) {
        syncAllQueued();
      }
    }
  }, [effectiveOnline, googleUser, syncSettings.autoSync, savedDocs, isSyncingQueue, syncAllQueued]);

  const handleSignInGoogle = useCallback(async () => {
    setAuthError(null);
    if (!syncSettings.googleClientId.trim()) {
      setAuthError(t.sync.authErrorClientId);
      return;
    }
    try {
      const profile = await signInWithGoogleOAuth(syncSettings.googleClientId);
      setGoogleUser(profile);
      const folderId = await ensureDriveAppFolder(DRIVE_FOLDER_NAME, false);
      updateSyncSettings((prev) => ({ ...prev, demoMode: false, driveFolderId: folderId }));
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed');
    }
  }, [syncSettings.googleClientId, t.sync.authErrorClientId, updateSyncSettings]);

  const handleStartDemoSync = useCallback(async () => {
    setAuthError(null);
    const demoProfile = createDemoGoogleProfile();
    setGoogleUser(demoProfile);
    const folderId = await ensureDriveAppFolder(DRIVE_FOLDER_NAME, true);
    updateSyncSettings((prev) => ({ ...prev, demoMode: true, driveFolderId: folderId }));
  }, [updateSyncSettings]);

  const handleSignOut = useCallback(() => {
    clearGoogleSession();
    setGoogleUser(null);
  }, []);

  const persistExportedRecord = useCallback(
    async (record: SavedDocumentRecord): Promise<SavedDocumentRecord> => {
      const shouldAutoSync = syncSettingsRef.current.autoSync;
      const initialStatus = shouldAutoSync ? 'queued' : 'local';
      const toSave: SavedDocumentRecord = { ...record, syncStatus: initialStatus };
      await putSavedDocument(toSave);
      setSavedDocs((prev) => [toSave, ...prev.filter((d) => d.id !== toSave.id)]);

      if (shouldAutoSync && googleUserRef.current && effectiveOnline) {
        setTimeout(() => {
          uploadSingleDoc(toSave.id);
        }, 50);
      }
      return toSave;
    },
    [effectiveOnline, uploadSingleDoc]
  );

  const handleSaveExportedPdf = useCallback(
    async (
      filename: string,
      result: PdfGenerationResult,
      compression: CompressionLevel
    ): Promise<SavedDocumentRecord> => {
      const thumb =
        exportSource === 'card-a4'
          ? pagesRef.current.find((p) => p.id === cardConfig.frontPageId)?.processedDataUrl ??
            pagesRef.current.find((p) => p.id === cardConfig.backPageId)?.processedDataUrl
          : pagesRef.current[0]?.processedDataUrl;

      const record: SavedDocumentRecord = {
        id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: filename,
        format: 'pdf',
        category: exportSource === 'card-a4' ? 'id-card' : 'document',
        mimeType: 'application/pdf',
        blob: result.blob,
        sizeBytes: result.sizeBytes,
        originalSizeBytes: result.baselineBytes,
        savingsPercent: result.savingsPercent,
        compressionLevel: compression,
        pageDataUrls: result.pageDataUrls,
        pageCount: result.pageDataUrls.length,
        thumbnailUrl: thumb,
        syncStatus: 'local',
        createdAt: Date.now(),
      };
      return persistExportedRecord(record);
    },
    [cardConfig.backPageId, cardConfig.frontPageId, exportSource, persistExportedRecord]
  );

  const handleSaveWordDocument = useCallback(
    async (filename: string, blob: Blob, sizeBytes: number) => {
      const activeThumb =
        pagesRef.current.find((p) => p.id === activePageId)?.processedDataUrl ??
        pagesRef.current[0]?.processedDataUrl;
      const record: SavedDocumentRecord = {
        id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: filename,
        format: 'docx',
        category: 'document',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        blob,
        sizeBytes,
        thumbnailUrl: activeThumb,
        syncStatus: 'local',
        createdAt: Date.now(),
      };
      await persistExportedRecord(record);
    },
    [activePageId, persistExportedRecord]
  );

  const handleSaveCsvDocument = useCallback(
    async (filename: string, blob: Blob, sizeBytes: number) => {
      const activeThumb =
        pagesRef.current.find((p) => p.id === activePageId)?.processedDataUrl ??
        pagesRef.current[0]?.processedDataUrl;
      const record: SavedDocumentRecord = {
        id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: filename,
        format: 'csv',
        category: 'spreadsheet',
        mimeType: 'text/csv;charset=utf-8;',
        blob,
        sizeBytes,
        thumbnailUrl: activeThumb,
        syncStatus: 'local',
        createdAt: Date.now(),
      };
      await persistExportedRecord(record);
    },
    [activePageId, persistExportedRecord]
  );

  const handleRecompressDoc = useCallback(
    async (docId: string, level: CompressionLevel): Promise<SavedDocumentRecord | null> => {
      const existing = savedDocsRef.current.find((d) => d.id === docId);
      if (!existing || !existing.pageDataUrls || existing.pageDataUrls.length === 0) {
        return null;
      }

      const res = await generatePdfFromImages(existing.pageDataUrls, level);
      const baseBaseline = existing.originalSizeBytes ?? res.baselineBytes;
      const newSavings =
        baseBaseline > 0
          ? Math.max(0, Math.round(((baseBaseline - res.sizeBytes) / baseBaseline) * 100))
          : res.savingsPercent;

      const updated: SavedDocumentRecord = {
        ...existing,
        blob: res.blob,
        sizeBytes: res.sizeBytes,
        originalSizeBytes: baseBaseline,
        savingsPercent: newSavings,
        compressionLevel: level,
        syncStatus: syncSettingsRef.current.autoSync ? 'queued' : 'local',
      };

      await putSavedDocument(updated);
      setSavedDocs((prev) => prev.map((d) => (d.id === docId ? updated : d)));

      if (syncSettingsRef.current.autoSync && googleUserRef.current && effectiveOnline) {
        setTimeout(() => uploadSingleDoc(updated.id), 50);
      }

      return updated;
    },
    [effectiveOnline, uploadSingleDoc]
  );

  const handleDeleteDoc = useCallback(async (docId: string) => {
    await removeSavedDocument(docId);
    setSavedDocs((prev) => prev.filter((d) => d.id !== docId));
  }, []);

  const handleCreateFolder = useCallback((name: string) => {
    const folder: DocumentFolder = {
      id: `folder-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      createdAt: Date.now(),
    };
    setFolders((prev) => {
      const next = [folder, ...prev];
      saveFolders(next);
      return next;
    });
  }, []);

  const handleMoveDocToFolder = useCallback(async (docId: string, folderId: string | null) => {
    const existing = savedDocsRef.current.find((d) => d.id === docId);
    if (!existing) return;
    const updated: SavedDocumentRecord = { ...existing, folderId };
    await putSavedDocument(updated);
    setSavedDocs((prev) => prev.map((d) => (d.id === docId ? updated : d)));
  }, []);

  const activePage = pages.find((p) => p.id === activePageId) ?? pages[0] ?? null;

  const scheduleReprocess = useCallback((page: ScannedPage) => {
    const prevTimer = processTimerRef.current[page.id];
    if (prevTimer) clearTimeout(prevTimer);

    const seq = (processSeqRef.current[page.id] ?? 0) + 1;
    processSeqRef.current[page.id] = seq;
    setProcessingId(page.id);

    processTimerRef.current[page.id] = setTimeout(() => {
      processPagePipeline(page)
        .then((res) => {
          if (processSeqRef.current[page.id] !== seq) return;
          setPages((prev) =>
            prev.map((p) =>
              p.id === page.id
                ? {
                    ...p,
                    processedDataUrl: res.dataUrl,
                    processedWidth: res.width,
                    processedHeight: res.height,
                  }
                : p
            )
          );
        })
        .finally(() => {
          if (processSeqRef.current[page.id] === seq) {
            setProcessingId(null);
          }
        });
    }, 45);
  }, []);

  const handleAddImage = useCallback(
    async (
      dataUrl: string,
      opts?: {
        autoCorners?: boolean;
        suggestedCorners?: ScannedPage['corners'];
        cardRole?: 'none' | 'front' | 'back';
        title?: string;
        defaultEnhancements?: Partial<EnhancementSettings>;
        timestampWatermark?: boolean;
      }
    ) => {
      const img = await loadImage(dataUrl);
      let corners = opts?.suggestedCorners ?? DEFAULT_CORNERS;
      let edgeSource: 'ai' | 'local' | 'manual' = opts?.suggestedCorners ? 'manual' : 'local';
      if (!opts?.suggestedCorners && opts?.autoCorners) {
        const detected = await detectDocumentCornersWithAI(img, dataUrl);
        corners = detected.corners;
        edgeSource = detected.source;
      }

      const id = `page-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const cardRole = opts?.cardRole ?? 'none';
      const nowStamp = new Date().toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });

      const newPage: ScannedPage = {
        id,
        title:
          opts?.title ??
          (cardRole === 'front'
            ? lang === 'ar'
              ? 'وجه البطاقة'
              : 'Card Front'
            : cardRole === 'back'
              ? lang === 'ar'
                ? 'ظهر البطاقة'
                : 'Card Back'
              : lang === 'ar'
                ? `صفحة ${pagesRef.current.length + 1}`
                : `Page ${pagesRef.current.length + 1}`),
        originalDataUrl: dataUrl,
        originalWidth: img.naturalWidth,
        originalHeight: img.naturalHeight,
        corners,
        edgeSource,
        cropApproved: Boolean(opts?.suggestedCorners),
        rotation: 0,
        enhancements: { ...DEFAULT_ENHANCEMENTS, ...opts?.defaultEnhancements },
        strokes: [],
        watermark: opts?.timestampWatermark
          ? {
              enabled: true,
              text: nowStamp,
              opacity: 0.24,
            }
          : {
              enabled: false,
              text: lang === 'ar' ? 'للتقديم فقط' : 'FOR SUBMISSION ONLY',
              opacity: 0.16,
            },
        signature: null,
        processedDataUrl: dataUrl,
        processedWidth: img.naturalWidth,
        processedHeight: img.naturalHeight,
        cardRole,
        createdAt: Date.now(),
      };

      const processed = await processPagePipeline(newPage);
      newPage.processedDataUrl = processed.dataUrl;
      newPage.processedWidth = processed.width;
      newPage.processedHeight = processed.height;

      setPages((prev) => [...prev, newPage]);
      setActivePageId(id);

      if (cardRole === 'front') {
        setCardConfig((prev) => ({ ...prev, frontPageId: id }));
      } else if (cardRole === 'back') {
        setCardConfig((prev) => ({ ...prev, backPageId: id }));
      }
      return newPage;
    },
    [lang]
  );

  const handleImportPhotosFromHomeOrTools = useCallback(
    async (files: FileList) => {
      if (!files || files.length === 0) return;
      setImportProgress({ done: 0, total: files.length });
      let firstAddedId: string | null = null;
      try {
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          if (isPdfFile(file)) {
            const rendered = await renderPdfToImages(file, { scale: 1.65, maxPages: 30 });
            for (let pIdx = 0; pIdx < rendered.length; pIdx++) {
              const added = await handleAddImage(rendered[pIdx].dataUrl, {
                autoCorners: true,
                title: `${file.name.replace(/\.pdf$/i, '')} - ${pIdx + 1}`,
              });
              if (!firstAddedId) firstAddedId = added.id;
            }
          } else {
            const dataUrl = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result));
              reader.onerror = reject;
              reader.readAsDataURL(file);
            });
            const added = await handleAddImage(dataUrl, { autoCorners: true });
            if (!firstAddedId) firstAddedId = added.id;
          }
          setImportProgress({ done: i + 1, total: files.length });
        }
        if (firstAddedId) {
          setActivePageId(firstAddedId);
          setBatchPreferCardNext(false);
          openWorkspace('batch-review');
        }
      } finally {
        setImportProgress(null);
      }
    },
    [handleAddImage, openWorkspace]
  );

  const handleConfigurePinLock = useCallback(() => {
    if (pinConfigured) {
      setPinModal({
        mode: 'disable',
        onUnlocked: () => {
          removePinLock();
          setPinConfigured(false);
          setPinModal(null);
          showNotice(isRtl ? 'تم إلغاء قفل التطبيق بنجاح' : 'App PIN lock disabled');
        },
      });
    } else {
      setPinModal({
        mode: 'setup',
        onUnlocked: () => {
          setPinConfigured(true);
          setPinModal(null);
          showNotice(isRtl ? 'تم تفعيل قفل التطبيق برمز PIN' : 'App PIN lock enabled');
        },
      });
    }
  }, [isRtl, pinConfigured, showNotice]);

  const handleToggleLockDoc = useCallback(
    (docId: string) => {
      const target = savedDocsRef.current.find((d) => d.id === docId);
      if (!target) return;

      const applyLockState = async (locked: boolean) => {
        const updated: SavedDocumentRecord = { ...target, isLocked: locked };
        await putSavedDocument(updated);
        setSavedDocs((prev) => prev.map((d) => (d.id === docId ? updated : d)));
        showNotice(
          locked
            ? isRtl
              ? 'تم قفل الملف برمز PIN'
              : 'File locked with PIN'
            : isRtl
              ? 'تم فك قفل الملف'
              : 'File unlocked'
        );
      };

      if (target.isLocked) {
        setPinModal({
          mode: 'unlock-action',
          title: isRtl ? 'أدخل رمز PIN لفك قفل الملف' : 'Enter PIN to unlock file',
          onUnlocked: () => {
            setPinModal(null);
            void applyLockState(false);
          },
        });
      } else if (!pinConfigured) {
        setPinModal({
          mode: 'setup',
          title: isRtl ? 'تعيين رمز PIN لحماية الملفات' : 'Set a PIN to protect files',
          onUnlocked: () => {
            setPinConfigured(true);
            setPinModal(null);
            void applyLockState(true);
          },
        });
      } else {
        void applyLockState(true);
      }
    },
    [isRtl, pinConfigured, showNotice]
  );

  const handleProtectedDocAction = useCallback(
    (doc: SavedDocumentRecord, action: 'download' | 'share') => {
      const run = () => {
        if (action === 'share') {
          void shareBlobOrDownload(doc.blob, doc.name);
        } else {
          triggerBlobDownload(doc.blob, doc.name);
        }
      };

      if (doc.isLocked) {
        setPinModal({
          mode: 'unlock-action',
          title: isRtl ? 'ملف محمي — أدخل رمز PIN للمتابعة' : 'Locked File — Enter PIN',
          onUnlocked: () => {
            setPinModal(null);
            run();
          },
        });
      } else {
        run();
      }
    },
    [isRtl]
  );

  const handleUpdatePage = useCallback(
    (id: string, updater: (prev: ScannedPage) => ScannedPage) => {
      const current = pagesRef.current.find((p) => p.id === id);
      if (!current) return;
      const next = updater(current);
      setPages((prev) => prev.map((p) => (p.id === id ? next : p)));
      scheduleReprocess(next);
    },
    [scheduleReprocess]
  );

  const handleRotatePage = useCallback(
    (id: string) => {
      handleUpdatePage(id, (prev) => ({
        ...prev,
        rotation: ((prev.rotation + 90) % 360) as 0 | 90 | 180 | 270,
      }));
    },
    [handleUpdatePage]
  );

  const handleDeletePage = useCallback((id: string) => {
    setPages((prev) => {
      const remaining = prev.filter((p) => p.id !== id);
      setActivePageId((curr) => (curr === id ? remaining[0]?.id ?? null : curr));
      return remaining;
    });
    setCardConfig((prev) => ({
      ...prev,
      frontPageId: prev.frontPageId === id ? null : prev.frontPageId,
      backPageId: prev.backPageId === id ? null : prev.backPageId,
    }));
  }, []);

  const handleMovePage = useCallback((id: string, delta: -1 | 1) => {
    setPages((prev) => {
      const idx = prev.findIndex((p) => p.id === id);
      if (idx === -1) return prev;
      const target = idx + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  }, []);

  const handleAssignCardRole = useCallback((id: string, role: 'front' | 'back') => {
    setPages((prev) =>
      prev.map((p) => {
        if (p.id === id) return { ...p, cardRole: role };
        if (p.cardRole === role) return { ...p, cardRole: 'none' };
        return p;
      })
    );
    setCardConfig((prev) => ({
      ...prev,
      frontPageId: role === 'front' ? id : prev.frontPageId === id ? null : prev.frontPageId,
      backPageId: role === 'back' ? id : prev.backPageId === id ? null : prev.backPageId,
    }));
  }, []);

  const handleUploadCardSide = useCallback(
    async (side: 'front' | 'back', dataUrl: string) => {
      await handleAddImage(dataUrl, { autoCorners: true, cardRole: side });
    },
    [handleAddImage]
  );

  const handleLoadSampleDoc = useCallback(async () => {
    const sample = generateSampleDocument();
    const added = await handleAddImage(sample.dataUrl, {
      suggestedCorners: sample.suggestedCorners,
      title: lang === 'ar' ? 'مستند تجريبي' : 'Sample Document',
    });
    setActivePageId(added.id);
    setEditorSubTabIntent('clean');
    openWorkspace('edit');
  }, [handleAddImage, lang, openWorkspace]);

  const handleLoadSampleIdPair = useCallback(async () => {
    const front = generateSampleIdCard('front');
    const back = generateSampleIdCard('back');
    await handleAddImage(front.dataUrl, {
      suggestedCorners: front.suggestedCorners,
      cardRole: 'front',
      title: lang === 'ar' ? 'وجه البطاقة (تجريبي)' : 'ID Front (Sample)',
    });
    await handleAddImage(back.dataUrl, {
      suggestedCorners: back.suggestedCorners,
      cardRole: 'back',
      title: lang === 'ar' ? 'ظهر البطاقة (تجريبي)' : 'ID Back (Sample)',
    });
    openWorkspace('card-a4');
  }, [handleAddImage, lang, openWorkspace]);

  const handleUpdatePageOcr = useCallback((id: string, text: string) => {
    setPages((prev) => prev.map((p) => (p.id === id ? { ...p, ocrText: text } : p)));
  }, []);

  const handleTriggerTool = useCallback(
    async (tool: ToolActionId) => {
      const currentPages = pagesRef.current;
      const targetPage = currentPages.find((p) => p.id === activePageId) ?? currentPages[0] ?? null;

      const askCaptureFirst = () => {
        showNotice(
          isRtl
            ? 'التقط صورة بالكاميرا أو استورد صورة أولاً لاستخدام هذه الأداة'
            : 'Capture or import an image first to use this tool'
        );
        openWorkspace('capture');
      };

      switch (tool) {
        case 'to-word':
        case 'extract-text':
        case 'translate':
          setOcrOutputMode('word');
          if (!targetPage) {
            askCaptureFirst();
          } else {
            openWorkspace('ocr');
          }
          break;

        case 'to-excel':
          setOcrOutputMode('excel');
          if (!targetPage) {
            askCaptureFirst();
          } else {
            openWorkspace('ocr');
          }
          break;

        case 'to-ppt':
          if (currentPages.length === 0) {
            askCaptureFirst();
          } else {
            await exportPagesToPptx(
              currentPages,
              `al-idrisi-slides-${new Date().toISOString().slice(0, 10)}.pptx`
            );
            showNotice(
              isRtl
                ? 'تم تصدير الصفحات إلى عرض PowerPoint (.pptx)'
                : 'Exported pages to PowerPoint (.pptx)'
            );
          }
          break;

        case 'to-pdf':
        case 'compress-pdf':
          setExportSource('pages');
          openWorkspace('export');
          break;

        case 'merge-pdf':
          setPdfToolsModal('merge');
          break;

        case 'extract-pdf':
          setPdfToolsModal('extract');
          break;

        case 'app-lock':
          handleConfigurePinLock();
          break;

        case 'long-image':
          if (currentPages.length === 0) {
            askCaptureFirst();
          } else {
            await exportLongVerticalImage(
              currentPages,
              `al-idrisi-long-${new Date().toISOString().slice(0, 10)}.jpg`
            );
            showNotice(
              isRtl
                ? 'تم تصدير صفحات المستند في صورة طويلة واحدة'
                : 'Exported pages into a single long image'
            );
          }
          break;

        case 'signature':
          if (!targetPage) {
            askCaptureFirst();
          } else {
            setEditorSubTabIntent('signature');
            openWorkspace('edit');
          }
          break;

        case 'watermark':
          if (!targetPage) {
            askCaptureFirst();
          } else {
            setEditorSubTabIntent('watermark');
            openWorkspace('edit');
          }
          break;

        case 'reorder-pages':
          setCaptureMode('batch');
          openWorkspace('capture');
          break;

        case 'erase-marks':
          if (!targetPage) {
            askCaptureFirst();
          } else {
            setEditorRetouchIntent('blur');
            setEditorSubTabIntent('retouch');
            openWorkspace('edit');
          }
          break;

        case 'smart-erase':
          if (!targetPage) {
            askCaptureFirst();
          } else {
            setEditorRetouchIntent('erase');
            setEditorSubTabIntent('retouch');
            openWorkspace('edit');
          }
          break;

        case 'enhance-docs':
          if (!targetPage) {
            askCaptureFirst();
          } else {
            handleUpdatePage(targetPage.id, (prev) => ({
              ...prev,
              enhancements: {
                filter: 'enhanced_color',
                shadowRemoval: 85,
                glareReduction: 35,
                brightness: 6,
                contrast: 16,
                sharpness: 38,
              },
            }));
            setEditorSubTabIntent('clean');
            openWorkspace('edit');
          }
          break;

        case 'restore-original':
          if (!targetPage) {
            askCaptureFirst();
          } else {
            handleUpdatePage(targetPage.id, (prev) => ({
              ...prev,
              enhancements: { ...DEFAULT_ENHANCEMENTS, filter: 'original', shadowRemoval: 0, glareReduction: 0 },
              strokes: [],
              signature: null,
              watermark: { ...prev.watermark, enabled: false },
            }));
            setEditorSubTabIntent('clean');
            openWorkspace('edit');
          }
          break;

        case 'id-card':
          setCardConfig((prev) => {
            const pos = getPresetPositions('vertical', 85.6, 54.0, prev.scalePercent);
            return { ...prev, cardWidthMm: 85.6, cardHeightMm: 54.0, layout: 'vertical', ...pos };
          });
          openWorkspace('card-a4');
          break;

        case 'id-photo':
          setCardConfig((prev) => {
            const pos = getPresetPositions('horizontal', 35, 45, prev.scalePercent);
            return { ...prev, cardWidthMm: 35, cardHeightMm: 45, layout: 'horizontal', ...pos };
          });
          openWorkspace('card-a4');
          break;

        case 'scan-books':
          setCaptureMode('batch');
          openWorkspace('capture');
          break;

        case 'whiteboard':
          setCaptureMode('whiteboard');
          openWorkspace('capture');
          break;

        case 'timestamp-stamp':
          if (!targetPage) {
            askCaptureFirst();
          } else {
            const stamp = new Date().toLocaleString(isRtl ? 'ar-EG' : 'en-US', {
              dateStyle: 'medium',
              timeStyle: 'short',
            });
            handleUpdatePage(targetPage.id, (prev) => ({
              ...prev,
              watermark: {
                ...prev.watermark,
                enabled: true,
                text: stamp,
                opacity: 0.24,
              },
            }));
            setEditorSubTabIntent('watermark');
            openWorkspace('edit');
          }
          break;

        case 'qr-scan':
          setCaptureMode('qr');
          openWorkspace('capture');
          break;
      }
    },
    [activePageId, handleConfigurePinLock, handleUpdatePage, isRtl, openWorkspace, showNotice]
  );

  const triggerPrint = (src: 'pages' | 'card-a4') => {
    setPrintSource(src);
    setTimeout(() => {
      window.print();
    }, 80);
  };

  const mainNavItems: { id: MainTab; label: string; icon: typeof Home }[] = [
    { id: 'home', label: isRtl ? 'الصفحة الرئيسية' : 'Home', icon: Home },
    { id: 'files', label: isRtl ? 'الملفات' : 'Files', icon: FolderOpen },
    { id: 'tools', label: isRtl ? 'أدوات' : 'Tools', icon: LayoutGrid },
    { id: 'me', label: isRtl ? 'أنا' : 'Me', icon: User },
  ];

  const isSubWorkspace = !MAIN_TABS.includes(activeView as MainTab);
  const currentHighlightedTab: MainTab = MAIN_TABS.includes(activeView as MainTab)
    ? (activeView as MainTab)
    : lastMainTab;

  const frontCardPage = pages.find((p) => p.id === cardConfig.frontPageId) ?? null;
  const backCardPage = pages.find((p) => p.id === cardConfig.backPageId) ?? null;
  const cardScale = cardConfig.scalePercent / 100;

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          setIsDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) {
          setIsDragOver(false);
        }
      }}
      onDrop={async (e) => {
        e.preventDefault();
        setIsDragOver(false);
        if (e.dataTransfer?.files?.length) {
          await handleImportPhotosFromHomeOrTools(e.dataTransfer.files);
        }
      }}
      className="min-h-screen flex flex-col bg-slate-50 text-slate-900 relative"
    >
      {isDragOver && (
        <div className="fixed inset-0 z-50 bg-teal-950/70 backdrop-blur-xs border-4 border-dashed border-teal-400 flex flex-col items-center justify-center p-6 text-white pointer-events-none">
          <p className="text-lg font-extrabold">
            {isRtl
              ? 'أفلت الصور أو ملفات PDF هنا للاستيراد الفوري'
              : 'Drop images or PDF files here to import'}
          </p>
        </div>
      )}
      {/* Top Bar: 3-Zone Contract */}
      <header className="sticky top-0 z-30 h-12 lg:h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-3 lg:gap-6 no-print">
        {/* Zone 1: Back Button (in Sub-Workspaces) + Brand Wordmark */}
        <div className="flex items-center gap-2 shrink-0">
          {isSubWorkspace && (
            <button
              type="button"
              onClick={() => openWorkspace(lastMainTab)}
              aria-label={isRtl ? 'رجوع' : 'Back'}
              className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center transition-colors cursor-pointer"
            >
              {isRtl ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => openWorkspace('home')}
            className="cursor-pointer shrink-0"
          >
            <BrandLogo lang={lang} variant="compact" />
          </button>
        </div>

        {/* Zone 2: Desktop Single-Line Primary Navigation + Scan CTA */}
        <nav className="hidden lg:flex items-center gap-5">
          {mainNavItems.map((item) => {
            const Icon = item.icon;
            const active = currentHighlightedTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => openWorkspace(item.id)}
                className={`min-h-[40px] px-2 text-sm font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-teal-700 text-teal-700'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setCaptureMode('single');
              openWorkspace('capture');
            }}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Camera className="w-4 h-4" />
            <span>{isRtl ? 'مسح ضوئي' : 'Scan'}</span>
          </button>
        </nav>

        {/* Zone 3: Install + Sync Shortcut + Language + Guide */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {!appUpdater.isInstalled && appUpdater.isInstallable && (
            <button
              type="button"
              onClick={appUpdater.installApp}
              className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-800 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span className="hidden sm:inline">{isRtl ? 'تثبيت' : 'Install'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => openWorkspace('sync-settings')}
            className={`min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeView === 'sync-settings'
                ? 'bg-teal-700 text-white'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
            }`}
          >
            <Cloud className="w-4 h-4" />
            <span className="hidden sm:inline">{t.header.syncBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
            className="min-h-[38px] px-2 py-1.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-100 flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Globe className="w-4 h-4 text-teal-700" />
            <span className="hidden sm:inline">{t.header.langToggle}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowGuide(true)}
            aria-label={t.header.guideBtn}
            className="min-h-[38px] min-w-[38px] px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <HelpCircle className="w-4 h-4" />
            <span className="hidden md:inline">{t.header.guideBtn}</span>
          </button>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-4 pb-24 lg:pb-10 no-print">
        {/* OTA App Update Available Prompt */}
        {appUpdater.updateAvailable && !appUpdater.dismissedBanner && (
          <div className="mb-3 px-4 py-3 rounded-2xl bg-teal-900 text-white text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2.5 shadow-sm">
            <div className="flex items-center gap-2 font-semibold">
              <RefreshCw className="w-4 h-4 text-teal-300 shrink-0" />
              <span>
                {isRtl
                  ? `يتوفر إصدار جديد من الإدريسي سكان (${appUpdater.latestVersion}) — ملفاتك محفوظة بأمان`
                  : `A new update (${appUpdater.latestVersion}) is ready — your local files stay preserved`}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={appUpdater.applyUpdate}
                className="min-h-[36px] px-3 py-1 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold transition-colors cursor-pointer"
              >
                {isRtl ? 'تحديث الآن' : 'Update Now'}
              </button>
              <button
                type="button"
                onClick={() => appUpdater.setDismissedBanner(true)}
                aria-label={isRtl ? 'إغلاق' : 'Dismiss'}
                className="min-h-[36px] min-w-[36px] rounded-xl hover:bg-white/10 text-teal-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Non-Intrusive Offline Status Notice */}
        {!effectiveOnline && (
          <div className="mb-3 px-4 py-2 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0" />
            <span>
              {isRtl
                ? 'وضع العمل دون اتصال نشط — يتم حفظ جميع ملفاتك محلياً على الجهاز'
                : 'Offline Mode — All scans and exports are safely cached locally'}
            </span>
          </div>
        )}

        {bannerToast && (
          <div className="mb-3 px-4 py-2.5 rounded-2xl bg-slate-900 text-white text-xs sm:text-sm font-medium flex items-center justify-between gap-2">
            <span>{bannerToast}</span>
          </div>
        )}

        {activeView === 'home' && (
          <HomeView
            lang={lang}
            pages={pages}
            savedDocs={savedDocs}
            googleUser={googleUser}
            effectiveOnline={effectiveOnline}
            rafiqQuranUrl={rafiqQuranUrl}
            onSearchFiles={(q) => {
              setFilesSearchSeed(q);
              openWorkspace('files');
            }}
            onOpenCapture={() => {
              setCaptureMode('single');
              openWorkspace('capture');
            }}
            onOpenIdCard={() => openWorkspace('card-a4')}
            onOpenOcr={() => {
              setOcrOutputMode('word');
              openWorkspace('ocr');
            }}
            onOpenExport={() => {
              setExportSource('pages');
              openWorkspace('export');
            }}
            onOpenTools={() => openWorkspace('tools')}
            onOpenFiles={() => openWorkspace('files')}
            onOpenSync={() => openWorkspace('sync-settings')}
            onEditPage={(pageId) => {
              setActivePageId(pageId);
              setEditorSubTabIntent('clean');
              openWorkspace('edit');
            }}
            onImportPhotos={handleImportPhotosFromHomeOrTools}
            onLoadSampleDoc={handleLoadSampleDoc}
          />
        )}

        {activeView === 'files' && (
          <FilesView
            lang={lang}
            pages={pages}
            savedDocs={savedDocs}
            folders={folders}
            googleUser={googleUser}
            effectiveOnline={effectiveOnline}
            initialSearch={filesSearchSeed}
            pinConfigured={pinConfigured}
            onImportPhotos={handleImportPhotosFromHomeOrTools}
            onCreateFolder={handleCreateFolder}
            onMoveDocToFolder={handleMoveDocToFolder}
            onEditPage={(pageId) => {
              setActivePageId(pageId);
              setEditorSubTabIntent('clean');
              openWorkspace('edit');
            }}
            onUploadSingleDoc={uploadSingleDoc}
            onRecompressDoc={async (id, lvl) => {
              await handleRecompressDoc(id, lvl);
            }}
            onDeleteDoc={handleDeleteDoc}
            onOpenSync={() => openWorkspace('sync-settings')}
            onOpenExport={() => {
              setExportSource('pages');
              openWorkspace('export');
            }}
            onOpenPdfTools={(mode) => setPdfToolsModal(mode)}
            onToggleLockDoc={handleToggleLockDoc}
            onProtectedDocAction={handleProtectedDocAction}
          />
        )}

        {activeView === 'tools' && (
          <ToolsView
            lang={lang}
            onTriggerTool={handleTriggerTool}
            onImportPhotos={handleImportPhotosFromHomeOrTools}
          />
        )}

        {activeView === 'me' && (
          <MeView
            lang={lang}
            user={googleUser}
            settings={syncSettings}
            isOnline={isOnline}
            savedDocs={savedDocs}
            pagesCount={pages.length}
            isSyncingQueue={isSyncingQueue}
            rafiqQuranUrl={rafiqQuranUrl}
            currentVersion={appUpdater.currentVersion}
            latestVersion={appUpdater.latestVersion}
            updateAvailable={appUpdater.updateAvailable}
            offlineReady={appUpdater.offlineReady}
            updateCheckState={appUpdater.checkState}
            lastCheckedAt={appUpdater.lastCheckedAt}
            isInstallable={appUpdater.isInstallable}
            isInstalled={appUpdater.isInstalled}
            isIOS={appUpdater.isIOS}
            onCheckForUpdates={appUpdater.checkForUpdates}
            onApplyUpdate={appUpdater.applyUpdate}
            onInstallApp={appUpdater.installApp}
            onUpdateRafiqUrl={(url) => setRafiqQuranUrl(saveRafiqQuranUrl(url))}
            onOpenSyncSettings={() => openWorkspace('sync-settings')}
            onSyncAllQueued={syncAllQueued}
            onStartDemoSync={handleStartDemoSync}
            onSignInGoogle={handleSignInGoogle}
            onOpenCapture={() => {
              setCaptureMode('single');
              openWorkspace('capture');
            }}
            onOpenQrScanner={() => {
              setCaptureMode('qr');
              openWorkspace('capture');
            }}
            onOpenCardA4={() => openWorkspace('card-a4')}
            onOpenExport={() => {
              setExportSource('pages');
              openWorkspace('export');
            }}
            onOpenTools={() => openWorkspace('tools')}
            onOpenFiles={() => openWorkspace('files')}
            onToggleLanguage={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
            onOpenGuide={() => setShowGuide(true)}
            pinConfigured={pinConfigured}
            onConfigurePinLock={handleConfigurePinLock}
          />
        )}

        {activeView === 'capture' && (
          <CaptureView
            lang={lang}
            t={t.capture}
            pages={pages}
            activePageId={activePage?.id ?? null}
            captureMode={captureMode}
            onChangeMode={setCaptureMode}
            onAddImage={handleAddImage}
            onSelectPage={setActivePageId}
            onRotatePage={handleRotatePage}
            onDeletePage={handleDeletePage}
            onMovePage={handleMovePage}
            onNavigateEdit={(id, subTab, retouchTool) => {
              setActivePageId(id);
              setEditorSubTabIntent(subTab ?? 'clean');
              setEditorRetouchIntent(retouchTool ?? null);
              openWorkspace('edit');
            }}
            onNavigateBatchReview={(pageId, preferCard) => {
              if (pageId) setActivePageId(pageId);
              setBatchPreferCardNext(Boolean(preferCard));
              openWorkspace('batch-review');
            }}
            onNavigateCardA4={() => openWorkspace('card-a4')}
            onNavigateOcr={(mode) => {
              setOcrOutputMode(mode);
              openWorkspace('ocr');
            }}
            onOpenTools={() => openWorkspace('tools')}
            onCloseCamera={() => openWorkspace(lastMainTab)}
            onLoadSampleIdPair={handleLoadSampleIdPair}
          />
        )}

        {activeView === 'batch-review' && (
          <BatchReviewView
            lang={lang}
            pages={pages}
            activePageId={activePage?.id ?? null}
            preferCardNext={batchPreferCardNext}
            onSelectPage={setActivePageId}
            onUpdatePage={handleUpdatePage}
            onRotatePage={handleRotatePage}
            onDeletePage={handleDeletePage}
            onApproveAllAndContinue={(target) => {
              if (target === 'export') {
                setExportSource('pages');
                openWorkspace('export');
              } else if (target === 'card-a4') {
                openWorkspace('card-a4');
              } else {
                setEditorSubTabIntent('clean');
                openWorkspace('edit');
              }
            }}
            onBackToCapture={() => openWorkspace('capture')}
          />
        )}

        {activeView === 'edit' && (
          <EditorView
            lang={lang}
            t={t.edit}
            pages={pages}
            activePage={activePage}
            requestedSubTab={editorSubTabIntent}
            requestedRetouchTool={editorRetouchIntent}
            onClearEditorIntent={() => {
              setEditorSubTabIntent(null);
              setEditorRetouchIntent(null);
            }}
            onSelectPage={setActivePageId}
            onUpdatePage={handleUpdatePage}
            onRotatePage={handleRotatePage}
            onAssignCardRole={handleAssignCardRole}
            onGoCapture={() => openWorkspace('capture')}
            onGoExport={() => {
              setExportSource('pages');
              openWorkspace('export');
            }}
            onGoOcr={() => {
              setOcrOutputMode('word');
              openWorkspace('ocr');
            }}
            isProcessing={processingId !== null}
          />
        )}

        {activeView === 'card-a4' && (
          <CardA4View
            lang={lang}
            t={t.cardA4}
            pages={pages}
            config={cardConfig}
            onChangeConfig={setCardConfig}
            onUploadCardSide={handleUploadCardSide}
            onExportCardPdf={() => {
              setExportSource('card-a4');
              openWorkspace('export');
            }}
            onPrintCardA4={() => triggerPrint('card-a4')}
          />
        )}

        {activeView === 'export' && (
          <ExportView
            lang={lang}
            t={t.exportPdf}
            pages={pages}
            cardConfig={cardConfig}
            source={exportSource}
            savedDocs={savedDocs}
            onChangeSource={setExportSource}
            onPrintSource={triggerPrint}
            onSaveExportedPdf={handleSaveExportedPdf}
            onRecompressDoc={handleRecompressDoc}
            onOpenSyncView={() => openWorkspace('sync-settings')}
          />
        )}

        {activeView === 'ocr' && (
          <OcrWordView
            lang={lang}
            t={t.ocr}
            pages={pages}
            activePage={activePage}
            requestedOutputMode={ocrOutputMode}
            onSelectPage={setActivePageId}
            onUpdatePageOcr={handleUpdatePageOcr}
            onSaveWordDocument={handleSaveWordDocument}
            onSaveCsvDocument={handleSaveCsvDocument}
            onOpenSyncView={() => openWorkspace('sync-settings')}
          />
        )}

        {activeView === 'qr' && <QrScannerView lang={lang} />}

        {activeView === 'sync-settings' && (
          <SyncSettingsView
            lang={lang}
            t={t.sync}
            user={googleUser}
            settings={syncSettings}
            isOnline={isOnline}
            savedDocs={savedDocs}
            isSyncingQueue={isSyncingQueue}
            authError={authError}
            onUpdateSettings={updateSyncSettings}
            onSignInGoogle={handleSignInGoogle}
            onStartDemoSync={handleStartDemoSync}
            onSignOut={handleSignOut}
            onUploadSingleDoc={uploadSingleDoc}
            onSyncAllQueued={syncAllQueued}
            onRecompressDoc={async (id, lvl) => {
              await handleRecompressDoc(id, lvl);
            }}
            onDeleteDoc={handleDeleteDoc}
          />
        )}
      </main>

      {/* Batch Gallery Auto-Crop Progress Overlay */}
      {importProgress && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center text-white no-print">
          <div className="w-11 h-11 border-4 border-teal-400 border-t-transparent rounded-full animate-spin mb-3" />
          <p className="text-sm sm:text-base font-bold">
            {isRtl
              ? 'جاري تحديد الحواف بالذكاء الاصطناعي وتجهيز المعاينة...'
              : 'Detecting edges with AI and preparing live preview...'}
          </p>
          <p className="text-xs text-slate-300 mt-1 font-mono-num">
            {importProgress.done} / {importProgress.total}
          </p>
        </div>
      )}

      {/* Floating Camera FAB on Home & Files (Mobile Thumb Ergonomics) */}
      {(activeView === 'home' || activeView === 'files') && (
        <button
          type="button"
          onClick={() => {
            setCaptureMode('single');
            openWorkspace('capture');
          }}
          aria-label={isRtl ? 'التقاط بالكاميرا' : 'Open Camera Scanner'}
          className="fixed bottom-20 end-5 z-40 lg:hidden w-14 h-14 rounded-full bg-teal-600 hover:bg-teal-500 active:scale-95 text-white shadow-lg shadow-teal-900/25 flex items-center justify-center transition-transform cursor-pointer no-print"
        >
          <Camera className="w-6 h-6" />
        </button>
      )}

      {/* Mobile Bottom Tab Navigation (4 Primary Tabs: Home, Files, Tools, Me) */}
      <nav className="fixed bottom-0 inset-x-0 z-40 lg:hidden bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe no-print">
        <div className="grid grid-cols-4 h-14 items-center">
          {mainNavItems.map((item) => {
            const Icon = item.icon;
            const active = currentHighlightedTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => openWorkspace(item.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
                  active ? 'text-teal-700' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" strokeWidth={active ? 2.4 : 1.9} />
                <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap truncate max-w-full">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Usage Guide Modal */}
      {showGuide && <GuideModal t={t.guide} onClose={() => setShowGuide(false)} />}

      {/* PDF Merge & Extract Modal */}
      {pdfToolsModal && (
        <PdfToolsModal
          lang={lang}
          initialMode={pdfToolsModal}
          savedPdfs={savedDocs.filter((d) => d.format === 'pdf')}
          onClose={() => setPdfToolsModal(null)}
          onSaveMergedOrExtractedPdf={async (filename, blob, sizeBytes, pageDataUrls) => {
            await persistExportedRecord({
              id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              name: filename,
              format: 'pdf',
              category: 'document',
              mimeType: 'application/pdf',
              blob,
              sizeBytes,
              pageDataUrls,
              pageCount: pageDataUrls?.length,
              thumbnailUrl: pageDataUrls?.[0],
              syncStatus: 'local',
              createdAt: Date.now(),
            });
          }}
          onSendRenderedImagesToBatch={async (dataUrls, baseTitle) => {
            let firstId: string | null = null;
            for (let i = 0; i < dataUrls.length; i++) {
              const added = await handleAddImage(dataUrls[i], {
                autoCorners: true,
                title: `${baseTitle} - ${i + 1}`,
              });
              if (!firstId) firstId = added.id;
            }
            if (firstId) {
              setActivePageId(firstId);
              setBatchPreferCardNext(false);
              openWorkspace('batch-review');
            }
          }}
        />
      )}

      {/* App Security Lock Modal / PIN Setup */}
      {(appLocked || pinModal) && (
        <LockScreenModal
          lang={lang}
          mode={appLocked ? 'unlock-app' : pinModal!.mode}
          titleOverride={appLocked ? undefined : pinModal?.title}
          onSuccess={() => {
            if (appLocked) {
              setAppLocked(false);
            } else {
              pinModal?.onUnlocked();
            }
          }}
          onCancel={appLocked ? undefined : () => setPinModal(null)}
        />
      )}

      {/* Dedicated Hidden Print Layout (100% A4 Exact Millimeters) */}
      <div className="hidden print-only">
        {printSource === 'card-a4' ? (
          <div
            className="print-page relative bg-white"
            style={{ width: `${A4_WIDTH_MM}mm`, height: `${A4_HEIGHT_MM}mm`, display: 'block' }}
          >
            {frontCardPage && (
              <img
                src={frontCardPage.processedDataUrl}
                alt="Card Front"
                style={{
                  position: 'absolute',
                  left: `${cardConfig.frontPos.xMm}mm`,
                  top: `${cardConfig.frontPos.yMm}mm`,
                  width: `${cardConfig.cardWidthMm * cardScale}mm`,
                  height: `${cardConfig.cardHeightMm * cardScale}mm`,
                  border: cardConfig.showCutGuides ? '0.3mm dashed #64748b' : 'none',
                  objectFit: 'fill',
                }}
              />
            )}
            {backCardPage && (
              <img
                src={backCardPage.processedDataUrl}
                alt="Card Back"
                style={{
                  position: 'absolute',
                  left: `${cardConfig.backPos.xMm}mm`,
                  top: `${cardConfig.backPos.yMm}mm`,
                  width: `${cardConfig.cardWidthMm * cardScale}mm`,
                  height: `${cardConfig.cardHeightMm * cardScale}mm`,
                  border: cardConfig.showCutGuides ? '0.3mm dashed #64748b' : 'none',
                  objectFit: 'fill',
                }}
              />
            )}
          </div>
        ) : (
          pages.map((p) => (
            <div key={p.id} className="print-page bg-white">
              <img
                src={p.processedDataUrl}
                alt={p.title}
                style={{ maxWidth: '190mm', maxHeight: '277mm', objectFit: 'contain' }}
              />
            </div>
          ))
        )}
      </div>
    </div>
  );
}
