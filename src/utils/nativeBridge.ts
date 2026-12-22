export interface AlIdrisiAndroidBridge {
  printHtmlDocument?: (htmlContent: string, jobName: string) => boolean;
  shareBase64File?: (
    base64Data: string,
    filename: string,
    mimeType: string,
    title: string
  ) => boolean;
  shareBase64FileToApp?: (
    base64Data: string,
    filename: string,
    mimeType: string,
    title: string,
    targetApp: string,
    extraText: string
  ) => boolean;
  saveBase64File?: (
    base64Data: string,
    filename: string,
    mimeType: string
  ) => string;
  openExternalUrl?: (url: string) => boolean;
  openGoogleAuthDialog?: (authUrl: string) => boolean;
  closeAuthPopup?: () => void;
  consumePendingAuthUrl?: () => string;
  downloadAndInstallApk?: (apkUrl: string) => boolean;
  getApkUpdateStatus?: () => string;
  isTorchAvailable?: () => boolean;
  setTorchMode?: (enabled: boolean) => string;
}

export interface NativeApkUpdateStatus {
  state: 'idle' | 'downloading' | 'installing' | 'permission-required' | 'error';
  progress: number;
  error?: string;
}

declare global {
  interface Window {
    AlIdrisiAndroid?: AlIdrisiAndroidBridge;
  }
}

export function getAndroidBridge(): AlIdrisiAndroidBridge | null {
  if (typeof window === 'undefined') return null;
  return window.AlIdrisiAndroid ?? null;
}

export function hasAndroidNativeBridge(): boolean {
  return Boolean(getAndroidBridge());
}

export function closeAndroidAuthPopup(): void {
  const bridge = getAndroidBridge();
  if (bridge && typeof bridge.closeAuthPopup === 'function') {
    try {
      bridge.closeAuthPopup();
    } catch {
      // ignore
    }
  }
}

export function consumePendingAndroidAuthUrl(): string {
  const bridge = getAndroidBridge();
  if (bridge && typeof bridge.consumePendingAuthUrl === 'function') {
    try {
      return String(bridge.consumePendingAuthUrl() || '').trim();
    } catch {
      return '';
    }
  }
  return '';
}

export function openNativeGoogleAuthDialog(authUrl: string): boolean {
  const bridge = getAndroidBridge();
  if (!bridge || typeof bridge.openGoogleAuthDialog !== 'function') {
    return false;
  }
  try {
    return Boolean(bridge.openGoogleAuthDialog(authUrl));
  } catch {
    return false;
  }
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to encode file'));
    reader.readAsDataURL(blob);
  });
}

export function nativePrintHtml(htmlContent: string, jobName = 'I-Scan'): boolean {
  const bridge = getAndroidBridge();
  if (!bridge || typeof bridge.printHtmlDocument !== 'function') {
    return false;
  }
  try {
    return Boolean(bridge.printHtmlDocument(htmlContent, jobName));
  } catch {
    return false;
  }
}

export async function nativeShareBlob(
  blob: Blob,
  filename: string,
  title = 'I-Scan'
): Promise<boolean> {
  const bridge = getAndroidBridge();
  if (!bridge || typeof bridge.shareBase64File !== 'function') {
    return false;
  }
  try {
    const base64 = await blobToBase64(blob);
    const mimeType = blob.type || 'application/octet-stream';
    return Boolean(bridge.shareBase64File(base64, filename, mimeType, title));
  } catch {
    return false;
  }
}

export async function nativeShareBlobToApp(
  blob: Blob,
  filename: string,
  title = 'I-Scan',
  targetApp: 'whatsapp' | 'telegram' | 'messenger' | 'email' | 'system' = 'system',
  extraText = ''
): Promise<boolean> {
  const bridge = getAndroidBridge();
  if (!bridge) {
    return false;
  }
  try {
    const base64 = await blobToBase64(blob);
    const mimeType = blob.type || 'application/octet-stream';
    if (typeof bridge.shareBase64FileToApp === 'function') {
      return Boolean(
        bridge.shareBase64FileToApp(base64, filename, mimeType, title, targetApp, extraText)
      );
    }
    if (typeof bridge.shareBase64File === 'function') {
      return Boolean(bridge.shareBase64File(base64, filename, mimeType, title));
    }
  } catch {
    return false;
  }
  return false;
}

export async function nativeSaveBlob(
  blob: Blob,
  filename: string
): Promise<'saved' | 'shared' | false> {
  const bridge = getAndroidBridge();
  if (!bridge) return false;
  try {
    const base64 = await blobToBase64(blob);
    const mimeType = blob.type || 'application/octet-stream';
    if (typeof bridge.saveBase64File === 'function') {
      const result = String(bridge.saveBase64File(base64, filename, mimeType) || '');
      if (result.startsWith('saved')) {
        return 'saved';
      }
      if (result.startsWith('shared')) {
        return 'shared';
      }
    }
    if (typeof bridge.shareBase64File === 'function') {
      const ok = bridge.shareBase64File(base64, filename, mimeType, filename);
      if (ok) return 'shared';
    }
  } catch {
    return false;
  }
  return false;
}

export function openExternalUrl(url: string): boolean {
  if (!url || !/^https?:\/\//i.test(url.trim())) {
    return false;
  }
  const cleanUrl = url.trim();
  const bridge = getAndroidBridge();
  if (bridge && typeof bridge.openExternalUrl === 'function') {
    try {
      if (bridge.openExternalUrl(cleanUrl)) {
        return true;
      }
    } catch {
      // fallback to anchor click below
    }
  }
  const link = document.createElement('a');
  link.href = cleanUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  link.remove();
  return true;
}

export function nativeDownloadAndInstallApk(apkUrl: string): boolean {
  const bridge = getAndroidBridge();
  if (!bridge || typeof bridge.downloadAndInstallApk !== 'function') {
    return false;
  }
  try {
    return Boolean(bridge.downloadAndInstallApk(apkUrl));
  } catch {
    return false;
  }
}

export function nativeGetApkUpdateStatus(): NativeApkUpdateStatus | null {
  const bridge = getAndroidBridge();
  if (!bridge || typeof bridge.getApkUpdateStatus !== 'function') {
    return null;
  }
  try {
    const raw = bridge.getApkUpdateStatus();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NativeApkUpdateStatus>;
    return {
      state: parsed.state || 'idle',
      progress: typeof parsed.progress === 'number' ? parsed.progress : 0,
      error: parsed.error,
    };
  } catch {
    return null;
  }
}

export function isNativeTorchAvailable(): boolean {
  const bridge = getAndroidBridge();
  if (!bridge || typeof bridge.isTorchAvailable !== 'function') {
    return false;
  }
  try {
    return Boolean(bridge.isTorchAvailable());
  } catch {
    return false;
  }
}

export function nativeSetTorchMode(enabled: boolean): 'ok' | 'in_use' | 'unsupported' | 'error' {
  const bridge = getAndroidBridge();
  if (!bridge || typeof bridge.setTorchMode !== 'function') {
    return 'unsupported';
  }
  try {
    const res = String(bridge.setTorchMode(enabled) || '');
    if (res === 'ok') return 'ok';
    if (res === 'in_use') return 'in_use';
    if (res === 'unsupported') return 'unsupported';
    return 'error';
  } catch {
    return 'error';
  }
}
