import { CardA4Config, SavedDocumentRecord, ScannedPage } from '../types';

const DB_NAME = 'al_idrisi_scan_db';
const DB_VERSION = 2;
const STORE_NAME = 'saved_documents';
const DRAFT_STORE_NAME = 'active_draft';

export interface ActiveDraftSnapshot {
  key: 'current';
  pages: ScannedPage[];
  activePageId: string | null;
  cardConfig: CardA4Config;
  updatedAt: number;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(DRAFT_STORE_NAME)) {
        db.createObjectStore(DRAFT_STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAllSavedDocuments(): Promise<SavedDocumentRecord[]> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = (req.result as SavedDocumentRecord[]) ?? [];
        list.sort((a, b) => b.createdAt - a.createdAt);
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function putSavedDocument(doc: SavedDocumentRecord): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(doc);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function removeSavedDocument(id: string): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function loadActiveDraft(): Promise<ActiveDraftSnapshot | null> {
  try {
    const db = await openDatabase();
    if (!db.objectStoreNames.contains(DRAFT_STORE_NAME)) return null;
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(DRAFT_STORE_NAME, 'readonly');
      const store = tx.objectStore(DRAFT_STORE_NAME);
      const req = store.get('current');
      req.onsuccess = () => resolve((req.result as ActiveDraftSnapshot | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveActiveDraft(
  pages: ScannedPage[],
  activePageId: string | null,
  cardConfig: CardA4Config
): Promise<void> {
  try {
    const db = await openDatabase();
    if (!db.objectStoreNames.contains(DRAFT_STORE_NAME)) return;
    const payload: ActiveDraftSnapshot = {
      key: 'current',
      pages,
      activePageId,
      cardConfig,
      updatedAt: Date.now(),
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DRAFT_STORE_NAME, 'readwrite');
      const store = tx.objectStore(DRAFT_STORE_NAME);
      const req = store.put(payload);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore draft save quota errors gracefully
  }
}

export async function clearActiveDraft(): Promise<void> {
  try {
    const db = await openDatabase();
    if (!db.objectStoreNames.contains(DRAFT_STORE_NAME)) return;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DRAFT_STORE_NAME, 'readwrite');
      const store = tx.objectStore(DRAFT_STORE_NAME);
      const req = store.delete('current');
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore
  }
}
