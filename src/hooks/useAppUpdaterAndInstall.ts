import { useCallback, useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { APP_VERSION } from '../config/appInfo';
import { buildApiUrl, isCapacitorNative } from '../config/apiBase';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type UpdateCheckState = 'idle' | 'checking' | 'up-to-date' | 'update-available' | 'offline';

export function useAppUpdaterAndInstall() {
  const nativeApp = isCapacitorNative();

  // PWA Install State
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(nativeApp);
  const [isIOS, setIsIOS] = useState(false);

  // SW & Version Update State
  const [needRefresh, setNeedRefresh] = useState(false);
  const [offlineReady, setOfflineReady] = useState(nativeApp);
  const [serverVersion, setServerVersion] = useState<string | null>(null);
  const [checkState, setCheckState] = useState<UpdateCheckState>('idle');
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const [dismissedBanner, setDismissedBanner] = useState(false);

  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const updateSwFnRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);

  useEffect(() => {
    const isStandalone =
      nativeApp ||
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, [nativeApp]);

  const fetchServerVersion = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return null;
    }
    const versionUrl = buildApiUrl('/api/version');
    if (nativeApp && versionUrl.startsWith('/')) {
      return null;
    }
    try {
      const res = await fetch(versionUrl, { cache: 'no-store' });
      if (!res.ok) return null;
      const data = (await res.json()) as { version?: string };
      if (data?.version) {
        setServerVersion(data.version);
        return data.version;
      }
      return null;
    } catch {
      return null;
    }
  }, [nativeApp]);

  useEffect(() => {
    if (nativeApp) {
      return;
    }
    try {
      const updateSW = registerSW({
        immediate: true,
        onNeedRefresh() {
          setNeedRefresh(true);
          setCheckState('update-available');
          setDismissedBanner(false);
        },
        onOfflineReady() {
          setOfflineReady(true);
        },
        onRegisteredSW(_swUrl, r) {
          if (r) {
            registrationRef.current = r;
          }
        },
      });
      updateSwFnRef.current = updateSW;
    } catch {
      // Service worker unsupported or blocked in restricted context
    }
  }, [nativeApp]);

  const checkForUpdates = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setCheckState('offline');
      return;
    }

    setCheckState('checking');
    try {
      if (registrationRef.current) {
        await registrationRef.current.update().catch(() => {});
      }
      const remoteVer = await fetchServerVersion();
      setLastCheckedAt(Date.now());

      const hasNewServerVer = Boolean(remoteVer && remoteVer !== APP_VERSION);
      if (needRefresh || hasNewServerVer) {
        setCheckState('update-available');
        setDismissedBanner(false);
      } else {
        setCheckState('up-to-date');
      }
    } catch {
      setCheckState('up-to-date');
    }
  }, [fetchServerVersion, needRefresh]);

  // Check for updates periodically & when app returns to foreground
  useEffect(() => {
    fetchServerVersion();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkForUpdates();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    const interval = setInterval(() => {
      checkForUpdates();
    }, 15 * 60 * 1000);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(interval);
    };
  }, [checkForUpdates, fetchServerVersion]);

  const applyUpdate = useCallback(async () => {
    try {
      if (updateSwFnRef.current && needRefresh) {
        await updateSwFnRef.current(true);
        return;
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // fallback to reload
    }
    window.location.reload();
  }, [needRefresh]);

  const installApp = useCallback(async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  }, [deferredPrompt]);

  const updateAvailable =
    needRefresh || Boolean(serverVersion && serverVersion !== APP_VERSION);

  return {
    currentVersion: APP_VERSION,
    latestVersion: serverVersion || APP_VERSION,
    updateAvailable,
    offlineReady,
    checkState,
    lastCheckedAt,
    dismissedBanner,
    setDismissedBanner,
    checkForUpdates,
    applyUpdate,
    isInstallable: !!deferredPrompt,
    isInstalled,
    isIOS,
    installApp,
  };
}
