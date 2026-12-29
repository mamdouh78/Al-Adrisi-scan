import {
  GoogleAuthProvider,
  getRedirectResult,
  onAuthStateChanged,
  signInWithCredential,
  signInWithRedirect,
  User,
} from 'firebase/auth';
import {
  auth,
  basicGoogleProvider,
  FIREBASE_OAUTH_CLIENT_ID,
  googleProvider,
  upsertUserProfile,
} from '../firebase';
import { isNewerVersion } from '../config/appInfo';
import { isCapacitorNative, loadApiBaseUrl } from '../config/apiBase';
import {
  closeAndroidAuthPopup,
  openExternalUrl,
  openNativeGoogleAuthDialog,
} from './nativeBridge';
import { GoogleUserProfile, SavedDocumentRecord, SyncSettings } from '../types';

export const DRIVE_FOLDER_NAME = 'الإدريسي سكان';
const DEFAULT_PUBLIC_WEB_CLIENT_ID =
  '206730012940-hkfp405cmkglc7ua9up1t0258v89r3ru.apps.googleusercontent.com';
const DRIVE_SCOPE =
  'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/userinfo.email';
const SETTINGS_KEY = 'al_idrisi_sync_settings_v1';
const PENDING_REDIRECT_KEY = 'idrisi_pending_google_redirect_v1';
const DRIVE_TOKEN_STORAGE_KEY = 'al_idrisi_drive_token_v1';
const TOKEN_EXPIRY_SAFETY_MS = 60 * 1000;
const DEFAULT_TOKEN_TTL_SEC = 3500;

let memoryAccessToken: string | null = null;
let memoryAccessTokenExpiresAt = 0;
let silentRefreshPromise: Promise<string | null> | null = null;
let gsiLoadPromise: Promise<void> | null = null;

