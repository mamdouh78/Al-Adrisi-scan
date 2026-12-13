import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudUpload,
  Coins,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  Globe,
  HelpCircle,
  Info,
  Lock,
  MessageSquare,
  Monitor,
  PlusCircle,
  QrCode,
  RefreshCw,
  ScanLine,
  Settings,
  Smartphone,
  Sparkles,
  ThumbsUp,
  User,
} from 'lucide-react';
import {
  FIREBASE_AUTHORIZED_DOMAINS_URL,
  GOOGLE_OAUTH_CONSENT_URL,
} from '../utils/googleDriveSync';
import type {
  UpdateCheckState,
  UpdateInstallPhase,
} from '../hooks/useAppUpdaterAndInstall';
import rafiqIconUrl from '../assets/images/rafiq_quran_icon_1796767379946.jpg';
import {
  AL_IDRISI_FACEBOOK_URL,
  APP_VERSION,
  DESIGNER_CREDIT_AR,
  DESIGNER_CREDIT_EN,
  getFixedDownloadUrls,
  loadGithubRepo,
} from '../config/appInfo';
import {
  GoogleUserProfile,
  Language,
  SavedDocumentRecord,
  SyncSettings,
} from '../types';
import { formatBytes } from '../utils/exportUtils';
import { loadApiBaseUrl, saveApiBaseUrl } from '../config/apiBase';
import { hasAndroidNativeBridge, openExternalUrl } from '../utils/nativeBridge';
import { BrandLogo } from './BrandLogo';

const NICKNAME_STORAGE_KEY = 'al_idrisi_user_nickname_v1';
const CLOUD_QUOTA_BYTES = 200 * 1024 * 1024; // 200 MB workspace gauge

interface MeViewProps {
  lang: Language;
  user: GoogleUserProfile | null;
  settings: SyncSettings;
  isOnline: boolean;
  savedDocs: SavedDocumentRecord[];
  pagesCount: number;
  isSyncingQueue: boolean;
  rafiqQuranUrl: string;
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  isApplyingUpdate?: boolean;
  updateProgress?: number | null;
  updatePhase?: UpdateInstallPhase;
  updateError?: string | null;
  offlineReady: boolean;
  updateCheckState: UpdateCheckState;
  lastCheckedAt: number | null;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  onCheckForUpdates: () => Promise<void>;
  onApplyUpdate: () => Promise<void>;
  onInstallApp: () => Promise<boolean>;
  onOpenSyncSettings: () => void;
  onSyncAllQueued: () => Promise<void>;
  onStartDemoSync: () => Promise<void>;
  onSignInGoogle: () => Promise<void>;
  onAuthorizeDrive?: () => Promise<void>;
  isSigningInGoogle?: boolean;
  authError?: string | null;
  onOpenCapture: () => void;
  onOpenQrScanner: () => void;
  onOpenCardA4: () => void;
  onOpenExport: () => void;
  onOpenTools: () => void;
  onOpenFiles: () => void;
  onToggleLanguage: () => void;
  onOpenGuide: () => void;
  pinConfigured: boolean;
  onConfigurePinLock: () => void;
}

