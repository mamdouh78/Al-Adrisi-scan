import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  Cloud,
  Download,
  ExternalLink,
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
  FilterPreset,
  GoogleUserProfile,
  Language,
  MainTab,
  PageSnapshot,
  QuadCorners,
  SavedDocumentRecord,
  ScanBatchFolder,
  ScannedPage,
  SyncSettings,
  WorkspaceView,
} from './types';
import { translations } from './i18n/translations';
import {
  analyzeSmartDocumentEnhancements,
  autoDetectDocumentCorners,
  DEFAULT_CORNERS,
  DEFAULT_ENHANCEMENTS,
  detectDocumentProfile,
  loadImage,
  processPagePipeline,
  readAndNormalizeImageFile,
  smartEnhanceScannedPage,
} from './utils/imageProcessing';
import { detectDocumentCornersWithAI } from './utils/aiEdgeDetect';
import { generateSampleDocument, generateSampleIdCard } from './utils/sampleGenerator';
import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  exportLongVerticalImage,
  exportPagesToPptx,
  generatePdfBlob,
  generatePdfFromImages,
  PdfGenerationResult,
  resolveCardPairPages,
  triggerBlobDownload,
} from './utils/exportUtils';
import {
  clearActiveDraft,
  getAllSavedDocuments,
  getAllScanBatches,
  loadActiveDraft,
  putSavedDocument,
  putScanBatch,
  removeSavedDocument,
  removeScanBatch,
  saveActiveDraft,
} from './utils/offlineStorage';
import { isPdfFile, renderPdfToImages } from './utils/pdfImport';
import { isPinConfigured, removePinLock } from './utils/securityLock';
import { loadFolders, saveFolders } from './utils/folderStorage';
import { loadRafiqQuranUrl } from './config/appInfo';
import { useAppUpdaterAndInstall } from './hooks/useAppUpdaterAndInstall';
import { BrandLogo } from './components/BrandLogo';
import {
  auth,
  deleteSyncedDocMetadata,
  fetchUserSyncedDocs,
  RemoteSyncedDocMeta,
  saveSyncedDocMetadata,
  setFirestoreNetworkEnabled,
  subscribeUserSyncedDocs,
  testFirestoreConnection,
  upsertUserProfile,
} from './firebase';
import { buildApiUrl, isCapacitorNative } from './config/apiBase';
import { consumePendingAndroidAuthUrl, openExternalUrl } from './utils/nativeBridge';
import {
  buildMobileAuthCallbackUrl,
  clearGoogleSession,
  consumeGoogleRedirectResult,
  createDemoGoogleProfile,
  downloadDriveFileBlob,
  downloadDriveJson,
  DRIVE_FOLDER_NAME,
  ensureDriveAccessToken,
  ensureDriveAppFolder,
  extractTokensFromAuthCallbackUrl,
  FIREBASE_AUTHORIZED_DOMAINS_URL,
  formatGoogleAuthError,
  formatSyncedName,
  getInMemoryToken,
  GOOGLE_OAUTH_CONSENT_URL,
  launchHostedMobileAuthIfAvailable,
  launchNativeGoogleAuthDialog,
  listDriveAppFolderFiles,
  loadSyncSettings,
  renameDriveFile,
  requestInteractiveDriveToken,
  runWebMobileAuthRelay,
  saveSyncSettings,
  signInWithGoogleCredentialTokens,
  signInWithGoogleFirebase,
  signOutGoogleSession,
  subscribeGoogleAuthState,
  trashDriveFile,
  compactScanBatchForDrive,
  uploadDocumentToDrive,
  uploadJsonPackageToDrive,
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
import { PrintablePageItem, PrintPreviewModal } from './components/PrintPreviewModal';
import { ShareSheetModal, ShareSheetPayload } from './components/ShareSheetModal';

const INITIAL_CARD_POS = getPresetPositions('vertical', 85.6, 54.0, 100);

const MAIN_TABS: MainTab[] = ['home', 'files', 'tools', 'me'];

function getMimeTypeFromFormat(format: SavedDocumentRecord['format']): string {
  switch (format) {
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'xlsx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case 'csv':
      return 'text/csv;charset=utf-8;';
    default:
      return 'application/pdf';
  }
}

function inferFormatFromDriveItem(
  name: string,
  mimeType: string
): SavedDocumentRecord['format'] {
  const lowerName = name.toLowerCase();
  const lowerMime = mimeType.toLowerCase();
  if (lowerName.endsWith('.docx') || lowerMime.includes('wordprocessingml')) {
    return 'docx';
  }
  if (lowerName.endsWith('.xlsx') || lowerMime.includes('spreadsheetml')) {
    return 'xlsx';
  }
  if (lowerName.endsWith('.csv') || lowerMime.includes('text/csv')) {
    return 'csv';
  }
  return 'pdf';
}

export default function App() {
  const [lang, setLang] = useState<Language>('ar');
  const [activeView, setActiveView] = useState<WorkspaceView>('home');
  const [lastMainTab, setLastMainTab] = useState<MainTab>('home');
  const [captureMode, setCaptureMode] = useState<CaptureMode>('single');
  const [pages, setPages] = useState<ScannedPage[]>([]);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [exportSource, setExportSource] = useState<'pages' | 'card-a4'>('pages');
  const [printSource, setPrintSource] = useState<'pages' | 'card-a4' | 'custom'>('pages');
  const [printOverrideImages, setPrintOverrideImages] = useState<{ title: string; url: string }[] | null>(null);
  const [printModalData, setPrintModalData] = useState<{
    title: string;
    pages: PrintablePageItem[];
    initialSelectedIds?: string[];
    isCardA4?: boolean;
    cardConfig?: CardA4Config;
    cardFrontUrl?: string | null;
    cardBackUrl?: string | null;
  } | null>(null);
  const [showGuide, setShowGuide] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [filesSearchSeed, setFilesSearchSeed] = useState('');
  const [importProgress, setImportProgress] = useState<{ done: number; total: number } | null>(null);
  const [bannerToast, setBannerToast] = useState<string | null>(null);

  // Tool intents passed down to Editor / OCR / Batch Review / Retake
  const [editorSubTabIntent, setEditorSubTabIntent] = useState<EditorSubTab | null>(null);
  const [editorRetouchIntent, setEditorRetouchIntent] = useState<'erase' | 'blur' | null>(null);
  const [ocrOutputMode, setOcrOutputMode] = useState<'word' | 'excel'>('word');
  const [batchPreferCardNext, setBatchPreferCardNext] = useState<boolean>(false);
  const [retakeTargetPageId, setRetakeTargetPageId] = useState<string | null>(null);
  const [retakeReturnView, setRetakeReturnView] = useState<'batch-review' | 'edit'>('batch-review');

  // Offline Archive, Persistent Scan Batch Folders & Google Drive Sync State
  const [savedDocs, setSavedDocs] = useState<SavedDocumentRecord[]>([]);
  const [scanBatches, setScanBatches] = useState<ScanBatchFolder[]>([]);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  const [folders, setFolders] = useState<DocumentFolder[]>(() => loadFolders());
  const [rafiqQuranUrl] = useState<string>(() => loadRafiqQuranUrl());
  const [syncSettings, setSyncSettings] = useState<SyncSettings>(() => loadSyncSettings());
  const [googleUser, setGoogleUser] = useState<GoogleUserProfile | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);
  const [isRefreshingCloud, setIsRefreshingCloud] = useState(false);
  const [isSigningInGoogle, setIsSigningInGoogle] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [relayDeepLinkUrl, setRelayDeepLinkUrl] = useState<string | null>(null);
  const [relayBusy, setRelayBusy] = useState(false);
  const [relayError, setRelayError] = useState<string | null>(null);
  const appUpdater = useAppUpdaterAndInstall();
  const lastCloudPullKeyRef = useRef<string | null>(null);
  const lastCloudPullAtRef = useRef<number>(0);
  const cloudPullInFlightRef = useRef(false);
  const recentlyUploadedDocIdsRef = useRef<Record<string, number>>({});
  const recentlyUploadedBatchIdsRef = useRef<Record<string, number>>({});
  const hydratingDocIdsRef = useRef<Set<string>>(new Set());

  // Security PIN Lock, PDF Tools Modal & Global Drag-Drop State
  const [pinConfigured, setPinConfigured] = useState<boolean>(() => isPinConfigured());
  const [appLocked, setAppLocked] = useState<boolean>(() => isPinConfigured());
  const [pinModal, setPinModal] = useState<{
    mode: 'unlock-app' | 'setup' | 'disable' | 'unlock-action';
    title?: string;
    onUnlocked: () => void;
  } | null>(null);
  const [pdfToolsModal, setPdfToolsModal] = useState<'merge' | 'extract' | null>(null);
  const [shareSheetTarget, setShareSheetTarget] = useState<ShareSheetPayload | null>(null);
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

  const scanBatchesRef = useRef<ScanBatchFolder[]>(scanBatches);
  scanBatchesRef.current = scanBatches;

  const activeBatchIdRef = useRef<string | null>(activeBatchId);
  activeBatchIdRef.current = activeBatchId;

  const retakeTargetPageIdRef = useRef<string | null>(retakeTargetPageId);
  retakeTargetPageIdRef.current = retakeTargetPageId;

  const cardConfigRef = useRef<CardA4Config>(cardConfig);
  cardConfigRef.current = cardConfig;

  const savedDocsRef = useRef<SavedDocumentRecord[]>(savedDocs);
  savedDocsRef.current = savedDocs;

  const syncSettingsRef = useRef<SyncSettings>(syncSettings);
  syncSettingsRef.current = syncSettings;

  const googleUserRef = useRef<GoogleUserProfile | null>(googleUser);
  googleUserRef.current = googleUser;

  const processSeqRef = useRef<Record<string, number>>({});
  const processTimerRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const pageHistoryRef = useRef<Record<string, PageSnapshot[]>>({});
  const lastHistoryGroupRef = useRef<{ pageId: string; key: string; ts: number } | null>(null);
  const [undoCounts, setUndoCounts] = useState<Record<string, number>>({});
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
    const onFileFeedback = (e: Event) => {
      const detail = (e as CustomEvent<{ status?: string; filename?: string }>).detail;
      if (!detail?.status) return;
      if (detail.status === 'saved') {
        showNotice(
          lang === 'ar'
            ? `تم حفظ الملف (${detail.filename || ''}) في مجلد التنزيلات (Downloads/Al-Idrisi-Scan)`
            : `Saved (${detail.filename || 'file'}) to Downloads/Al-Idrisi-Scan`
        );
      } else if (detail.status === 'shared') {
        showNotice(
          lang === 'ar' ? 'تم تجهيز الملف للمشاركة والحفظ' : 'Prepared file for sharing/saving'
        );
      }
    };
    window.addEventListener('idrisi-file-feedback', onFileFeedback);
    return () => window.removeEventListener('idrisi-file-feedback', onFileFeedback);
  }, [lang, showNotice]);

  const buildDefaultBatchName = useCallback(
    (prefix?: string) => {
      if (prefix && prefix.trim()) return prefix.trim();
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
      const timeStr = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
      return `iscan · ${dateStr} · ${timeStr}`;
    },
    []
  );

  const flushCurrentBatchToStorage = useCallback(() => {
    const currBatchId = activeBatchIdRef.current;
    const currPages = pagesRef.current;
    if (!currBatchId || currPages.length === 0) return;
    const existing = scanBatchesRef.current.find((b) => b.id === currBatchId);
    const now = Date.now();
    const updated: ScanBatchFolder = existing
      ? {
          ...existing,
          pages: currPages,
          activePageId: activePageId ?? currPages[0]?.id ?? null,
          cardConfig: cardConfigRef.current,
          updatedAt: now,
        }
      : {
          id: currBatchId,
          name: buildDefaultBatchName(),
          pages: currPages,
          activePageId: activePageId ?? currPages[0]?.id ?? null,
          cardConfig: cardConfigRef.current,
          createdAt: now,
          updatedAt: now,
        };
    setScanBatches((prev) => {
      const next = [updated, ...prev.filter((b) => b.id !== currBatchId)];
      scanBatchesRef.current = next;
      return next;
    });
    void putScanBatch(updated);
  }, [activePageId, buildDefaultBatchName]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  // Load persisted offline documents, auto-saved scan folders & active draft from IndexedDB on mount
  useEffect(() => {
    Promise.all([getAllSavedDocuments(), getAllScanBatches(), loadActiveDraft()]).then(
      ([docs, batches, draft]) => {
        setSavedDocs(docs);
        let initialBatches = batches;

        if (draft && Array.isArray(draft.pages) && draft.pages.length > 0) {
          setPages(draft.pages);
          setActivePageId(draft.activePageId ?? draft.pages[0].id);
          if (draft.cardConfig) {
            setCardConfig(draft.cardConfig);
          }

          const matchingBatch = draft.activeBatchId
            ? batches.find((b) => b.id === draft.activeBatchId)
            : undefined;
          if (matchingBatch) {
            setActiveBatchId(matchingBatch.id);
          } else {
            const migratedId = `batch-${draft.updatedAt || Date.now()}`;
            const migrated: ScanBatchFolder = {
              id: migratedId,
              name: draft.pages[0]?.title || 'Scan Batch',
              pages: draft.pages,
              activePageId: draft.activePageId ?? draft.pages[0].id,
              cardConfig: draft.cardConfig ?? cardConfigRef.current,
              createdAt: draft.updatedAt || Date.now(),
              updatedAt: draft.updatedAt || Date.now(),
            };
            initialBatches = [migrated, ...batches];
            setActiveBatchId(migratedId);
            void putScanBatch(migrated);
          }
        }
        setScanBatches(initialBatches);
        draftHydratedRef.current = true;
      }
    );
  }, []);

  // Debounced auto-save of active scan session AND active ScanBatchFolder
  useEffect(() => {
    if (!draftHydratedRef.current) return;
    const timer = setTimeout(() => {
      if (pages.length === 0) {
        clearActiveDraft();
      } else {
        saveActiveDraft(pages, activePageId, cardConfig, activeBatchId);
      }

      if (activeBatchId) {
        const existing = scanBatchesRef.current.find((b) => b.id === activeBatchId);
        if (existing) {
          const contentChanged = existing.pages !== pages || existing.cardConfig !== cardConfig;
          const nextSyncStatus =
            contentChanged &&
            syncSettingsRef.current.syncScanFolders !== false &&
            syncSettingsRef.current.autoSync
              ? 'queued'
              : existing.syncStatus;
          const updated: ScanBatchFolder = {
            ...existing,
            pages,
            activePageId,
            cardConfig,
            syncStatus: nextSyncStatus,
            updatedAt: Date.now(),
          };
          setScanBatches((prev) =>
            prev.map((b) => (b.id === activeBatchId ? updated : b))
          );
          void putScanBatch(updated);
        }
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [pages, activePageId, cardConfig, activeBatchId]);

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

  // Subscribe to Google Auth state & silently refresh Drive token on Web/Desktop
  useEffect(() => {
    const unsubscribe = subscribeGoogleAuthState(
      (profile) => {
        setGoogleUser((prev) => {
          if (prev?.isDemo) return prev;
          return profile;
        });
        if (auth.currentUser && effectiveOnlineRef.current) {
          void upsertUserProfile(auth.currentUser).catch(() => {});
          if (!profile.driveAuthorized && !isCapacitorNative()) {
            void ensureDriveAccessToken(syncSettingsRef.current.googleClientId).then((token) => {
              if (token) {
                setGoogleUser((prev) => (prev && !prev.isDemo ? { ...prev, driveAuthorized: true } : prev));
              }
            });
          }
        }
      },
      () => {
        setGoogleUser((prev) => (prev?.isDemo ? prev : null));
      }
    );
    return unsubscribe;
  }, []);

  const updateSyncSettings = useCallback((updater: (prev: SyncSettings) => SyncSettings) => {
    setSyncSettings((prev) => {
      const next = updater(prev);
      saveSyncSettings(next);
      return next;
    });
  }, []);

  // Process pending Google signInWithRedirect result once upon page load
  const redirectHandledRef = useRef(false);
  useEffect(() => {
    if (redirectHandledRef.current) return;
    redirectHandledRef.current = true;

    const searchParams =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const isRelay = !isCapacitorNative() && searchParams?.get('mobile_auth') === '1';

    void (async () => {
      try {
        const outcome = await consumeGoogleRedirectResult();
        if (!outcome) return;

        if (isRelay) {
          if (outcome.idToken || outcome.accessToken) {
            const returnScheme = searchParams?.get('return_scheme') || 'alidrisiscan';
            const callbackUrl = buildMobileAuthCallbackUrl(
              returnScheme,
              outcome.idToken,
              outcome.accessToken
            );
            setRelayDeepLinkUrl(callbackUrl);
            window.location.href = callbackUrl;
          }
          return;
        }

        setAuthError(null);
        setGoogleUser((prev) => (prev?.isDemo ? prev : outcome.profile));

        if (outcome.accessToken) {
          const folderId = await ensureDriveAppFolder(DRIVE_FOLDER_NAME, false).catch(
            () => undefined
          );
          if (folderId && auth.currentUser && effectiveOnlineRef.current) {
            void upsertUserProfile(auth.currentUser, folderId).catch(() => {});
          }
          updateSyncSettings((prev) => ({
            ...prev,
            demoMode: false,
            ...(folderId ? { driveFolderId: folderId } : {}),
          }));
          showNotice(
            lang === 'ar'
              ? `مرحباً ${outcome.profile.name} — تم ربط حساب Google و Drive بنجاح`
              : `Welcome ${outcome.profile.name} — Google Account & Drive connected`
          );
        } else {
          updateSyncSettings((prev) => ({ ...prev, demoMode: false }));
          showNotice(
            lang === 'ar'
              ? `مرحباً ${outcome.profile.name} — تم تسجيل الدخول بحساب Google بنجاح`
              : `Welcome ${outcome.profile.name} — Google Account connected`
          );
        }
      } catch (err: unknown) {
        const formatted = formatGoogleAuthError(err, lang);
        if (isRelay) {
          setRelayError(formatted);
        } else {
          setAuthError(formatted);
          showNotice(formatted);
        }
      }
    })();
  }, [lang, showNotice, updateSyncSettings]);

  const effectiveOnline = isOnline && !syncSettings.simulatedOffline;
  const effectiveOnlineRef = useRef<boolean>(effectiveOnline);
  effectiveOnlineRef.current = effectiveOnline;

  useEffect(() => {
    if (!effectiveOnline) {
      void setFirestoreNetworkEnabled(false);
      return;
    }
    void testFirestoreConnection();
  }, [effectiveOnline]);

  const resolveDriveTargetFolderId = useCallback(
    async (user: GoogleUserProfile, settings: SyncSettings): Promise<string> => {
      const appendSync = settings.appendSyncSuffix !== false;
      const desiredFolderName = formatSyncedName(
        settings.driveFolderName || DRIVE_FOLDER_NAME,
        { isFile: false, appendSync }
      );
      let folderId = settings.driveFolderId;
      if (
        !folderId ||
        (user.isDemo && !folderId.startsWith('demo-')) ||
        (!user.isDemo && folderId.startsWith('demo-'))
      ) {
        folderId = await ensureDriveAppFolder(desiredFolderName, user.isDemo, undefined);
        updateSyncSettings((prev) => ({
          ...prev,
          driveFolderId: folderId,
          driveFolderName: desiredFolderName,
        }));
        if (!user.isDemo && auth.currentUser) {
          void upsertUserProfile(auth.currentUser, folderId).catch(() => {});
        }
      } else if (!user.isDemo && desiredFolderName && desiredFolderName !== settings.driveFolderName) {
        folderId = await ensureDriveAppFolder(desiredFolderName, false, folderId);
        updateSyncSettings((prev) => ({
          ...prev,
          driveFolderId: folderId,
          driveFolderName: desiredFolderName,
        }));
      }
      return folderId;
    },
    [updateSyncSettings]
  );

  const uploadSingleDoc = useCallback(
    async (docId: string) => {
      const user = googleUserRef.current;
      const settings = syncSettingsRef.current;
      const online =
        (typeof navigator === 'undefined' || navigator.onLine) && !settings.simulatedOffline;
      if (!user || !online) return;

      const target = savedDocsRef.current.find((d) => d.id === docId);
      if (!target) return;

      const appendSync = settings.appendSyncSuffix !== false;
      const syncedName = formatSyncedName(target.name, { isFile: true, appendSync });

      const markSyncing: SavedDocumentRecord = {
        ...target,
        name: syncedName,
        syncStatus: 'syncing',
        lastError: undefined,
      };
      await putSavedDocument(markSyncing);
      setSavedDocs((prev) => prev.map((d) => (d.id === docId ? markSyncing : d)));

      try {
        // Cloud-only placeholder already has a Drive file: only update name/metadata safely
        if ((!markSyncing.blob || markSyncing.blob.size === 0) && markSyncing.driveFileId) {
          if (!user.isDemo && getInMemoryToken() && syncedName !== target.name) {
            await renameDriveFile(markSyncing.driveFileId, syncedName);
          }
          const metaSynced: SavedDocumentRecord = {
            ...markSyncing,
            syncStatus: 'synced',
          };
          recentlyUploadedDocIdsRef.current[docId] = Date.now();
          await putSavedDocument(metaSynced);
          setSavedDocs((prev) => prev.map((d) => (d.id === docId ? metaSynced : d)));
          if (!user.isDemo && user.uid) {
            void saveSyncedDocMetadata(user.uid, metaSynced).catch(() => {});
          }
          return;
        }

        if (!user.isDemo && !getInMemoryToken() && !isCapacitorNative()) {
          const refreshed = await ensureDriveAccessToken(settings.googleClientId);
          if (refreshed) {
            setGoogleUser((prev) => (prev && !prev.isDemo ? { ...prev, driveAuthorized: true } : prev));
          }
        }
        const folderId = await resolveDriveTargetFolderId(user, settings);
        const result = await uploadDocumentToDrive(markSyncing, folderId, user.isDemo);
        const keepLocal = settings.keepLocalAfterSync !== false || user.isDemo;
        const syncedDoc: SavedDocumentRecord = {
          ...markSyncing,
          name: syncedName,
          syncStatus: 'synced',
          driveFileId: result.driveFileId,
          driveWebLink: result.driveWebLink,
          ...(keepLocal
            ? {}
            : {
                blob: new Blob([], {
                  type: markSyncing.mimeType || getMimeTypeFromFormat(markSyncing.format),
                }),
                pageDataUrls: undefined,
                thumbnailUrl: undefined,
              }),
        };
        recentlyUploadedDocIdsRef.current[docId] = Date.now();
        await putSavedDocument(syncedDoc);
        setSavedDocs((prev) => prev.map((d) => (d.id === docId ? syncedDoc : d)));
        if (!user.isDemo && user.uid) {
          void saveSyncedDocMetadata(user.uid, syncedDoc).catch(() => {});
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Upload failed';
        if (msg === 'DRIVE_CONSENT_REQUIRED' || msg === 'SESSION_EXPIRED') {
          setGoogleUser((prev) => (prev ? { ...prev, driveAuthorized: false } : prev));
        }
        const errDoc: SavedDocumentRecord = {
          ...markSyncing,
          syncStatus: 'error',
          lastError: msg,
        };
        await putSavedDocument(errDoc);
        setSavedDocs((prev) => prev.map((d) => (d.id === docId ? errDoc : d)));
      }
    },
    [resolveDriveTargetFolderId]
  );

  const syncSingleScanBatch = useCallback(
    async (batchId: string) => {
      const user = googleUserRef.current;
      const settings = syncSettingsRef.current;
      const online =
        (typeof navigator === 'undefined' || navigator.onLine) && !settings.simulatedOffline;
      if (!user || !online) return;

      const target = scanBatchesRef.current.find((b) => b.id === batchId);
      if (!target || target.pages.length === 0) return;

      const appendSync = settings.appendSyncSuffix !== false;
      const syncedBatchName = formatSyncedName(target.name, { isFile: false, appendSync });

      const marking: ScanBatchFolder = {
        ...target,
        name: syncedBatchName,
        syncStatus: 'syncing',
      };
      setScanBatches((prev) => prev.map((b) => (b.id === batchId ? marking : b)));
      await putScanBatch(marking);

      try {
        if (!user.isDemo && !getInMemoryToken() && !isCapacitorNative()) {
          const refreshed = await ensureDriveAccessToken(settings.googleClientId);
          if (refreshed) {
            setGoogleUser((prev) => (prev && !prev.isDemo ? { ...prev, driveAuthorized: true } : prev));
          }
        }
        const folderId = await resolveDriveTargetFolderId(user, settings);
        const packageFilename = `${syncedBatchName}.iscan.json`;
        const payload: ScanBatchFolder = {
          ...marking,
          name: syncedBatchName,
          syncStatus: 'synced',
        };
        const compactPayload = user.isDemo
          ? payload
          : await compactScanBatchForDrive(payload);
        const res = await uploadJsonPackageToDrive(
          packageFilename,
          compactPayload,
          folderId,
          target.driveFileId,
          user.isDemo
        );
        const completed: ScanBatchFolder = {
          ...payload,
          driveFileId: res.driveFileId,
          driveWebLink: res.driveWebLink,
          syncStatus: 'synced',
        };
        recentlyUploadedBatchIdsRef.current[batchId] = Date.now();
        await putScanBatch(completed);
        setScanBatches((prev) => prev.map((b) => (b.id === batchId ? completed : b)));
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Batch sync failed';
        if (msg === 'DRIVE_CONSENT_REQUIRED' || msg === 'SESSION_EXPIRED') {
          setGoogleUser((prev) => (prev ? { ...prev, driveAuthorized: false } : prev));
        }
        const errBatch: ScanBatchFolder = {
          ...marking,
          syncStatus: 'error',
        };
        await putScanBatch(errBatch);
        setScanBatches((prev) => prev.map((b) => (b.id === batchId ? errBatch : b)));
      }
    },
    [resolveDriveTargetFolderId]
  );

  const syncAllQueued = useCallback(async () => {
    const user = googleUserRef.current;
    const settings = syncSettingsRef.current;
    const online =
      (typeof navigator === 'undefined' || navigator.onLine) && !settings.simulatedOffline;
    if (!user || !online || isSyncingQueue) return;

    const pendingDocs = savedDocsRef.current.filter(
      (d) => d.syncStatus === 'queued' || d.syncStatus === 'error'
    );
    const pendingBatches =
      settings.syncScanFolders !== false && (user.isDemo || Boolean(getInMemoryToken()))
        ? scanBatchesRef.current.filter(
            (b) =>
              b.pages.length > 0 &&
              (!b.syncStatus ||
                b.syncStatus === 'queued' ||
                b.syncStatus === 'local' ||
                b.syncStatus === 'error')
          )
        : [];
    if (pendingDocs.length === 0 && pendingBatches.length === 0) return;

    setIsSyncingQueue(true);
    try {
      for (const item of pendingDocs) {
        await uploadSingleDoc(item.id);
      }
      for (const batch of pendingBatches) {
        await syncSingleScanBatch(batch.id);
      }
    } finally {
      setIsSyncingQueue(false);
    }
  }, [isSyncingQueue, syncSingleScanBatch, uploadSingleDoc]);

  useEffect(() => {
    if (effectiveOnline && googleUser && syncSettings.autoSync) {
      const hasPendingDocs = savedDocs.some(
        (d) =>
          d.syncStatus === 'queued' ||
          (Boolean(googleUser.driveAuthorized) &&
            d.syncStatus === 'error' &&
            (d.lastError === 'DRIVE_CONSENT_REQUIRED' || d.lastError === 'SESSION_EXPIRED'))
      );
      const hasPendingBatches =
        syncSettings.syncScanFolders !== false &&
        Boolean(googleUser.isDemo || googleUser.driveAuthorized) &&
        scanBatches.some(
          (b) =>
            b.pages.length > 0 &&
            (b.syncStatus === 'queued' || !b.syncStatus || b.syncStatus === 'local')
        );
      if ((hasPendingDocs || hasPendingBatches) && !isSyncingQueue) {
        syncAllQueued();
      }
    }
  }, [
    effectiveOnline,
    googleUser,
    syncSettings.autoSync,
    syncSettings.syncScanFolders,
    savedDocs,
    scanBatches,
    isSyncingQueue,
    syncAllQueued,
  ]);

  const hydrateCloudDocsInBackground = useCallback(async (candidates: SavedDocumentRecord[]) => {
    if (!getInMemoryToken() || syncSettingsRef.current.keepLocalAfterSync === false) return;
    const toHydrate = candidates
      .filter(
        (d) =>
          Boolean(d.driveFileId) &&
          (!d.blob || d.blob.size === 0) &&
          !hydratingDocIdsRef.current.has(d.id)
      )
      .slice(0, 6);

    for (const target of toHydrate) {
      hydratingDocIdsRef.current.add(target.id);
      try {
        const downloadedBlob = await downloadDriveFileBlob(target.driveFileId!);
        let thumbnailUrl = target.thumbnailUrl;
        let pageCount = target.pageCount;
        if (target.format === 'pdf' && downloadedBlob.size > 0 && !thumbnailUrl) {
          try {
            const thumbs = await renderPdfToImages(downloadedBlob, { scale: 0.65, maxPages: 1 });
            if (thumbs[0]) {
              thumbnailUrl = thumbs[0].dataUrl;
            }
          } catch {
            // ignore thumbnail errors
          }
        }
        const hydrated: SavedDocumentRecord = {
          ...target,
          mimeType: downloadedBlob.type || target.mimeType || getMimeTypeFromFormat(target.format),
          blob: downloadedBlob,
          sizeBytes: downloadedBlob.size || target.sizeBytes,
          thumbnailUrl,
          pageCount,
          syncStatus: 'synced',
        };
        await putSavedDocument(hydrated);
        setSavedDocs((prev) => prev.map((d) => (d.id === hydrated.id ? hydrated : d)));
      } catch {
        // user can still trigger download on demand
      } finally {
        hydratingDocIdsRef.current.delete(target.id);
      }
    }
  }, []);

  const reconcileRemoteSyncedDocs = useCallback(
    async (
      combinedRemote: RemoteSyncedDocMeta[],
      opts: { authoritativeDelete: boolean }
    ): Promise<number> => {
      const settings = syncSettingsRef.current;
      const defaultTargetFolder = settings.targetLocalFolderId ?? null;
      const prev = savedDocsRef.current;

      const updatedOrAdded: SavedDocumentRecord[] = [];
      const removedIds: string[] = [];
      let addedCount = 0;

      const nextList: SavedDocumentRecord[] = [];
      for (const localDoc of prev) {
        const match = combinedRemote.find(
          (r) =>
            r.id === localDoc.id ||
            (r.driveFileId && localDoc.driveFileId && r.driveFileId === localDoc.driveFileId)
        );
        if (!match) {
          const uploadedAt = recentlyUploadedDocIdsRef.current[localDoc.id] || 0;
          const isProtectedRecent = Date.now() - uploadedAt < 25000;
          if (opts.authoritativeDelete && localDoc.syncStatus === 'synced' && !isProtectedRecent) {
            removedIds.push(localDoc.id);
            continue;
          }
          nextList.push(localDoc);
          continue;
        }

        const allowRemoteRename =
          localDoc.syncStatus !== 'queued' && localDoc.syncStatus !== 'syncing';
        const resolvedName = allowRemoteRename && match.name ? match.name : localDoc.name;
        const resolvedDriveId = match.driveFileId ?? localDoc.driveFileId;
        const resolvedWebLink = match.driveWebLink ?? localDoc.driveWebLink;
        const resolvedSize = localDoc.sizeBytes || match.sizeBytes;

        const changed =
          resolvedName !== localDoc.name ||
          resolvedDriveId !== localDoc.driveFileId ||
          resolvedWebLink !== localDoc.driveWebLink ||
          localDoc.syncStatus !== 'synced';

        if (changed) {
          const updated: SavedDocumentRecord = {
            ...localDoc,
            name: resolvedName,
            syncStatus: 'synced',
            driveFileId: resolvedDriveId,
            driveWebLink: resolvedWebLink,
            sizeBytes: resolvedSize,
          };
          updatedOrAdded.push(updated);
          nextList.push(updated);
        } else {
          nextList.push(localDoc);
        }
      }

      for (const remote of combinedRemote) {
        const existsLocally = nextList.some(
          (d) =>
            d.id === remote.id ||
            (remote.driveFileId && d.driveFileId === remote.driveFileId)
        );
        if (!existsLocally) {
          addedCount += 1;
          const createdDoc: SavedDocumentRecord = {
            id: remote.id,
            name: remote.name,
            format: remote.format,
            category:
              remote.category ??
              (remote.format === 'csv' || remote.format === 'xlsx'
                ? 'spreadsheet'
                : 'document'),
            folderId: defaultTargetFolder,
            mimeType: getMimeTypeFromFormat(remote.format),
            blob: new Blob([], { type: getMimeTypeFromFormat(remote.format) }),
            sizeBytes: remote.sizeBytes,
            syncStatus: 'synced',
            driveFileId: remote.driveFileId,
            driveWebLink: remote.driveWebLink,
            createdAt: remote.createdAtMs,
          };
          updatedOrAdded.push(createdDoc);
          nextList.push(createdDoc);
        }
      }

      if (updatedOrAdded.length > 0 || removedIds.length > 0) {
        nextList.sort((a, b) => b.createdAt - a.createdAt);
        setSavedDocs(nextList);
        for (const id of removedIds) {
          void removeSavedDocument(id);
        }
        for (const item of updatedOrAdded) {
          void putSavedDocument(item);
        }
      }

      void hydrateCloudDocsInBackground(nextList);
      return addedCount;
    },
    [hydrateCloudDocsInBackground]
  );

  const pullCloudSyncedDocs = useCallback(
    async (manual = false) => {
      const user = googleUserRef.current;
      const settings = syncSettingsRef.current;
      const online =
        (typeof navigator === 'undefined' || navigator.onLine) && !settings.simulatedOffline;
      if (!user || user.isDemo || !user.uid || !online) return;
      if (cloudPullInFlightRef.current) return;

      cloudPullInFlightRef.current = true;
      lastCloudPullAtRef.current = Date.now();
      setIsRefreshingCloud(true);
      try {
        let firestoreOk = false;
        let firestoreDocs: RemoteSyncedDocMeta[] = [];
        try {
          firestoreDocs = await fetchUserSyncedDocs(user.uid);
          firestoreOk = true;
        } catch {
          firestoreOk = false;
        }

        let driveOk = false;
        let driveDocs: RemoteSyncedDocMeta[] = [];
        const remoteBatchItems: Array<{
          id: string;
          name: string;
          webViewLink?: string;
          createdTimeMs: number;
        }> = [];

        if (!getInMemoryToken() && !isCapacitorNative()) {
          const refreshed = await ensureDriveAccessToken(settings.googleClientId);
          if (refreshed) {
            setGoogleUser((prev) => (prev && !prev.isDemo ? { ...prev, driveAuthorized: true } : prev));
          }
        }

        if (getInMemoryToken()) {
          try {
            const folderId = await resolveDriveTargetFolderId(user, settings);
            const files = await listDriveAppFolderFiles(folderId);
            driveOk = true;
            for (const f of files) {
              if (f.name.toLowerCase().endsWith('.iscan.json')) {
                remoteBatchItems.push({
                  id: f.id,
                  name: f.name,
                  webViewLink: f.webViewLink,
                  createdTimeMs: f.createdTimeMs,
                });
                continue;
              }
              const fmt = inferFormatFromDriveItem(f.name, f.mimeType);
              driveDocs.push({
                id: `drive-${f.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 110)}`,
                name: f.name,
                format: fmt,
                category: fmt === 'csv' || fmt === 'xlsx' ? 'spreadsheet' : 'document',
                sizeBytes: f.sizeBytes,
                syncStatus: 'synced',
                driveFileId: f.id,
                driveWebLink: f.webViewLink,
                createdAtMs: f.createdTimeMs,
              });
            }
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : '';
            if (msg === 'SESSION_EXPIRED' || msg === 'DRIVE_CONSENT_REQUIRED') {
              setGoogleUser((prev) => (prev ? { ...prev, driveAuthorized: false } : prev));
            }
          }
        }

        // Deduplicate Firestore + Drive items by ID or driveFileId
        const combinedRemote: RemoteSyncedDocMeta[] = [];
        const seenIds = new Set<string>();
        const seenDriveIds = new Set<string>();

        for (const item of [...firestoreDocs, ...driveDocs]) {
          if (seenIds.has(item.id)) continue;
          if (item.driveFileId && seenDriveIds.has(item.driveFileId)) continue;
          seenIds.add(item.id);
          if (item.driveFileId) seenDriveIds.add(item.driveFileId);
          combinedRemote.push(item);
        }

        let addedBatches = 0;
        if (driveOk && settings.syncScanFolders !== false) {
          for (const remoteBatch of remoteBatchItems) {
            const existingBatch = scanBatchesRef.current.find(
              (b) => b.driveFileId === remoteBatch.id
            );
            const uploadedAt = existingBatch
              ? recentlyUploadedBatchIdsRef.current[existingBatch.id] || 0
              : 0;
            if (Date.now() - uploadedAt < 25000) continue;
            if (existingBatch && existingBatch.updatedAt >= remoteBatch.createdTimeMs - 1500) {
              const displayName = remoteBatch.name.replace(/\.iscan\.json$/i, '');
              if (existingBatch.name !== displayName) {
                const renamed = { ...existingBatch, name: displayName, syncStatus: 'synced' as const };
                await putScanBatch(renamed);
                setScanBatches((prev) => prev.map((b) => (b.id === renamed.id ? renamed : b)));
              }
              continue;
            }
            try {
              const parsed = await downloadDriveJson<Partial<ScanBatchFolder>>(remoteBatch.id);
              if (parsed && Array.isArray(parsed.pages) && parsed.pages.length > 0) {
                const batchId =
                  parsed.id ||
                  `batch-drive-${remoteBatch.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60)}`;
                const normalizedName =
                  parsed.name || remoteBatch.name.replace(/\.iscan\.json$/i, '');
                const syncedBatch: ScanBatchFolder = {
                  id: batchId,
                  name: normalizedName,
                  pages: parsed.pages,
                  activePageId: parsed.activePageId ?? parsed.pages[0]?.id ?? null,
                  cardConfig: parsed.cardConfig ?? cardConfigRef.current,
                  folderId: parsed.folderId ?? settings.targetLocalFolderId ?? null,
                  syncStatus: 'synced',
                  driveFileId: remoteBatch.id,
                  driveWebLink: remoteBatch.webViewLink,
                  createdAt: parsed.createdAt || remoteBatch.createdTimeMs,
                  updatedAt: parsed.updatedAt || remoteBatch.createdTimeMs,
                };
                await putScanBatch(syncedBatch);
                setScanBatches((prev) => {
                  const existed = prev.some((b) => b.id === syncedBatch.id);
                  if (!existed) addedBatches += 1;
                  const next = [syncedBatch, ...prev.filter((b) => b.id !== syncedBatch.id)];
                  next.sort((a, b) => b.updatedAt - a.updatedAt);
                  return next;
                });
              }
            } catch {
              // skip unreadable package
            }
          }
        }

        const addedDocs =
          firestoreOk || driveOk
            ? await reconcileRemoteSyncedDocs(combinedRemote, {
                authoritativeDelete: firestoreOk && (!getInMemoryToken() || driveOk),
              })
            : 0;

        const totalAdded = addedDocs + addedBatches;
        if (manual || totalAdded > 0) {
          showNotice(
            totalAdded > 0
              ? lang === 'ar'
                ? `تمت مزامنة ${totalAdded} عنصر من السحابة بنجاح`
                : `Synced ${totalAdded} item(s) from cloud`
              : combinedRemote.length === 0 && remoteBatchItems.length === 0
                ? lang === 'ar'
                  ? 'لا توجد ملفات متزامنة في السحابة حالياً'
                  : 'No synced cloud files found'
                : lang === 'ar'
                  ? 'جميع الملفات والمجلدات محدّثة بالكامل'
                  : 'All cloud files & folders are up to date'
          );
        }
      } finally {
        cloudPullInFlightRef.current = false;
        setIsRefreshingCloud(false);
      }
    },
    [lang, reconcileRemoteSyncedDocs, resolveDriveTargetFolderId, showNotice]
  );

  // Initial pull when user signs in / authorizes Drive
  useEffect(() => {
    if (!effectiveOnline || !googleUser || googleUser.isDemo || !googleUser.uid) return;
    const pullKey = `${googleUser.uid}:${googleUser.driveAuthorized ? 'drive' : 'meta'}`;
    if (lastCloudPullKeyRef.current === pullKey) return;
    lastCloudPullKeyRef.current = pullKey;
    void pullCloudSyncedDocs(false);
  }, [effectiveOnline, googleUser, pullCloudSyncedDocs]);

  // Real-time two-way Firestore listener + visibility/focus refresh
  useEffect(() => {
    if (!effectiveOnline || !googleUser || googleUser.isDemo || !googleUser.uid) return;

    const unsubscribe = subscribeUserSyncedDocs(
      googleUser.uid,
      (remoteDocs) => {
        void reconcileRemoteSyncedDocs(remoteDocs, {
          authoritativeDelete: !getInMemoryToken(),
        });
      },
      () => {
        // Errors logged cleanly via handleFirestoreError
      }
    );

    const onForeground = () => {
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      if (Date.now() - lastCloudPullAtRef.current < 20000) return;
      void pullCloudSyncedDocs(false);
    };

    document.addEventListener('visibilitychange', onForeground);
    window.addEventListener('focus', onForeground);

    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', onForeground);
      window.removeEventListener('focus', onForeground);
    };
  }, [effectiveOnline, googleUser, pullCloudSyncedDocs, reconcileRemoteSyncedDocs]);

  const ensureDocBlobReady = useCallback(
    async (doc: SavedDocumentRecord): Promise<SavedDocumentRecord | null> => {
      if (doc.blob && doc.blob.size > 0) {
        return doc;
      }
      if (!doc.driveFileId) {
        showNotice(
          lang === 'ar'
            ? 'تعذّر العثور على محتوى هذا الملف محلياً أو على Drive'
            : 'File content is unavailable locally and has no Drive link'
        );
        return null;
      }

      if (!getInMemoryToken() && !googleUserRef.current?.isDemo) {
        if (!isCapacitorNative()) {
          showNotice(
            lang === 'ar'
              ? 'جاري تأكيد تصريح Google Drive لتحميل الملف وتشغيله...'
              : 'Authorizing Google Drive to download file...'
          );
          const token = await requestInteractiveDriveToken(syncSettingsRef.current.googleClientId);
          if (token) {
            setGoogleUser((prev) => (prev ? { ...prev, driveAuthorized: true } : prev));
          }
        }
      }

      if (!getInMemoryToken()) {
        if (doc.driveWebLink) {
          showNotice(
            lang === 'ar'
              ? 'يرجى تأكيد تصريح Google Drive من شاشة المزامنة — تم فتح رابط Drive في المتصفح مؤقتاً'
              : 'Authorize Google Drive in Sync Settings — opening Drive link as fallback'
          );
          void openExternalUrl(doc.driveWebLink);
        } else {
          showNotice(
            lang === 'ar'
              ? 'يرجى تفعيل تصريح Google Drive من شاشة المزامنة لتحميل وطباعة وتعديل هذا الملف'
              : 'Please authorize Google Drive in Sync Settings to download, print & edit this file'
          );
        }
        return null;
      }

      showNotice(
        lang === 'ar'
          ? 'جاري تحميل الملف المتزامن من Google Drive...'
          : 'Downloading synced file from Google Drive...'
      );
      try {
        const downloadedBlob = await downloadDriveFileBlob(doc.driveFileId);
        let thumbnailUrl = doc.thumbnailUrl;
        if (doc.format === 'pdf' && !thumbnailUrl && downloadedBlob.size > 0) {
          try {
            const thumbs = await renderPdfToImages(downloadedBlob, { scale: 0.65, maxPages: 1 });
            if (thumbs[0]) thumbnailUrl = thumbs[0].dataUrl;
          } catch {
            // ignore thumbnail errors
          }
        }
        const hydrated: SavedDocumentRecord = {
          ...doc,
          mimeType: downloadedBlob.type || doc.mimeType || getMimeTypeFromFormat(doc.format),
          blob: downloadedBlob,
          sizeBytes: downloadedBlob.size || doc.sizeBytes,
          thumbnailUrl,
          syncStatus: 'synced',
        };
        await putSavedDocument(hydrated);
        setSavedDocs((prev) => prev.map((d) => (d.id === hydrated.id ? hydrated : d)));
        return hydrated;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '';
        if (msg === 'SESSION_EXPIRED' || msg === 'DRIVE_CONSENT_REQUIRED') {
          setGoogleUser((prev) => (prev ? { ...prev, driveAuthorized: false } : prev));
        }
        showNotice(formatGoogleAuthError(err, lang));
        return null;
      }
    },
    [lang, showNotice]
  );

  const lastNativeAuthUrlRef = useRef<string | null>(null);
  const completeNativeAuthCallback = useCallback(
    async (rawUrl: string) => {
      if (!rawUrl || !rawUrl.startsWith('alidrisiscan://')) return;
      if (lastNativeAuthUrlRef.current === rawUrl) return;
      lastNativeAuthUrlRef.current = rawUrl;
      window.setTimeout(() => {
        if (lastNativeAuthUrlRef.current === rawUrl) {
          lastNativeAuthUrlRef.current = null;
        }
      }, 2000);

      const { idToken, accessToken, expiresInSec, error } = extractTokensFromAuthCallbackUrl(rawUrl);
      if (error) {
        const msg = formatGoogleAuthError(error, lang);
        setAuthError(msg);
        showNotice(msg);
        setIsSigningInGoogle(false);
        return;
      }
      if (!idToken && !accessToken) {
        setIsSigningInGoogle(false);
        return;
      }
      setAuthError(null);
      setIsSigningInGoogle(true);
      try {
        const profile = await signInWithGoogleCredentialTokens(idToken, accessToken, expiresInSec);
        let folderId: string | undefined;
        if (getInMemoryToken()) {
          folderId = await ensureDriveAppFolder(DRIVE_FOLDER_NAME, false).catch(() => undefined);
          if (auth.currentUser && folderId && effectiveOnlineRef.current) {
            void upsertUserProfile(auth.currentUser, folderId).catch(() => {});
          }
        }
        setGoogleUser(profile);
        updateSyncSettings((prev) => ({
          ...prev,
          demoMode: false,
          ...(folderId ? { driveFolderId: folderId } : {}),
        }));
        showNotice(
          lang === 'ar'
            ? `مرحباً ${profile.name} — تم تسجيل الدخول بحساب Google بنجاح`
            : `Welcome ${profile.name} — Google Account connected`
        );
      } catch (err: unknown) {
        const formatted = formatGoogleAuthError(err, lang);
        setAuthError(formatted);
        showNotice(formatted);
      } finally {
        setIsSigningInGoogle(false);
      }
    },
    [lang, showNotice, updateSyncSettings]
  );

  useEffect(() => {
    const pending = consumePendingAndroidAuthUrl();
    if (pending) {
      void completeNativeAuthCallback(pending);
    }
    const onNativeAuth = (e: Event) => {
      const url = (e as CustomEvent<{ url?: string }>).detail?.url;
      if (url) {
        void completeNativeAuthCallback(url);
      }
    };
    window.addEventListener('idrisi-native-auth', onNativeAuth);
    return () => window.removeEventListener('idrisi-native-auth', onNativeAuth);
  }, [completeNativeAuthCallback]);

  const handleSignInGoogle = useCallback(
    async (includeDriveScope = true) => {
      setAuthError(null);
      setIsSigningInGoogle(true);
      let waitingForExternalRelay = false;
      try {
        if (isCapacitorNative()) {
          const relayLaunched = await launchHostedMobileAuthIfAvailable(includeDriveScope);
          if (relayLaunched) {
            waitingForExternalRelay = true;
            let settled = false;
            let safetyTimer = 0;
            const cleanup = () => {
              document.removeEventListener('visibilitychange', onResume);
              window.removeEventListener('focus', onFocus);
              window.clearTimeout(safetyTimer);
            };
            const finishRelayWait = () => {
              if (settled) return;
              settled = true;
              cleanup();
              const pending = consumePendingAndroidAuthUrl();
              if (pending) {
                void completeNativeAuthCallback(pending);
              } else {
                setIsSigningInGoogle(false);
              }
            };
            const onResume = () => {
              if (document.visibilityState === 'visible') {
                window.setTimeout(finishRelayWait, 1200);
              }
            };
            const onFocus = () => {
              window.setTimeout(finishRelayWait, 1200);
            };
            document.addEventListener('visibilitychange', onResume);
            window.addEventListener('focus', onFocus);
            safetyTimer = window.setTimeout(finishRelayWait, 20000);
            return;
          }

          const nativeDialogOpened = launchNativeGoogleAuthDialog(includeDriveScope);
          if (nativeDialogOpened) {
            waitingForExternalRelay = true;
            window.setTimeout(() => setIsSigningInGoogle(false), 120000);
            return;
          }

          throw new Error('NATIVE_AUTH_BRIDGE_MISSING');
        }

        await signInWithGoogleFirebase(includeDriveScope);
        waitingForExternalRelay = true;
        window.setTimeout(() => setIsSigningInGoogle(false), 4500);
      } catch (err: unknown) {
        const formatted = formatGoogleAuthError(err, lang);
        setAuthError(formatted);
        showNotice(formatted);
      } finally {
        if (!waitingForExternalRelay) {
          setIsSigningInGoogle(false);
        }
      }
    },
    [completeNativeAuthCallback, lang, showNotice]
  );

  const handleStartDemoSync = useCallback(async () => {
    setAuthError(null);
    const demoProfile = createDemoGoogleProfile();
    setGoogleUser(demoProfile);
    const folderId = await ensureDriveAppFolder(DRIVE_FOLDER_NAME, true);
    updateSyncSettings((prev) => ({ ...prev, demoMode: true, driveFolderId: folderId }));
  }, [updateSyncSettings]);

  const handleSignOut = useCallback(() => {
    clearGoogleSession();
    void signOutGoogleSession();
    lastCloudPullKeyRef.current = null;
    setGoogleUser(null);
    const cloudOnlyIds = savedDocsRef.current
      .filter((d) => d.blob.size === 0 && Boolean(d.driveFileId))
      .map((d) => d.id);
    for (const id of cloudOnlyIds) {
      void removeSavedDocument(id);
    }
    setSavedDocs((prev) => prev.filter((d) => d.blob.size > 0 || !d.driveFileId));
    showNotice(lang === 'ar' ? 'تم تسجيل الخروج من حساب Google' : 'Signed out of Google Account');
  }, [lang, showNotice]);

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
      const isXlsx = filename.toLowerCase().endsWith('.xlsx');
      const record: SavedDocumentRecord = {
        id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: filename,
        format: isXlsx ? 'xlsx' : 'csv',
        category: 'spreadsheet',
        mimeType: isXlsx
          ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          : 'text/csv;charset=utf-8;',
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

  const handleMakeDocCloudOnly = useCallback(
    async (docId: string) => {
      const existing = savedDocsRef.current.find((d) => d.id === docId);
      if (!existing) return;
      if (existing.syncStatus !== 'synced' || !existing.driveFileId) {
        showNotice(
          isRtl
            ? 'قم بمزامنة الملف مع السحابة أولاً حتى لا تفقد بياناته قبل حذفه من الجهاز'
            : 'Sync this file to the cloud first before removing the local copy'
        );
        return;
      }
      const cloudOnlyDoc: SavedDocumentRecord = {
        ...existing,
        blob: new Blob([], {
          type: existing.mimeType || getMimeTypeFromFormat(existing.format),
        }),
        pageDataUrls: undefined,
        thumbnailUrl: undefined,
        syncStatus: 'synced',
      };
      await putSavedDocument(cloudOnlyDoc);
      setSavedDocs((prev) => prev.map((d) => (d.id === docId ? cloudOnlyDoc : d)));
      showNotice(
        isRtl
          ? 'تمت إزالة النسخة من الجهاز وإبقاؤها في السحابة فقط لتوفير المساحة'
          : 'Removed local copy — file kept safely in cloud'
      );
    },
    [isRtl, showNotice]
  );

  const handleKeepDocLocally = useCallback(
    async (doc: SavedDocumentRecord) => {
      const ready = await ensureDocBlobReady(doc);
      if (ready) {
        showNotice(
          isRtl
            ? 'تم حفظ نسخة من الملف على الجهاز للفتح بدون إنترنت'
            : 'Saved a local copy on this device for offline access'
        );
      }
    },
    [ensureDocBlobReady, isRtl, showNotice]
  );

  const handleDeleteDoc = useCallback(
    async (docId: string, scope: 'everywhere' | 'local-only' = 'everywhere') => {
      if (scope === 'local-only') {
        await handleMakeDocCloudOnly(docId);
        return;
      }
      const existing = savedDocsRef.current.find((d) => d.id === docId);
      await removeSavedDocument(docId);
      setSavedDocs((prev) => prev.filter((d) => d.id !== docId));
      const user = googleUserRef.current;
      if (user && !user.isDemo && effectiveOnlineRef.current) {
        if (user.uid) {
          void deleteSyncedDocMetadata(user.uid, docId).catch(() => {});
        }
        if (existing?.driveFileId && getInMemoryToken()) {
          void trashDriveFile(existing.driveFileId).catch(() => {});
        }
      }
    },
    [handleMakeDocCloudOnly]
  );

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

  const handleRenameDoc = useCallback(
    async (docId: string, newName: string) => {
      const existing = savedDocsRef.current.find((d) => d.id === docId);
      if (!existing) return;
      const updated: SavedDocumentRecord = { ...existing, name: newName };
      await putSavedDocument(updated);
      setSavedDocs((prev) => prev.map((d) => (d.id === docId ? updated : d)));
      const user = googleUserRef.current;
      if (
        user &&
        !user.isDemo &&
        effectiveOnlineRef.current &&
        updated.syncStatus === 'synced'
      ) {
        if (updated.driveFileId && getInMemoryToken()) {
          void renameDriveFile(updated.driveFileId, newName).catch(() => {});
        }
        if (user.uid) {
          void saveSyncedDocMetadata(user.uid, updated).catch(() => {});
        }
      }
      showNotice(isRtl ? 'تم تغيير اسم الملف ومزامنته بنجاح' : 'File renamed & synced');
    },
    [isRtl, showNotice]
  );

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
        replacePageId?: string;
        batchName?: string;
        preferFastLocal?: boolean;
        deferBatchSave?: boolean;
      }
    ) => {
      const img = await loadImage(dataUrl);
      let corners = opts?.suggestedCorners ?? DEFAULT_CORNERS;
      let edgeSource: 'ai' | 'local' | 'manual' = opts?.suggestedCorners ? 'manual' : 'local';
      if (!opts?.suggestedCorners && opts?.autoCorners) {
        const detected = await detectDocumentCornersWithAI(img, dataUrl, {
          preferFastLocal: opts?.preferFastLocal,
        });
        corners = detected.corners;
        edgeSource = detected.source;
      }

      const cardRole = opts?.cardRole ?? 'none';
      const detectedProfile = detectDocumentProfile(img, corners, cardRole);
      const analyzed = analyzeSmartDocumentEnhancements(img, corners, detectedProfile, {
        mode: 'auto',
      });
      const smartEnhancements: EnhancementSettings = {
        ...analyzed.enhancements,
        ...opts?.defaultEnhancements,
      };
      const snapshotCorners: QuadCorners = [
        { ...corners[0] },
        { ...corners[1] },
        { ...corners[2] },
        { ...corners[3] },
      ];
      const pageAutoDefaults = {
        corners: snapshotCorners,
        enhancements: { ...smartEnhancements },
        edgeSource,
        detectedProfile,
      };

      const replaceId = opts?.replacePageId ?? retakeTargetPageIdRef.current;
      const existingToReplace = replaceId
        ? pagesRef.current.find((p) => p.id === replaceId)
        : undefined;

      if (existingToReplace) {
        delete pageHistoryRef.current[existingToReplace.id];
        setUndoCounts((prev) => {
          if (!prev[existingToReplace.id]) return prev;
          const copy = { ...prev };
          delete copy[existingToReplace.id];
          return copy;
        });

        const replacedPage: ScannedPage = {
          ...existingToReplace,
          originalDataUrl: dataUrl,
          originalWidth: img.naturalWidth,
          originalHeight: img.naturalHeight,
          corners,
          edgeSource,
          cropApproved: Boolean(opts?.suggestedCorners),
          rotation: 0,
          strokes: [],
          enhancements: smartEnhancements,
          autoDefaults: pageAutoDefaults,
          processedDataUrl: dataUrl,
          processedWidth: img.naturalWidth,
          processedHeight: img.naturalHeight,
          createdAt: Date.now(),
        };

        const processed = await processPagePipeline(replacedPage);
        replacedPage.processedDataUrl = processed.dataUrl;
        replacedPage.processedWidth = processed.width;
        replacedPage.processedHeight = processed.height;

        const nextPages = pagesRef.current.map((p) =>
          p.id === existingToReplace.id ? replacedPage : p
        );
        pagesRef.current = nextPages;
        setPages(nextPages);
        setActivePageId(replacedPage.id);
        setRetakeTargetPageId(null);
        retakeTargetPageIdRef.current = null;

        if (activeBatchIdRef.current) {
          const batch = scanBatchesRef.current.find((b) => b.id === activeBatchIdRef.current);
          if (batch) {
            const updatedBatch: ScanBatchFolder = {
              ...batch,
              pages: nextPages,
              activePageId: replacedPage.id,
              updatedAt: Date.now(),
            };
            setScanBatches((prev) =>
              prev.map((b) => (b.id === updatedBatch.id ? updatedBatch : b))
            );
            void putScanBatch(updatedBatch);
          }
        }
        return replacedPage;
      }

      const id = `page-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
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
              : `iscan - ${pagesRef.current.length + 1}`),
        originalDataUrl: dataUrl,
        originalWidth: img.naturalWidth,
        originalHeight: img.naturalHeight,
        corners,
        edgeSource,
        cropApproved: Boolean(opts?.suggestedCorners),
        rotation: 0,
        enhancements: smartEnhancements,
        autoDefaults: pageAutoDefaults,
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

      const nextPages = [...pagesRef.current, newPage];
      pagesRef.current = nextPages;
      setPages(nextPages);
      setActivePageId(id);

      let nextCardCfg = cardConfigRef.current;
      if (cardRole === 'front') {
        nextCardCfg = { ...nextCardCfg, frontPageId: id };
        cardConfigRef.current = nextCardCfg;
        setCardConfig(nextCardCfg);
      } else if (cardRole === 'back') {
        nextCardCfg = { ...nextCardCfg, backPageId: id };
        cardConfigRef.current = nextCardCfg;
        setCardConfig(nextCardCfg);
      }

      // Auto-create or update dedicated ScanBatchFolder immediately
      const currBatchId = activeBatchIdRef.current;
      const now = Date.now();
      if (!currBatchId) {
        const newBatchId = `batch-${now}-${Math.random().toString(36).slice(2, 6)}`;
        const folder: ScanBatchFolder = {
          id: newBatchId,
          name: buildDefaultBatchName(opts?.batchName),
          pages: nextPages,
          activePageId: id,
          cardConfig: nextCardCfg,
          createdAt: now,
          updatedAt: now,
        };
        activeBatchIdRef.current = newBatchId;
        setActiveBatchId(newBatchId);
        setScanBatches((prev) => {
          const next = [folder, ...prev];
          scanBatchesRef.current = next;
          return next;
        });
        if (!opts?.deferBatchSave) {
          void putScanBatch(folder);
        }
      } else {
        const existingBatch = scanBatchesRef.current.find((b) => b.id === currBatchId);
        const updatedFolder: ScanBatchFolder = existingBatch
          ? {
              ...existingBatch,
              pages: nextPages,
              activePageId: id,
              cardConfig: nextCardCfg,
              updatedAt: now,
            }
          : {
              id: currBatchId,
              name: buildDefaultBatchName(opts?.batchName),
              pages: nextPages,
              activePageId: id,
              cardConfig: nextCardCfg,
              createdAt: now,
              updatedAt: now,
            };
        setScanBatches((prev) => {
          const next = [updatedFolder, ...prev.filter((b) => b.id !== currBatchId)];
          scanBatchesRef.current = next;
          return next;
        });
        if (!opts?.deferBatchSave) {
          void putScanBatch(updatedFolder);
        }
      }

      return newPage;
    },
    [buildDefaultBatchName, lang]
  );

  const handleImportPhotosFromHomeOrTools = useCallback(
    async (files: FileList | File[], opts?: { targetBatchId?: string }) => {
      const fileList = Array.from(files || []);
      if (fileList.length === 0) return;

      let suggestedBatchName: string | undefined;
      if (opts?.targetBatchId) {
        if (opts.targetBatchId !== activeBatchIdRef.current) {
          flushCurrentBatchToStorage();
          const targetBatch = scanBatchesRef.current.find((b) => b.id === opts.targetBatchId);
          if (targetBatch) {
            activeBatchIdRef.current = targetBatch.id;
            setActiveBatchId(targetBatch.id);
            pagesRef.current = targetBatch.pages;
            setPages(targetBatch.pages);
            setActivePageId(targetBatch.activePageId ?? targetBatch.pages[0]?.id ?? null);
            cardConfigRef.current = targetBatch.cardConfig;
            setCardConfig(targetBatch.cardConfig);
          }
        }
      } else {
        // Every newly imported/dropped batch auto-creates a timestamped folder named after the app
        flushCurrentBatchToStorage();
        setRetakeTargetPageId(null);
        retakeTargetPageIdRef.current = null;
        activeBatchIdRef.current = null;
        setActiveBatchId(null);
        pagesRef.current = [];
        setPages([]);
        setActivePageId(null);
        const resetPos = getPresetPositions('vertical', 85.6, 54.0, 100);
        const resetCfg: CardA4Config = {
          frontPageId: null,
          backPageId: null,
          layout: 'vertical',
          cardWidthMm: 85.6,
          cardHeightMm: 54.0,
          scalePercent: 100,
          showCutGuides: true,
          frontPos: resetPos.frontPos,
          backPos: resetPos.backPos,
        };
        cardConfigRef.current = resetCfg;
        setCardConfig(resetCfg);
        suggestedBatchName = buildDefaultBatchName();
      }

      const isMultiBatch = fileList.length > 1;
      const preferFastLocal = fileList.length > 2;
      setImportProgress({ done: 0, total: fileList.length });
      let firstAddedId: string | null = null;
      let importedCount = 0;
      let failedCount = 0;
      try {
        for (let i = 0; i < fileList.length; i++) {
          const file = fileList[i];
          try {
            if (isPdfFile(file)) {
              const rendered = await renderPdfToImages(file, { scale: 1.65, maxPages: 30 });
              for (let pIdx = 0; pIdx < rendered.length; pIdx++) {
                const added = await handleAddImage(rendered[pIdx].dataUrl, {
                  autoCorners: true,
                  title: `${file.name.replace(/\.pdf$/i, '')} - ${pIdx + 1}`,
                  batchName: suggestedBatchName,
                  preferFastLocal: preferFastLocal || rendered.length > 2,
                  deferBatchSave: true,
                });
                if (!firstAddedId) firstAddedId = added.id;
                importedCount += 1;
              }
            } else {
              const dataUrl = await readAndNormalizeImageFile(file);
              const cleanBase = file.name.replace(/\.[^/.]+$/, '').trim();
              const added = await handleAddImage(dataUrl, {
                autoCorners: true,
                title: cleanBase || undefined,
                batchName: suggestedBatchName,
                preferFastLocal,
                deferBatchSave: isMultiBatch,
              });
              if (!firstAddedId) firstAddedId = added.id;
              importedCount += 1;
            }
          } catch (err) {
            failedCount += 1;
            console.warn('Skipped unreadable file during import:', file?.name, err);
          }
          setImportProgress({ done: i + 1, total: fileList.length });
          if (isMultiBatch) {
            // Yield to keep progress overlay smooth and let WebView GC freed buffers
            await new Promise((r) => setTimeout(r, 0));
          }
        }

        if (activeBatchIdRef.current && importedCount > 0) {
          const existing = scanBatchesRef.current.find((b) => b.id === activeBatchIdRef.current);
          if (existing) {
            const finalFolder: ScanBatchFolder = {
              ...existing,
              pages: pagesRef.current,
              activePageId: firstAddedId ?? pagesRef.current[0]?.id ?? null,
              cardConfig: cardConfigRef.current,
              updatedAt: Date.now(),
            };
            await putScanBatch(finalFolder);
          }
        }

        if (firstAddedId) {
          setActivePageId(firstAddedId);
          setBatchPreferCardNext(false);
          if (failedCount > 0) {
            showNotice(
              isRtl
                ? `تم استيراد ${importedCount} صفحة بنجاح (تعذّرت قراءة ${failedCount} ملف)`
                : `Imported ${importedCount} page(s) (${failedCount} unreadable file(s) skipped)`
            );
          } else if (fileList.length === 5 && !opts?.targetBatchId) {
            showNotice(
              isRtl
                ? `تم استيراد ${importedCount} صفحات — إن حدّ معرض هاتفك الاختيار، اضغط (+) داخل المجلد لإضافة المزيد.`
                : `Imported ${importedCount} pages — if your gallery limits selection, tap (+) inside the folder to add more.`
            );
          } else {
            showNotice(
              opts?.targetBatchId
                ? isRtl
                  ? `تمت إضافة ${importedCount} صفحة إلى المجلد بنجاح`
                  : `Added ${importedCount} page(s) to folder`
                : isRtl
                  ? `تم استيراد ${importedCount} صفحة وحفظها في مجلد خاص بها`
                  : `Imported ${importedCount} page(s) and saved to folder`
            );
          }
          openWorkspace('batch-review');
        } else if (failedCount > 0) {
          showNotice(
            isRtl
              ? 'تعذّرت قراءة الصور المختارة. جرّب صوراً بصيغة JPG أو PNG.'
              : 'Could not read the selected image(s). Try JPG or PNG files.'
          );
        }
      } finally {
        setImportProgress(null);
      }
    },
    [buildDefaultBatchName, flushCurrentBatchToStorage, handleAddImage, isRtl, openWorkspace, showNotice]
  );

  const handleScanHardwareFromDesktop = useCallback(async () => {
    const openScannerFileFallback = () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*,application/pdf,.pdf';
      input.multiple = true;
      input.onchange = async (e) => {
        const files = (e.target as HTMLInputElement).files;
        if (files && files.length > 0) {
          await handleImportPhotosFromHomeOrTools(files);
          showNotice(
            isRtl
              ? `تم استيراد ${files.length} صفحة من الماسح الضوئي بنجاح`
              : `Successfully imported ${files.length} scanned page(s)`
          );
        }
      };
      input.click();
    };

    try {
      showNotice(
        isRtl
          ? 'جاري فتح نافذة الماسح الضوئي (WIA)...'
          : 'Opening Windows Scanner dialog (WIA)...'
      );
      const res = await fetch(buildApiUrl('/api/desktop/scan-hardware'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const contentType = res.headers.get('content-type') || '';
      if (res.status === 404 && !contentType.includes('application/json')) {
        showNotice(
          isRtl
            ? 'السحب المباشر من USB يعمل في نسخة الكمبيوتر (iSCAN.exe) — يمكنك اختيار الصورة المسحوبة الآن'
            : 'Direct USB scanner capture works in the Windows Desktop app (iSCAN.exe) — pick your scanned file instead'
        );
        openScannerFileFallback();
        return;
      }

      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        cancelled?: boolean;
        error?: string;
        message?: string;
        dataUrl?: string;
        mimeType?: string;
        fileName?: string;
      };

      if (json.cancelled) {
        showNotice(isRtl ? 'تم إلغاء المسح الضوئي' : 'Scanner capture cancelled');
        return;
      }

      if (!res.ok) {
        if (json.error === 'NO_SCANNER_CONNECTED') {
          showNotice(
            isRtl
              ? 'لم يتم العثور على ماسح ضوئي متصل — تأكد من توصيل USB وتعريف الجهاز'
              : 'No WIA scanner detected — check USB/Wi-Fi connection and drivers'
          );
          return;
        }
        if (json.error === 'PLATFORM_NOT_SUPPORTED') {
          showNotice(
            isRtl
              ? 'السحب المباشر متاح على Windows فقط — يمكنك استيراد ملف الصورة'
              : 'Direct WIA scanning is Windows-only — import a file instead'
          );
          openScannerFileFallback();
          return;
        }
        throw new Error(
          json.message ||
            (isRtl ? 'فشل السحب من الماسح الضوئي' : 'Hardware scan failed')
        );
      }

      if (json.success && json.dataUrl) {
        const commaIdx = json.dataUrl.indexOf(',');
        const rawBase64 = commaIdx >= 0 ? json.dataUrl.slice(commaIdx + 1) : json.dataUrl;
        const binary = atob(rawBase64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        const mimeType = json.mimeType || 'image/jpeg';
        const fileName = json.fileName || `scanner-${Date.now()}.jpg`;
        const file = new File([bytes], fileName, { type: mimeType });
        const dt = new DataTransfer();
        dt.items.add(file);
        await handleImportPhotosFromHomeOrTools(dt.files);
        showNotice(
          isRtl
            ? 'تم سحب الصفحة من الماسح الضوئي بنجاح'
            : 'Page acquired from hardware scanner successfully'
        );
      }
    } catch (err: unknown) {
      showNotice(
        err instanceof Error
          ? err.message
          : isRtl
            ? 'فشل الاتصال بالماسح الضوئي'
            : 'Failed to connect to hardware scanner'
      );
    }
  }, [handleImportPhotosFromHomeOrTools, isRtl, showNotice]);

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
      const run = async () => {
        const readyDoc = await ensureDocBlobReady(doc);
        if (!readyDoc) return;
        if (action === 'share') {
          setShareSheetTarget({
            blob: readyDoc.blob,
            filename: readyDoc.name,
            title: 'I-Scan',
            driveWebLink: readyDoc.driveWebLink,
            sizeBytes: readyDoc.sizeBytes || readyDoc.blob.size,
            format: readyDoc.format,
          });
        } else {
          triggerBlobDownload(readyDoc.blob, readyDoc.name);
        }
      };

      if (doc.isLocked) {
        setPinModal({
          mode: 'unlock-action',
          title: isRtl ? 'ملف محمي — أدخل رمز PIN للمتابعة' : 'Locked File — Enter PIN',
          onUnlocked: () => {
            setPinModal(null);
            void run();
          },
        });
      } else {
        void run();
      }
    },
    [ensureDocBlobReady, isRtl]
  );

  const recordPageSnapshot = useCallback((id: string, groupKey?: string) => {
    const current = pagesRef.current.find((p) => p.id === id);
    if (!current) return;

    const now = Date.now();
    if (
      groupKey &&
      lastHistoryGroupRef.current &&
      lastHistoryGroupRef.current.pageId === id &&
      lastHistoryGroupRef.current.key === groupKey &&
      now - lastHistoryGroupRef.current.ts < 700
    ) {
      lastHistoryGroupRef.current.ts = now;
      return;
    }

    const snap: PageSnapshot = {
      corners: [
        { ...current.corners[0] },
        { ...current.corners[1] },
        { ...current.corners[2] },
        { ...current.corners[3] },
      ],
      rotation: current.rotation,
      enhancements: { ...current.enhancements },
      strokes: current.strokes.map((s) => ({
        ...s,
        points: s.points.map((pt) => ({ ...pt })),
      })),
      watermark: { ...current.watermark },
      signature: current.signature ? { ...current.signature } : current.signature,
      edgeSource: current.edgeSource,
    };

    const existingStack = pageHistoryRef.current[id] ?? [];
    const nextStack = [...existingStack, snap].slice(-25);
    pageHistoryRef.current[id] = nextStack;
    lastHistoryGroupRef.current = groupKey ? { pageId: id, key: groupKey, ts: now } : null;
    setUndoCounts((prev) => ({ ...prev, [id]: nextStack.length }));
  }, []);

  const handleUpdatePage = useCallback(
    (
      id: string,
      updater: (prev: ScannedPage) => ScannedPage,
      historyOpts?: { skipHistory?: boolean; groupKey?: string }
    ) => {
      const current = pagesRef.current.find((p) => p.id === id);
      if (!current) return;
      if (!historyOpts?.skipHistory) {
        recordPageSnapshot(id, historyOpts?.groupKey);
      }
      const next = updater(current);
      setPages((prev) => prev.map((p) => (p.id === id ? next : p)));
      scheduleReprocess(next);
    },
    [recordPageSnapshot, scheduleReprocess]
  );

  const handleUndoPage = useCallback(
    (id: string) => {
      const stack = pageHistoryRef.current[id];
      if (!stack || stack.length === 0) return;
      const snap = stack[stack.length - 1];
      const nextStack = stack.slice(0, -1);
      pageHistoryRef.current[id] = nextStack;
      lastHistoryGroupRef.current = null;
      setUndoCounts((prev) => ({ ...prev, [id]: nextStack.length }));

      const current = pagesRef.current.find((p) => p.id === id);
      if (!current) return;

      const restored: ScannedPage = {
        ...current,
        corners: snap.corners,
        rotation: snap.rotation,
        enhancements: snap.enhancements,
        strokes: snap.strokes,
        watermark: snap.watermark,
        signature: snap.signature,
        edgeSource: snap.edgeSource,
      };
      setPages((prev) => prev.map((p) => (p.id === id ? restored : p)));
      scheduleReprocess(restored);
      showNotice(isRtl ? 'تم التراجع عن آخر تعديل' : 'Undid last edit');
    },
    [isRtl, scheduleReprocess, showNotice]
  );

  const handleResetPageToAuto = useCallback(
    async (id: string) => {
      const current = pagesRef.current.find((p) => p.id === id);
      if (!current) return;
      recordPageSnapshot(id);

      let targetCorners = current.autoDefaults?.corners;
      let targetEnhancements = current.autoDefaults?.enhancements;
      let targetEdgeSource = current.autoDefaults?.edgeSource;
      let targetProfile = current.autoDefaults?.detectedProfile;

      if (!targetCorners || !targetEnhancements) {
        try {
          const img = await loadImage(current.originalDataUrl);
          targetCorners = autoDetectDocumentCorners(img);
          targetProfile = detectDocumentProfile(img, targetCorners, current.cardRole);
          targetEnhancements = analyzeSmartDocumentEnhancements(img, targetCorners, targetProfile, {
            mode: 'auto',
          }).enhancements;
          targetEdgeSource = 'local';
        } catch {
          targetCorners = DEFAULT_CORNERS;
          targetEnhancements = DEFAULT_ENHANCEMENTS;
          targetEdgeSource = 'local';
        }
      }

      const clonedCorners: QuadCorners = [
        { ...targetCorners[0] },
        { ...targetCorners[1] },
        { ...targetCorners[2] },
        { ...targetCorners[3] },
      ];

      const resetPage: ScannedPage = {
        ...current,
        corners: clonedCorners,
        rotation: 0,
        enhancements: { ...targetEnhancements },
        strokes: [],
        watermark: { ...current.watermark, enabled: false },
        edgeSource: targetEdgeSource,
        autoDefaults: {
          corners: clonedCorners,
          enhancements: { ...targetEnhancements },
          edgeSource: targetEdgeSource,
          detectedProfile: targetProfile,
        },
      };
      setPages((prev) => prev.map((p) => (p.id === id ? resetPage : p)));
      scheduleReprocess(resetPage);
      showNotice(isRtl ? 'تمت استعادة الإعداد التلقائي الذكي' : 'Restored smart auto settings');
    },
    [isRtl, recordPageSnapshot, scheduleReprocess, showNotice]
  );

  const handleSmartEnhancePage = useCallback(
    async (id?: string) => {
      const targetId = id ?? activePageId ?? pagesRef.current[0]?.id;
      if (!targetId) return;
      const current = pagesRef.current.find((p) => p.id === targetId);
      if (!current) return;

      recordPageSnapshot(targetId);
      setProcessingId(targetId);
      try {
        const result = await smartEnhanceScannedPage(current, {
          mode: 'enhance',
          preserveFilter: true,
        });
        const nextPage: ScannedPage = {
          ...current,
          enhancements: { ...result.enhancements },
        };
        const processed = await processPagePipeline(nextPage);
        const finalized: ScannedPage = {
          ...nextPage,
          processedDataUrl: processed.dataUrl,
          processedWidth: processed.width,
          processedHeight: processed.height,
        };
        setPages((prev) => prev.map((p) => (p.id === targetId ? finalized : p)));

        const bStr =
          result.enhancements.brightness >= 0
            ? `+${result.enhancements.brightness}`
            : `${result.enhancements.brightness}`;
        const cStr =
          result.enhancements.contrast >= 0
            ? `+${result.enhancements.contrast}`
            : `${result.enhancements.contrast}`;
        showNotice(
          isRtl
            ? `تم تطبيق التحسين الذكي للسطوع والتباين وإزالة الظلال (الظلال ${result.enhancements.shadowRemoval}% · سطوع ${bStr} · تباين ${cStr})`
            : `Smart brightness, contrast & shadow fix applied (Shadow ${result.enhancements.shadowRemoval}% · Brightness ${bStr} · Contrast ${cStr})`
        );
      } catch {
        showNotice(
          isRtl
            ? 'تعذّر تحليل الإضاءة تلقائياً، يمكنك التعديل من أشرطة التحسين'
            : 'Could not auto-analyze lighting; adjust sliders manually'
        );
      } finally {
        setProcessingId((curr) => (curr === targetId ? null : curr));
      }
    },
    [activePageId, isRtl, recordPageSnapshot, showNotice]
  );

  const handleRotatePage = useCallback(
    (id: string, delta: 90 | -90 = 90) => {
      handleUpdatePage(id, (prev) => ({
        ...prev,
        rotation: ((((prev.rotation + delta) % 360) + 360) % 360) as 0 | 90 | 180 | 270,
      }));
    },
    [handleUpdatePage]
  );

  const handleDeletePage = useCallback((id: string) => {
    delete pageHistoryRef.current[id];
    setUndoCounts((prev) => {
      if (!prev[id]) return prev;
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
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

  const handleReorderPage = useCallback((fromId: string, toId: string) => {
    setPages((prev) => {
      const fromIdx = prev.findIndex((p) => p.id === fromId);
      const toIdx = prev.findIndex((p) => p.id === toId);
      if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      return copy;
    });
  }, []);

  const handleApplyEnhancementsToAll = useCallback(
    (enhancements: EnhancementSettings) => {
      const list = pagesRef.current;
      if (list.length <= 1) return;
      const updated = list.map((p) => ({
        ...p,
        enhancements: { ...enhancements },
      }));
      setPages(updated);
      updated.forEach((p) => scheduleReprocess(p));
      showNotice(
        isRtl
          ? `تم تطبيق الفلتر والتحسينات على جميع الصفحات (${updated.length})`
          : `Applied filter & adjustments to all ${updated.length} pages`
      );
    },
    [isRtl, scheduleReprocess, showNotice]
  );

  const handleApplyFilterToAll = useCallback(
    (filter: FilterPreset) => {
      const list = pagesRef.current;
      if (list.length <= 1) return;
      const updated = list.map((p) => ({
        ...p,
        enhancements: { ...p.enhancements, filter },
      }));
      setPages(updated);
      updated.forEach((p) => scheduleReprocess(p));
      showNotice(
        isRtl
          ? `تم تطبيق الفلتر على جميع الصفحات (${updated.length})`
          : `Applied filter to all ${updated.length} pages`
      );
    },
    [isRtl, scheduleReprocess, showNotice]
  );

  const handleAssignCardRole = useCallback((id: string, role: 'front' | 'back') => {
    const nextPages = pagesRef.current.map((p) => {
      if (p.id === id) return { ...p, cardRole: role };
      if (p.cardRole === role) return { ...p, cardRole: 'none' as const };
      return p;
    });
    pagesRef.current = nextPages;
    setPages(nextPages);

    const prevCfg = cardConfigRef.current;
    const nextCfg: CardA4Config = {
      ...prevCfg,
      frontPageId: role === 'front' ? id : prevCfg.frontPageId === id ? null : prevCfg.frontPageId,
      backPageId: role === 'back' ? id : prevCfg.backPageId === id ? null : prevCfg.backPageId,
    };
    cardConfigRef.current = nextCfg;
    setCardConfig(nextCfg);

    const currBatchId = activeBatchIdRef.current;
    if (currBatchId) {
      const existing = scanBatchesRef.current.find((b) => b.id === currBatchId);
      if (existing) {
        const updatedBatch: ScanBatchFolder = {
          ...existing,
          pages: nextPages,
          cardConfig: nextCfg,
          updatedAt: Date.now(),
        };
        setScanBatches((prev) => {
          const updated = prev.map((b) => (b.id === currBatchId ? updatedBatch : b));
          scanBatchesRef.current = updated;
          return updated;
        });
        void putScanBatch(updatedBatch);
      }
    }
  }, []);

  const handleStartNewScanBatch = useCallback(
    (mode: CaptureMode = 'single') => {
      flushCurrentBatchToStorage();
      setRetakeTargetPageId(null);
      retakeTargetPageIdRef.current = null;
      activeBatchIdRef.current = null;
      setActiveBatchId(null);
      pagesRef.current = [];
      setPages([]);
      setActivePageId(null);
      const resetPos = getPresetPositions('vertical', 85.6, 54.0, 100);
      const resetCfg: CardA4Config = {
        frontPageId: null,
        backPageId: null,
        layout: 'vertical',
        cardWidthMm: 85.6,
        cardHeightMm: 54.0,
        scalePercent: 100,
        showCutGuides: true,
        frontPos: resetPos.frontPos,
        backPos: resetPos.backPos,
      };
      cardConfigRef.current = resetCfg;
      setCardConfig(resetCfg);
      setCaptureMode(mode);
      openWorkspace('capture');
    },
    [flushCurrentBatchToStorage, openWorkspace]
  );

  const handleOpenScanBatch = useCallback(
    (
      batchId: string,
      nextView: 'batch-review' | 'edit' | 'capture' | 'export' = 'batch-review',
      mode: CaptureMode = 'batch'
    ) => {
      if (batchId !== activeBatchIdRef.current) {
        flushCurrentBatchToStorage();
        const batch = scanBatchesRef.current.find((b) => b.id === batchId);
        if (!batch) return;
        activeBatchIdRef.current = batch.id;
        setActiveBatchId(batch.id);
        pagesRef.current = batch.pages;
        setPages(batch.pages);
        setActivePageId(batch.activePageId ?? batch.pages[0]?.id ?? null);
        if (batch.cardConfig) {
          cardConfigRef.current = batch.cardConfig;
          setCardConfig(batch.cardConfig);
        }
      }
      setRetakeTargetPageId(null);
      retakeTargetPageIdRef.current = null;
      if (nextView === 'capture') {
        setCaptureMode(mode);
      } else if (nextView === 'export') {
        const targetBatch = scanBatchesRef.current.find((b) => b.id === batchId);
        const batchPages = targetBatch?.pages ?? pagesRef.current;
        const batchCfg = targetBatch?.cardConfig ?? cardConfigRef.current;
        const { hasCardPair } = resolveCardPairPages(batchPages, batchCfg);
        setExportSource(hasCardPair ? 'card-a4' : 'pages');
      } else if (nextView === 'edit') {
        setEditorSubTabIntent('clean');
      }
      openWorkspace(nextView);
    },
    [flushCurrentBatchToStorage, openWorkspace]
  );

  const handleAppendPhotosToBatch = useCallback(
    async (batchId: string, files: FileList) => {
      await handleImportPhotosFromHomeOrTools(files, { targetBatchId: batchId });
    },
    [handleImportPhotosFromHomeOrTools]
  );

  const handleRenameScanBatch = useCallback(
    async (batchId: string, newName: string) => {
      const target = scanBatchesRef.current.find((b) => b.id === batchId);
      if (!target) return;
      const updated: ScanBatchFolder = {
        ...target,
        name: newName,
        updatedAt: Date.now(),
        syncStatus:
          target.syncStatus === 'synced' && syncSettingsRef.current.autoSync
            ? 'queued'
            : target.syncStatus,
      };
      setScanBatches((prev) => prev.map((b) => (b.id === batchId ? updated : b)));
      await putScanBatch(updated);
      if (updated.driveFileId && getInMemoryToken() && effectiveOnlineRef.current) {
        void renameDriveFile(updated.driveFileId, `${newName}.iscan.json`).catch(() => {});
      }
      showNotice(isRtl ? 'تم تغيير اسم المجلد بنجاح' : 'Batch folder renamed');
    },
    [isRtl, showNotice]
  );

  const handleDeleteScanBatch = useCallback(async (batchId: string) => {
    const target = scanBatchesRef.current.find((b) => b.id === batchId);
    await removeScanBatch(batchId);
    setScanBatches((prev) => prev.filter((b) => b.id !== batchId));
    if (target?.driveFileId && getInMemoryToken() && effectiveOnlineRef.current) {
      void trashDriveFile(target.driveFileId).catch(() => {});
    }
    if (activeBatchIdRef.current === batchId) {
      activeBatchIdRef.current = null;
      setActiveBatchId(null);
      pagesRef.current = [];
      setPages([]);
      setActivePageId(null);
      await clearActiveDraft();
    }
  }, []);

  const handleStartRetakePage = useCallback(
    (pageId: string, batchId?: string) => {
      if (batchId && batchId !== activeBatchIdRef.current) {
        flushCurrentBatchToStorage();
        const batch = scanBatchesRef.current.find((b) => b.id === batchId);
        if (batch) {
          activeBatchIdRef.current = batch.id;
          setActiveBatchId(batch.id);
          pagesRef.current = batch.pages;
          setPages(batch.pages);
          if (batch.cardConfig) {
            cardConfigRef.current = batch.cardConfig;
            setCardConfig(batch.cardConfig);
          }
        }
      }
      const target = pagesRef.current.find((p) => p.id === pageId);
      setActivePageId(pageId);
      setRetakeReturnView(activeView === 'edit' ? 'edit' : 'batch-review');
      setRetakeTargetPageId(pageId);
      retakeTargetPageIdRef.current = pageId;
      setCaptureMode(target && target.cardRole !== 'none' ? 'id-card' : 'single');
      openWorkspace('capture');
    },
    [activeView, flushCurrentBatchToStorage, openWorkspace]
  );

  const handleReplacePageFromFile = useCallback(
    async (pageId: string, file: File) => {
      if (isPdfFile(file)) {
        const rendered = await renderPdfToImages(file, { scale: 1.65, maxPages: 1 });
        if (rendered[0]) {
          await handleAddImage(rendered[0].dataUrl, {
            autoCorners: true,
            replacePageId: pageId,
          });
          showNotice(isRtl ? 'تم استبدال الصورة بنجاح' : 'Page image replaced');
        }
        return;
      }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      await handleAddImage(dataUrl, {
        autoCorners: true,
        replacePageId: pageId,
      });
      showNotice(isRtl ? 'تم استبدال الصورة بنجاح' : 'Page image replaced');
    },
    [handleAddImage, isRtl, showNotice]
  );

  const handleUploadCardSide = useCallback(
    async (side: 'front' | 'back', dataUrl: string) => {
      await handleAddImage(dataUrl, {
        autoCorners: true,
        cardRole: side,
        batchName: isRtl ? 'بطاقة شخصية A4' : 'ID Card A4',
      });
    },
    [handleAddImage, isRtl]
  );

  const handleLoadSampleDoc = useCallback(async () => {
    flushCurrentBatchToStorage();
    activeBatchIdRef.current = null;
    setActiveBatchId(null);
    pagesRef.current = [];
    setPages([]);
    const sample = generateSampleDocument();
    const added = await handleAddImage(sample.dataUrl, {
      suggestedCorners: sample.suggestedCorners,
      title: lang === 'ar' ? 'مستند تجريبي' : 'Sample Document',
      batchName: lang === 'ar' ? 'مستند تجريبي' : 'Sample Document',
    });
    setActivePageId(added.id);
    setEditorSubTabIntent('clean');
    openWorkspace('edit');
  }, [flushCurrentBatchToStorage, handleAddImage, lang, openWorkspace]);

  const handleLoadSampleIdPair = useCallback(async () => {
    flushCurrentBatchToStorage();
    activeBatchIdRef.current = null;
    setActiveBatchId(null);
    pagesRef.current = [];
    setPages([]);
    const front = generateSampleIdCard('front');
    const back = generateSampleIdCard('back');
    await handleAddImage(front.dataUrl, {
      suggestedCorners: front.suggestedCorners,
      cardRole: 'front',
      title: lang === 'ar' ? 'وجه البطاقة (تجريبي)' : 'ID Front (Sample)',
      batchName: lang === 'ar' ? 'بطاقة تجريبية A4' : 'Sample ID Card',
    });
    await handleAddImage(back.dataUrl, {
      suggestedCorners: back.suggestedCorners,
      cardRole: 'back',
      title: lang === 'ar' ? 'ظهر البطاقة (تجريبي)' : 'ID Back (Sample)',
    });
    openWorkspace('card-a4');
  }, [flushCurrentBatchToStorage, handleAddImage, lang, openWorkspace]);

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
          openWorkspace('ocr');
          break;

        case 'to-excel':
          setOcrOutputMode('excel');
          openWorkspace('ocr');
          break;

        case 'to-ppt':
          if (currentPages.length === 0) {
            askCaptureFirst();
          } else {
            await exportPagesToPptx(
              currentPages,
              `iscan-slides-${new Date().toISOString().slice(0, 10)}.pptx`
            );
            showNotice(
              isRtl
                ? 'تم تصدير الصفحات إلى عرض PowerPoint (.pptx)'
                : 'Exported pages to PowerPoint (.pptx)'
            );
          }
          break;

        case 'to-pdf':
        case 'compress-pdf': {
          const { hasCardPair } = resolveCardPairPages(currentPages, cardConfigRef.current);
          setExportSource(hasCardPair ? 'card-a4' : 'pages');
          openWorkspace('export');
          break;
        }

        case 'scan-device':
          await handleScanHardwareFromDesktop();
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
              `iscan-long-${new Date().toISOString().slice(0, 10)}.jpg`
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
          if (currentPages.length > 0) {
            openWorkspace('batch-review');
          } else {
            handleStartNewScanBatch('batch');
          }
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
            void handleSmartEnhancePage(targetPage.id);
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
          handleStartNewScanBatch('batch');
          break;

        case 'whiteboard':
          handleStartNewScanBatch('whiteboard');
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

        case 'print-doc':
          if (currentPages.length === 0) {
            showNotice(
              isRtl
                ? 'أضف صفحات أو افتح مجلداً من تبويب الملفات للطباعة'
                : 'Capture pages or open a saved folder from Files to print'
            );
          } else {
            triggerPrint('pages');
          }
          break;
      }
    },
    [activePageId, handleConfigurePinLock, handleScanHardwareFromDesktop, handleSmartEnhancePage, handleStartNewScanBatch, handleUpdatePage, isRtl, openWorkspace, showNotice]
  );

  const syncPrintOverride = useCallback((items: { title: string; url: string }[]) => {
    setPrintOverrideImages(items);
    setPrintSource('custom');
  }, []);

  const triggerPrint = useCallback(
    (src: 'pages' | 'card-a4', initialSelectedIds?: string[]) => {
      const currPages = pagesRef.current;
      const cardInfo = resolveCardPairPages(currPages, cardConfigRef.current);
      const selectedSubset =
        initialSelectedIds && initialSelectedIds.length > 0
          ? currPages.filter((p) => initialSelectedIds.includes(p.id))
          : currPages;
      const subsetCardInfo = resolveCardPairPages(selectedSubset, cardConfigRef.current);
      const autoCardA4 =
        src === 'card-a4' ||
        (selectedSubset.length >= 2 && subsetCardInfo.hasCardPair);

      if (autoCardA4) {
        const resolved = src === 'card-a4' ? cardInfo : subsetCardInfo;
        if (!resolved.hasCardImages) {
          showNotice(isRtl ? 'اختر وجه أو ظهر البطاقة للطباعة أولاً' : 'Assign front or back card first');
          return;
        }
        setPrintOverrideImages(null);
        setPrintSource('card-a4');
        setPrintModalData({
          title: isRtl ? 'طباعة البطاقة A4 (1:1)' : 'ID Card A4 Sheet (1:1)',
          pages: [resolved.frontPage, resolved.backPage]
            .filter((p): p is ScannedPage => Boolean(p))
            .map((p) => ({ id: p.id, title: p.title, url: p.processedDataUrl })),
          isCardA4: true,
          cardConfig: resolved.effectiveConfig,
          cardFrontUrl: resolved.frontPage?.processedDataUrl ?? null,
          cardBackUrl: resolved.backPage?.processedDataUrl ?? null,
        });
        return;
      }

      if (currPages.length === 0) {
        showNotice(isRtl ? 'لا توجد صفحات للطباعة' : 'No pages to print');
        return;
      }
      const activeBatchTitle =
        scanBatchesRef.current.find((b) => b.id === activeBatchIdRef.current)?.name || 'iscan';

      setPrintSource('pages');
      setPrintModalData({
        title: activeBatchTitle,
        pages: currPages.map((p) => ({
          id: p.id,
          title: p.title,
          url: p.processedDataUrl,
        })),
        initialSelectedIds,
        isCardA4: false,
      });
    },
    [isRtl, showNotice]
  );

  const handlePrintScanBatch = useCallback(
    (batchId: string, initialSelectedIds?: string[]) => {
      const batch = scanBatchesRef.current.find((b) => b.id === batchId);
      if (!batch || batch.pages.length === 0) {
        showNotice(
          isRtl ? 'لا توجد صفحة للطباعة في هذا المجلد' : 'No pages to print in this folder'
        );
        return;
      }
      const selectedSubset =
        initialSelectedIds && initialSelectedIds.length > 0
          ? batch.pages.filter((p) => initialSelectedIds.includes(p.id))
          : batch.pages;
      const cardInfo = resolveCardPairPages(selectedSubset, batch.cardConfig);
      if (selectedSubset.length >= 2 && cardInfo.hasCardPair) {
        setPrintOverrideImages(null);
        setPrintSource('card-a4');
        setPrintModalData({
          title: batch.name,
          pages: [cardInfo.frontPage, cardInfo.backPage]
            .filter((p): p is ScannedPage => Boolean(p))
            .map((p) => ({ id: p.id, title: p.title, url: p.processedDataUrl })),
          isCardA4: true,
          cardConfig: cardInfo.effectiveConfig,
          cardFrontUrl: cardInfo.frontPage?.processedDataUrl ?? null,
          cardBackUrl: cardInfo.backPage?.processedDataUrl ?? null,
        });
        return;
      }
      setPrintSource('pages');
      setPrintModalData({
        title: batch.name,
        pages: batch.pages.map((p) => ({
          id: p.id,
          title: p.title,
          url: p.processedDataUrl,
        })),
        initialSelectedIds,
        isCardA4: false,
      });
    },
    [isRtl, showNotice]
  );

  const handlePrintSavedDoc = useCallback(
    async (doc: SavedDocumentRecord) => {
      const executePrint = async () => {
        if (doc.pageDataUrls && doc.pageDataUrls.length > 0) {
          setPrintModalData({
            title: doc.name,
            pages: doc.pageDataUrls.map((url, idx) => ({
              id: `${doc.id}-${idx}`,
              title: `${doc.name} - ${idx + 1}`,
              url,
            })),
            isCardA4: false,
          });
          return;
        }
        if (doc.format === 'pdf') {
          const readyDoc = await ensureDocBlobReady(doc);
          if (!readyDoc) return;
          showNotice(
            isRtl ? 'جاري تجهيز صفحات PDF للطباعة...' : 'Preparing PDF pages for printing...'
          );
          try {
            const rendered = await renderPdfToImages(readyDoc.blob, { scale: 2.0, maxPages: 40 });
            if (rendered.length > 0) {
              setPrintModalData({
                title: readyDoc.name,
                pages: rendered.map((r, idx) => ({
                  id: `${readyDoc.id}-${idx}`,
                  title: `${readyDoc.name} - ${idx + 1}`,
                  url: r.dataUrl,
                })),
                isCardA4: false,
              });
              return;
            }
          } catch {
            // fallback notice below
          }
        }
        showNotice(
          isRtl
            ? 'لا يمكن طباعة هذا النوع مباشرة — يمكنك تحميله وفتحه للطباعة'
            : 'Direct print is supported for scans and PDFs; download to print Word/CSV'
        );
      };

      if (doc.isLocked) {
        setPinModal({
          mode: 'unlock-action',
          title: isRtl ? 'ملف محمي — أدخل رمز PIN للطباعة' : 'Locked File — Enter PIN to print',
          onUnlocked: () => {
            setPinModal(null);
            void executePrint();
          },
        });
      } else {
        await executePrint();
      }
    },
    [ensureDocBlobReady, isRtl, showNotice]
  );

  const handleEditSavedDoc = useCallback(
    async (doc: SavedDocumentRecord) => {
      const executeEdit = async () => {
        if (doc.format !== 'pdf') {
          showNotice(
            isRtl
              ? 'التحرير متاح لمستندات PDF والمجلدات الممسوحة — يمكنك تنزيل ملفات Word/Excel'
              : 'Page editing is available for PDFs and scan folders'
          );
          return;
        }

        const readyDoc = await ensureDocBlobReady(doc);
        if (!readyDoc) return;

        showNotice(
          isRtl
            ? 'جاري فتح المستند في المحرر للتحكم والتعديل الكامل...'
            : 'Opening document in Editor for full page control...'
        );

        try {
          let imageDataUrls: string[] = [];
          if (readyDoc.pageDataUrls && readyDoc.pageDataUrls.length > 0) {
            imageDataUrls = readyDoc.pageDataUrls;
          } else {
            const rendered = await renderPdfToImages(readyDoc.blob, { scale: 1.85, maxPages: 40 });
            imageDataUrls = rendered.map((r) => r.dataUrl);
          }

          if (imageDataUrls.length === 0) {
            showNotice(isRtl ? 'تعذّر قراءة صفحات هذا الملف' : 'Could not load PDF pages');
            return;
          }

          const newPages: ScannedPage[] = [];
          for (let i = 0; i < imageDataUrls.length; i++) {
            const dataUrl = imageDataUrls[i];
            let w = 1240;
            let h = 1754;
            try {
              const img = await loadImage(dataUrl);
              w = img.naturalWidth || w;
              h = img.naturalHeight || h;
            } catch {
              // fallback dimensions
            }
            newPages.push({
              id: `page-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
              title: `${readyDoc.name.replace(/\.pdf$/i, '')} (${i + 1})`,
              originalDataUrl: dataUrl,
              originalWidth: w,
              originalHeight: h,
              corners: DEFAULT_CORNERS.map((pt) => ({ ...pt })) as QuadCorners,
              rotation: 0,
              enhancements: { ...DEFAULT_ENHANCEMENTS, filter: 'original', shadowRemoval: 0 },
              strokes: [],
              watermark: { enabled: false, text: '', opacity: 0.25 },
              signature: null,
              processedDataUrl: dataUrl,
              processedWidth: w,
              processedHeight: h,
              cardRole: 'none',
              edgeSource: 'manual',
              cropApproved: true,
              createdAt: Date.now() + i,
            });
          }

          flushCurrentBatchToStorage();
          const newBatchId = `batch-edit-${Date.now()}`;
          const now = Date.now();
          const newBatch: ScanBatchFolder = {
            id: newBatchId,
            name: readyDoc.name.replace(/\.pdf$/i, ''),
            pages: newPages,
            activePageId: newPages[0].id,
            cardConfig: cardConfigRef.current,
            folderId: readyDoc.folderId ?? null,
            syncStatus: 'local',
            createdAt: now,
            updatedAt: now,
          };

          await putScanBatch(newBatch);
          setScanBatches((prev) => [newBatch, ...prev]);
          activeBatchIdRef.current = newBatchId;
          setActiveBatchId(newBatchId);
          pagesRef.current = newPages;
          setPages(newPages);
          setActivePageId(newPages[0].id);
          setEditorSubTabIntent('clean');
          openWorkspace('batch-review');
        } catch {
          showNotice(
            isRtl
              ? 'تعذّر فتح هذا الملف في المحرر حالياً'
              : 'Could not open this PDF in editor'
          );
        }
      };

      if (doc.isLocked) {
        setPinModal({
          mode: 'unlock-action',
          title: isRtl ? 'ملف محمي — أدخل رمز PIN للتعديل' : 'Locked File — Enter PIN to edit',
          onUnlocked: () => {
            setPinModal(null);
            void executeEdit();
          },
        });
      } else {
        await executeEdit();
      }
    },
    [ensureDocBlobReady, flushCurrentBatchToStorage, isRtl, openWorkspace, showNotice]
  );

  useEffect(() => {
    const onAfterPrint = () => {
      setPrintOverrideImages(null);
    };
    window.addEventListener('afterprint', onAfterPrint);
    return () => window.removeEventListener('afterprint', onAfterPrint);
  }, []);

  // Global Desktop Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (appLocked) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isTyping =
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        Boolean(target?.isContentEditable);

      if (e.key === 'Escape') {
        if (showGuide) {
          setShowGuide(false);
          return;
        }
        if (pdfToolsModal) {
          setPdfToolsModal(null);
          return;
        }
        if (pinModal) {
          setPinModal(null);
          return;
        }
        if (activeView === 'capture') {
          setRetakeTargetPageId(null);
          retakeTargetPageIdRef.current = null;
          openWorkspace(lastMainTab);
          return;
        }
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openWorkspace('files');
        setTimeout(() => {
          document.getElementById('files-search-input')?.focus();
        }, 60);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        if (pagesRef.current.length > 0) {
          e.preventDefault();
          triggerPrint(activeView === 'card-a4' ? 'card-a4' : 'pages');
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 's' || e.key.toLowerCase() === 'e')) {
        if (pagesRef.current.length > 0) {
          e.preventDefault();
          setExportSource('pages');
          openWorkspace('export');
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey && !isTyping) {
        if (activeView === 'edit' || activeView === 'batch-review') {
          const list = pagesRef.current;
          const curr = list.find((p) => p.id === activePageId) ?? list[0];
          if (curr) {
            e.preventDefault();
            handleUndoPage(curr.id);
          }
        }
        return;
      }

      if (isTyping || e.ctrlKey || e.metaKey || e.altKey) return;

      if (activeView === 'edit' || activeView === 'batch-review') {
        const list = pagesRef.current;
        const curr = list.find((p) => p.id === activePageId) ?? list[0];
        if (!curr) return;

        const isInteractiveEl =
          tag === 'button' || tag === 'a' || target?.getAttribute('role') === 'button';

        if (e.key.toLowerCase() === 'r') {
          e.preventDefault();
          handleRotatePage(curr.id, e.shiftKey ? -90 : 90);
          return;
        }

        if (e.key.toLowerCase() === 'c' || (e.key === ' ' && !isInteractiveEl)) {
          e.preventDefault();
          window.dispatchEvent(new CustomEvent('idrisi-toggle-compare'));
          return;
        }

        if (e.key === 'Enter' && activeView === 'batch-review' && !isInteractiveEl) {
          e.preventDefault();
          window.dispatchEvent(new CustomEvent('idrisi-approve-active'));
          return;
        }

        const idx = list.findIndex((p) => p.id === curr.id);
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          const step = e.key === 'ArrowRight' ? (isRtl ? -1 : 1) : isRtl ? 1 : -1;
          const nextIdx = idx + step;
          if (nextIdx >= 0 && nextIdx < list.length) {
            e.preventDefault();
            setActivePageId(list[nextIdx].id);
          }
          return;
        }

        const filterMap: Record<string, FilterPreset> = {
          '1': 'pure_original',
          '2': 'original',
          '3': 'enhanced_color',
          '4': 'grayscale',
          '5': 'bw_contrast',
        };
        if (filterMap[e.key]) {
          e.preventDefault();
          handleUpdatePage(curr.id, (prev) => ({
            ...prev,
            enhancements: { ...prev.enhancements, filter: filterMap[e.key] },
          }));
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activePageId,
    activeView,
    appLocked,
    handleRotatePage,
    handleUndoPage,
    handleUpdatePage,
    isRtl,
    lastMainTab,
    openWorkspace,
    pdfToolsModal,
    pinModal,
    showGuide,
    triggerPrint,
  ]);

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

  const {
    frontPage: frontCardPage,
    backPage: backCardPage,
    effectiveConfig: effectiveCardConfig,
  } = resolveCardPairPages(pages, cardConfig);
  const printCardConfig = printModalData?.cardConfig ?? effectiveCardConfig;
  const printCardScale = printCardConfig.scalePercent / 100;
  const printCardFrontUrl =
    printModalData?.cardFrontUrl !== undefined
      ? printModalData.cardFrontUrl
      : frontCardPage?.processedDataUrl ?? null;
  const printCardBackUrl =
    printModalData?.cardBackUrl !== undefined
      ? printModalData.cardBackUrl
      : backCardPage?.processedDataUrl ?? null;

  const isMobileAuthRelay =
    typeof window !== 'undefined' &&
    !isCapacitorNative() &&
    new URLSearchParams(window.location.search).get('mobile_auth') === '1';

  if (isMobileAuthRelay) {
    const relayParams = new URLSearchParams(window.location.search);
    const defaultIncludeDrive = relayParams.get('include_drive') !== '0';
    const handleRelaySignIn = async (withDrive: boolean) => {
      setRelayError(null);
      setRelayBusy(true);
      try {
        await runWebMobileAuthRelay(withDrive);
        window.setTimeout(() => setRelayBusy(false), 4500);
      } catch (err: unknown) {
        setRelayError(formatGoogleAuthError(err, lang));
        setRelayBusy(false);
      }
    };
    return (
      <div className="min-h-screen bg-[#0B253C] text-white flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-3xl bg-white text-slate-900 p-6 shadow-xl space-y-4 text-center">
          <div className="mx-auto flex justify-center">
            <BrandLogo lang={lang} variant="compact" />
          </div>
          <h1 className="text-lg font-display font-extrabold text-slate-900">
            {isRtl ? 'تسجيل الدخول لتطبيق I-Scan' : 'Sign in for I-Scan App'}
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            {isRtl
              ? 'أكمل تسجيل الدخول بحساب Google ثم سيتم إعادتك تلقائياً إلى تطبيق أندرويد.'
              : 'Complete Google Sign-In below and you will return automatically to the Android app.'}
          </p>

          {relayError && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs space-y-2 text-start">
              <p className="leading-relaxed">{relayError}</p>
              {(relayError.includes('403') || /access_denied/i.test(relayError)) && (
                <a
                  href={GOOGLE_OAUTH_CONSENT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-[11px]"
                >
                  {isRtl
                    ? 'فتح شاشة موافقة OAuth (Publish App / Test users)'
                    : 'Open OAuth Consent Screen'}
                </a>
              )}
            </div>
          )}

          {relayDeepLinkUrl ? (
            <a
              href={relayDeepLinkUrl}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-sm font-bold flex items-center justify-center gap-2"
            >
              <span>{isRtl ? 'العودة الآن إلى I-Scan' : 'Return to I-Scan'}</span>
            </a>
          ) : (
            <div className="space-y-2">
              <button
                type="button"
                disabled={relayBusy}
                onClick={() => void handleRelaySignIn(defaultIncludeDrive)}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-600 disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>
                  {relayBusy
                    ? isRtl
                      ? 'جاري الاتصال بـ Google...'
                      : 'Connecting to Google...'
                    : isRtl
                      ? defaultIncludeDrive
                        ? 'منح صلاحية Google Drive'
                        : 'متابعة تسجيل الدخول بحساب Google'
                      : defaultIncludeDrive
                        ? 'Authorize Google Drive'
                        : 'Continue with Google'}
                </span>
              </button>
              {defaultIncludeDrive && (
                <button
                  type="button"
                  disabled={relayBusy}
                  onClick={() => void handleRelaySignIn(false)}
                  className="w-full min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 disabled:opacity-60 text-slate-800 text-xs font-semibold cursor-pointer"
                >
                  {isRtl ? 'الدخول بالحساب فقط (بدون Drive)' : 'Basic Sign-In (Without Drive)'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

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
      className="min-h-[100dvh] flex flex-col bg-[#F3F6F8] bg-[radial-gradient(ellipse_at_top,_rgba(15,118,110,0.08),_transparent_52%)] text-slate-900 relative overflow-x-clip"
    >
      {isDragOver && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs border-4 border-dashed border-teal-400 flex flex-col items-center justify-center p-6 text-white pointer-events-none">
          <p className="text-lg font-extrabold">
            {isRtl
              ? 'أفلت الصور أو ملفات PDF هنا للاستيراد الفوري'
              : 'Drop images or PDF files here to import'}
          </p>
        </div>
      )}
      {/* Top Bar: 3-Zone Contract */}
      <header className="sticky top-0 z-30 min-h-[54px] pt-safe py-1.5 lg:min-h-[60px] bg-white/95 backdrop-blur-xl border-b border-slate-200 shadow-[0_1px_12px_-4px_rgba(11,37,60,0.08)] px-2.5 sm:px-6 lg:px-8 flex items-center justify-between gap-1.5 sm:gap-3 lg:gap-6 no-print">
        {/* Zone 1: Back Button (in Sub-Workspaces) + Brand Wordmark */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink">
          {isSubWorkspace && (
            <button
              type="button"
              onClick={() => openWorkspace(lastMainTab)}
              aria-label={isRtl ? 'رجوع' : 'Back'}
              className="min-h-[36px] min-w-[36px] sm:min-h-[38px] sm:min-w-[38px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              {isRtl ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => openWorkspace('home')}
            className="cursor-pointer min-w-0 shrink"
          >
            <BrandLogo lang={lang} variant="compact" />
          </button>
        </div>

        {/* Zone 2: Desktop Single-Line Primary Navigation + Scan CTA */}
        <nav className="hidden lg:flex items-center gap-4">
          {mainNavItems.map((item) => {
            const Icon = item.icon;
            const active = currentHighlightedTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => openWorkspace(item.id)}
                className={`min-h-[40px] px-3 text-sm whitespace-nowrap shrink-0 flex items-center gap-1.5 border-b-2 rounded-t-xl transition-colors cursor-pointer ${
                  active
                    ? 'border-teal-700 text-teal-900 bg-teal-50/90 font-bold'
                    : 'border-transparent text-slate-700 hover:text-slate-950 hover:bg-slate-50 font-semibold'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => handleStartNewScanBatch('single')}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Camera className="w-4 h-4" />
            <span>{isRtl ? 'مسح ضوئي' : 'Scan'}</span>
          </button>
        </nav>

        {/* Zone 3: Install + Sync Shortcut + Language + Guide */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          {!appUpdater.isInstalled && appUpdater.isInstallable && (
            <button
              type="button"
              onClick={appUpdater.installApp}
              className="min-h-[36px] min-w-[36px] sm:min-h-[38px] px-2 sm:px-2.5 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-800 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span className="hidden sm:inline">{isRtl ? 'تثبيت' : 'Install'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => openWorkspace('sync-settings')}
            className={`min-h-[36px] min-w-[36px] sm:min-h-[38px] px-2 sm:px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer max-w-[160px] ${
              activeView === 'sync-settings'
                ? 'bg-teal-700 text-white'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
            }`}
          >
            {googleUser?.picture ? (
              <img
                src={googleUser.picture}
                alt={googleUser.name}
                referrerPolicy="no-referrer"
                className="w-5 h-5 rounded-full object-cover shrink-0"
              />
            ) : (
              <Cloud className="w-4 h-4 shrink-0" />
            )}
            <span className="hidden sm:inline truncate" dir="auto">
              {googleUser ? googleUser.name : t.header.syncBtn}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
            className="min-h-[36px] min-w-[36px] sm:min-h-[38px] px-1.5 sm:px-2 py-1.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-100 flex items-center justify-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Globe className="w-4 h-4 text-teal-700" />
            <span className="hidden sm:inline">{t.header.langToggle}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowGuide(true)}
            aria-label={t.header.guideBtn}
            className="min-h-[36px] min-w-[36px] sm:min-h-[38px] sm:min-w-[38px] px-2 sm:px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <HelpCircle className="w-4 h-4" />
            <span className="hidden md:inline">{t.header.guideBtn}</span>
          </button>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 pt-3 sm:pt-4 pb-[calc(5.75rem+env(safe-area-inset-bottom))] lg:pb-10 no-print">
        {/* OTA App Update Available Prompt */}
        {appUpdater.updateAvailable && !appUpdater.dismissedBanner && (
          <div className="mb-3 px-4 py-3 rounded-2xl bg-teal-900 text-white text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2.5 shadow-sm">
            <div className="flex items-center gap-2 font-semibold">
              <RefreshCw className="w-4 h-4 text-teal-300 shrink-0" />
              <span>
                {isRtl
                  ? `يتوفر إصدار جديد من I-Scan (${appUpdater.latestVersion}) — ملفاتك محفوظة بأمان`
                  : `A new update (${appUpdater.latestVersion}) is ready — your local files stay preserved`}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={appUpdater.isApplyingUpdate}
                onClick={() => void appUpdater.applyUpdate()}
                className="min-h-[36px] px-3.5 py-1 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-70 text-slate-950 text-xs font-bold transition-colors cursor-pointer"
              >
                {appUpdater.isApplyingUpdate
                  ? appUpdater.updatePhase === 'downloading' &&
                    typeof appUpdater.updateProgress === 'number'
                    ? isRtl
                      ? `جاري التحميل ${appUpdater.updateProgress}%...`
                      : `Downloading ${appUpdater.updateProgress}%...`
                    : appUpdater.updatePhase === 'installing'
                      ? isRtl
                        ? 'جاري التثبيت...'
                        : 'Installing...'
                      : isRtl
                        ? 'جاري التحديث...'
                        : 'Updating...'
                  : isRtl
                    ? 'تحديث الآن'
                    : 'Update Now'}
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

        {authError && (
          <div
            role="alert"
            className="mb-3 p-3.5 rounded-2xl bg-rose-50 border border-rose-300 text-rose-950 shadow-sm space-y-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertCircle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
                <div className="space-y-1 min-w-0">
                  <p className="text-xs sm:text-sm font-extrabold text-rose-900">
                    {isRtl ? 'تعذّر إتمام تسجيل الدخول بحساب Google' : 'Google Sign-In Error'}
                  </p>
                  <p className="text-xs text-rose-900 leading-relaxed break-words">
                    {authError}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAuthError(null)}
                aria-label={isRtl ? 'إغلاق التنبيه' : 'Dismiss alert'}
                className="min-h-[32px] min-w-[32px] rounded-lg hover:bg-rose-100 text-rose-700 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {typeof window !== 'undefined' && window.self !== window.top && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-teal-700 hover:bg-teal-600 text-white text-[11px] font-bold inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>
                    {isRtl
                      ? 'فتح التطبيق في نافذة مستقلة لتسجيل الدخول'
                      : 'Open in New Tab to Sign In'}
                  </span>
                </a>
              )}
              {(/authorized\s*domains|unauthorized/i.test(authError) ||
                authError.includes('نطاق الموقع')) && (
                <button
                  type="button"
                  onClick={() => openExternalUrl(FIREBASE_AUTHORIZED_DOMAINS_URL)}
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>
                    {isRtl ? 'إعدادات النطاقات في Firebase' : 'Firebase Authorized Domains'}
                  </span>
                </button>
              )}
              {(authError.includes('403') || /access_denied/i.test(authError)) && (
                <button
                  type="button"
                  onClick={() => openExternalUrl(GOOGLE_OAUTH_CONSENT_URL)}
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>
                    {isRtl ? 'فتح شاشة موافقة OAuth' : 'Open OAuth Consent Screen'}
                  </span>
                </button>
              )}
            </div>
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
            scanBatches={scanBatches}
            activeBatchId={activeBatchId}
            savedDocs={savedDocs}
            googleUser={googleUser}
            effectiveOnline={effectiveOnline}
            rafiqQuranUrl={rafiqQuranUrl}
            onSearchFiles={(q) => {
              setFilesSearchSeed(q);
              openWorkspace('files');
            }}
            onOpenCapture={() => handleStartNewScanBatch('single')}
            onContinueCurrentCapture={() => {
              setCaptureMode('batch');
              openWorkspace('capture');
            }}
            onOpenScanBatch={handleOpenScanBatch}
            onAppendPhotosToBatch={handleAppendPhotosToBatch}
            onPrintPages={() => triggerPrint('pages')}
            onPrintScanBatch={handlePrintScanBatch}
            onPrintSavedDoc={handlePrintSavedDoc}
            onEditSavedDoc={handleEditSavedDoc}
            onShareSavedDoc={(doc) => handleProtectedDocAction(doc, 'share')}
            onOpenIdCard={() => openWorkspace('card-a4')}
            onOpenOcr={() => {
              setOcrOutputMode('word');
              openWorkspace('ocr');
            }}
            onOpenExport={() => {
              const { hasCardPair } = resolveCardPairPages(pagesRef.current, cardConfigRef.current);
              setExportSource(hasCardPair ? 'card-a4' : 'pages');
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
            onScanHardware={handleScanHardwareFromDesktop}
          />
        )}

        {activeView === 'files' && (
          <FilesView
            lang={lang}
            pages={pages}
            scanBatches={scanBatches}
            activeBatchId={activeBatchId}
            savedDocs={savedDocs}
            folders={folders}
            googleUser={googleUser}
            effectiveOnline={effectiveOnline}
            keepLocalAfterSync={syncSettings.keepLocalAfterSync !== false}
            isRefreshingCloud={isRefreshingCloud}
            initialSearch={filesSearchSeed}
            pinConfigured={pinConfigured}
            onImportPhotos={handleImportPhotosFromHomeOrTools}
            onCreateFolder={handleCreateFolder}
            onMoveDocToFolder={handleMoveDocToFolder}
            onRenameDoc={handleRenameDoc}
            onOpenScanBatch={handleOpenScanBatch}
            onAppendPhotosToBatch={handleAppendPhotosToBatch}
            onRenameScanBatch={handleRenameScanBatch}
            onSyncScanBatch={syncSingleScanBatch}
            onDeleteScanBatch={handleDeleteScanBatch}
            onPrintScanBatch={handlePrintScanBatch}
            onPrintSavedDoc={handlePrintSavedDoc}
            onEditSavedDoc={handleEditSavedDoc}
            onStartRetakePage={handleStartRetakePage}
            onEditPage={(pageId) => {
              setActivePageId(pageId);
              setEditorSubTabIntent('clean');
              openWorkspace('edit');
            }}
            onUploadSingleDoc={uploadSingleDoc}
            onRefreshCloud={() => pullCloudSyncedDocs(true)}
            onMakeDocCloudOnly={handleMakeDocCloudOnly}
            onKeepDocLocally={handleKeepDocLocally}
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
            isApplyingUpdate={appUpdater.isApplyingUpdate}
            updateProgress={appUpdater.updateProgress}
            updatePhase={appUpdater.updatePhase}
            updateError={appUpdater.updateError}
            offlineReady={appUpdater.offlineReady}
            updateCheckState={appUpdater.checkState}
            lastCheckedAt={appUpdater.lastCheckedAt}
            isInstallable={appUpdater.isInstallable}
            isInstalled={appUpdater.isInstalled}
            isIOS={appUpdater.isIOS}
            onCheckForUpdates={() => appUpdater.checkForUpdates(undefined, true)}
            onApplyUpdate={appUpdater.applyUpdate}
            onInstallApp={appUpdater.installApp}
            onOpenSyncSettings={() => openWorkspace('sync-settings')}
            onSyncAllQueued={syncAllQueued}
            onStartDemoSync={handleStartDemoSync}
            onSignInGoogle={() => handleSignInGoogle(true)}
            onAuthorizeDrive={() => handleSignInGoogle(true)}
            isSigningInGoogle={isSigningInGoogle}
            authError={authError}
            onOpenCapture={() => handleStartNewScanBatch('single')}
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
            activeBatchName={scanBatches.find((b) => b.id === activeBatchId)?.name ?? null}
            retakeTargetPage={
              retakeTargetPageId
                ? pages.find((p) => p.id === retakeTargetPageId) ?? null
                : null
            }
            captureMode={captureMode}
            onChangeMode={setCaptureMode}
            onAddImage={handleAddImage}
            onStartNewBatch={() => handleStartNewScanBatch(captureMode)}
            onStartRetakePage={(id) => handleStartRetakePage(id)}
            onCancelRetake={() => {
              setRetakeTargetPageId(null);
              retakeTargetPageIdRef.current = null;
              openWorkspace(retakeReturnView);
            }}
            onRetakeCompleted={() => openWorkspace(retakeReturnView)}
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
            onSelectIdPreset={(w, h) => {
              setCardConfig((prev) => {
                const pos = getPresetPositions('vertical', w, h, prev.scalePercent);
                const nextCfg = {
                  ...prev,
                  cardWidthMm: w,
                  cardHeightMm: h,
                  layout: 'vertical' as const,
                  ...pos,
                };
                cardConfigRef.current = nextCfg;
                return nextCfg;
              });
            }}
            onNavigateOcr={(mode) => {
              setOcrOutputMode(mode);
              openWorkspace('ocr');
            }}
            onOpenTools={() => openWorkspace('tools')}
            onCloseCamera={() => {
              setRetakeTargetPageId(null);
              retakeTargetPageIdRef.current = null;
              openWorkspace(lastMainTab);
            }}
            onLoadSampleIdPair={handleLoadSampleIdPair}
          />
        )}

        {activeView === 'batch-review' && (
          <BatchReviewView
            lang={lang}
            pages={pages}
            activePageId={activePage?.id ?? null}
            activeBatchName={scanBatches.find((b) => b.id === activeBatchId)?.name ?? null}
            preferCardNext={batchPreferCardNext}
            canUndo={Boolean(activePage && (undoCounts[activePage.id] ?? 0) > 0)}
            onSelectPage={setActivePageId}
            onUpdatePage={handleUpdatePage}
            onRotatePage={handleRotatePage}
            onUndoPage={handleUndoPage}
            onResetPageToAuto={handleResetPageToAuto}
            onSmartEnhancePage={handleSmartEnhancePage}
            onRecordSnapshot={recordPageSnapshot}
            onDeletePage={handleDeletePage}
            onMovePage={handleMovePage}
            onReorderPage={handleReorderPage}
            onApplyFilterToAll={handleApplyFilterToAll}
            onApplyEnhancementsToAll={handleApplyEnhancementsToAll}
            onRenameActiveBatch={
              activeBatchId
                ? (newName) => handleRenameScanBatch(activeBatchId, newName)
                : undefined
            }
            onSaveBatchToArchive={() => {
              flushCurrentBatchToStorage();
              showNotice(
                isRtl
                  ? 'تم حفظ المجموعة في مجلدها داخل تبويب الملفات'
                  : 'Folder saved inside Files archive'
              );
              openWorkspace('files');
            }}
            onBackToFiles={() => {
              flushCurrentBatchToStorage();
              openWorkspace('files');
            }}
            onAppendPhotos={async (files) => {
              await handleImportPhotosFromHomeOrTools(files, {
                targetBatchId: activeBatchId ?? undefined,
              });
            }}
            onShareFolderPdf={async (selectedIds) => {
              const targetPages =
                selectedIds && selectedIds.length > 0
                  ? pages.filter((p) => selectedIds.includes(p.id))
                  : pages;
              if (targetPages.length === 0) return;
              const batchTitle =
                scanBatches.find((b) => b.id === activeBatchId)?.name || 'iscan';
              const cardInfo = resolveCardPairPages(targetPages, cardConfig);
              const pdfRes =
                targetPages.length >= 2 && cardInfo.hasCardPair
                  ? await generatePdfBlob(targetPages, cardInfo.effectiveConfig, 'card-a4', 'medium')
                  : await generatePdfFromImages(
                      targetPages.map((p) => p.processedDataUrl),
                      'medium'
                    );
              setShareSheetTarget({
                blob: pdfRes.blob,
                filename: `${batchTitle}.pdf`,
                title: batchTitle,
                sizeBytes: pdfRes.blob.size,
                format: 'pdf',
              });
            }}
            onStartRetakePage={(pageId) => handleStartRetakePage(pageId)}
            onReplacePageFromFile={handleReplacePageFromFile}
            onPrintBatch={(selectedIds) => triggerPrint('pages', selectedIds)}
            onApproveAllAndContinue={(target) => {
              if (target === 'export') {
                const { hasCardPair } = resolveCardPairPages(pagesRef.current, cardConfigRef.current);
                setExportSource(hasCardPair ? 'card-a4' : 'pages');
                openWorkspace('export');
              } else if (target === 'card-a4') {
                openWorkspace('card-a4');
              } else if (target === 'word') {
                setOcrOutputMode('word');
                openWorkspace('ocr');
              } else if (target === 'excel') {
                setOcrOutputMode('excel');
                openWorkspace('ocr');
              } else if (target === 'signature') {
                setEditorSubTabIntent('signature');
                openWorkspace('edit');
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
            activeBatchName={scanBatches.find((b) => b.id === activeBatchId)?.name ?? null}
            canUndo={Boolean(activePage && (undoCounts[activePage.id] ?? 0) > 0)}
            requestedSubTab={editorSubTabIntent}
            requestedRetouchTool={editorRetouchIntent}
            onClearEditorIntent={() => {
              setEditorSubTabIntent(null);
              setEditorRetouchIntent(null);
            }}
            onSelectPage={setActivePageId}
            onUpdatePage={handleUpdatePage}
            onRotatePage={handleRotatePage}
            onUndoPage={handleUndoPage}
            onResetPageToAuto={handleResetPageToAuto}
            onSmartEnhancePage={handleSmartEnhancePage}
            onRecordSnapshot={recordPageSnapshot}
            onAssignCardRole={handleAssignCardRole}
            onApplyEnhancementsToAll={handleApplyEnhancementsToAll}
            onRenameActiveBatch={
              activeBatchId
                ? (newName) => handleRenameScanBatch(activeBatchId, newName)
                : undefined
            }
            onStartRetakePage={(pageId) => handleStartRetakePage(pageId)}
            onReplacePageFromFile={handleReplacePageFromFile}
            onPrintPages={() => triggerPrint('pages')}
            onGoCapture={() => openWorkspace('capture')}
            onGoCardA4={() => openWorkspace('card-a4')}
            onGoExport={() => {
              const { hasCardPair } = resolveCardPairPages(pagesRef.current, cardConfigRef.current);
              setExportSource(hasCardPair ? 'card-a4' : 'pages');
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
            onScanWithCamera={() => {
              setCaptureMode('id-card');
              openWorkspace('capture');
            }}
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
            onOpenShareSheet={(payload) => setShareSheetTarget(payload)}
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
            onImportPhotos={handleImportPhotosFromHomeOrTools}
            onOpenBatchReview={
              pages.length > 0 ? () => openWorkspace('batch-review') : undefined
            }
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
            scanBatches={scanBatches}
            folders={folders}
            isSyncingQueue={isSyncingQueue}
            isRefreshingCloud={isRefreshingCloud}
            isSigningInGoogle={isSigningInGoogle}
            authError={authError}
            onUpdateSettings={(updater) => {
              setAuthError(null);
              updateSyncSettings(updater);
            }}
            onSignInGoogle={() => handleSignInGoogle(true)}
            onAuthorizeDrive={() => handleSignInGoogle(true)}
            onStartDemoSync={handleStartDemoSync}
            onSignOut={handleSignOut}
            onUploadSingleDoc={uploadSingleDoc}
            onSyncScanBatch={syncSingleScanBatch}
            onSyncAllQueued={syncAllQueued}
            onRefreshCloud={() => pullCloudSyncedDocs(true)}
            onDownloadDoc={(doc) => handleProtectedDocAction(doc, 'download')}
            onPrintDoc={handlePrintSavedDoc}
            onEditDoc={handleEditSavedDoc}
            onMakeDocCloudOnly={handleMakeDocCloudOnly}
            onKeepDocLocally={handleKeepDocLocally}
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
        <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] end-3.5 sm:end-5 z-40 lg:hidden pointer-events-auto no-print">
          <span className="absolute inset-0 rounded-full bg-teal-400 animate-pulse-ring pointer-events-none" />
          <button
            type="button"
            onClick={() => handleStartNewScanBatch('single')}
            aria-label={isRtl ? 'التقاط بالكاميرا' : 'Open Camera Scanner'}
            className="relative w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-gradient-to-br from-teal-500 via-teal-600 to-teal-800 hover:brightness-115 active:scale-90 text-white shadow-xl shadow-teal-950/35 ring-2 ring-white/90 flex items-center justify-center transition-all duration-300 cursor-pointer group hover:scale-105"
          >
            <Camera className="w-6 h-6 transition-transform duration-300 group-hover:scale-115 group-hover:rotate-[-8deg] group-active:scale-95" />
          </button>
        </div>
      )}

      {/* Mobile Bottom Tab Navigation (4 Primary Tabs: Home, Files, Tools, Me) */}
      <nav className="fixed bottom-0 inset-x-0 z-40 lg:hidden bg-white/95 backdrop-blur-xl border-t border-slate-200 shadow-[0_-4px_20px_-6px_rgba(11,37,60,0.08)] pb-safe no-print">
        <div className="grid grid-cols-4 min-h-[58px] py-1 items-center px-1.5 sm:px-2 gap-1">
          {mainNavItems.map((item) => {
            const Icon = item.icon;
            const active = currentHighlightedTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => openWorkspace(item.id)}
                className={`min-h-[44px] rounded-2xl flex flex-col items-center justify-center gap-0.5 px-1 transition-all duration-200 cursor-pointer group active:scale-95 ${
                  active
                    ? 'text-teal-950 bg-teal-100/85 ring-1 ring-teal-300/70 font-black'
                    : 'text-slate-600 hover:text-slate-950 font-semibold'
                }`}
              >
                <Icon
                  className={`w-5 h-5 shrink-0 transition-transform duration-300 ease-out ${
                    active
                      ? 'scale-115 -translate-y-0.5'
                      : 'group-hover:scale-115 group-hover:-translate-y-0.5'
                  }`}
                  strokeWidth={active ? 2.4 : 1.9}
                />
                <span className="text-[10px] tracking-tight whitespace-nowrap truncate max-w-full">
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
          savedPdfs={savedDocs.filter((d) => d.format === 'pdf' && d.blob.size > 0)}
          scanBatches={scanBatches}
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
            flushCurrentBatchToStorage();
            activeBatchIdRef.current = null;
            setActiveBatchId(null);
            pagesRef.current = [];
            setPages([]);
            setActivePageId(null);
            let firstId: string | null = null;
            for (let i = 0; i < dataUrls.length; i++) {
              const added = await handleAddImage(dataUrls[i], {
                autoCorners: true,
                title: `${baseTitle} - ${i + 1}`,
                batchName: baseTitle,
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

      {/* Print Preview & Selective Printer Modal */}
      {printModalData && (
        <PrintPreviewModal
          lang={lang}
          title={printModalData.title}
          pages={printModalData.pages}
          initialSelectedIds={printModalData.initialSelectedIds}
          isCardA4={printModalData.isCardA4}
          cardConfig={printCardConfig}
          cardFrontUrl={printCardFrontUrl}
          cardBackUrl={printCardBackUrl}
          onSyncPrintOverride={syncPrintOverride}
          onClose={() => {
            setPrintModalData(null);
            setPrintOverrideImages(null);
          }}
        />
      )}

      {/* One-Tap WhatsApp & Social Quick Share Sheet */}
      <ShareSheetModal
        lang={lang}
        payload={shareSheetTarget}
        onClose={() => setShareSheetTarget(null)}
        onFeedback={(msg) => showNotice(msg)}
      />

      {/* Dedicated Hidden Print Layout (100% A4 Exact Millimeters) */}
      <div className="hidden print-only">
        {printSource === 'card-a4' ? (
          <div
            className="print-page relative bg-white"
            style={{ width: `${A4_WIDTH_MM}mm`, height: `${A4_HEIGHT_MM}mm`, display: 'block' }}
          >
            {printCardFrontUrl && (
              <img
                src={printCardFrontUrl}
                alt="Card Front"
                style={{
                  position: 'absolute',
                  left: `${printCardConfig.frontPos.xMm}mm`,
                  top: `${printCardConfig.frontPos.yMm}mm`,
                  width: `${printCardConfig.cardWidthMm * printCardScale}mm`,
                  height: `${printCardConfig.cardHeightMm * printCardScale}mm`,
                  border: printCardConfig.showCutGuides ? '0.3mm dashed #64748b' : 'none',
                  objectFit: 'fill',
                }}
              />
            )}
            {printCardBackUrl && (
              <img
                src={printCardBackUrl}
                alt="Card Back"
                style={{
                  position: 'absolute',
                  left: `${printCardConfig.backPos.xMm}mm`,
                  top: `${printCardConfig.backPos.yMm}mm`,
                  width: `${printCardConfig.cardWidthMm * printCardScale}mm`,
                  height: `${printCardConfig.cardHeightMm * printCardScale}mm`,
                  border: printCardConfig.showCutGuides ? '0.3mm dashed #64748b' : 'none',
                  objectFit: 'fill',
                }}
              />
            )}
          </div>
        ) : printSource === 'custom' && printOverrideImages && printOverrideImages.length > 0 ? (
          printOverrideImages.map((item, idx) => (
            <div key={`${item.title}-${idx}`} className="print-page bg-white">
              <img
                src={item.url}
                alt={item.title}
                style={{ maxWidth: '196mm', maxHeight: '282mm', objectFit: 'contain' }}
              />
            </div>
          ))
        ) : (
          pages.map((p) => (
            <div key={p.id} className="print-page bg-white">
              <img
                src={p.processedDataUrl}
                alt={p.title}
                style={{ maxWidth: '196mm', maxHeight: '282mm', objectFit: 'contain' }}
              />
            </div>
          ))
        )}
      </div>
    </div>
  );
}