function setDriveAccessToken(token: string | null, expiresInSec?: number | null): void {
  const clean = token?.trim() || null;
  if (!clean) {
    memoryAccessToken = null;
    memoryAccessTokenExpiresAt = 0;
    try {
      localStorage.removeItem(DRIVE_TOKEN_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    return;
  }
  const ttlSec =
    typeof expiresInSec === 'number' && Number.isFinite(expiresInSec) && expiresInSec > 120
      ? Math.min(expiresInSec, 86400)
      : DEFAULT_TOKEN_TTL_SEC;
  const expiresAt = Date.now() + ttlSec * 1000;
  memoryAccessToken = clean;
  memoryAccessTokenExpiresAt = expiresAt;
  try {
    localStorage.setItem(
      DRIVE_TOKEN_STORAGE_KEY,
      JSON.stringify({ token: clean, expiresAt })
    );
  } catch {
    // ignore storage errors
  }
}

function hydrateValidDriveToken(): string | null {
  if (memoryAccessToken) {
    if (memoryAccessTokenExpiresAt === 0 || memoryAccessTokenExpiresAt - Date.now() > TOKEN_EXPIRY_SAFETY_MS) {
      return memoryAccessToken;
    }
    setDriveAccessToken(null);
    return null;
  }
  try {
    const raw = localStorage.getItem(DRIVE_TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: unknown; expiresAt?: unknown };
    const token = typeof parsed.token === 'string' ? parsed.token.trim() : '';
    const expiresAt = typeof parsed.expiresAt === 'number' ? parsed.expiresAt : 0;
    if (token && expiresAt - Date.now() > TOKEN_EXPIRY_SAFETY_MS) {
      memoryAccessToken = token;
      memoryAccessTokenExpiresAt = expiresAt;
      return token;
    }
    localStorage.removeItem(DRIVE_TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
  return null;
}

export interface GoogleRedirectOutcome {
  profile: GoogleUserProfile;
  accessToken: string | null;
  idToken: string | null;
}

let redirectResultPromise: Promise<GoogleRedirectOutcome | null> | null = null;

function markPendingGoogleRedirect(): void {
  try {
    sessionStorage.setItem(PENDING_REDIRECT_KEY, String(Date.now()));
  } catch {
    // ignore storage errors
  }
}

function consumePendingGoogleRedirectFlag(): boolean {
  try {
    const raw = sessionStorage.getItem(PENDING_REDIRECT_KEY);
    if (!raw) return false;
    sessionStorage.removeItem(PENDING_REDIRECT_KEY);
    const ts = Number(raw);
    return Number.isFinite(ts) && Date.now() - ts < 10 * 60 * 1000;
  } catch {
    return false;
  }
}

/**
 * Resolves the pending Firebase signInWithRedirect outcome once on page load,
 * extracting the Google OAuth accessToken for Google Drive uploads.
 */
export function consumeGoogleRedirectResult(): Promise<GoogleRedirectOutcome | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (!redirectResultPromise) {
    redirectResultPromise = (async () => {
      const hadPendingRedirect = consumePendingGoogleRedirectFlag();
      if (isCapacitorNative() && !hadPendingRedirect) {
        return null;
      }
      const result = await getRedirectResult(auth);
      if (!result) {
        if (hadPendingRedirect && !auth.currentUser) {
          throw new Error('REDIRECT_RESULT_EMPTY');
        }
        return null;
      }
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const accessToken = credential?.accessToken ?? null;
      const idToken = credential?.idToken ?? null;
      if (accessToken) {
        setDriveAccessToken(accessToken);
      }
      void upsertUserProfile(result.user).catch(() => {});
      return {
        profile: mapFirebaseUserToProfile(result.user),
        accessToken,
        idToken,
      };
    })();
  }
  return redirectResultPromise;
}

interface GoogleTokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (resp: GoogleTokenResponse) => void;
            error_callback?: (err: { type?: string; message?: string }) => void;
          }) => GoogleTokenClient;
          revoke: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

const LEGACY_AUTO_CLIENT_IDS = new Set([
  '959868266181-nv5fq24hib13s7ps76g3mf6u7dr534n6.apps.googleusercontent.com',
  '206730012940-nv5fq24hib13s7ps76g3mf6u7dr534n6.apps.googleusercontent.com',
]);

export function formatSyncedName(
  rawName: string,
  opts: { isFile: boolean; appendSync: boolean }
): string {
  const trimmed = rawName.trim() || (opts.isFile ? 'document.pdf' : DRIVE_FOLDER_NAME);
  if (!opts.appendSync) return trimmed;

  if (!opts.isFile) {
    if (/(?:^|\s|[-_])sync$/i.test(trimmed)) {
      return trimmed;
    }
    return `${trimmed} Sync`;
  }

  const lastDot = trimmed.lastIndexOf('.');
  if (lastDot > 0 && lastDot < trimmed.length - 1) {
    const base = trimmed.slice(0, lastDot).trimEnd();
    const ext = trimmed.slice(lastDot);
    if (/(?:^|\s|[-_])sync$/i.test(base)) {
      return `${base}${ext}`;
    }
    return `${base} Sync${ext}`;
  }

  if (/(?:^|\s|[-_])sync$/i.test(trimmed)) {
    return trimmed;
  }
  return `${trimmed} Sync`;
}

export function loadSyncSettings(): SyncSettings {
  const envClientId =
    (typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: Record<string, string | undefined> }).env
        ?.VITE_GOOGLE_CLIENT_ID) ||
    '';

  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SyncSettings>;
      const storedClientId = (parsed.googleClientId || '').trim();
      const sanitizedStoredClientId = LEGACY_AUTO_CLIENT_IDS.has(storedClientId)
        ? ''
        : storedClientId;
      return {
        googleClientId: (
          sanitizedStoredClientId ||
          envClientId ||
          FIREBASE_OAUTH_CLIENT_ID ||
          ''
        ).trim(),
        autoSync: parsed.autoSync ?? true,
        keepLocalAfterSync: parsed.keepLocalAfterSync ?? true,
        appendSyncSuffix: parsed.appendSyncSuffix ?? true,
        syncScanFolders: parsed.syncScanFolders ?? true,
        targetLocalFolderId: parsed.targetLocalFolderId ?? null,
        demoMode: parsed.demoMode ?? false,
        simulatedOffline: parsed.simulatedOffline ?? false,
        driveFolderId: parsed.driveFolderId,
        driveFolderName: (parsed.driveFolderName || DRIVE_FOLDER_NAME).trim() || DRIVE_FOLDER_NAME,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    googleClientId: (envClientId || FIREBASE_OAUTH_CLIENT_ID || '').trim(),
    autoSync: true,
    keepLocalAfterSync: true,
    appendSyncSuffix: true,
    syncScanFolders: true,
    targetLocalFolderId: null,
    demoMode: false,
    simulatedOffline: false,
    driveFolderName: DRIVE_FOLDER_NAME,
  };
}

export function saveSyncSettings(settings: SyncSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

export function getInMemoryToken(): string | null {
  return hydrateValidDriveToken();
}

export function clearGoogleSession(): void {
  const existing = hydrateValidDriveToken();
  if (existing && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(existing);
    } catch {
      // ignore
    }
  }
  setDriveAccessToken(null);
}

export async function signOutGoogleSession(): Promise<void> {
  clearGoogleSession();
  try {
    await auth.signOut();
  } catch {
    // ignore signOut errors if already signed out
  }
}

function mapFirebaseUserToProfile(user: User): GoogleUserProfile {
  return {
    uid: user.uid,
    name: user.displayName || user.email || 'مستخدم Google',
    email: user.email || '',
    picture: user.photoURL || undefined,
    isDemo: false,
    driveAuthorized: Boolean(hydrateValidDriveToken()),
  };
}

export function subscribeGoogleAuthState(
  onSignedIn: (profile: GoogleUserProfile) => void,
  onSignedOut: () => void
): () => void {
  return onAuthStateChanged(auth, (firebaseUser) => {
    if (firebaseUser) {
      onSignedIn(mapFirebaseUserToProfile(firebaseUser));
    } else {
      setDriveAccessToken(null);
      onSignedOut();
    }
  });
}

