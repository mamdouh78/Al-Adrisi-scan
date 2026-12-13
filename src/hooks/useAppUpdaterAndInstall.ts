import { useCallback, useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import {
  APP_VERSION,
  getFixedDownloadUrls,
  isNewerVersion,
  loadGithubRepo,
  normalizeGithubRepoSlug,
  saveGithubRepo,
} from '../config/appInfo';
import { buildApiUrl, isCapacitorNative } from '../config/apiBase';
import {
  nativeDownloadAndInstallApk,
  nativeGetApkUpdateStatus,
} from '../utils/nativeBridge';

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
  | 'check-failed'
  | 'offline';

export type UpdateInstallPhase =
  | 'idle'
  | 'downloading'
  | 'installing'
  | 'permission-required'
  | 'error';

interface GithubAsset {
  name?: string;
  browser_download_url?: string;
}

interface GithubReleasePayload {
  tag_name?: string;
  name?: string;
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

async function fetchWithTimeout(url: string, timeoutMs = 10000): Promise<Response> {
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
      8000
    );
    if (!res.ok) return '';
    const repos = (await res.json()) as {
      full_name?: string;
      name?: string;
      description?: string | null;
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
  const fetchForRepo = async (targetRepo: string): Promise<GithubUpdateResult> => {
    let releaseVersion: string | null = null;
    let releaseAssetUrl: string | null = null;
    let rollingVersion: string | null = null;
    let rollingAssetUrl: string | null = null;
    let rateLimited = false;

    const pickAssetFromPayload = (data: GithubReleasePayload): string | null => {
      if (!Array.isArray(data?.assets)) return null;
      if (preferApk) {
        const exactLatestApk = data.assets.find(
          (a) => a.name?.toLowerCase() === 'iscan-latest.apk'
        );
        const latestApk = data.assets.find(
          (a) => a.name?.toLowerCase().includes('latest') && a.name?.toLowerCase().endsWith('.apk')
        );
        const releaseApk = data.assets.find((a) =>
          a.name?.toLowerCase().endsWith('-release.apk')
        );
        const arm64Apk = data.assets.find((a) => a.name?.toLowerCase().includes('arm64'));
        const anyApk = data.assets.find((a) => a.name?.toLowerCase().endsWith('.apk'));
        return (
          exactLatestApk?.browser_download_url ||
          latestApk?.browser_download_url ||
          releaseApk?.browser_download_url ||
          arm64Apk?.browser_download_url ||
          anyApk?.browser_download_url ||
          null
        );
      }
      if (preferExe) {
        const exactLatestExe = data.assets.find(
          (a) => a.name?.toLowerCase() === 'iscan-setup-latest.exe'
        );
        const latestExe = data.assets.find(
          (a) => a.name?.toLowerCase().includes('latest') && a.name?.toLowerCase().endsWith('.exe')
        );
        const exeAsset = data.assets.find((a) => a.name?.toLowerCase().endsWith('.exe'));
        return (
          exactLatestExe?.browser_download_url ||
          latestExe?.browser_download_url ||
          exeAsset?.browser_download_url ||
          null
        );
      }
      return null;
    };

    const extractVersionFromString = (raw?: string): string | null => {
      if (!raw) return null;
      const match = raw.match(/v?(\d+\.\d+\.\d+)/i);
      return match ? `v${match[1]}` : null;
    };

    // Query rolling 'latest' release tag first (single API call), only hit /releases/latest if needed
    const releaseCheckPromise = (async () => {
      try {
        const rollingRes = await fetchWithTimeout(
          `https://api.github.com/repos/${targetRepo}/releases/tags/latest`,
          9000
        );
        if (rollingRes.status === 403 || rollingRes.status === 429) {
          rateLimited = true;
          return;
        }
        if (rollingRes.ok) {
          const data = (await rollingRes.json()) as GithubReleasePayload;
          const assetUrl = pickAssetFromPayload(data);
          if (assetUrl || (!preferApk && !preferExe)) {
            rollingVersion =
              extractVersionFromString(data?.name) || extractVersionFromString(data?.tag_name);
            rollingAssetUrl = assetUrl;
            if (rollingVersion) {
              return;
            }
          }
        }
      } catch {
        // try /releases/latest below
      }

      try {
        const latestRes = await fetchWithTimeout(
          `https://api.github.com/repos/${targetRepo}/releases/latest`,
          9000
        );
        if (latestRes.status === 403 || latestRes.status === 429) {
          rateLimited = true;
          return;
        }
        if (latestRes.ok) {
          const data = (await latestRes.json()) as GithubReleasePayload;
          const assetUrl = pickAssetFromPayload(data);
          if (assetUrl || (!preferApk && !preferExe)) {
            releaseVersion =
              extractVersionFromString(data?.tag_name) || extractVersionFromString(data?.name);
            releaseAssetUrl = assetUrl;
          }
        }
      } catch {
        // fallback to raw.githubusercontent.com below
      }
    })();

    // Always check raw.githubusercontent.com package.json (CDN, no GitHub API rate limit)
    let branchVersion: string | null = null;
    const branchPromise = (async () => {
      for (const branch of ['main', 'master']) {
        try {
          const res = await fetchWithTimeout(
            `https://raw.githubusercontent.com/${targetRepo}/${branch}/package.json?_v=${Date.now()}`,
            9000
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

    await Promise.all([releaseCheckPromise, branchPromise]);

    let bestVersion: string | null = rollingVersion || releaseVersion;
    let bestUrl: string | null = rollingAssetUrl || releaseAssetUrl;

    if (releaseVersion && (!bestVersion || isNewerVersion(releaseVersion, bestVersion))) {
      bestVersion = releaseVersion;
      if (releaseAssetUrl) {
        bestUrl = releaseAssetUrl;
      }
    }

    if (branchVersion && (!bestVersion || isNewerVersion(branchVersion, bestVersion))) {
      if (!preferApk && !preferExe) {
        bestVersion = branchVersion;
      } else if (!bestVersion || rateLimited) {
        bestVersion = branchVersion;
        if (isNewerVersion(branchVersion, APP_VERSION) && !bestUrl) {
          const fixedUrls = getFixedDownloadUrls(targetRepo);
          bestUrl = preferApk ? fixedUrls.apkUrl : fixedUrls.exeUrl;
        }
      }
    }

    return {
      repo: targetRepo,
      version: bestVersion,
      downloadUrl: bestUrl,
    };
  };

  let repo = normalizeGithubRepoSlug(repoInput);
  if (!repo) {
    repo = await discoverGithubRepoForOwner();
  }
  if (!repo) {
    return { repo: '', version: null, downloadUrl: null };
  }

  const initialResult = await fetchForRepo(repo);
  if (initialResult.version) {
    return initialResult;
  }

  if (repo.toLowerCase() !== 'mamdouh78/al-adrisi-scan') {
    const discovered = await discoverGithubRepoForOwner();
    if (discovered && discovered.toLowerCase() !== repo.toLowerCase()) {
      return fetchForRepo(discovered);
    }
  }
  return initialResult;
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
  const [updateProgress, setUpdateProgress] = useState<number | null>(null);
  const [updatePhase, setUpdatePhase] = useState<UpdateInstallPhase>('idle');
  const [updateError, setUpdateError] = useState<string | null>(null);

  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const updateSwFnRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const lastAutoCheckAtRef = useRef<number>(0);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  useEffect(() => stopPolling, [stopPolling]);

  // When Android waits for "Install unknown apps" permission, re-check native state on resume
  useEffect(() => {
    if (!nativeApp || updatePhase !== 'permission-required') return;

    const syncNativeStatus = () => {
      const status = nativeGetApkUpdateStatus();
      if (!status) return;
      setUpdateProgress(status.progress);
      setUpdatePhase(status.state);
      if (status.state === 'installing') {
        setIsApplyingUpdate(false);
        setUpdateProgress(100);
      } else if (status.state === 'error') {
        setIsApplyingUpdate(false);
        setUpdateError(status.error || 'DOWNLOAD_FAILED');
      }
    };

    const onResume = () => {
      if (document.visibilityState === 'visible') {
        syncNativeStatus();
      }
    };

    window.addEventListener('focus', syncNativeStatus);
    document.addEventListener('visibilitychange', onResume);
    const timer = window.setInterval(syncNativeStatus, 1000);
    return () => {
      window.removeEventListener('focus', syncNativeStatus);
      document.removeEventListener('visibilitychange', onResume);
      window.clearInterval(timer);
    };
  }, [nativeApp, updatePhase]);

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
    async (repoOverride?: string, manual = false) => {
      if (!manual) {
        const now = Date.now();
        if (now - lastAutoCheckAtRef.current < 5 * 60 * 1000) {
          return;
        }
        lastAutoCheckAtRef.current = now;
      }

      if (!manual && typeof navigator !== 'undefined' && !navigator.onLine) {
        setCheckState('offline');
        return;
      }

      setCheckState('checking');
      setUpdateError(null);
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

        const serverResult = await fetchServerVersion();
        const detectedDesktop = isDesktopApp || serverResult.isDesktop;

        const ghResult = await queryGithubUpdates(effectiveRepoInput, nativeApp, detectedDesktop);

        if (ghResult.repo && ghResult.repo !== githubRepo) {
          setGithubRepo(ghResult.repo);
        }

        setLastCheckedAt(Date.now());
        lastAutoCheckAtRef.current = Date.now();

        const remoteVer = serverResult.version;
        const ghVer = ghResult.version;
        const bestRemoteVer =
          ghVer && (!remoteVer || isNewerVersion(ghVer, remoteVer)) ? ghVer : remoteVer;

        if (bestRemoteVer) {
          setServerVersion(bestRemoteVer);
        }

        const hasNewServerVer = isNewerVersion(remoteVer, APP_VERSION);
        const hasNewBinaryUpdate = Boolean(
          (nativeApp || detectedDesktop) &&
            isNewerVersion(ghVer, APP_VERSION) &&
            ghResult.downloadUrl
        );

        if (hasNewBinaryUpdate && ghResult.downloadUrl) {
          setRemoteReleaseUrl(ghResult.downloadUrl);
        } else {
          setRemoteReleaseUrl(null);
        }

        if (needRefresh || swWaiting || hasNewServerVer || hasNewBinaryUpdate) {
          setCheckState('update-available');
          setDismissedBanner(false);
        } else if (!remoteVer && !ghVer && !swWaiting) {
          setCheckState(
            typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'check-failed'
          );
        } else {
          setCheckState('up-to-date');
        }
      } catch {
        setCheckState(
          typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'check-failed'
        );
      }
    },
    [fetchServerVersion, githubRepo, isDesktopApp, nativeApp, needRefresh]
  );

  // Check for updates periodically & when app returns to foreground (throttled to 5 min)
  useEffect(() => {
    void checkForUpdates(undefined, false);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkForUpdates(undefined, false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    const interval = setInterval(() => {
      void checkForUpdates(undefined, false);
    }, 15 * 60 * 1000);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(interval);
    };
  }, [checkForUpdates]);

  const applyUpdate = useCallback(async () => {
    if (isApplyingUpdate) return;
    setUpdateError(null);

    if (nativeApp) {
      let targetUrl = remoteReleaseUrl;
      if (!targetUrl) {
        const effectiveRepo = normalizeGithubRepoSlug(githubRepo || loadGithubRepo());
        const latest = await queryGithubUpdates(effectiveRepo, true, false);
        if (latest.version && isNewerVersion(latest.version, APP_VERSION) && latest.downloadUrl) {
          targetUrl = latest.downloadUrl;
          setRemoteReleaseUrl(latest.downloadUrl);
          setServerVersion(latest.version);
        }
      }
      if (!targetUrl) {
        await checkForUpdates();
        return;
      }

      setIsApplyingUpdate(true);
      setUpdatePhase('downloading');
      setUpdateProgress(0);

      const started = nativeDownloadAndInstallApk(targetUrl);
      if (!started) {
        setIsApplyingUpdate(false);
        setUpdatePhase('error');
        setUpdateError('ANDROID_BRIDGE_UNAVAILABLE');
        return;
      }

      stopPolling();
      pollTimerRef.current = window.setInterval(() => {
        const status = nativeGetApkUpdateStatus();
        if (!status) return;
        setUpdateProgress(status.progress);
        setUpdatePhase(status.state);

        if (status.state === 'installing') {
          stopPolling();
          setIsApplyingUpdate(false);
          setUpdateProgress(100);
        } else if (status.state === 'permission-required') {
          stopPolling();
          setIsApplyingUpdate(false);
        } else if (status.state === 'error') {
          stopPolling();
          setIsApplyingUpdate(false);
          setUpdateError(status.error || 'DOWNLOAD_FAILED');
        }
      }, 350);
      return;
    }

    if (isDesktopApp) {
      let targetUrl = remoteReleaseUrl;
      if (!targetUrl) {
        const effectiveRepo = normalizeGithubRepoSlug(githubRepo || loadGithubRepo());
        const latest = await queryGithubUpdates(effectiveRepo, false, true);
        if (latest.version && isNewerVersion(latest.version, APP_VERSION) && latest.downloadUrl) {
          targetUrl = latest.downloadUrl;
          setRemoteReleaseUrl(latest.downloadUrl);
          setServerVersion(latest.version);
        }
      }
      if (!targetUrl) {
        await checkForUpdates();
        return;
      }

      setIsApplyingUpdate(true);
      setUpdatePhase('downloading');
      setUpdateProgress(0);
      try {
        const res = await fetch('/api/desktop/download-and-install-update', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ downloadUrl: targetUrl }),
        });
        if (!res.ok) {
          throw new Error('UPDATE_REQUEST_FAILED');
        }
        stopPolling();
        pollTimerRef.current = window.setInterval(async () => {
          try {
            const stRes = await fetch('/api/desktop/update-status', { cache: 'no-store' });
            if (!stRes.ok) return;
            const status = (await stRes.json()) as {
              state?: UpdateInstallPhase;
              progress?: number;
              error?: string;
            };
            if (typeof status.progress === 'number') {
              setUpdateProgress(status.progress);
            }
            if (status.state) {
              setUpdatePhase(status.state);
            }
            if (status.state === 'installing') {
              stopPolling();
              setUpdateProgress(100);
              window.setTimeout(() => setIsApplyingUpdate(false), 6000);
            } else if (status.state === 'error') {
              stopPolling();
              setIsApplyingUpdate(false);
              setUpdateError(status.error || 'DOWNLOAD_FAILED');
            }
          } catch {
            // App may be closing as installer launches
          }
        }, 350);
      } catch (err) {
        setIsApplyingUpdate(false);
        setUpdatePhase('error');
        setUpdateError(err instanceof Error ? err.message : 'DOWNLOAD_FAILED');
      }
      return;
    }

    // Web / PWA silent in-place update
    setIsApplyingUpdate(true);
    setUpdatePhase('installing');
    try {
      if ('serviceWorker' in navigator) {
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
      }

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
  }, [
    checkForUpdates,
    githubRepo,
    isApplyingUpdate,
    isDesktopApp,
    nativeApp,
    needRefresh,
    remoteReleaseUrl,
    stopPolling,
  ]);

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
    needRefresh ||
    isNewerVersion(serverVersion, APP_VERSION) ||
    Boolean((nativeApp || isDesktopApp) && remoteReleaseUrl);

  return {
    currentVersion: APP_VERSION,
    latestVersion: serverVersion || APP_VERSION,
    updateAvailable,
    isApplyingUpdate,
    updateProgress,
    updatePhase,
    updateError,
    offlineReady,
    checkState,
    lastCheckedAt,
    dismissedBanner,
    setDismissedBanner,
    checkForUpdates,
    applyUpdate,
    isDesktopApp,
    isInstallable: !!deferredPrompt,
    isInstalled,
    isIOS,
    githubRepo,
    installApp,
  };
}
