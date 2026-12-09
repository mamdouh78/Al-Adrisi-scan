export const APP_VERSION = 'v1.2.0';
export const DESIGNER_CREDIT_AR = 'تصميم م. ممدوح إدريس';
export const DESIGNER_CREDIT_EN = 'Designed by Eng. Mamdouh Idris';

export const DEFAULT_RAFIQ_QURAN_URL =
  'https://play.google.com/store/search?q=%D8%B1%D9%81%D9%8A%D9%82+%D8%A7%D9%84%D9%82%D8%B1%D8%A2%D9%86&c=apps';

const RAFIQ_URL_STORAGE_KEY = 'al_idrisi_rafiq_quran_url_v1';

export function loadRafiqQuranUrl(): string {
  try {
    const val = localStorage.getItem(RAFIQ_URL_STORAGE_KEY);
    return val && val.trim().length > 0 ? val.trim() : DEFAULT_RAFIQ_QURAN_URL;
  } catch {
    return DEFAULT_RAFIQ_QURAN_URL;
  }
}

export function saveRafiqQuranUrl(url: string): string {
  const cleaned = url.trim();
  const normalized =
    cleaned && !/^https?:\/\//i.test(cleaned) ? `https://${cleaned}` : cleaned;
  const finalUrl = normalized || DEFAULT_RAFIQ_QURAN_URL;
  try {
    localStorage.setItem(RAFIQ_URL_STORAGE_KEY, finalUrl);
  } catch {
    // ignore storage errors
  }
  return finalUrl;
}
