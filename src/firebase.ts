import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  inMemoryPersistence,
  setPersistence,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  disableNetwork,
  doc,
  enableNetwork,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { isCapacitorNative } from './config/apiBase';
import { SavedDocumentRecord } from './types';

const resolvedAuthDomain =
  typeof window !== 'undefined' &&
  !isCapacitorNative() &&
  window.location?.protocol === 'https:' &&
  window.location.hostname &&
  window.location.hostname !== 'localhost'
    ? window.location.host
    : firebaseConfig.authDomain;

const app = initializeApp({
  ...firebaseConfig,
  authDomain: resolvedAuthDomain,
});

function createPersistentAuth() {
  try {
    return initializeAuth(app, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence, inMemoryPersistence],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    const existing = getAuth(app);
    void setPersistence(existing, indexedDBLocalPersistence)
      .catch(() => setPersistence(existing, browserLocalPersistence))
      .catch(() => {});
    return existing;
  }
}

export const auth = createPersistentAuth();

function createFirestoreInstance() {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
        ignoreUndefinedProperties: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const FIREBASE_OAUTH_CLIENT_ID = firebaseConfig.oAuthClientId || '';

export const basicGoogleProvider = new GoogleAuthProvider();
basicGoogleProvider.setCustomParameters({
  prompt: 'select_account',
});

export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('https://www.googleapis.com/auth/drive.file');
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function setFirestoreNetworkEnabled(enabled: boolean): Promise<void> {
  try {
    if (enabled) {
      await enableNetwork(db);
    } else {
      await disableNetwork(db);
    }
  } catch {
    // Ignore transient network toggle errors
  }
}

export async function testFirestoreConnection(): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    await setFirestoreNetworkEnabled(false);
    return;
  }

  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  try {
    await setFirestoreNetworkEnabled(true);
    const timeoutPromise = new Promise<'timeout'>((resolve) => {
      timeoutId = setTimeout(() => resolve('timeout'), 7500);
    });
    const result = await Promise.race([
      getDocFromServer(doc(db, 'test', 'connection')).then(() => 'ok' as const),
      timeoutPromise,
    ]);
    if (result === 'timeout') {
      await setFirestoreNetworkEnabled(false);
    }
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('the client is offline') ||
        error.message.includes('unavailable') ||
        error.message.includes('Failed to get document from server'))
    ) {
      await setFirestoreNetworkEnabled(false);
    }
  } finally {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
  }
}

