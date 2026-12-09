const API_BASE_STORAGE_KEY = 'al_idrisi_api_base_url_v1';

export function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
  };
  if (win.Capacitor && typeof win.Capacitor.isNativePlatform === 'function') {
    return Boolean(win.Capacitor.isNativePlatform());
  }
  return window.location.protocol === 'capacitor:';
}

export function normalizeApiBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

export function loadApiBaseUrl(): string {
  try {
    const stored = localStorage.getItem(API_BASE_STORAGE_KEY);
    if (stored && stored.trim()) {
      return normalizeApiBaseUrl(stored);
    }
  } catch {
    // ignore storage access errors
  }
  const envBase =
    (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';
  return envBase ? normalizeApiBaseUrl(envBase) : '';
}

export function saveApiBaseUrl(url: string): string {
  const normalized = normalizeApiBaseUrl(url);
  try {
    if (normalized) {
      localStorage.setItem(API_BASE_STORAGE_KEY, normalized);
    } else {
      localStorage.removeItem(API_BASE_STORAGE_KEY);
    }
  } catch {
    // ignore storage access errors
  }
  return normalized;
}

export function buildApiUrl(apiPath: string): string {
  const normalizedPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  const base = loadApiBaseUrl();
  if (!base) {
    return normalizedPath;
  }
  return `${base}${normalizedPath}`;
}
