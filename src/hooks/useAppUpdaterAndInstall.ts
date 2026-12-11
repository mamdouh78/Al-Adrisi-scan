import { useCallback, useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import {
  APP_VERSION,
  isNewerVersion,
  loadGithubRepo,
  normalizeGithubRepoSlug,
  saveGithubRepo,
} from '../config/appInfo';
import { buildApiUrl, isCapacitorNative } from '../config/apiBase';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type UpdateCheckState =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'update-available'
  | 'needs-repo'
  | 'offline';

interface GithubAsset {
  name?: string;
  browser_download_url?: string;
}

interface GithubReleasePayload {
  tag_name?: string;
  html_url?: string;
  assets?: GithubAsset[];
}

interface GithubUpdateResult {
  repo: string;
  version: string | null;
  downloadUrl: string | null;
}

const DEFAULT_GITHUB_OWNER_HINT = 'mamdouh78';

function isLikelyWindowsDesktop(): boolean {
  if (typeof window === 'undefined' || isCapacitorNative()) return false;
  const host = window.location.hostname;
  const ua = window.navigator.userAgent.toLowerCase();
  return (
    (host === 'localhost' || host === '127.0.0.1') &&
    window.location.port !== '3000' &&
    ua.includes('windows')
  );
}

async function fetchWithTimeout(url: string, timeoutMs = 6500): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      cache: 'no-store',
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timer);
  }
}

async function discoverGithubRepoForOwner(): Promise<string> {
  try {
    const res = await fetchWithTimeout(
      `https://api.github.com/users/${DEFAULT_GITHUB_OWNER_HINT}/repos?sort=updated&per_page=30`,
      5500
    );
    if (!res.ok) return '';
    const repos = (await res.json()) as {
      full_name?: string;
      name?: string;
      description?: string | null;
      fork?: boolean;
    }[];
    if (!Array.isArray(repos)) return '';

    const match = repos.find((r) => {
      const hay = `${r.name || ''} ${r.description || ''}`.toLowerCase();
      if (hay.includes('quran') && !hay.includes('idrisi') && !hay.includes('scan')) {
        return false;
      }
      return (
        hay.includes('idrisi') ||
        hay.includes('iscan') ||
        hay.includes('scan') ||
        hay.includes('إدريسي')
      );
    });
    if (match?.full_name) {
      return saveGithubRepo(match.full_name);
    }
  } catch {
    // ignore discovery network/rate-limit errors
  }
  return '';
}