function isValidFirestoreId(id: string): boolean {
  return id.length > 0 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

export async function upsertUserProfile(user: User, driveFolderId?: string): Promise<void> {
  if (!user.uid || !isValidFirestoreId(user.uid) || !user.emailVerified) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  await setFirestoreNetworkEnabled(true);

  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);

  const displayName = (user.displayName || user.email || 'Google User').slice(0, 160);
  const email = (user.email || '').slice(0, 200);
  const photoURL = user.photoURL ? user.photoURL.slice(0, 512) : undefined;
  const cleanFolderId = driveFolderId ? driveFolderId.slice(0, 160) : undefined;

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        displayName,
        email,
        ...(photoURL ? { photoURL } : {}),
        ...(cleanFolderId ? { driveFolderId: cleanFolderId } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName,
        email,
        ...(photoURL ? { photoURL } : {}),
        ...(cleanFolderId ? { driveFolderId: cleanFolderId } : {}),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function saveSyncedDocMetadata(
  uid: string,
  record: SavedDocumentRecord
): Promise<void> {
  if (!uid || !isValidFirestoreId(uid) || !isValidFirestoreId(record.id)) return;
  if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  await setFirestoreNetworkEnabled(true);

  const docPath = `users/${uid}/syncedDocs/${record.id}`;
  const docRef = doc(db, 'users', uid, 'syncedDocs', record.id);
  const cleanName = (record.name.trim() || 'Document').slice(0, 255);
  const cleanDriveFileId = record.driveFileId ? record.driveFileId.slice(0, 180) : undefined;
  const cleanDriveWebLink = record.driveWebLink ? record.driveWebLink.slice(0, 512) : undefined;

  try {
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists() && auth.currentUser) {
      await upsertUserProfile(auth.currentUser);
    }

    const existingSnap = await getDoc(docRef);
    if (!existingSnap.exists()) {
      await setDoc(docRef, {
        id: record.id,
        ownerId: uid,
        name: cleanName,
        format: record.format,
        ...(record.category ? { category: record.category } : {}),
        sizeBytes: Math.max(0, Math.min(524288000, Math.round(record.sizeBytes))),
        syncStatus: record.syncStatus,
        ...(cleanDriveFileId ? { driveFileId: cleanDriveFileId } : {}),
        ...(cleanDriveWebLink ? { driveWebLink: cleanDriveWebLink } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        name: cleanName,
        syncStatus: record.syncStatus,
        sizeBytes: Math.max(0, Math.min(524288000, Math.round(record.sizeBytes))),
        ...(cleanDriveFileId ? { driveFileId: cleanDriveFileId } : {}),
        ...(cleanDriveWebLink ? { driveWebLink: cleanDriveWebLink } : {}),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export interface RemoteSyncedDocMeta {
  id: string;
  name: string;
  format: 'pdf' | 'docx' | 'csv' | 'xlsx';
  category?: 'document' | 'id-card' | 'spreadsheet' | 'other';
  sizeBytes: number;
  syncStatus: 'local' | 'queued' | 'syncing' | 'synced' | 'error';
  driveFileId?: string;
  driveWebLink?: string;
  createdAtMs: number;
}

function mapRemoteSyncedDocSnap(
  docSnap: { id: string; data: () => Record<string, unknown> }
): RemoteSyncedDocMeta {
  const data = docSnap.data();
  const rawCreated = data.createdAt;
  let createdAtMs = Date.now();
  if (rawCreated instanceof Timestamp) {
    createdAtMs = rawCreated.toMillis();
  } else if (
    rawCreated &&
    typeof rawCreated === 'object' &&
    'toMillis' in rawCreated &&
    typeof (rawCreated as { toMillis?: unknown }).toMillis === 'function'
  ) {
    createdAtMs = (rawCreated as { toMillis: () => number }).toMillis();
  }
  const fmt = String(data.format || 'pdf');
  const format: RemoteSyncedDocMeta['format'] =
    fmt === 'docx' || fmt === 'csv' || fmt === 'xlsx' ? fmt : 'pdf';
  const cat = typeof data.category === 'string' ? data.category : undefined;
  const category: RemoteSyncedDocMeta['category'] =
    cat === 'document' || cat === 'id-card' || cat === 'spreadsheet' || cat === 'other'
      ? cat
      : undefined;
  return {
    id: String(data.id || docSnap.id),
    name: String(data.name || 'Document'),
    format,
    category,
    sizeBytes: typeof data.sizeBytes === 'number' ? data.sizeBytes : 0,
    syncStatus: 'synced',
    driveFileId: typeof data.driveFileId === 'string' ? data.driveFileId : undefined,
    driveWebLink: typeof data.driveWebLink === 'string' ? data.driveWebLink : undefined,
    createdAtMs,
  };
}

export async function fetchUserSyncedDocs(uid: string): Promise<RemoteSyncedDocMeta[]> {
  if (!uid || !isValidFirestoreId(uid)) return [];
  if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified) {
    return [];
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) return [];
  await setFirestoreNetworkEnabled(true);

  const listPath = `users/${uid}/syncedDocs`;
  try {
    const q = query(
      collection(db, 'users', uid, 'syncedDocs'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    const results: RemoteSyncedDocMeta[] = [];
    snap.forEach((docSnap) => {
      results.push(
        mapRemoteSyncedDocSnap({
          id: docSnap.id,
          data: () => docSnap.data() as Record<string, unknown>,
        })
      );
    });
    results.sort((a, b) => b.createdAtMs - a.createdAtMs);
    return results;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, listPath);
  }
}

export function subscribeUserSyncedDocs(
  uid: string,
  onUpdate: (docs: RemoteSyncedDocMeta[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (!uid || !isValidFirestoreId(uid)) return () => {};
  if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified) {
    return () => {};
  }

  const listPath = `users/${uid}/syncedDocs`;
  const q = query(
    collection(db, 'users', uid, 'syncedDocs'),
    where('ownerId', '==', uid),
    limit(50)
  );

  return onSnapshot(
    q,
    (snap) => {
      const results: RemoteSyncedDocMeta[] = [];
      snap.forEach((docSnap) => {
        results.push(
          mapRemoteSyncedDocSnap({
            id: docSnap.id,
            data: () => docSnap.data() as Record<string, unknown>,
          })
        );
      });
      results.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(results);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, listPath);
      } catch (wrapped) {
        if (onError) {
          onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    }
  );
}

export async function deleteSyncedDocMetadata(uid: string, docId: string): Promise<void> {
  if (!uid || !isValidFirestoreId(uid) || !isValidFirestoreId(docId)) return;
  if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  await setFirestoreNetworkEnabled(true);

  const docPath = `users/${uid}/syncedDocs/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'syncedDocs', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function fetchUserSyncedDocsCount(uid: string): Promise<number> {
  if (!uid || !isValidFirestoreId(uid)) return 0;
  if (!auth.currentUser || auth.currentUser.uid !== uid) return 0;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 0;
  await setFirestoreNetworkEnabled(true);

  const listPath = `users/${uid}/syncedDocs`;
  try {
    const q = query(
      collection(db, 'users', uid, 'syncedDocs'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.size;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, listPath);
  }
}
