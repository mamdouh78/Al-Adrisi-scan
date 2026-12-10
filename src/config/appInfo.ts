declare const __APP_VERSION__: string | undefined;

export const APP_VERSION =
  typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim()
    ? __APP_VERSION__
    : 'v1.4.0';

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
