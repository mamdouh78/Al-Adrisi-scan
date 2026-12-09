export const APP_VERSION = 'v1.3.0';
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