async function queryGithubUpdates(
  repoInput: string,
  preferApk: boolean,
  preferExe: boolean
): Promise<GithubUpdateResult> {
  let repo = normalizeGithubRepoSlug(repoInput);
  if (!repo) {
    repo = await discoverGithubRepoForOwner();
  }
  if (!repo) {
    return { repo: '', version: null, downloadUrl: null };
  }

  let releaseVersion: string | null = null;
  let releaseDownloadUrl: string | null = null;
  let releasePageUrl: string | null = null;

  const releasePromise = fetchWithTimeout(
    `https://api.github.com/repos/${repo}/releases/latest`,
    6500
  )
    .then(async (res) => {
      if (!res.ok) return;
      const data = (await res.json()) as GithubReleasePayload;
      if (data?.tag_name) {
        const cleanTag = data.tag_name.trim();
        releaseVersion = cleanTag.startsWith('v') ? cleanTag : `v${cleanTag}`;
      }
      if (data?.html_url) {
        releasePageUrl = data.html_url;
      }
      if (Array.isArray(data?.assets)) {
        if (preferApk) {
          const releaseApk = data.assets.find((a) =>
            a.name?.toLowerCase().endsWith('-release.apk')
          );
          const anyApk = data.assets.find((a) => a.name?.toLowerCase().endsWith('.apk'));
          releaseDownloadUrl =
            releaseApk?.browser_download_url || anyApk?.browser_download_url || null;
        } else if (preferExe) {
          const exeAsset = data.assets.find((a) => a.name?.toLowerCase().endsWith('.exe'));
          releaseDownloadUrl = exeAsset?.browser_download_url || null;
        }
      }
    })
    .catch(() => {});

  let branchVersion: string | null = null;
  const branchPromise = (async () => {
    for (const branch of ['main', 'master']) {
      try {
        const res = await fetchWithTimeout(
          `https://raw.githubusercontent.com/${repo}/${branch}/package.json?_v=${Date.now()}`,
          5500
        );
        if (!res.ok) continue;
        const pkg = (await res.json()) as { version?: string };
        if (pkg?.version) {
          const clean = String(pkg.version).trim().replace(/^v/i, '');
          branchVersion = `v${clean}`;
          return;
        }
      } catch {
        // try next branch
      }
    }
  })();

  await Promise.all([releasePromise, branchPromise]);

  let bestVersion: string | null = releaseVersion;
  let bestUrl: string | null = releaseDownloadUrl || releasePageUrl;

  if (branchVersion && (!bestVersion || isNewerVersion(branchVersion, bestVersion))) {
    bestVersion = branchVersion;
    // If branch package.json is newer than the latest tagged Release, point to Actions / Releases
    if (!releaseVersion || isNewerVersion(branchVersion, releaseVersion)) {
      bestUrl = `https://github.com/${repo}/actions`;
    }
  }

  if (!bestUrl && bestVersion) {
    bestUrl = `https://github.com/${repo}/releases`;
  }

  return {
    repo,
    version: bestVersion,
    downloadUrl: bestUrl,
  };
}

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
  const [githubRepo, setGithubRepo] = useState<string>(() => loadGithubRepo());
  const [remoteReleaseUrl, setRemoteReleaseUrl] = useState<string | null>(null);
  const [isDesktopApp, setIsDesktopApp] = useState<boolean>(() => isLikelyWindowsDesktop());
  const [checkState, setCheckState] = useState<UpdateCheckState>('idle');
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const [dismissedBanner, setDismissedBanner] = useState(false);
  const [isApplyingUpdate, setIsApplyingUpdate] = useState(false);

  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const updateSwFnRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);

  useEffect(() => {
    const isStandalone =
      nativeApp ||
      isDesktopApp ||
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
  }, [isDesktopApp, nativeApp]);

  const fetchServerVersion = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { version: null as string | null, isDesktop: isDesktopApp };
    }
    const baseVersionUrl = buildApiUrl('/api/version');
    if (nativeApp && baseVersionUrl.startsWith('/')) {
      return { version: null as string | null, isDesktop: false };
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
      if (!res.ok) return { version: null as string | null, isDesktop: isDesktopApp };
      const data = (await res.json()) as {
        version?: string;
        rawVersion?: string;
        desktop?: boolean;
      };
      const localDesktop = Boolean(data?.desktop) && baseVersionUrl.startsWith('/');
      if (localDesktop) {
        setIsDesktopApp(true);
        return { version: null as string | null, isDesktop: true };
      }
      const resolved = data?.version || (data?.rawVersion ? `v${data.rawVersion}` : null);
      if (resolved) {
        setServerVersion(resolved);
        return { version: resolved, isDesktop: false };
      }
      return { version: null as string | null, isDesktop: false };
    } catch {
      return { version: null as string | null, isDesktop: isDesktopApp };
    }
  }, [isDesktopApp, nativeApp]);

  useEffect(() => {
    if (nativeApp || isDesktopApp) {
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
  }, [isDesktopApp, nativeApp]);

  const checkForUpdates = useCallback(
    async (repoOverride?: string) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setCheckState('offline');
        return;
      }

      setCheckState('checking');
      try {
        let reg = registrationRef.current;
        if (!reg && !nativeApp && !isDesktopApp && 'serviceWorker' in navigator) {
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

        const effectiveRepoInput =
          typeof repoOverride === 'string' ? repoOverride : githubRepo || loadGithubRepo();

        const [serverResult, ghResult] = await Promise.all([
          fetchServerVersion(),
          queryGithubUpdates(effectiveRepoInput, nativeApp, isDesktopApp),
        ]);

        if (ghResult.repo && ghResult.repo !== githubRepo) {
          setGithubRepo(ghResult.repo);
        }

        setLastCheckedAt(Date.now());

        const remoteVer = serverResult.version;
        const ghVer = ghResult.version;
        const bestRemoteVer =
          ghVer && (!remoteVer || isNewerVersion(ghVer, remoteVer)) ? ghVer : remoteVer;

        if (bestRemoteVer) {
          setServerVersion(bestRemoteVer);
        }

        const hasNewServerVer = isNewerVersion(remoteVer, APP_VERSION);
        const hasNewGithubVer = isNewerVersion(ghVer, APP_VERSION);

        if ((nativeApp || isDesktopApp) && hasNewGithubVer && ghResult.downloadUrl) {
          setRemoteReleaseUrl(ghResult.downloadUrl);
        } else {
          setRemoteReleaseUrl(null);
        }

        if (needRefresh || swWaiting || hasNewServerVer || ((nativeApp || isDesktopApp) && hasNewGithubVer)) {
          setCheckState('update-available');
          setDismissedBanner(false);
        } else if (
          (nativeApp || serverResult.isDesktop) &&
          !ghResult.repo &&
          !remoteVer
        ) {
          setCheckState('needs-repo');
        } else {
          setCheckState('up-to-date');
        }
      } catch {
        setCheckState('up-to-date');
      }
    },
    [fetchServerVersion, githubRepo, isDesktopApp, nativeApp, needRefresh]
  );

  const updateGithubRepo = useCallback(
    async (rawRepo: string) => {
      const saved = saveGithubRepo(rawRepo);
      setGithubRepo(saved);
      await checkForUpdates(saved);
      return saved;
    },
    [checkForUpdates]
  );

  // Check for updates periodically & when app returns to foreground
  useEffect(() => {
    void checkForUpdates();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkForUpdates();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    const interval = setInterval(() => {
      void checkForUpdates();
    }, 15 * 60 * 1000);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(interval);
    };
  }, [checkForUpdates]);

  const applyUpdate = useCallback(
    async (forceReload = false) => {
      if (!forceReload && (nativeApp || isDesktopApp) && remoteReleaseUrl) {
        const link = document.createElement('a');
        link.href = remoteReleaseUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        document.body.appendChild(link);
        link.click();
        link.remove();
        return;
      }
      if (isApplyingUpdate) return;
      setIsApplyingUpdate(true);
      try {
        if (!nativeApp && 'serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations().catch(() => []);
          const reg =
            registrationRef.current ||
            regs[0] ||
            (await navigator.serviceWorker.getRegistration().catch(() => undefined)) ||
            null;

          if (reg) {
            await reg.update().catch(() => {});
          }

          if (updateSwFnRef.current && (needRefresh || reg?.waiting)) {
            await Promise.race([
              updateSwFnRef.current(true),
              new Promise((resolve) => setTimeout(resolve, 1500)),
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

          if (forceReload) {
            await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
          }
        }

        // Clear HTTP/SW caches while keeping IndexedDB & localStorage data intact
        if ('caches' in window) {
          const keys = await caches.keys().catch(() => []);
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
      } catch {
        // fallback to cache-busted reload below
      }

      try {
        sessionStorage.removeItem('idrisi_dev_sw_cleared');
        sessionStorage.removeItem('idrisi_sw_reloaded');
      } catch {
        // ignore sessionStorage errors
      }

      try {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set('_v', String(Date.now()));
        window.location.replace(nextUrl.toString());
        return;
      } catch {
        window.location.reload();
      }
    },
    [isApplyingUpdate, isDesktopApp, nativeApp, needRefresh, remoteReleaseUrl]
  );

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
    githubRepo,
    updateGithubRepo,
    remoteReleaseUrl,
    isDesktopApp,
    isInstallable: !!deferredPrompt,
    isInstalled,
    isIOS,
    installApp,
  };
}
