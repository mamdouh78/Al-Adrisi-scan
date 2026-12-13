import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  Cloud,
  CloudOff,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  HardDrive,
  Loader2,
  Minimize2,
  Printer,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  DriveFolderOption,
  FIREBASE_AUTHORIZED_DOMAINS_URL,
  formatSyncedName,
  GOOGLE_OAUTH_CONSENT_URL,
  listDriveFolders,
} from '../utils/googleDriveSync';
import { openExternalUrl } from '../utils/nativeBridge';
import {
  CompressionLevel,
  DocumentFolder,
  GoogleUserProfile,
  Language,
  SavedDocumentRecord,
  ScanBatchFolder,
  SyncSettings,
} from '../types';
import { TranslationSchema } from '../i18n/translations';
import { formatBytes, triggerBlobDownload } from '../utils/exportUtils';

interface SyncSettingsViewProps {
  lang: Language;
  t: TranslationSchema['sync'];
  user: GoogleUserProfile | null;
  settings: SyncSettings;
  isOnline: boolean;
  savedDocs: SavedDocumentRecord[];
  scanBatches?: ScanBatchFolder[];
  folders?: DocumentFolder[];
  isSyncingQueue: boolean;
  isRefreshingCloud?: boolean;
  isSigningInGoogle?: boolean;
  authError: string | null;
  onUpdateSettings: (updater: (prev: SyncSettings) => SyncSettings) => void;
  onSignInGoogle: () => Promise<void>;
  onAuthorizeDrive?: () => Promise<void>;
  onStartDemoSync: () => Promise<void>;
  onSignOut: () => void;
  onUploadSingleDoc: (docId: string) => Promise<void>;
  onSyncScanBatch?: (batchId: string) => Promise<void>;
  onSyncAllQueued: () => Promise<void>;
  onRefreshCloud?: () => Promise<void>;
  onDownloadDoc?: (doc: SavedDocumentRecord) => void;
  onPrintDoc?: (doc: SavedDocumentRecord) => Promise<void>;
  onEditDoc?: (doc: SavedDocumentRecord) => Promise<void>;
  onMakeDocCloudOnly?: (docId: string) => Promise<void>;
  onKeepDocLocally?: (doc: SavedDocumentRecord) => Promise<void>;
  onRecompressDoc: (docId: string, level: CompressionLevel) => Promise<void>;
  onDeleteDoc: (docId: string, scope?: 'everywhere' | 'local-only') => Promise<void>;
}