function loadGsiScript(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gsiLoadPromise) return gsiLoadPromise;

  gsiLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src^="https://accounts.google.com/gsi/client"]'
    );
    const script = existing ?? document.createElement('script');

    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      gsiLoadPromise = null;
      reject(new Error('GSI_LOAD_TIMEOUT'));
    }, 10000);

    const onReady = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      resolve();
    };

    const onFail = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      gsiLoadPromise = null;
      if (!existing && script.parentNode) {
        script.parentNode.removeChild(script);
      }
      reject(new Error('GSI_LOAD_FAILED'));
    };

    script.addEventListener('load', onReady, { once: true });
    script.addEventListener('error', onFail, { once: true });

    if (!existing) {
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
  });

  return gsiLoadPromise;
}

export function formatGoogleAuthError(err: unknown, lang: 'ar' | 'en'): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = `${code} ${raw}`.toLowerCase();
  const detailSuffix = code && !raw.includes(code) ? ` (${code})` : '';

  if (raw === 'REDIRECT_IFRAME_BLOCKED') {
    return lang === 'ar'
      ? 'لا يمكن إتمام إعادة توجيه Google (signInWithRedirect) داخل إطار المعاينة المدمج لأن Google تمنع الفتح داخل iframe. افتح التطبيق في نافذة متصفح مستقلة لإتمام الربط.'
      : 'Google sign-in redirect cannot run inside an embedded preview iframe (blocked by Google X-Frame-Options). Open the app in a new standalone tab to sign in.';
  }
  if (raw === 'REDIRECT_RESULT_EMPTY') {
    return lang === 'ar'
      ? 'لم تُكتمل عودة تسجيل الدخول من Google (getRedirectResult أعاد نتيجة فارغة). تأكد من فتح التطبيق في نافذة مستقلة والسماح بملفات تعريف الارتباط والتخزين المؤقت للمتصفح وإضافة النطاق في Firebase Authorized domains.'
      : 'Google redirect returned no session (getRedirectResult returned null). Open in a standalone tab, allow browser cookies/storage between Firebase authDomain and this site, and ensure the domain is authorized.';
  }
  if (lower.includes('auth/popup-blocked') || lower.includes('popup_failed_to_open') || lower.includes('popup_blocked')) {
    return lang === 'ar'
      ? `تم حظر نافذة تسجيل دخول Google${detailSuffix}. افتح التطبيق في نافذة جديدة ثم حاول مجدداً.`
      : `Google sign-in was blocked${detailSuffix}. Open the app in a new tab and try again.`;
  }
  if (
    lower.includes('auth/popup-closed-by-user') ||
    lower.includes('auth/cancelled-popup-request') ||
    lower.includes('auth/redirect-cancelled-by-user') ||
    lower.includes('popup_closed') ||
    lower.includes('oauth_cancelled')
  ) {
    return lang === 'ar'
      ? `تم إلغاء أو إغلاق صفحة تسجيل دخول Google قبل إتمام الموافقة والتصريح${detailSuffix}.`
      : `Google sign-in was cancelled or closed before completing authorization${detailSuffix}.`;
  }
  if (lower.includes('auth/unauthorized-domain')) {
    const host =
      typeof window !== 'undefined' && window.location?.hostname
        ? window.location.hostname
        : 'localhost';
    return lang === 'ar'
      ? `نطاق الموقع الحالي (${host}) غير مضاف في Authorized domains بإعدادات Firebase Authentication${detailSuffix}.`
      : `The current domain (${host}) is not authorized in Firebase Authentication settings${detailSuffix}.`;
  }
  if (lower.includes('auth/operation-not-allowed')) {
    return lang === 'ar'
      ? `مزود تسجيل الدخول بحساب Google غير مفعّل في Firebase Authentication لمشروع iscan-517510${detailSuffix}.`
      : `Google Sign-In provider is not enabled in Firebase Authentication for project iscan-517510${detailSuffix}.`;
  }
  if (lower.includes('auth/network-request-failed')) {
    return lang === 'ar'
      ? `تعذّر الاتصال بخوادم Google. تحقق من الإنترنت وحاول مجدداً${detailSuffix}.`
      : `Network error while reaching Google servers. Check your connection and retry${detailSuffix}.`;
  }
  if (raw === 'DRIVE_CONSENT_REQUIRED' || raw === 'NOT_AUTHENTICATED' || raw === 'SESSION_EXPIRED') {
    return lang === 'ar'
      ? 'انتهت صلاحية تصريح Google Drive المؤقت — اضغط على تسجيل الدخول / تجديد تصريح Google للمتابعة.'
      : 'Google Drive authorization token expired — click Sign in / Authorize Drive to continue.';
  }
  if (raw === 'MISSING_CLIENT_ID') {
    return lang === 'ar'
      ? 'أدخل معرّف Google OAuth Client ID صحيح أولاً (أو استخدم وضع المحاكاة التجريبي).'
      : 'Please enter a valid Google OAuth Client ID first (or use Demo Sync Mode).';
  }
  if (raw === 'INVALID_CLIENT_ID_FORMAT') {
    return lang === 'ar'
      ? 'صيغة Google Client ID غير صحيحة — يجب أن ينتهي بـ .apps.googleusercontent.com'
      : 'Invalid Google Client ID format — it should end with .apps.googleusercontent.com';
  }
  if (raw === 'GSI_LOAD_TIMEOUT' || raw === 'GSI_LOAD_FAILED' || raw === 'GSI_UNAVAILABLE') {
    return lang === 'ar'
      ? 'تعذر تحميل خدمة تسجيل دخول Google. تأكد من الاتصال بالإنترنت وعدم حظر accounts.google.com ثم أعد المحاولة.'
      : 'Could not load Google Sign-In script. Check your connection and ensure accounts.google.com is not blocked.';
  }
  if (lower.includes('access_denied') || lower.includes('403')) {
    return lang === 'ar'
      ? `الخطأ 403 (access_denied): شاشة موافقة Google لمشروع iscan-517510 ما زالت في وضع الاختبار أو لا تسمح بهذا الحساب/صلاحية Drive. أضف بريدك في Test users أو انشر التطبيق${detailSuffix}.`
      : `Error 403 (access_denied): Google OAuth consent for iscan-517510 is in Testing mode or restricts the Drive scope. Add your email to Test users / Publish App in Google Cloud${detailSuffix}.`;
  }
  if (lower.includes('origin_mismatch') || lower.includes('redirect_uri_mismatch') || lower.includes('invalid_client')) {
    return lang === 'ar'
      ? `تحقق من إعدادات OAuth في Google Cloud Console وإضافة رابط التطبيق وإعادة التوجيه لمشروع iscan-517510${detailSuffix}.`
      : `Verify OAuth client settings and authorized origins/redirect URIs in Google Cloud Console for iscan-517510${detailSuffix}.`;
  }
  if (raw === 'NATIVE_AUTH_BRIDGE_MISSING') {
    return lang === 'ar'
      ? 'نسخة التطبيق الحالية لا تدعم نافذة تسجيل الدخول المباشرة. يرجى تحديث التطبيق إلى أحدث إصدار.'
      : 'This app build does not support the native Google Sign-In dialog. Please update to the latest APK.';
  }
  if (lower.includes('disallowed_useragent')) {
    return lang === 'ar'
      ? 'رفضت Google فتح تسجيل الدخول داخل WebView (disallowed_useragent). تأكد من تحديث نسخة الأندرويد أو نشر رابط التطبيق المشترك.'
      : 'Google rejected WebView sign-in (disallowed_useragent). Update the Android app or publish the hosted web relay.';
  }
  if (code && raw) {
    return `${code}: ${raw}`;
  }
  return raw || code || (lang === 'ar' ? 'تعذّر تسجيل الدخول بحساب Google.' : 'Google Sign-In failed.');
}

