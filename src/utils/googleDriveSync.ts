import { GoogleUserProfile, SavedDocumentRecord, SyncSettings } from '../types';

export const DRIVE_FOLDER_NAME = 'الإدريسي سكان';
const DRIVE_SCOPE =
  'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/userinfo.email';
const SETTINGS_KEY = 'al_idrisi_sync_settings_v1';

// In-memory OAuth access token (never persisted in localStorage)
let memoryAccessToken: string | null = null;
let gsiLoadPromise: Promise<void> | null = null;

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (resp: GoogleTokenResponse) => void;
            error_callback?: (err: { type?: string; message?: string }) => void;
          }) => GoogleTokenClient;
          revoke: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

export function loadSyncSettings(): SyncSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SyncSettings>;
      return {
        googleClientId: parsed.googleClientId ?? '',
        autoSync: parsed.autoSync ?? true,
        demoMode: parsed.demoMode ?? true,
        simulatedOffline: parsed.simulatedOffline ?? false,
        driveFolderId: parsed.driveFolderId,
        driveFolderName: parsed.driveFolderName ?? DRIVE_FOLDER_NAME,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    googleClientId: '',
    autoSync: true,
    demoMode: true,
    simulatedOffline: false,
    driveFolderName: DRIVE_FOLDER_NAME,
  };
}

export function saveSyncSettings(settings: SyncSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

export function getInMemoryToken(): string | null {
  return memoryAccessToken;
}

export function clearGoogleSession(): void {
  if (memoryAccessToken && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(memoryAccessToken);
    } catch {
      // ignore
    }
  }
  memoryAccessToken = null;
}

function loadGsiScript(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gsiLoadPromise) return gsiLoadPromise;

  gsiLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Google Identity Services script.'));
    document.head.appendChild(script);
  });

  return gsiLoadPromise;
}

export async function signInWithGoogleOAuth(clientId: string): Promise<GoogleUserProfile> {
  const trimmed = clientId.trim();
  if (!trimmed) {
    throw new Error('MISSING_CLIENT_ID');
  }

  await loadGsiScript();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('GSI_UNAVAILABLE');
  }

  const token = await new Promise<string>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: trimmed,
      scope: DRIVE_SCOPE,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error_description || resp.error || 'OAUTH_CANCELLED'));
          return;
        }
        resolve(resp.access_token);
      },
      error_callback: (err) => {
        reject(new Error(err.message || err.type || 'OAUTH_POPUP_ERROR'));
      },
    });
    client.requestAccessToken({ prompt: 'consent' });
  });

  memoryAccessToken = token;

  const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!profileRes.ok) {
    throw new Error('FAILED_PROFILE_FETCH');
  }

  const info = (await profileRes.json()) as {
    name?: string;
    email?: string;
    picture?: string;
  };

  return {
    name: info.name || info.email || 'Google User',
    email: info.email || '',
    picture: info.picture,
    isDemo: false,
  };
}

export function createDemoGoogleProfile(): GoogleUserProfile {
  return {
    name: 'مستخدم الإدريسي (وضع التجربة)',
    email: 'demo.drive@alidrissi-scan.app',
    isDemo: true,
  };
}

/**
 * Finds or creates the dedicated "الإدريسي سكان" folder in Google Drive.
 */
export async function ensureDriveAppFolder(
  folderName = DRIVE_FOLDER_NAME,
  isDemo = false
): Promise<string> {
  if (isDemo) {
    await new Promise((r) => setTimeout(r, 300));
    return 'demo-folder-al-idrisi-scan';
  }

  if (!memoryAccessToken) {
    throw new Error('NOT_AUTHENTICATED');
  }

  const query = encodeURIComponent(
    `mimeType = 'application/vnd.google-apps.folder' and name = '${folderName.replace(/'/g, "\\'")}' and trashed = false`
  );

  const listRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)&spaces=drive`,
    {
      headers: { Authorization: `Bearer ${memoryAccessToken}` },
    }
  );

  if (!listRes.ok) {
    const errText = await listRes.text().catch(() => '');
    throw new Error(`Drive search failed (${listRes.status}): ${errText}`);
  }

  const listData = (await listRes.json()) as { files?: { id: string; name: string }[] };
  if (listData.files && listData.files.length > 0) {
    return listData.files[0].id;
  }

  // Create folder
  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${memoryAccessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text().catch(() => '');
    throw new Error(`Drive folder creation failed (${createRes.status}): ${errText}`);
  }

  const created = (await createRes.json()) as { id: string };
  return created.id;
}

/**
 * Uploads a saved PDF or Word (.docx) document into the "الإدريسي سكان" Google Drive folder.
 */
export async function uploadDocumentToDrive(
  doc: SavedDocumentRecord,
  folderId: string,
  isDemo: boolean
): Promise<{ driveFileId: string; driveWebLink?: string }> {
  if (isDemo) {
    await new Promise((r) => setTimeout(r, 550));
    const fakeId = `demo-drive-${doc.id.slice(-8)}`;
    return {
      driveFileId: fakeId,
      driveWebLink: undefined,
    };
  }

  if (!memoryAccessToken) {
    throw new Error('NOT_AUTHENTICATED');
  }

  const metadata = {
    name: doc.name,
    parents: [folderId],
    mimeType: doc.mimeType,
  };

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  form.append('file', doc.blob, doc.name);

  const uploadRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${memoryAccessToken}`,
      },
      body: form,
    }
  );

  if (!uploadRes.ok) {
    const errText = await uploadRes.text().catch(() => '');
    throw new Error(`Drive upload failed (${uploadRes.status}): ${errText}`);
  }

  const uploaded = (await uploadRes.json()) as { id: string; webViewLink?: string };
  return {
    driveFileId: uploaded.id,
    driveWebLink: uploaded.webViewLink,
  };
}