export const MeView: React.FC<MeViewProps> = ({
  lang,
  user,
  settings,
  isOnline,
  savedDocs,
  pagesCount,
  isSyncingQueue,
  rafiqQuranUrl,
  currentVersion,
  latestVersion,
  updateAvailable,
  isApplyingUpdate = false,
  updateProgress = null,
  updatePhase = 'idle',
  updateError = null,
  offlineReady,
  updateCheckState,
  lastCheckedAt,
  isInstallable,
  isInstalled,
  isIOS,
  onCheckForUpdates,
  onApplyUpdate,
  onInstallApp,
  onOpenSyncSettings,
  onSyncAllQueued,
  onStartDemoSync,
  onSignInGoogle,
  onAuthorizeDrive,
  isSigningInGoogle = false,
  authError = null,
  onOpenCapture,
  onOpenQrScanner,
  onOpenCardA4,
  onOpenExport,
  onOpenTools,
  onOpenFiles,
  onToggleLanguage,
  onOpenGuide,
  pinConfigured,
  onConfigurePinLock,
}) => {
  const isRtl = lang === 'ar';
  const [nickname, setNickname] = useState<string>(() => {
    try {
      return localStorage.getItem(NICKNAME_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [editingNickname, setEditingNickname] = useState(false);
  const [draftNickname, setDraftNickname] = useState(nickname);
  const [showMoreSettings, setShowMoreSettings] = useState(false);
  const [apiBaseDraft, setApiBaseDraft] = useState(() => loadApiBaseUrl());
  const [apiBaseSaved, setApiBaseSaved] = useState(false);
  const [showIOSInstallGuide, setShowIOSInstallGuide] = useState(false);
  const [copiedAuthHost, setCopiedAuthHost] = useState(false);
  const [copiedDownloadKey, setCopiedDownloadKey] = useState<'apk' | 'exe' | null>(null);
  const fixedDownloadUrls = getFixedDownloadUrls(loadGithubRepo());

  const handleCopyDownloadUrl = (key: 'apk' | 'exe', url: string) => {
    try {
      void navigator.clipboard?.writeText(url);
      setCopiedDownloadKey(key);
      window.setTimeout(() => {
        setCopiedDownloadKey((prev) => (prev === key ? null : prev));
      }, 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const updatesSectionRef = useRef<HTMLDivElement | null>(null);
  const aboutSectionRef = useRef<HTMLDivElement | null>(null);
  const rafiqSectionRef = useRef<HTMLDivElement | null>(null);
  const facebookSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      if (nickname.trim()) {
        localStorage.setItem(NICKNAME_STORAGE_KEY, nickname.trim());
      } else {
        localStorage.removeItem(NICKNAME_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, [nickname]);

  const effectiveOnline = isOnline && !settings.simulatedOffline;
  const totalBytes = savedDocs.reduce((sum, d) => sum + d.sizeBytes, 0);
  const usedPercent = Math.min(100, Math.round((totalBytes / CLOUD_QUOTA_BYTES) * 100));
  const syncedCount = savedDocs.filter((d) => d.syncStatus === 'synced').length;
  const queuedCount = savedDocs.filter(
    (d) => d.syncStatus === 'queued' || d.syncStatus === 'error'
  ).length;

  const Chevron = isRtl ? ChevronLeft : ChevronRight;

  const scrollToSection = (ref: React.RefObject<HTMLDivElement | null>) => {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const displayAccountTitle = user
    ? nickname.trim() || user.name || user.email
    : nickname.trim() || (isRtl ? 'حساب الإدريسي سكان' : 'Al-Idrisi Workspace');

  const usedMbFormatted = (totalBytes / (1024 * 1024)).toFixed(2);
  const quotaMbFormatted = (CLOUD_QUOTA_BYTES / (1024 * 1024)).toFixed(0);

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      {/* Top Profile & Edition Header (Harmonized Midnight Navy, Jade & Warm Amber) */}
      <div className="hero-dark-surface relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0B253C] via-[#0F4C5C] to-[#0F766E] border border-teal-900/30 p-4 sm:p-6 text-white shadow-md">
        <div className="pointer-events-none absolute -top-20 -end-16 w-60 h-60 rounded-full bg-amber-400/15 blur-3xl" />
        {/* Top Action Icons Row (QR Scan + Help/Feedback) */}
        <div className="relative flex items-center justify-between mb-4">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onOpenQrScanner}
              aria-label={isRtl ? 'مسح رمز QR' : 'QR Scanner'}
              className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-white/10 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <QrCode className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={onOpenGuide}
              aria-label={isRtl ? 'دليل الاستخدام والملاحظات' : 'Guide & Feedback'}
              className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-white/10 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <MessageSquare className="w-5 h-5" />
            </button>
          </div>

          <span className="text-xs font-semibold text-slate-100 font-mono-num">
            {effectiveOnline
              ? isRtl
                ? 'متصل'
                : 'Online'
              : isRtl
                ? 'دون اتصال'
                : 'Offline'}{' '}
            · {currentVersion}
          </span>
        </div>

        {/* User Avatar, Name/Email + Add Nickname + Storage Bar */}
        <div className="relative flex items-center gap-3.5 sm:gap-4 mb-4">
          {user?.picture ? (
            <img
              src={user.picture}
              alt={user.name}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-full border-2 border-amber-300 shadow-sm object-cover shrink-0"
            />
          ) : (
            <div className="w-16 h-16 rounded-full bg-white/15 border-2 border-amber-300/70 shadow-sm flex items-center justify-center shrink-0">
              <User className="w-8 h-8 text-amber-300" />
            </div>
          )}

          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-display font-extrabold text-white truncate" dir="auto">
                {displayAccountTitle}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setDraftNickname(nickname);
                  setEditingNickname((v) => !v);
                }}
                className="min-h-[30px] px-2.5 py-0.5 rounded-lg border border-white/30 bg-white/15 hover:bg-white/25 text-[11px] font-semibold text-white flex items-center gap-0.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>
                  {nickname.trim()
                    ? isRtl
                      ? 'تعديل اللقب'
                      : 'Edit Name'
                    : isRtl
                      ? 'إضافة اللقب'
                      : 'Add Nickname'}
                </span>
                <Chevron className="w-3 h-3" />
              </button>
            </div>
            {user && (
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-teal-100/95">
                <span className="truncate font-mono-num" dir="ltr">
                  {user.email}
                </span>
                {!user.isDemo && (
                  <span className="px-2 py-0.5 rounded-md bg-white/15 border border-white/25 text-white font-semibold">
                    {user.driveAuthorized
                      ? isRtl
                        ? 'Google + Drive موثّق'
                        : 'Google + Drive Linked'
                      : isRtl
                        ? 'حساب Google موثّق'
                        : 'Google Verified'}
                  </span>
                )}
              </div>
            )}

            {editingNickname && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setNickname(draftNickname.trim());
                  setEditingNickname(false);
                }}
                className="flex items-center gap-1.5 pt-0.5"
              >
                <input
                  type="text"
                  value={draftNickname}
                  onChange={(e) => setDraftNickname(e.target.value)}
                  placeholder={isRtl ? 'اكتب اسمك أو لقبك...' : 'Enter your display name...'}
                  className="flex-1 min-h-[36px] px-2.5 rounded-lg bg-white border border-teal-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
                <button
                  type="submit"
                  className="min-h-[36px] px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold cursor-pointer"
                >
                  {isRtl ? 'حفظ' : 'Save'}
                </button>
              </form>
            )}

            {/* Storage / Cloud Progress Gauge */}
            <div className="space-y-1 pt-0.5">
              <div className="h-1.5 w-full rounded-full bg-white/20 overflow-hidden">
                <div
                  className="h-full rounded-full bg-amber-400 transition-all duration-300"
                  style={{ width: `${Math.max(usedPercent, savedDocs.length > 0 ? 4 : 0)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-100">
                <button
                  type="button"
                  onClick={onOpenSyncSettings}
                  className="flex items-center gap-1 hover:text-white font-semibold cursor-pointer"
                >
                  <span>{isRtl ? 'سحابة Drive' : 'Drive Cloud'}</span>
                  <PlusCircle className="w-3.5 h-3.5 text-amber-300" />
                </button>
                <span className="font-mono-num" dir="ltr">
                  {usedMbFormatted}MB / {quotaMbFormatted}MB
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Crisp Pro Feature Banner Card (Clean White + Gold Accent Border) */}
        <button
          type="button"
          onClick={onOpenTools}
          className="relative w-full text-start rounded-2xl bg-white border border-amber-300/90 px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 transition-all cursor-pointer text-slate-900 shadow-sm"
        >
          <div className="space-y-0.5 min-w-0">
            <h3 className="text-sm sm:text-base font-display font-extrabold text-slate-900 truncate">
              {isRtl ? 'الإدريسي سكان برو — مجاني بالكامل' : 'Al-Idrisi Scan Pro — Unlocked'}
            </h3>
            <p className="text-xs text-slate-600 truncate">
              {isRtl
                ? '+25 أداة احترافية للمسح والتحويل إلى Word و Excel و PDF مفعّلة بالكامل'
                : '25+ pro scanning, Word, Excel, A4 ID layout & PDF tools unlocked'}
            </p>
          </div>
          <span className="w-8 h-8 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow-xs shrink-0">
            <Chevron className="w-4 h-4" />
          </span>
        </button>

        {!user && (
          <div className="relative grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
            <button
              type="button"
              disabled={isSigningInGoogle}
              onClick={() => void onSignInGoogle()}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-900 text-xs font-bold shadow-sm transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              <span>
                {isSigningInGoogle
                  ? isRtl
                    ? 'جاري تسجيل الدخول...'
                    : 'Signing in...'
                  : isRtl
                    ? 'تسجيل الدخول بحساب Google'
                    : 'Sign in with Google'}
              </span>
            </button>
            <button
              type="button"
              onClick={onStartDemoSync}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold shadow-sm transition-colors cursor-pointer"
            >
              {isRtl ? 'تفعيل المزامنة التجريبية (Demo Sync)' : 'Enable Demo Sync Mode'}
            </button>
          </div>
        )}

        {user && !user.isDemo && !user.driveAuthorized && (
          <div className="relative mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-xs text-teal-50">
            <span>
              {isRtl
                ? 'تم تسجيل الدخول بالحساب · لرفع الملفات تلقائياً فعّل تصريح Drive'
                : 'Signed in · Authorize Drive for cloud uploads'}
            </span>
            <button
              type="button"
              disabled={isSigningInGoogle}
              onClick={() => void (onAuthorizeDrive ?? onSignInGoogle)()}
              className="min-h-[34px] px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-bold cursor-pointer"
            >
              {isRtl ? 'تفعيل Google Drive' : 'Authorize Drive'}
            </button>
          </div>
        )}

        {authError && (
          <div className="relative mt-3 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs space-y-2">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{authError}</span>
            </div>
            {(authError.includes('منبثقة') ||
              authError.includes('إطار المعاينة') ||
              /popup|iframe/i.test(authError)) &&
              typeof window !== 'undefined' &&
              window.self !== window.top && (
                <div className="pt-1.5 border-t border-amber-200 flex flex-wrap items-center gap-1.5">
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[32px] px-2.5 py-1 rounded-lg bg-teal-700 hover:bg-teal-600 text-white text-[11px] font-bold inline-flex items-center gap-1"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>
                      {isRtl
                        ? 'فتح التطبيق في نافذة مستقلة لتسجيل الدخول'
                        : 'Open in New Tab to Sign In'}
                    </span>
                  </a>
                </div>
              )}
            {(authError.includes('403') || /access_denied/i.test(authError)) && (
              <div className="pt-1.5 border-t border-amber-200 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => openExternalUrl(GOOGLE_OAUTH_CONSENT_URL)}
                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>
                    {isRtl
                      ? 'فتح شاشة موافقة OAuth (Publish App / Test users)'
                      : 'Open OAuth Consent Screen'}
                  </span>
                </button>
              </div>
            )}
            {(/authorized\s*domains|unauthorized/i.test(authError) ||
              authError.includes('نطاق الموقع')) && (
              <div className="pt-1.5 border-t border-amber-200 flex flex-wrap items-center gap-1.5">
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
                    setCopiedAuthHost(true);
                    setTimeout(() => setCopiedAuthHost(false), 1800);
                  }}
                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white hover:bg-amber-100 border border-amber-300 text-amber-950 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  {copiedAuthHost ? (
                    <Check className="w-3.5 h-3.5 text-teal-700" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {copiedAuthHost
                      ? isRtl
                        ? 'تم النسخ'
                        : 'Copied'
                      : isRtl
                        ? 'نسخ النطاق'
                        : 'Copy'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => openExternalUrl(FIREBASE_AUTHORIZED_DOMAINS_URL)}
                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>
                    {isRtl ? 'فتح إعدادات Firebase' : 'Firebase Settings'}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Urgent OTA Update Card when update is available */}
      {updateAvailable && (
        <div className="p-4 rounded-2xl bg-teal-900 text-white flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div className="space-y-0.5">
            <p className="text-sm font-bold">
              {isRtl
                ? `يتوفر تحديث جديد (${latestVersion}) للإدريسي سكان`
                : `New update available (${latestVersion})`}
            </p>
            <p className="text-xs text-teal-200">
              {isRtl
                ? 'تبقى جميع ملفاتك ومجلداتك المحلية محفوظة عند التحديث'
                : 'All locally stored files and folders remain preserved'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isApplyingUpdate}
              onClick={() => void onApplyUpdate()}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-70 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              {isApplyingUpdate ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>
                {isApplyingUpdate
                  ? updatePhase === 'downloading' && typeof updateProgress === 'number'
                    ? isRtl
                      ? `جاري التحميل ${updateProgress}%...`
                      : `Downloading ${updateProgress}%...`
                    : updatePhase === 'installing'
                      ? isRtl
                        ? 'جاري التثبيت...'
                        : 'Installing...'
                      : isRtl
                        ? 'جاري التحديث...'
                        : 'Updating...'
                  : isRtl
                    ? 'تحديث الآن'
                    : 'Update Now'}
              </span>
            </button>
            <a
              href={
                hasAndroidNativeBridge() ? fixedDownloadUrls.apkUrl : fixedDownloadUrls.exeUrl
              }
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                if (hasAndroidNativeBridge()) {
                  e.preventDefault();
                  openExternalUrl(fixedDownloadUrls.apkUrl);
                }
              }}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{isRtl ? 'تحميل يدوي' : 'Manual Download'}</span>
            </a>
          </div>
        </div>
      )}

      {/* 3-Column Quick Summary Strip (Matching Screenshot Layout) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-3 divide-x divide-slate-100 rtl:divide-x-reverse text-center shadow-xs">
        <button
          type="button"
          onClick={onOpenSyncSettings}
          className="px-2 py-1.5 flex flex-col items-center gap-1.5 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
        >
          <div className="w-9 h-9 rounded-full bg-sky-50 text-sky-600 flex items-center justify-center">
            <CloudUpload className="w-5 h-5" />
          </div>
          <span className="text-xs sm:text-sm font-bold text-slate-900">
            {isRtl ? 'سحابة' : 'Cloud'}
          </span>
          <span className="text-[11px] text-slate-500 font-mono-num">
            {usedPercent}% · {syncedCount} {isRtl ? 'مرفوع' : 'synced'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (queuedCount > 0 && user && effectiveOnline) {
              onSyncAllQueued();
            } else {
              onOpenSyncSettings();
            }
          }}
          className="px-2 py-1.5 flex flex-col items-center gap-1.5 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
        >
          <div className="w-9 h-9 rounded-full bg-rose-50 text-rose-500 flex items-center justify-center">
            <CheckSquare className="w-5 h-5" />
          </div>
          <span className="text-xs sm:text-sm font-bold text-slate-900">
            {isRtl ? 'مركز المزامنة' : 'Sync Tasks'}
          </span>
          <span className="text-[11px] text-slate-500 font-mono-num">
            {isSyncingQueue
              ? isRtl
                ? 'جاري الرفع...'
                : 'Syncing...'
              : `${queuedCount} ${isRtl ? 'في الانتظار' : 'pending'}`}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenFiles}
          className="px-2 py-1.5 flex flex-col items-center gap-1.5 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
        >
          <div className="w-9 h-9 rounded-full bg-amber-50 text-amber-500 flex items-center justify-center">
            <Coins className="w-5 h-5" />
          </div>
          <span className="text-xs sm:text-sm font-bold text-slate-900">
            {isRtl ? 'سجل الملفات' : 'Archive'}
          </span>
          <span className="text-[11px] text-slate-500 font-mono-num">
            {savedDocs.length} {isRtl ? 'ملف' : 'files'} · {pagesCount} {isRtl ? 'صفحة' : 'pg'}
          </span>
        </button>
      </div>

      {/* Grouped Settings Menu Card 1 (Exact Order Matching Screenshot) */}
      <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden shadow-xs">
        <MenuRow
          icon={User}
          label={isRtl ? 'الحساب' : 'Account'}
          detail={user ? user.name || user.email : isRtl ? 'محلي' : 'Local'}
          onClick={onOpenSyncSettings}
          Chevron={Chevron}
        />
        <MenuRow
          icon={Cloud}
          label={isRtl ? 'مزامنة' : 'Sync'}
          detail={
            isSyncingQueue
              ? isRtl
                ? 'جاري المزامنة...'
                : 'Syncing...'
              : user
                ? settings.autoSync
                  ? isRtl
                    ? 'تلقائية'
                    : 'Auto'
                  : isRtl
                    ? 'يدوية'
                    : 'Manual'
                : isRtl
                  ? 'غير مربوط'
                  : 'Not linked'
          }
          onClick={() => {
            if (queuedCount > 0 && user && effectiveOnline) {
              onSyncAllQueued();
            } else {
              onOpenSyncSettings();
            }
          }}
          Chevron={Chevron}
        />
        <MenuRow
          icon={ScanLine}
          label={isRtl ? 'المسح الضوئي' : 'Document Scan'}
          onClick={onOpenCapture}
          Chevron={Chevron}
        />
        <MenuRow
          icon={FileText}
          label={isRtl ? 'عرض وإنشاء PDF' : 'View & Create PDF'}
          onClick={onOpenExport}
          Chevron={Chevron}
        />
        <MenuRow
          icon={Smartphone}
          label={isRtl ? 'التحديثات وتثبيت التطبيق' : 'Updates & Install App'}
          detail={
            updateAvailable
              ? isRtl
                ? `متاح ${latestVersion}`
                : `${latestVersion} ready`
              : currentVersion
          }
          highlightDetail={updateAvailable}
          onClick={() => scrollToSection(updatesSectionRef)}
          Chevron={Chevron}
        />
        <MenuRow
          icon={Lock}
          label={isRtl ? 'قفل التطبيق برمز PIN' : 'App Security PIN'}
          detail={
            pinConfigured
              ? isRtl
                ? 'مفعّل'
                : 'Enabled'
              : isRtl
                ? 'غير مفعّل'
                : 'Off'
          }
          highlightDetail={pinConfigured}
          onClick={onConfigurePinLock}
          Chevron={Chevron}
        />
        <MenuRow
          icon={Settings}
          label={isRtl ? 'المزيد من الإعدادات' : 'More Settings'}
          detail={isRtl ? 'اللغة · البطاقة A4' : 'Language · Card A4'}
          onClick={() => setShowMoreSettings((v) => !v)}
          Chevron={Chevron}
        />

        {showMoreSettings && (
          <div className="bg-slate-50 px-4 py-3 space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onToggleLanguage}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-800 text-xs font-semibold flex items-center justify-between cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-teal-700" />
                  <span>{isRtl ? 'تغيير اللغة إلى English' : 'Switch to العربية'}</span>
                </span>
                <Chevron className="w-4 h-4 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={onOpenCardA4}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-800 text-xs font-semibold flex items-center justify-between cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-teal-700" />
                  <span>{isRtl ? 'إعدادات مقاس البطاقة 1:1 على A4' : '1:1 ID Card A4 Layout'}</span>
                </span>
                <Chevron className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="pt-1 border-t border-slate-200 space-y-1.5">
              <label className="block text-[11px] font-semibold text-slate-700">
                {isRtl
                  ? 'رابط خادم OCR السحابي (اختياري لنسخة APK على أندرويد)'
                  : 'Cloud OCR Server URL (Optional for Android APK)'}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="url"
                  dir="ltr"
                  value={apiBaseDraft}
                  onChange={(e) => {
                    setApiBaseDraft(e.target.value);
                    setApiBaseSaved(false);
                  }}
                  placeholder="https://your-app-url.run.app"
                  className="flex-1 min-h-[38px] px-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-teal-600"
                />
                <button
                  type="button"
                  onClick={() => {
                    const saved = saveApiBaseUrl(apiBaseDraft);
                    setApiBaseDraft(saved);
                    setApiBaseSaved(true);
                  }}
                  className="min-h-[38px] px-3 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-semibold cursor-pointer"
                >
                  {apiBaseSaved ? (isRtl ? 'تم الحفظ' : 'Saved') : isRtl ? 'حفظ' : 'Save'}
                </button>
              </div>
            </div>

            <p className="text-[11px] text-slate-500 font-mono-num">
              {isRtl
                ? `إجمالي المساحة المستخدمة محلياً: ${formatBytes(totalBytes)}`
                : `Total local archive storage: ${formatBytes(totalBytes)}`}
            </p>
          </div>
        )}
      </div>

      {/* Grouped Menu Card 2 (Matching Screenshot Bottom Card: Recommended / Facebook / Help / About) */}
      <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden shadow-xs">
        <MenuRow
          icon={ThumbsUp}
          label={isRtl ? 'موصى به — رفيق القرآن' : 'Recommended — Rafiq Al-Quran'}
          onClick={() => scrollToSection(rafiqSectionRef)}
          Chevron={Chevron}
        />
        <MenuRow
          icon={Globe}
          label={isRtl ? 'صفحة برامج الإدريسي — فيسبوك' : 'Al-Idrisi Programs — Facebook'}
          detail="Facebook"
          onClick={() => scrollToSection(facebookSectionRef)}
          Chevron={Chevron}
        />
        <MenuRow
          icon={HelpCircle}
          label={isRtl ? 'مساعدة' : 'Help'}
          onClick={onOpenGuide}
          Chevron={Chevron}
        />
        <MenuRow
          icon={Info}
          label={isRtl ? 'حول التطبيق وردود الفعل' : 'About & Feedback'}
          detail={currentVersion}
          onClick={() => scrollToSection(aboutSectionRef)}
          Chevron={Chevron}
        />
      </div>

      {/* App Updates & PWA Installation Card */}
      <div
        ref={updatesSectionRef}
        className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-5 space-y-3.5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                {isRtl ? 'التحديثات وتثبيت التطبيق' : 'App Updates & Installation'}
              </h3>
              <p className="text-xs text-slate-500 font-mono-num">
                {isRtl
                  ? `المثبت: ${currentVersion} · المتاح: ${latestVersion}`
                  : `Installed: ${currentVersion} · Latest: ${latestVersion}`}
                {offlineReady
                  ? isRtl
                    ? ' · جاهز دون اتصال'
                    : ' · Offline Cached'
                  : ''}
              </p>
            </div>
          </div>
          {lastCheckedAt && (
            <span className="text-[11px] text-slate-400 font-mono-num shrink-0">
              {new Date(lastCheckedAt).toLocaleTimeString(isRtl ? 'ar-EG' : 'en-US', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          )}
        </div>

        {updateAvailable && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <span className="text-xs font-bold text-amber-950">
                {isRtl
                  ? `يتوفر تحديث جديد (${latestVersion}) جاهز للتثبيت المباشر`
                  : `New update (${latestVersion}) is ready for direct install`}
              </span>
              <button
                type="button"
                disabled={isApplyingUpdate}
                onClick={() => void onApplyUpdate()}
                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-600 disabled:opacity-70 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {isApplyingUpdate ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>
                  {isApplyingUpdate
                    ? updatePhase === 'downloading' && typeof updateProgress === 'number'
                      ? isRtl
                        ? `جاري التحميل ${updateProgress}%...`
                        : `Downloading ${updateProgress}%...`
                      : updatePhase === 'installing'
                        ? isRtl
                          ? 'جاري التثبيت...'
                          : 'Installing...'
                        : isRtl
                          ? 'جاري التحديث...'
                          : 'Updating...'
                    : isRtl
                      ? 'تحديث التطبيق الآن'
                      : 'Update Now'}
                </span>
              </button>
            </div>

            {isApplyingUpdate && typeof updateProgress === 'number' && (
              <div className="w-full h-2 rounded-full bg-amber-200/80 overflow-hidden">
                <div
                  className="h-full bg-teal-700 transition-all duration-300"
                  style={{ width: `${Math.max(4, Math.min(100, updateProgress))}%` }}
                />
              </div>
            )}

            {updatePhase === 'permission-required' && (
              <p className="text-[11px] text-amber-900 font-medium">
                {isRtl
                  ? 'يرجى تفعيل "السماح بتثبيت التطبيقات من هذا المصدر" للإدريسي سكان من الإعدادات المفتوحة، وسيبدأ التثبيت تلقائياً فور العودة.'
                  : 'Please allow installing updates in Settings; installation will start automatically when you return.'}
              </p>
            )}

            {updateError && (
              <div className="space-y-1.5">
                <p className="text-[11px] text-red-700 font-medium leading-relaxed">
                  {isRtl
                    ? 'تعذر تثبيت التحديث تلقائياً. إذا رفض الأندرويد التثبيت فوق النسخة السابقة، فسببه اختلاف مفتاح التوقيع عن إصدار قديم: قم بمزامنة ملفاتك أولاً ثم احذف النسخة القديمة وثبّت النسخة الجديدة مرة واحدة فقط.'
                    : 'Automatic install failed. If Android rejects installing over an older build due to a signing-key change, sync your files, uninstall the old build once, and install the new APK.'}
                </p>
                <a
                  href={
                    hasAndroidNativeBridge() ? fixedDownloadUrls.apkUrl : fixedDownloadUrls.exeUrl
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    if (hasAndroidNativeBridge()) {
                      e.preventDefault();
                      openExternalUrl(fixedDownloadUrls.apkUrl);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-bold"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>
                    {isRtl ? 'فتح رابط التحديث المباشر في المتصفح' : 'Download Update in Browser'}
                  </span>
                </a>
              </div>
            )}
          </div>
        )}

        {updateCheckState === 'up-to-date' && !updateAvailable && (
          <div className="px-3 py-2 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 text-xs font-medium flex items-center gap-1.5">
            <Check className="w-4 h-4 text-teal-700 shrink-0" />
            <span>
              {isRtl
                ? `أنت تستخدم أحدث إصدار متاح (${currentVersion}).`
                : `You are on the latest release (${currentVersion}).`}
            </span>
          </div>
        )}

        {updateCheckState === 'offline' && (
          <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium">
            {isRtl
              ? 'أنت غير متصل حالياً. يمكنك التحقق من التحديثات عند عودة الإنترنت.'
              : 'Currently offline. Connect to the internet to check for new versions.'}
          </div>
        )}

        {updateCheckState === 'check-failed' && !updateAvailable && (
          <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium">
            {isRtl
              ? 'تعذر الوصول إلى خادم التحديثات حالياً. يرجى المحاولة مجدداً بعد قليل.'
              : 'Could not reach the update server right now. Please try again shortly.'}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={updateCheckState === 'checking' || isApplyingUpdate}
            onClick={onCheckForUpdates}
            className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-900 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <RefreshCw
              className={`w-4 h-4 text-teal-700 ${
                updateCheckState === 'checking' ? 'animate-spin' : ''
              }`}
            />
            <span>
              {updateCheckState === 'checking'
                ? isRtl
                  ? 'جاري البحث عن تحديثات...'
                  : 'Checking for updates...'
                : isRtl
                  ? 'البحث عن التحديثات'
                  : 'Check for Updates'}
            </span>
          </button>

          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={onInstallApp}
              className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{isRtl ? 'تثبيت التطبيق على الجهاز' : 'Install App'}</span>
            </button>
          )}

          {!isInstalled && !isInstallable && isIOS && (
            <button
              type="button"
              onClick={() => setShowIOSInstallGuide((v) => !v)}
              className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Smartphone className="w-4 h-4" />
              <span>{isRtl ? 'تثبيت على iPhone / iPad' : 'Install on iOS'}</span>
            </button>
          )}

          {isInstalled && (
            <span className="min-h-[44px] px-3 py-2 rounded-xl bg-teal-50 text-teal-800 text-xs font-semibold flex items-center gap-1.5">
              <Check className="w-4 h-4 text-teal-700" />
              <span>{isRtl ? 'مثبّت كتطبيق مستقل' : 'Installed as Standalone App'}</span>
            </span>
          )}
        </div>

        {showIOSInstallGuide && (
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 leading-relaxed space-y-1">
            <p className="font-bold text-slate-900">
              {isRtl ? 'خطوات التثبيت على iPhone / iPad:' : 'How to install on iPhone / iPad:'}
            </p>
            <p>
              {isRtl
                ? '1. اضغط على زر المشاركة (Share) في شريط سفاري.'
                : '1. Tap the Share icon in the Safari toolbar.'}
            </p>
            <p>
              {isRtl
                ? '2. اختر "إضافة إلى الشاشة الرئيسية" (Add to Home Screen).'
                : '2. Scroll down and tap Add to Home Screen.'}
            </p>
          </div>
        )}

        {/* Permanent Fixed Direct Download Links (Same URL for every version) */}
        <div className="pt-3 border-t border-slate-100 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-slate-800">
              {isRtl
                ? 'روابط التحميل المباشرة الثابتة (نفس الرابط لكل إصدار)'
                : 'Permanent Fixed Download Links (Same URL for Every Version)'}
            </p>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            {isRtl
              ? 'هذه الروابط ثابتة ولا تتغير مع التحديثات؛ عند صدور أي نسخة جديدة (مثل 1.7.13) يُحدّث الملف تلقائياً على نفس الرابط.'
              : 'These URLs stay identical across releases (e.g. 1.7.12 → 1.7.13) and always serve the latest build.'}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {/* Android APK Fixed Link */}
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Smartphone className="w-4 h-4 text-teal-700 shrink-0" />
                  <span className="text-xs font-bold text-slate-900 truncate">
                    {isRtl ? 'نسخة أندرويد (APK)' : 'Android App (APK)'}
                  </span>
                </div>
                <span className="text-[10px] font-mono-num text-teal-700 font-semibold shrink-0">
                  iscan-latest.apk
                </span>
              </div>
              <p
                dir="ltr"
                className="text-[10px] font-mono text-slate-600 bg-white border border-slate-200 rounded-lg px-2 py-1.5 truncate select-all"
                title={fixedDownloadUrls.apkUrl}
              >
                {fixedDownloadUrls.apkUrl}
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleCopyDownloadUrl('apk', fixedDownloadUrls.apkUrl)}
                  className="flex-1 min-h-[36px] px-2.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedDownloadKey === 'apk' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-teal-700" />
                      <span>{isRtl ? 'تم النسخ' : 'Copied'}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-slate-500" />
                      <span>{isRtl ? 'نسخ الرابط' : 'Copy Link'}</span>
                    </>
                  )}
                </button>
                <a
                  href={fixedDownloadUrls.apkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    if (hasAndroidNativeBridge()) {
                      e.preventDefault();
                      openExternalUrl(fixedDownloadUrls.apkUrl);
                    }
                  }}
                  className="min-h-[36px] px-3 rounded-lg bg-teal-700 hover:bg-teal-600 text-white text-[11px] font-semibold flex items-center justify-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'تحميل' : 'Download'}</span>
                </a>
              </div>
            </div>

            {/* Windows EXE Fixed Link */}
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Monitor className="w-4 h-4 text-teal-700 shrink-0" />
                  <span className="text-xs font-bold text-slate-900 truncate">
                    {isRtl ? 'نسخة ويندوز (EXE)' : 'Windows Setup (EXE)'}
                  </span>
                </div>
                <span className="text-[10px] font-mono-num text-teal-700 font-semibold shrink-0">
                  iSCAN-Setup-latest.exe
                </span>
              </div>
              <p
                dir="ltr"
                className="text-[10px] font-mono text-slate-600 bg-white border border-slate-200 rounded-lg px-2 py-1.5 truncate select-all"
                title={fixedDownloadUrls.exeUrl}
              >
                {fixedDownloadUrls.exeUrl}
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleCopyDownloadUrl('exe', fixedDownloadUrls.exeUrl)}
                  className="flex-1 min-h-[36px] px-2.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedDownloadKey === 'exe' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-teal-700" />
                      <span>{isRtl ? 'تم النسخ' : 'Copied'}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-slate-500" />
                      <span>{isRtl ? 'نسخ الرابط' : 'Copy Link'}</span>
                    </>
                  )}
                </button>
                <a
                  href={fixedDownloadUrls.exeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    if (hasAndroidNativeBridge()) {
                      e.preventDefault();
                      openExternalUrl(fixedDownloadUrls.exeUrl);
                    }
                  }}
                  className="min-h-[36px] px-3 rounded-lg bg-teal-700 hover:bg-teal-600 text-white text-[11px] font-semibold flex items-center justify-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'تحميل' : 'Download'}</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* App Identity, Version & Eng. Mamdouh Idris Logo Showcase */}
      <div ref={aboutSectionRef}>
        <BrandLogo lang={lang} variant="showcase" />
      </div>

      {/* Rafiq Al-Quran Companion App Card (Official Locked Release URL) */}
      <div
        ref={rafiqSectionRef}
        className="hero-dark-surface bg-gradient-to-br from-emerald-900 to-slate-900 text-white rounded-3xl p-5 space-y-3.5"
      >
        <div className="flex items-center gap-3.5">
          <img
            src={rafiqIconUrl}
            alt={isRtl ? 'أيقونة تطبيق رفيق القرآن' : 'Rafiq Al-Quran App Icon'}
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-2xl object-cover border border-amber-400/35 shadow-md shrink-0"
          />
          <div className="flex-1 min-w-0">
            <h3 className="text-base sm:text-lg font-display font-extrabold text-white">
              {isRtl ? 'تطبيق رفيق القرآن' : 'Rafiq Al-Quran App'}
            </h3>
            <p className="text-xs text-emerald-100/90 mt-0.5 leading-relaxed">
              {isRtl
                ? 'تطبيقك اليومي لتلاوة القرآن الكريم والأذكار ومتابعة الورد'
                : 'Your daily companion for Quran recitation, Tafsir, and Adhkar'}
            </p>
          </div>
        </div>

        <a
          href={rafiqQuranUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            if (hasAndroidNativeBridge()) {
              e.preventDefault();
              openExternalUrl(rafiqQuranUrl);
            }
          }}
          className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>
            {isRtl ? 'تحميل تطبيق رفيق القرآن (APK)' : 'Download Rafiq Al-Quran (APK)'}
          </span>
        </a>
      </div>

      {/* Al-Idrisi Programs Facebook Page Card */}
      <div
        ref={facebookSectionRef}
        className="hero-dark-surface bg-gradient-to-br from-[#0B253C] via-[#133B6D] to-[#1877F2] text-white rounded-3xl p-5 space-y-3.5"
      >
        <div className="flex items-center gap-3.5">
          <div className="w-14 h-14 rounded-2xl bg-white text-[#1877F2] flex items-center justify-center shadow-md shrink-0">
            <svg viewBox="0 0 24 24" aria-hidden="true" className="w-8 h-8 fill-current">
              <path d="M22.675 0h-21.35C.595 0 0 .593 0 1.326v21.348C0 23.406.595 24 1.325 24h11.495v-9.294H9.692v-3.622h3.128V8.413c0-3.1 1.893-4.788 4.659-4.788 1.325 0 2.463.099 2.795.143v3.24l-1.918.001c-1.504 0-1.796.715-1.796 1.763v2.313h3.587l-.467 3.622h-3.12V24h6.116C23.405 24 24 23.406 24 22.674V1.326C24 .593 23.405 0 22.675 0z" />
            </svg>
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-base sm:text-lg font-display font-extrabold text-white">
              {isRtl ? 'صفحة برامج الإدريسي على فيسبوك' : 'Al-Idrisi Programs on Facebook'}
            </h3>
            <p className="text-xs text-blue-100/95 mt-0.5 leading-relaxed">
              {isRtl
                ? 'تابع أحدث إصدارات وتحديثات برامج الإدريسي وتواصل معنا عبر فيسبوك'
                : 'Follow the latest Al-Idrisi software releases and updates on Facebook'}
            </p>
          </div>
        </div>

        <a
          href={AL_IDRISI_FACEBOOK_URL}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            if (hasAndroidNativeBridge()) {
              e.preventDefault();
              openExternalUrl(AL_IDRISI_FACEBOOK_URL);
            }
          }}
          className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-white hover:bg-blue-50 text-[#0B253C] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors"
        >
          <ExternalLink className="w-4 h-4 shrink-0 text-[#1877F2]" />
          <span>
            {isRtl ? 'فتح صفحة برامج الإدريسي على فيسبوك' : 'Open Al-Idrisi Programs Page'}
          </span>
        </a>
      </div>

      {/* Footer Signature */}
      <p className="text-center text-xs text-slate-500 pb-2">
        {isRtl
          ? `الإدريسي سكان · الإصدار ${APP_VERSION} · ${DESIGNER_CREDIT_AR}`
          : `Al-Idrisi Scan · ${APP_VERSION} · ${DESIGNER_CREDIT_EN}`}
      </p>
    </div>
  );
};

interface MenuRowProps {
  icon: typeof Settings;
  label: string;
  detail?: string;
  highlightDetail?: boolean;
  onClick: () => void;
  Chevron: typeof ChevronLeft;
}

const MenuRow: React.FC<MenuRowProps> = ({
  icon: Icon,
  label,
  detail,
  highlightDetail,
  onClick,
  Chevron,
}) => (
  <button
    type="button"
    onClick={onClick}
    className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer text-start"
  >
    <div className="flex items-center gap-3 min-w-0">
      <Icon className="w-5 h-5 text-slate-700 shrink-0" />
      <span className="text-sm font-semibold text-slate-900 truncate">{label}</span>
    </div>
    <div className="flex items-center gap-1.5 shrink-0">
      {detail && (
        <span
          className={`text-xs font-mono-num truncate max-w-[140px] ${
            highlightDetail ? 'text-teal-700 font-bold' : 'text-slate-400'
          }`}
        >
          {detail}
        </span>
      )}
      <Chevron className="w-4 h-4 text-slate-400 shrink-0" />
    </div>
  </button>
);