const HOSTED_PRE_RELAY_ORIGIN =
  'https://ais-pre-batdjc6dtnkubt7mf5i2rw-494460876176.europe-west2.run.app';

export const FIREBASE_AUTHORIZED_DOMAINS_URL =
  'https://console.firebase.google.com/project/iscan-517510/authentication/settings';

export const GOOGLE_OAUTH_CONSENT_URL =
  'https://console.cloud.google.com/apis/credentials/consent?project=iscan-517510';

export const GOOGLE_OAUTH_CREDENTIALS_URL =
  'https://console.cloud.google.com/apis/credentials?project=iscan-517510';

async function probeHostedRelayOrigin(origin: string, requireModernRelay: boolean): Promise<boolean> {
  const clean = origin.trim().replace(/\/+$/, '');
  if (!clean.startsWith('https://')) return false;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 1400);
  try {
    const endpoint = requireModernRelay ? '/api/version' : '/api/health';
    const res = await fetch(`${clean}${endpoint}?_t=${Date.now()}`, {
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return false;
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      rawVersion?: string;
      version?: string;
    } | null;
    if (!requireModernRelay) {
      return Boolean(data?.ok);
    }
    const ver = data?.rawVersion || data?.version || '';
    // Ensure hosted relay isn't running stale pre-1.7.11 code
    return Boolean(ver && !isNewerVersion('1.7.11', ver));
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function resolveReachableHostedAuthOrigin(): Promise<string | null> {
  const customApiBase = loadApiBaseUrl();
  if (customApiBase && (await probeHostedRelayOrigin(customApiBase, false))) {
    return customApiBase.replace(/\/+$/, '');
  }
  if (await probeHostedRelayOrigin(HOSTED_PRE_RELAY_ORIGIN, true)) {
    return HOSTED_PRE_RELAY_ORIGIN;
  }
  return null;
}

export async function signInWithGoogleCredentialTokens(
  idToken?: string | null,
  accessToken?: string | null,
  expiresInSec?: number | null
): Promise<GoogleUserProfile> {
  const cleanId = idToken?.trim() || null;
  const cleanAccess = accessToken?.trim() || null;
  if (!cleanId && !cleanAccess) {
    throw new Error('MISSING_OAUTH_CREDENTIALS');
  }
  const cred = GoogleAuthProvider.credential(cleanId, cleanAccess);
  const result = await signInWithCredential(auth, cred);
  if (cleanAccess) {
    setDriveAccessToken(cleanAccess, expiresInSec);
  }
  void upsertUserProfile(result.user).catch(() => {});
  return mapFirebaseUserToProfile(result.user);
}

export function extractTokensFromAuthCallbackUrl(rawUrl: string): {
  idToken: string | null;
  accessToken: string | null;
  expiresInSec: number | null;
  error: string | null;
} {
  try {
    const hashIdx = rawUrl.indexOf('#');
    const queryIdx = rawUrl.indexOf('?');
    const fragment = hashIdx >= 0 ? rawUrl.slice(hashIdx + 1) : '';
    const search =
      queryIdx >= 0
        ? rawUrl.slice(queryIdx + 1, hashIdx >= 0 && hashIdx > queryIdx ? hashIdx : undefined)
        : '';
    const params = new URLSearchParams(fragment || search);
    const rawExpires = params.get('expires_in');
    const parsedExpires = rawExpires ? Number.parseInt(rawExpires, 10) : NaN;
    return {
      idToken: params.get('id_token'),
      accessToken: params.get('access_token'),
      expiresInSec: Number.isFinite(parsedExpires) && parsedExpires > 0 ? parsedExpires : null,
      error: params.get('error'),
    };
  } catch {
    return { idToken: null, accessToken: null, expiresInSec: null, error: null };
  }
}

/**
 * Primary 1-Click Google Sign-In via Firebase Auth Redirect:
 * Redirects to Google account chooser & consent screen (including https://www.googleapis.com/auth/drive.file);
 * upon returning, `consumeGoogleRedirectResult()` reads `getRedirectResult(auth)` and extracts `accessToken`.
 */
export async function signInWithGoogleFirebase(
  includeDriveScope = true
): Promise<void> {
  if (!isCapacitorNative() && typeof window !== 'undefined' && window.self !== window.top) {
    throw new Error('REDIRECT_IFRAME_BLOCKED');
  }
  const provider = includeDriveScope ? googleProvider : basicGoogleProvider;
  markPendingGoogleRedirect();
  try {
    await signInWithRedirect(auth, provider);
  } catch (err) {
    consumePendingGoogleRedirectFlag();
    throw err;
  } finally {
    closeAndroidAuthPopup();
  }
}

/**
 * On Android APK: if an authorized hosted origin (e.g. Cloud Run Shared App URL or user's server)
 * is reachable, opens Chrome to complete Google sign-in on that authorized domain and returns tokens
 * via `alidrisiscan://auth-callback#id_token=...&access_token=...`.
 */
export async function launchHostedMobileAuthIfAvailable(
  includeDriveScope = true
): Promise<boolean> {
  if (!isCapacitorNative()) return false;
  const hostedOrigin = await resolveReachableHostedAuthOrigin();
  if (!hostedOrigin) return false;
  const authRelayUrl = `${hostedOrigin}/?mobile_auth=1&return_scheme=alidrisiscan&include_drive=${
    includeDriveScope ? '1' : '0'
  }`;
  return openExternalUrl(authRelayUrl);
}

export function buildNativeGoogleOAuthUrl(includeDriveScope = true): string {
  const settings = loadSyncSettings();
  const clientId = (settings.googleClientId || DEFAULT_PUBLIC_WEB_CLIENT_ID).trim();
  const nonce = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: 'https://iscan-517510.firebaseapp.com/__/auth/handler',
    response_type: 'token id_token',
    scope: includeDriveScope ? DRIVE_SCOPE : 'openid email profile',
    nonce,
    prompt: 'select_account',
    include_granted_scopes: 'true',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export function launchNativeGoogleAuthDialog(includeDriveScope = true): boolean {
  if (!isCapacitorNative()) return false;
  return openNativeGoogleAuthDialog(buildNativeGoogleOAuthUrl(includeDriveScope));
}

export function buildMobileAuthCallbackUrl(
  returnScheme = 'alidrisiscan',
  idToken?: string | null,
  accessToken?: string | null
): string {
  const params = new URLSearchParams();
  if (idToken) params.set('id_token', idToken);
  if (accessToken) params.set('access_token', accessToken);
  return `${returnScheme}://auth-callback#${params.toString()}`;
}

export async function runWebMobileAuthRelay(includeDriveScope = true): Promise<void> {
  const provider = includeDriveScope ? googleProvider : basicGoogleProvider;
  markPendingGoogleRedirect();
  try {
    await signInWithRedirect(auth, provider);
  } catch (err) {
    consumePendingGoogleRedirectFlag();
    throw err;
  }
}

/**
 * Optional direct GSI OAuth client flow when a custom Google OAuth Client ID is explicitly provided.
 */
export async function signInWithGoogleOAuth(clientId: string): Promise<GoogleUserProfile> {
  const trimmed = clientId.trim();
  if (!trimmed) {
    throw new Error('MISSING_CLIENT_ID');
  }
  if (!trimmed.endsWith('.apps.googleusercontent.com') && !trimmed.includes('googleusercontent.com')) {
    throw new Error('INVALID_CLIENT_ID_FORMAT');
  }

  await loadGsiScript();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('GSI_UNAVAILABLE');
  }

  const tokenResult = await new Promise<{ token: string; expiresInSec: number | null }>((resolve, reject) => {
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('OAUTH_CANCELLED'));
    }, 45000);

    const finishErr = (msg: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      reject(new Error(msg));
    };

    const client = oauth2.initTokenClient({
      client_id: trimmed,
      scope: DRIVE_SCOPE,
      callback: (resp) => {
        if (settled) return;
        if (resp.error || !resp.access_token) {
          finishErr(resp.error_description || resp.error || 'OAUTH_CANCELLED');
          return;
        }
        settled = true;
        window.clearTimeout(timeoutId);
        const parsedExp =
          typeof resp.expires_in === 'number'
            ? resp.expires_in
            : Number.parseInt(String(resp.expires_in ?? ''), 10);
        resolve({
          token: resp.access_token,
          expiresInSec: Number.isFinite(parsedExp) && parsedExp > 0 ? parsedExp : null,
        });
      },
      error_callback: (err) => {
        finishErr(err.type || err.message || 'OAUTH_POPUP_ERROR');
      },
    });
    client.requestAccessToken({ prompt: 'select_account' });
  });

  const token = tokenResult.token;
  setDriveAccessToken(token, tokenResult.expiresInSec);

  try {
    const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (profileRes.ok) {
      const info = (await profileRes.json()) as {
        name?: string;
        email?: string;
        picture?: string;
      };
      return {
        name: info.name || info.email || 'Google User',
        email: info.email || '',
        picture: info.picture,
        isDemo: false,
        driveAuthorized: true,
      };
    }
  } catch {
    // Fallback profile if userinfo endpoint is unreachable while Drive token succeeded
  }

  return {
    name: 'Google Drive User',
    email: 'Connected via Google Drive',
    isDemo: false,
    driveAuthorized: true,
  };
}