export const SyncSettingsView: React.FC<SyncSettingsViewProps> = ({
  lang,
  t,
  user,
  settings,
  isOnline,
  savedDocs,
  scanBatches = [],
  folders = [],
  isSyncingQueue,
  isRefreshingCloud = false,
  isSigningInGoogle = false,
  authError,
  onUpdateSettings,
  onSignInGoogle,
  onAuthorizeDrive,
  onStartDemoSync,
  onSignOut,
  onUploadSingleDoc,
  onSyncScanBatch,
  onSyncAllQueued,
  onRefreshCloud,
  onDownloadDoc,
  onPrintDoc,
  onEditDoc,
  onMakeDocCloudOnly,
  onKeepDocLocally,
  onRecompressDoc,
  onDeleteDoc,
}) => {
  const [clientIdDraft, setClientIdDraft] = useState(settings.googleClientId);
  const [folderNameDraft, setFolderNameDraft] = useState(
    settings.driveFolderName || 'Al-Idrisi-Scan'
  );
  const [driveFolders, setDriveFolders] = useState<DriveFolderOption[]>([]);
  const [loadingDriveFolders, setLoadingDriveFolders] = useState(false);
  const [driveFoldersError, setDriveFoldersError] = useState<string | null>(null);
  const [savedFolderFlash, setSavedFolderFlash] = useState(false);
  const [syncingBatchId, setSyncingBatchId] = useState<string | null>(null);
  const [savedConfigFlash, setSavedConfigFlash] = useState(false);
  const [copiedOrigin, setCopiedOrigin] = useState(false);
  const [recompressingId, setRecompressingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';

  const effectiveOnline = isOnline && !settings.simulatedOffline;
  const appendSyncEnabled = settings.appendSyncSuffix !== false;
  const syncScanFoldersEnabled = settings.syncScanFolders !== false;
  const nonEmptyBatches = scanBatches.filter((b) => b.pages.length > 0);
  const queuedBatchesCount = syncScanFoldersEnabled
    ? nonEmptyBatches.filter((b) => b.syncStatus !== 'synced' || !b.driveFileId).length
    : 0;
  const queuedDocsCount = savedDocs.filter(
    (d) => d.syncStatus === 'queued' || d.syncStatus === 'error' || d.syncStatus === 'local'
  ).length;
  const queuedCount = queuedDocsCount + queuedBatchesCount;

  const handleLoadDriveFolders = async () => {
    setLoadingDriveFolders(true);
    setDriveFoldersError(null);
    try {
      const list = await listDriveFolders();
      setDriveFolders(list);
      if (list.length === 0) {
        setDriveFoldersError(
          lang === 'ar'
            ? 'لا توجد مجلدات ظاهرة في Drive حتى الآن — سيتم إنشاء المجلد المختار تلقائياً عند أول مزامنة.'
            : 'No existing folders found yet — the configured folder will be created on first sync.'
        );
      }
    } catch (err) {
      setDriveFoldersError(
        err instanceof Error
          ? err.message
          : lang === 'ar'
            ? 'تعذر جلب مجلدات Google Drive.'
            : 'Failed to list Google Drive folders.'
      );
    } finally {
      setLoadingDriveFolders(false);
    }
  };

  const handleApplyDriveFolderName = () => {
    const clean = (folderNameDraft || 'Al-Idrisi-Scan').trim() || 'Al-Idrisi-Scan';
    const formatted = formatSyncedName(clean, {
      isFile: false,
      appendSync: appendSyncEnabled,
    });
    setFolderNameDraft(formatted);
    onUpdateSettings((prev) => ({
      ...prev,
      driveFolderName: formatted,
      driveFolderId: prev.driveFolderName === formatted ? prev.driveFolderId : undefined,
    }));
    setSavedFolderFlash(true);
    setTimeout(() => setSavedFolderFlash(false), 2200);
  };

  const handleSaveClientId = () => {
    onUpdateSettings((prev) => ({
      ...prev,
      googleClientId: clientIdDraft.trim(),
    }));
    setSavedConfigFlash(true);
    setTimeout(() => setSavedConfigFlash(false), 2200);
  };

  const handleRecompress = async (docId: string, level: CompressionLevel) => {
    setRecompressingId(docId);
    try {
      await onRecompressDoc(docId, level);
    } finally {
      setRecompressingId(null);
    }
  };

  const renderStatusText = (doc: SavedDocumentRecord) => {
    switch (doc.syncStatus) {
      case 'synced':
        return (
          <span className="inline-flex items-center gap-1 text-teal-700 font-medium">
            <Check className="w-3.5 h-3.5" />
            <span>{t.statusSynced}</span>
          </span>
        );
      case 'syncing':
        return (
          <span className="inline-flex items-center gap-1 text-sky-700 font-medium">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>{t.statusSyncing}</span>
          </span>
        );
      case 'queued':
        return (
          <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
            <CloudUpload className="w-3.5 h-3.5" />
            <span>{t.statusQueued}</span>
          </span>
        );
      case 'error':
        return (
          <span className="inline-flex items-center gap-1 text-rose-700 font-medium">
            <AlertCircle className="w-3.5 h-3.5" />
            <span>{t.statusError}</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 text-slate-600 font-medium">
            <CloudOff className="w-3.5 h-3.5" />
            <span>{t.statusLocal}</span>
          </span>
        );
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left Column: Google Account Connection & Sync Settings */}
      <div className="lg:col-span-5 space-y-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                {t.sectionGoogleTitle}
              </h2>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                {t.sectionGoogleSubtitle}
              </p>
            </div>
            <div className="shrink-0 text-xs font-medium flex items-center gap-1.5 pt-0.5">
              {effectiveOnline ? (
                <span className="text-teal-700 flex items-center gap-1">
                  <Wifi className="w-4 h-4" />
                  <span className="hidden sm:inline">{t.networkOnline}</span>
                </span>
              ) : (
                <span className="text-amber-700 flex items-center gap-1">
                  <WifiOff className="w-4 h-4" />
                  <span className="hidden sm:inline">{t.networkOffline}</span>
                </span>
              )}
            </div>
          </div>

          {/* Connected Profile OR Sign-In Buttons */}
          {user ? (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center gap-3">
                {user.picture ? (
                  <img
                    src={user.picture}
                    alt={user.name}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-full object-cover border-2 border-teal-600 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-teal-700 text-white font-bold flex items-center justify-center shrink-0 text-sm">
                    {user.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm sm:text-base font-extrabold text-slate-900 truncate" dir="auto">
                    {user.name}
                  </p>
                  <p className="text-xs text-slate-600 truncate font-mono-num" dir="ltr">
                    {user.email}
                  </p>
                  <p className="text-[11px] text-teal-700 font-semibold mt-0.5">
                    {user.isDemo
                      ? `${t.connectedAs} · ${t.demoTag}`
                      : user.driveAuthorized
                        ? lang === 'ar'
                          ? 'حساب Google موثّق · تصريح Drive مفعّل'
                          : 'Google Account & Drive Authorized'
                        : lang === 'ar'
                          ? 'حساب Google مسجّل · يلزم تأكيد تصريح Drive للرفع'
                          : 'Google Signed In · Drive authorization needed for upload'}
                  </p>
                </div>
              </div>

              {!user.isDemo && !user.driveAuthorized && (
                <button
                  type="button"
                  disabled={isSigningInGoogle}
                  onClick={() => void (onAuthorizeDrive ?? onSignInGoogle)()}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {isSigningInGoogle ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CloudUpload className="w-4 h-4" />
                  )}
                  <span>
                    {lang === 'ar'
                      ? 'منح / تجديد تصريح Google Drive للرفع'
                      : 'Authorize Google Drive Upload'}
                  </span>
                </button>
              )}

              <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-600 flex items-center gap-1.5 truncate">
                  <FolderOpen className="w-4 h-4 text-teal-700 shrink-0" />
                  <span className="truncate">
                    {formatSyncedName(settings.driveFolderName || 'Al-Idrisi-Scan', {
                      isFile: false,
                      appendSync: appendSyncEnabled,
                    })}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="min-h-[36px] px-3 py-1 rounded-lg border border-slate-300 hover:bg-white text-slate-700 font-medium shrink-0 transition-colors cursor-pointer"
                >
                  {t.signOut}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {/* Official Google Sign-In Button Styling */}
              <button
                type="button"
                disabled={isSigningInGoogle}
                onClick={onSignInGoogle}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 disabled:opacity-60 border border-slate-300 text-slate-800 text-sm font-semibold flex items-center justify-center gap-3 shadow-xs transition-colors cursor-pointer"
              >
                {isSigningInGoogle ? (
                  <Loader2 className="w-5 h-5 animate-spin text-teal-700 shrink-0" />
                ) : (
                  <svg className="w-5 h-5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                )}
                <span>
                  {isSigningInGoogle
                    ? lang === 'ar'
                      ? 'جاري فتح تصريح Google...'
                      : 'Connecting to Google...'
                    : t.signInGoogle}
                </span>
              </button>

              <button
                type="button"
                onClick={onStartDemoSync}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Cloud className="w-4 h-4" />
                <span>{t.startDemoSync}</span>
              </button>
            </div>
          )}

          {authError && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{authError}</span>
              </div>
              {(authError.includes('منبثقة') ||
                authError.includes('إطار المعاينة') ||
                /popup|iframe/i.test(authError)) &&
                typeof window !== 'undefined' &&
                window.self !== window.top && (
                  <div className="pt-2 border-t border-amber-200/80">
                    <a
                      href={window.location.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-teal-700 hover:bg-teal-600 text-white text-[11px] font-bold inline-flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>
                        {lang === 'ar'
                          ? 'فتح التطبيق في نافذة مستقلة لتسجيل الدخول'
                          : 'Open in New Tab to Sign In'}
                      </span>
                    </a>
                  </div>
                )}
              {(authError.includes('403') || /access_denied/i.test(authError)) && (
                <div className="pt-2 border-t border-amber-200/80 space-y-2">
                  <p className="text-[11px] text-amber-900 leading-relaxed">
                    {lang === 'ar'
                      ? 'لحل الخطأ 403: افتح شاشة موافقة OAuth لمشروع iscan-517510 واضغط Publish App أو أضف بريدك في Test users، أو أدخل Client ID خاص بك في الإعدادات المتقدمة بالأسفل.'
                      : 'To fix 403 access_denied: open Google Cloud OAuth Consent Screen for iscan-517510 and click Publish App or add your Gmail under Test users.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => openExternalUrl(GOOGLE_OAUTH_CONSENT_URL)}
                    className="min-h-[34px] px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'ar'
                        ? 'فتح شاشة موافقة OAuth (Publish App / Test users)'
                        : 'Open OAuth Consent Screen'}
                    </span>
                  </button>
                </div>
              )}
              {(/authorized\s*domains|unauthorized/i.test(authError) ||
                authError.includes('نطاق الموقع')) && (
                <div className="pt-2 border-t border-amber-200/80 space-y-2">
                  <p className="text-[11px] text-amber-900 leading-relaxed">
                    {lang === 'ar'
                      ? 'للسماح بتسجيل الدخول من داخل التطبيق: انسخ النطاق التالي وأضفه في Authentication ← Settings ← Authorized domains داخل Firebase:'
                      : 'To allow sign-in from the app: copy this domain and add it under Authentication → Settings → Authorized domains in Firebase:'}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <code
                      dir="ltr"
                      className="px-2 py-1 rounded-lg bg-white border border-amber-300 text-[11px] font-mono-num text-slate-800"
                    >
                      {(typeof window !== 'undefined' && window.location?.hostname) || 'localhost'}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        const host =
                          (typeof window !== 'undefined' && window.location?.hostname) || 'localhost';
                        void navigator.clipboard?.writeText(host);
                        setCopiedOrigin(true);
                        setTimeout(() => setCopiedOrigin(false), 1800);
                      }}
                      className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white hover:bg-amber-100 border border-amber-300 text-amber-950 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      {copiedOrigin ? (
                        <Check className="w-3.5 h-3.5 text-teal-700" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {copiedOrigin
                          ? lang === 'ar'
                            ? 'تم النسخ'
                            : 'Copied'
                          : lang === 'ar'
                            ? 'نسخ النطاق'
                            : 'Copy Domain'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openExternalUrl(FIREBASE_AUTHORIZED_DOMAINS_URL)}
                      className="min-h-[32px] px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>
                        {lang === 'ar' ? 'فتح إعدادات Firebase' : 'Open Firebase Settings'}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Sync Behavior Toggles */}
          <div className="space-y-2.5 pt-2 border-t border-slate-100">
            <label className="flex items-start justify-between gap-3 p-3 rounded-xl border border-slate-200 cursor-pointer">
              <div className="space-y-0.5">
                <span className="block text-sm font-semibold text-slate-900">
                  {t.autoSyncLabel}
                </span>
                <span className="block text-xs text-slate-500 leading-relaxed">
                  {settings.autoSync ? t.autoSyncDesc : t.manualSyncDesc}
                </span>
              </div>
              <input
                type="checkbox"
                checked={settings.autoSync}
                onChange={(e) =>
                  onUpdateSettings((prev) => ({ ...prev, autoSync: e.target.checked }))
                }
                className="w-5 h-5 mt-0.5 accent-teal-700 cursor-pointer shrink-0"
              />
            </label>

            {/* Sync Storage Policy: Keep original locally vs Cloud-only */}
            <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
              <div className="space-y-0.5">
                <span className="block text-sm font-semibold text-slate-900">
                  {lang === 'ar'
                    ? 'بعد المزامنة: مصير النسخة على الجهاز'
                    : 'After Sync: Local Device Copy Policy'}
                </span>
                <span className="block text-[11px] text-slate-500 leading-relaxed">
                  {lang === 'ar'
                    ? 'النصيحة الأصح: الاحتفاظ بالأصل على الجهاز لضمان الفتح والطباعة بدون إنترنت، مع إمكانية تحويل أي ملف إلى "سحابي فقط" لتوفير المساحة.'
                    : 'Recommended: Keep original locally for offline access & printing, or offload any synced file to cloud-only anytime.'}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings((prev) => ({ ...prev, keepLocalAfterSync: true }))
                  }
                  className={`p-2.5 rounded-xl border text-start transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                    settings.keepLocalAfterSync !== false
                      ? 'border-teal-700 bg-teal-50 text-teal-950'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <HardDrive className="w-4 h-4 text-teal-700 shrink-0" />
                    <div className="min-w-0">
                      <span className="block text-xs font-bold">
                        {lang === 'ar'
                          ? 'الاحتفاظ بالأصل على الجهاز + السحابة (موصى به)'
                          : 'Keep original on device + cloud (Recommended)'}
                      </span>
                      <span className="block text-[10px] text-slate-500">
                        {lang === 'ar'
                          ? 'يعمل أوفلاين ويحميك من انقطاع الإنترنت'
                          : 'Works offline and protects against connection loss'}
                      </span>
                    </div>
                  </div>
                  {settings.keepLocalAfterSync !== false && (
                    <Check className="w-4 h-4 text-teal-700 shrink-0" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings((prev) => ({ ...prev, keepLocalAfterSync: false }))
                  }
                  className={`p-2.5 rounded-xl border text-start transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                    settings.keepLocalAfterSync === false
                      ? 'border-sky-700 bg-sky-50 text-sky-950'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Cloud className="w-4 h-4 text-sky-600 shrink-0" />
                    <div className="min-w-0">
                      <span className="block text-xs font-bold">
                        {lang === 'ar'
                          ? 'حذف النسخة من الجهاز بعد الرفع (سحابي فقط)'
                          : 'Remove from device after sync (Cloud-only)'}
                      </span>
                      <span className="block text-[10px] text-slate-500">
                        {lang === 'ar'
                          ? 'يوفر مساحة الجهاز وتُحمّل الملفات عند الطلب'
                          : 'Saves device storage and downloads on demand'}
                      </span>
                    </div>
                  </div>
                  {settings.keepLocalAfterSync === false && (
                    <Check className="w-4 h-4 text-sky-700 shrink-0" />
                  )}
                </button>
              </div>
            </div>

            {/* Folder Sync & Sync Naming Options */}
            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
              <div className="space-y-0.5">
                <span className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <Folder className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>
                    {lang === 'ar'
                      ? 'خيارات المجلد واسم المزامنة (Sync)'
                      : 'Folder Options & Sync Naming'}
                  </span>
                </span>
                <span className="block text-[11px] text-slate-500 leading-relaxed">
                  {lang === 'ar'
                    ? 'اختر مجلد Google Drive والمجلد المحلي الافتراضي وأضف كلمة Sync تلقائياً لنهاية أسماء الملفات والمجلدات المزامنة.'
                    : 'Choose your Google Drive folder, default local folder, and append "Sync" to synced file and folder names.'}
                </span>
              </div>

              <label className="flex items-start justify-between gap-3 p-2.5 rounded-xl bg-white border border-slate-200 cursor-pointer">
                <div className="space-y-0.5">
                  <span className="block text-xs font-bold text-slate-900">
                    {lang === 'ar'
                      ? 'إضافة كلمة Sync في آخر اسم الملف والمجلد'
                      : 'Append "Sync" to synced file & folder names'}
                  </span>
                  <span className="block text-[10px] text-slate-500">
                    {lang === 'ar'
                      ? 'مثال: مستند.pdf ← مستند Sync.pdf · مجلد ← مجلد Sync'
                      : 'Example: report.pdf → report Sync.pdf'}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={appendSyncEnabled}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    onUpdateSettings((prev) => ({
                      ...prev,
                      appendSyncSuffix: checked,
                      driveFolderName: formatSyncedName(
                        prev.driveFolderName || 'Al-Idrisi-Scan',
                        { isFile: false, appendSync: checked }
                      ),
                    }));
                  }}
                  className="w-5 h-5 mt-0.5 accent-teal-700 cursor-pointer shrink-0"
                />
              </label>

              <label className="flex items-start justify-between gap-3 p-2.5 rounded-xl bg-white border border-slate-200 cursor-pointer">
                <div className="space-y-0.5">
                  <span className="block text-xs font-bold text-slate-900">
                    {lang === 'ar'
                      ? 'مزامنة مجلدات المسح (Scan Folders) بالكامل'
                      : 'Two-Way Sync Scan Folders Across Devices'}
                  </span>
                  <span className="block text-[10px] text-slate-500">
                    {lang === 'ar'
                      ? 'ينقل صفحات المسح والمستندات للكمبيوتر والموبايل مع إمكانية التعديل والطباعة الكاملة.'
                      : 'Syncs multi-page scan folders for full page editing & printing on any device.'}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={syncScanFoldersEnabled}
                  onChange={(e) =>
                    onUpdateSettings((prev) => ({
                      ...prev,
                      syncScanFolders: e.target.checked,
                    }))
                  }
                  className="w-5 h-5 mt-0.5 accent-teal-700 cursor-pointer shrink-0"
                />
              </label>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold text-slate-800">
                  {lang === 'ar'
                    ? 'مجلد المزامنة على Google Drive'
                    : 'Google Drive Target Folder'}
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={folderNameDraft}
                    onChange={(e) => setFolderNameDraft(e.target.value)}
                    placeholder={lang === 'ar' ? 'اسم المجلد في Drive...' : 'Drive folder name...'}
                    className="flex-1 min-h-[38px] px-3 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:border-teal-600"
                  />
                  <button
                    type="button"
                    onClick={handleApplyDriveFolderName}
                    className="min-h-[38px] px-3 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-bold shrink-0 cursor-pointer"
                  >
                    {savedFolderFlash
                      ? lang === 'ar'
                        ? 'تم الحفظ'
                        : 'Saved'
                      : lang === 'ar'
                        ? 'تطبيق'
                        : 'Apply'}
                  </button>
                </div>

                {user && !user.isDemo && effectiveOnline && (
                  <div className="space-y-1.5 pt-1">
                    <button
                      type="button"
                      disabled={loadingDriveFolders}
                      onClick={() => void handleLoadDriveFolders()}
                      className="w-full min-h-[36px] px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {loadingDriveFolders ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-700" />
                      ) : (
                        <FolderOpen className="w-3.5 h-3.5 text-teal-700" />
                      )}
                      <span>
                        {lang === 'ar'
                          ? 'اختيار مجلد موجود من Google Drive'
                          : 'Pick Existing Google Drive Folder'}
                      </span>
                    </button>

                    {driveFolders.length > 0 && (
                      <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                        {driveFolders.map((df) => {
                          const isCurrent = settings.driveFolderId === df.id;
                          return (
                            <button
                              key={df.id}
                              type="button"
                              onClick={() => {
                                setFolderNameDraft(df.name);
                                onUpdateSettings((prev) => ({
                                  ...prev,
                                  driveFolderId: df.id,
                                  driveFolderName: df.name,
                                }));
                                setSavedFolderFlash(true);
                                setTimeout(() => setSavedFolderFlash(false), 1800);
                              }}
                              className={`w-full px-3 py-2 text-start text-xs flex items-center justify-between gap-2 hover:bg-slate-50 cursor-pointer ${
                                isCurrent ? 'bg-teal-50 font-bold text-teal-900' : 'text-slate-700'
                              }`}
                            >
                              <span className="flex items-center gap-1.5 truncate">
                                <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                <span className="truncate">{df.name}</span>
                              </span>
                              {isCurrent && <Check className="w-3.5 h-3.5 text-teal-700 shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {driveFoldersError && (
                      <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                        {driveFoldersError}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {folders.length > 0 && (
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-slate-800">
                    {lang === 'ar'
                      ? 'المجلد المحلي الافتراضي للملفات القادمة من الأجهزة الأخرى'
                      : 'Default Local Folder for Incoming Synced Files'}
                  </label>
                  <select
                    value={settings.targetLocalFolderId ?? ''}
                    onChange={(e) =>
                      onUpdateSettings((prev) => ({
                        ...prev,
                        targetLocalFolderId: e.target.value || null,
                      }))
                    }
                    className="w-full min-h-[38px] px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-800"
                  >
                    <option value="">
                      {lang === 'ar' ? 'الرئيسية (بدون مجلد محدد)' : 'Root (No folder)'}
                    </option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 cursor-pointer min-h-[48px]">
              <span className="text-xs sm:text-sm font-medium text-slate-800 flex items-center gap-2">
                <WifiOff className="w-4 h-4 text-amber-700 shrink-0" />
                <span>{t.simulateOfflineLabel}</span>
              </span>
              <input
                type="checkbox"
                checked={settings.simulatedOffline}
                onChange={(e) =>
                  onUpdateSettings((prev) => ({
                    ...prev,
                    simulatedOffline: e.target.checked,
                  }))
                }
                className="w-5 h-5 accent-amber-600 cursor-pointer shrink-0"
              />
            </label>
          </div>
        </div>

        {/* Optional Advanced OAuth Configuration Box */}
        <details className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <summary className="text-sm font-bold text-slate-900 cursor-pointer select-none">
            {lang === 'ar'
              ? 'إعدادات OAuth متقدمة (اختياري)'
              : 'Advanced OAuth Settings (Optional)'}
          </summary>

          <div className="space-y-3 pt-3 mt-3 border-t border-slate-100">
            <p className="text-xs text-slate-500 leading-relaxed">{t.clientIdHint}</p>

            <input
              type="text"
              dir="ltr"
              value={clientIdDraft}
              onChange={(e) => setClientIdDraft(e.target.value)}
              placeholder={t.clientIdPlaceholder}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono-num text-slate-900 focus:outline-none focus:border-teal-600"
            />

            <label className="flex items-center justify-between gap-2 text-xs text-slate-700 cursor-pointer py-1">
              <span>{t.demoModeToggle}</span>
              <input
                type="checkbox"
                checked={settings.demoMode}
                onChange={(e) =>
                  onUpdateSettings((prev) => ({ ...prev, demoMode: e.target.checked }))
                }
                className="w-4 h-4 accent-teal-700 cursor-pointer"
              />
            </label>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleSaveClientId}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                {t.saveConfig}
              </button>
              {savedConfigFlash && (
                <span className="text-xs text-teal-700 font-medium flex items-center gap-1">
                  <Check className="w-4 h-4" />
                  <span>{t.configSaved}</span>
                </span>
              )}
            </div>

            {currentOrigin && (
              <div className="pt-2.5 border-t border-slate-100 space-y-1.5">
                <p className="text-[11px] font-semibold text-slate-700">
                  {lang === 'ar'
                    ? 'رابط الموقع المطلوب إضافته في Google Cloud (Authorized JavaScript origins):'
                    : 'Required Origin in Google Cloud (Authorized JavaScript origins):'}
                </p>
                <div className="flex items-center gap-1.5">
                  <code
                    dir="ltr"
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-mono-num text-slate-700 truncate"
                  >
                    {currentOrigin}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(currentOrigin);
                      setCopiedOrigin(true);
                      setTimeout(() => setCopiedOrigin(false), 1800);
                    }}
                    className="min-h-[32px] px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {copiedOrigin ? <Check className="w-3.5 h-3.5 text-teal-700" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedOrigin ? (lang === 'ar' ? 'تم النسخ' : 'Copied') : lang === 'ar' ? 'نسخ' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </details>
      </div>

      {/* Right Column: Offline Archive & Sync Queue */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900">{t.queueTitle}</h2>
            <p className="text-xs text-slate-500 mt-0.5 font-mono-num">
              {t.savedCountLabel(savedDocs.length)} · {t.queuedCountLabel(queuedCount)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {user && !user.isDemo && effectiveOnline && onRefreshCloud && (
              <button
                type="button"
                disabled={isRefreshingCloud}
                onClick={() => void onRefreshCloud()}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer"
              >
                {isRefreshingCloud ? (
                  <Loader2 className="w-4 h-4 animate-spin text-teal-700" />
                ) : (
                  <Cloud className="w-4 h-4 text-sky-600" />
                )}
                <span>{lang === 'ar' ? 'جلب من السحابة' : 'Pull from Cloud'}</span>
              </button>
            )}

            <button
              type="button"
              disabled={isSyncingQueue || queuedCount === 0 || !user || !effectiveOnline}
              onClick={onSyncAllQueued}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-600 disabled:opacity-40 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors"
            >
              {isSyncingQueue ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>{isSyncingQueue ? t.syncingNow : t.syncAllNow}</span>
            </button>
          </div>
        </div>

        {nonEmptyBatches.length > 0 && (
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <FolderOpen className="w-4 h-4 text-teal-700" />
                <span>
                  {lang === 'ar'
                    ? `مجلدات المسح (${nonEmptyBatches.length})`
                    : `Scan Folders (${nonEmptyBatches.length})`}
                </span>
              </span>
              <span className="text-[11px] text-slate-500">
                {lang === 'ar'
                  ? 'مزامنة الصفحات بالكامل للتعديل بين الأجهزة'
                  : 'Full editable page folders'}
              </span>
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto">
              {nonEmptyBatches.map((batch) => {
                const isBatchSynced = batch.syncStatus === 'synced' && Boolean(batch.driveFileId);
                const isBatchSyncing =
                  syncingBatchId === batch.id || batch.syncStatus === 'syncing';
                return (
                  <div
                    key={batch.id}
                    className="p-2.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{batch.name}</p>
                      <p className="text-[11px] text-slate-500 font-mono-num">
                        {batch.pages.length}{' '}
                        {lang === 'ar' ? (batch.pages.length === 1 ? 'صفحة' : 'صفحات') : 'pg'} ·{' '}
                        <span
                          className={
                            isBatchSynced ? 'text-teal-700 font-semibold' : 'text-amber-700'
                          }
                        >
                          {isBatchSynced
                            ? lang === 'ar'
                              ? 'متزامن Sync'
                              : 'Synced'
                            : lang === 'ar'
                              ? 'في انتظار المزامنة'
                              : 'Pending Sync'}
                        </span>
                      </p>
                    </div>
                    {onSyncScanBatch && (
                      <button
                        type="button"
                        disabled={!user || !effectiveOnline || isBatchSyncing}
                        onClick={async () => {
                          setSyncingBatchId(batch.id);
                          try {
                            await onSyncScanBatch(batch.id);
                          } finally {
                            setSyncingBatchId(null);
                          }
                        }}
                        className="min-h-[34px] px-2.5 rounded-lg bg-teal-700 hover:bg-teal-600 disabled:opacity-45 text-white text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        {isBatchSyncing ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CloudUpload className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {isBatchSynced
                            ? lang === 'ar'
                              ? 'تحديث'
                              : 'Re-sync'
                            : lang === 'ar'
                              ? 'مزامنة'
                              : 'Sync'}
                        </span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {savedDocs.length === 0 ? (
          <div className="py-12 px-4 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/70">
            <FolderOpen className="w-9 h-9 text-slate-400 mx-auto mb-2" />
            <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
              {t.emptyArchive}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {savedDocs.map((doc) => {
              const canRecompress =
                doc.format === 'pdf' && doc.pageDataUrls && doc.pageDataUrls.length > 0;
              const isConfirmingDel = confirmDeleteId === doc.id;

              return (
                <div
                  key={doc.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          doc.format === 'pdf'
                            ? 'bg-rose-50 text-rose-700'
                            : doc.format === 'xlsx' || doc.format === 'csv'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-sky-50 text-sky-700'
                        }`}
                      >
                        {doc.format === 'pdf' ? (
                          <FileDown className="w-5 h-5" />
                        ) : doc.format === 'xlsx' || doc.format === 'csv' ? (
                          <FileSpreadsheet className="w-5 h-5" />
                        ) : (
                          <FileText className="w-5 h-5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">{doc.name}</p>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-0.5 font-mono-num">
                          <span>{doc.format.toUpperCase()}</span>
                          <span>·</span>
                          <span>{formatBytes(doc.sizeBytes)}</span>
                          {typeof doc.savingsPercent === 'number' && doc.savingsPercent > 0 && (
                            <>
                              <span>·</span>
                              <span className="text-teal-700 font-semibold">
                                -{doc.savingsPercent}%
                              </span>
                            </>
                          )}
                          <span>·</span>
                          {renderStatusText(doc)}
                          {doc.syncStatus === 'synced' && doc.driveFileId && (
                            <>
                              <span>·</span>
                              <span
                                className={`font-sans font-semibold ${
                                  doc.blob.size > 0 ? 'text-teal-700' : 'text-sky-700'
                                }`}
                              >
                                {doc.blob.size > 0
                                  ? lang === 'ar'
                                    ? 'على الجهاز + السحابة'
                                    : 'Device + Cloud'
                                  : lang === 'ar'
                                    ? 'سحابي فقط'
                                    : 'Cloud-only'}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Action Buttons Row */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {doc.syncStatus !== 'synced' && (
                      <button
                        type="button"
                        disabled={!user || !effectiveOnline || doc.syncStatus === 'syncing'}
                        onClick={() => onUploadSingleDoc(doc.id)}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-600 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                      >
                        <CloudUpload className="w-3.5 h-3.5" />
                        <span>{t.uploadOneTap}</span>
                      </button>
                    )}

                    {doc.format === 'pdf' && onEditDoc && (
                      <button
                        type="button"
                        onClick={() => void onEditDoc(doc)}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-900 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5 text-teal-700" />
                        <span>{lang === 'ar' ? 'تعديل الصفحات' : 'Edit Pages'}</span>
                      </button>
                    )}

                    {doc.format === 'pdf' && onPrintDoc && (
                      <button
                        type="button"
                        onClick={() => void onPrintDoc(doc)}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5 text-teal-700" />
                        <span>{lang === 'ar' ? 'طباعة' : 'Print'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        onDownloadDoc ? onDownloadDoc(doc) : triggerBlobDownload(doc.blob, doc.name)
                      }
                      className="min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{t.downloadBtn}</span>
                    </button>

                    {doc.syncStatus === 'synced' &&
                      doc.driveFileId &&
                      doc.blob.size > 0 &&
                      onMakeDocCloudOnly && (
                        <button
                          type="button"
                          onClick={() => void onMakeDocCloudOnly(doc.id)}
                          className="min-h-[40px] px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-900 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Cloud className="w-3.5 h-3.5 text-sky-600" />
                          <span>{lang === 'ar' ? 'إبقاء سحابي فقط' : 'Cloud-only'}</span>
                        </button>
                      )}

                    {doc.syncStatus === 'synced' &&
                      doc.driveFileId &&
                      doc.blob.size === 0 &&
                      onKeepDocLocally && (
                        <button
                          type="button"
                          onClick={() => void onKeepDocLocally(doc)}
                          className="min-h-[40px] px-3 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-900 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <HardDrive className="w-3.5 h-3.5 text-teal-700" />
                          <span>{lang === 'ar' ? 'حفظ على الجهاز' : 'Save Locally'}</span>
                        </button>
                      )}

                    {canRecompress && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={recompressingId === doc.id}
                          onClick={() => handleRecompress(doc.id, 'high')}
                          className="min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium flex items-center gap-1.5 transition-colors"
                        >
                          {recompressingId === doc.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Minimize2 className="w-3.5 h-3.5 text-teal-700" />
                          )}
                          <span>
                            {t.recompressBtn} ({t.recompressTargetSmall})
                          </span>
                        </button>
                      </div>
                    )}

                    {isConfirmingDel ? (
                      <div className="flex flex-wrap items-center gap-1.5 ms-auto">
                        {doc.syncStatus === 'synced' && doc.driveFileId && doc.blob.size > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              void onDeleteDoc(doc.id, 'local-only');
                            }}
                            className="min-h-[38px] px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer"
                          >
                            {lang === 'ar' ? 'من الجهاز فقط' : 'Device Only'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            void onDeleteDoc(doc.id, 'everywhere');
                          }}
                          className="min-h-[38px] px-3 py-1 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                        >
                          {doc.syncStatus === 'synced' && doc.driveFileId
                            ? lang === 'ar'
                              ? 'حذف نهائي'
                              : 'Delete All'
                            : lang === 'ar'
                              ? 'تأكيد الحذف'
                              : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[38px] px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs cursor-pointer"
                        >
                          {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(doc.id)}
                        aria-label={t.deleteBtn}
                        className="min-h-[40px] min-w-[40px] px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-medium flex items-center justify-center ms-auto transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
