import type { PuzzlePhoto, SavedGameRecord } from '../types/puzzle';

const DB_NAME = 'puzzle-atelier-db';
const DB_VERSION = 1;
const STORE_CUSTOM_PHOTOS = 'customPhotos';
const STORE_SAVED_GAMES = 'savedGames';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_CUSTOM_PHOTOS)) {
        db.createObjectStore(STORE_CUSTOM_PHOTOS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SAVED_GAMES)) {
        db.createObjectStore(STORE_SAVED_GAMES, { keyPath: 'saveKey' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadCustomPhotos(): Promise<PuzzlePhoto[]> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CUSTOM_PHOTOS, 'readonly');
      const store = tx.objectStore(STORE_CUSTOM_PHOTOS);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as PuzzlePhoto[]) || [];
        items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveCustomPhoto(photo: PuzzlePhoto): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_CUSTOM_PHOTOS, 'readwrite');
    tx.objectStore(STORE_CUSTOM_PHOTOS).put(photo);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteCustomPhoto(id: string): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_CUSTOM_PHOTOS, 'readwrite');
    tx.objectStore(STORE_CUSTOM_PHOTOS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadAllSavedGames(): Promise<SavedGameRecord[]> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SAVED_GAMES, 'readonly');
      const req = tx.objectStore(STORE_SAVED_GAMES).getAll();
      req.onsuccess = () => {
        const list = (req.result as SavedGameRecord[]) || [];
        list.sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function loadSavedGame(saveKey: string): Promise<SavedGameRecord | null> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SAVED_GAMES, 'readonly');
      const req = tx.objectStore(STORE_SAVED_GAMES).get(saveKey);
      req.onsuccess = () => resolve((req.result as SavedGameRecord) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveGameProgress(record: SavedGameRecord): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SAVED_GAMES, 'readwrite');
    tx.objectStore(STORE_SAVED_GAMES).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteSavedGame(saveKey: string): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SAVED_GAMES, 'readwrite');
    tx.objectStore(STORE_SAVED_GAMES).delete(saveKey);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function buildSaveKey(puzzleId: string, difficultyId: string): string {
  return `${puzzleId}__${difficultyId}`;
}

export function getBoardThemePreference(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem('puzzle-atelier-board-theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'dark';
}

export function saveBoardThemePreference(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem('puzzle-atelier-board-theme', theme);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Downscale/normalize user-uploaded camera or gallery photo locally
 * so 1,200-piece puzzles stay sharp while fitting cleanly in IndexedDB.
 */
export function processUploadedImageFile(file: File): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('파일을 읽지 못했습니다.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('이미지 형식을 불러올 수 없습니다.'));
      img.onload = () => {
        const maxDim = 2000;
        let targetW = img.naturalWidth;
        let targetH = img.naturalHeight;
        if (targetW > maxDim || targetH > maxDim) {
          const ratio = Math.min(maxDim / targetW, maxDim / targetH);
          targetW = Math.round(targetW * ratio);
          targetH = Math.round(targetH * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas 컨텍스트를 생성할 수 없습니다.'));
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
        resolve({ dataUrl, width: targetW, height: targetH });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
