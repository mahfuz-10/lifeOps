// Vault files, kept on this device only (IndexedDB). Nothing is uploaded.

const DB = 'lifeops-files';
const STORE = 'files';

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('unsupported'));
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise<T>((resolve, reject) => {
    const tx = d.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** Save a file under a vault doc id. Resolves false if the browser refuses (private mode, quota). */
export async function saveFile(id: string, file: Blob): Promise<boolean> {
  try {
    await run('readwrite', (s) => s.put(file, id));
    return true;
  } catch {
    return false;
  }
}

export async function getFile(id: string): Promise<Blob | null> {
  try {
    return ((await run('readonly', (s) => s.get(id))) as Blob | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function deleteFile(id: string): Promise<void> {
  try {
    await run('readwrite', (s) => s.delete(id));
  } catch {
    /* nothing to delete */
  }
}

export async function clearFiles(): Promise<void> {
  try {
    await run('readwrite', (s) => s.clear());
  } catch {
    /* ignore */
  }
}

/** Open a stored file in a new tab (PDF viewer / image). Returns false when it is not on this device. */
export async function openFile(id: string): Promise<boolean> {
  // open the tab synchronously, inside the click, so pop-up blockers allow it
  const tab = window.open('', '_blank');
  const blob = await getFile(id);
  if (!blob) {
    tab?.close();
    return false;
  }
  const url = URL.createObjectURL(blob);
  if (tab) tab.location.href = url;
  else window.location.href = url;
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

export const formatSize = (bytes: number): string =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** Every stored file id. */
export async function listFileIds(): Promise<string[]> {
  try {
    return (await run('readonly', (s) => s.getAllKeys())).map(String);
  } catch {
    return [];
  }
}

/** Any structured-cloneable value (e.g. a non-extractable CryptoKey) under an id. */
export async function saveValue(id: string, value: unknown): Promise<boolean> {
  try {
    await run('readwrite', (s) => s.put(value, id));
    return true;
  } catch {
    return false;
  }
}
export async function getValue<T>(id: string): Promise<T | null> {
  try {
    return ((await run('readonly', (s) => s.get(id))) as T | undefined) ?? null;
  } catch {
    return null;
  }
}
