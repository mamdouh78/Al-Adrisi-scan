declare const __APP_VERSION__: string | undefined;
declare const __GITHUB_REPO__: string | undefined;

export const APP_VERSION =
  typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim()
    ? __APP_VERSION__
    : 'v1.7.16';

export const DEFAULT_GITHUB_REPO =
  typeof __GITHUB_REPO__ === 'string' && __GITHUB_REPO__.trim()
    ? __GITHUB_REPO__.trim()
    : 'mamdouh78/Al-Adrisi-scan';

export interface FixedAppDownloadUrls {
  repo: string;
  apkUrl: string;
  exeUrl: string;
  latestReleasePageUrl: string;
}

export function getFixedDownloadUrls(repoInput?: string): FixedAppDownloadUrls {
  const repo = normalizeGithubRepoSlug(repoInput || '') || DEFAULT_GITHUB_REPO;
  return {
    repo,
    apkUrl: `https://github.com/${repo}/releases/download/latest/iscan-latest.apk`,
    exeUrl: `https://github.com/${repo}/releases/download/latest/iSCAN-Setup-latest.exe`,
    latestReleasePageUrl: `https://github.com/${repo}/releases/tag/latest`,
  };
}

const GITHUB_REPO_STORAGE_KEY = 'al_idrisi_github_repo_v1';

export function normalizeGithubRepoSlug(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const withoutGit = trimmed.replace(/\.git$/i, '');
  const ghMatch = withoutGit.match(/github\.com\/([^/\s]+\/[^/\s?#]+)/i);
  if (ghMatch?.[1]) {
    return ghMatch[1].replace(/\/+$/, '');
  }
  const slugMatch = withoutGit.match(/^([a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+)$/);
  return slugMatch ? slugMatch[1] : '';
}

export function loadGithubRepo(): string {
  try {
    const saved = localStorage.getItem(GITHUB_REPO_STORAGE_KEY);
    if (saved) {
      const normalized = normalizeGithubRepoSlug(saved);
      if (normalized) {
        if (normalized.toLowerCase() === 'mamdouh78/al-idrisi-scan') {
          localStorage.setItem(GITHUB_REPO_STORAGE_KEY, 'mamdouh78/Al-Adrisi-scan');
          return 'mamdouh78/Al-Adrisi-scan';
        }
        return normalized;
      }
    }
  } catch {
    // ignore storage errors
  }
  return normalizeGithubRepoSlug(DEFAULT_GITHUB_REPO);
}

export function saveGithubRepo(raw: string): string {
  const normalized = normalizeGithubRepoSlug(raw);
  try {
    if (normalized) {
      localStorage.setItem(GITHUB_REPO_STORAGE_KEY, normalized);
    } else {
      localStorage.removeItem(GITHUB_REPO_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
  return normalized;
}

export function parseSemverTuple(version: string): [number, number, number] {
  const cleaned = version.trim().replace(/^v/i, '').split(/[-+]/)[0] || '0.0.0';
  const parts = cleaned.split('.').map((part) => {
    const num = Number.parseInt(part, 10);
    return Number.isFinite(num) && num >= 0 ? num : 0;
  });
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

export function isNewerVersion(candidate: string | null | undefined, current: string): boolean {
  if (!candidate || !candidate.trim()) return false;
  const [cMaj, cMin, cPat] = parseSemverTuple(candidate);
  const [curMaj, curMin, curPat] = parseSemverTuple(current);
  if (cMaj !== curMaj) return cMaj > curMaj;
  if (cMin !== curMin) return cMin > curMin;
  return cPat > curPat;
}

export const DESIGNER_CREDIT_AR = 'تصميم م. ممدوح إدريس';
export const DESIGNER_CREDIT_EN = 'Designed by Eng. Mamdouh Idris';

export const DEFAULT_RAFIQ_QURAN_URL =
  'https://github.com/mamdouh78/APP-QURAN/releases/download/latest/RafiqAlQuran-latest.apk';

export const AL_IDRISI_FACEBOOK_URL =
  'https://www.facebook.com/share/1fevDTzSXM/';

const LEGACY_RAFIQ_URL_STORAGE_KEY = 'al_idrisi_rafiq_quran_url_v1';

export function loadRafiqQuranUrl(): string {
  try {
    localStorage.removeItem(LEGACY_RAFIQ_URL_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
  return DEFAULT_RAFIQ_QURAN_URL;
}
