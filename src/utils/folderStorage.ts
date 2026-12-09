import { DocumentFolder } from '../types';

const FOLDERS_KEY = 'al_idrisi_folders_v1';

export function loadFolders(): DocumentFolder[] {
  try {
    const raw = localStorage.getItem(FOLDERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DocumentFolder[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveFolders(folders: DocumentFolder[]): void {
  try {
    localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders));
  } catch {
    // ignore
  }
}