export function createDemoGoogleProfile(): GoogleUserProfile {
  return {
    name: 'مستخدم الإدريسي (وضع التجربة)',
    email: 'demo.drive@alidrissi-scan.app',
    isDemo: true,
    driveAuthorized: true,
  };
}

export async function requestInteractiveDriveToken(
  customClientId?: string
): Promise<string | null> {
  const existing = hydrateValidDriveToken();
  if (existing) return existing;
  if (isCapacitorNative()) return null;
  if (silentRefreshPromise) return silentRefreshPromise;

  const clientId = (
    customClientId ||
    loadSyncSettings().googleClientId ||
    FIREBASE_OAUTH_CLIENT_ID ||
    DEFAULT_PUBLIC_WEB_CLIENT_ID
  ).trim();
  if (!clientId) return null;

  silentRefreshPromise = (async () => {
    try {
      await loadGsiScript();
      const oauth2 = window.google?.accounts?.oauth2;
      if (!oauth2) return null;

      const result = await new Promise<{ token: string; expiresInSec: number | null } | null>((resolve) => {
        let settled = false;
        const timer = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            resolve(null);
          }
        }, 12000);

        const finish = (val: { token: string; expiresInSec: number | null } | null) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          resolve(val);
        };

        const client = oauth2.initTokenClient({
          client_id: clientId,
          scope: DRIVE_SCOPE,
          callback: (resp) => {
            if (!resp.access_token) {
              finish(null);
              return;
            }
            const parsedExp =
              typeof resp.expires_in === 'number'
                ? resp.expires_in
                : Number.parseInt(String(resp.expires_in ?? ''), 10);
            finish({
              token: resp.access_token,
              expiresInSec: Number.isFinite(parsedExp) && parsedExp > 0 ? parsedExp : null,
            });
          },
          error_callback: () => finish(null),
        });
        client.requestAccessToken({ prompt: '' });
      });

      if (result?.token) {
        setDriveAccessToken(result.token, result.expiresInSec);
        return result.token;
      }
      return null;
    } catch {
      return null;
    } finally {
      silentRefreshPromise = null;
    }
  })();

  return silentRefreshPromise;
}

