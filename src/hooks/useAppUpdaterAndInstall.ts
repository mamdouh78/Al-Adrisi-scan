import { useCallback, useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { APP_VERSION, isNewerVersion } from '../config/appInfo';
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
  const [isApplyingUpdate, setIsApplyingUpdate] = useState(false);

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
    const baseVersionUrl = buildApiUrl('/api/version');
    if (nativeApp && baseVersionUrl.startsWith('/')) {
      return null;
    }
    const separator = baseVersionUrl.includes('?') ? '&' : '?';
    const bustUrl = `${baseVersionUrl}${separator}_v=${Date.now()}`;
    try {
      const res = await fetch(bustUrl, {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache',
        },
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { version?: string; rawVersion?: string };
      const resolved = data?.version || (data?.rawVersion ? `v${data.rawVersion}` : null);
      if (resolved) {
        setServerVersion(resolved);
        return resolved;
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
            if (r.waiting) {
              setNeedRefresh(true);
              setCheckState('update-available');
            }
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
      let reg = registrationRef.current;
      if (!reg && !nativeApp && 'serviceWorker' in navigator) {
        reg = (await navigator.serviceWorker.getRegistration().catch(() => undefined)) ?? null;
        if (reg) {
          registrationRef.current = reg;
        }
      }
      if (reg) {
        await reg.update().catch(() => {});
      }
      const swWaiting = Boolean(reg?.waiting);
      if (swWaiting) {
        setNeedRefresh(true);
      }

      const remoteVer = await fetchServerVersion();
      setLastCheckedAt(Date.now());

      const hasNewServerVer = isNewerVersion(remoteVer, APP_VERSION);
      if (needRefresh || swWaiting || hasNewServerVer) {
        setCheckState('update-available');
        setDismissedBanner(false);
      } else {
        setCheckState('up-to-date');
      }
    } catch {
      setCheckState('up-to-date');
    }
  }, [fetchServerVersion, nativeApp, needRefresh]);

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
    if (isApplyingUpdate) return;
    setIsApplyingUpdate(true);
    try {
      if (!nativeApp && 'serviceWorker' in navigator) {
        const reg =
          registrationRef.current ||
          (await navigator.serviceWorker.getRegistration().catch(() => undefined)) ||
          null;

        if (reg) {
          await reg.update().catch(() => {});
        }

        if (updateSwFnRef.current && (needRefresh || reg?.waiting)) {
          await Promise.race([
            updateSwFnRef.current(true),
            new Promise((resolve) => setTimeout(resolve, 1800)),
          ]);
        }

        if (reg?.waiting) {
          await new Promise<void>((resolve) => {
            let resolved = false;
            const finish = () => {
              if (!resolved) {
                resolved = true;
                resolve();
              }
            };
            navigator.serviceWorker.addEventListener('controllerchange', finish, { once: true });
            reg.waiting?.postMessage({ type: 'SKIP_WAITING' });
            setTimeout(finish, 1200);
          });
        }
      }

      // Clear HTTP/SW caches while keeping IndexedDB & localStorage data intact
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // fallback to direct reload
    }
    window.location.reload();
  }, [isApplyingUpdate, nativeApp, needRefresh]);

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
    needRefresh || isNewerVersion(serverVersion, APP_VERSION);

  return {
    currentVersion: APP_VERSION,
    latestVersion: serverVersion || APP_VERSION,
    updateAvailable,
    isApplyingUpdate,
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
