import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, User } from 'firebase/auth';
import {
  collection,
  doc,
  Firestore,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  limit,
  memoryLocalCache,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { SavedDocumentRecord } from './types';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

let dbInstance: Firestore;
try {
  dbInstance = initializeFirestore(
    app,
    {
      experimentalForceLongPolling: true,
      localCache: memoryLocalCache(),
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch {
  try {
    dbInstance = initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    dbInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}
export const db = dbInstance;
export const FIREBASE_OAUTH_CLIENT_ID = firebaseConfig.oAuthClientId || '';

export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('https://www.googleapis.com/auth/drive.file');
googleProvider.setCustomParameters({
  prompt: 'consent select_account',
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

export async function testFirestoreConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration (client is offline).');
    }
  }
}

function isValidFirestoreId(id: string): boolean {
  return id.length > 0 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

export async function upsertUserProfile(user: User, driveFolderId?: string): Promise<void> {
  if (!user.uid || !isValidFirestoreId(user.uid) || !user.emailVerified) return;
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

export async function fetchUserSyncedDocsCount(uid: string): Promise<number> {
  if (!uid || !isValidFirestoreId(uid)) return 0;
  if (!auth.currentUser || auth.currentUser.uid !== uid) return 0;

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