export async function ensureDriveAccessToken(
  customClientId?: string
): Promise<string | null> {
  const cached = hydrateValidDriveToken();
  if (cached) return cached;
  if (isCapacitorNative()) return null;
  if (!auth.currentUser) return null;
  return requestInteractiveDriveToken(customClientId);
}

export interface DriveFolderOption {
  id: string;
  name: string;
}

export async function listDriveFolders(): Promise<DriveFolderOption[]> {
  const accessToken = hydrateValidDriveToken();
  if (!accessToken) {
    throw new Error('DRIVE_CONSENT_REQUIRED');
  }
  const q = encodeURIComponent("mimeType = 'application/vnd.google-apps.folder' and trashed = false");
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&pageSize=30&fields=files(id,name)&spaces=drive`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (res.status === 401) {
    setDriveAccessToken(null);
    throw new Error('SESSION_EXPIRED');
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Drive folders search failed (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as { files?: { id?: string; name?: string }[] };
  return (data.files ?? [])
    .filter((f) => Boolean(f.id && f.name))
    .map((f) => ({ id: String(f.id), name: String(f.name) }));
}

/**
 * Finds or creates the dedicated sync folder in Google Drive.
 */
export async function ensureDriveAppFolder(
  folderName = DRIVE_FOLDER_NAME,
  isDemo = false,
  existingFolderId?: string
): Promise<string> {
  if (isDemo) {
    await new Promise((r) => setTimeout(r, 300));
    return 'demo-folder-al-idrisi-scan';
  }

  const accessToken = hydrateValidDriveToken();
  if (!accessToken) {
    throw new Error('DRIVE_CONSENT_REQUIRED');
  }

  if (existingFolderId && !existingFolderId.startsWith('demo-')) {
    try {
      const verifyRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(existingFolderId)}?fields=id,name,trashed`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
      if (verifyRes.status === 401) {
        setDriveAccessToken(null);
        throw new Error('SESSION_EXPIRED');
      }
      if (verifyRes.ok) {
        const meta = (await verifyRes.json()) as { id?: string; name?: string; trashed?: boolean };
        if (meta.id && !meta.trashed) {
          if (folderName && meta.name !== folderName) {
            await renameDriveFile(meta.id, folderName).catch(() => {});
          }
          return meta.id;
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'SESSION_EXPIRED') {
        throw err;
      }
    }
  }

  const query = encodeURIComponent(
    `mimeType = 'application/vnd.google-apps.folder' and name = '${folderName.replace(/'/g, "\\'")}' and trashed = false`
  );

  const listRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)&spaces=drive`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (listRes.status === 401) {
    setDriveAccessToken(null);
    throw new Error('SESSION_EXPIRED');
  }

  if (!listRes.ok) {
    const errText = await listRes.text().catch(() => '');
    throw new Error(`Drive search failed (${listRes.status}): ${errText}`);
  }

  const listData = (await listRes.json()) as { files?: { id: string; name: string }[] };
  if (listData.files && listData.files.length > 0) {
    return listData.files[0].id;
  }

  // Create folder
  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });

  if (createRes.status === 401) {
    setDriveAccessToken(null);
    throw new Error('SESSION_EXPIRED');
  }

  if (!createRes.ok) {
    const errText = await createRes.text().catch(() => '');
    throw new Error(`Drive folder creation failed (${createRes.status}): ${errText}`);
  }

  const created = (await createRes.json()) as { id: string };
  return created.id;
}

/**
 * Uploads a saved PDF, Word, Excel or CSV document into the configured Google Drive folder.
 */
export async function uploadDocumentToDrive(
  doc: SavedDocumentRecord,
  folderId: string,
  isDemo: boolean
): Promise<{ driveFileId: string; driveWebLink?: string }> {
  if (isDemo) {
    await new Promise((r) => setTimeout(r, 550));
    const fakeId = `demo-drive-${doc.id.slice(-8)}`;
    return {
      driveFileId: fakeId,
      driveWebLink: undefined,
    };
  }

  const accessToken = hydrateValidDriveToken();
  if (!accessToken) {
    throw new Error('DRIVE_CONSENT_REQUIRED');
  }

  const metadata = {
    name: doc.name,
    parents: [folderId],
    mimeType: doc.mimeType,
  };

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  form.append('file', doc.blob, doc.name);

  const uploadRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: form,
    }
  );

  if (uploadRes.status === 401) {
    setDriveAccessToken(null);
    throw new Error('SESSION_EXPIRED');
  }

  if (!uploadRes.ok) {
    const errText = await uploadRes.text().catch(() => '');
    throw new Error(`Drive upload failed (${uploadRes.status}): ${errText}`);
  }

  const uploaded = (await uploadRes.json()) as { id: string; webViewLink?: string };
  return {
    driveFileId: uploaded.id,
    driveWebLink: uploaded.webViewLink,
  };
}

async function recompressDataUrlForSync(
  dataUrl: string,
  maxDim = 1600,
  quality = 0.78
): Promise<string> {
  if (!dataUrl || !dataUrl.startsWith('data:image/') || dataUrl.length < 350_000) {
    return dataUrl;
  }
  return await new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const w0 = img.naturalWidth || 1;
        const h0 = img.naturalHeight || 1;
        const scale = Math.min(1, maxDim / Math.max(w0, h0));
        const w = Math.max(1, Math.round(w0 * scale));
        const h = Math.max(1, Math.round(h0 * scale));
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const compact = c.toDataURL('image/jpeg', quality);
        c.width = 1;
        c.height = 1;
        resolve(compact.length < dataUrl.length ? compact : dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/**
 * Compresses oversized base64 page images inside a ScanBatchFolder payload before Drive sync
 * so uploads complete significantly faster and use far less cloud storage.
 */
export async function compactScanBatchForDrive<
  T extends { pages: Array<{ originalDataUrl: string; processedDataUrl: string }> }
>(batch: T): Promise<T> {
  const nextPages = await Promise.all(
    batch.pages.map(async (page) => {
      const processed = await recompressDataUrlForSync(page.processedDataUrl, 1600, 0.78);
      // Avoid duplicating identical base64 strings
      const original =
        page.originalDataUrl === page.processedDataUrl
          ? processed
          : await recompressDataUrlForSync(page.originalDataUrl, 1400, 0.72);
      return {
        ...page,
        originalDataUrl: original,
        processedDataUrl: processed,
      };
    })
  );
  return { ...batch, pages: nextPages };
}

export async function uploadJsonPackageToDrive(
  filename: string,
  payload: unknown,
  folderId: string,
  existingDriveFileId?: string,
  isDemo = false
): Promise<{ driveFileId: string; driveWebLink?: string }> {
  if (isDemo) {
    await new Promise((r) => setTimeout(r, 250));
    return { driveFileId: existingDriveFileId || `demo-batch-${Date.now()}` };
  }
  const accessToken = hydrateValidDriveToken();
  if (!accessToken) {
    throw new Error('DRIVE_CONSENT_REQUIRED');
  }

  const jsonBlob = new Blob([JSON.stringify(payload)], { type: 'application/json' });

  if (existingDriveFileId && !existingDriveFileId.startsWith('demo-')) {
    const updateForm = new FormData();
    updateForm.append(
      'metadata',
      new Blob([JSON.stringify({ name: filename, mimeType: 'application/json' })], {
        type: 'application/json',
      })
    );
    updateForm.append('file', jsonBlob, filename);

    const patchRes = await fetch(
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingDriveFileId)}?uploadType=multipart&fields=id,webViewLink`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${accessToken}` },
        body: updateForm,
      }
    );
    if (patchRes.status === 401) {
      setDriveAccessToken(null);
      throw new Error('SESSION_EXPIRED');
    }
    if (patchRes.ok) {
      const updated = (await patchRes.json()) as { id: string; webViewLink?: string };
      return { driveFileId: updated.id, driveWebLink: updated.webViewLink };
    }
    // If file was trashed/deleted remotely (404), recreate it below
    if (patchRes.status !== 404) {
      const errText = await patchRes.text().catch(() => '');
      throw new Error(`Drive package update failed (${patchRes.status}): ${errText}`);
    }
  }

  const form = new FormData();
  form.append(
    'metadata',
    new Blob(
      [
        JSON.stringify({
          name: filename,
          parents: [folderId],
          mimeType: 'application/json',
        }),
      ],
      { type: 'application/json' }
    )
  );
  form.append('file', jsonBlob, filename);

  const createRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: form,
    }
  );
  if (createRes.status === 401) {
    setDriveAccessToken(null);
    throw new Error('SESSION_EXPIRED');
  }
  if (!createRes.ok) {
    const errText = await createRes.text().catch(() => '');
    throw new Error(`Drive package upload failed (${createRes.status}): ${errText}`);
  }
  const created = (await createRes.json()) as { id: string; webViewLink?: string };
  return { driveFileId: created.id, driveWebLink: created.webViewLink };
}

export async function downloadDriveJson<T>(driveFileId: string): Promise<T> {
  const blob = await downloadDriveFileBlob(driveFileId);
  const text = await blob.text();
  return JSON.parse(text) as T;
}

export async function renameDriveFile(driveFileId: string, newName: string): Promise<void> {
  const accessToken = hydrateValidDriveToken();
  if (!accessToken || !driveFileId || !newName.trim()) return;
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: newName.trim() }),
    }
  );
  if (res.status === 401) {
    setDriveAccessToken(null);
    throw new Error('SESSION_EXPIRED');
  }
}

export interface RemoteDriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  webViewLink?: string;
  createdTimeMs: number;
}

export async function listDriveAppFolderFiles(
  folderId: string
): Promise<RemoteDriveFileItem[]> {
  const accessToken = hydrateValidDriveToken();
  if (!accessToken || !folderId) return [];

  const q = encodeURIComponent(
    `'${folderId.replace(/'/g, "\\'")}' in parents and mimeType != 'application/vnd.google-apps.folder' and trashed = false`
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=createdTime desc&pageSize=80&fields=files(id,name,mimeType,size,webViewLink,createdTime)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (res.status === 401) {
    setDriveAccessToken(null);
    throw new Error('SESSION_EXPIRED');
  }
  if (!res.ok) return [];
  const data = (await res.json()) as {
    files?: Array<{
      id?: string;
      name?: string;
      mimeType?: string;
      size?: string;
      webViewLink?: string;
      createdTime?: string;
    }>;
  };
  return (data.files ?? [])
    .filter((f) => Boolean(f.id && f.name))
    .map((f) => ({
      id: String(f.id),
      name: String(f.name),
      mimeType: String(f.mimeType || 'application/pdf'),
      sizeBytes: Number(f.size || 0) || 0,
      webViewLink: f.webViewLink,
      createdTimeMs: f.createdTime ? Date.parse(f.createdTime) || Date.now() : Date.now(),
    }));
}

export async function downloadDriveFileBlob(driveFileId: string): Promise<Blob> {
  const accessToken = hydrateValidDriveToken();
  if (!accessToken) {
    throw new Error('DRIVE_CONSENT_REQUIRED');
  }
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (res.status === 401) {
    setDriveAccessToken(null);
    throw new Error('SESSION_EXPIRED');
  }
  if (!res.ok) {
    throw new Error(`Drive download failed (${res.status})`);
  }
  return res.blob();
}

export async function trashDriveFile(driveFileId: string): Promise<void> {
  const accessToken = hydrateValidDriveToken();
  if (!accessToken || !driveFileId) return;
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ trashed: true }),
    }
  );
  if (res.status === 401) {
    setDriveAccessToken(null);
  }
}
